import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { billingCurrencyFromCookie, billingCurrencyForCountry } from "@/lib/billing-pricing";
import { isBusinessCountry } from "@/lib/business-country";

/** País do request pela borda. Null quando roda fora de Vercel/Cloudflare. */
function requestCountry(): string | null {
  const raw = getRequestHeader("x-vercel-ip-country") ?? getRequestHeader("cf-ipcountry") ?? null;
  return raw ? raw.trim().toUpperCase() : null;
}

export const getSuggestedBillingCurrency = createServerFn({ method: "GET" }).handler(async () => {
  const country = requestCountry();
  const saved = billingCurrencyFromCookie(getRequestHeader("cookie"));
  // A moeda salva ganha do IP (o lojista já escolheu), mas o país continua
  // valendo: o onboarding pré-seleciona por ele.
  return {
    currency: saved ?? billingCurrencyForCountry(country),
    country,
  };
});

/**
 * Só o país, para o onboarding pré-selecionar o select de Identidade.
 * Devolve null quando a borda não informou ou o país não está na lista curada
 * — melhor o lojista escolher que a gente chutar Brasil.
 */
export const getDetectedCountry = createServerFn({ method: "GET" }).handler(async () => {
  const country = requestCountry();
  return { country: isBusinessCountry(country) ? country : null };
});
