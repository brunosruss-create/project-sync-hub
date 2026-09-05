// Credenciais Stripe em public.global_settings, iguais ao Gemini:
// Super Admin cola em /super-admin/billing. Env var só como fallback.

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { stripeCatalogReady } from "@/lib/stripe-plan";

export const STRIPE_SETTING_KEYS = [
  "stripe_secret_key",
  "stripe_webhook_secret",
  "stripe_price_comecar",
  "stripe_price_recepcao",
  "stripe_price_operacao",
  "stripe_portal_configuration_id",
] as const;

export type StripeSettingKey = (typeof STRIPE_SETTING_KEYS)[number];

export type StripeRuntimeConfig = {
  STRIPE_SECRET_KEY: string;
  STRIPE_WEBHOOK_SECRET: string;
  STRIPE_PRICE_COMECAR: string;
  STRIPE_PRICE_RECEPCAO: string;
  STRIPE_PRICE_OPERACAO: string;
  STRIPE_PORTAL_CONFIGURATION_ID: string;
};

const DB_TO_ENV: Record<StripeSettingKey, keyof StripeRuntimeConfig> = {
  stripe_secret_key: "STRIPE_SECRET_KEY",
  stripe_webhook_secret: "STRIPE_WEBHOOK_SECRET",
  stripe_price_comecar: "STRIPE_PRICE_COMECAR",
  stripe_price_recepcao: "STRIPE_PRICE_RECEPCAO",
  stripe_price_operacao: "STRIPE_PRICE_OPERACAO",
  stripe_portal_configuration_id: "STRIPE_PORTAL_CONFIGURATION_ID",
};

let cache: { cfg: StripeRuntimeConfig; expiresAt: number } | null = null;
const TTL_MS = 30_000;

function emptyConfig(): StripeRuntimeConfig {
  return {
    STRIPE_SECRET_KEY: "",
    STRIPE_WEBHOOK_SECRET: "",
    STRIPE_PRICE_COMECAR: "",
    STRIPE_PRICE_RECEPCAO: "",
    STRIPE_PRICE_OPERACAO: "",
    STRIPE_PORTAL_CONFIGURATION_ID: "",
  };
}

function fromEnv(): StripeRuntimeConfig {
  const env = process.env;
  return {
    STRIPE_SECRET_KEY: env.STRIPE_SECRET_KEY?.trim() ?? "",
    STRIPE_WEBHOOK_SECRET: env.STRIPE_WEBHOOK_SECRET?.trim() ?? "",
    STRIPE_PRICE_COMECAR: env.STRIPE_PRICE_COMECAR?.trim() ?? "",
    STRIPE_PRICE_RECEPCAO: env.STRIPE_PRICE_RECEPCAO?.trim() ?? "",
    STRIPE_PRICE_OPERACAO: env.STRIPE_PRICE_OPERACAO?.trim() ?? "",
    STRIPE_PORTAL_CONFIGURATION_ID: env.STRIPE_PORTAL_CONFIGURATION_ID?.trim() ?? "",
  };
}

export function invalidateStripeSettingsCache(): void {
  cache = null;
}

export async function loadStripeConfig(): Promise<StripeRuntimeConfig> {
  const now = Date.now();
  if (cache && cache.expiresAt > now) return cache.cfg;

  const fallback = fromEnv();
  const { data } = await supabaseAdmin
    .from("global_settings")
    .select("key,value")
    .in("key", [...STRIPE_SETTING_KEYS]);

  const cfg = emptyConfig();
  for (const key of STRIPE_SETTING_KEYS) {
    const envKey = DB_TO_ENV[key];
    cfg[envKey] = fallback[envKey];
  }
  for (const row of data ?? []) {
    const key = (row as { key: string }).key as StripeSettingKey;
    const envKey = DB_TO_ENV[key];
    if (!envKey) continue;
    const value = ((row as { value?: string | null }).value ?? "").trim();
    if (value) cfg[envKey] = value;
  }

  cache = { cfg, expiresAt: now + TTL_MS };
  return cfg;
}

export async function saveStripeSettings(
  patch: Partial<Record<StripeSettingKey, string>>,
): Promise<void> {
  const rows = Object.entries(patch)
    .filter((entry): entry is [StripeSettingKey, string] => {
      const [key, value] = entry;
      return (
        (STRIPE_SETTING_KEYS as readonly string[]).includes(key) &&
        typeof value === "string" &&
        value.trim().length > 0
      );
    })
    .map(([key, value]) => ({
      key,
      value: value.trim(),
      updated_at: new Date().toISOString(),
    }));
  if (rows.length === 0) return;
  const { error } = await supabaseAdmin.from("global_settings").upsert(rows, { onConflict: "key" });
  if (error) throw new Error(error.message);
  invalidateStripeSettingsCache();
}

export function maskSecret(value: string | null | undefined): string | null {
  const raw = value?.trim() ?? "";
  if (!raw) return null;
  return raw.length <= 4 ? "••••" : `••••${raw.slice(-4)}`;
}

export { stripeCatalogReady };
