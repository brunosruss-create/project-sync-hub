import { createFileRoute } from "@tanstack/react-router";
import { parseBillingCurrency } from "@/lib/billing-pricing";
import { captureException } from "@/lib/sentry.server";

export const Route = createFileRoute("/api/public/stripe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const rawBody = await request.text();
        const signature = request.headers.get("stripe-signature");
        try {
          const {
            applyCanceledSubscription,
            applySubscriptionToProfile,
            honorGuaranteeOnSubscriptionChange,
            appPublicUrl,
            constructStripeEvent,
            getStripe,
          } = await import("@/lib/stripe.server");
          const event = await constructStripeEvent(rawBody, signature);
          const stripe = await getStripe();
          const conversionUrl = `${appPublicUrl()}/settings/plano?ok=1`;

          if (event.type === "checkout.session.completed") {
            const session = event.data.object;
            const subId =
              typeof session.subscription === "string"
                ? session.subscription
                : session.subscription?.id;
            if (subId) {
              const sub = await stripe.subscriptions.retrieve(subId);
              await applySubscriptionToProfile(sub);
            }
            try {
              const { sendMetaPurchaseFromStripe } = await import("@/lib/meta-capi.server");
              const { normalizeProductPlan } = await import("@/lib/workspace-plan");
              const planRaw = session.metadata?.plan;
              if (planRaw && session.id) {
                const email = session.customer_details?.email || session.customer_email || null;
                await sendMetaPurchaseFromStripe({
                  eventBase: session.id,
                  plan: normalizeProductPlan(planRaw),
                  currency: parseBillingCurrency(session.currency) ?? undefined,
                  email,
                  sourceUrl: conversionUrl,
                });
              }
            } catch (capiErr) {
              console.warn(
                "[meta capi] checkout",
                capiErr instanceof Error ? capiErr.message : capiErr,
              );
            }
          } else if (
            event.type === "customer.subscription.updated" ||
            event.type === "customer.subscription.created"
          ) {
            await applySubscriptionToProfile(event.data.object);
            await honorGuaranteeOnSubscriptionChange(event.data.object);
          } else if (event.type === "customer.subscription.deleted") {
            const sub = event.data.object;
            const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
            await honorGuaranteeOnSubscriptionChange(sub);
            await applyCanceledSubscription(customerId, sub.id);
          } else if (event.type === "invoice.paid") {
            const invoice = event.data.object as {
              id: string;
              amount_paid?: number | null;
              currency?: string | null;
              billing_reason?: string | null;
              customer?: string | { id?: string } | null;
              customer_email?: string | null;
              subscription?: string | { id?: string } | null;
              parent?: { subscription_details?: { subscription?: string } };
            };
            const subId =
              (typeof invoice.subscription === "string"
                ? invoice.subscription
                : invoice.subscription?.id) || invoice.parent?.subscription_details?.subscription;
            const sub = subId ? await stripe.subscriptions.retrieve(subId) : null;
            if (sub) await applySubscriptionToProfile(sub);
            try {
              const { recordAffiliateCommission } = await import("@/lib/affiliate-ledger.server");
              await recordAffiliateCommission(invoice);
            } catch (affErr) {
              console.warn(
                "[affiliate] invoice.paid ledger:",
                affErr instanceof Error ? affErr.message : affErr,
              );
            }
            if (sub) {
              try {
                const { shouldSendInvoicePaidConversion } = await import("@/lib/meta-ads");
                if (shouldSendInvoicePaidConversion(invoice.billing_reason)) {
                  const { sendMetaPurchaseFromStripe } = await import("@/lib/meta-capi.server");
                  const { normalizeProductPlan } = await import("@/lib/workspace-plan");
                  const planRaw = sub.metadata?.plan;
                  if (planRaw && invoice.id) {
                    await sendMetaPurchaseFromStripe({
                      eventBase: invoice.id,
                      plan: normalizeProductPlan(planRaw),
                      currency: parseBillingCurrency(invoice.currency) ?? undefined,
                      email: invoice.customer_email,
                      sourceUrl: conversionUrl,
                      events: ["Purchase"],
                    });
                  }
                }
              } catch (capiErr) {
                console.warn(
                  "[meta capi] invoice",
                  capiErr instanceof Error ? capiErr.message : capiErr,
                );
              }
            }
          } else if (event.type === "charge.refunded" || event.type === "charge.dispute.created") {
            const charge = event.data.object as { invoice?: string | { id?: string } | null };
            const invoiceId =
              typeof charge.invoice === "string" ? charge.invoice : charge.invoice?.id;
            if (invoiceId) {
              try {
                const { voidOrClawbackInvoice } = await import("@/lib/affiliate-ledger.server");
                await voidOrClawbackInvoice(invoiceId);
              } catch (affErr) {
                console.warn(
                  "[affiliate] refund/dispute:",
                  affErr instanceof Error ? affErr.message : affErr,
                );
              }
            }
          }

          return new Response("ok", { status: 200 });
        } catch (e) {
          const message = e instanceof Error ? e.message : "stripe webhook";
          console.warn("[stripe webhook]", message);
          captureException(e);
          const unauthorized = /assinatura|webhook|signature|STRIPE_WEBHOOK/i.test(message);
          return new Response(message, { status: unauthorized ? 400 : 500 });
        }
      },
    },
  },
});
