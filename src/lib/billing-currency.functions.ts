import { createServerFn } from "@tanstack/react-start";
import { billingCurrencyForCountry } from "@/lib/billing-pricing";
import { isBusinessCountry } from "@/lib/business-country";

export const getSuggestedBillingCurrency = createServerFn({ method: "GET" }).handler(async () => {
  const { requestCountry } = await import("@/lib/billing-currency.server");
  const country = requestCountry();
  return {
    currency: billingCurrencyForCountry(country),
    country,
  };
});

/**
 * Só o país, para o onboarding pré-selecionar o select de Identidade.
 * Devolve null quando a borda não informou ou o país não está na lista curada
 * — melhor o lojista escolher que a gente chutar Brasil.
 */
export const getDetectedCountry = createServerFn({ method: "GET" }).handler(async () => {
  const { requestCountry } = await import("@/lib/billing-currency.server");
  const country = requestCountry();
  return { country: isBusinessCountry(country) ? country : null };
});
