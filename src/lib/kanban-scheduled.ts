import { supabase } from "@/integrations/supabase/client";
import { canMoveToScheduledOnBooking } from "@/lib/kanban-policy";

/**
 * Cliente: move o contato para Agendado após criar ou remarcar.
 * Arquivado não volta; Resolvido pode voltar.
 */
export async function moveContactToScheduled(contactId: string): Promise<void> {
  if (!contactId) return;
  const { data } = await supabase
    .from("contacts")
    .select("kanban_column")
    .eq("id", contactId)
    .maybeSingle();
  if (!data) return;
  const current = String((data as { kanban_column?: string }).kanban_column ?? "waiting");
  if (!canMoveToScheduledOnBooking(current)) return;
  await supabase.from("contacts").update({ kanban_column: "scheduled" }).eq("id", contactId);
}
