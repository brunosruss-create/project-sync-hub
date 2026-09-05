// Task 18: Testes unitários do módulo de validação de publicação social.
// Feature: social-media-publishing

import { describe, it, expect } from "vitest";
import {
  validatePostTarget,
  getSupportedPostTypes,
  getLimits,
  PLATFORM_LIMITS,
  intersectLimits,
  suggestPostType,
  describePlatformFit,
  describePostType,
  compatibleCrossPosts,
  POST_TYPE_LABELS,
  isVideoMediaUrl,
  type SocialPlatform,
  type PostType,
} from "@/lib/social-post-validation";

describe("social-post-validation", () => {
  describe("getSupportedPostTypes", () => {
    it("retorna post types corretos para cada plataforma", () => {
      expect(getSupportedPostTypes("facebook")).toEqual(["feed", "reels", "stories"]);
      expect(getSupportedPostTypes("instagram")).toEqual(["feed", "carousel", "story", "reel"]);
      expect(getSupportedPostTypes("tiktok")).toEqual(["video", "photo_carousel"]);
      expect(getSupportedPostTypes("youtube")).toEqual(["video", "short"]);
    });
  });

  describe("getLimits", () => {
    it("retorna limites para combinação suportada", () => {
      const limits = getLimits("instagram", "reel");
      expect(limits).not.toBeNull();
      expect(limits!.charLimit).toBe(2200);
      expect(limits!.maxMedia).toBe(1);
      expect(limits!.mediaTypes).toEqual(["video"]);
      expect(limits!.maxVideoDurationSec).toBe(90);
    });

    it("retorna null para combinação não suportada", () => {
      expect(getLimits("youtube", "carousel" as PostType)).toBeNull();
    });
  });

  describe("tabela de limites: uma asserção por combinação", () => {
    const cases: Array<[SocialPlatform, PostType, number, number, number]> = [
      // [platform, postType, charLimit, minMedia, maxMedia]
      ["facebook", "feed", 50_000, 0, 1],
      ["facebook", "reels", 50_000, 1, 1],
      ["facebook", "stories", 50_000, 1, 1],
      ["instagram", "feed", 2200, 1, 1],
      ["instagram", "carousel", 2200, 2, 10],
      ["instagram", "story", 2200, 1, 1],
      ["instagram", "reel", 2200, 1, 1],
      ["tiktok", "video", 2200, 1, 1],
      ["tiktok", "photo_carousel", 4000, 2, 35],
      ["youtube", "video", 5000, 1, 1],
      ["youtube", "short", 5000, 1, 1],
    ];
    for (const [platform, postType, charLimit, minMedia, maxMedia] of cases) {
      it(`${platform}/${postType}: char=${charLimit}, min=${minMedia}, max=${maxMedia}`, () => {
        const limits = getLimits(platform, postType);
        expect(limits).not.toBeNull();
        expect(limits!.charLimit).toBe(charLimit);
        expect(limits!.minMedia).toBe(minMedia);
        expect(limits!.maxMedia).toBe(maxMedia);
      });
    }
  });

  describe("validatePostTarget", () => {
    it("aceita post válido do Instagram feed", () => {
      const result = validatePostTarget({
        platform: "instagram",
        postType: "feed",
        text: "Hello world!",
        mediaItems: [{ type: "image", mime: "image/jpeg" }],
      });
      expect(result.valid).toBe(true);
      expect(result.violations).toHaveLength(0);
    });

    it("rejeita texto que excede o limite", () => {
      const result = validatePostTarget({
        platform: "instagram",
        postType: "feed",
        text: "x".repeat(2201),
        mediaItems: [{ type: "image" }],
      });
      expect(result.valid).toBe(false);
      expect(result.violations[0].constraint).toBe("char_limit");
    });

    it("rejeita quando falta mídia obrigatória", () => {
      const result = validatePostTarget({
        platform: "instagram",
        postType: "reel",
        text: "Meu reel",
        mediaItems: [],
      });
      expect(result.valid).toBe(false);
      expect(result.violations.some((v) => v.constraint === "media_required")).toBe(true);
    });

    it("rejeita tipo de mídia errado", () => {
      const result = validatePostTarget({
        platform: "instagram",
        postType: "reel",
        text: "Reel",
        mediaItems: [{ type: "image" }],
      });
      expect(result.valid).toBe(false);
      expect(result.violations.some((v) => v.constraint === "format")).toBe(true);
    });

    it("rejeita excesso de mídia no carousel", () => {
      const result = validatePostTarget({
        platform: "instagram",
        postType: "carousel",
        text: "Carousel",
        mediaItems: Array.from({ length: 11 }, () => ({ type: "image" as const })),
      });
      expect(result.valid).toBe(false);
      expect(result.violations.some((v) => v.constraint === "count")).toBe(true);
    });

    it("rejeita postType não suportado", () => {
      const result = validatePostTarget({
        platform: "youtube",
        postType: "carousel" as PostType,
        text: "Test",
        mediaItems: [],
      });
      expect(result.valid).toBe(false);
      expect(result.violations[0].constraint).toBe("post_type_unsupported");
    });

    it("rejeita postType null", () => {
      const result = validatePostTarget({
        platform: "tiktok",
        postType: null,
        text: "Test",
        mediaItems: [],
      });
      expect(result.valid).toBe(false);
      expect(result.violations[0].constraint).toBe("post_type_unsupported");
    });

    it("rejeita duração de vídeo excedida", () => {
      const result = validatePostTarget({
        platform: "instagram",
        postType: "reel",
        text: "Reel longo",
        mediaItems: [{ type: "video", mime: "video/mp4", durationSec: 95 }],
      });
      expect(result.valid).toBe(false);
      expect(result.violations.some((v) => v.constraint === "duration")).toBe(true);
    });

    it("aceita TikTok photo_carousel com 35 imagens", () => {
      const result = validatePostTarget({
        platform: "tiktok",
        postType: "photo_carousel",
        text: "Carousel grande",
        mediaItems: Array.from({ length: 35 }, () => ({ type: "image" as const, mime: "image/jpeg" })),
      });
      expect(result.valid).toBe(true);
    });

    it("rejeita mix de foto e vídeo quando não permitido", () => {
      const result = validatePostTarget({
        platform: "tiktok",
        postType: "photo_carousel",
        text: "Mix",
        mediaItems: [
          { type: "image", mime: "image/jpeg" },
          { type: "video", mime: "video/mp4" },
        ],
      });
      expect(result.valid).toBe(false);
      // Pode ser "format" (vídeo não aceito em photo_carousel) ou "mixed_media"
      expect(result.violations.length).toBeGreaterThan(0);
    });
  });

  describe("intersectLimits / describePlatformFit", () => {
    it("usa o menor limite de caracteres entre as redes", () => {
      const ix = intersectLimits([
        { platform: "facebook", postType: "feed" },
        { platform: "instagram", postType: "feed" },
      ]);
      expect(ix?.charLimit).toBe(2200);
    });

    it("marca YouTube incompatível com foto única", () => {
      const fit = describePlatformFit("youtube", [{ type: "image", mime: "image/jpeg" }]);
      expect(fit.compatible).toBe(false);
      expect(fit.reason).toBeTruthy();
    });

    it("marca Instagram feed compatível com JPEG", () => {
      const fit = describePlatformFit("instagram", [{ type: "image", mime: "image/jpeg" }]);
      expect(fit.compatible).toBe(true);
      expect(fit.postTypes).toContain("feed");
    });
  });

  describe("suggestPostType", () => {
    it("foto no Instagram vira feed", () => {
      expect(suggestPostType("instagram", [{ type: "image", mime: "image/jpeg" }])).toBe("feed");
    });
    it("duas fotos no Instagram viram carrossel", () => {
      expect(
        suggestPostType("instagram", [
          { type: "image", mime: "image/jpeg" },
          { type: "image", mime: "image/jpeg" },
        ]),
      ).toBe("carousel");
    });
    it("vídeo curto no Instagram vira reel", () => {
      expect(suggestPostType("instagram", [{ type: "video", mime: "video/mp4", durationSec: 20 }])).toBe("reel");
    });
    it("foto no YouTube é incompatível", () => {
      expect(suggestPostType("youtube", [{ type: "image", mime: "image/jpeg" }])).toBeNull();
    });
    it("vídeo de 40s no YouTube vira short", () => {
      expect(suggestPostType("youtube", [{ type: "video", mime: "video/mp4", durationSec: 40 }])).toBe("short");
    });
    it("Facebook com várias fotos usa só a primeira e sugere feed", () => {
      expect(
        suggestPostType("facebook", [
          { type: "image", mime: "image/jpeg" },
          { type: "image", mime: "image/jpeg" },
        ]),
      ).toBe("feed");
    });
  });

  describe("describePostType / labels", () => {
    it("usa o nome que a rede mostra (Reels/Stories)", () => {
      expect(POST_TYPE_LABELS.reel).toBe("Reels");
      expect(POST_TYPE_LABELS.story).toBe("Stories");
      expect(POST_TYPE_LABELS.reels).toBe("Reels");
      expect(POST_TYPE_LABELS.stories).toBe("Stories");
    });

    it("explica Instagram Reels, Stories e Carrossel", () => {
      expect(describePostType("instagram", "reel")).toBe("vídeo vertical até 90s");
      expect(describePostType("instagram", "story")).toBe("1 foto ou vídeo, some em 24h");
      expect(describePostType("instagram", "carousel")).toBe("2 a 10 mídias");
    });

    it("explica Facebook Feed e Reels", () => {
      expect(describePostType("facebook", "feed")).toBe("texto, 1 foto ou 1 vídeo");
      expect(describePostType("facebook", "reels")).toBe("vídeo vertical até 60s");
      expect(describePostType("facebook", "stories")).toBe("1 foto ou vídeo, some em 24h");
    });

    it("explica TikTok e YouTube", () => {
      expect(describePostType("tiktok", "video")).toBe("1 vídeo até 10 min");
      expect(describePostType("tiktok", "photo_carousel")).toBe("2 a 35 fotos");
      expect(describePostType("youtube", "short")).toBe("vídeo vertical até 3 min");
      expect(describePostType("youtube", "video")).toBe("1 vídeo");
    });
  });

  describe("compatibleCrossPosts", () => {
    const jpeg = [{ type: "image" as const, mime: "image/jpeg" }];
    const jpeg2 = [
      { type: "image" as const, mime: "image/jpeg" },
      { type: "image" as const, mime: "image/jpeg" },
    ];
    const video20 = [{ type: "video" as const, mime: "video/mp4", durationSec: 20 }];
    const video80 = [{ type: "video" as const, mime: "video/mp4", durationSec: 80 }];

    it("IG Feed foto também no Facebook Feed", () => {
      expect(compatibleCrossPosts("instagram", "feed", jpeg)).toEqual([
        { platform: "facebook", postType: "feed" },
      ]);
    });

    it("IG Reels curto também no Facebook Reels; 80s não", () => {
      expect(compatibleCrossPosts("instagram", "reel", video20)).toEqual([
        { platform: "facebook", postType: "reels" },
      ]);
      expect(compatibleCrossPosts("instagram", "reel", video80)).toEqual([]);
    });

    it("IG Stories também no Facebook Stories", () => {
      expect(compatibleCrossPosts("instagram", "story", jpeg)).toEqual([
        { platform: "facebook", postType: "stories" },
      ]);
    });

    it("IG Carrossel também no Facebook Feed só com a primeira mídia", () => {
      expect(compatibleCrossPosts("instagram", "carousel", jpeg2)).toEqual([
        { platform: "facebook", postType: "feed", usesFirstMediaOnly: true },
      ]);
    });

    it("YouTube Short curto também no IG Reels e FB Reels", () => {
      const opts = compatibleCrossPosts("youtube", "short", video20);
      expect(opts).toEqual(
        expect.arrayContaining([
          { platform: "instagram", postType: "reel" },
          { platform: "facebook", postType: "reels" },
        ]),
      );
    });

    it("TikTok vídeo 80s só no Instagram Reels", () => {
      expect(compatibleCrossPosts("tiktok", "video", video80)).toEqual([
        { platform: "instagram", postType: "reel" },
      ]);
    });
  });

  describe("isVideoMediaUrl", () => {
    it("reconhece vídeo com query string de URL assinada", () => {
      expect(isVideoMediaUrl("https://cdn.example/clip.mp4?token=abc")).toBe(true);
      expect(isVideoMediaUrl("https://cdn.example/foto.jpg?token=abc")).toBe(false);
    });
  });
});

