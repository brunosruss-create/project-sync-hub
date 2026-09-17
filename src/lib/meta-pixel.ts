import {
  fbcFromFbclid,
  parseMetaCookies,
  type MetaStandardEvent,
} from "@/lib/meta-ads";
import { hasMarketingConsent } from "@/lib/cookie-consent";

declare global {
  interface Window {
    fbq?: ((...args: unknown[]) => void) & { loaded?: boolean; queue?: unknown[] };
    _fbq?: unknown;
  }
}

const PIXEL_SRC = "https://connect.facebook.net/en_US/fbevents.js";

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

export function ensureMetaPixel(pixelId: string): void {
  if (!hasMarketingConsent()) return;
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const id = pixelId.trim();
  if (!id) return;

  if (!window.fbq) {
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

  if (!document.querySelector(`script[src="${PIXEL_SRC}"]`)) {
    const script = document.createElement("script");
    script.async = true;
    script.src = PIXEL_SRC;
    document.head.appendChild(script);
  }

  window.fbq?.("init", id);
}

export function trackMetaPixel(
  event: MetaStandardEvent,
  params: Record<string, unknown>,
  eventId: string,
): void {
  if (!hasMarketingConsent()) return;
  if (typeof window === "undefined" || !window.fbq) return;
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
