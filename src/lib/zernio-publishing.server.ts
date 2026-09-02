// Client HTTP dedicado do módulo de publicação em redes sociais.
// Server-only (lê process.env.ZERNIO_API_KEY).
//
// 100% isolado do módulo de mensageria: NÃO importa nem é importado por
// zernio.server.ts. Reusa o mesmo padrão de autenticação Bearer + base URL,
// mas mantém implementação própria pra que mudanças em um não afetem o outro.
//
// Endpoints usados: /v1/connect/{platform}, /v1/posts, /v1/accounts,
// /v1/media/presign, /v1/profiles — nunca /v1/inbox/*.

import { ensureZernioProfile } from "@/lib/zernio.server";

const BASE = "https://zernio.com/api/v1";

function KEY(): string {
  const k = (process.env.ZERNIO_API_KEY ?? "").trim();
  if (!k) {
    throw new Error(
      "Zernio não configurado. Defina o secret ZERNIO_API_KEY (Vercel + Railway).",
    );
  }
  return k;
}

async function call<T = any>(
  path: string,
  init?: RequestInit & { json?: unknown; query?: Record<string, string | undefined> },
): Promise<T> {
  let url = `${BASE}${path}`;
  if (init?.query) {
    const qs = Object.entries(init.query)
      .filter(([, v]) => v !== undefined && v !== "")
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v as string)}`)
      .join("&");
    if (qs) url += `${path.includes("?") ? "&" : "?"}${qs}`;
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${KEY()}`,
    "Content-Type": "application/json",
    ...((init?.headers as Record<string, string>) ?? {}),
  };

  const res = await fetch(url, {
    ...init,
    headers,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const detail = data?.error?.message ?? data?.message ?? data?.error;
    const msg =
      (Array.isArray(detail) ? detail.join("; ") : detail) || `Zernio ${res.status}`;
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return data as T;
}

// ============================================================
// Tipos
// ============================================================

export type SocialPlatform = "facebook" | "instagram" | "tiktok" | "youtube";

export type ZernioPostTargetInput = {
  platform: SocialPlatform;
  accountId: string;
  /** Texto da legenda/descrição. Para YouTube: campo `content` vira description. */
  content?: string;
  /** Itens de mídia (URLs públicas do nosso bucket social-media). */
  mediaItems?: Array<{ url: string; type: "image" | "video" }>;
  /** ISO 8601; ausente + publishNow=false => draft na Zernio */
  scheduledFor?: string;
  /** IANA, obrigatório se scheduledFor presente */
  timezone?: string;
  /** true para publicar na hora */
  publishNow?: boolean;
  /** Dados específicos da plataforma (contentType, shareToFeed, etc) */
  platformSpecificData?: Record<string, unknown>;
  /** Configurações específicas do TikTok (privacy_level, allow_comment, etc) */
  tiktokSettings?: Record<string, unknown>;
};

export type ZernioCreatePostBody = {
  content?: string;
  mediaItems?: Array<{ url: string; type: "image" | "video" }>;
  platforms: Array<{
    platform: SocialPlatform;
    accountId: string;
    platformSpecificData?: Record<string, unknown>;
    customMedia?: Array<{ url: string; type: "image" | "video" }>;
  }>;
  scheduledFor?: string;
  timezone?: string;
  publishNow?: boolean;
  tiktokSettings?: Record<string, unknown>;
};

export type ZernioPostResult = {
  post: {
    _id: string;
    status: string;
    platforms: Array<{
      platform: string;
      accountId: string;
      _id: string;
      status: string;
      platformPostId?: string;
      platformPostUrl?: string;
      error?: string;
    }>;
  };
};

// ============================================================
// API
// ============================================================

export const zernioPublishing = {
  // ---------- Profiles ----------
  listProfiles: () => call<{ profiles: any[] }>("/profiles"),

  createProfile: (body: { name: string }) =>
    call<any>("/profiles", { method: "POST", json: body }),

  // ---------- Connect (OAuth) ----------
  getConnectUrl: (platform: SocialPlatform, profileId: string, redirectUrl: string) =>
    call<{ authUrl: string; state: string }>(`/connect/${platform}`, {
      method: "GET",
      query: { profileId, redirect_url: redirectUrl },
    }),

  // ---------- Accounts ----------
  listAccounts: (profileId?: string, platform?: SocialPlatform) =>
    call<{ accounts: any[] }>("/accounts", {
      method: "GET",
      query: { profileId, platform },
    }),

  disconnectAccount: (accountId: string) =>
    call<any>(`/accounts/${encodeURIComponent(accountId)}`, { method: "DELETE" }),

  // ---------- Media ----------
  presignMedia: (body: { filename: string; contentType: string }) =>
    call<{ uploadUrl: string; publicUrl: string; key: string; expiresIn: number }>(
      "/media/presign",
      { method: "POST", json: body },
    ),

  // ---------- Posts ----------
  createPost: (body: ZernioCreatePostBody) =>
    call<ZernioPostResult>("/posts", { method: "POST", json: body }),

  getPost: (postId: string) =>
    call<{ post: any }>(`/posts/${encodeURIComponent(postId)}`),

  updatePost: (postId: string, body: Record<string, unknown>) =>
    call<any>(`/posts/${encodeURIComponent(postId)}`, { method: "PUT", json: body }),

  editPublishedPost: (postId: string, body: { platform: string; content: string; accountId?: string }) =>
    call<any>(`/posts/${encodeURIComponent(postId)}/edit`, { method: "POST", json: body }),

  updatePostMetadata: (postId: string, body: Record<string, unknown>) =>
    call<any>(`/posts/${encodeURIComponent(postId)}/update-metadata`, {
      method: "POST",
      json: body,
    }),

  createCommentAutomation: (body: Record<string, unknown>) =>
    call<{ success?: boolean; automation: any }>("/comment-automations", {
      method: "POST",
      json: body,
    }),

  updateCommentAutomation: (automationId: string, body: Record<string, unknown>) =>
    call<{ success?: boolean; automation: any }>(
      `/comment-automations/${encodeURIComponent(automationId)}`,
      { method: "PATCH", json: body },
    ),

  listPosts: (query: {
    profileId: string;
    accountId?: string;
    source?: "zernio" | "external";
    platform?: string;
    limit?: number;
    page?: number;
  }) =>
    call<any>("/posts", {
      method: "GET",
      query: {
        profileId: query.profileId,
        accountId: query.accountId,
        source: query.source,
        platform: query.platform,
        limit: query.limit != null ? String(query.limit) : undefined,
        page: query.page != null ? String(query.page) : undefined,
      },
    }),

  syncExternalPosts: (body: { accountId: string; url?: string; postId?: string }) =>
    call<any>("/posts/sync-external", { method: "POST", json: body }),

  getAnalytics: (query: {
    profileId: string;
    accountId?: string;
    fromDate: string;
    toDate?: string;
    platform?: string;
    page?: number;
    limit?: number;
    sortBy?: string;
  }) =>
    call<any>("/analytics", {
      method: "GET",
      query: {
        profileId: query.profileId,
        accountId: query.accountId,
        fromDate: query.fromDate,
        toDate: query.toDate,
        platform: query.platform,
        page: query.page != null ? String(query.page) : undefined,
        limit: query.limit != null ? String(query.limit) : undefined,
        sortBy: query.sortBy,
      },
    }),

  // ---------- TikTok Creator Info ----------
  getTikTokCreatorInfo: (accountId: string, mediaType: "video" | "photo") =>
    call<any>(`/accounts/${encodeURIComponent(accountId)}/tiktok/creator-info`, {
      method: "GET",
      query: { mediaType },
    }),

  // ---------- YouTube Playlists ----------
  listYouTubePlaylists: (accountId: string) =>
    call<any>(`/accounts/${encodeURIComponent(accountId)}/youtube-playlists`),

  unpublishPost: (postId: string, platform: "facebook" | "youtube") =>
    call<any>(`/posts/${encodeURIComponent(postId)}/unpublish`, {
      method: "POST",
      json: { platform },
    }),

  listPostComments: (postId: string, query: { accountId: string; limit?: number; cursor?: string }) =>
    call<any>(`/inbox/comments/${encodeURIComponent(postId)}`, {
      method: "GET",
      query: {
        accountId: query.accountId,
        limit: query.limit != null ? String(query.limit) : undefined,
        cursor: query.cursor,
      },
    }),

  replyToComment: (
    postId: string,
    body: { accountId: string; message: string; commentId?: string },
  ) =>
    call<any>(`/inbox/comments/${encodeURIComponent(postId)}`, {
      method: "POST",
      json: body,
    }),

  hideComment: (postId: string, commentId: string, accountId: string) =>
    call<any>(
      `/inbox/comments/${encodeURIComponent(postId)}/${encodeURIComponent(commentId)}/hide`,
      { method: "POST", json: { accountId } },
    ),

  unhideComment: (postId: string, commentId: string, accountId: string) =>
    call<any>(
      `/inbox/comments/${encodeURIComponent(postId)}/${encodeURIComponent(commentId)}/unhide`,
      { method: "POST", json: { accountId } },
    ),

  privateReplyToComment: (
    postId: string,
    commentId: string,
    body: { accountId: string; message: string },
  ) =>
    call<any>(
      `/inbox/comments/${encodeURIComponent(postId)}/${encodeURIComponent(commentId)}/private-reply`,
      { method: "POST", json: body },
    ),

  moderateYoutubeComment: (
    postId: string,
    commentId: string,
    body: { accountId: string; moderationStatus: "published" | "rejected" | "heldForReview" },
  ) =>
    call<any>(
      `/inbox/comments/${encodeURIComponent(postId)}/${encodeURIComponent(commentId)}/moderation`,
      { method: "POST", json: { ...body, platform: "youtube" } },
    ),

  getInstagramIceBreakers: (accountId: string) =>
    call<any>(`/accounts/${encodeURIComponent(accountId)}/instagram-ice-breakers`, {
      method: "GET",
    }),

  setInstagramIceBreakers: (
    accountId: string,
    ice_breakers: Array<{ question: string; payload?: string }>,
  ) =>
    call<any>(`/accounts/${encodeURIComponent(accountId)}/instagram-ice-breakers`, {
      method: "PUT",
      json: { ice_breakers },
    }),

  getMessengerMenu: (accountId: string) =>
    call<any>(`/accounts/${encodeURIComponent(accountId)}/messenger-menu`, { method: "GET" }),

  setMessengerMenu: (accountId: string, body: Record<string, unknown>) =>
    call<any>(`/accounts/${encodeURIComponent(accountId)}/messenger-menu`, {
      method: "PUT",
      json: body,
    }),
};

// Prefixo legado (OAuth antigo de publicação). Só usado na reconciliação
// para achar profiles zapflow-social:* órfãos — não criar mais.
export const SOCIAL_PROFILE_PREFIX = "zapflow-social:";

/** Um profile Zernio por workspace: o mesmo da mensageria (`zapflow:{id}`). */
export async function getSocialProfileId(ownerUserId: string): Promise<string> {
  return ensureZernioProfile(ownerUserId);
}
