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
): Promise<void> {
  if (!contactId) return;
  const { data } = await supabaseAdmin
    .from("contacts")
    .select("kanban_column")
    .eq("id", contactId)
    .maybeSingle();
  if (!data) return;
  const current = String((data as any).kanban_column ?? "waiting");
  const nextCol = nextColumnOnOutbound(current, sender);
  const patch: Record<string, unknown> = { ...extra };
  if (nextCol && !TERMINAL.has(current)) patch.kanban_column = nextCol;
  if (Object.keys(patch).length === 0) return;
  await supabaseAdmin.from("contacts").update(patch).eq("id", contactId);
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
