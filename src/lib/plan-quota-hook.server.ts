import type { UsageMetric } from "@/features/content-generation/types";
import { syncConversationQuota } from "@/lib/workspace-capabilities.server";

export type QuotaMetric = UsageMetric | "content_brief_submit" | "asset_approve" | "conversations";

export interface QuotaCheckResult {
  allowed: boolean;
  reason?: string;
  remaining?: number;
}

export async function checkQuota(
  workspaceOwnerId: string,
  metric: QuotaMetric,
): Promise<QuotaCheckResult> {
  if (metric === "conversations") {
    const state = await syncConversationQuota(workspaceOwnerId);
    return {
      allowed: !state.aiBlocked,
      remaining: Math.max(0, state.limit - state.used),
      reason: state.aiBlocked
        ? "Limite de conversas do mês atingido. A secretária parou de responder automaticamente."
        : state.exceededAt
          ? "Limite de conversas atingido. A secretária ainda responde por mais alguns dias."
          : undefined,
    };
  }
  return { allowed: true };
}

export async function enforceQuota(
  workspaceOwnerId: string,
  metric: QuotaMetric,
): Promise<void> {
  const result = await checkQuota(workspaceOwnerId, metric);
  if (!result.allowed) {
    throw new Error(
      `Limite do plano atingido para ${metric}${result.reason ? `: ${result.reason}` : ""}`,
    );
  }
}
