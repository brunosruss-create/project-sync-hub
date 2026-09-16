import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { billingCurrencyFromCookie, billingCurrencyForCountry } from "@/lib/billing-pricing";

export const getSuggestedBillingCurrency = createServerFn({ method: "GET" }).handler(async () => {
  const saved = billingCurrencyFromCookie(getRequestHeader("cookie"));
  if (saved) return { currency: saved };

  const country =
    getRequestHeader("x-vercel-ip-country") ?? getRequestHeader("cf-ipcountry") ?? null;
  return { currency: billingCurrencyForCountry(country) };
});
