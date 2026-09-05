/**
 * Cria (ou reaproveita) os 3 Products/Prices mensais em BRL e uma config
 * do Customer Portal. Imprime os IDs para colar nas env vars.
 *
 * Uso: STRIPE_SECRET_KEY=sk_test_… npm run stripe:catalog
 */
import Stripe from "stripe";

const PLANS = [
  { id: "comecar", name: "Começar", amount: 19700 },
  { id: "recepcao", name: "Recepção", amount: 29700 },
  { id: "operacao", name: "Operação", amount: 49700 },
] as const;

async function main() {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) {
    console.error("Defina STRIPE_SECRET_KEY e rode de novo.");
    process.exit(1);
  }
  const stripe = new Stripe(key);

  const prices: Record<string, string> = {};
  for (const plan of PLANS) {
    const existing = await stripe.prices.list({
      active: true,
      limit: 100,
      type: "recurring",
    });
    let price = existing.data.find(
      (p) => p.metadata?.plan === plan.id && p.currency === "brl" && p.unit_amount === plan.amount,
    );
    if (!price) {
      const product = await stripe.products.create({
        name: `chatzen ${plan.name}`,
        metadata: { plan: plan.id },
      });
      price = await stripe.prices.create({
        product: product.id,
        currency: "brl",
        unit_amount: plan.amount,
        recurring: { interval: "month" },
        metadata: { plan: plan.id },
      });
      console.log(`criado ${plan.name}: ${price.id}`);
    } else {
      console.log(`já existia ${plan.name}: ${price.id}`);
    }
    prices[plan.id] = price.id;
  }

  const products = await Promise.all(
    PLANS.map(async (plan) => {
      const price = await stripe.prices.retrieve(prices[plan.id]);
      return { product: price.product as string, prices: [price.id] };
    }),
  );

  const config = await stripe.billingPortal.configurations.create({
    business_profile: { headline: "Assinatura chatzen" },
    features: {
      customer_update: { enabled: true, allowed_updates: ["email"] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: "at_period_end" },
      subscription_update: {
        enabled: true,
        default_allowed_updates: ["price"],
        proration_behavior: "create_prorations",
        products,
      },
    },
  });

  console.log("\nCole nas env vars:\n");
  console.log(`STRIPE_PRICE_COMECAR=${prices.comecar}`);
  console.log(`STRIPE_PRICE_RECEPCAO=${prices.recepcao}`);
  console.log(`STRIPE_PRICE_OPERACAO=${prices.operacao}`);
  console.log(`STRIPE_PORTAL_CONFIGURATION_ID=${config.id}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
