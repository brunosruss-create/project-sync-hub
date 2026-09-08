/** Regras puras do quadro — sem I/O. Server e cliente usam o mesmo critério. */

export type KanbanOutboundSender = "ai" | "human";

/**
 * Próxima coluna depois de um envio outbound.
 * `null` = não mexe (agenda, follow-up, resolvido, ou IA falando na fila humana).
 */
export function nextColumnOnOutbound(
  current: string | null | undefined,
  sender: KanbanOutboundSender,
): "in_progress" | null {
  const col = current || "waiting";
  if (col === "waiting") return "in_progress";
  if (col === "waiting_human" && sender === "human") return "in_progress";
  return null;
}

/**
 * Agendamento (chat, Agenda ou IA) move o card para Agendado.
 * Arquivado não volta; Resolvido pode voltar quando nasce um horário novo.
 */
export function canMoveToScheduledOnBooking(
  current: string | null | undefined,
): boolean {
  return (current || "waiting") !== "archived";
}
