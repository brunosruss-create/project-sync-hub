import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { LandingPage } from "@/features/marketing/landing-page";
import { landingSeo } from "@/features/marketing/landing-i18n";
import { persistReferralFromSearch } from "@/lib/affiliate-commission";
import { getSuggestedBillingCurrency } from "@/lib/billing-currency.functions";
import { getPublicMetaPixel } from "@/lib/meta-ads-public.functions";
import { getPlatformBrand } from "@/lib/platform-brand.functions";
import { getPublicChatzenSalesWhatsApp } from "@/lib/chatzen-sales-whatsapp.functions";
import { persistPublicLocale } from "@/i18n/public-locale";

export const Route = createFileRoute("/es")({
  head: () => {
    const seo = landingSeo("es");
    return {
      meta: [{ title: seo.title }, { name: "description", content: seo.description }],
    };
  },
  loader: async () => {
    const [brand, meta, billing, salesWa] = await Promise.all([
      getPlatformBrand(),
      getPublicMetaPixel(),
      getSuggestedBillingCurrency(),
      getPublicChatzenSalesWhatsApp(),
    ]);
    return {
      brand,
      pixelId: meta.pixelId,
      suggestedCurrency: billing.currency,
      detectedCountry: billing.country ?? null,
      salesWhatsAppE164: salesWa.e164,
    };
  },
  component: EsHome,
});

function EsHome() {
  const { brand, pixelId, suggestedCurrency, detectedCountry, salesWhatsAppE164 } =
    Route.useLoaderData();
  React.useEffect(() => {
    persistPublicLocale("es");
    persistReferralFromSearch(new URLSearchParams(window.location.search));
  }, []);
  return (
    <LandingPage
      brand={brand}
      pixelId={pixelId}
      suggestedCurrency={suggestedCurrency}
      detectedCountry={detectedCountry}
      salesWhatsAppE164={salesWhatsAppE164}
    />
  );
}
