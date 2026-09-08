// Identidade de contato para inbound / import / modal.
// Um card ABERTO por pessoa no mesmo canal. WhatsApp QR e Cloud compartilham
// telefone; Instagram e Facebook não se misturam com WhatsApp.
//
// Só server (supabaseAdmin). Não importar no browser.

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { ContactChannel } from "@/lib/contact-channel";

const OPEN_BLOCKED = new Set(["resolved", "archived"]);

export type ContactIdentityRow = {
  id: string;
  channel: string | null;
  phone: string | null;
  external_conversation_id: string | null;
  external_participant_id: string | null;
  kanban_column: string | null;
  is_archived?: boolean | null;
  last_message_at?: string | null;
  assigned_agent_id?: string | null;
  avatar_url?: string | null;
};

export type FindContactQuery = {
  ownerUserId: string;
  channel: ContactChannel;
  conversationId?: string | null;
  participantId?: string | null;
  phone?: string | null;
};

export function isOpenKanban(column: string | null | undefined): boolean {
  return !OPEN_BLOCKED.has(column || "waiting");
}

export function isWhatsAppChannel(channel: string | null | undefined): boolean {
  return channel === "whatsapp_evolution" || channel === "whatsapp_cloud" || !channel;
}

export function identityFamily(
  channel: string | null | undefined,
): "whatsapp" | "instagram" | "facebook" {
  if (channel === "instagram") return "instagram";
  if (channel === "facebook") return "facebook";
  return "whatsapp";
}

/** Dígitos nacionais (sem 55). Null se não der para casar com segurança. */
export function whatsappPhoneKey(phone: string | null | undefined): string | null {
  let digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length >= 12 && digits.startsWith("55")) digits = digits.slice(2);
  if (digits.length < 10) return null;
  return digits;
}

export function phonesMatch(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const ka = whatsappPhoneKey(a);
  const kb = whatsappPhoneKey(b);
  return !!ka && !!kb && ka === kb;
}

function newer(a: ContactIdentityRow, b: ContactIdentityRow): ContactIdentityRow {
  const ta = a.last_message_at ? Date.parse(a.last_message_at) : 0;
  const tb = b.last_message_at ? Date.parse(b.last_message_at) : 0;
  return ta >= tb ? a : b;
}

function pickLatest(rows: ContactIdentityRow[]): ContactIdentityRow | null {
  if (!rows.length) return null;
  return rows.reduce((acc, row) => newer(acc, row));
}

function sameIdentity(row: ContactIdentityRow, query: FindContactQuery): boolean {
  if (row.is_archived) return false;
  const family = identityFamily(query.channel);
  const rowFamily = identityFamily(row.channel);
  if (family !== rowFamily) return false;
  if (family === "whatsapp") return phonesMatch(row.phone, query.phone);
  const pid = (query.participantId ?? "").trim();
  const rid = (row.external_participant_id ?? "").trim();
  return !!pid && !!rid && pid === rid;
}

/**
 * Escolhe o contato a reusar, nesta ordem:
 * 1) mesma conversation_id
 * 2) identidade aberta (não resolvido/arquivado)
 * 3) identidade em resolvido/arquivado (reabre o mesmo id)
 */
export function pickReusableContact(
  rows: ContactIdentityRow[],
  query: Omit<FindContactQuery, "ownerUserId">,
): ContactIdentityRow | null {
  const live = rows.filter((r) => !r.is_archived);
  const conv = (query.conversationId ?? "").trim();
  if (conv) {
    const byConv = live.filter((r) => r.external_conversation_id === conv);
    const hit = pickLatest(byConv);
    if (hit) return hit;
  }

  const twins = live.filter((r) => sameIdentity(r, { ...query, ownerUserId: "" }));
  const open = twins.filter((r) => isOpenKanban(r.kanban_column));
  const openHit = pickLatest(open);
  if (openHit) return openHit;

  const terminal = twins.filter((r) => !isOpenKanban(r.kanban_column));
  return pickLatest(terminal);
}

export function shouldReopenKanban(column: string | null | undefined): boolean {
  return column === "resolved" || column === "archived";
}

/** Campos de identidade a gravar ao reusar (não mexe em kanban). */
export function identityReusePatch(
  existing: ContactIdentityRow,
  query: Omit<FindContactQuery, "ownerUserId">,
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  const conv = (query.conversationId ?? "").trim();
  if (conv && conv !== (existing.external_conversation_id ?? "")) {
    patch.external_conversation_id = conv;
  }
  const pid = (query.participantId ?? "").trim();
  if (pid && pid !== (existing.external_participant_id ?? "")) {
    patch.external_participant_id = pid;
  }
  if (identityFamily(query.channel) === "whatsapp" && isWhatsAppChannel(existing.channel)) {
    if (query.channel !== existing.channel) patch.channel = query.channel;
    const incoming = whatsappPhoneKey(query.phone);
    const current = whatsappPhoneKey(existing.phone);
    if (incoming && (!current || incoming.length >= current.length) && query.phone) {
      const raw = query.phone.replace(/\D/g, "");
      if (raw && raw !== (existing.phone ?? "").replace(/\D/g, "")) {
        patch.phone = raw;
      }
    }
  }
  return patch;
}

const SELECT_COLS =
  "id,channel,phone,external_conversation_id,external_participant_id,kanban_column,is_archived,last_message_at,assigned_agent_id,avatar_url";

async function loadByConversation(
  ownerUserId: string,
  conversationId: string,
): Promise<ContactIdentityRow | null> {
  const { data } = await supabaseAdmin
    .from("contacts")
    .select(SELECT_COLS)
    .eq("owner_user_id", ownerUserId)
    .eq("external_conversation_id", conversationId)
    .eq("is_archived", false)
    .limit(2);
  const rows = (data ?? []) as ContactIdentityRow[];
  return pickLatest(rows);
}

async function loadIdentityCandidates(query: FindContactQuery): Promise<ContactIdentityRow[]> {
  const family = identityFamily(query.channel);
  if (family === "whatsapp") {
    const key = whatsappPhoneKey(query.phone);
    if (!key) return [];
    const { data } = await supabaseAdmin
      .from("contacts")
      .select(SELECT_COLS)
      .eq("owner_user_id", query.ownerUserId)
      .eq("is_archived", false)
      .in("channel", ["whatsapp_evolution", "whatsapp_cloud"])
      .or(`phone.eq.${key},phone.eq.55${key},phone.like.%${key}`);
    return (data ?? []) as ContactIdentityRow[];
  }
  const pid = (query.participantId ?? "").trim();
  if (!pid) return [];
  const { data } = await supabaseAdmin
    .from("contacts")
    .select(SELECT_COLS)
    .eq("owner_user_id", query.ownerUserId)
    .eq("is_archived", false)
    .eq("channel", family)
    .eq("external_participant_id", pid);
  return (data ?? []) as ContactIdentityRow[];
}

export async function findReusableContact(
  query: FindContactQuery,
): Promise<ContactIdentityRow | null> {
  const conv = (query.conversationId ?? "").trim();
  if (conv) {
    const byConv = await loadByConversation(query.ownerUserId, conv);
    if (byConv) return byConv;
  }
  const candidates = await loadIdentityCandidates(query);
  return pickReusableContact(candidates, query);
}

export type DuplicateArchiveGroup = {
  key: string;
  keepId: string;
  archivedIds: string[];
};

export function planArchiveOpenDuplicates(
  rows: ContactIdentityRow[],
): DuplicateArchiveGroup[] {
  const groups = new Map<string, ContactIdentityRow[]>();
  for (const row of rows) {
    if (row.is_archived || !isOpenKanban(row.kanban_column)) continue;
    const family = identityFamily(row.channel);
    let key: string | null = null;
    if (family === "whatsapp") {
      const phone = whatsappPhoneKey(row.phone);
      if (phone) key = `wa:${phone}`;
    } else {
      const pid = (row.external_participant_id ?? "").trim();
      if (pid) key = `${family}:${pid}`;
    }
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  const out: DuplicateArchiveGroup[] = [];
  for (const [key, list] of groups) {
    if (list.length < 2) continue;
    const keep = pickLatest(list)!;
    out.push({
      key,
      keepId: keep.id,
      archivedIds: list.filter((r) => r.id !== keep.id).map((r) => r.id),
    });
  }
  return out;
}

export async function archiveOpenDuplicateContacts(
  ownerUserId: string,
): Promise<{ archived: number; groups: number }> {
  const { data } = await supabaseAdmin
    .from("contacts")
    .select(SELECT_COLS)
    .eq("owner_user_id", ownerUserId)
    .eq("is_archived", false);
  const plan = planArchiveOpenDuplicates((data ?? []) as ContactIdentityRow[]);
  const ids = plan.flatMap((g) => g.archivedIds);
  if (ids.length) {
    await supabaseAdmin
      .from("contacts")
      .update({ is_archived: true })
      .eq("owner_user_id", ownerUserId)
      .in("id", ids);
  }
  return { archived: ids.length, groups: plan.length };
}
