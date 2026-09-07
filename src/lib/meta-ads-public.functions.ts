import { createServerFn } from "@tanstack/react-start";

export const getPublicMetaPixel = createServerFn({ method: "POST" }).handler(async () => {
  const { loadMetaAdsConfig } = await import("@/lib/meta-ads-settings.server");
  const cfg = await loadMetaAdsConfig();
  return { pixelId: cfg.META_PIXEL_ID || null };
});
