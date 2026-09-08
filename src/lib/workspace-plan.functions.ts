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
  canCancelSubscription: boolean;
  inGuarantee: boolean;
  guaranteeEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
  currentPeriodEndAt: string | null;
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
    const {
      canCancelStripeSubscription,
      guaranteeAnchorMs,
      guaranteeEndsAtIso,
      isWithinGuaranteeWindow,
    } = await import("@/lib/stripe-guarantee");
    const stripeCfg = await loadStripeConfig();
    let cancelAtPeriodEnd = false;
    let currentPeriodEndAt: string | null = null;
    let subCreated: number | null = null;
    if (entitlement.stripeSubscriptionId && canCancelStripeSubscription(entitlement.subscriptionStatus)) {
      try {
        const { loadSubscriptionCancelPreview } = await import("@/lib/stripe.server");
        const preview = await loadSubscriptionCancelPreview(entitlement.stripeSubscriptionId);
        cancelAtPeriodEnd = preview.cancelAtPeriodEnd;
        currentPeriodEndAt = preview.periodEndAt;
        subCreated = preview.created;
      } catch {
        // Plano continua mesmo se o Stripe oscilar.
      }
    }
    const anchor = guaranteeAnchorMs(entitlement.firstPaidAt, subCreated);
    const inGuarantee = isWithinGuaranteeWindow(anchor);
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
      canCancelSubscription:
        Boolean(entitlement.stripeSubscriptionId) &&
        canCancelStripeSubscription(entitlement.subscriptionStatus) &&
        !cancelAtPeriodEnd,
      inGuarantee,
      guaranteeEndsAt: anchor ? guaranteeEndsAtIso(anchor) : null,
      cancelAtPeriodEnd,
      currentPeriodEndAt,
    };
  });
