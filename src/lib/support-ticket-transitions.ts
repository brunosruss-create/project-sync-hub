/**
 * Máquina de estados dos tickets de suporte. Pura: sem I/O.
 * Cada transição válida no servidor grava uma mensagem `sistema`.
 */
export const SUPPORT_TICKET_STATUSES = [
  "aberto",
  "em_atendimento_ia",
  "escalado",
  "em_atendimento_humano",
  "aguardando_usuario",
  "resolvido",
  "fechado",
  "reaberto",
] as const;

export type SupportTicketStatus = (typeof SUPPORT_TICKET_STATUSES)[number];

export const SUPPORT_TICKET_PRIORITIES = ["baixa", "media", "alta", "urgente"] as const;
export type SupportTicketPriority = (typeof SUPPORT_TICKET_PRIORITIES)[number];

export const SUPPORT_TICKET_CATEGORIES = [
  "bug",
  "duvida_uso",
  "cobranca",
  "integracao",
  "feature_request",
  "outro",
] as const;
export type SupportTicketCategory = (typeof SUPPORT_TICKET_CATEGORIES)[number];

export const SUPPORT_TICKET_AUTHOR_TYPES = ["usuario", "ia", "agente", "sistema"] as const;
export type SupportTicketAuthorType = (typeof SUPPORT_TICKET_AUTHOR_TYPES)[number];

/** Destinos permitidos a partir de cada status. */
export const SUPPORT_TICKET_TRANSITIONS: Record<SupportTicketStatus, readonly SupportTicketStatus[]> = {
  aberto: ["em_atendimento_ia"],
  em_atendimento_ia: ["escalado", "resolvido"],
  escalado: ["em_atendimento_humano"],
  em_atendimento_humano: ["aguardando_usuario", "resolvido"],
  aguardando_usuario: ["em_atendimento_humano", "resolvido"],
  resolvido: ["fechado", "reaberto"],
  fechado: ["reaberto"],
  reaberto: ["em_atendimento_ia", "escalado", "em_atendimento_humano"],
};

/**
 * Transições que o cliente (membro do workspace) pode pedir.
 * `aguardando_usuario → em_atendimento_humano` acontece ao responder, não por botão.
 */
export const USER_SUPPORT_TICKET_TRANSITIONS: Partial<
  Record<SupportTicketStatus, readonly SupportTicketStatus[]>
> = {
  em_atendimento_ia: ["resolvido"],
  aguardando_usuario: ["em_atendimento_humano"],
  resolvido: ["reaberto"],
  fechado: ["reaberto"],
};

const SYSTEM_MESSAGES: Partial<Record<`${SupportTicketStatus}>${SupportTicketStatus}`, string>> = {
  "aberto>em_atendimento_ia": "Ticket aberto. A assistente do ChatZen vai responder aqui.",
  "em_atendimento_ia>escalado": "Ticket escalado para atendimento humano.",
  "em_atendimento_ia>resolvido": "Ticket marcado como resolvido.",
  "escalado>em_atendimento_humano": "Um agente assumiu o ticket.",
  "em_atendimento_humano>aguardando_usuario": "Aguardando sua resposta.",
  "em_atendimento_humano>resolvido": "Ticket resolvido pelo atendimento humano.",
  "aguardando_usuario>em_atendimento_humano": "O cliente respondeu. Atendimento retomado.",
  "aguardando_usuario>resolvido": "Ticket resolvido pelo atendimento humano.",
  "resolvido>fechado": "Ticket fechado.",
  "resolvido>reaberto": "Ticket reaberto.",
  "fechado>reaberto": "Ticket reaberto.",
  "reaberto>em_atendimento_ia": "Ticket reaberto. A assistente do ChatZen vai responder aqui.",
  "reaberto>escalado": "Ticket reaberto e escalado para a fila humana.",
  "reaberto>em_atendimento_humano": "Ticket reaberto. Um agente assumiu.",
};

export const SLA_HOURS: Record<SupportTicketPriority, number> = {
  baixa: 72,
  media: 24,
  alta: 8,
  urgente: 4,
};

export function canTransition(from: SupportTicketStatus, to: SupportTicketStatus): boolean {
  return SUPPORT_TICKET_TRANSITIONS[from].includes(to);
}

export function canUserTransition(from: SupportTicketStatus, to: SupportTicketStatus): boolean {
  return USER_SUPPORT_TICKET_TRANSITIONS[from]?.includes(to) === true;
}

export function assertCanTransition(from: SupportTicketStatus, to: SupportTicketStatus): void {
  if (!canTransition(from, to)) {
    throw new Error(`Transição inválida: ${from} → ${to}`);
  }
}

export function systemMessageForTransition(
  from: SupportTicketStatus,
  to: SupportTicketStatus,
): string {
  assertCanTransition(from, to);
  return SYSTEM_MESSAGES[`${from}>${to}`] ?? `Status alterado: ${from} → ${to}`;
}

export function slaDeadlineFrom(priority: SupportTicketPriority, from = new Date()): Date {
  return new Date(from.getTime() + SLA_HOURS[priority] * 3_600_000);
}

/** Status em que o cliente ainda pode enviar mensagem (sem reabrir). */
export const OPEN_FOR_USER_REPLY: ReadonlySet<SupportTicketStatus> = new Set([
  "aberto",
  "em_atendimento_ia",
  "escalado",
  "em_atendimento_humano",
  "aguardando_usuario",
  "reaberto",
]);

export function isTerminalStatus(status: SupportTicketStatus): boolean {
  return status === "resolvido" || status === "fechado";
}
