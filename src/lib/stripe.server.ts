import Stripe from "stripe";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { capabilitiesForPlan } from "@/lib/workspace-plan";
import {
  hasPaidEntitlement,
  planFromPriceId,
  priceIdForPlan,
  stripeCatalogReady,
  UNPAID_CAPABILITIES,
} from "@/lib/stripe-plan";
import type { ProductPlanId } from "@/lib/workspace-plan";
import { normalizeProductPlan } from "@/lib/workspace-plan";
import { RANK } from "@/lib/plan-upgrade";
import {
  loadStripeConfig,
  saveStripeSettings,
  type StripeRuntimeConfig,
} from "@/lib/stripe-settings.server";

const CATALOG_PLANS = [
  { id: "comecar" as const, name: "Começar", amount: 19700 },
  { id: "recepcao" as const, name: "Recepção", amount: 29700 },
  { id: "operacao" as const, name: "Operação", amount: 49700 },
];

let stripeSingleton: Stripe | null = null;
let stripeSingletonKey = "";

export async function getStripe(): Promise<Stripe> {
  const cfg = await loadStripeConfig();
  const key = cfg.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Pagamento ainda não está configurado.");
  if (!stripeSingleton || stripeSingletonKey !== key) {
    stripeSingleton = new Stripe(key);
    stripeSingletonKey = key;
  }
  return stripeSingleton;
}

export function appPublicUrl(): string {
  const raw =
    process.env.PUBLIC_APP_URL ||
    process.env.APP_PUBLIC_URL ||
    process.env.VITE_PUBLIC_APP_URL ||
    "https://www.chatzen.online";
  return raw.replace(/\/$/, "");
}

function customerIdOf(sub: Stripe.Subscription): string {
  return typeof sub.customer === "string" ? sub.customer : sub.customer.id;
}

function priceIdOf(sub: Stripe.Subscription): string | null {
  const price = sub.items.data[0]?.price;
  return typeof price === "string" ? price : (price?.id ?? null);
}

function itemIdOf(sub: Stripe.Subscription): string | null {
  return sub.items.data[0]?.id ?? null;
}

export async function applySubscriptionToProfile(sub: Stripe.Subscription): Promise<void> {
  const customerId = customerIdOf(sub);
  let ownerId = sub.metadata?.owner_user_id?.trim() || "";
  if (!ownerId) {
    const { data } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("stripe_customer_id", customerId)
      .maybeSingle();
    ownerId = (data as { id?: string } | null)?.id ?? "";
  }
  if (!ownerId) {
    console.warn("[stripe] assinatura sem workspace:", sub.id);
    return;
  }

  const cfg = await loadStripeConfig();
  const priceId = priceIdOf(sub);
  const plan =
    planFromPriceId(priceId, cfg) ??
    (sub.metadata?.plan ? normalizeProductPlan(sub.metadata.plan) : null);
  if (!plan) {
    console.warn("[stripe] price sem plano mapeado:", priceId, sub.id);
    return;
  }

  const paid = hasPaidEntitlement(sub.status);
  const { data: current } = await supabaseAdmin
    .from("profiles")
    .select("first_paid_at")
    .eq("id", ownerId)
    .maybeSingle();
  const alreadyPaid = Boolean(
    (current as { first_paid_at?: string | null } | null)?.first_paid_at,
  );

  const patch: Record<string, unknown> = {
    stripe_customer_id: customerId,
    stripe_subscription_id: sub.id,
    stripe_price_id: priceId,
    subscription_status: sub.status,
    plan,
    capabilities: paid ? capabilitiesForPlan(plan) : UNPAID_CAPABILITIES,
  };
  if (paid && !alreadyPaid) patch.first_paid_at = new Date().toISOString();

  const { error } = await supabaseAdmin.from("profiles").update(patch).eq("id", ownerId);
  if (error) console.warn("[stripe] gravar perfil falhou:", error.message);
}

export async function applyCanceledSubscription(customerId: string, subscriptionId: string) {
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq("stripe_subscription_id", subscriptionId)
    .maybeSingle();
  const ownerId =
    (data as { id?: string } | null)?.id ??
    (
      await supabaseAdmin
        .from("profiles")
        .select("id")
        .eq("stripe_customer_id", customerId)
        .maybeSingle()
    ).data?.id;
  if (!ownerId) return;
  const { error } = await supabaseAdmin
    .from("profiles")
    .update({
      subscription_status: "canceled",
      stripe_subscription_id: null,
      capabilities: UNPAID_CAPABILITIES,
    })
    .eq("id", ownerId);
  if (error) console.warn("[stripe] cancelar perfil falhou:", error.message);
}

export async function ensureStripeCustomer(ownerId: string, email: string | null): Promise<string> {
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("stripe_customer_id, email")
    .eq("id", ownerId)
    .maybeSingle();
  const existing = (data as { stripe_customer_id?: string | null } | null)?.stripe_customer_id;
  if (existing) return existing;

  const stripe = await getStripe();
  const customer = await stripe.customers.create({
    email: email || (data as { email?: string | null } | null)?.email || undefined,
    metadata: { owner_user_id: ownerId },
  });
  const { error } = await supabaseAdmin
    .from("profiles")
    .update({ stripe_customer_id: customer.id })
    .eq("id", ownerId);
  if (error) throw new Error(error.message);
  return customer.id;
}

export async function assertBillingManager(userId: string, ownerId: string) {
  const { data: support } = await supabaseAdmin
    .from("support_sessions")
    .select("id")
    .eq("supporter_user_id", userId)
    .maybeSingle();
  if (support) throw new Error("Não dá para assinar no modo suporte.");

  const { data: role } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "manager")
    .maybeSingle();
  if (!role) throw new Error("Apenas managers podem gerenciar a assinatura.");
  if (userId !== ownerId) {
    const { data: member } = await supabaseAdmin
      .from("workspace_members")
      .select("role")
      .eq("workspace_owner_id", ownerId)
      .eq("member_user_id", userId)
      .eq("active", true)
      .maybeSingle();
    if ((member as { role?: string } | null)?.role !== "manager") {
      throw new Error("Apenas managers podem gerenciar a assinatura.");
    }
  }
}

export async function startCheckoutOrUpgrade(opts: {
  ownerId: string;
  email: string | null;
  plan: ProductPlanId;
}): Promise<{ url: string } | { updated: true }> {
  const cfg = await loadStripeConfig();
  if (!stripeCatalogReady(cfg)) {
    throw new Error("Pagamento ainda não está configurado.");
  }
  const stripe = await getStripe();
  const priceId = priceIdForPlan(opts.plan, cfg);
  const customerId = await ensureStripeCustomer(opts.ownerId, opts.email);

  const { data: row } = await supabaseAdmin
    .from("profiles")
    .select("plan, stripe_subscription_id, subscription_status")
    .eq("id", opts.ownerId)
    .maybeSingle();
  const currentPlan = normalizeProductPlan((row as { plan?: unknown } | null)?.plan);
  const subId = (row as { stripe_subscription_id?: string | null } | null)
    ?.stripe_subscription_id;
  const status = (row as { subscription_status?: string | null } | null)?.subscription_status;
  const live = status === "active" || status === "trialing" || status === "past_due";

  if (live && subId) {
    if (opts.plan === currentPlan) {
      throw new Error("Você já está neste plano.");
    }
    if (RANK[opts.plan] < RANK[currentPlan]) {
      throw new Error("Para reduzir o plano, use Gerenciar assinatura. A mudança entra no próximo ciclo.");
    }
    const sub = await stripe.subscriptions.retrieve(subId);
    const itemId = itemIdOf(sub);
    if (!itemId) throw new Error("Assinatura sem item no Stripe.");
    await stripe.subscriptions.update(subId, {
      items: [{ id: itemId, price: priceId }],
      proration_behavior: "always_invoice",
      metadata: { owner_user_id: opts.ownerId, plan: opts.plan },
    });
    const fresh = await stripe.subscriptions.retrieve(subId);
    await applySubscriptionToProfile(fresh);
    return { updated: true };
  }

  const base = appPublicUrl();
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    client_reference_id: opts.ownerId,
    locale: "pt-BR",
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${base}/settings/plano?ok=1&sid={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/settings/plano`,
    metadata: { owner_user_id: opts.ownerId, plan: opts.plan },
    subscription_data: {
      metadata: { owner_user_id: opts.ownerId, plan: opts.plan },
    },
  });
  if (!session.url) throw new Error("Stripe não devolveu a URL do Checkout.");
  return { url: session.url };
}

export async function startPortalSession(ownerId: string): Promise<{ url: string }> {
  const cfg = await loadStripeConfig();
  if (!cfg.STRIPE_SECRET_KEY) {
    throw new Error("Pagamento ainda não está configurado.");
  }
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("stripe_customer_id")
    .eq("id", ownerId)
    .maybeSingle();
  const customerId = (data as { stripe_customer_id?: string | null } | null)
    ?.stripe_customer_id;
  if (!customerId) throw new Error("Nenhuma assinatura para gerenciar ainda.");

  const stripe = await getStripe();
  const configuration = cfg.STRIPE_PORTAL_CONFIGURATION_ID || undefined;
  const session = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: `${appPublicUrl()}/settings/plano`,
    ...(configuration ? { configuration } : {}),
  });
  return { url: session.url };
}

export async function constructStripeEvent(
  rawBody: string,
  signature: string | null,
): Promise<Stripe.Event> {
  const cfg = await loadStripeConfig();
  const secret = cfg.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new Error("Falta STRIPE_WEBHOOK_SECRET.");
  if (!signature) throw new Error("Assinatura ausente.");
  const stripe = await getStripe();
  return stripe.webhooks.constructEvent(rawBody, signature, secret);
}

export async function ensureStripeCatalog(): Promise<{
  prices: Record<ProductPlanId, string>;
  portalConfigurationId: string;
}> {
  const stripe = await getStripe();
  const prices = {} as Record<ProductPlanId, string>;
  const existing = await stripe.prices.list({
    active: true,
    limit: 100,
    type: "recurring",
  });

  for (const plan of CATALOG_PLANS) {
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
    }
    prices[plan.id] = price.id;
  }

  const cfg = await loadStripeConfig();
  let portalConfigurationId = cfg.STRIPE_PORTAL_CONFIGURATION_ID;
  if (!portalConfigurationId) {
    const products = await Promise.all(
      CATALOG_PLANS.map(async (plan) => {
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
          schedule_at_period_end: {
            conditions: [{ type: "decreasing_item_amount" }],
          },
        },
      },
    });
    portalConfigurationId = config.id;
  }

  await saveStripeSettings({
    stripe_price_comecar: prices.comecar,
    stripe_price_recepcao: prices.recepcao,
    stripe_price_operacao: prices.operacao,
    stripe_portal_configuration_id: portalConfigurationId,
  });

  return { prices, portalConfigurationId };
}

export { stripeCatalogReady };
export type { StripeRuntimeConfig };
