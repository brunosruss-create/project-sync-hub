import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { LandingPage } from "@/features/marketing/landing-page";
import { persistReferralFromSearch } from "@/lib/affiliate-commission";
import { getSuggestedBillingCurrency } from "@/lib/billing-currency.functions";
import { getPublicMetaPixel } from "@/lib/meta-ads-public.functions";
import { getPlatformBrand } from "@/lib/platform-brand.functions";

export const Route = createFileRoute("/")({
  loader: async () => {
    const [brand, meta, billing] = await Promise.all([
      getPlatformBrand(),
      getPublicMetaPixel(),
      getSuggestedBillingCurrency(),
    ]);
    return { brand, pixelId: meta.pixelId, suggestedCurrency: billing.currency };
  },
  component: Home,
});

function Home() {
  const { brand, pixelId, suggestedCurrency } = Route.useLoaderData();
  React.useEffect(() => {
    persistReferralFromSearch(new URLSearchParams(window.location.search));
  }, []);
  return <LandingPage brand={brand} pixelId={pixelId} suggestedCurrency={suggestedCurrency} />;
}
