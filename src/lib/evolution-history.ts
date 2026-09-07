/** Parse puro do findChats / findMessages da Evolution — sem I/O. */

export const QR_HISTORY_LIMIT = 20;

export type ParsedHistoryChat = {
  remoteJid: string;
  phone: string;
  name: string | null;
  updatedAtMs: number;
  lastPreview: string | null;
  lastFromMe: boolean | null;
  lastAtMs: number | null;
  lastExternalId: string | null;
};

export type ParsedHistoryMessage = {
  preview: string;
  fromMe: boolean;
  atMs: number | null;
  externalId: string | null;
};

const MEDIA_LABEL: Record<string, string> = {
  image: "[Imagem]",
  imageMessage: "[Imagem]",
  video: "[Vídeo]",
  videoMessage: "[Vídeo]",
  audio: "[Áudio]",
  audioMessage: "[Áudio]",
  document: "[Documento]",
  documentMessage: "[Documento]",
  sticker: "[Figurinha]",
  stickerMessage: "[Figurinha]",
};

export function isPersonalChatJid(jid: string): boolean {
  const j = jid.trim().toLowerCase();
  if (!j || !j.includes("@")) return false;
  if (j.endsWith("@g.us")) return false;
  if (j.includes("broadcast")) return false;
  if (j.endsWith("@newsletter")) return false;
  if (j.startsWith("status@")) return false;
  return true;
}

export function phoneFromJid(jid: string): string | null {
  const raw = jid.split("@")[0]?.split(":")[0] ?? "";
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 8 ? digits : null;
}

export function coerceEpochMs(raw: unknown): number | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return raw.getTime();
  if (typeof raw === "string" && raw.trim()) {
    const asNum = Number(raw);
    if (Number.isFinite(asNum) && asNum > 0) return coerceEpochMs(asNum);
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) return null;
  return raw < 1e12 ? Math.round(raw * 1000) : Math.round(raw);
}

export function previewFromMessageNode(
  message: unknown,
  messageType?: string | null,
): string {
  const node = message && typeof message === "object" ? (message as Record<string, any>) : {};
  const text = firstNonEmpty(
    node.conversation,
    node.extendedTextMessage?.text,
    node.imageMessage?.caption,
    node.videoMessage?.caption,
    node.documentMessage?.caption,
    node.buttonsMessage?.contentText,
    node.listMessage?.description,
  );
  if (text) return text;
  const kind = String(messageType ?? "").replace(/Message$/i, "").toLowerCase();
  return MEDIA_LABEL[String(messageType ?? "")] ?? MEDIA_LABEL[kind] ?? "[Mensagem]";
}

export function parseFindChatsPayload(payload: unknown): ParsedHistoryChat[] {
  const rows = asRecordArray(payload);
  const out: ParsedHistoryChat[] = [];
  for (const row of rows) {
    const remoteJid = firstNonEmpty(
      row.remoteJid,
      row.remote_jid,
      row.id,
      row.jid,
      row.key?.remoteJid,
    );
    if (!remoteJid || !isPersonalChatJid(remoteJid)) continue;
    const phone = phoneFromJid(remoteJid);
    if (!phone) continue;
    const last = extractEmbeddedLastMessage(row);
    const updatedAtMs =
      coerceEpochMs(
        row.updatedAt ??
          row.updated_at ??
          row.conversationTimestamp ??
          row.lastMsgTimestamp ??
          row.lastMessageTimestamp,
      ) ??
      last?.atMs ??
      0;
    out.push({
      remoteJid,
      phone,
      name: firstNonEmpty(row.pushName, row.name, row.notify, last?.pushName) ?? null,
      updatedAtMs,
      lastPreview: last?.preview ?? null,
      lastFromMe: last?.fromMe ?? null,
      lastAtMs: last?.atMs ?? null,
      lastExternalId: last?.externalId ?? null,
    });
  }
  out.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  return out.slice(0, QR_HISTORY_LIMIT);
}

export function parseFindMessagesPayload(payload: unknown): ParsedHistoryMessage | null {
  const records = messageRecords(payload);
  for (const row of records) {
    const preview = previewFromMessageNode(row.message ?? row, row.messageType ?? row.message_type);
    if (!preview) continue;
    return {
      preview,
      fromMe: Boolean(row.key?.fromMe ?? row.fromMe),
      atMs: coerceEpochMs(
        row.messageTimestamp ?? row.message_timestamp ?? row.timestamp ?? row.messageTimestamp,
      ),
      externalId: firstNonEmpty(row.key?.id, row.id, row.messageId) ?? null,
    };
  }
  return null;
}

function extractEmbeddedLastMessage(row: Record<string, any>): {
  preview: string;
  fromMe: boolean | null;
  atMs: number | null;
  externalId: string | null;
  pushName?: string;
} | null {
  const last = row.lastMessage ?? row.last_message ?? row.lastMsg ?? null;
  if (!last || typeof last !== "object") return null;
  const preview = previewFromMessageNode(last.message ?? last, last.messageType);
  if (!preview) return null;
  return {
    preview,
    fromMe: last.key?.fromMe ?? last.fromMe ?? null,
    atMs: coerceEpochMs(last.messageTimestamp ?? last.timestamp ?? last.message_timestamp),
    externalId: firstNonEmpty(last.key?.id, last.id) ?? null,
    pushName: firstNonEmpty(last.pushName, last.push_name),
  };
}

function messageRecords(payload: unknown): Record<string, any>[] {
  if (Array.isArray(payload)) return payload.filter(isRecord);
  if (!isRecord(payload)) return [];
  const messages = payload.messages;
  if (Array.isArray(messages)) return messages.filter(isRecord);
  if (isRecord(messages) && Array.isArray(messages.records)) {
    return messages.records.filter(isRecord);
  }
  if (Array.isArray(payload.records)) return payload.records.filter(isRecord);
  return [];
}

function asRecordArray(payload: unknown): Record<string, any>[] {
  if (Array.isArray(payload)) return payload.filter(isRecord);
  if (!isRecord(payload)) return [];
  if (Array.isArray(payload.chats)) return payload.chats.filter(isRecord);
  if (Array.isArray(payload.records)) return payload.records.filter(isRecord);
  if (Array.isArray(payload.data)) return payload.data.filter(isRecord);
  return [];
}

function isRecord(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function firstNonEmpty(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}
