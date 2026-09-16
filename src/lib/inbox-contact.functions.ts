import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { CONTACT_COLUMNS, CONTACT_COLUMNS_LEGACY, isMissingColumnError } from "@/features/inbox/contact-row";
import { findReusableContact } from "@/lib/find-open-contact.server";
import { toE164 } from "@/lib/phone";
import { loadOwnerI18n } from "@/lib/workspace-i18n.server";
import { resolveWorkspaceOwnerId } from "@/lib/workspace.server";

async function loadContactRow(id: string) {
  let { data, error } = await supabaseAdmin.from("contacts").select(CONTACT_COLUMNS).eq("id", id).maybeSingle();
  if (isMissingColumnError(error)) {
    const retry = await supabaseAdmin.from("contacts").select(CONTACT_COLUMNS_LEGACY).eq("id", id).maybeSingle();
    data = retry.data;
    error = retry.error;
  }
  if (error) throw new Error(error.message);
  return data;
}

export const lookupInboxContactByPhone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ phone: z.string().min(8).max(32) }).parse(input))
  .handler(async ({ data, context }) => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const existing = await findReusableContact({
      ownerUserId: ownerId,
      channel: "whatsapp_evolution",
      phone: data.phone,
    });
    if (!existing?.id) return { contact: null as Record<string, unknown> | null };
    const row = await loadContactRow(existing.id);
    return { contact: row };
  });

export const createInboxContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        name: z.string().min(1).max(120),
        phone: z.string().min(8).max(32),
        column: z.string().min(1).max(32),
        tags: z.array(z.string().max(40)).max(20).optional(),
        assignSelf: z.boolean().optional(),
        openingMessage: z.string().max(2000).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const existing = await findReusableContact({
      ownerUserId: ownerId,
      channel: "whatsapp_evolution",
      phone: data.phone,
    });
    if (existing?.id) {
      const row = await loadContactRow(existing.id);
      return { existing: true as const, contact: row };
    }

    // Guardamos E.164. Antes gravava só os dígitos, e o mesmo cliente podia
    // existir em três formas diferentes dependendo de por onde entrou.
    const { country } = await loadOwnerI18n(ownerId);
    const e164 = toE164(data.phone, country) ?? data.phone.trim();
    const insertPayload: Record<string, unknown> = {
      owner_user_id: ownerId,
      name: data.name,
      phone: e164,
      channel: "whatsapp_evolution",
      kanban_column: data.column,
      is_unread: false,
      tags: data.tags ?? [],
      last_message: data.openingMessage?.trim() || null,
      last_message_at: new Date().toISOString(),
    };
    if (data.assignSelf) insertPayload.assigned_agent_id = context.userId;

    let { data: created, error } = await supabaseAdmin
      .from("contacts")
      .insert(insertPayload)
      .select(CONTACT_COLUMNS)
      .single();
    if (isMissingColumnError(error)) {
      const retry = await supabaseAdmin
        .from("contacts")
        .insert(insertPayload)
        .select(CONTACT_COLUMNS_LEGACY)
        .single();
      created = retry.data;
      error = retry.error;
    }
    if (error || !created) throw new Error(error?.message ?? "Não foi possível criar o contato.");

    const opening = data.openingMessage?.trim();
    if (opening) {
      await supabaseAdmin.from("messages").insert({
        owner_user_id: ownerId,
        contact_id: (created as { id: string }).id,
        direction: "outbound",
        content: opening,
        message_type: "text",
        status: "sent",
      });
    }
    return { existing: false as const, contact: created };
  });
