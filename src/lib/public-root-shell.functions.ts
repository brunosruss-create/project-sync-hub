import { createServerFn } from "@tanstack/react-start";
import { requiresRejectCookieOption } from "@/lib/gdpr-consent-region";

/** País da borda, UI do banner de cookies e pixel público — só servidor. */
export const getPublicRootShell = createServerFn({ method: "GET" }).handler(async () => {
  const { requestCountry } = await import("@/lib/billing-currency.server");
  const { loadMetaAdsConfig } = await import("@/lib/meta-ads-settings.server");
  const cfg = await loadMetaAdsConfig();
  const geoCountry = requestCountry();
  return {
    geoCountry,
    gdprCookieUi: requiresRejectCookieOption(geoCountry),
    metaPixelId: cfg.META_PIXEL_ID || null,
  };
});
