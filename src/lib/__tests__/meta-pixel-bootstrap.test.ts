import { describe, expect, it } from "vitest";
import {
  buildMetaPixelBootstrapScript,
  sanitizeMetaPixelId,
} from "@/lib/meta-pixel-bootstrap";

describe("meta-pixel-bootstrap", () => {
  it("sanitiza id do pixel", () => {
    expect(sanitizeMetaPixelId("1239152031391429")).toBe("1239152031391429");
    expect(sanitizeMetaPixelId("abc")).toBeNull();
    expect(sanitizeMetaPixelId("")).toBeNull();
  });

  it("gera script com consent revoke e init", () => {
    const js = buildMetaPixelBootstrapScript("1239152031391429");
    expect(js).toContain("fbevents.js");
    expect(js).toContain("fbq('consent','revoke')");
    expect(js).toContain("fbq('init','1239152031391429')");
  });
});
