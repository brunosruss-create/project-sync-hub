import * as React from "react";
import { marketingPlanToProductId, viewContentCustomData } from "@/lib/meta-ads";
import { ensureMetaPixel, newMetaEventId, trackLandingEvent } from "@/lib/meta-pixel";
import type { BillingCurrency } from "@/lib/billing-pricing";
import { useMarketingConsent } from "@/hooks/use-marketing-consent";

let landingPageViewSent = false;
const landingViewedPlans = new Set<string>();

export function useLandingMeta(
  pixelId: string | null | undefined,
  currency: BillingCurrency = "brl",
) {
  const allowed = useMarketingConsent();

  React.useEffect(() => {
    const id = pixelId?.trim() ?? "";
    if (!id || !allowed || landingPageViewSent) return;
    landingPageViewSent = true;
    ensureMetaPixel(id);
    trackLandingEvent("PageView", {}, newMetaEventId());
  }, [pixelId, allowed]);

  React.useEffect(() => {
    const id = pixelId?.trim() ?? "";
    if (!id || !allowed || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const planId = (entry.target as HTMLElement).dataset.metaPlan;
          if (!planId || landingViewedPlans.has(planId)) continue;
          landingViewedPlans.add(planId);
          const plan = marketingPlanToProductId(planId);
          trackLandingEvent("ViewContent", viewContentCustomData(plan, currency), newMetaEventId());
        }
      },
      { threshold: 0.4 },
    );

    const cards = document.querySelectorAll<HTMLElement>("[data-meta-plan]");
    cards.forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [pixelId, currency, allowed]);
}

export function landingCheckoutHref(planId: string): string {
  const plan = planId === "clinica" ? "operacao" : planId;
  return `/signup?plan=${plan}`;
}

export function onLandingCheckoutClick(
  event: React.MouseEvent<HTMLAnchorElement>,
  planId: string,
  pixelId: string | null | undefined,
  currency: BillingCurrency = "brl",
) {
  if (!pixelId?.trim()) return;
  event.preventDefault();
  const plan = marketingPlanToProductId(planId);
  trackLandingEvent("InitiateCheckout", viewContentCustomData(plan, currency), newMetaEventId());
  window.location.href = landingCheckoutHref(planId);
}
