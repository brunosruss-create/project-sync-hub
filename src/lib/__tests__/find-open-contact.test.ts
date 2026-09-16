import { describe, expect, it } from "vitest";
import {
  identityFamily,
  identityReusePatch,
  isOpenKanban,
  phonesMatch,
  pickReusableContact,
  planArchiveOpenDuplicates,
  shouldReopenKanban,
  whatsappPhoneKey,
  type ContactIdentityRow,
} from "@/lib/find-open-contact.server";

function row(partial: Partial<ContactIdentityRow> & { id: string }): ContactIdentityRow {
  return {
    channel: "whatsapp_evolution",
    phone: null,
    external_conversation_id: null,
    external_participant_id: null,
    kanban_column: "waiting",
    is_archived: false,
    last_message_at: "2026-09-01T00:00:00.000Z",
    ...partial,
  };
}

describe("whatsappPhoneKey / phonesMatch", () => {
  it("toda forma do mesmo número cai na mesma chave E.164", () => {
    expect(whatsappPhoneKey("5511993597968")).toBe("+5511993597968");
    expect(whatsappPhoneKey("+55 11 99359-7968")).toBe("+5511993597968");
    expect(whatsappPhoneKey("11993597968")).toBe("+5511993597968");
    expect(phonesMatch("5511993597968", "11993597968")).toBe(true);
  });

  it("celular antigo sem o nono dígito é a mesma pessoa", () => {
    expect(whatsappPhoneKey("551193597968")).toBe("+5511993597968");
    expect(phonesMatch("551193597968", "5511993597968")).toBe(true);
  });

  it("não casa 9 dígitos soltos", () => {
    expect(phonesMatch("993597968", "11993597968")).toBe(false);
  });

  it("final parecido de outro país não vira a mesma pessoa", () => {
    // Era o que o `phone.like %chave` fazia: juntava os dois num card.
    expect(phonesMatch("+551155512345", "+5211155512345")).toBe(false);
  });
});

describe("pickReusableContact", () => {
  it("Cloud inbound reusa contato QR aberto e não cria segundo", () => {
    const qr = row({
      id: "qr-1",
      channel: "whatsapp_evolution",
      phone: "5511993597968",
      kanban_column: "in_progress",
    });
    const hit = pickReusableContact([qr], {
      channel: "whatsapp_cloud",
      conversationId: "zernio-new",
      phone: "11993597968",
    });
    expect(hit?.id).toBe("qr-1");
  });

  it("IG: mesmo participantId e conversation nova reusa", () => {
    const ig = row({
      id: "ig-1",
      channel: "instagram",
      external_participant_id: "eder-ig",
      external_conversation_id: "conv-old",
      kanban_column: "waiting",
    });
    const hit = pickReusableContact([ig], {
      channel: "instagram",
      conversationId: "conv-new",
      participantId: "eder-ig",
    });
    expect(hit?.id).toBe("ig-1");
  });

  it("IG: participant diferente cria (não casa)", () => {
    const ig = row({
      id: "ig-1",
      channel: "instagram",
      external_participant_id: "eder-ig",
    });
    expect(
      pickReusableContact([ig], {
        channel: "instagram",
        conversationId: "conv-b",
        participantId: "outro",
      }),
    ).toBeNull();
  });

  it("aberto em scheduled ou urgent não cria segundo", () => {
    const scheduled = row({
      id: "s1",
      phone: "11993597968",
      kanban_column: "scheduled",
    });
    const urgent = row({
      id: "u1",
      phone: "11993597968",
      kanban_column: "urgent",
    });
    expect(
      pickReusableContact([scheduled], { channel: "whatsapp_cloud", phone: "5511993597968" })?.id,
    ).toBe("s1");
    expect(
      pickReusableContact([urgent], { channel: "whatsapp_evolution", phone: "11993597968" })?.id,
    ).toBe("u1");
  });

  it("resolved reabre o mesmo id", () => {
    const done = row({
      id: "r1",
      phone: "11993597968",
      kanban_column: "resolved",
    });
    expect(
      pickReusableContact([done], { channel: "whatsapp_cloud", phone: "5511993597968" })?.id,
    ).toBe("r1");
    expect(shouldReopenKanban("resolved")).toBe(true);
    expect(shouldReopenKanban("in_progress")).toBe(false);
  });

  it("WhatsApp não casa Instagram", () => {
    const ig = row({
      id: "ig-1",
      channel: "instagram",
      phone: "11993597968",
      external_participant_id: "x",
    });
    expect(
      pickReusableContact([ig], { channel: "whatsapp_cloud", phone: "11993597968" }),
    ).toBeNull();
    expect(identityFamily("whatsapp_cloud")).toBe("whatsapp");
    expect(identityFamily("instagram")).toBe("instagram");
  });

  it("conversation_id ganha da identidade", () => {
    const a = row({
      id: "a",
      phone: "11993597968",
      external_conversation_id: "c1",
      last_message_at: "2026-09-01T00:00:00.000Z",
    });
    const b = row({
      id: "b",
      phone: "11900000000",
      external_conversation_id: "c2",
      last_message_at: "2026-09-08T00:00:00.000Z",
    });
    expect(
      pickReusableContact([a, b], {
        channel: "whatsapp_cloud",
        conversationId: "c1",
        phone: "11900000000",
      })?.id,
    ).toBe("a");
  });
});

describe("identityReusePatch / isOpenKanban", () => {
  it("grava conversation e canal Cloud no contato QR", () => {
    const qr = row({ id: "qr-1", channel: "whatsapp_evolution", phone: "11993597968" });
    expect(
      identityReusePatch(qr, {
        channel: "whatsapp_cloud",
        conversationId: "z1",
        phone: "5511993597968",
      }),
    ).toMatchObject({
      external_conversation_id: "z1",
      channel: "whatsapp_cloud",
      phone: "+5511993597968",
    });
  });

  it("scheduled e follow-up são abertos", () => {
    expect(isOpenKanban("scheduled")).toBe(true);
    expect(isOpenKanban("urgent")).toBe(true);
    expect(isOpenKanban("waiting_human")).toBe(true);
    expect(isOpenKanban("resolved")).toBe(false);
  });
});

describe("planArchiveOpenDuplicates", () => {
  it("mantém o mais recente e arquiva o clone aberto", () => {
    const older = row({
      id: "old",
      phone: "11993597968",
      last_message_at: "2026-09-01T00:00:00.000Z",
    });
    const newer = row({
      id: "new",
      phone: "5511993597968",
      last_message_at: "2026-09-08T00:00:00.000Z",
    });
    const plan = planArchiveOpenDuplicates([older, newer]);
    expect(plan).toEqual([{ key: "wa:+5511993597968", keepId: "new", archivedIds: ["old"] }]);
  });

  it("não agrupa resolvido nem Instagram com WhatsApp", () => {
    const wa = row({ id: "wa", phone: "11993597968" });
    const ig = row({
      id: "ig",
      channel: "instagram",
      phone: "11993597968",
      external_participant_id: "p1",
    });
    const done = row({ id: "done", phone: "11993597968", kanban_column: "resolved" });
    expect(planArchiveOpenDuplicates([wa, ig, done])).toEqual([]);
  });
});
