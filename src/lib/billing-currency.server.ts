import { getRequestHeader } from "@tanstack/react-start/server";
import { billingCurrencyForCountry, type BillingCurrency } from "@/lib/billing-pricing";

/** País do request pela borda. Null quando roda fora de Vercel/Cloudflare. */
export function requestCountry(): string | null {
  const raw = getRequestHeader("x-vercel-ip-country") ?? getRequestHeader("cf-ipcountry") ?? null;
  return raw ? raw.trim().toUpperCase() : null;
}

/** Moeda da assinatura: só o país do IP. Sem cookie e sem query. */
export function billingCurrencyFromRequest(): BillingCurrency {
  return billingCurrencyForCountry(requestCountry());
}
