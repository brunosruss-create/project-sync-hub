import * as React from "react";
import { useServerFn } from "@tanstack/react-start";
import { conversionCustomData, conversionEventId } from "@/lib/meta-ads";
import { reportCheckoutConversion } from "@/lib/meta-ads.functions";
import { getPublicMetaPixel } from "@/lib/meta-ads-public.functions";
import { ensureMetaPixel, newMetaEventId, readMetaCookies, trackMetaPixel } from "@/lib/meta-pixel";
import type { ProductPlanId } from "@/lib/workspace-plan";

function storageKey(sid: string | undefined) {
  return `meta-purchase:${sid || "ok"}`;
}

export function CheckoutMetaConversion({
  sid,
  plan,
}: {
  sid?: string;
  plan: ProductPlanId;
}) {
  const getPixel = useServerFn(getPublicMetaPixel);
  const report = useServerFn(reportCheckoutConversion);

  React.useEffect(() => {
    const key = storageKey(sid);
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* private mode */
    }

    let cancelled = false;
    void (async () => {
      const { pixelId } = await getPixel();
      if (cancelled || !pixelId) return;
      const eventBase = sid?.trim() || newMetaEventId();
      const cookies = readMetaCookies();
      ensureMetaPixel(pixelId);
      let resolvedPlan = plan;
      try {
        const result = await report({
          data: {
            eventId: eventBase,
            plan,
            fbp: cookies.fbp,
            fbc: cookies.fbc,
            sourceUrl: window.location.href,
          },
        });
        resolvedPlan = result.plan;
      } catch {
        /* webhook ainda é a fonte da verdade */
      }
      if (cancelled) return;
      const params = conversionCustomData(resolvedPlan);
      trackMetaPixel("Purchase", params, conversionEventId(eventBase, "Purchase"));
      trackMetaPixel("Subscribe", params, conversionEventId(eventBase, "Subscribe"));
    })();

    return () => {
      cancelled = true;
    };
  }, [sid, plan, getPixel, report]);

  return null;
}
