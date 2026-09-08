import { describe, it, expect } from "vitest";
import type { StoredMediaItem } from "@/lib/social-post-validation";
import {
  compatibleTypesFor,
  enabledSelections,
  newNetSel,
  reconcileSelection,
  selectionValid,
  type NetSel,
} from "@/features/social-compose/compose-selection";

const shortVideo: StoredMediaItem[] = [
  { url: "https://x/v.mp4", type: "video", mime: "video/mp4", durationSec: 48 },
];
const jpeg: StoredMediaItem[] = [
  { url: "https://x/a.jpg", type: "image", mime: "image/jpeg" },
];
const twoPhotos: StoredMediaItem[] = [
  { url: "https://x/a.jpg", type: "image", mime: "image/jpeg" },
  { url: "https://x/b.jpg", type: "image", mime: "image/jpeg" },
];

function sel(platform: NetSel["platform"], enabled = true): NetSel {
  return newNetSel({ connectionId: `c-${platform}`, platform, accountName: platform, enabled });
}

describe("reconcileSelection", () => {
  it("sugere Reels para vídeo curto no Instagram", () => {
    const out = reconcileSelection([sel("instagram")], shortVideo);
    expect(out[0].postType).toBe("reel");
    expect(out[0].incompatible).toBe(false);
  });

  it("YouTube vídeo curto sugere Shorts", () => {
    const out = reconcileSelection([sel("youtube")], shortVideo);
    expect(out[0].postType).toBe("short");
  });

  it("TikTok com vídeo não fica no photo_carousel", () => {
    const out = reconcileSelection([sel("tiktok")], shortVideo);
    expect(out[0].postType).toBe("video");
    expect(compatibleTypesFor("tiktok", shortVideo)).not.toContain("photo_carousel");
  });

  it("marca incompatível e desabilita quando a mídia não serve (1 foto no TikTok)", () => {
    const out = reconcileSelection([sel("tiktok")], jpeg);
    expect(out[0].incompatible).toBe(true);
    expect(out[0].enabled).toBe(false);
    expect(out[0].postType).toBeNull();
  });

  it("sem mídia limpa formato e não marca incompatível", () => {
    const out = reconcileSelection([sel("instagram")], []);
    expect(out[0].postType).toBeNull();
    expect(out[0].incompatible).toBe(false);
  });

  it("preserva um formato válido escolhido manualmente", () => {
    const base = reconcileSelection([sel("instagram")], shortVideo);
    const manual: NetSel[] = [{ ...base[0], postType: "feed" }];
    const out = reconcileSelection(manual, shortVideo);
    expect(out[0].postType).toBe("feed");
  });
});

describe("fotos", () => {
  it("1 foto: Instagram Feed e Facebook Feed compatíveis; YouTube e TikTok não", () => {
    const out = reconcileSelection(
      [sel("instagram"), sel("facebook"), sel("youtube"), sel("tiktok")],
      jpeg,
    );
    const by = Object.fromEntries(out.map((n) => [n.platform, n]));
    expect(by.instagram.postType).toBe("feed");
    expect(by.facebook.postType).toBe("feed");
    expect(by.youtube.incompatible).toBe(true);
    expect(by.tiktok.incompatible).toBe(true);
  });

  it("carrossel (2 fotos): Instagram Carrossel, TikTok Carrossel de fotos, Facebook Feed", () => {
    const out = reconcileSelection(
      [sel("instagram"), sel("facebook"), sel("tiktok")],
      twoPhotos,
    );
    const by = Object.fromEntries(out.map((n) => [n.platform, n]));
    expect(by.instagram.postType).toBe("carousel");
    expect(by.tiktok.postType).toBe("photo_carousel");
    // Facebook usa só a primeira mídia (subset) -> Feed
    expect(by.facebook.postType).toBe("feed");
  });

  it("carrossel de fotos no TikTok exige título (photo_carousel)", () => {
    const out = reconcileSelection([sel("tiktok")], twoPhotos);
    const semTitulo = selectionValid(out, "legenda", twoPhotos);
    expect(semTitulo.canSubmit).toBe(false);
    expect(semTitulo.errors[0]?.message).toMatch(/título/i);
    const comTitulo = selectionValid(
      out.map((n) => ({ ...n, title: "Meu carrossel" })),
      "legenda",
      twoPhotos,
    );
    expect(comTitulo.canSubmit).toBe(true);
  });
});

describe("selectionValid", () => {
  it("barra quando o YouTube está sem título", () => {
    const yt = reconcileSelection([sel("youtube")], shortVideo);
    const v = selectionValid(yt, "legenda", shortVideo);
    expect(v.canSubmit).toBe(false);
    expect(v.errors[0]?.message).toMatch(/título/i);
  });

  it("aprova com título preenchido", () => {
    const yt = reconcileSelection([sel("youtube")], shortVideo).map((n) => ({
      ...n,
      title: "Meu vídeo",
    }));
    const v = selectionValid(yt, "legenda", shortVideo);
    expect(v.canSubmit).toBe(true);
    expect(v.errors).toHaveLength(0);
  });

  it("não pode publicar sem nenhuma rede habilitada", () => {
    const ig = reconcileSelection([sel("instagram", false)], shortVideo);
    const v = selectionValid(ig, "oi", shortVideo);
    expect(v.canSubmit).toBe(false);
    expect(enabledSelections(ig)).toHaveLength(0);
  });

  it("charLimit é o menor entre as redes habilitadas", () => {
    const both = reconcileSelection([sel("instagram"), sel("facebook")], shortVideo);
    const v = selectionValid(both, "oi", shortVideo);
    // Instagram reel: 2200; Facebook reels: 50000 -> menor é 2200
    expect(v.charLimit).toBe(2200);
  });
});
