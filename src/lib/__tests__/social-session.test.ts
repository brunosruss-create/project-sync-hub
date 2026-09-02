import { describe, expect, it } from "vitest";
import { isFacebookGraphPostId, parseSocialChannel } from "@/features/social-compose/social-session";

describe("social-session", () => {
  it("reconhece id composto do Facebook", () => {
    expect(isFacebookGraphPostId("1300954063102256_122098583973466777")).toBe(true);
    expect(isFacebookGraphPostId("17841400000000000")).toBe(false);
  });

  it("parseia canal da query", () => {
    expect(parseSocialChannel("facebook")).toBe("facebook");
    expect(parseSocialChannel("nope")).toBe("instagram");
  });
});
