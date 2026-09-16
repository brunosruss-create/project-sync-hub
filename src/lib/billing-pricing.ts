import type { UiLocale } from "@/i18n";
import type { ProductPlanId } from "@/lib/workspace-plan";

export const BILLING_CURRENCIES = ["brl", "usd", "eur"] as const;
export type BillingCurrency = (typeof BILLING_CURRENCIES)[number];

export const BILLING_CURRENCY_COOKIE = "chatzen_currency";

export const PLAN_PRICE_MINOR: Record<ProductPlanId, Record<BillingCurrency, number>> = {
  comecar: { brl: 19_700, usd: 3_900, eur: 4_500 },
  recepcao: { brl: 29_700, usd: 6_900, eur: 7_900 },
  operacao: { brl: 49_700, usd: 9_900, eur: 11_900 },
};

const EUROZONE_COUNTRIES = new Set([
  "AT",
  "BE",
  "HR",
  "CY",
  "EE",
  "FI",
  "FR",
  "DE",
  "GR",
  "IE",
  "IT",
  "LV",
  "LT",
  "LU",
  "MT",
  "NL",
  "PT",
  "SK",
  "SI",
  "ES",
]);

export function parseBillingCurrency(value: unknown): BillingCurrency | null {
  const normalized = typeof value === "string" ? value.trim().toLowerCase() : "";
  return (BILLING_CURRENCIES as readonly string[]).includes(normalized)
    ? (normalized as BillingCurrency)
    : null;
}

export function billingCurrencyForCountry(countryCode: string | null | undefined): BillingCurrency {
  const country = countryCode?.trim().toUpperCase() ?? "";
  if (country === "BR") return "brl";
  if (EUROZONE_COUNTRIES.has(country)) return "eur";
  return "usd";
}

export function formatPlanPrice(
  plan: ProductPlanId,
  currency: BillingCurrency,
  locale: UiLocale,
): string {
  const bcp47 = locale === "en" ? "en-US" : locale === "es" ? "es-419" : "pt-BR";
  return new Intl.NumberFormat(bcp47, {
    style: "currency",
    currency: currency.toUpperCase(),
    // Sem isto o es-419 imprime "USD 39" / "BRL 197" em vez do símbolo.
    currencyDisplay: "narrowSymbol",
    maximumFractionDigits: 0,
  }).format(PLAN_PRICE_MINOR[plan][currency] / 100);
}

export function persistBillingCurrency(currency: BillingCurrency): void {
  if (typeof document === "undefined") return;
  document.cookie = `${BILLING_CURRENCY_COOKIE}=${currency}; Max-Age=31536000; Path=/; SameSite=Lax`;
}

export function billingCurrencyFromCookie(
  cookieHeader: string | null | undefined,
): BillingCurrency | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key !== BILLING_CURRENCY_COOKIE) continue;
    try {
      return parseBillingCurrency(decodeURIComponent(value.join("=")));
    } catch {
      return null;
    }
  }
  return null;
}

export function readPersistedBillingCurrency(): BillingCurrency | null {
  return typeof document === "undefined" ? null : billingCurrencyFromCookie(document.cookie);
}
