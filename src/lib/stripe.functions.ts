import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { BILLING_CURRENCIES } from "@/lib/billing-pricing";
import { PRODUCT_PLAN_IDS } from "@/lib/workspace-plan";

export const createCheckoutSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        plan: z.enum(PRODUCT_PLAN_IDS),
        currency: z.enum(BILLING_CURRENCIES).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const stripe = await import("@/lib/stripe.server");
    const { resolveWorkspaceOwnerId } = await import("@/lib/workspace.server");
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    await stripe.assertBillingManager(context.userId, ownerId);
    return stripe.startCheckoutOrUpgrade({
      ownerId,
      email: context.user.email ?? null,
      plan: data.plan,
      currency: data.currency,
    });
  });

export const createPortalSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const stripe = await import("@/lib/stripe.server");
    const { resolveWorkspaceOwnerId } = await import("@/lib/workspace.server");
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    await stripe.assertBillingManager(context.userId, ownerId);
    return stripe.startPortalSession(ownerId);
  });

export const cancelOwnSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const stripe = await import("@/lib/stripe.server");
    const { resolveWorkspaceOwnerId } = await import("@/lib/workspace.server");
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    await stripe.assertBillingManager(context.userId, ownerId);
    return stripe.cancelOwnSubscription(ownerId);
  });
