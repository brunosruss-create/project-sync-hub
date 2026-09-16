// Lógica pura da seleção multi-rede do compose. Sem I/O nem React — testável.
import {
  describePlatformFit,
  getLimits,
  intersectLimits,
  mediaSubsetForPlatform,
  suggestPostType,
  validatePostTarget,
  type PostType,
  type SocialPlatform,
  type StoredMediaItem,
} from "@/lib/social-post-validation";
import { t } from "@/i18n";

export type NetSel = {
  connectionId: string;
  platform: SocialPlatform;
  accountName: string;
  enabled: boolean;
  postType: PostType | null;
  title: string;
  firstComment: string;
  youtubePlaylistId: string;
  /** Preenchido por reconcile: se a mídia atual não serve pra nenhum formato desta rede. */
  incompatible?: boolean;
  incompatibleReason?: string;
};

export function newNetSel(a: {
  connectionId: string;
  platform: SocialPlatform;
  accountName: string;
  enabled?: boolean;
}): NetSel {
  return {
    connectionId: a.connectionId,
    platform: a.platform,
    accountName: a.accountName,
    enabled: a.enabled ?? false,
    postType: null,
    title: "",
    firstComment: "",
    youtubePlaylistId: "",
  };
}

function hintsOf(items: StoredMediaItem[]) {
  return items.map((m) => ({ type: m.type, mime: m.mime, durationSec: m.durationSec }));
}

/** Formatos que a mídia atual aceita para uma rede (já considerando o subset da rede). */
export function compatibleTypesFor(
  platform: SocialPlatform,
  media: StoredMediaItem[],
): PostType[] {
  if (media.length === 0) return [];
  const subset = mediaSubsetForPlatform(platform, media);
  return describePlatformFit(platform, hintsOf(subset)).postTypes;
}

/**
 * Recalcula formato e compatibilidade de cada rede a partir da mídia atual.
 * - Sem mídia: limpa formato e não marca incompatível (o usuário ainda vai subir).
 * - Com mídia: reatribui postType quando nulo/incompatível; marca incompatível
 *   (e desabilita) quando nenhum formato serve.
 */
export function reconcileSelection(sel: NetSel[], media: StoredMediaItem[]): NetSel[] {
  return sel.map((n) => {
    if (media.length === 0) {
      return { ...n, postType: null, incompatible: false, incompatibleReason: undefined };
    }
    const subset = mediaSubsetForPlatform(n.platform, media);
    const hints = hintsOf(subset);
    const fit = describePlatformFit(n.platform, hints);
    if (!fit.compatible || fit.postTypes.length === 0) {
      return {
        ...n,
        enabled: false,
        postType: null,
        incompatible: true,
        incompatibleReason: fit.reason ?? `Este arquivo não serve no ${n.platform}.`,
      };
    }
    const keep = n.postType && fit.postTypes.includes(n.postType);
    const nextType = keep
      ? n.postType
      : (suggestPostType(n.platform, hints) ?? fit.postTypes[0] ?? null);
    return {
      ...n,
      postType: nextType,
      incompatible: false,
      incompatibleReason: undefined,
    };
  });
}

export type NetError = { connectionId: string; message: string };

export type SelectionValidation = {
  canSubmit: boolean;
  errors: NetError[];
  /** Menor limite de caracteres entre as redes habilitadas (null se nenhuma). */
  charLimit: number | null;
};

/** Redes marcadas e compatíveis. */
export function enabledSelections(sel: NetSel[]): NetSel[] {
  return sel.filter((n) => n.enabled && !n.incompatible && n.postType);
}

export function selectionValid(
  sel: NetSel[],
  baseText: string,
  media: StoredMediaItem[],
  locale: string = "pt",
): SelectionValidation {
  const enabled = enabledSelections(sel);
  const errors: NetError[] = [];

  for (const n of enabled) {
    const subset = mediaSubsetForPlatform(n.platform, media);
    const limits = n.postType ? getLimits(n.platform, n.postType) : null;
    if (limits?.titleLimit && !n.title.trim()) {
      errors.push({ connectionId: n.connectionId, message: t(locale, "social.fillTitle") });
      continue;
    }
    const result = validatePostTarget({
      platform: n.platform,
      postType: n.postType,
      text: baseText,
      title: n.title || undefined,
      mediaItems: hintsOf(subset),
    });
    if (!result.valid) {
      errors.push({
        connectionId: n.connectionId,
        message: result.violations[0]?.message ?? t(locale, "social.invalidForNetwork"),
      });
    }
  }

  const inter = intersectLimits(
    enabled.map((n) => ({ platform: n.platform, postType: n.postType as PostType })),
  );

  return {
    canSubmit: enabled.length > 0 && errors.length === 0,
    errors,
    charLimit: inter?.charLimit ?? null,
  };
}
