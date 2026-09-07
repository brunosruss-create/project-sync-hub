import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolveWorkspaceOwnerId } from "@/lib/workspace.server";
import {
  countActiveSeats,
  isSuperAdminUser,
  loadCapabilitiesForActor,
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
    const actorIsSuper = await isSuperAdminUser(context.userId);
    const [capabilities, seatsUsed, conversations] = await Promise.all([
      loadCapabilitiesForActor(context.userId, ownerId),
      countActiveSeats(ownerId),
      syncConversationQuota(ownerId),
    ]);
    const limits = limitsForPlan(plan);
    const conv = actorIsSuper
      ? {
          ...conversations,
          exceededAt: null,
          graceEndsAt: null,
          inGrace: false,
          aiBlocked: false,
          limit: Math.max(conversations.limit, conversations.used + 1_000),
        }
      : conversations;
    const seats = actorIsSuper
      ? { maxSeats: Math.max(limits.maxSeats, seatsUsed + 50), paid: true }
      : { maxSeats: limits.maxSeats, paid: entitlement.paid };
    const { stripeCatalogReady } = await import("@/lib/stripe-plan");
    const { loadStripeConfig } = await import("@/lib/stripe-settings.server");
    const stripeCfg = await loadStripeConfig();
    return {
      ownerId,
      plan,
      planLabel: PRODUCT_PLAN_LABELS[plan],
      capabilities,
      maxSeats: seats.maxSeats,
      seatsUsed,
      conversations: conv,
      paid: seats.paid,
      subscriptionStatus: entitlement.subscriptionStatus,
      hasStripeCustomer: Boolean(entitlement.stripeCustomerId),
      catalogReady: stripeCatalogReady(stripeCfg),
    };
  });
