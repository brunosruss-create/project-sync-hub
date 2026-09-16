/**
 * Cria (ou reaproveita) os 3 Products/Prices mensais em BRL e uma config
 * do Customer Portal. Grava os IDs em global_settings.
 *
 * Uso: npm run stripe:catalog
 * Lê STRIPE_SECRET_KEY do ambiente ou da chave salva no Super Admin.
 */
import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PLAN_PRICE_MINOR } from "../src/lib/billing-pricing";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const PLANS = [
  { id: "comecar", name: "Começar" },
  { id: "recepcao", name: "Recepção" },
  { id: "operacao", name: "Operação" },
] as const;

const SETTING_KEYS = {
  secret: "stripe_secret_key",
  comecar: "stripe_price_comecar",
  recepcao: "stripe_price_recepcao",
  operacao: "stripe_price_operacao",
  portal: "stripe_portal_configuration_id",
} as const;

function loadEnvFiles(): void {
  for (const name of [".env", ".env.local"]) {
    const path = resolve(REPO_ROOT, name);
    if (!existsSync(path)) continue;
    for (const rawLine of readFileSync(path, "utf8").split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      if (process.env[key]) continue;
      process.env[key] = line
        .slice(eq + 1)
        .trim()
        .replace(/^["']|["']$/g, "");
    }
  }
}

function adminClient() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.APP_SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Falta SUPABASE_URL e a service role no .env.");
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function main() {
  loadEnvFiles();
  const supabase = adminClient();

  let secret = process.env.STRIPE_SECRET_KEY?.trim() ?? "";
  if (!secret) {
    const { data, error } = await supabase
      .from("global_settings")
      .select("value")
      .eq("key", SETTING_KEYS.secret)
      .maybeSingle();
    if (error) throw new Error(error.message);
    secret = (data?.value ?? "").trim();
  }
  if (!secret) {
    console.error("Salve a Secret key em Super Admin → Cobrança e rode de novo.");
    process.exit(1);
  }

  const stripe = new Stripe(secret);
  const prices: Record<string, string> = {};
  const existing = await stripe.prices.list({
    active: true,
    limit: 100,
    type: "recurring",
  });

  for (const plan of PLANS) {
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
    price = await stripe.prices.retrieve(price.id, {
      expand: ["currency_options"],
    });
    if (
      price.currency_options?.usd?.unit_amount !== amounts.usd ||
      price.currency_options?.eur?.unit_amount !== amounts.eur
    ) {
      throw new Error(`Stripe não confirmou USD/EUR no plano ${plan.name}.`);
    }
    console.log(
      `${plan.name}: ${price.id} · BRL ${amounts.brl} · USD ${amounts.usd} · EUR ${amounts.eur}`,
    );
    prices[plan.id] = price.id;
  }

  const { data: portalRow } = await supabase
    .from("global_settings")
    .select("value")
    .eq("key", SETTING_KEYS.portal)
    .maybeSingle();
  let portalId = (portalRow?.value ?? process.env.STRIPE_PORTAL_CONFIGURATION_ID ?? "").trim();

  if (!portalId) {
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
          schedule_at_period_end: {
            conditions: [{ type: "decreasing_item_amount" }],
          },
        },
      },
    });
    portalId = config.id;
    console.log(`portal criado: ${portalId}`);
  } else {
    console.log(`portal já salvo: ${portalId}`);
  }

  const now = new Date().toISOString();
  const { error } = await supabase.from("global_settings").upsert(
    [
      { key: SETTING_KEYS.comecar, value: prices.comecar, updated_at: now },
      { key: SETTING_KEYS.recepcao, value: prices.recepcao, updated_at: now },
      { key: SETTING_KEYS.operacao, value: prices.operacao, updated_at: now },
      { key: SETTING_KEYS.portal, value: portalId, updated_at: now },
    ],
    { onConflict: "key" },
  );
  if (error) throw new Error(error.message);

  console.log("\nPlanos gravados no Super Admin.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
