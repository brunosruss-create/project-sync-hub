import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  canMoveToScheduledOnBooking,
  nextColumnOnOutbound,
  type KanbanOutboundSender,
} from "@/lib/kanban-policy";

const TERMINAL = new Set(["resolved", "archived"]);

/**
 * Atualiza o Kanban (e campos extras) sem pisar em conversa que o humano já encerrou.
 */
export async function patchContactKanban(
  contactId: string,
  patch: Record<string, unknown> & { kanban_column?: string },
): Promise<void> {
  if (!contactId) return;
  const { data } = await supabaseAdmin
    .from("contacts")
    .select("kanban_column")
    .eq("id", contactId)
    .maybeSingle();
  if (!data) return;
  const current = String((data as any).kanban_column ?? "waiting");
  const next = { ...patch };
  if (next.kanban_column && TERMINAL.has(current)) {
    delete next.kanban_column;
  }
  if (Object.keys(next).length === 0) return;
  await supabaseAdmin.from("contacts").update(next).eq("id", contactId);
}

/**
 * Todo agendamento (criar/remarcar, inclusive pela IA) vai para Agendado.
 * Sai de Resolvido; arquivado continua sem voltar.
 */
export async function moveContactToScheduled(contactId: string): Promise<void> {
  if (!contactId) return;
  const { data } = await supabaseAdmin
    .from("contacts")
    .select("kanban_column")
    .eq("id", contactId)
    .maybeSingle();
  if (!data) return;
  const current = String((data as { kanban_column?: string }).kanban_column ?? "waiting");
  if (!canMoveToScheduledOnBooking(current)) return;
  await supabaseAdmin.from("contacts").update({ kanban_column: "scheduled" }).eq("id", contactId);
}

/** Resposta da IA ou de um humano: tira de Aguardando (e da fila humana, se for humano). */
export async function advanceKanbanOnOutbound(
  contactId: string,
  sender: KanbanOutboundSender,
  extra: Record<string, unknown> = {},
  humanUserId?: string | null,
): Promise<void> {
  if (!contactId) return;
  if (sender === "human" && humanUserId) await claimConversationForHuman(contactId, humanUserId);
  const { data } = await supabaseAdmin
    .from("contacts")
    .select("kanban_column,owner_user_id,channel")
    .eq("id", contactId)
    .maybeSingle();
  if (!data) return;
  if (sender === "human" && humanUserId) {
    // Follow-up assistido: conta a retomada do atendente / arma a sonda.
    const row = data as { owner_user_id?: string; channel?: string | null };
    if (row.owner_user_id) {
      const { onHumanOutbound } = await import("@/lib/lead-followup.server");
      await onHumanOutbound({
        ownerId: row.owner_user_id,
        contactId,
        channel: row.channel ?? null,
      });
    }
  }
  const current = String((data as any).kanban_column ?? "waiting");
  const nextCol = nextColumnOnOutbound(current, sender);
  const patch: Record<string, unknown> = { ...extra };
  if (nextCol && !TERMINAL.has(current)) patch.kanban_column = nextCol;
  if (Object.keys(patch).length === 0) return;
  await supabaseAdmin.from("contacts").update(patch).eq("id", contactId);
}

/**
 * Quem responde assume: atendente que manda mensagem numa conversa sem
 * responsável vira o responsável. Com responsável, a IA fica calada (webhooks
 * e follow-up checam assigned_agent_id) até alguém "Devolver para a IA" —
 * antes a IA voltava a responder sozinha horas depois, sem saber o que o
 * atendente tinha combinado. Não troca responsável existente (transferência
 * é ação explícita). Best-effort: nunca derruba o envio.
 */
export async function claimConversationForHuman(
  contactId: string,
  userId: string | null | undefined,
): Promise<void> {
  if (!contactId || !userId) return;
  try {
    const { error } = await supabaseAdmin
      .from("contacts")
      .update({ assigned_agent_id: userId })
      .eq("id", contactId)
      .is("assigned_agent_id", null);
    if (error) console.warn("[kanban] assumir conversa falhou:", error.message);
  } catch (e) {
    console.warn("[kanban] assumir conversa falhou:", (e as Error)?.message ?? e);
  }
}

/**
 * Depois de cancelar/excluir um horário: se não restar agenda ativa, volta
 * para Em Atendimento. A agenda é a fonte da coluna Agendado.
 */
export async function releaseKanbanIfNoActiveAppointment(
  ownerUserId: string,
  contactId: string | null | undefined,
): Promise<void> {
  if (!contactId) return;
  const nowMinus1h = new Date(Date.now() - 3600_000).toISOString();
  const { data } = await supabaseAdmin
    .from("appointments")
    .select("id")
    .eq("owner_user_id", ownerUserId)
    .eq("contact_id", contactId)
    .gte("starts_at", nowMinus1h)
    .not("status", "in", "(cancelled,completed,no_show)")
    .limit(1);
  if ((data ?? []).length > 0) return;
  await patchContactKanban(contactId, { kanban_column: "in_progress" });
}
