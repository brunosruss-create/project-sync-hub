import type { WorkspaceCapabilityKey } from "@/lib/workspace-capabilities";
import { upsellCopy } from "@/lib/workspace-capabilities";
import type { ProductPlanId } from "@/lib/workspace-plan";
import { PRODUCT_PLAN_LABELS } from "@/lib/workspace-plan";

export const UPGRADE_NEEDS = [
  "chat_instagram",
  "chat_messenger",
  "publish_social",
  "comment_to_dm",
  "departments",
  "rotation",
  "meta_templates",
  "seats",
  "conversations",
] as const;

export type UpgradeNeed = (typeof UPGRADE_NEEDS)[number];

export const RANK: Record<ProductPlanId, number> = {
  comecar: 0,
  recepcao: 1,
  operacao: 2,
};

export function isUpgradeNeed(raw: unknown): raw is UpgradeNeed {
  return typeof raw === "string" && (UPGRADE_NEEDS as readonly string[]).includes(raw);
}

/** Plano mínimo que destrava o recurso. QR/Oficial exclusivo não entra aqui. */
export function planThatUnlocks(need: UpgradeNeed): ProductPlanId {
  if (need === "publish_social" || need === "comment_to_dm") return "operacao";
  if (need === "seats" || need === "conversations") return "recepcao";
  return "recepcao";
}

export function nextPlan(current: ProductPlanId): ProductPlanId | null {
  if (current === "comecar") return "recepcao";
  if (current === "recepcao") return "operacao";
  return null;
}

export function suggestedPlanForNeed(need: UpgradeNeed | undefined, current: ProductPlanId): ProductPlanId | null {
  if (!need) return nextPlan(current);
  if (need === "seats" || need === "conversations") return nextPlan(current);
  const min = planThatUnlocks(need);
  return RANK[min] > RANK[current] ? min : nextPlan(current);
}

export function isPlanAbove(candidate: ProductPlanId, current: ProductPlanId): boolean {
  return RANK[candidate] > RANK[current];
}

export function upgradeNeedCopy(need: UpgradeNeed | undefined): string | null {
  if (!need) return null;
  if (need === "seats") {
    return `Para convidar mais pessoas, mude de plano.`;
  }
  if (need === "conversations") {
    return "Mais conversas no mês entram no plano seguinte.";
  }
  return upsellCopy(need as WorkspaceCapabilityKey);
}

export function planPageSearch(need?: UpgradeNeed): { need?: UpgradeNeed } {
  return need ? { need } : {};
}

export { PRODUCT_PLAN_LABELS };
