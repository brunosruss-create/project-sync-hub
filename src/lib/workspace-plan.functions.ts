import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolveWorkspaceOwnerId } from "@/lib/workspace.server";
import {
  countActiveSeats,
  loadWorkspaceCapabilities,
  loadWorkspaceEntitlement,
  syncConversationQuota,
} from "@/lib/workspace-capabilities.server";
import {
  limitsForPlan,
  PRODUCT_PLAN_LABELS,
  type ProductPlanId,
} from "@/lib/workspace-plan";
import type { WorkspaceCapabilities } from "@/lib/workspace-capabilities";
import type { ConversationQuotaState } from "@/lib/workspace-plan";

export type WorkspacePlanState = {
  ownerId: string;
  plan: ProductPlanId;
  planLabel: string;
  capabilities: WorkspaceCapabilities;
  maxSeats: number;
  seatsUsed: number;
  conversations: ConversationQuotaState;
  paid: boolean;
  subscriptionStatus: string | null;
  hasStripeCustomer: boolean;
  catalogReady: boolean;
};

export const getWorkspacePlanState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<WorkspacePlanState> => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const entitlement = await loadWorkspaceEntitlement(ownerId);
    const plan = entitlement.plan;
    const [capabilities, seatsUsed, conversations] = await Promise.all([
      loadWorkspaceCapabilities(ownerId),
      countActiveSeats(ownerId),
      syncConversationQuota(ownerId),
    ]);
    const limits = limitsForPlan(plan);
    const { stripeCatalogReady } = await import("@/lib/stripe-plan");
    const { loadStripeConfig } = await import("@/lib/stripe-settings.server");
    const stripeCfg = await loadStripeConfig();
    return {
      ownerId,
      plan,
      planLabel: PRODUCT_PLAN_LABELS[plan],
      capabilities,
      maxSeats: limits.maxSeats,
      seatsUsed,
      conversations,
      paid: entitlement.paid,
      subscriptionStatus: entitlement.subscriptionStatus,
      hasStripeCustomer: Boolean(entitlement.stripeCustomerId),
      catalogReady: stripeCatalogReady(stripeCfg),
    };
  });
