import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { zernio, ensureZernioProfile } from "@/lib/zernio.server";
import { requireZernioInboxAccountOfWorkspace } from "@/lib/zernio-tenant.server";

export const listBroadcastChannels = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await supabaseAdmin
      .from("zernio_accounts")
      .select("id,platform,account_id,username,display_name,status")
      .eq("owner_user_id", context.userId)
      .eq("status", "connected")
      .not("account_id", "is", null);
    if (error) throw new Error(error.message);
    return { channels: data ?? [] };
  });

export const listBroadcastRecipients = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        accountId: z.string().min(1),
        platform: z.enum(["whatsapp", "instagram", "facebook"]),
        search: z.string().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireZernioInboxAccountOfWorkspace(context.userId, data.accountId);
    const profileId = await ensureZernioProfile(context.userId);

    if (data.platform === "whatsapp") {
      const { data: contacts, error } = await supabaseAdmin
        .from("contacts")
        .select("id,name,phone,channel,tags,kanban_column")
        .eq("owner_user_id", context.userId)
        .eq("is_archived", false)
        .order("name")
        .limit(200);
      if (error) throw new Error(error.message);
      const q = (data.search ?? "").trim().toLowerCase();
      const rows = (contacts ?? [])
        .filter((c: any) => {
          const ch = c.channel ?? "whatsapp_evolution";
          const wa = ch === "whatsapp_cloud" || ch === "whatsapp_evolution" || !c.channel;
          if (!wa || !c.phone) return false;
          if (!q) return true;
          return String(c.name ?? "").toLowerCase().includes(q) || String(c.phone).includes(q);
        })
        .map((c: any) => ({
          id: c.id as string,
          name: c.name as string,
          identifier: c.phone as string,
          kind: "phone" as const,
          tags: (c.tags ?? []) as string[],
          stage: c.kanban_column as string | null,
        }));
      return { recipients: rows };
    }

    const raw = await zernio.listContacts({
      profileId,
      accountId: data.accountId,
      platform: data.platform,
      search: data.search,
      limit: 200,
    });
    const list = Array.isArray(raw?.contacts) ? raw.contacts : [];
    return {
      recipients: list.map((c: any) => ({
        id: String(c.id),
        name: String(c.name ?? c.displayIdentifier ?? "Contato"),
        identifier: String(c.displayIdentifier ?? c.platformIdentifier ?? ""),
        kind: "contactId" as const,
        tags: (c.tags ?? []) as string[],
        stage: null as string | null,
      })),
    };
  });

export const listWorkspaceBroadcasts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const profileId = await ensureZernioProfile(context.userId);
    const { data: accounts } = await supabaseAdmin
      .from("zernio_accounts")
      .select("account_id")
      .eq("owner_user_id", context.userId)
      .not("account_id", "is", null);
    const allowed = new Set((accounts ?? []).map((a: any) => a.account_id as string));
    const raw = await zernio.listBroadcasts({ profileId });
    const list = Array.isArray(raw?.broadcasts) ? raw.broadcasts : Array.isArray(raw?.data) ? raw.data : [];
    return {
      broadcasts: list.filter(
        (b: any) => typeof b?.accountId === "string" && allowed.has(b.accountId),
      ),
    };
  });

const SendSchema = z.object({
  accountId: z.string().min(1),
  platform: z.enum(["whatsapp", "instagram", "facebook"]),
  name: z.string().trim().min(1).max(80),
  message: z.string().trim().min(1).max(2000),
  phones: z.array(z.string()).max(500).optional(),
  contactIds: z.array(z.string()).max(500).optional(),
});

export const sendWorkspaceBroadcast = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SendSchema.parse(input))
  .handler(async ({ data, context }) => {
    const acc = await requireZernioInboxAccountOfWorkspace(context.userId, data.accountId);
    if ((acc as any).platform !== data.platform) {
      throw new Error("Canal não bate com a conta deste workspace.");
    }
    const phones = (data.phones ?? []).map((p) => p.trim()).filter(Boolean);
    const contactIds = (data.contactIds ?? []).filter(Boolean);
    if (phones.length === 0 && contactIds.length === 0) {
      throw new Error("Escolha pelo menos um destinatário.");
    }

    const profileId = await ensureZernioProfile(context.userId);
    const created = await zernio.createBroadcast({
      profileId,
      accountId: data.accountId,
      platform: data.platform,
      name: data.name,
      message: { text: data.message },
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
