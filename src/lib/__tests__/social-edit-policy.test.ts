import { describe, expect, it } from "vitest";
import { socialEditPolicy } from "../social-edit-policy";

describe("socialEditPolicy", () => {
  it("permite copy e mídia em rascunho/agendado", () => {
    const p = socialEditPolicy([
      { platform: "instagram", status: "scheduled" },
      { platform: "tiktok", status: "draft" },
    ]);
    expect(p.canEditCopyAndMedia).toBe(true);
    expect(p.instagramPublishedLocked).toBe(false);
  });

  it("caption só Facebook e YouTube depois de publicado", () => {
    const p = socialEditPolicy([
      { platform: "facebook", status: "published" },
      { platform: "youtube", status: "published" },
      { platform: "instagram", status: "published" },
      { platform: "tiktok", status: "published" },
    ]);
    expect(p.canEditCopyAndMedia).toBe(false);
    expect(p.canUnpublishFacebook).toBe(true);
    expect(p.canUnpublishYoutube).toBe(true);
    expect(p.instagramPublishedLocked).toBe(true);
    expect(p.tiktokPublishedLocked).toBe(true);
  });
});
