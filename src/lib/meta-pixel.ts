import {
  fbcFromFbclid,
  parseMetaCookies,
  type MetaStandardEvent,
} from "@/lib/meta-ads";
import { hasMarketingConsent } from "@/lib/cookie-consent";
import { PIXEL_SRC } from "@/lib/meta-pixel-constants";

declare global {
  interface Window {
    fbq?: ((...args: unknown[]) => void) & { loaded?: boolean; queue?: unknown[] };
    _fbq?: unknown;
  }
}

export { PIXEL_SRC };

let marketingConsentGranted = false;

export function newMetaEventId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `evt_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function readMetaCookies(): { fbp?: string; fbc?: string } {
  if (typeof document === "undefined") return {};
  const fromCookie = parseMetaCookies(document.cookie);
  if (fromCookie.fbc) return fromCookie;
  const fbclid =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("fbclid")
      : null;
  const fbc = fbcFromFbclid(fbclid);
  return fbc ? { ...fromCookie, fbc } : fromCookie;
}

function installMetaPixelStub(): void {
  if (typeof window === "undefined" || window.fbq) return;
  const fbq = function (...args: unknown[]) {
    const fn = fbq as Window["fbq"] & {
      queue: unknown[];
      callMethod?: (...a: unknown[]) => void;
      push?: unknown;
    };
    if (fn.callMethod) fn.callMethod(...args);
    else fn.queue.push(args);
  } as Window["fbq"] & {
    queue: unknown[];
    loaded: boolean;
    version: string;
    push: unknown;
  };
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.queue = [];
  window.fbq = fbq;
  window._fbq = fbq;
}

function loadFbeventsScript(): void {
  if (typeof document === "undefined") return;
  if (document.querySelector(`script[src="${PIXEL_SRC}"]`)) return;
  const script = document.createElement("script");
  script.async = true;
  script.src = PIXEL_SRC;
  document.head.appendChild(script);
}

/** Consent Mode: libera tracking após `chatzen_consent=all` (idempotente). */
export function grantMetaMarketingConsent(): void {
  if (!hasMarketingConsent()) return;
  if (typeof window === "undefined") return;
  if (marketingConsentGranted) return;
  if (!window.fbq) return;
  marketingConsentGranted = true;
  window.fbq("consent", "grant");
}

/** Fallback sem script no head (testes/dev) + garante grant após aceite. */
export function ensureMetaPixel(pixelId: string): void {
  if (!hasMarketingConsent()) return;
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const id = pixelId.trim();
  if (!id) return;

  installMetaPixelStub();
  loadFbeventsScript();
  window.fbq?.("init", id);
  grantMetaMarketingConsent();
}

export function trackMetaPixel(
  event: MetaStandardEvent,
  params: Record<string, unknown>,
  eventId: string,
): void {
  if (!hasMarketingConsent()) return;
  if (typeof window === "undefined" || !window.fbq) return;
  grantMetaMarketingConsent();
  window.fbq("track", event, params, { eventID: eventId });
}

export function sendPublicMetaCapi(payload: {
  eventName: MetaStandardEvent;
  eventId: string;
  sourceUrl?: string;
  customData?: Record<string, unknown>;
  fbp?: string;
  fbc?: string;
}): void {
  if (typeof window === "undefined" || !hasMarketingConsent()) return;
  void fetch("/api/public/meta", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "same-origin",
    keepalive: true,
    body: JSON.stringify({
      ...payload,
      sourceUrl: payload.sourceUrl ?? window.location.href,
      fbp: payload.fbp,
      fbc: payload.fbc,
    }),
  }).catch(() => {});
}

export function trackLandingEvent(
  event: MetaStandardEvent,
  params: Record<string, unknown>,
  eventId: string,
): void {
  const cookies = readMetaCookies();
  trackMetaPixel(event, params, eventId);
  sendPublicMetaCapi({
    eventName: event,
    eventId,
    customData: Object.keys(params).length > 0 ? params : undefined,
    fbp: cookies.fbp,
    fbc: cookies.fbc,
  });
}

let landingPageViewSent = false;

export function fireLandingPageViewIfNeeded(pixelId: string | null | undefined): void {
  const id = pixelId?.trim() ?? "";
  if (!id || !hasMarketingConsent() || landingPageViewSent) return;
  landingPageViewSent = true;
  ensureMetaPixel(id);
  trackLandingEvent("PageView", {}, newMetaEventId());
}

/** Só para testes. */
export function resetMetaPixelConsentStateForTests(): void {
  marketingConsentGranted = false;
  landingPageViewSent = false;
}
