import type { ConversationQuotaState } from "@/lib/workspace-plan";

export const NEAR_CONVERSATION_LIMIT_RATIO = 0.8;

export function conversationUsageRatio(used: number, limit: number): number {
  if (!Number.isFinite(used) || used < 0) return 0;
  if (!Number.isFinite(limit) || limit <= 0) return used > 0 ? 1 : 0;
  return used / limit;
}

export function remainingConversations(used: number, limit: number): number {
  if (!Number.isFinite(used) || !Number.isFinite(limit)) return 0;
  return Math.max(0, Math.floor(limit) - Math.floor(used));
}

/** 80% ou mais, ainda sem estouro (grace/bloqueio ficam nos banners de limite). */
export function isNearConversationLimit(
  state: Pick<ConversationQuotaState, "used" | "limit" | "exceededAt">,
): boolean {
  if (state.exceededAt) return false;
  return conversationUsageRatio(state.used, state.limit) >= NEAR_CONVERSATION_LIMIT_RATIO;
}

export function conversationUsageLabel(used: number, limit: number): string {
  return `${used.toLocaleString("pt-BR")} de ${limit.toLocaleString("pt-BR")}`;
}

export function conversationInviteCopy(used: number, limit: number): string {
  const remain = remainingConversations(used, limit);
  const usage = conversationUsageLabel(used, limit);
  if (remain === 0) {
    return `Você já usou ${usage} conversas deste mês. Suba de plano para não parar a secretária.`;
  }
  const remainLabel = remain.toLocaleString("pt-BR");
  const remainWord = remain === 1 ? "falta 1" : `faltam ${remainLabel}`;
  return `Você já usou ${usage} conversas deste mês. Ainda ${remainWord}. Suba de plano para não parar a secretária.`;
}

export const CONVERSATION_USAGE_HINT =
  "Uma conversa é uma pessoa que falou com você neste mês. O contador zera no dia 1º.";
