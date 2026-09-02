import { describe, it, expect } from "vitest";
import { isInstagramPermalink, instagramShortcodeFromUrl } from "@/lib/instagram-permalink";

describe("isInstagramPermalink", () => {
  it("aceita post e reel", () => {
    expect(isInstagramPermalink("https://www.instagram.com/p/AbC123/")).toBe(true);
    expect(isInstagramPermalink("https://instagram.com/reel/xyz_9/")).toBe(true);
    expect(isInstagramPermalink("https://www.instagram.com/reels/abc/")).toBe(true);
  });

  it("rejeita outros links", () => {
    expect(isInstagramPermalink("https://instagram.com/username")).toBe(false);
    expect(isInstagramPermalink("https://facebook.com/posts/1")).toBe(false);
  });
});

describe("instagramShortcodeFromUrl", () => {
  it("extrai o código do permalink", () => {
    expect(instagramShortcodeFromUrl("https://www.instagram.com/p/AbC123/?img_index=1")).toBe("AbC123");
    expect(instagramShortcodeFromUrl("https://instagram.com/reel/xyz_9/")).toBe("xyz_9");
  });
});
