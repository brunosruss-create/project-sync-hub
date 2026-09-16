import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { LandingPage } from "@/features/marketing/landing-page";
import { persistReferralFromSearch } from "@/lib/affiliate-commission";
import { getPublicMetaPixel } from "@/lib/meta-ads-public.functions";
import { getPlatformBrand } from "@/lib/platform-brand.functions";
import { persistPublicLocale } from "@/i18n/public-locale";

export const Route = createFileRoute("/es")({
  loader: async () => {
    const [brand, meta] = await Promise.all([getPlatformBrand(), getPublicMetaPixel()]);
    return { brand, pixelId: meta.pixelId };
  },
  component: EsHome,
});

function EsHome() {
  const { brand, pixelId } = Route.useLoaderData();
  React.useEffect(() => {
    persistPublicLocale("es");
    persistReferralFromSearch(new URLSearchParams(window.location.search));
  }, []);
  return <LandingPage brand={brand} pixelId={pixelId} />;
}
