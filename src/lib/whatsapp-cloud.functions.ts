import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { zernio, sendZernioToContact } from "@/lib/zernio.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { resolveWorkspaceOwnerId } from "@/lib/workspace.server";
import { assertWorkspaceCapability } from "@/lib/workspace-capabilities.server";
import {
  bodyComponentForMeta,
  slugTemplateName,
  toZernioTemplateComponents,
  translateMetaTemplateError,
} from "@/lib/whatsapp-cloud-template";

async function findCloudAccount(
  userId: string,
): Promise<{ ownerId: string; accountId: string } | null> {
  await assertWorkspaceCapability(userId, "chat_whatsapp_cloud");
  const ownerId = await resolveWorkspaceOwnerId(userId);
  const { data } = await supabaseAdmin
    .from("zernio_accounts")
    .select("account_id,status")
    .eq("owner_user_id", ownerId)
    .eq("platform", "whatsapp")
    .maybeSingle();
  if (!data?.account_id) return null;
  return { ownerId, accountId: data.account_id as string };
}

async function requireCloudAccount(userId: string): Promise<{ ownerId: string; accountId: string }> {
  const acc = await findCloudAccount(userId);
  if (!acc) {
    throw new Error("Conecte o WhatsApp oficial em Integrações.");
  }
  return acc;
}

function templatesFrom(raw: any): any[] {
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.templates)) return raw.templates;
  if (Array.isArray(raw?.data)) return raw.data;
  return [];
}

export const listWhatsAppCloudTemplates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertWorkspaceCapability(context.userId, "meta_templates");
    const acc = await findCloudAccount(context.userId);
    if (!acc) return { templates: [], connected: false as const };
    const raw = await zernio.listTemplates(acc.accountId);
    return {
      connected: true as const,
      templates: templatesFrom(raw).map((t) => ({
        name: String(t?.name ?? ""),
        language: String(t?.language ?? t?.language_code ?? "pt_BR"),
        category: t?.category ?? null,
        status: t?.status ?? null,
        id: t?.id ?? t?.templateId ?? null,
        components: Array.isArray(t?.components) ? t.components : [],
      })),
    };
  });

export const createWhatsAppCloudTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        name: z.string().min(1).max(512),
        category: z.enum(["UTILITY", "MARKETING", "AUTHENTICATION"]),
        language: z.string().min(2).max(16).default("pt_BR"),
        body: z.string().min(1).max(1024),
        header: z.string().max(60).optional(),
        footer: z.string().max(60).optional(),
        buttons: z.array(z.string().min(1).max(25)).max(3).optional(),
        libraryName: z.string().max(512).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "meta_templates");
    const { accountId } = await requireCloudAccount(context.userId);
    const name = slugTemplateName(data.libraryName || data.name);
    if (!name) throw new Error("Nome inválido. Use letras, números e _.");

    if (data.libraryName) {
      const created = await zernio.createWhatsAppTemplate({
        accountId,
        name,
        category: data.category,
        language: data.language,
        library_template_name: data.libraryName,
      });
      return { ok: true, created };
    }

    const components: any[] = [];
    if (data.header?.trim()) {
      components.push({ type: "HEADER", format: "TEXT", text: data.header.trim() });
    }
    try {
      components.push(bodyComponentForMeta(data.body));
    } catch (e) {
      throw new Error(translateMetaTemplateError(String((e as Error)?.message ?? e)));
    }
    if (data.footer?.trim()) {
      components.push({ type: "FOOTER", text: data.footer.trim() });
    }
    const btns = (data.buttons ?? []).map((b) => b.trim()).filter(Boolean);
    if (btns.length) {
      components.push({
        type: "BUTTONS",
        buttons: btns.map((text) => ({ type: "QUICK_REPLY", text })),
      });
    }

    try {
      const created = await zernio.createWhatsAppTemplate({
        accountId,
        name,
        category: data.category,
        language: data.language,
        components: toZernioTemplateComponents(components),
      });
      return { ok: true, created };
    } catch (e) {
      throw new Error(translateMetaTemplateError(String((e as Error)?.message ?? e)));
    }
  });

export const importWhatsAppLibraryTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        libraryName: z.string().min(1).max(512),
        language: z.string().min(2).max(16).default("pt_BR"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "meta_templates");
    const { accountId } = await requireCloudAccount(context.userId);
    const lib = await zernio.lookupWhatsAppLibraryTemplate({
      accountId,
      name: data.libraryName,
      language: data.language,
    });
    const tpl = lib?.template ?? lib?.data?.template ?? lib;
    const language = String(tpl?.language ?? data.language);
    const category = String(tpl?.category ?? "UTILITY").toUpperCase();
    const created = await zernio.createWhatsAppTemplate({
      accountId,
      name: slugTemplateName(data.libraryName),
      category: ["UTILITY", "MARKETING", "AUTHENTICATION"].includes(category)
        ? category
        : "UTILITY",
      language,
      library_template_name: data.libraryName,
    });
    return { ok: true, created, preview: tpl };
  });

export const deleteWhatsAppCloudTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ name: z.string().min(1), language: z.string().min(2).optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "meta_templates");
    const { accountId } = await requireCloudAccount(context.userId);
    await zernio.deleteWhatsAppTemplate(data.name, {
      accountId,
      language: data.language,
    });
    return { ok: true };
  });

export const getWhatsAppCloudHealth = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const acc = await findCloudAccount(context.userId);
    if (!acc) return { profile: null, numberInfo: null, connected: false as const };
    const { accountId } = acc;
    const [profile, numberInfo] = await Promise.all([
      zernio.getWhatsAppBusinessProfile(accountId).catch((e) => ({ error: e?.message })),
      zernio.getWhatsAppNumberInfo(accountId).catch((e) => ({ error: e?.message })),
    ]);
    return { profile, numberInfo, connected: true as const };
  });

export const updateWhatsAppCloudProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        about: z.string().max(139).optional(),
        description: z.string().max(512).optional(),
        email: z.string().email().max(128).optional().or(z.literal("")),
        address: z.string().max(256).optional(),
        websites: z.array(z.string().url().max(256)).max(2).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { accountId } = await requireCloudAccount(context.userId);
    const body: Record<string, unknown> = { accountId };
    if (data.about !== undefined) body.about = data.about;
    if (data.description !== undefined) body.description = data.description;
    if (data.email !== undefined) body.email = data.email || undefined;
    if (data.address !== undefined) body.address = data.address;
    if (data.websites !== undefined) body.websites = data.websites;
    await zernio.updateWhatsAppBusinessProfile(body);
    return { ok: true };
  });

export const sendWhatsAppCloudInteractive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        contactId: z.string().uuid(),
        kind: z.enum([
          "buttons",
          "list",
          "cta",
          "location",
          "catalog",
          "flow",
          "contact",
          "product",
          "product_list",
          "carousel",
        ]),
        body: z.string().min(1).max(1024),
        buttons: z.array(z.string().min(1).max(20)).max(3).optional(),
        listRows: z.array(z.string().min(1).max(24)).max(10).optional(),
        ctaTitle: z.string().max(20).optional(),
        ctaUrl: z.string().url().optional(),
        latitude: z.number().optional(),
        longitude: z.number().optional(),
        locationName: z.string().max(100).optional(),
        flowId: z.string().max(128).optional(),
        flowCta: z.string().max(20).optional(),
        contactName: z.string().max(80).optional(),
        contactPhone: z.string().max(32).optional(),
        catalogId: z.string().max(64).optional(),
        productRetailerId: z.string().max(100).optional(),
        productRetailerIds: z.array(z.string().min(1).max(100)).max(10).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    await assertWorkspaceCapability(context.userId, "chat_whatsapp_cloud");
    const { data: contact } = await supabaseAdmin
      .from("contacts")
      .select("id,channel")
      .eq("id", data.contactId)
      .eq("owner_user_id", ownerId)
      .maybeSingle();
    if (!contact || (contact as any).channel !== "whatsapp_cloud") {
      throw new Error("Só funciona na conversa do WhatsApp Oficial.");
    }

    let interactive: Record<string, unknown> | undefined;
    let location: { latitude: number; longitude: number; name?: string } | undefined;
    let contacts: unknown[] | undefined;

    if (data.kind === "buttons") {
      const titles = (data.buttons ?? []).map((b) => b.trim()).filter(Boolean);
      if (!titles.length) throw new Error("Informe pelo menos um botão.");
      interactive = {
        type: "button",
        body: { text: data.body },
        action: {
          buttons: titles.map((title, i) => ({
            type: "reply",
            reply: { id: `btn_${i + 1}`, title },
          })),
        },
      };
    } else if (data.kind === "list") {
      const rows = (data.listRows ?? []).map((r) => r.trim()).filter(Boolean);
      if (!rows.length) throw new Error("Informe itens da lista.");
      interactive = {
        type: "list",
        body: { text: data.body },
        action: {
          button: "Opções",
          sections: [
            {
              title: "Opções",
              rows: rows.map((title, i) => ({ id: `row_${i + 1}`, title })),
            },
          ],
        },
      };
    } else if (data.kind === "cta") {
      if (!data.ctaUrl) throw new Error("URL obrigatória.");
      interactive = {
        type: "cta_url",
        body: { text: data.body },
        action: {
          name: "cta_url",
          parameters: { display_text: data.ctaTitle || "Abrir", url: data.ctaUrl },
        },
      };
    } else if (data.kind === "location") {
      if (data.latitude == null || data.longitude == null) {
        throw new Error("Latitude e longitude são obrigatórias.");
      }
      location = {
        latitude: data.latitude,
        longitude: data.longitude,
        name: data.locationName,
      };
    } else if (data.kind === "catalog") {
      interactive = {
        type: "catalog_message",
        body: { text: data.body },
        action: { name: "catalog_message" },
      };
    } else if (data.kind === "product") {
      if (!data.catalogId || !data.productRetailerId) {
        throw new Error("Informe catalog_id e o id do produto no Commerce Manager.");
      }
      interactive = {
        type: "product",
        body: { text: data.body },
        action: { catalog_id: data.catalogId, product_retailer_id: data.productRetailerId },
      };
    } else if (data.kind === "product_list") {
      const ids = (data.productRetailerIds ?? []).map((x) => x.trim()).filter(Boolean);
      if (!data.catalogId || ids.length === 0) {
        throw new Error("Informe o catálogo e pelo menos um produto.");
      }
      interactive = {
        type: "product_list",
        body: { text: data.body },
        action: {
          catalog_id: data.catalogId,
          sections: [
            {
              title: "Produtos",
              product_items: ids.map((product_retailer_id) => ({ product_retailer_id })),
            },
          ],
        },
      };
    } else if (data.kind === "carousel") {
      const cards = (data.productRetailerIds ?? []).map((x) => x.trim()).filter(Boolean);
      interactive = {
        type: "carousel",
        body: { text: data.body },
        action: {
          cards: cards.length
            ? cards.map((id, i) => ({
                card_index: i,
                components: [{ type: "header", parameters: [{ type: "product", product_retailer_id: id }] }],
              }))
            : undefined,
        },
      };
    } else if (data.kind === "flow") {
      if (!data.flowId) throw new Error("Escolha um Flow publicado.");
      interactive = {
        type: "flow",
        body: { text: data.body },
        action: {
          name: "flow",
          parameters: {
            flow_message_version: "3",
            flow_id: data.flowId,
            flow_cta: data.flowCta || "Abrir",
          },
        },
      };
    } else if (data.kind === "contact") {
      const name = data.contactName?.trim();
      const phone = data.contactPhone?.trim();
      if (!name || !phone) throw new Error("Nome e telefone do cartão são obrigatórios.");
      contacts = [
        {
          name: { formatted_name: name, first_name: name },
          phones: [{ phone, type: "CELL" }],
        },
      ];
    }

    return sendZernioToContact({
      ownerUserId: ownerId,
      contactId: data.contactId,
      channel: "whatsapp_cloud",
      text: data.body,
      interactive,
      location,
      contacts,
      sentBy: context.userId,
    });
  });

export const listWhatsAppCloudFlows = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const acc = await findCloudAccount(context.userId);
    if (!acc) return { flows: [] };
    const { accountId } = acc;
    const raw = await zernio.listWhatsAppFlows(accountId);
    const flows = Array.isArray(raw?.flows) ? raw.flows : Array.isArray(raw?.data) ? raw.data : [];
    return { flows };
  });

const DEFAULT_FLOW_JSON = {
  version: "6.0",
  screens: [
    {
      id: "LEAD_FORM",
      title: "Fale com a gente",
      terminal: true,
      success: true,
      layout: {
        type: "SingleColumnLayout",
        children: [
          {
            type: "TextInput",
            name: "full_name",
            label: "Nome",
            required: true,
            "input-type": "text",
          },
          {
            type: "TextInput",
            name: "phone",
            label: "WhatsApp",
            required: true,
            "input-type": "phone",
          },
          {
            type: "Footer",
            label: "Enviar",
            "on-click-action": {
              name: "complete",
              payload: { full_name: "${form.full_name}", phone: "${form.phone}" },
            },
          },
        ],
      },
    },
  ],
};

export const createAndPublishLeadFlow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ name: z.string().min(1).max(80) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { accountId } = await requireCloudAccount(context.userId);
    const created = await zernio.createWhatsAppFlow({
      accountId,
      name: data.name,
      categories: ["LEAD_GENERATION"],
    });
    const flowId = created?.flow?.id ?? created?.id;
    if (!flowId) throw new Error("Não foi possível criar o Flow. Tente de novo ou abra um ticket.");
    await zernio.uploadWhatsAppFlowJson(String(flowId), {
      accountId,
      flow_json: DEFAULT_FLOW_JSON,
    });
    await zernio.publishWhatsAppFlow(String(flowId), accountId);
    return { ok: true, flowId: String(flowId) };
  });

export const listWhatsAppCloudGroups = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const acc = await findCloudAccount(context.userId);
    if (!acc) return { groups: [] };
    const { accountId } = acc;
    const raw = await zernio.listWhatsAppGroups(accountId);
    const groups = Array.isArray(raw?.groups) ? raw.groups : Array.isArray(raw?.data) ? raw.data : [];
    return { groups };
  });

export const createWhatsAppCloudGroup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ subject: z.string().min(1).max(100) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { accountId } = await requireCloudAccount(context.userId);
    const created = await zernio.createWhatsAppGroup({
      accountId,
      subject: data.subject,
    });
    return { ok: true, created };
  });

export const getWhatsAppCloudCalling = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const acc = await findCloudAccount(context.userId);
    if (!acc) return { calling: null };
    const { accountId } = acc;
    const raw = await zernio.getWhatsAppCalling(accountId);
    return { calling: raw };
  });

export const enableWhatsAppCloudCalling = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        phoneNumberDocId: z.string().min(1),
        forwardTo: z.string().min(4).max(256),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireCloudAccount(context.userId);
    const forwardTo = data.forwardTo.trim().startsWith("tel:")
      ? data.forwardTo.trim()
      : `tel:${data.forwardTo.trim()}`;
    await zernio.enableWhatsAppCalling(data.phoneNumberDocId, {
      forwardTo,
    });
    return { ok: true };
  });

export const patchWhatsAppCloudTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        name: z.string().min(1),
        language: z.string().min(2).max(16).default("pt_BR"),
        body: z.string().min(1).max(1024),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "meta_templates");
    const { accountId } = await requireCloudAccount(context.userId);
    try {
      await zernio.patchWhatsAppTemplate(data.name, {
        accountId,
        language: data.language,
        components: toZernioTemplateComponents([bodyComponentForMeta(data.body)]),
      });
      return { ok: true };
    } catch (e) {
      throw new Error(translateMetaTemplateError(String((e as Error)?.message ?? e)));
    }
  });

export const uploadWhatsAppCloudProfilePhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ url: z.string().url() }).parse(input))
  .handler(async ({ data, context }) => {
    const { accountId } = await requireCloudAccount(context.userId);
    await zernio.uploadWhatsAppProfilePhoto({ accountId, url: data.url });
    return { ok: true };
  });

export const listWhatsAppCloudFlowResponses = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ flowId: z.string().min(1) }).parse(input))
  .handler(async ({ data, context }) => {
    const { accountId } = await requireCloudAccount(context.userId);
    const raw = await zernio.listWhatsAppFlowResponses({ accountId, flowId: data.flowId });
    const responses = Array.isArray(raw?.responses)
      ? raw.responses
      : Array.isArray(raw?.data)
        ? raw.data
        : [];
    return { responses };
  });

export const addWhatsAppCloudGroupParticipants = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ groupId: z.string().min(1), phones: z.string().min(8).max(400) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { accountId } = await requireCloudAccount(context.userId);
    const phoneNumbers = data.phones
      .split(/[\s,;]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    await zernio.addWhatsAppGroupParticipants(data.groupId, { accountId, phoneNumbers });
    return { ok: true };
  });

export const createWhatsAppCloudGroupInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ groupId: z.string().min(1) }).parse(input))
  .handler(async ({ data, context }) => {
    const { accountId } = await requireCloudAccount(context.userId);
    const raw = await zernio.createWhatsAppGroupInviteLink(data.groupId, accountId);
    return { inviteLink: raw?.inviteLink ?? raw?.link ?? raw };
  });
