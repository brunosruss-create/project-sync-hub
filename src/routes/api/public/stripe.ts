import { createFileRoute } from "@tanstack/react-router";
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
            constructStripeEvent,
            getStripe,
          } = await import("@/lib/stripe.server");
          const event = await constructStripeEvent(rawBody, signature);
          const stripe = await getStripe();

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
          } else if (
            event.type === "customer.subscription.updated" ||
            event.type === "customer.subscription.created"
          ) {
            await applySubscriptionToProfile(event.data.object);
          } else if (event.type === "customer.subscription.deleted") {
            const sub = event.data.object;
            const customerId =
              typeof sub.customer === "string" ? sub.customer : sub.customer.id;
            await applyCanceledSubscription(customerId, sub.id);
          } else if (event.type === "invoice.paid") {
            const invoice = event.data.object as {
              subscription?: string | { id?: string } | null;
              parent?: { subscription_details?: { subscription?: string } };
            };
            const subId =
              (typeof invoice.subscription === "string" ? invoice.subscription : invoice.subscription?.id) ||
              invoice.parent?.subscription_details?.subscription;
            if (subId) {
              const sub = await stripe.subscriptions.retrieve(subId);
              await applySubscriptionToProfile(sub);
            }
          }

          return new Response("ok", { status: 200 });
        } catch (e) {
          const message = e instanceof Error ? e.message : "stripe webhook";
          console.warn("[stripe webhook]", message);
          captureException(e);
          const unauthorized =
            /assinatura|webhook|signature|STRIPE_WEBHOOK/i.test(message);
          return new Response(message, { status: unauthorized ? 400 : 500 });
        }
      },
    },
  },
});
