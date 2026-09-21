import { describe, expect, it } from "vitest";
import { isGdprConsentRegion, requiresRejectCookieOption } from "@/lib/gdpr-consent-region";

describe("gdpr-consent-region", () => {
  it("BR e MX não são região GDPR", () => {
    expect(isGdprConsentRegion("BR")).toBe(false);
    expect(isGdprConsentRegion("MX")).toBe(false);
    expect(requiresRejectCookieOption("BR")).toBe(false);
    expect(requiresRejectCookieOption("MX")).toBe(false);
  });

  it("UE/EEE/UK exigem opção de recusa", () => {
    for (const c of ["DE", "FR", "ES", "GB", "UK", "NO", "IS"]) {
      expect(isGdprConsentRegion(c)).toBe(true);
      expect(requiresRejectCookieOption(c)).toBe(true);
    }
  });

  it("país desconhecido = um botão (fora da UE por padrão)", () => {
    expect(requiresRejectCookieOption(null)).toBe(false);
    expect(requiresRejectCookieOption(undefined)).toBe(false);
    expect(requiresRejectCookieOption("")).toBe(false);
  });
});
