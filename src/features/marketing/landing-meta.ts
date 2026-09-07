import * as React from "react";
import { marketingPlanToProductId, viewContentCustomData } from "@/lib/meta-ads";
import { ensureMetaPixel, newMetaEventId, trackLandingEvent } from "@/lib/meta-pixel";

let landingPageViewSent = false;
const landingViewedPlans = new Set<string>();

export function useLandingMeta(pixelId: string | null | undefined) {
  React.useEffect(() => {
    const id = pixelId?.trim() ?? "";
    if (!id || landingPageViewSent) return;
    landingPageViewSent = true;
    ensureMetaPixel(id);
    trackLandingEvent("PageView", {}, newMetaEventId());
  }, [pixelId]);

  React.useEffect(() => {
    const id = pixelId?.trim() ?? "";
    if (!id || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const planId = (entry.target as HTMLElement).dataset.metaPlan;
          if (!planId || landingViewedPlans.has(planId)) continue;
          landingViewedPlans.add(planId);
          const plan = marketingPlanToProductId(planId);
          trackLandingEvent("ViewContent", viewContentCustomData(plan), newMetaEventId());
        }
      },
      { threshold: 0.4 },
    );

    const cards = document.querySelectorAll<HTMLElement>("[data-meta-plan]");
    cards.forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [pixelId]);
}

export function landingCheckoutHref(planId: string): string {
  return `/signup?plan=${planId === "clinica" ? "operacao" : planId}`;
}

export function onLandingCheckoutClick(
  event: React.MouseEvent<HTMLAnchorElement>,
  planId: string,
  pixelId: string | null | undefined,
) {
  if (!pixelId?.trim()) return;
  event.preventDefault();
  const plan = marketingPlanToProductId(planId);
  trackLandingEvent("InitiateCheckout", viewContentCustomData(plan), newMetaEventId());
  window.location.href = landingCheckoutHref(planId);
}
