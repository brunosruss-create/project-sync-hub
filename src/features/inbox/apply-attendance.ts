import { supabase } from "@/integrations/supabase/client";
import { RESOLVE_CONTACT_PATCH } from "@/lib/assignment-policy";
import { notify } from "@/lib/notify";
import { canMarkAttendance } from "./appointment-outcome";

export async function applyAttendanceOutcome(opts: {
  appointmentId: string;
  contactId: string;
  outcome: "completed" | "no_show";
  startsAt?: string | Date;
}): Promise<boolean> {
  const { appointmentId, contactId, outcome, startsAt } = opts;
  if (startsAt && !canMarkAttendance(startsAt)) {
    notify.error("Só depois do horário do agendamento.");
    return false;
  }
  const { error } = await supabase
    .from("appointments")
    .update({ status: outcome })
    .eq("id", appointmentId);
  if (error) {
    notify.error(error.message || "Não foi possível registrar o desfecho.");
    return false;
  }

  const { error: kanbanErr } = await supabase
    .from("contacts")
    .update(RESOLVE_CONTACT_PATCH)
    .eq("id", contactId);
  if (kanbanErr) {
    console.warn("[attendance] kanban:", kanbanErr.message);
  } else {
    window.dispatchEvent(
      new CustomEvent("zf:contact-updated", {
        detail: {
          id: contactId,
          patch: { kanban_column: "resolved", assignedAgent: null },
        },
      }),
    );
  }

  notify.success(
    outcome === "completed" ? "Compareceu — agenda atualizada." : "Faltou — agenda atualizada.",
  );
  window.dispatchEvent(new CustomEvent("zf:appointment-created", { detail: { contactId } }));
  return true;
}
