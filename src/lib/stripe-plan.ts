import {
  PRODUCT_PLAN_IDS,
  type ProductPlanId,
} from "@/lib/workspace-plan";
import type { WorkspaceCapabilities } from "@/lib/workspace-capabilities";

export const STRIPE_PRICE_ENV: Record<ProductPlanId, string> = {
  comecar: "STRIPE_PRICE_COMECAR",
  recepcao: "STRIPE_PRICE_RECEPCAO",
  operacao: "STRIPE_PRICE_OPERACAO",
};

export const PAID_SUBSCRIPTION_STATUSES = [
  "active",
  "trialing",
  "past_due",
  "comped",
] as const;

export const UNPAID_CAPABILITIES: WorkspaceCapabilities = {
  chat_whatsapp_qr: false,
  chat_whatsapp_cloud: false,
  chat_instagram: false,
  chat_messenger: false,
  publish_social: false,
  comment_to_dm: false,
  departments: false,
  rotation: false,
  meta_templates: false,
};

/** Sem status = legado (workspace antigo). incomplete/canceled/unpaid = sem entitlement. */
export function hasPaidEntitlement(status: string | null | undefined): boolean {
  if (status == null || status === "") return true;
  return (PAID_SUBSCRIPTION_STATUSES as readonly string[]).includes(status);
}

export function priceIdForPlan(
  plan: ProductPlanId,
  env: NodeJS.Dict<string> = process.env,
): string {
  const key = STRIPE_PRICE_ENV[plan];
  const id = env[key]?.trim() ?? "";
  if (!id) throw new Error(`Falta a variável ${key} com o Price ID do Stripe.`);
  return id;
}

export function planFromPriceId(
  priceId: string | null | undefined,
  env: NodeJS.Dict<string> = process.env,
): ProductPlanId | null {
  if (!priceId) return null;
  for (const plan of PRODUCT_PLAN_IDS) {
    if (env[STRIPE_PRICE_ENV[plan]]?.trim() === priceId) return plan;
  }
  return null;
}

export function stripeCatalogReady(env: NodeJS.Dict<string> = process.env): boolean {
  return Boolean(
    env.STRIPE_SECRET_KEY?.trim() &&
      env.STRIPE_PRICE_COMECAR?.trim() &&
      env.STRIPE_PRICE_RECEPCAO?.trim() &&
      env.STRIPE_PRICE_OPERACAO?.trim(),
  );
}
