// Módulo de validação de posts por rede/Post_Type.
// Função pura — sem I/O, sem dependência de banco. Exportável tanto pro server
// (gate antes de enviar à Zernio) quanto pro client (preview em tempo real).
//
// Os limites são hardcoded com base na documentação oficial das APIs de cada
// rede (Meta Graph API, Instagram Graph API, TikTok Content Posting API,
// YouTube Data API v3) via Zernio. Devem ser revisados se as plataformas
// alterarem seus limites publicamente documentados.

import type { MessageKey } from "@/i18n/t";
import { t } from "@/i18n/t";

export type SocialPlatform = "facebook" | "instagram" | "tiktok" | "youtube";

export type PostType =
  | "feed"
  | "reels"
  | "stories"
  | "carousel"
  | "story"
  | "reel"
  | "video"
  | "short"
  | "photo_carousel";

export type MediaType = "image" | "video";

export type PlatformLimits = {
  platform: SocialPlatform;
  postType: PostType;
  /** Limite de caracteres da legenda/descrição. YouTube: descrição (título tem campo separado). */
  charLimit: number;
  /** Limite de caracteres do título (YouTube/TikTok photo_carousel). Null se não se aplica. */
  titleLimit: number | null;
  /** Tipos de mídia aceitos. */
  mediaTypes: MediaType[];
  /** Mínimo de itens de mídia. 0 = texto-only é permitido. */
  minMedia: number;
  /** Máximo de itens de mídia. */
  maxMedia: number;
  /** Pode misturar imagem e vídeo no mesmo post? */
  mixedMedia: boolean;
  /** Duração máxima de vídeo em segundos. Null se não limita (YouTube video). */
  maxVideoDurationSec: number | null;
  /** Formatos de imagem aceitos. */
  imageFormats: string[];
  /** Formatos de vídeo aceitos. */
  videoFormats: string[];
};

// ============================================================
// Tabela de limites (fonte única de verdade)
// ============================================================

export const PLATFORM_LIMITS: PlatformLimits[] = [
  // ─── Facebook ────────────────────────────────────
  {
    platform: "facebook",
    postType: "feed",
    charLimit: 50_000,
    titleLimit: null,
    mediaTypes: ["image", "video"],
    minMedia: 0,
    maxMedia: 1,
    mixedMedia: false,
    maxVideoDurationSec: null,
    imageFormats: ["image/jpeg", "image/png", "image/gif", "image/webp"],
    videoFormats: ["video/mp4", "video/quicktime"],
  },
  {
    platform: "facebook",
    postType: "reels",
    charLimit: 50_000,
    titleLimit: null,
    mediaTypes: ["video"],
    minMedia: 1,
    maxMedia: 1,
    mixedMedia: false,
    maxVideoDurationSec: 60,
    imageFormats: [],
    videoFormats: ["video/mp4", "video/quicktime"],
  },
  {
    platform: "facebook",
    postType: "stories",
    charLimit: 50_000,
    titleLimit: null,
    mediaTypes: ["image", "video"],
    minMedia: 1,
    maxMedia: 1,
    mixedMedia: false,
    maxVideoDurationSec: 60,
    imageFormats: ["image/jpeg", "image/png"],
    videoFormats: ["video/mp4", "video/quicktime"],
  },
  // ─── Instagram ───────────────────────────────────
  {
    platform: "instagram",
    postType: "feed",
    charLimit: 2200,
    titleLimit: null,
    mediaTypes: ["image", "video"],
    minMedia: 1,
    maxMedia: 1,
    mixedMedia: false,
    maxVideoDurationSec: 3600,
    imageFormats: ["image/jpeg", "image/png"],
    videoFormats: ["video/mp4", "video/quicktime"],
  },
  {
    platform: "instagram",
    postType: "carousel",
    charLimit: 2200,
    titleLimit: null,
    mediaTypes: ["image", "video"],
    minMedia: 2,
    maxMedia: 10,
    mixedMedia: true,
    maxVideoDurationSec: 3600,
    imageFormats: ["image/jpeg", "image/png"],
    videoFormats: ["video/mp4", "video/quicktime"],
  },
  {
    platform: "instagram",
    postType: "story",
    charLimit: 2200,
    titleLimit: null,
    mediaTypes: ["image", "video"],
    minMedia: 1,
    maxMedia: 1,
    mixedMedia: false,
    maxVideoDurationSec: 60,
    imageFormats: ["image/jpeg", "image/png"],
    videoFormats: ["video/mp4", "video/quicktime"],
  },
  {
    platform: "instagram",
    postType: "reel",
    charLimit: 2200,
    titleLimit: null,
    mediaTypes: ["video"],
    minMedia: 1,
    maxMedia: 1,
    mixedMedia: false,
    maxVideoDurationSec: 90,
    imageFormats: [],
    videoFormats: ["video/mp4", "video/quicktime"],
  },
  // ─── TikTok ──────────────────────────────────────
  {
    platform: "tiktok",
    postType: "video",
    charLimit: 2200,
    titleLimit: null,
    mediaTypes: ["video"],
    minMedia: 1,
    maxMedia: 1,
    mixedMedia: false,
    maxVideoDurationSec: 600,
    imageFormats: [],
    videoFormats: ["video/mp4", "video/quicktime", "video/webm"],
  },
  {
    platform: "tiktok",
    postType: "photo_carousel",
    charLimit: 4000,
    titleLimit: 90,
    mediaTypes: ["image"],
    minMedia: 2,
    maxMedia: 35,
    mixedMedia: false,
    maxVideoDurationSec: null,
    imageFormats: ["image/jpeg", "image/png", "image/webp"],
    videoFormats: [],
  },
  // ─── YouTube ─────────────────────────────────────
  {
    platform: "youtube",
    postType: "video",
    charLimit: 5000,
    titleLimit: 100,
    mediaTypes: ["video"],
    minMedia: 1,
    maxMedia: 1,
    mixedMedia: false,
    maxVideoDurationSec: null, // sem limite prático (12h p/ canais verificados)
    imageFormats: [],
    videoFormats: ["video/mp4", "video/quicktime", "video/webm", "video/x-msvideo", "video/x-flv", "video/3gpp"],
  },
  {
    platform: "youtube",
    postType: "short",
    charLimit: 5000,
    titleLimit: 100,
    mediaTypes: ["video"],
    minMedia: 1,
    maxMedia: 1,
    mixedMedia: false,
    maxVideoDurationSec: 180,
    imageFormats: [],
    videoFormats: ["video/mp4", "video/quicktime", "video/webm"],
  },
];

// ============================================================
// Helpers
// ============================================================

/** Retorna os Post_Types suportados por uma rede. */
export function getSupportedPostTypes(platform: SocialPlatform): PostType[] {
  return PLATFORM_LIMITS.filter((l) => l.platform === platform).map((l) => l.postType);
}

/** Retorna os limites de um par (platform, postType). Null se não suportado. */
export function getLimits(platform: SocialPlatform, postType: PostType): PlatformLimits | null {
  return PLATFORM_LIMITS.find((l) => l.platform === platform && l.postType === postType) ?? null;
}

// ============================================================
// Validação
// ============================================================

export type ValidationViolation = {
  constraint: "char_limit" | "title_limit" | "format" | "resolution" | "duration" | "count" | "mixed_media" | "post_type_unsupported" | "media_required";
  message: string;
};

export type ValidationResult = {
  valid: boolean;
  violations: ValidationViolation[];
};

export type PostTargetInput = {
  platform: SocialPlatform;
  postType: PostType | null;
  text: string;
  title?: string;
  mediaItems: Array<{ type: MediaType; mime?: string; durationSec?: number }>;
};

/**
 * Valida um Post_Target contra os limites da rede/Post_Type.
 * Retorna lista de violações (vazia = válido).
 */
export function validatePostTarget(target: PostTargetInput): ValidationResult {
  const violations: ValidationViolation[] = [];

  if (!target.postType) {
    violations.push({
      constraint: "post_type_unsupported",
      message: "Selecione um tipo de publicação antes de agendar ou publicar.",
    });
    return { valid: false, violations };
  }

  const limits = getLimits(target.platform, target.postType);
  if (!limits) {
    violations.push({
      constraint: "post_type_unsupported",
      message: `O tipo "${target.postType}" não é suportado no ${target.platform}.`,
    });
    return { valid: false, violations };
  }

  // Limite de caracteres (texto/descrição)
  if (target.text.length > limits.charLimit) {
    violations.push({
      constraint: "char_limit",
      message: `O texto excede o limite de ${limits.charLimit} caracteres (${target.text.length} usados).`,
    });
  }

  // Limite de caracteres do título
  if (limits.titleLimit && target.title && target.title.length > limits.titleLimit) {
    violations.push({
      constraint: "title_limit",
      message: `O título excede o limite de ${limits.titleLimit} caracteres (${target.title.length} usados).`,
    });
  }

  // Contagem de mídia
  if (target.mediaItems.length < limits.minMedia) {
    violations.push({
      constraint: limits.minMedia > 0 ? "media_required" : "count",
      message: `Este tipo de publicação exige pelo menos ${limits.minMedia} item(s) de mídia.`,
    });
  }
  if (target.mediaItems.length > limits.maxMedia) {
    violations.push({
      constraint: "count",
      message: `Máximo de ${limits.maxMedia} item(s) de mídia para ${target.postType} no ${target.platform}. Você tem ${target.mediaItems.length}.`,
    });
  }

  // Tipos de mídia permitidos
  for (const item of target.mediaItems) {
    if (!limits.mediaTypes.includes(item.type)) {
      violations.push({
        constraint: "format",
        message: `${target.platform} (${target.postType}) não aceita ${item.type}. Aceita apenas: ${limits.mediaTypes.join(", ")}.`,
      });
      break; // uma violação de formato é suficiente
    }
  }

  // Mixar imagem e vídeo
  if (!limits.mixedMedia && target.mediaItems.length > 1) {
    const types = new Set(target.mediaItems.map((m) => m.type));
    if (types.size > 1) {
      violations.push({
        constraint: "mixed_media",
        message: `${target.platform} (${target.postType}) não permite misturar fotos e vídeos no mesmo post.`,
      });
    }
  }

  // Formato de mídia (mime type)
  for (const item of target.mediaItems) {
    if (item.mime) {
      const allowed = item.type === "image" ? limits.imageFormats : limits.videoFormats;
      if (allowed.length > 0 && !allowed.includes(item.mime.toLowerCase())) {
        violations.push({
          constraint: "format",
          message: `Formato "${item.mime}" não é aceito para ${item.type} no ${target.platform} (${target.postType}). Aceitos: ${allowed.join(", ")}.`,
        });
        break;
      }
    }
  }

  // Duração de vídeo
  if (limits.maxVideoDurationSec) {
    for (const item of target.mediaItems) {
      if (item.type === "video" && item.durationSec && item.durationSec > limits.maxVideoDurationSec) {
        violations.push({
          constraint: "duration",
          message: `Vídeo excede a duração máxima de ${limits.maxVideoDurationSec}s para ${target.postType} no ${target.platform} (${item.durationSec}s).`,
        });
        break;
      }
    }
  }

  return { valid: violations.length === 0, violations };
}

export function isVideoMediaUrl(url: string): boolean {
  return /\.(mp4|mov|webm|avi|3gp)(\?|#|$)/i.test(url);
}

export function mediaTypeFromUrl(url: string): MediaType {
  return isVideoMediaUrl(url) ? "video" : "image";
}

export function mediaTypeFromMimeOrUrl(mime?: string | null, url?: string): MediaType {
  const m = (mime ?? "").toLowerCase();
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("image/")) return "image";
  return mediaTypeFromUrl(url ?? "");
}

export type StoredMediaItem = {
  url: string;
  type: MediaType;
  mime?: string;
  durationSec?: number;
  width?: number;
  height?: number;
  name?: string;
};

export function resolveTargetMedia(row: {
  media_items?: unknown;
  media_urls?: unknown;
}): StoredMediaItem[] {
  const items = row.media_items;
  if (Array.isArray(items) && items.length > 0 && typeof items[0] === "object" && items[0] && "url" in (items[0] as object)) {
    return (items as any[]).map((it) => ({
      url: String(it.url),
      type: (it.type === "video" ? "video" : mediaTypeFromMimeOrUrl(it.mime, it.url)) as MediaType,
      mime: it.mime,
      durationSec: typeof it.durationSec === "number" ? it.durationSec : undefined,
      width: it.width,
      height: it.height,
      name: it.name,
    }));
  }
  const urls = Array.isArray(row.media_urls) ? row.media_urls : [];
  return urls.map((url: string) => ({ url, type: mediaTypeFromUrl(url) }));
}

/** Facebook neste produto publica 1 arquivo; demais redes usam a lista inteira. */
export function mediaSubsetForPlatform<T extends { type: MediaType }>(
  platform: SocialPlatform,
  items: T[],
): T[] {
  if (platform === "facebook") return items.slice(0, 1);
  return items;
}

export function describeComposeFit(
  platform: SocialPlatform,
  mediaItems: Array<{ type: MediaType; mime?: string; durationSec?: number }>,
): PlatformFit {
  return describePlatformFit(platform, mediaSubsetForPlatform(platform, mediaItems));
}

/**
 * Tipo de publicação mais natural para a mídia atual. Null = rede incompatível.
 */
export function suggestPostType(
  platform: SocialPlatform,
  mediaItems: Array<{ type: MediaType; mime?: string; durationSec?: number }>,
): PostType | null {
  if (mediaItems.length === 0) return null;

  const pick = (
    preferred: PostType[],
    set: Array<{ type: MediaType; mime?: string; durationSec?: number }>,
  ): PostType | null => {
    for (const pt of preferred) {
      if (validatePostTarget({ platform, postType: pt, text: "", mediaItems: set }).valid) return pt;
    }
    return null;
  };

  const fbSet = mediaSubsetForPlatform(platform, mediaItems);
  const videos = mediaItems.filter((i) => i.type === "video");
  const duration = videos[0]?.durationSec;
  const imageOnly = mediaItems.length > 0 && mediaItems.every((i) => i.type === "image");

  if (platform === "instagram") {
    if (imageOnly && mediaItems.length >= 2) return pick(["carousel", "feed"], mediaItems);
    if (videos.length && duration != null && duration > 90) return pick(["feed", "story"], mediaItems);
    if (videos.length) return pick(["reel", "feed", "story"], mediaItems);
    return pick(["feed", "story"], mediaItems);
  }

  if (platform === "facebook") {
    if (videos.length) {
      if (duration == null || duration <= 60) return pick(["reels", "feed", "stories"], fbSet);
      return pick(["feed"], fbSet);
    }
    return pick(["feed", "stories"], fbSet);
  }

  if (platform === "tiktok") {
    if (imageOnly && mediaItems.length >= 2) return pick(["photo_carousel"], mediaItems);
    return pick(["video"], mediaItems);
  }

  if (platform === "youtube") {
    if (duration != null && duration <= 180) return pick(["short", "video"], mediaItems);
    return pick(["video", "short"], mediaItems);
  }

  return null;
}

/** Payload Zernio por rede/tipo. Título só onde a API exige campo separado. */
export function zernioPlatformSpecificData(
  platform: SocialPlatform,
  postType: PostType,
  title?: string | null,
  extras?: { firstComment?: string | null; youtubePlaylistId?: string | null },
): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  if (platform === "instagram") {
    const map: Record<string, string> = {
      feed: "feed",
      carousel: "carousel",
      reel: "reels",
      story: "stories",
    };
    data.contentType = map[postType] ?? postType;
  } else if (platform === "facebook") {
    data.contentType = postType;
    if (extras?.firstComment?.trim()) data.firstComment = extras.firstComment.trim();
  } else if (platform === "tiktok") {
    data.contentType = postType === "photo_carousel" ? "photo" : "video";
    if (postType === "photo_carousel" && title) data.title = title;
  } else if (platform === "youtube") {
    data.contentType = postType === "short" ? "short" : "video";
    if (title) data.title = title;
    if (extras?.youtubePlaylistId) data.playlistId = extras.youtubePlaylistId;
  }
  return data;
}

export type PlatformFit = {
  compatible: boolean;
  reason?: string;
  postTypes: PostType[];
};

/** Tipos de post da rede que aceitam este conjunto de mídia. */
export function describePlatformFit(
  platform: SocialPlatform,
  mediaItems: Array<{ type: MediaType; mime?: string; durationSec?: number }>,
): PlatformFit {
  const types = getSupportedPostTypes(platform);
  const ok = types.filter(
    (pt) =>
      validatePostTarget({
        platform,
        postType: pt,
        text: "",
        mediaItems,
      }).valid,
  );
  if (ok.length > 0) return { compatible: true, postTypes: ok };
  const sample = types[0];
  const reason = sample
    ? validatePostTarget({
        platform,
        postType: sample,
        text: "",
        mediaItems,
      }).violations[0]?.message
    : `${platform} não aceita este formato.`;
  return { compatible: false, reason, postTypes: [] };
}

export type IntersectedLimits = {
  charLimit: number;
  maxMedia: number;
  minMedia: number;
  mediaTypes: MediaType[];
};

/** Interseção dos limites das redes/tipos selecionados (preview do criativo único). */
export function intersectLimits(
  selected: Array<{ platform: SocialPlatform; postType: PostType }>,
): IntersectedLimits | null {
  const limits = selected
    .map((s) => getLimits(s.platform, s.postType))
    .filter((l): l is PlatformLimits => l != null);
  if (limits.length === 0) return null;
  const mediaTypes = (["image", "video"] as MediaType[]).filter((t) =>
    limits.every((l) => l.mediaTypes.includes(t)),
  );
  return {
    charLimit: Math.min(...limits.map((l) => l.charLimit)),
    maxMedia: Math.min(...limits.map((l) => l.maxMedia)),
    minMedia: Math.max(...limits.map((l) => l.minMedia)),
    mediaTypes,
  };
}
export const POST_TYPE_LABELS: Record<PostType, string> = {
  feed: "Feed",
  reels: "Reels",
  stories: "Stories",
  carousel: "Carrossel",
  story: "Stories",
  reel: "Reels",
  video: "Vídeo",
  short: "Shorts",
  photo_carousel: "Carrossel de fotos",
};

const POST_TYPE_LABEL_KEYS: Record<PostType, MessageKey> = {
  feed: "social.typeFeed",
  reels: "social.typeReels",
  stories: "social.typeStories",
  carousel: "social.typeCarousel",
  story: "social.typeStories",
  reel: "social.typeReels",
  video: "social.typeVideo",
  short: "social.typeShorts",
  photo_carousel: "social.typePhotoCarousel",
};

export function postTypeLabel(
  type: PostType | string | null | undefined,
  locale: string | null | undefined = "pt",
): string {
  if (!type || !(type in POST_TYPE_LABEL_KEYS)) return String(type ?? "");
  return t(locale, POST_TYPE_LABEL_KEYS[type as PostType]);
}

function formatDurationHint(sec: number): string {
  if (sec >= 3600 && sec % 3600 === 0) return `${sec / 3600}h`;
  if (sec >= 120 && sec % 60 === 0) return `${sec / 60} min`;
  return `${sec}s`;
}

/** Frase curta do formato, a partir dos limites da rede (UI). Default PT para testes. */
export function describePostType(
  platform: SocialPlatform,
  postType: PostType,
  locale: string | null | undefined = "pt",
): string {
  const lim = getLimits(platform, postType);
  if (!lim) return "";

  const story = postType === "story" || postType === "stories";
  const reel = postType === "reel" || postType === "reels" || postType === "short";
  const carousel = postType === "carousel" || postType === "photo_carousel";
  const dur = lim.maxVideoDurationSec ? formatDurationHint(lim.maxVideoDurationSec) : "";

  if (story) return t(locale, "social.hintStory");
  if (carousel) {
    const noun =
      lim.mediaTypes.length === 1 && lim.mediaTypes[0] === "image"
        ? t(locale, "social.hintPhotos")
        : t(locale, "social.hintMedia");
    return t(locale, "social.hintRange", { min: lim.minMedia, max: lim.maxMedia, noun });
  }
  if (reel) {
    return dur
      ? t(locale, "social.hintVerticalDur", { dur })
      : t(locale, "social.hintVertical");
  }
  if (postType === "video") {
    return dur
      ? t(locale, "social.hintOneVideoDur", { dur })
      : t(locale, "social.hintOneVideo");
  }
  if (lim.minMedia === 0) return t(locale, "social.hintTextPhotoVideo");
  if (lim.maxMedia === 1 && lim.mediaTypes.includes("image") && lim.mediaTypes.includes("video")) {
    return dur
      ? t(locale, "social.hintOnePhotoOrVideoDur", { dur })
      : t(locale, "social.hintOnePhotoOrVideo");
  }
  if (lim.maxMedia === 1 && lim.mediaTypes[0] === "video") {
    return dur
      ? t(locale, "social.hintOneVideoDur", { dur })
      : t(locale, "social.hintOneVideo");
  }
  return t(locale, "social.hintRange", {
    min: lim.minMedia,
    max: lim.maxMedia,
    noun: t(locale, "social.hintMedia"),
  });
}

export type CrossPostOption = {
  platform: SocialPlatform;
  postType: PostType;
  usesFirstMediaOnly?: boolean;
};

function mediaFits(
  platform: SocialPlatform,
  postType: PostType,
  mediaItems: Array<{ type: MediaType; mime?: string; durationSec?: number }>,
): boolean {
  return validatePostTarget({ platform, postType, text: "", mediaItems }).valid;
}

/**
 * Destinos irmãos do formato ativo. Só devolve o que a mídia atual passa na validação.
 */
export function compatibleCrossPosts(
  sourcePlatform: SocialPlatform,
  sourceType: PostType,
  mediaItems: Array<{ type: MediaType; mime?: string; durationSec?: number }>,
): CrossPostOption[] {
  const out: CrossPostOption[] = [];
  const add = (
    platform: SocialPlatform,
    postType: PostType,
    set = mediaItems,
    extra?: { usesFirstMediaOnly?: boolean },
  ) => {
    if (platform === sourcePlatform && postType === sourceType) return;
    if (!mediaFits(platform, postType, set)) return;
    out.push({ platform, postType, ...extra });
  };
  const first = mediaItems.slice(0, 1);

  if (sourcePlatform === "instagram") {
    if (sourceType === "feed") add("facebook", "feed");
    if (sourceType === "reel") add("facebook", "reels");
    if (sourceType === "story") add("facebook", "stories");
    if (sourceType === "carousel") add("facebook", "feed", first, { usesFirstMediaOnly: true });
  }
  if (sourcePlatform === "facebook") {
    if (sourceType === "feed") add("instagram", "feed");
    if (sourceType === "reels") add("instagram", "reel");
    if (sourceType === "stories") add("instagram", "story");
  }
  if (sourcePlatform === "youtube" && sourceType === "short") {
    add("instagram", "reel");
    add("facebook", "reels");
  }
  if (sourcePlatform === "tiktok" && sourceType === "video") {
    add("instagram", "reel");
    add("facebook", "reels");
  }
  return out;
}

/** Labels amigáveis das plataformas. */
export const PLATFORM_LABELS: Record<SocialPlatform, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
};
