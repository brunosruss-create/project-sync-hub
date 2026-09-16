import { PRODUCT_PLAN_LABELS, type ProductPlanId } from "@/lib/workspace-plan";
import { PLAN_PRICE_MINOR, type BillingCurrency } from "@/lib/billing-pricing";

export const META_PIXEL_PUBLIC_EVENTS = ["PageView", "ViewContent", "InitiateCheckout"] as const;

export const META_CONVERSION_EVENTS = ["Purchase", "Subscribe"] as const;

export type MetaPublicEvent = (typeof META_PIXEL_PUBLIC_EVENTS)[number];
export type MetaConversionEvent = (typeof META_CONVERSION_EVENTS)[number];
export type MetaStandardEvent = MetaPublicEvent | MetaConversionEvent;

export const PLAN_PRICE_BRL: Record<ProductPlanId, number> = {
  comecar: PLAN_PRICE_MINOR.comecar.brl / 100,
  recepcao: PLAN_PRICE_MINOR.recepcao.brl / 100,
  operacao: PLAN_PRICE_MINOR.operacao.brl / 100,
};

/** Card "Operação" na landing ainda usa o id antigo `clinica`. */
export function marketingPlanToProductId(id: string): ProductPlanId {
  if (id === "recepcao") return "recepcao";
  if (id === "clinica" || id === "operacao") return "operacao";
  return "comecar";
}

export function isMetaPublicEvent(value: string): value is MetaPublicEvent {
  return (META_PIXEL_PUBLIC_EVENTS as readonly string[]).includes(value);
}

export function conversionEventId(base: string, event: MetaConversionEvent): string {
  return `${base}.${event}`;
}

export function conversionCustomData(
  plan: ProductPlanId,
  currency: BillingCurrency = "brl",
): {
  value: number;
  currency: string;
  content_ids: string[];
  content_type: "product";
  content_name: string;
} {
  return {
    value: PLAN_PRICE_MINOR[plan][currency] / 100,
    currency: currency.toUpperCase(),
    content_ids: [plan],
    content_type: "product",
    content_name: PRODUCT_PLAN_LABELS[plan],
  };
}

export function viewContentCustomData(plan: ProductPlanId, currency: BillingCurrency = "brl") {
  return conversionCustomData(plan, currency);
}

/** Primeira fatura do Checkout já vai em checkout.session.completed — evita Purchase duplicado. */
export function shouldSendInvoicePaidConversion(billingReason: string | null | undefined): boolean {
  return billingReason === "subscription_cycle";
}

export function isLikelyPixelId(value: string): boolean {
  return /^\d{5,20}$/.test(value.trim());
}

export function parseMetaCookies(cookieHeader: string | null | undefined): {
  fbp?: string;
  fbc?: string;
} {
  if (!cookieHeader) return {};
  let fbp: string | undefined;
  let fbc: string | undefined;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (!value) continue;
    if (key === "_fbp") fbp = value;
    if (key === "_fbc") fbc = value;
  }
  return { fbp, fbc };
}

export function fbcFromFbclid(
  fbclid: string | null | undefined,
  now = Date.now(),
): string | undefined {
  const id = fbclid?.trim() ?? "";
  if (!id) return undefined;
  return `fb.1.${now}.${id}`;
}
