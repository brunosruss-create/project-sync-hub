import * as React from "react";
import { useServerFn } from "@tanstack/react-start";
import { conversionCustomData, conversionEventId } from "@/lib/meta-ads";
import { reportCheckoutConversion } from "@/lib/meta-ads.functions";
import { getPublicMetaPixel } from "@/lib/meta-ads-public.functions";
import { ensureMetaPixel, newMetaEventId, readMetaCookies, trackMetaPixel } from "@/lib/meta-pixel";
import { getSuggestedBillingCurrency } from "@/lib/billing-currency.functions";
import { useMarketingConsent } from "@/hooks/use-marketing-consent";
import type { ProductPlanId } from "@/lib/workspace-plan";

const fired = new Set<string>();

function storageKey(sid: string | undefined) {
  return `meta-purchase:${sid || "ok"}`;
}

export function CheckoutMetaConversion({ sid, plan }: { sid?: string; plan: ProductPlanId }) {
  const allowed = useMarketingConsent();
  const getPixel = useServerFn(getPublicMetaPixel);
  const report = useServerFn(reportCheckoutConversion);
  const suggestCurrency = useServerFn(getSuggestedBillingCurrency);

  React.useEffect(() => {
    if (!allowed) return;
    const key = storageKey(sid);
    if (fired.has(key)) return;
    try {
      if (sessionStorage.getItem(key) === "done") return;
    } catch {
      /* private mode */
    }

    void (async () => {
      const { pixelId } = await getPixel();
      if (!pixelId || fired.has(key)) return;
      fired.add(key);
      const eventBase = sid?.trim() || newMetaEventId();
      const cookies = readMetaCookies();
      ensureMetaPixel(pixelId);
      const { currency } = await suggestCurrency();
      const params = conversionCustomData(plan, currency);
      trackMetaPixel("Purchase", params, conversionEventId(eventBase, "Purchase"));
      trackMetaPixel("Subscribe", params, conversionEventId(eventBase, "Subscribe"));
      try {
        sessionStorage.setItem(key, "done");
      } catch {
        /* private mode */
      }
      try {
        await report({
          data: {
            eventId: eventBase,
            plan,
            fbp: cookies.fbp,
            fbc: cookies.fbc,
            sourceUrl: window.location.href,
          },
        });
      } catch {
        /* webhook ainda é a fonte da verdade */
      }
    })();
  }, [allowed, sid, plan, getPixel, report, suggestCurrency]);

  return null;
}
