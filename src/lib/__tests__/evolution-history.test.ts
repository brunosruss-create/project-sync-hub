import { describe, expect, it } from "vitest";
import {
  coerceEpochMs,
  isPersonalChatJid,
  parseFindChatsPayload,
  parseFindMessagesPayload,
  phoneFromJid,
  previewFromMessageNode,
  QR_HISTORY_LIMIT,
} from "@/lib/evolution-history";

describe("isPersonalChatJid", () => {
  it("aceita 1:1 e recusa grupo/status", () => {
    expect(isPersonalChatJid("xavier.y@example.org")).toBe(true);
    expect(isPersonalChatJid("120363@g.us")).toBe(false);
    expect(isPersonalChatJid("status@broadcast")).toBe(false);
    expect(isPersonalChatJid("123@newsletter")).toBe(false);
  });
});

describe("phoneFromJid", () => {
  it("devolve E.164 e recusa o que não é telefone", () => {
    expect(phoneFromJid("5511999999999@s.whatsapp.net")).toBe("+5511999999999");
    expect(phoneFromJid("55:1@s.whatsapp.net")).toBeNull();
  });
});

describe("coerceEpochMs", () => {
  it("converte segundos unix e ISO", () => {
    expect(coerceEpochMs(1_700_000_000)).toBe(1_700_000_000_000);
    expect(coerceEpochMs("2024-01-15T10:30:00.000Z")).toBe(Date.parse("2024-01-15T10:30:00.000Z"));
  });
});

describe("previewFromMessageNode", () => {
  it("prefere texto e cai no rótulo de mídia", () => {
    expect(previewFromMessageNode({ conversation: "oi" })).toBe("oi");
    expect(previewFromMessageNode({ imageMessage: { caption: "foto" } })).toBe("foto");
    expect(previewFromMessageNode({}, "imageMessage")).toBe("[Imagem]");
  });
});

describe("parseFindChatsPayload", () => {
  it("fica com os 20 1:1 mais recentes e ignora grupo", () => {
    const chats = [
      { remoteJid: "120363@g.us", updatedAt: "2026-09-07T12:00:00.000Z", pushName: "Grupo" },
      {
        remoteJid: "5511999999999@s.whatsapp.net",
        updatedAt: "2026-09-07T11:00:00.000Z",
        pushName: "Ana",
        lastMessage: { message: { conversation: "oi" }, key: { fromMe: false, id: "w1" } },
      },
      { id: "5511888888888@s.whatsapp.net", conversationTimestamp: 1_700_000_000, name: "Bia" },
    ];
    const parsed = parseFindChatsPayload({ chats });
    expect(parsed).toHaveLength(2);
    expect(parsed[0]?.phone).toBe("+5511999999999");
    expect(parsed[0]?.lastPreview).toBe("oi");
    expect(parsed[0]?.lastFromMe).toBe(false);
    expect(parsed[1]?.name).toBe("Bia");
  });

  it("corta no limite", () => {
    const chats = Array.from({ length: QR_HISTORY_LIMIT + 5 }, (_, i) => ({
      remoteJid: `${5511900000000 + i}@s.whatsapp.net`,
      updatedAt: new Date(Date.UTC(2026, 8, 7, 12, i)).toISOString(),
    }));
    expect(parseFindChatsPayload(chats)).toHaveLength(QR_HISTORY_LIMIT);
  });
});

describe("parseFindMessagesPayload", () => {
  it("lê records da Evolution v2", () => {
    const last = parseFindMessagesPayload({
      messages: {
        records: [
          {
            key: { id: "abc", fromMe: true, remoteJid: "xavier.y@example.org" },
            message: { conversation: "fecho" },
            messageTimestamp: 1_700_000_000,
          },
        ],
      },
    });
    expect(last).toEqual({
      preview: "fecho",
      fromMe: true,
      atMs: 1_700_000_000_000,
      externalId: "abc",
    });
  });
});
