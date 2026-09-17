export const COOKIE_CONSENT_KEY = "chatzen_consent";
export const COOKIE_CONSENT_EVENT = "chatzen-consent";

export const COOKIE_CONSENTS = ["necessary", "all"] as const;
export type CookieConsent = (typeof COOKIE_CONSENTS)[number];

export function parseCookieConsent(raw: unknown): CookieConsent | null {
  return raw === "necessary" || raw === "all" ? raw : null;
}

export function readCookieConsent(): CookieConsent | null {
  if (typeof document === "undefined") return null;
  for (const part of document.cookie.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key !== COOKIE_CONSENT_KEY) continue;
    try {
      return parseCookieConsent(decodeURIComponent(rest.join("=")));
    } catch {
      return null;
    }
  }
  return null;
}

export function persistCookieConsent(value: CookieConsent): void {
  if (typeof document === "undefined") return;
  const secure =
    typeof location !== "undefined" && location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE_CONSENT_KEY}=${value}; Max-Age=31536000; Path=/; SameSite=Lax${secure}`;
  if (value === "necessary") {
    for (const name of ["_fbp", "_fbc"]) {
      document.cookie = `${name}=; Max-Age=0; Path=/`;
    }
  }
  window.dispatchEvent(new Event(COOKIE_CONSENT_EVENT));
}

export function hasMarketingConsent(): boolean {
  return readCookieConsent() === "all";
}
