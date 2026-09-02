import { supabaseAdmin } from "@/integrations/supabase/client.server";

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
