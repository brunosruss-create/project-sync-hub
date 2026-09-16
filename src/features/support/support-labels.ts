import type { BadgeVariant } from "@/components/ui/badge";
import { t, type MessageKey } from "@/i18n";
import { localeToBcp47, parseUiLocale, type UiLocale } from "@/i18n/locales";
import type {
  SupportTicketAuthorType,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketStatus,
} from "@/lib/support-ticket-transitions";

/** Rótulos PT — Super Admin ainda usa estas constantes. */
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

const STATUS_KEY: Record<SupportTicketStatus, MessageKey> = {
  aberto: "support.status.aberto",
  em_atendimento_ia: "support.status.em_atendimento_ia",
  escalado: "support.status.escalado",
  em_atendimento_humano: "support.status.em_atendimento_humano",
  aguardando_usuario: "support.status.aguardando_usuario",
  resolvido: "support.status.resolvido",
  fechado: "support.status.fechado",
  reaberto: "support.status.reaberto",
};

const PRIORITY_KEY: Record<SupportTicketPriority, MessageKey> = {
  baixa: "support.priority.baixa",
  media: "support.priority.media",
  alta: "support.priority.alta",
  urgente: "support.priority.urgente",
};

const CATEGORY_KEY: Record<SupportTicketCategory, MessageKey> = {
  bug: "support.category.bug",
  duvida_uso: "support.category.duvida_uso",
  cobranca: "support.category.cobranca",
  integracao: "support.category.integracao",
  feature_request: "support.category.feature_request",
  outro: "support.category.outro",
};

const AUTHOR_KEY: Record<SupportTicketAuthorType, MessageKey> = {
  usuario: "support.author.you",
  ia: "support.author.assistant",
  agente: "support.author.agent",
  sistema: "support.author.system",
};

export function authorLabel(
  type: SupportTicketAuthorType,
  viewer: "user" | "admin",
  locale?: UiLocale | string | null,
): string {
  const loc = parseUiLocale(locale);
  if (type === "usuario") {
    return t(loc, viewer === "admin" ? "support.author.client" : "support.author.you");
  }
  return t(loc, AUTHOR_KEY[type]);
}

export function statusLabel(
  status: SupportTicketStatus,
  viewer: "user" | "admin" = "user",
  locale?: UiLocale | string | null,
): string {
  const loc = parseUiLocale(locale);
  if (status === "aguardando_usuario" && viewer === "admin") {
    return t(loc, "support.status.aguardando_cliente");
  }
  return t(loc, STATUS_KEY[status]);
}

export function priorityLabel(
  priority: SupportTicketPriority,
  locale?: UiLocale | string | null,
): string {
  return t(parseUiLocale(locale), PRIORITY_KEY[priority]);
}

export function categoryLabel(
  category: SupportTicketCategory,
  locale?: UiLocale | string | null,
): string {
  return t(parseUiLocale(locale), CATEGORY_KEY[category]);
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

export function formatSla(
  deadlineIso: string | null,
  locale?: UiLocale | string | null,
): string {
  if (!deadlineIso) return "—";
  const end = new Date(deadlineIso);
  if (Number.isNaN(end.getTime())) return "—";
  return end.toLocaleString(localeToBcp47(parseUiLocale(locale)), {
    dateStyle: "short",
    timeStyle: "short",
  });
}
