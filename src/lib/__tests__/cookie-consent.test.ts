import { afterEach, describe, expect, it } from "vitest";
import {
  COOKIE_CONSENT_KEY,
  hasMarketingConsent,
  parseCookieConsent,
  persistCookieConsent,
  readCookieConsent,
} from "@/lib/cookie-consent";

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
  delete (globalThis as { document?: unknown }).document;
  delete (globalThis as { location?: unknown }).location;
});

describe("parseCookieConsent", () => {
  it("só aceita necessary ou all", () => {
    expect(parseCookieConsent("all")).toBe("all");
    expect(parseCookieConsent("necessary")).toBe("necessary");
    expect(parseCookieConsent("yes")).toBeNull();
    expect(parseCookieConsent("")).toBeNull();
    expect(parseCookieConsent(undefined)).toBeNull();
  });
});

describe("cookie consent no document", () => {
  it("lê o cookie e só libera anúncio com all", () => {
    (globalThis as { document?: unknown }).document = {
      cookie: `${COOKIE_CONSENT_KEY}=all; other=1`,
    };
    expect(readCookieConsent()).toBe("all");
    expect(hasMarketingConsent()).toBe(true);

    (globalThis as { document?: { cookie: string } }).document!.cookie =
      `${COOKIE_CONSENT_KEY}=necessary`;
    expect(readCookieConsent()).toBe("necessary");
    expect(hasMarketingConsent()).toBe(false);
  });

  it("grava o cookie e avisa a página", () => {
    const listeners: Array<() => void> = [];
    (globalThis as { location?: { protocol: string } }).location = { protocol: "http:" };
    (globalThis as { document?: { cookie: string } }).document = { cookie: "" };
    (globalThis as { window?: { dispatchEvent: (e: Event) => void; addEventListener?: unknown } }).window =
      {
        dispatchEvent: (e: Event) => {
          if (e.type === "chatzen-consent") listeners.forEach((fn) => fn());
        },
      };

    let heard = false;
    listeners.push(() => {
      heard = true;
    });
    persistCookieConsent("all");
    expect(document.cookie).toContain(`${COOKIE_CONSENT_KEY}=all`);
    expect(document.cookie).toContain("SameSite=Lax");
    expect(document.cookie).not.toContain("Secure");
    expect(heard).toBe(true);

    persistCookieConsent("necessary");
    expect(document.cookie).toMatch(/_fbc=; Max-Age=0/);
  });
});
