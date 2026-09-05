import { describe, expect, it } from "vitest";
import {
  channelCapabilities,
  isSocialJobEnabled,
  socialJobHint,
} from "@/features/social-compose/social-channel-capabilities";

describe("channelCapabilities", () => {
  it("Instagram e Facebook têm fio, DM e automação", () => {
    for (const ch of ["instagram", "facebook"] as const) {
      const c = channelCapabilities(ch);
      expect(c.comments).toBe(true);
      expect(c.privateReply).toBe(true);
      expect(c.hideComment).toBe(true);
      expect(c.commentToDmAutomation).toBe(true);
      expect(c.youtubeModeration).toBe(false);
    }
  });

  it("YouTube tem comentários e moderação, sem DM", () => {
    const c = channelCapabilities("youtube");
    expect(c.comments).toBe(true);
    expect(c.youtubeModeration).toBe(true);
    expect(c.privateReply).toBe(false);
    expect(c.commentToDmAutomation).toBe(false);
  });

  it("TikTok não tem comentários nem automação", () => {
    const c = channelCapabilities("tiktok");
    expect(c.comments).toBe(false);
    expect(c.commentToDmAutomation).toBe(false);
  });
});

describe("isSocialJobEnabled", () => {
  it("desliga Comentários no TikTok e Automações fora de IG/FB", () => {
    expect(isSocialJobEnabled("comments", "tiktok", { commentToDmPlan: true })).toBe(false);
    expect(isSocialJobEnabled("comments", "instagram", { commentToDmPlan: true })).toBe(true);
    expect(isSocialJobEnabled("automations", "youtube", { commentToDmPlan: true })).toBe(false);
    expect(isSocialJobEnabled("automations", "instagram", { commentToDmPlan: true })).toBe(true);
    expect(isSocialJobEnabled("automations", "instagram", { commentToDmPlan: false })).toBe(false);
  });
});

describe("socialJobHint", () => {
  it("explica DM no Instagram e ausência no YouTube", () => {
    expect(socialJobHint("comments", "instagram")).not.toMatch(/fio/i);
    expect(socialJobHint("comments", "instagram")).toMatch(/Direct/);
    expect(socialJobHint("comments", "youtube")).toMatch(/YouTube/);
    expect(socialJobHint("comments", "tiktok")).toBeNull();
  });
});
