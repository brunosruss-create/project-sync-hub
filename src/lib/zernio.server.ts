// Cliente HTTP da Zernio API. Server-only (lê process.env.ZERNIO_API_KEY).
//
// Zernio é a camada de conexão OFICIAL via OAuth: WhatsApp Cloud API (WABA) e
// Instagram DM. A Evolution API (QR code, não-oficial) continua intocada e
// convive com esta integração — o roteamento de envio é decidido por
// contacts.channel (ver zernio.functions.ts / job-worker).
//
// Modelo multi-tenant: 1 "profile" Zernio por workspace (owner_user_id). Cada
// profile agrupa as contas (accounts) que aquela empresa conectou. O profileId
// fica salvo em zernio_accounts. A API key é única da plataforma chatzen.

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

function firstString(...vals: unknown[]): string | null {
  for (const v of vals) if (typeof v === "string" && v.trim()) return v.trim();
  return null;
}

export type ZernioPlatform = "whatsapp" | "instagram" | "facebook";

export type ZernioProfile = {
  _id: string;
  userId: string;
  name: string;
  isDefault: boolean;
  accountUsernames?: string[];
};

export type ZernioConversation = {
  id: string;
  platform: string;
  accountId: string;
  accountUsername?: string;
  participantId: string;
  participantName?: string;
  participantPicture?: string;
  lastMessage?: string;
  updatedTime?: string;
  status?: "active" | "archived";
  unreadCount?: number;
  url?: string;
  instagramProfile?: {
    isFollower?: boolean;
    isFollowing?: boolean;
    followerCount?: number;
    isVerified?: boolean;
  };
  metadata?: Record<string, unknown>;
};

export type ZernioSendBody = {
  accountId: string;
  message?: string; // texto (campo correto da API — NÃO é "text")
  attachmentUrl?: string;
  attachmentType?: "image" | "video" | "audio" | "file";
  attachmentName?: string;
  voiceNote?: boolean;
  replyTo?: string; // platformMessageId da mensagem citada
  // Instagram/Facebook: enviar fora da janela de 24h (HUMAN_AGENT → até 7 dias).
  messageTag?: "HUMAN_AGENT";
  messagingType?: "MESSAGE_TAG";
  interactive?: Record<string, unknown>;
  location?: {
    latitude: number;
    longitude: number;
    name?: string;
    address?: string;
  };
  contacts?: unknown[];
};

export const zernio = {
  // ---------- Profiles ----------
  listProfiles: () => call<{ profiles: ZernioProfile[] }>("/profiles"),

  createProfile: (body: { name: string; color?: string }) =>
    call<{ profile: ZernioProfile } | ZernioProfile>("/profiles", {
      method: "POST",
      json: body,
    }),

  // ---------- Connect (OAuth redirect flow) ----------
  // Retorna { authUrl } — redirecione o usuário pra lá. Após o signup na Meta,
  // a Zernio processa o callback e redireciona pro redirectUrl com
  // ?connected=<platform>&profileId=...&accountId=...&username=...
  getWhatsAppAuthUrl: (profileId: string, redirectUrl: string) =>
    call<{ authUrl: string; state: string }>("/connect/whatsapp", {
      method: "GET",
      query: { profileId, redirect_url: redirectUrl },
    }),

  getInstagramAuthUrl: (profileId: string, redirectUrl: string) =>
    call<{ authUrl: string; state: string }>("/connect/instagram", {
      method: "GET",
      query: { profileId, redirect_url: redirectUrl },
    }),

  getFacebookAuthUrl: (profileId: string, redirectUrl: string) =>
    call<{ authUrl: string; state: string }>("/connect/facebook", {
      method: "GET",
      query: { profileId, redirect_url: redirectUrl },
    }),

  // ---------- Accounts ----------
  listAccounts: (profileId?: string) =>
    call<any>("/accounts", { method: "GET", query: { profileId } }),

  // Hard delete na Zernio — libera o slot do plano e revoga o vínculo OAuth.
  // Espelha o mesmo endpoint usado pelo cliente de publicação (ver
  // zernio-publishing.server.ts).
  deleteAccount: (accountId: string) =>
    call<any>(`/accounts/${encodeURIComponent(accountId)}`, { method: "DELETE" }),

  // ---------- Inbox: conversations ----------
  listConversations: (params?: {
    profileId?: string;
    platform?: ZernioPlatform;
    accountId?: string;
    status?: "active" | "archived";
    limit?: number;
    cursor?: string;
  }) =>
    call<{
      data: ZernioConversation[];
      pagination?: { hasMore: boolean; nextCursor?: string };
    }>("/inbox/conversations", {
      method: "GET",
      query: {
        profileId: params?.profileId,
        platform: params?.platform,
        accountId: params?.accountId,
        status: params?.status,
        limit: params?.limit ? String(params.limit) : undefined,
        cursor: params?.cursor,
      },
    }),

  getConversation: (conversationId: string) =>
    call<ZernioConversation>(`/inbox/conversations/${encodeURIComponent(conversationId)}`),

  markConversationRead: (conversationId: string) =>
    call(`/inbox/conversations/${encodeURIComponent(conversationId)}/read`, {
      method: "POST",
    }),

  // ---------- Inbox: messages ----------
  listMessages: (conversationId: string, params?: { limit?: number; cursor?: string }) =>
    call<any>(`/inbox/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: "GET",
      query: {
        limit: params?.limit ? String(params.limit) : undefined,
        cursor: params?.cursor,
      },
    }),

  sendMessage: (conversationId: string, body: ZernioSendBody) =>
    call<any>(`/inbox/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: "POST",
      json: body,
    }),

  addReaction: (conversationId: string, messageId: string, emoji: string) =>
    call(
      `/inbox/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/reactions`,
      { method: "POST", json: { emoji } },
    ),

  sendTyping: (conversationId: string) =>
    call(`/inbox/conversations/${encodeURIComponent(conversationId)}/typing`, {
      method: "POST",
    }),

  // ---------- WhatsApp templates ----------
  // Lista os templates aprovados da WABA associada à conta. São buscados
  // direto da WhatsApp Cloud API (Meta), então refletem o status real.
  listTemplates: (accountId: string) =>
    call<any>("/whatsapp/templates", { method: "GET", query: { accountId } }),

  // Envia um template aprovado dentro de uma conversa existente. `elements`
  // carrega { name, language, components } (components preenche variáveis do
  // header/body/botões, na ordem). Usado quando a janela de 24h já fechou.
  sendTemplateToConversation: (
    conversationId: string,
    elements: Array<{ name: string; language: string; components?: unknown[] }>,
  ) =>
    call<any>(`/inbox/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: "POST",
      json: { template: { elements } },
    }),

  listContacts: (query: {
    profileId: string;
    accountId?: string;
    platform?: string;
    search?: string;
    tag?: string;
    limit?: number;
    skip?: number;
  }) =>
    call<any>("/contacts", {
      method: "GET",
      query: {
        profileId: query.profileId,
        accountId: query.accountId,
        platform: query.platform,
        search: query.search,
        tag: query.tag,
        limit: query.limit != null ? String(query.limit) : undefined,
        skip: query.skip != null ? String(query.skip) : undefined,
      },
    }),

  getInboxVolume: (query: {
    profileId: string;
    fromDate: string;
    toDate?: string;
    platform?: string;
    accountId?: string;
  }) =>
    call<any>("/analytics/inbox/volume", {
      method: "GET",
      query: {
        profileId: query.profileId,
        fromDate: query.fromDate,
        toDate: query.toDate,
        platform: query.platform,
        accountId: query.accountId,
      },
    }),

  listBroadcasts: (query: { profileId: string; status?: string; platform?: string }) =>
    call<any>("/broadcasts", {
      method: "GET",
      query: {
        profileId: query.profileId,
        status: query.status,
        platform: query.platform,
      },
    }),

  createBroadcast: (body: Record<string, unknown>) =>
    call<any>("/broadcasts", { method: "POST", json: body }),

  addBroadcastRecipients: (
    broadcastId: string,
    body: { contactIds?: string[]; phones?: string[]; useSegment?: boolean },
  ) =>
    call<any>(`/broadcasts/${encodeURIComponent(broadcastId)}/recipients`, {
      method: "POST",
      json: body,
    }),

  sendBroadcast: (broadcastId: string) =>
    call<any>(`/broadcasts/${encodeURIComponent(broadcastId)}/send`, { method: "POST" }),

  createWhatsAppTemplate: (body: Record<string, unknown>) =>
    call<any>("/whatsapp/templates", { method: "POST", json: body }),

  patchWhatsAppTemplate: (templateName: string, body: Record<string, unknown>) =>
    call<any>(`/whatsapp/templates/${encodeURIComponent(templateName)}`, {
      method: "PATCH",
      json: body,
    }),

  deleteWhatsAppTemplate: (templateName: string, query: { accountId: string; language?: string }) =>
    call<any>(`/whatsapp/templates/${encodeURIComponent(templateName)}`, {
      method: "DELETE",
      query: { accountId: query.accountId, language: query.language },
    }),

  lookupWhatsAppLibraryTemplate: (query: { accountId: string; name: string; language?: string }) =>
    call<any>("/whatsapp/template-library", {
      method: "GET",
      query: { accountId: query.accountId, name: query.name, language: query.language },
    }),

  getWhatsAppBusinessProfile: (accountId: string) =>
    call<any>("/whatsapp/business-profile", { method: "GET", query: { accountId } }),

  updateWhatsAppBusinessProfile: (body: Record<string, unknown>) =>
    call<any>("/whatsapp/business-profile", { method: "POST", json: body }),

  getWhatsAppNumberInfo: (accountId: string) =>
    call<any>("/whatsapp/number-info", { method: "GET", query: { accountId } }),

  listWhatsAppFlows: (accountId: string) =>
    call<any>("/whatsapp/flows", { method: "GET", query: { accountId } }),

  createWhatsAppFlow: (body: Record<string, unknown>) =>
    call<any>("/whatsapp/flows", { method: "POST", json: body }),

  uploadWhatsAppFlowJson: (flowId: string, body: Record<string, unknown>) =>
    call<any>(`/whatsapp/flows/${encodeURIComponent(flowId)}/json`, {
      method: "PUT",
      json: body,
    }),

  publishWhatsAppFlow: (flowId: string, accountId: string) =>
    call<any>(`/whatsapp/flows/${encodeURIComponent(flowId)}/publish`, {
      method: "POST",
      json: { accountId },
    }),

  listWhatsAppFlowResponses: (query: { accountId: string; flowId: string }) =>
    call<any>("/whatsapp/flow-responses", {
      method: "GET",
      query: { accountId: query.accountId, flowId: query.flowId },
    }),

  listWhatsAppGroups: (accountId: string) =>
    call<any>("/whatsapp/groups", { method: "GET", query: { accountId } }),

  createWhatsAppGroup: (body: { accountId: string; subject: string; description?: string }) =>
    call<any>("/whatsapp/groups", { method: "POST", json: body }),

  getWhatsAppCalling: (accountId: string) =>
    call<any>("/whatsapp/calling", { method: "GET", query: { accountId } }),

  enableWhatsAppCalling: (phoneNumberDocId: string, body: Record<string, unknown>) =>
    call<any>(`/whatsapp/calling/${encodeURIComponent(phoneNumberDocId)}`, {
      method: "POST",
      json: body,
    }),

  uploadWhatsAppProfilePhoto: (body: { accountId: string; url: string }) =>
    call<any>("/whatsapp/business-profile/photo", { method: "POST", json: body }),

  addWhatsAppGroupParticipants: (
    groupId: string,
    body: { accountId: string; phoneNumbers: string[] },
  ) =>
    call<any>(`/whatsapp/wa-groups/${encodeURIComponent(groupId)}/participants`, {
      method: "POST",
      query: { accountId: body.accountId },
      json: { phoneNumbers: body.phoneNumbers },
    }),

  createWhatsAppGroupInviteLink: (groupId: string, accountId: string) =>
    call<any>(`/whatsapp/wa-groups/${encodeURIComponent(groupId)}/invite-link`, {
      method: "POST",
      query: { accountId },
    }),
};

// ============================================================
// Download de mídia recebida via Zernio.
//
// WhatsApp: a `url` do attachment aponta para GET /whatsapp/media/... da Zernio,
// que é AUTENTICADO (exige Authorization: Bearer) e EXPIRA em ~7 dias (a mídia
// vive no store da Meta, não da Zernio). Por isso baixamos no recebimento e
// persistimos no nosso Storage — nunca guardar a URL crua da Zernio.
// Instagram/Facebook: `url` é CDN público (o header é inofensivo, mas só
// enviamos para hosts da Zernio para não vazar a key a terceiros).
// ============================================================
export async function downloadZernioMedia(
  url: string,
): Promise<{ buffer: Buffer; mime: string } | null> {
  try {
    const isZernioHost = /(^https?:\/\/)?([^/]*\.)?zernio\.com\//i.test(url);
    const headers: Record<string, string> = {};
    if (isZernioHost) headers.Authorization = `Bearer ${KEY()}`;
    const res = await fetch(url, { headers });
    if (!res.ok) {
      console.error("[zernio media] download falhou:", res.status, url.slice(0, 80));
      return null;
    }
    const mime =
      res.headers.get("content-type")?.split(";")[0].trim() || "application/octet-stream";
    const buffer = Buffer.from(new Uint8Array(await res.arrayBuffer()));
    return { buffer, mime };
  } catch (e: any) {
    console.error("[zernio media] erro:", e?.message ?? e);
    return null;
  }
}

/**
 * Garante que o workspace tenha um profile Zernio dedicado. Cria sob demanda.
 * Retorna o profileId. (1 profile por empresa → isola as contas conectadas.)
 */
export async function ensureZernioProfile(workspaceLabel: string): Promise<string> {
  const { profiles } = await zernio.listProfiles();
  const wanted = `zapflow:${workspaceLabel}`;
  const found = profiles.find((p) => p.name === wanted);
  if (found) return found._id;
  const created: any = await zernio.createProfile({ name: wanted });
  const id = created?.profile?._id ?? created?._id;
  if (!id) throw new Error("Falha ao criar profile Zernio.");
  return id as string;
}


// ============================================================
// Envio + persistência para canais Zernio (whatsapp_cloud / instagram).
// Usado pelo roteamento em evolution.functions.ts quando contact.channel != evolution.
// Server-only (supabaseAdmin + zernio HTTP). NÃO importar em código de cliente.
// ============================================================
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { phoneLookupValues } from "@/lib/phone";

export function isRehostedChatMediaUrl(url: string | null | undefined): boolean {
  return !!url && /\/storage\/v1\/object\/public\/chat-media\//.test(url);
}

function pictureFromConversationPayload(raw: unknown): string | null {
  const obj = (raw ?? {}) as Record<string, unknown>;
  const nested =
    (obj.conversation as Record<string, unknown> | undefined) ??
    (obj.data as Record<string, unknown> | undefined) ??
    obj;
  const participant = nested.participant as Record<string, unknown> | undefined;
  const sender = nested.sender as Record<string, unknown> | undefined;
  return firstString(
    nested.participantPicture,
    participant?.picture,
    participant?.profilePicture,
    participant?.profile_pic,
    nested.picture,
    nested.profilePicture,
    nested.profilePictureUrl,
    sender?.picture,
    sender?.profile_pic,
  );
}

/** Foto do participante via API — o webhook às vezes omite `participantPicture`. */
export async function pictureFromZernioConversation(
  conversationId: string,
): Promise<string | null> {
  try {
    const raw = await zernio.getConversation(conversationId);
    return pictureFromConversationPayload(raw);
  } catch (e) {
    console.warn(
      "[zernio avatar] getConversation falhou:",
      (e as Error)?.message ?? e,
    );
    return null;
  }
}

async function downloadImageWithRetry(
  url: string,
  attempts = 3,
): Promise<{ buffer: Buffer; mime: string } | null> {
  for (let i = 0; i < attempts; i++) {
    const dl = await downloadZernioMedia(url);
    if (dl && dl.buffer.length > 32 && !dl.mime.startsWith("text/html")) {
      return dl;
    }
    if (i < attempts - 1) {
      await new Promise((r) => setTimeout(r, 200 * (i + 1)));
    }
  }
  return null;
}

/**
 * Copia a foto de perfil (CDN Meta, anti-hotlink) para o Storage público.
 * Sem isso o <img> no browser toma 403 e cai na inicial.
 */
export async function rehostZernioProfilePicture(
  ownerUserId: string,
  rawUrl: string,
): Promise<string | null> {
  const dl = await downloadImageWithRetry(rawUrl);
  if (!dl) return null;
  const mime = dl.mime.startsWith("image/") ? dl.mime.split(";")[0].trim() : "image/jpeg";
  const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
  const path = `${ownerUserId}/avatars/${crypto.randomUUID()}.${ext}`;
  const { error: upErr } = await supabaseAdmin.storage
    .from("chat-media")
    .upload(path, dl.buffer, { contentType: mime, upsert: false });
  if (upErr) {
    console.warn("[zernio avatar] upload falhou:", upErr.message);
    return null;
  }
  const { data: pub } = supabaseAdmin.storage.from("chat-media").getPublicUrl(path);
  return pub?.publicUrl && isRehostedChatMediaUrl(pub.publicUrl) ? pub.publicUrl : null;
}

/**
 * Resolve a melhor URL disponível (webhook e/ou GET conversa) e re-hospeda.
 */
export async function persistZernioContactAvatar(args: {
  ownerUserId: string;
  conversationId: string;
  webhookPicture?: string | null;
  phone?: string | null;
}): Promise<string | null> {
  const tried = new Set<string>();
  const tryUrl = async (url: string | null | undefined) => {
    const u = url?.trim();
    if (!u || tried.has(u)) return null;
    tried.add(u);
    return rehostZernioProfilePicture(args.ownerUserId, u);
  };

  const fromWebhook = await tryUrl(args.webhookPicture);
  if (fromWebhook) return fromWebhook;

  const fromApi = await pictureFromZernioConversation(args.conversationId);
  const fromConv = await tryUrl(fromApi);
  if (fromConv) return fromConv;

  return avatarFromSamePhoneContact(args.ownerUserId, args.phone);
}

/** Mesmo telefone em outro canal (ex. QR antigo) — a Meta Cloud quase nunca manda foto. */
export async function avatarFromSamePhoneContact(
  ownerUserId: string,
  phone: string | null | undefined,
): Promise<string | null> {
  // Casava pelos últimos 10 dígitos, o que dava a foto de um mexicano para um
  // brasileiro de final parecido. Agora é igualdade nas formas do mesmo número.
  const values = phoneLookupValues(phone);
  if (values.length === 0) return null;
  const { data } = await supabaseAdmin
    .from("contacts")
    .select("avatar_url")
    .eq("owner_user_id", ownerUserId)
    .not("avatar_url", "is", null)
    .in("phone", values)
    .limit(1);
  const url = (data?.[0] as { avatar_url?: string | null } | undefined)?.avatar_url;
  return url && url.length > 8 ? url : null;
}

type ZernioChannel = "whatsapp_cloud" | "instagram" | "facebook";

function platformForChannel(channel: ZernioChannel): ZernioPlatform {
  if (channel === "instagram") return "instagram";
  if (channel === "facebook") return "facebook";
  return "whatsapp";
}

export async function sendZernioToContact(params: {
  ownerUserId: string;
  contactId: string;
  channel: ZernioChannel;
  text?: string;
  attachment?: { url: string; mime: string; name?: string; voiceNote?: boolean };
  interactive?: Record<string, unknown>;
  location?: ZernioSendBody["location"];
  contacts?: unknown[];
  /** platformMessageId da mensagem citada (opcional). */
  replyToExternalId?: string;
  /** null quando quem envia é a IA; senão o id do atendente humano. */
  sentBy?: string | null;
  /** Instagram/Facebook fora da janela de 24h: HUMAN_AGENT reabre até 7 dias. */
  messageTag?: "HUMAN_AGENT";
  messagingType?: "MESSAGE_TAG";
  /** preview p/ persistir na mensagem citada. */
  quoted?: {
    messageId: string;
    preview?: { content?: string; author?: string; message_type?: string };
  };
}): Promise<{ ok: true; externalId: string | null }> {
  const platform = platformForChannel(params.channel);

  const { data: contact, error: ce } = await supabaseAdmin
    .from("contacts")
    .select("id,external_conversation_id")
    .eq("id", params.contactId)
    .eq("owner_user_id", params.ownerUserId)
    .maybeSingle();
  if (ce || !contact?.external_conversation_id) {
    throw new Error("Contato sem conversa Zernio associada.");
  }

  const { data: account } = await supabaseAdmin
    .from("zernio_accounts")
    .select("account_id,status")
    .eq("owner_user_id", params.ownerUserId)
    .eq("platform", platform)
    .maybeSingle();
  if (!account?.account_id) {
    throw new Error(
      `Canal ${platform} não conectado neste workspace (conecte via OAuth em Ajustes).`,
    );
  }

  const conversationId = contact.external_conversation_id as string;

  const body: ZernioSendBody = { accountId: account.account_id as string };
  if (params.text) body.message = params.text;
  if (params.attachment) {
    body.attachmentUrl = params.attachment.url;
    body.attachmentType = mimeToAttachmentType(params.attachment.mime, params.attachment.voiceNote);
    if (params.attachment.name) body.attachmentName = params.attachment.name;
    // Instagram não suporta voiceNote (não tem conceito de "nota de voz" no DM).
    // Mandar o flag causa rejeição da API. Áudio é enviado como attachment normal.
    if (params.attachment.voiceNote && params.channel === "whatsapp_cloud") body.voiceNote = true;
  }
  if (params.replyToExternalId) body.replyTo = params.replyToExternalId;
  if (params.messageTag) {
    body.messageTag = params.messageTag;
    body.messagingType = params.messagingType ?? "MESSAGE_TAG";
  }
  if (params.interactive) body.interactive = params.interactive;
  if (params.location) body.location = params.location;
  if (params.contacts?.length) body.contacts = params.contacts;

  let externalId: string | null = null;
  try {
    const r: any = await zernio.sendMessage(conversationId, body);
    externalId = firstSendId(r);
  } catch (e: any) {
    throw new Error(`Falha no envio (${platform}): ${e?.message ?? e}`);
  }

  const messageType = params.attachment
    ? attachmentMessageType(params.attachment.mime, params.attachment.voiceNote)
    : "text";

  const insert: Record<string, unknown> = {
    owner_user_id: params.ownerUserId,
    contact_id: params.contactId,
    direction: "outbound",
    content: params.text ?? "",
    message_type: messageType,
    status: "sent",
    sent_by: params.sentBy ?? null,
    channel: params.channel,
    external_conversation_id: conversationId,
    whatsapp_message_id: externalId,
    quoted_message_id: params.quoted?.messageId ?? null,
    quoted_preview: params.quoted?.preview ?? null,
    // sentBy null = enviado pela IA (job-worker). Marca is_ai para o inbox
    // diferenciar resposta automática de mensagem de atendente humano.
    ...(params.sentBy == null ? { is_ai: true } : {}),
  };
  if (params.attachment) {
    insert.media_url = params.attachment.url;
    insert.media_mime = params.attachment.mime;
    insert.media_name = params.attachment.name ?? null;
  }
  await supabaseAdmin.from("messages").insert(insert);

  if (params.sentBy) {
    const { advanceKanbanOnOutbound } = await import("@/lib/kanban-contact.server");
    await advanceKanbanOnOutbound(params.contactId, "human", {}, params.sentBy);
  }

  return { ok: true, externalId };
}

/**
 * Envia um modelo aprovado da Meta para um contato WhatsApp oficial e grava no inbox.
 * Usado pelas automações nativas fora da janela de 24h.
 */
export async function sendZernioTemplateToContact(params: {
  ownerUserId: string;
  contactId: string;
  name: string;
  language: string;
  bodyParams: string[];
  previewText: string;
}): Promise<{ ok: true; externalId: string | null }> {
  const { data: contact, error: ce } = await supabaseAdmin
    .from("contacts")
    .select("id,channel,external_conversation_id")
    .eq("id", params.contactId)
    .eq("owner_user_id", params.ownerUserId)
    .maybeSingle();
  if (ce || !contact?.external_conversation_id) {
    throw new Error("Contato sem conversa Zernio associada.");
  }
  if ((contact as { channel?: string }).channel !== "whatsapp_cloud") {
    throw new Error("Modelos da Meta só valem no WhatsApp oficial.");
  }

  const components =
    params.bodyParams.length > 0
      ? [
          {
            type: "body",
            parameters: params.bodyParams.map((text) => ({ type: "text", text })),
          },
        ]
      : [];

  let externalId: string | null = null;
  try {
    const r: any = await zernio.sendTemplateToConversation(
      contact.external_conversation_id as string,
      [{ name: params.name, language: params.language, components }],
    );
    externalId = firstSendId(r);
  } catch (e: any) {
    throw new Error(`Falha ao enviar modelo: ${e?.message ?? e}`);
  }

  await supabaseAdmin.from("messages").insert({
    owner_user_id: params.ownerUserId,
    contact_id: params.contactId,
    direction: "outbound",
    content: params.previewText,
    message_type: "text",
    status: "sent",
    sent_by: null,
    channel: "whatsapp_cloud",
    external_conversation_id: contact.external_conversation_id,
    whatsapp_message_id: externalId,
    is_ai: true,
  });

  await supabaseAdmin
    .from("contacts")
    .update({
      last_message: params.previewText,
      last_message_at: new Date().toISOString(),
      last_direction: "outbound",
    })
    .eq("id", params.contactId);

  return { ok: true, externalId };
}

function firstSendId(r: any): string | null {
  return (
    firstString(
      r?.message?.id,
      r?.message?.platformMessageId,
      r?.data?.id,
      r?.data?.message?.id,
      r?.platformMessageId,
      r?.messageId,
      r?.id,
    ) ?? null
  );
}

function attachmentMessageType(
  mime: string,
  voiceNote?: boolean,
): "image" | "audio" | "video" | "document" {
  const m = (mime || "").toLowerCase();
  if (voiceNote || m.startsWith("audio/")) return "audio";
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("video/")) return "video";
  return "document";
}

// Tipo de anexo que a API da Zernio espera (image/video/audio/file).
function mimeToAttachmentType(
  mime: string,
  voiceNote?: boolean,
): "image" | "video" | "audio" | "file" {
  const m = (mime || "").toLowerCase();
  if (voiceNote || m.startsWith("audio/")) return "audio";
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("video/")) return "video";
  return "file";
}
