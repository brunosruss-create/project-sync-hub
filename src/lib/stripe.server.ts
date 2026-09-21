import Stripe from "stripe";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { PLAN_PRICE_MINOR, type BillingCurrency } from "@/lib/billing-pricing";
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
import { loadAffiliateIdForOwner } from "@/lib/affiliates.server";
import { loadOwnerI18n, stripeCheckoutLocale } from "@/lib/workspace-i18n.server";
import {
  loadStripeConfig,
  saveStripeSettings,
  type StripeRuntimeConfig,
} from "@/lib/stripe-settings.server";

const CATALOG_PLANS = [
  { id: "comecar" as const, name: "Começar" },
  { id: "recepcao" as const, name: "Recepção" },
  { id: "operacao" as const, name: "Operação" },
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
  const alreadyPaid = Boolean((current as { first_paid_at?: string | null } | null)?.first_paid_at);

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

  await enforceZernioForBillingState(ownerId, sub.status);
}

/**
 * Aplica a regra de conexão Zernio conforme o status de cobrança. A Zernio
 * cobra por dia conectado; perder o direito solta a instância. Best-effort:
 * nunca deixa a gravação do perfil falhar por erro de Zernio/fila.
 */
export async function enforceZernioForBillingState(
  ownerId: string,
  status: string | null | undefined,
): Promise<void> {
  try {
    const { zernioActionForStatus, ZERNIO_GRACE_MS } = await import("@/lib/billing-enforcement");
    const action = zernioActionForStatus(status);
    if (action === "disconnect_now") {
      const { disconnectAllZernioForWorkspace } = await import("@/lib/zernio-account-sync.server");
      await disconnectAllZernioForWorkspace(ownerId);
      await cancelPendingZernioDisconnectJob(ownerId);
    } else if (action === "schedule_grace") {
      await scheduleZernioDisconnectJob(ownerId, Date.now() + ZERNIO_GRACE_MS);
    } else {
      await cancelPendingZernioDisconnectJob(ownerId);
    }
  } catch (e) {
    console.warn("[stripe] enforce zernio falhou:", e instanceof Error ? e.message : e);
  }
}

/** Agenda a desconexão da Zernio para daqui a N ms (dedup por workspace). */
async function scheduleZernioDisconnectJob(ownerId: string, runAtMs: number): Promise<void> {
  const { data: existing } = await supabaseAdmin
    .from("message_jobs")
    .select("id")
    .eq("workspace_owner_id", ownerId)
    .eq("job_type", "billing_disconnect_zernio")
    .eq("status", "pending")
    .maybeSingle();
  if (existing?.id) return; // já tem timer rodando; não empilha
  await supabaseAdmin.from("message_jobs").insert({
    workspace_owner_id: ownerId,
    contact_id: null,
    instance_name: "billing",
    job_type: "billing_disconnect_zernio",
    scheduled_at: new Date(runAtMs).toISOString(),
    status: "pending",
    payload: { reason: "past_due_grace" },
  });
}

/** Cancela (soft) o job de desconexão pendente ao voltar a pagar. */
async function cancelPendingZernioDisconnectJob(ownerId: string): Promise<void> {
  await supabaseAdmin
    .from("message_jobs")
    .update({ status: "done", last_error: "billing_recovered" })
    .eq("workspace_owner_id", ownerId)
    .eq("job_type", "billing_disconnect_zernio")
    .eq("status", "pending");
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

  await enforceZernioForBillingState(ownerId, "canceled");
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
  currency?: BillingCurrency;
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
  const subId = (row as { stripe_subscription_id?: string | null } | null)?.stripe_subscription_id;
  const status = (row as { subscription_status?: string | null } | null)?.subscription_status;
  const live = status === "active" || status === "trialing" || status === "past_due";

  if (live && subId) {
    if (opts.plan === currentPlan) {
      throw new Error("Você já está neste plano.");
    }
    if (RANK[opts.plan] < RANK[currentPlan]) {
      throw new Error(
        "Para reduzir o plano, use Gerenciar assinatura. A mudança entra no próximo ciclo.",
      );
    }
    const sub = await stripe.subscriptions.retrieve(subId);
    const itemId = itemIdOf(sub);
    if (!itemId) throw new Error("Assinatura sem item no Stripe.");
    const affId = await loadAffiliateIdForOwner(opts.ownerId);
    const meta: Record<string, string> = {
      owner_user_id: opts.ownerId,
      plan: opts.plan,
      ...(affId ? { affiliate_id: affId } : {}),
    };
    await stripe.subscriptions.update(subId, {
      items: [{ id: itemId, price: priceId }],
      proration_behavior: "always_invoice",
      metadata: { ...sub.metadata, ...meta },
    });
    const fresh = await stripe.subscriptions.retrieve(subId);
    await applySubscriptionToProfile(fresh);
    return { updated: true };
  }

  const base = appPublicUrl();
  const affId = await loadAffiliateIdForOwner(opts.ownerId);
  const meta: Record<string, string> = {
    owner_user_id: opts.ownerId,
    plan: opts.plan,
    ...(affId ? { affiliate_id: affId } : {}),
  };
  const ownerI18n = await loadOwnerI18n(opts.ownerId);
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    client_reference_id: opts.ownerId,
    locale: stripeCheckoutLocale(ownerI18n.uiLocale),
    currency: opts.currency,
    line_items: [{ price: priceId, quantity: 1 }],
    payment_method_types: ["card"],
    wallet_options: {
      link: { display: "never" },
    },
    success_url: `${base}/settings/plano?ok=1&sid={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/settings/plano`,
    metadata: meta,
    subscription_data: {
      metadata: meta,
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
  const customerId = (data as { stripe_customer_id?: string | null } | null)?.stripe_customer_id;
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
    const amounts = PLAN_PRICE_MINOR[plan.id];
    let price = existing.data.find(
      (p) => p.metadata?.plan === plan.id && p.currency === "brl" && p.unit_amount === amounts.brl,
    );
    if (!price) {
      const product = await stripe.products.create({
        name: `chatzen ${plan.name}`,
        metadata: { plan: plan.id },
      });
      price = await stripe.prices.create({
        product: product.id,
        currency: "brl",
        unit_amount: amounts.brl,
        currency_options: {
          usd: { unit_amount: amounts.usd },
          eur: { unit_amount: amounts.eur },
        },
        recurring: { interval: "month" },
        metadata: { plan: plan.id },
      });
    } else {
      price = await stripe.prices.update(price.id, {
        currency_options: {
          usd: { unit_amount: amounts.usd },
          eur: { unit_amount: amounts.eur },
        },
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

function asStripeId(value: unknown): string | null {
  if (typeof value === "string" && value) return value;
  if (value && typeof value === "object" && "id" in value) {
    const id = (value as { id?: unknown }).id;
    if (typeof id === "string" && id) return id;
  }
  return null;
}

function periodEndIso(sub: Stripe.Subscription): string | null {
  const item = sub.items?.data?.[0] as { current_period_end?: number } | undefined;
  const unix =
    item?.current_period_end ??
    (sub as { current_period_end?: number }).current_period_end ??
    sub.cancel_at ??
    null;
  return unix ? new Date(unix * 1000).toISOString() : null;
}

function invoiceRefundTarget(inv: Stripe.Invoice): { paymentIntent?: string; charge?: string } {
  const raw = inv as unknown as Record<string, unknown>;
  const payments = raw.payments as
    { data?: Array<{ payment?: { payment_intent?: unknown; charge?: unknown } }> } | undefined;
  const pay = payments?.data?.[0]?.payment;
  return {
    paymentIntent: asStripeId(raw.payment_intent) ?? asStripeId(pay?.payment_intent) ?? undefined,
    charge:
      asStripeId(raw.charge) ??
      asStripeId(raw.latest_charge) ??
      asStripeId(pay?.charge) ??
      undefined,
  };
}

function alreadyRefundedError(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return /already been refunded|charge_already_refunded|refund.*exceed/i.test(msg);
}

async function refundPaidInvoicesSince(
  stripe: Stripe,
  customerId: string,
  sinceUnix: number,
): Promise<number> {
  const invoices = await stripe.invoices.list({
    customer: customerId,
    status: "paid",
    created: { gte: sinceUnix - 60 },
    limit: 20,
  });
  let refunded = 0;
  for (const inv of invoices.data) {
    const amountPaid = Number((inv as { amount_paid?: number }).amount_paid ?? 0);
    if (amountPaid <= 0) continue;
    const target = invoiceRefundTarget(inv);
    try {
      if (target.paymentIntent) {
        await stripe.refunds.create({
          payment_intent: target.paymentIntent,
          reason: "requested_by_customer",
        });
        refunded += 1;
      } else if (target.charge) {
        await stripe.refunds.create({
          charge: target.charge,
          reason: "requested_by_customer",
        });
        refunded += 1;
      }
    } catch (e) {
      if (alreadyRefundedError(e)) {
        refunded += 1;
        continue;
      }
      throw e;
    }
  }
  return refunded;
}

export type CancelSubscriptionResult = {
  refunded: boolean;
  refundedCount: number;
  atPeriodEnd: boolean;
  periodEndAt: string | null;
};

export async function cancelOwnSubscription(ownerId: string): Promise<CancelSubscriptionResult> {
  const { canCancelStripeSubscription, guaranteeAnchorMs, resolveCancelIntent } =
    await import("@/lib/stripe-guarantee");
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("stripe_customer_id, stripe_subscription_id, first_paid_at, subscription_status")
    .eq("id", ownerId)
    .maybeSingle();
  const row = data as {
    stripe_customer_id?: string | null;
    stripe_subscription_id?: string | null;
    first_paid_at?: string | null;
    subscription_status?: string | null;
  } | null;
  const subId = row?.stripe_subscription_id;
  if (!subId || !canCancelStripeSubscription(row?.subscription_status)) {
    throw new Error("Nenhuma assinatura ativa para cancelar.");
  }

  const stripe = await getStripe();
  const sub = await stripe.subscriptions.retrieve(subId);
  if (sub.status === "canceled") {
    await applyCanceledSubscription(customerIdOf(sub), sub.id);
    throw new Error("Assinatura já cancelada.");
  }
  if (sub.cancel_at_period_end) {
    return {
      refunded: false,
      refundedCount: 0,
      atPeriodEnd: true,
      periodEndAt: periodEndIso(sub),
    };
  }

  const anchor = guaranteeAnchorMs(row?.first_paid_at, sub.created);
  if (resolveCancelIntent(anchor) === "refund_now" && anchor) {
    const refundedCount = await refundPaidInvoicesSince(
      stripe,
      customerIdOf(sub),
      Math.floor(anchor / 1000),
    );
    if (refundedCount === 0) {
      throw new Error("Não achei a cobrança para devolver. Fale com o suporte.");
    }
    await stripe.subscriptions.update(subId, {
      metadata: { ...sub.metadata, guarantee_refunded: "1" },
    });
    const canceled = await stripe.subscriptions.cancel(subId, {
      invoice_now: false,
      prorate: false,
    });
    await applyCanceledSubscription(customerIdOf(canceled), canceled.id);
    return { refunded: true, refundedCount, atPeriodEnd: false, periodEndAt: null };
  }

  const updated = await stripe.subscriptions.update(subId, { cancel_at_period_end: true });
  await applySubscriptionToProfile(updated);
  return {
    refunded: false,
    refundedCount: 0,
    atPeriodEnd: true,
    periodEndAt: periodEndIso(updated),
  };
}

/** Rede: se cancelarem no portal da Stripe ainda nos 7 dias, estorna igual. */
export async function honorGuaranteeOnSubscriptionChange(sub: Stripe.Subscription): Promise<void> {
  if (sub.metadata?.guarantee_refunded === "1") return;
  const canceledNow = sub.status === "canceled" || Boolean(sub.cancel_at_period_end);
  if (!canceledNow) return;

  const { guaranteeAnchorMs, isWithinGuaranteeWindow } = await import("@/lib/stripe-guarantee");
  const customerId = customerIdOf(sub);
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("first_paid_at")
    .eq("stripe_customer_id", customerId)
    .maybeSingle();
  const firstPaidAt = (data as { first_paid_at?: string | null } | null)?.first_paid_at ?? null;
  const anchor = guaranteeAnchorMs(firstPaidAt, sub.created);
  if (!isWithinGuaranteeWindow(anchor) || !anchor) return;

  const stripe = await getStripe();
  const refundedCount = await refundPaidInvoicesSince(
    stripe,
    customerId,
    Math.floor(anchor / 1000),
  );
  if (refundedCount === 0) return;
  await stripe.subscriptions.update(sub.id, {
    metadata: { ...sub.metadata, guarantee_refunded: "1" },
  });
  if (sub.cancel_at_period_end && sub.status !== "canceled") {
    await stripe.subscriptions.cancel(sub.id, { invoice_now: false, prorate: false });
  }
  try {
    const { voidFirstHoldForWorkspace } = await import("@/lib/affiliate-ledger.server");
    const { data: prof } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("stripe_customer_id", customerId)
      .maybeSingle();
    const ownerId = (prof as { id?: string } | null)?.id;
    if (ownerId) await voidFirstHoldForWorkspace(ownerId);
  } catch (e) {
    console.warn("[stripe] void comissão 1ª falhou:", e instanceof Error ? e.message : e);
  }
}

export async function loadSubscriptionCancelPreview(subscriptionId: string): Promise<{
  cancelAtPeriodEnd: boolean;
  periodEndAt: string | null;
  created: number;
}> {
  const stripe = await getStripe();
  const sub = await stripe.subscriptions.retrieve(subscriptionId);
  return {
    cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
    periodEndAt: periodEndIso(sub),
    created: sub.created,
  };
}

export { stripeCatalogReady };
export type { StripeRuntimeConfig };
