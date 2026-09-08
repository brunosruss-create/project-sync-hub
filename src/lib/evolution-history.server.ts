import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { evo } from "@/lib/evolution.server";
import {
  parseFindChatsPayload,
  parseFindMessagesPayload,
  type ParsedHistoryChat,
} from "@/lib/evolution-history";
import { RetryableJobError } from "@/lib/job-retry";
import { findReusableContact } from "@/lib/find-open-contact.server";

const IMPORT_DELAY_MS = 12_000;
const EMPTY_RETRY_MS = 15_000;

export async function enqueueQrHistoryImport(params: {
  ownerUserId: string;
  instanceName: string;
}): Promise<void> {
  const { data: existing } = await supabaseAdmin
    .from("message_jobs")
    .select("id")
    .eq("workspace_owner_id", params.ownerUserId)
    .eq("job_type", "qr_history_import")
    .eq("status", "pending")
    .maybeSingle();
  if (existing?.id) return;

  const { error } = await supabaseAdmin.from("message_jobs").insert({
    workspace_owner_id: params.ownerUserId,
    contact_id: null,
    instance_name: params.instanceName,
    job_type: "qr_history_import",
    status: "pending",
    scheduled_at: new Date(Date.now() + IMPORT_DELAY_MS).toISOString(),
    payload: { reason: "qr_connected" },
  });
  if (error) {
    console.warn("[qr-history] enqueue falhou:", error.message);
  }
}

export async function runQrHistoryImport(params: {
  workspaceOwnerId: string;
  instanceName: string;
  attempts: number;
}): Promise<{ imported: number }> {
  const { data: inst } = await supabaseAdmin
    .from("whatsapp_instances")
    .select("status")
    .eq("instance_name", params.instanceName)
    .eq("owner_user_id", params.workspaceOwnerId)
    .maybeSingle();
  if (!inst || inst.status !== "connected") {
    return { imported: 0 };
  }

  let raw: unknown;
  try {
    raw = await evo.findChats(params.instanceName);
  } catch (e) {
    throw new RetryableJobError(
      `findChats: ${e instanceof Error ? e.message : String(e)}`,
      EMPTY_RETRY_MS,
    );
  }

  const chats = parseFindChatsPayload(raw);
  if (chats.length === 0 && params.attempts < 3) {
    throw new RetryableJobError("findChats vazio logo após o QR", EMPTY_RETRY_MS);
  }

  let imported = 0;
  for (const chat of chats) {
    try {
      if (await importOneChat(params.workspaceOwnerId, params.instanceName, chat)) {
        imported += 1;
      }
    } catch (e) {
      console.warn(
        "[qr-history] chat falhou:",
        chat.phone,
        e instanceof Error ? e.message : e,
      );
    }
  }
  return { imported };
}

async function importOneChat(
  ownerUserId: string,
  instanceName: string,
  chat: ParsedHistoryChat,
): Promise<boolean> {
  const existing = await findReusableContact({
    ownerUserId,
    channel: "whatsapp_evolution",
    phone: chat.phone,
  });
  if (existing?.id) return false;

  const last = await resolveLastMessage(instanceName, chat);
  const at = last.atMs ? new Date(last.atMs).toISOString() : null;
  const preview = last.preview || "Conversa importada";
  const direction = last.fromMe ? "outbound" : "inbound";

  const { data: created, error: insErr } = await supabaseAdmin
    .from("contacts")
    .insert({
      owner_user_id: ownerUserId,
      phone: chat.phone,
      name: chat.name || chat.phone,
      channel: "whatsapp_evolution",
      kanban_column: "waiting",
      is_unread: false,
      last_message: preview,
      last_message_at: at ?? new Date().toISOString(),
      last_direction: direction,
    })
    .select("id")
    .single();
  if (insErr || !created?.id) {
    throw new Error(insErr?.message ?? "insert contact falhou");
  }

  // Sem timestamp histórico não grava inbound — senão come cota do mês.
  if (!at && direction === "inbound") return true;

  await supabaseAdmin.from("messages").insert({
    owner_user_id: ownerUserId,
    contact_id: created.id,
    direction,
    content: last.preview && last.preview !== "[Mensagem]" ? last.preview : preview,
    message_type: "text",
    status: "delivered",
    whatsapp_message_id: last.externalId,
    is_ai: false,
    is_internal: false,
    ...(at ? { created_at: at } : {}),
  });
  return true;
}

async function resolveLastMessage(
  instanceName: string,
  chat: ParsedHistoryChat,
): Promise<{
  preview: string | null;
  fromMe: boolean;
  atMs: number | null;
  externalId: string | null;
}> {
  if (chat.lastPreview) {
    return {
      preview: chat.lastPreview,
      fromMe: chat.lastFromMe === true,
      atMs: chat.lastAtMs ?? (chat.updatedAtMs > 0 ? chat.updatedAtMs : null),
      externalId: chat.lastExternalId,
    };
  }
  try {
    const raw = await evo.findMessages(instanceName, chat.remoteJid);
    const parsed = parseFindMessagesPayload(raw);
    if (parsed) {
      return {
        preview: parsed.preview,
        fromMe: parsed.fromMe,
        atMs: parsed.atMs ?? (chat.updatedAtMs > 0 ? chat.updatedAtMs : null),
        externalId: parsed.externalId,
      };
    }
  } catch (e) {
    console.warn(
      "[qr-history] findMessages:",
      chat.phone,
      e instanceof Error ? e.message : e,
    );
  }
  return {
    preview: null,
    fromMe: false,
    atMs: chat.updatedAtMs > 0 ? chat.updatedAtMs : null,
    externalId: null,
  };
}
