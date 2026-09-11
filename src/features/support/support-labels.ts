import type { BadgeVariant } from "@/components/ui/badge";
import type {
  SupportTicketAuthorType,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketStatus,
} from "@/lib/support-ticket-transitions";

export const STATUS_LABEL: Record<SupportTicketStatus, string> = {
  aberto: "Aberto",
  em_atendimento_ia: "Assistente respondendo",
  escalado: "Escalado",
  em_atendimento_humano: "Humano atendendo",
  aguardando_usuario: "Aguardando você",
  resolvido: "Resolvido",
  fechado: "Fechado",
  reaberto: "Reaberto",
};

export const STATUS_VARIANT: Record<SupportTicketStatus, BadgeVariant> = {
  aberto: "neutral",
  em_atendimento_ia: "info",
  escalado: "warning",
  em_atendimento_humano: "brand",
  aguardando_usuario: "warning",
  resolvido: "success",
  fechado: "neutral",
  reaberto: "danger",
};

export const PRIORITY_LABEL: Record<SupportTicketPriority, string> = {
  baixa: "Baixa",
  media: "Média",
  alta: "Alta",
  urgente: "Urgente",
};

export const PRIORITY_VARIANT: Record<SupportTicketPriority, BadgeVariant> = {
  baixa: "neutral",
  media: "info",
  alta: "warning",
  urgente: "danger",
};

export const CATEGORY_LABEL: Record<SupportTicketCategory, string> = {
  bug: "Bug",
  duvida_uso: "Dúvida de uso",
  cobranca: "Cobrança",
  integracao: "Integração",
  feature_request: "Sugestão",
  outro: "Outro",
};

export const AUTHOR_LABEL: Record<SupportTicketAuthorType, string> = {
  usuario: "Você",
  ia: "Assistente ChatZen",
  agente: "Suporte ChatZen",
  sistema: "Sistema",
};

export function authorLabel(
  type: SupportTicketAuthorType,
  viewer: "user" | "admin",
): string {
  if (type === "usuario") return viewer === "admin" ? "Cliente" : "Você";
  return AUTHOR_LABEL[type];
}

export function statusLabel(status: SupportTicketStatus, viewer: "user" | "admin" = "user"): string {
  if (status === "aguardando_usuario" && viewer === "admin") return "Aguardando cliente";
  return STATUS_LABEL[status];
}

export function slaTone(deadlineIso: string | null, now = Date.now()): "ok" | "warn" | "late" | "none" {
  if (!deadlineIso) return "none";
  const end = new Date(deadlineIso).getTime();
  if (!Number.isFinite(end)) return "none";
  const remaining = end - now;
  if (remaining <= 0) return "late";
  const day = 24 * 3_600_000;
  if (remaining < 4 * 3_600_000) return "late";
  if (remaining < day) return "warn";
  return "ok";
}

export function formatSla(deadlineIso: string | null): string {
  if (!deadlineIso) return "—";
  const end = new Date(deadlineIso);
  if (Number.isNaN(end.getTime())) return "—";
  return end.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}
