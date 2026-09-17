import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  assertBroadcastManager,
  loadBroadcastWorkspaceState,
  requireOfficialWhatsAppForBroadcast,
} from "@/lib/broadcast.server";
import {
  BROADCAST_RECIPIENT_LIMIT,
  collectRecipientTags,
  collectWhatsAppBroadcastTags,
  mapWhatsAppCloudRecipients,
  normalizeContactTags,
} from "@/lib/broadcast-logic";
import { zernio, ensureZernioProfile } from "@/lib/zernio.server";
import { requireZernioInboxAccountOfWorkspace } from "@/lib/zernio-tenant.server";
import { resolveWorkspaceOwnerId } from "@/lib/workspace.server";
import { isNativeTemplateName } from "@/lib/meta-automation-template";
import {
  bodyComponentForMeta,
  slugTemplateName,
  toZernioTemplateComponents,
  translateMetaTemplateError,
} from "@/lib/whatsapp-cloud-template";

export const getBroadcastWorkspaceState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => loadBroadcastWorkspaceState(context.userId));

export const listBroadcastChannels = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const state = await loadBroadcastWorkspaceState(context.userId);
    return { channels: state.officialChannels };
  });

export const listBroadcastRecipients = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        accountId: z.string().min(1),
        platform: z.enum(["whatsapp", "instagram", "facebook"]),
        search: z.string().optional(),
        tag: z.string().max(40).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertBroadcastManager(context.userId);
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const acc = await requireZernioInboxAccountOfWorkspace(ownerId, data.accountId);
    if (acc.status !== "connected") {
      throw new Error("Canal da API da Meta não está conectado.");
    }
    const profileId = await ensureZernioProfile(context.userId);

    if (data.platform === "whatsapp") {
      if (acc.platform !== "whatsapp") {
        throw new Error("Canal não bate com a conta deste workspace.");
      }
      const tag = data.tag?.trim() || undefined;

      const tagsQuery = supabaseAdmin
        .from("contacts")
        .select("tags,phone,channel")
        .eq("owner_user_id", ownerId)
        .eq("is_archived", false);
      const tagsResult = await tagsQuery;
      if (tagsResult.error) throw new Error(tagsResult.error.message);
      const availableTags = collectWhatsAppBroadcastTags(tagsResult.data ?? []);

      let recipientsQuery = supabaseAdmin
        .from("contacts")
        .select("id,name,phone,channel,tags,kanban_column")
        .eq("owner_user_id", ownerId)
        .eq("is_archived", false);
      if (tag) recipientsQuery = recipientsQuery.contains("tags", [tag]);
      const { data: contacts, error } = await recipientsQuery
        .order("name")
        .limit(BROADCAST_RECIPIENT_LIMIT);
      if (error) throw new Error(error.message);
      return {
        recipients: mapWhatsAppCloudRecipients(contacts ?? [], data.search, tag),
        availableTags,
      };
    }

    const raw = await zernio.listContacts({
      profileId,
      accountId: data.accountId,
      platform: data.platform,
      search: data.search,
      limit: BROADCAST_RECIPIENT_LIMIT,
    });
    const list = Array.isArray(raw?.contacts) ? raw.contacts : [];
    const mapped = list.map((c: Record<string, unknown>) => ({
      id: String(c.id),
      name: String(c.name ?? c.displayIdentifier ?? "Contato"),
      identifier: String(c.displayIdentifier ?? c.platformIdentifier ?? ""),
      kind: "contactId" as const,
      tags: normalizeContactTags(c.tags),
      stage: null as string | null,
    }));
    const tag = data.tag?.trim() || undefined;
    const recipients = tag
      ? mapped.filter((r) => r.tags.includes(tag))
      : mapped;
    return {
      recipients,
      availableTags: collectRecipientTags(mapped),
    };
  });

export const listWorkspaceBroadcasts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertBroadcastManager(context.userId);
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const profileId = await ensureZernioProfile(context.userId);
    const { data: accounts } = await supabaseAdmin
      .from("zernio_accounts")
      .select("account_id")
      .eq("owner_user_id", ownerId)
      .eq("status", "connected")
      .not("account_id", "is", null);
    const allowed = new Set((accounts ?? []).map((a: { account_id?: string }) => a.account_id).filter(Boolean));
    const raw = await zernio.listBroadcasts({ profileId });
    const list = Array.isArray(raw?.broadcasts) ? raw.broadcasts : Array.isArray(raw?.data) ? raw.data : [];
    return {
      broadcasts: list.filter(
        (b: { accountId?: unknown }) => typeof b?.accountId === "string" && allowed.has(b.accountId),
      ),
    };
  });

function templatesFrom(raw: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(raw)) return raw as Array<Record<string, unknown>>;
  const obj = raw as { templates?: unknown; data?: unknown } | null;
  if (Array.isArray(obj?.templates)) return obj!.templates as Array<Record<string, unknown>>;
  if (Array.isArray(obj?.data)) return obj!.data as Array<Record<string, unknown>>;
  return [];
}

export const listBroadcastWhatsAppTemplates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const acc = await requireOfficialWhatsAppForBroadcast(context.userId);
    const raw = await zernio.listTemplates(acc.accountId);
    const templates = templatesFrom(raw).map((t) => ({
      name: String(t?.name ?? ""),
      language: String(t?.language ?? t?.language_code ?? "pt_BR"),
      category: t?.category ?? null,
      status: t?.status ?? null,
      id: t?.id ?? t?.templateId ?? null,
      components: Array.isArray(t?.components) ? t.components : [],
    }));
    return { templates, connected: true as const };
  });

export const createBroadcastWhatsAppTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        name: z.string().min(1).max(512),
        category: z.enum(["UTILITY", "MARKETING"]),
        language: z.string().min(2).max(16).default("pt_BR"),
        body: z.string().min(1).max(1024),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { accountId } = await requireOfficialWhatsAppForBroadcast(context.userId);
    const name = slugTemplateName(data.name);
    if (!name) throw new Error("Nome inválido. Use letras, números e _.");
    try {
      const created = await zernio.createWhatsAppTemplate({
        accountId,
        name,
        category: data.category,
        language: data.language,
        components: toZernioTemplateComponents([bodyComponentForMeta(data.body)]),
      });
      return { ok: true, created };
    } catch (e) {
      throw new Error(translateMetaTemplateError(String((e as Error)?.message ?? e)));
    }
  });

export const deleteBroadcastWhatsAppTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ name: z.string().min(1), language: z.string().min(2).optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    if (isNativeTemplateName(data.name)) {
      throw new Error("Este modelo é de aviso automático. Ele se gerencia em Integrações.");
    }
    const { accountId } = await requireOfficialWhatsAppForBroadcast(context.userId);
    await zernio.deleteWhatsAppTemplate(data.name, {
      accountId,
      language: data.language,
    });
    return { ok: true };
  });

const SendSchema = z
  .object({
    accountId: z.string().min(1),
    platform: z.enum(["whatsapp", "instagram", "facebook"]),
    name: z.string().trim().min(1).max(80),
    message: z.string().trim().max(2000).optional(),
    template: z
      .object({
        name: z.string().min(1).max(512),
        language: z.string().min(2).max(16),
        bodyParams: z.array(z.string().max(1024)).max(20).optional(),
      })
      .optional(),
    phones: z.array(z.string()).max(500).optional(),
    contactIds: z.array(z.string()).max(500).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.platform === "whatsapp" && !val.template) {
      ctx.addIssue({
        code: "custom",
        message: "Escolha um modelo aprovado da Meta para enviar no WhatsApp.",
      });
    }
    if (val.platform !== "whatsapp" && !(val.message ?? "").trim()) {
      ctx.addIssue({ code: "custom", message: "Escreva a mensagem." });
    }
  });

export const sendWorkspaceBroadcast = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SendSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertBroadcastManager(context.userId);
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const acc = await requireZernioInboxAccountOfWorkspace(ownerId, data.accountId);
    if (acc.status !== "connected") {
      throw new Error("Canal da API da Meta não está conectado.");
    }
    if (acc.platform !== data.platform) {
      throw new Error("Canal não bate com a conta deste workspace.");
    }
    const phones = (data.phones ?? []).map((p) => p.trim()).filter(Boolean);
    const contactIds = (data.contactIds ?? []).filter(Boolean);
    if (phones.length === 0 && contactIds.length === 0) {
      throw new Error("Escolha pelo menos um destinatário.");
    }

    const profileId = await ensureZernioProfile(context.userId);
    const templateComponents =
      data.template?.bodyParams && data.template.bodyParams.length > 0
        ? [
            {
              type: "body",
              parameters: data.template.bodyParams.map((text) => ({ type: "text", text })),
            },
          ]
        : [];

    const message =
      data.platform === "whatsapp" && data.template
        ? {
            text: (data.message ?? "").trim() || data.template.name,
            template: {
              name: data.template.name,
              language: data.template.language,
              components: templateComponents,
            },
          }
        : { text: (data.message ?? "").trim() };

    const created = await zernio.createBroadcast({
      profileId,
      accountId: data.accountId,
      platform: data.platform,
      name: data.name,
      message,
    });
    const broadcastId = created?.broadcast?.id ?? created?.id;
    if (!broadcastId) throw new Error("A Zernio não devolveu o id do envio.");

    await zernio.addBroadcastRecipients(broadcastId, {
      phones: phones.length ? phones : undefined,
      contactIds: contactIds.length ? contactIds : undefined,
    });
    const sent = await zernio.sendBroadcast(broadcastId);
    return { ok: true, broadcastId, sent };
  });
