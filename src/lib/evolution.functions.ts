import { createServerFn } from "@tanstack/react-start";
import { getRequest, getRequestHost } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { evo, extractQRCode, instanceNameForOwner, normalizeQRCodeImage, tryFetchProfilePicture, sendMediaToContact } from "@/lib/evolution.server";
import { resolveWorkspaceOwnerId } from "@/lib/workspace.server";
import {
  assertExclusiveWhatsApp,
  assertWorkspaceCapability,
} from "@/lib/workspace-capabilities.server";
import { sendZernioToContact, persistZernioContactAvatar, isRehostedChatMediaUrl, zernio } from "@/lib/zernio.server";

import { isZernioMessagingChannel, parseContactChannel, type ContactChannel } from "@/lib/contact-channel";
import { advanceKanbanOnOutbound } from "@/lib/kanban-contact.server";

// Descobre por qual canal o contato conversa. Contatos antigos (sem coluna
// preenchida) caem em 'whatsapp_evolution' → fluxo Evolution intocado.
async function contactChannel(ownerUserId: string, contactId: string): Promise<ContactChannel> {
  const { data } = await supabaseAdmin
    .from("contacts")
    .select("channel")
    .eq("id", contactId)
    .eq("owner_user_id", ownerUserId)
    .maybeSingle();
  const c = (data?.channel as string | null) ?? "whatsapp_evolution";
  return parseContactChannel(c);
}

const WEBHOOK_EVENTS = ["MESSAGES_UPSERT", "MESSAGES_UPDATE", "SEND_MESSAGE_UPDATE", "CONNECTION_UPDATE", "QRCODE_UPDATED"];

function publicWhatsappInstance<T extends Record<string, unknown> | null | undefined>(
  row: T,
  extra?: Record<string, unknown>,
) {
  if (!row) return null;
  const { webhook_secret: _omit, ...safe } = row;
  return extra ? { ...safe, ...extra } : safe;
}

function isPublicHost(host: string | null | undefined): host is string {
  if (!host) return false;
  return !/^(localhost|127\.|0\.0\.0\.0|::1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(host);
}

const FALLBACK_PUBLIC_URL = "https://project--e2215eb7-4cbb-4afc-8773-9f93425b90f1.lovable.app";

function publicBaseUrl(): string {
  const fromEnv =
    process.env.PUBLIC_APP_URL ||
    process.env.APP_PUBLIC_URL ||
    process.env.VITE_PUBLIC_APP_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  try {
    const req = getRequest();
    const fwdHost = req.headers.get("x-forwarded-host");
    const fwdProto = req.headers.get("x-forwarded-proto") ?? "https";
    if (isPublicHost(fwdHost)) return `${fwdProto}://${fwdHost}`;
    const host = getRequestHost();
    if (isPublicHost(host)) return `https://${host}`;
  } catch {}
  return FALLBACK_PUBLIC_URL;
}

async function getOrCreateRow(userId: string) {
  const name = instanceNameForOwner(userId);
  const { data: existing } = await supabaseAdmin
    .from("whatsapp_instances")
    .select("*")
    .eq("instance_name", name)
    .maybeSingle();
  if (existing) {
    if (!existing.webhook_secret) {
      const secret = crypto.randomUUID();
      const { data: patched } = await supabaseAdmin
        .from("whatsapp_instances")
        .update({ webhook_secret: secret })
        .eq("id", existing.id)
        .select("*")
        .maybeSingle();
      return patched ?? { ...existing, webhook_secret: secret };
    }
    return existing;
  }
  const { data, error } = await supabaseAdmin
    .from("whatsapp_instances")
    .insert({
      instance_name: name,
      owner_user_id: userId,
      status: "disconnected",
      webhook_secret: crypto.randomUUID(),
    })
    .select("*")
    .single();
  if (error) throw new Error(`DB: ${error.message}`);
  return data;
}

function isAuthError(msg: string): boolean {
  return !/already|exist|in use/i.test(msg) && /forbidden|unauthorized|missing global api key|invalid api key|api key/i.test(msg);
}

function payloadKeys(payload: any): string[] {
  if (!payload || typeof payload !== "object") return [];
  return Object.keys(payload);
}

function firstFetchedInstance(payload: any): any | null {
  if (Array.isArray(payload)) return payload[0] ?? null;
  if (Array.isArray(payload?.instances)) return payload.instances[0] ?? null;
  if (Array.isArray(payload?.data)) return payload.data[0] ?? null;
  return payload?.instance ?? payload ?? null;
}

async function ensureWebhook(name: string, webhookUrl: string, webhookSecret: string) {
  try {
    await evo.setWebhook(name, {
      webhook: {
        enabled: true,
        url: webhookUrl,
        headers: { "x-webhook-secret": webhookSecret },
        byEvents: false,
        base64: true,
        events: WEBHOOK_EVENTS,
      },
    });
  } catch (e: any) {
    const msg = String(e?.message ?? "");
    if (isAuthError(msg)) {
      console.error("[evolution] setWebhook auth error:", msg);
      throw new Error(
        "Evolution API recusou a autenticação ao registrar o webhook. Verifique EVOLUTION_API_KEY (Lovable) vs AUTHENTICATION_API_KEY (Railway).",
      );
    }
    console.warn("[evolution] setWebhook:", msg);
  }
}

async function configureEvolutionInstance(name: string, webhookUrl: string, webhookSecret: string) {
  let created: any = null;
  try {
    created = await evo.createInstance({
      instanceName: name,
      integration: "WHATSAPP-BAILEYS",
      qrcode: true,
      webhook: {
        url: webhookUrl,
        headers: { "x-webhook-secret": webhookSecret },
        events: WEBHOOK_EVENTS,
        webhookByEvents: false,
        webhookBase64: true,
      },
    });
  } catch (e: any) {
    const msg = String(e?.message ?? "");
    const exists = /already|exist|in use/i.test(msg);
    if (exists) {
      console.log("[evolution] createInstance: instância já existe, seguindo");
    } else if (isAuthError(msg)) {
      console.error("[evolution] createInstance auth error:", msg);
      throw new Error(
        "Evolution API recusou a autenticação (Forbidden). Verifique se o secret EVOLUTION_API_KEY no Lovable é EXATAMENTE igual ao AUTHENTICATION_API_KEY no Railway, e se EVOLUTION_API_URL aponta para o SERVER_URL correto da Evolution.",
      );
    } else {
      console.warn("[evolution] createInstance:", msg);
      throw new Error(`Falha em /instance/create: ${msg}`);
    }
  }

  await ensureWebhook(name, webhookUrl, webhookSecret);

  return normalizeQRCodeImage(extractQRCode(created));
}

export const getInstance = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const name = instanceNameForOwner(context.userId);
    const { data } = await supabaseAdmin
      .from("whatsapp_instances")
      .select("id,instance_name,status,phone_number,profile_name,qr_code,qr_expires_at,last_connected_at,updated_at")
      .eq("instance_name", name)
      .maybeSingle();
    const baseUrl = publicBaseUrl();
    const webhookUrl = data && baseUrl ? `${baseUrl}/api/public/evolution/${data.id}` : null;
    return { instance: publicWhatsappInstance(data, { webhook_url: webhookUrl }), serverTime: Date.now() };
  });

export const connectInstance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ownerId = await assertWorkspaceCapability(context.userId, "chat_whatsapp_qr");
    await assertExclusiveWhatsApp(ownerId, "qr");
    const row = await getOrCreateRow(ownerId);
    const name = row.instance_name as string;
    const baseUrl = publicBaseUrl();
    const webhookUrl = baseUrl ? `${baseUrl}/api/public/evolution/${row.id}` : null;
    const webhookSecret = (row.webhook_secret as string | null) ?? "";

    let qr: string | null = null;

    // 0) Deleta a instância existente para garantir pairing fresco
    // Tolerante a 404 (primeira conexão — instância ainda não existe)
    try {
      await evo.logout(name);
    } catch {}
    let existed = true;
    try {
      await evo.deleteInstance(name);
    } catch (e: any) {
      const msg = String(e?.message ?? e);
      if (isAuthError(msg)) {
        throw new Error(
          "Evolution API recusou a autenticação (Forbidden). Verifique EVOLUTION_API_KEY (Lovable) vs AUTHENTICATION_API_KEY (Railway).",
        );
      }
      if (/404|not found|does not exist/i.test(msg)) {
        existed = false;
      }
    }

    // Aguarda Evolution processar a deleção antes de recriar
    if (existed) await new Promise((r) => setTimeout(r, 1500));

    // 1) Cria instância nova (já retorna QR na maioria das versões)
    try {
      const created = await evo.createInstance({
        instanceName: name,
        integration: "WHATSAPP-BAILEYS",
        qrcode: true,
        ...(webhookUrl && webhookSecret
          ? {
              webhook: {
                url: webhookUrl,
                headers: { "x-webhook-secret": webhookSecret },
                events: WEBHOOK_EVENTS,
                webhookByEvents: false,
                webhookBase64: true,
              },
            }
          : {}),
      });
      qr = await normalizeQRCodeImage(extractQRCode(created));
    } catch (e: any) {
      const msg = String(e?.message ?? e);
      if (isAuthError(msg)) {
        throw new Error(
          "Evolution API recusou a autenticação (Forbidden) ao criar a instância. Verifique EVOLUTION_API_KEY.",
        );
      }
      if (!/already|exist|in use/i.test(msg)) {
        console.warn("[evolution] createInstance:", msg);
      }
    }

    // 2) Retry no connect — Baileys leva mais tempo na primeira criação
    if (!qr) {
      for (let attempt = 0; attempt < 5 && !qr; attempt++) {
        if (attempt > 0) await new Promise((r) => setTimeout(r, (attempt + 1) * 800));
        try {
          const r = await evo.connect(name);
          qr = await normalizeQRCodeImage(extractQRCode(r));
        } catch (e: any) {
          console.warn(`[evolution] connect attempt ${attempt + 1}:`, e?.message ?? e);
        }
      }
    }

    if (!qr) {
      await supabaseAdmin
        .from("whatsapp_instances")
        .update({ status: "error", qr_code: null })
        .eq("id", row.id);
      throw new Error("Não foi possível obter o QR Code. Tente novamente em alguns segundos.");
    }

    // 3) Salva QR no DB ANTES do webhook (que pode falhar sem afetar o QR)
    const { data: updated } = await supabaseAdmin
      .from("whatsapp_instances")
      .update({
        status: "pending",
        qr_code: qr,
        qr_expires_at: new Date(Date.now() + 30_000).toISOString(),
      })
      .eq("id", row.id)
      .select("*")
      .single();

    // 4) Webhook é best-effort, nunca derruba o QR
    if (webhookUrl) {
      try {
        await ensureWebhook(name, webhookUrl, webhookSecret);
      } catch (e: any) {
        console.warn("[evolution] webhook (não bloqueia QR):", e?.message ?? e);
      }
    }

    return { instance: publicWhatsappInstance(updated, { webhook_url: webhookUrl }), qr, serverTime: Date.now() };
  });

export const registerWebhook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const row = await getOrCreateRow(context.userId);
    const name = row.instance_name as string;
    const baseUrl = publicBaseUrl();
    if (!baseUrl) {
      throw new Error(
        "URL pública do app não detectada. Defina o secret PUBLIC_APP_URL (ex.: https://github-vercel-bridge.lovable.app) e tente novamente.",
      );
    }
    const webhookUrl = `${baseUrl}/api/public/evolution/${row.id}`;
    await evo.setWebhook(name, {
      webhook: {
        enabled: true,
        url: webhookUrl,
        headers: { "x-webhook-secret": row.webhook_secret as string },
        byEvents: false,
        base64: true,
        events: WEBHOOK_EVENTS,
      },
    });
    return { instance: publicWhatsappInstance(row, { webhook_url: webhookUrl }), webhookUrl, serverTime: Date.now() };
  });

const refreshInput = z.object({ forceQrRefresh: z.boolean().optional() }).optional();

export const refreshInstanceStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => refreshInput.parse(d))
  .handler(async ({ data, context }) => {
    const name = instanceNameForOwner(context.userId);
    const { data: row } = await supabaseAdmin
      .from("whatsapp_instances")
      .select("*")
      .eq("instance_name", name)
      .maybeSingle();
    if (!row) return { instance: null, serverTime: Date.now() };

    let state: string | null = null;
    let phone: string | null = null;
    let profile: string | null = null;
    try {
      const r: any = await evo.connectionState(name);
      state = r?.instance?.state ?? r?.state ?? null;
    } catch (e: any) {
      console.warn("[evolution] connectionState:", e?.message);
    }
    try {
      const list: any = await evo.fetchInstances(name);
      const inst = Array.isArray(list) ? list[0] : list?.[0] ?? list;
      const data = inst?.instance ?? inst;
      const ownerRaw: string | undefined =
        data?.ownerJid ?? data?.owner ?? data?.wuid ?? data?.user?.id;
      phone = ownerRaw ? String(ownerRaw).split("@")[0].split(":")[0] : (data?.number ?? null);
      profile = data?.profileName ?? data?.profilename ?? data?.pushName ?? null;
      const picUrl: string | null =
        data?.profilePicUrl ?? data?.profilePictureUrl ?? data?.profile_pic_url ?? null;
      if (picUrl && typeof picUrl === "string" && picUrl.startsWith("http")) {
        try {
          await supabaseAdmin.from("profiles").update({ avatar_url: picUrl }).eq("id", context.userId);
        } catch (e: any) {
          console.warn("[evolution] update profile avatar:", e?.message);
        }
      }
    } catch (e: any) {
      console.warn("[evolution] fetchInstances:", e?.message);
    }

    const qrExpiresAt = row.qr_expires_at ? new Date(row.qr_expires_at).getTime() : 0;
    const qrExpired = !qrExpiresAt || qrExpiresAt <= Date.now();
    const hasUsableQr = Boolean(row.qr_code) && !qrExpired;
    const shouldRefreshQr = Boolean(data?.forceQrRefresh) || !row.qr_code || qrExpired;

    const status =
      state === "open"
        ? "connected"
        : state === "connecting" || row.status === "pending" || hasUsableQr
          ? "pending"
          : state === "close"
            ? "disconnected"
            : row.status;

    const update: Record<string, any> = { status };
    if (status === "connected") {
      update.last_connected_at = new Date().toISOString();
      update.qr_code = null;
      if (phone) update.phone_number = phone;
      if (profile) update.profile_name = profile;
    } else if (status === "pending" && shouldRefreshQr) {
      try {
        const r: any = await evo.connect(name);
        const qr = await normalizeQRCodeImage(extractQRCode(r));
        if (qr) {
          update.qr_code = qr;
          update.qr_expires_at = new Date(Date.now() + 30_000).toISOString();
        } else {
          update.status = row.qr_code ? "pending" : "error";
          if (!row.qr_code) update.qr_code = null;
        }
      } catch (e: any) {
        console.warn("[evolution] refresh qrcode:", e?.message);
        update.status = row.qr_code ? "pending" : "error";
        if (!row.qr_code) update.qr_code = null;
      }
    }

    const { data: updated } = await supabaseAdmin
      .from("whatsapp_instances")
      .update(update)
      .eq("id", row.id)
      .select("*")
      .single();

    return { instance: publicWhatsappInstance(updated), serverTime: Date.now() };
  });

export const disconnectInstance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const name = instanceNameForOwner(context.userId);
    try {
      await evo.logout(name);
    } catch (e: any) {
      console.warn("[evolution] logout:", e?.message);
    }
    const { data } = await supabaseAdmin
      .from("whatsapp_instances")
      .update({ status: "disconnected", qr_code: null, phone_number: null, profile_name: null })
      .eq("instance_name", name)
      .select("*")
      .maybeSingle();
    return { instance: publicWhatsappInstance(data), serverTime: Date.now() };
  });

const quotedInput = z
  .object({
    messageId: z.string().min(1).max(255),
    fromMe: z.boolean(),
    remoteJid: z.string().min(1).max(255),
    preview: z
      .object({
        content: z.string().max(2000).optional(),
        author: z.string().max(255).optional(),
        message_type: z.string().max(32).optional(),
      })
      .optional(),
  })
  .optional();

function buildQuotedPayload(q?: z.infer<typeof quotedInput>): any | undefined {
  if (!q) return undefined;
  return {
    key: { id: q.messageId, fromMe: q.fromMe, remoteJid: q.remoteJid },
    message: { conversation: q.preview?.content ?? "" },
  };
}

const sendInput = z.object({
  contactId: z.string().uuid(),
  text: z.string().min(1).max(4096),
  quoted: quotedInput,
});

export const sendWhatsAppMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => sendInput.parse(d))
  .handler(async ({ data, context }) => {
    // A instância e os dados são do DONO do workspace, não de quem está logado:
    // um atendente convidado tem userId próprio, mas o contato pertence ao dono.
    // `sent_by` abaixo segue sendo o usuário real, para autoria no relatório.
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    // Roteamento por canal: Zernio (WhatsApp oficial / Instagram) ou Evolution.
    const channel = await contactChannel(ownerId, data.contactId);
    if (channel !== "whatsapp_evolution") {
      return sendZernioToContact({
        ownerUserId: ownerId,
        contactId: data.contactId,
        channel,
        text: data.text,
        replyToExternalId: data.quoted?.messageId,
        sentBy: context.userId,
        quoted: data.quoted
          ? { messageId: data.quoted.messageId, preview: data.quoted.preview }
          : undefined,
      });
    }
    const name = instanceNameForOwner(ownerId);
    const { data: contact, error: ce } = await supabaseAdmin
      .from("contacts")
      .select("id,phone")
      .eq("id", data.contactId)
      .eq("owner_user_id", ownerId)
      .maybeSingle();
    if (ce || !contact?.phone) throw new Error("Contato sem telefone.");

    const number = String(contact.phone).replace(/\D/g, "");
    let externalId: string | null = null;
    try {
      const r: any = await evo.sendText(name, {
        number,
        text: data.text,
        quoted: buildQuotedPayload(data.quoted),
      });
      externalId = r?.key?.id ?? r?.id ?? null;
    } catch (e: any) {
      throw new Error(`Falha no envio: ${e?.message ?? e}`);
    }

    await supabaseAdmin.from("messages").insert({
      owner_user_id: ownerId,
      contact_id: contact.id,
      direction: "outbound",
      content: data.text,
      message_type: "text",
      status: "sent",
      sent_by: context.userId,
      whatsapp_message_id: externalId,
      quoted_message_id: data.quoted?.messageId ?? null,
      quoted_preview: data.quoted?.preview ?? null,
    });

    await advanceKanbanOnOutbound(contact.id, "human");

    return { ok: true, externalId };
  });

const refreshAvatarInput = z.object({ contactId: z.string().uuid() });

export const refreshContactAvatar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => refreshAvatarInput.parse(d))
  .handler(async ({ data, context }) => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const name = instanceNameForOwner(ownerId);
    const { data: contact } = await supabaseAdmin
      .from("contacts")
      .select("id,phone,avatar_url,channel,external_conversation_id")
      .eq("id", data.contactId)
      .eq("owner_user_id", ownerId)
      .maybeSingle();
    if (!contact) return { url: null as string | null, changed: false };

    const channel = parseContactChannel(contact.channel as string | null);
    if (isZernioMessagingChannel(channel) && contact.external_conversation_id) {
      if (isRehostedChatMediaUrl(contact.avatar_url as string | null)) {
        return { url: contact.avatar_url as string, changed: false };
      }
      const hosted = await persistZernioContactAvatar({
        ownerUserId: ownerId,
        conversationId: contact.external_conversation_id as string,
        webhookPicture: null,
        phone: contact.phone as string | null,
      });
      if (hosted && hosted !== contact.avatar_url) {
        await supabaseAdmin
          .from("contacts")
          .update({ avatar_url: hosted })
          .eq("id", contact.id);
        return { url: hosted, changed: true };
      }
      return { url: (contact.avatar_url as string | null) ?? null, changed: false };
    }

    if (!contact.phone) return { url: null as string | null, changed: false };
    const number = String(contact.phone).replace(/\D/g, "");
    const url = await tryFetchProfilePicture(name, number);
    if (url && url !== contact.avatar_url) {
      await supabaseAdmin
        .from("contacts")
        .update({ avatar_url: url })
        .eq("id", contact.id);
      return { url, changed: true };
    }
    return { url: contact.avatar_url ?? null, changed: false };
  });

export const syncMyWhatsAppAvatar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const name = instanceNameForOwner(context.userId);
    const { data: inst } = await supabaseAdmin
      .from("whatsapp_instances")
      .select("phone_number,status")
      .eq("instance_name", name)
      .maybeSingle();
    let phone = inst?.phone_number ? String(inst.phone_number).replace(/\D/g, "") : null;
    let directPic: string | null = null;
    // Sempre consulta fetchInstances — pega phone (se faltar) e o profilePicUrl direto.
    try {
      const list: any = await evo.fetchInstances(name);
      const i = Array.isArray(list) ? list[0] : list?.[0] ?? list;
      const d = i?.instance ?? i;
      if (!phone) {
        const ownerRaw: string | undefined =
          d?.ownerJid ?? d?.owner ?? d?.wuid ?? d?.user?.id;
        if (ownerRaw) phone = String(ownerRaw).split("@")[0].split(":")[0];
        else if (d?.number) phone = String(d.number).replace(/\D/g, "");
      }
      const pic = d?.profilePicUrl ?? d?.profilePictureUrl ?? d?.profile_pic_url;
      if (typeof pic === "string" && pic.startsWith("http")) directPic = pic;
    } catch (e: any) {
      console.warn("[evolution syncAvatar] fetchInstances:", e?.message);
    }

    let url: string | null = directPic;
    if (!url && phone) {
      url = await tryFetchProfilePicture(name, phone);
    }
    if (!url) {
      return { url: null, changed: false, reason: phone ? ("not_found" as const) : ("no_phone" as const) };
    }
    if (phone) {
      await supabaseAdmin
        .from("whatsapp_instances")
        .update({ phone_number: phone })
        .eq("instance_name", name);
    }
    await supabaseAdmin.from("profiles").update({ avatar_url: url }).eq("id", context.userId);
    return { url, changed: true, reason: "ok" as const };
  });

const updateAvatarInput = z.object({ url: z.string().url().max(2048) });

export const updateMyWhatsAppAvatar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => updateAvatarInput.parse(d))
  .handler(async ({ data, context }) => {
    const name = instanceNameForOwner(context.userId);
    try {
      await evo.updateProfilePicture(name, { picture: data.url });
    } catch (e: any) {
      throw new Error(`Falha ao atualizar foto no WhatsApp: ${e?.message ?? e}`);
    }
    await supabaseAdmin
      .from("profiles")
      .update({ avatar_url: data.url })
      .eq("id", context.userId);
    return { ok: true, url: data.url };
  });

// ===================== MEDIA =====================

const sendMediaInput = z.object({
  contactId: z.string().uuid(),
  url: z.string().url(),
  mime: z.string().min(1).max(255),
  name: z.string().min(1).max(500),
  caption: z.string().max(1024).optional(),
  quoted: quotedInput,
});

export const sendWhatsAppMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => sendMediaInput.parse(d))
  .handler(async ({ data, context }) => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const channel = await contactChannel(ownerId, data.contactId);
    if (channel !== "whatsapp_evolution") {
      return sendZernioToContact({
        ownerUserId: ownerId,
        contactId: data.contactId,
        channel,
        text: data.caption,
        attachment: { url: data.url, mime: data.mime, name: data.name },
        replyToExternalId: data.quoted?.messageId,
        sentBy: context.userId,
        quoted: data.quoted
          ? { messageId: data.quoted.messageId, preview: data.quoted.preview }
          : undefined,
      });
    }
    const sent = await sendMediaToContact({
      ownerUserId: ownerId,
      contactId: data.contactId,
      url: data.url,
      mime: data.mime,
      name: data.name,
      caption: data.caption,
      sentBy: context.userId,
      quoted: data.quoted,
    });
    await advanceKanbanOnOutbound(data.contactId, "human");
    return sent;
  });

const sendAudioInput = z.object({
  contactId: z.string().uuid(),
  url: z.string().url(),
  quoted: quotedInput,
});

export const sendWhatsAppAudio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => sendAudioInput.parse(d))
  .handler(async ({ data, context }) => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const channel = await contactChannel(ownerId, data.contactId);
    if (channel !== "whatsapp_evolution") {
      return sendZernioToContact({
        ownerUserId: ownerId,
        contactId: data.contactId,
        channel,
        attachment: { url: data.url, mime: "audio/ogg", voiceNote: true },
        replyToExternalId: data.quoted?.messageId,
        sentBy: context.userId,
        quoted: data.quoted
          ? { messageId: data.quoted.messageId, preview: data.quoted.preview }
          : undefined,
      });
    }
    const instance = instanceNameForOwner(ownerId);
    const { data: contact, error: ce } = await supabaseAdmin
      .from("contacts")
      .select("id,phone")
      .eq("id", data.contactId)
      .eq("owner_user_id", ownerId)
      .maybeSingle();
    if (ce || !contact?.phone) throw new Error("Contato sem telefone.");

    const number = String(contact.phone).replace(/\D/g, "");
    let externalId: string | null = null;
    try {
      const r: any = await evo.sendWhatsAppAudio(instance, {
        number,
        audio: data.url,
        quoted: buildQuotedPayload(data.quoted),
      });
      externalId = r?.key?.id ?? r?.id ?? null;
    } catch (e: any) {
      throw new Error(`Falha no envio de áudio: ${e?.message ?? e}`);
    }

    await supabaseAdmin.from("messages").insert({
      owner_user_id: ownerId,
      contact_id: contact.id,
      direction: "outbound",
      content: "",
      message_type: "audio",
      status: "sent",
      sent_by: context.userId,
      media_url: data.url,
      media_mime: "audio/webm",
      whatsapp_message_id: externalId,
      quoted_message_id: data.quoted?.messageId ?? null,
      quoted_preview: data.quoted?.preview ?? null,
    });

    await advanceKanbanOnOutbound(contact.id, "human");

    return { ok: true, externalId };
  });

// ===================== MESSAGE ACTIONS =====================

function jidFromPhone(phone: string): string {
  const digits = String(phone).replace(/\D/g, "");
  return `${digits}@s.whatsapp.net`;
}

/** `ownerId` é o dono do workspace, não quem está logado — ver resolveWorkspaceOwnerId. */
async function loadOwnedMessage(ownerId: string, messageId: string) {
  const { data: msg, error } = await supabaseAdmin
    .from("messages")
    .select("id, contact_id, whatsapp_message_id, direction, message_type, content, reactions")
    .eq("id", messageId)
    .eq("owner_user_id", ownerId)
    .maybeSingle();
  if (error || !msg) throw new Error("Mensagem não encontrada.");
  if (!msg.whatsapp_message_id) throw new Error("Mensagem sem ID externo.");
  const { data: contact } = await supabaseAdmin
    .from("contacts")
    .select("id, phone, channel, external_conversation_id")
    .eq("id", msg.contact_id)
    .eq("owner_user_id", ownerId)
    .maybeSingle();
  if (!contact) throw new Error("Contato não encontrado.");
  const channel = (contact.channel as string | null) ?? "whatsapp_evolution";
  const isZernio = isZernioMessagingChannel(channel);
  // Evolution precisa do telefone (JID); Zernio precisa da conversa externa.
  if (!isZernio && !contact.phone) throw new Error("Contato sem telefone.");
  if (isZernio && !contact.external_conversation_id) {
    throw new Error("Contato sem conversa Zernio associada.");
  }
  return { msg, contact, channel, isZernio };
}

const reactionInput = z.object({
  messageId: z.string().uuid(),
  reaction: z.string().max(8),
});

export const reactToMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => reactionInput.parse(d))
  .handler(async ({ data, context }) => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const { msg, contact, channel, isZernio } = await loadOwnedMessage(ownerId, data.messageId);

    // A Zernio só aceita reação no WhatsApp; Instagram devolve 400 (a Meta não
    // expõe reações via API de DM). Bloqueamos aqui com mensagem clara em vez de
    // deixar a chamada estourar lá na Zernio.
    if (channel === "instagram" || channel === "facebook") {
      throw new Error("Reações não são suportadas no Instagram.");
    }

    if (isZernio) {
      // WhatsApp Cloud via Zernio: reação por conversa + platformMessageId.
      // Reaction vazia = remover.
      try {
        await zernio.addReaction(
          contact.external_conversation_id as string,
          msg.whatsapp_message_id!,
          data.reaction,
        );
      } catch (e: any) {
        throw new Error(`Falha ao reagir: ${e?.message ?? e}`);
      }
    } else {
      const name = instanceNameForOwner(ownerId);
      const remoteJid = jidFromPhone(contact.phone as string);
      try {
        await evo.sendReaction(name, {
          key: {
            id: msg.whatsapp_message_id!,
            fromMe: msg.direction === "outbound",
            remoteJid,
          },
          reaction: data.reaction,
        });
      } catch (e: any) {
        throw new Error(`Falha ao reagir: ${e?.message ?? e}`);
      }
    }

    const current: any[] = Array.isArray(msg.reactions) ? (msg.reactions as any[]) : [];
    const filtered = current.filter((r) => r?.from !== "me");
    const next = data.reaction
      ? [...filtered, { from: "me", emoji: data.reaction, at: new Date().toISOString() }]
      : filtered;

    await supabaseAdmin
      .from("messages")
      .update({ reactions: next })
      .eq("id", msg.id);

    return { ok: true };
  });

const deleteInput = z.object({ messageId: z.string().uuid() });

export const deleteMessageForEveryone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => deleteInput.parse(d))
  .handler(async ({ data, context }) => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const name = instanceNameForOwner(ownerId);
    const { msg, contact, isZernio } = await loadOwnedMessage(ownerId, data.messageId);
    if (isZernio) {
      throw new Error("Apagar para todos não é suportado neste canal.");
    }
    if (msg.direction !== "outbound") {
      throw new Error("Só é possível apagar para todos mensagens enviadas por você.");
    }
    const remoteJid = jidFromPhone(contact.phone as string);

    try {
      await evo.deleteMessageForEveryone(name, {
        id: msg.whatsapp_message_id!,
        fromMe: true,
        remoteJid,
      });
    } catch (e: any) {
      throw new Error(`Falha ao apagar: ${e?.message ?? e}`);
    }

    await supabaseAdmin
      .from("messages")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", msg.id);

    return { ok: true };
  });

const editInput = z.object({
  messageId: z.string().uuid(),
  text: z.string().min(1).max(4096),
});

export const editMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => editInput.parse(d))
  .handler(async ({ data, context }) => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const name = instanceNameForOwner(ownerId);
    const { msg, contact, isZernio } = await loadOwnedMessage(ownerId, data.messageId);
    if (isZernio) {
      throw new Error("Editar mensagem não é suportado neste canal.");
    }
    if (msg.direction !== "outbound") {
      throw new Error("Só é possível editar mensagens enviadas por você.");
    }
    if (msg.message_type !== "text") {
      throw new Error("Só é possível editar mensagens de texto.");
    }
    const number = String(contact.phone).replace(/\D/g, "");
    const remoteJid = jidFromPhone(contact.phone);

    try {
      await evo.updateMessage(name, {
        number,
        key: { id: msg.whatsapp_message_id!, fromMe: true, remoteJid },
        text: data.text,
      });
    } catch (e: any) {
      throw new Error(`Falha ao editar: ${e?.message ?? e}`);
    }

    await supabaseAdmin
      .from("messages")
      .update({ content: data.text, edited_at: new Date().toISOString() })
      .eq("id", msg.id);

    return { ok: true };
  });

