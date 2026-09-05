import { describe, it, expect, vi, beforeEach } from "vitest";

const sendZernioToContact = vi.fn(async () => ({ ok: true, externalId: "z1" }));
const sendZernioTemplateToContact = vi.fn(async () => ({ ok: true, externalId: "t1" }));
vi.mock("@/lib/zernio.server", () => ({
  sendZernioToContact: (...a: any[]) => sendZernioToContact(...a),
  sendZernioTemplateToContact: (...a: any[]) => sendZernioTemplateToContact(...a),
}));

const loadApprovedNativeTemplate = vi.fn(async () => null);
vi.mock("@/lib/meta-native-templates.server", () => ({
  loadApprovedNativeTemplate: (...a: any[]) => loadApprovedNativeTemplate(...a),
}));

const evoSend = vi.fn(async () => ({ key: { id: "w1" } }));
vi.mock("@/lib/evolution.server", () => ({
  evo: { sendText: (...a: any[]) => evoSend(...a) },
  instanceNameForOwner: () => "inst",
  sendMediaToContact: vi.fn(),
}));

type Result = { data?: unknown; error?: unknown };
const queue = new Map<string, Result[]>();
function take(table: string, op: string): Result {
  const k = `${table}:${op}`;
  const arr = queue.get(k) ?? [];
  if (!arr.length) return { data: null, error: null };
  return arr.shift()!;
}
function enqueue(table: string, op: string, r: Result) {
  const k = `${table}:${op}`;
  if (!queue.has(k)) queue.set(k, []);
  queue.get(k)!.push(r);
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      let op = "select";
      const self: any = {
        select: () => self,
        update: () => {
          op = "update";
          return self;
        },
        insert: () => {
          op = "insert";
          return self;
        },
        eq: () => self,
        order: () => self,
        limit: () => self,
        maybeSingle: () => Promise.resolve(take(table, op)),
        then: (resolve: (v: Result) => unknown) => Promise.resolve(take(table, op)).then(resolve),
      };
      return self;
    },
  },
}));

import { deliverCustomerText } from "@/lib/booking-confirmation.server";

describe("deliverCustomerText", () => {
  beforeEach(() => {
    queue.clear();
    sendZernioToContact.mockClear();
    sendZernioTemplateToContact.mockClear();
    loadApprovedNativeTemplate.mockReset().mockResolvedValue(null);
    evoSend.mockClear();
  });

  it("usa Zernio no Instagram", async () => {
    enqueue("contacts", "select", { data: { channel: "instagram" } });
    enqueue("contacts", "update", { data: null });
    const ok = await deliverCustomerText({
      ownerUserId: "o1",
      contactId: "c1",
      phone: "",
      text: "confirmado",
    });
    expect(ok).toBe(true);
    expect(sendZernioToContact).toHaveBeenCalledTimes(1);
    expect(sendZernioToContact.mock.calls[0][0].channel).toBe("instagram");
    expect(evoSend).not.toHaveBeenCalled();
  });

  it("usa Zernio no Messenger", async () => {
    enqueue("contacts", "select", { data: { channel: "facebook" } });
    enqueue("contacts", "update", { data: null });
    const ok = await deliverCustomerText({
      ownerUserId: "o1",
      contactId: "c1",
      phone: "",
      text: "ok",
    });
    expect(ok).toBe(true);
    expect(sendZernioToContact.mock.calls[0][0].channel).toBe("facebook");
    expect(evoSend).not.toHaveBeenCalled();
  });

  it("usa Evolution quando o canal é WhatsApp da instância", async () => {
    enqueue("contacts", "select", { data: { channel: "whatsapp_evolution" } });
    enqueue("whatsapp_instances", "select", { data: { status: "connected" } });
    enqueue("messages", "insert", { data: null });
    enqueue("contacts", "update", { data: null });
    const ok = await deliverCustomerText({
      ownerUserId: "o1",
      contactId: "c1",
      phone: "11999999999",
      text: "ok",
    });
    expect(ok).toBe(true);
    expect(sendZernioToContact).not.toHaveBeenCalled();
    expect(evoSend).toHaveBeenCalledTimes(1);
  });

  it("no Oficial, inbound recente usa texto livre", async () => {
    enqueue("contacts", "select", { data: { channel: "whatsapp_cloud" } });
    enqueue("zernio_accounts", "select", { data: { account_id: "acc", status: "connected" } });
    enqueue("messages", "select", {
      data: { created_at: new Date().toISOString() },
    });
    enqueue("contacts", "update", { data: null });
    const ok = await deliverCustomerText({
      ownerUserId: "o1",
      contactId: "c1",
      phone: "",
      text: "lembrete",
      automationKey: "booking_reminder",
      vars: { cliente: "João" },
    });
    expect(ok).toBe(true);
    expect(sendZernioToContact).toHaveBeenCalledTimes(1);
    expect(sendZernioTemplateToContact).not.toHaveBeenCalled();
  });

  it("no Oficial, janela fechada e modelo aprovado usa template", async () => {
    enqueue("contacts", "select", { data: { channel: "whatsapp_cloud" } });
    enqueue("zernio_accounts", "select", { data: { account_id: "acc", status: "connected" } });
    enqueue("messages", "select", {
      data: { created_at: "2020-01-01T00:00:00.000Z" },
    });
    loadApprovedNativeTemplate.mockResolvedValue({
      template_name: "cz_booking_reminder",
      language: "pt_BR",
      param_keys: ["cliente", "hora"],
    });
    const ok = await deliverCustomerText({
      ownerUserId: "o1",
      contactId: "c1",
      phone: "",
      text: "Oi João às 14:00",
      automationKey: "booking_reminder",
      vars: { cliente: "João", hora: "14:00" },
    });
    expect(ok).toBe(true);
    expect(sendZernioToContact).not.toHaveBeenCalled();
    expect(sendZernioTemplateToContact).toHaveBeenCalledTimes(1);
    expect(sendZernioTemplateToContact.mock.calls[0][0].name).toBe("cz_booking_reminder");
    expect(sendZernioTemplateToContact.mock.calls[0][0].bodyParams).toEqual(["João", "14:00"]);
  });

  it("no Oficial, janela fechada sem aprovação não dispara", async () => {
    enqueue("contacts", "select", { data: { channel: "whatsapp_cloud" } });
    enqueue("zernio_accounts", "select", { data: { account_id: "acc", status: "connected" } });
    enqueue("messages", "select", {
      data: { created_at: "2020-01-01T00:00:00.000Z" },
    });
    const ok = await deliverCustomerText({
      ownerUserId: "o1",
      contactId: "c1",
      phone: "",
      text: "lembrete",
      automationKey: "booking_reminder",
      vars: { cliente: "João" },
    });
    expect(ok).toBe(false);
    expect(sendZernioToContact).not.toHaveBeenCalled();
    expect(sendZernioTemplateToContact).not.toHaveBeenCalled();
    expect(evoSend).not.toHaveBeenCalled();
  });

  it("trocou para QR: contato ainda marcado como oficial sai no QR, sem template da Meta", async () => {
    enqueue("contacts", "select", { data: { channel: "whatsapp_cloud" } });
    enqueue("zernio_accounts", "select", { data: { account_id: "acc", status: "disconnected" } });
    enqueue("whatsapp_instances", "select", { data: { status: "connected" } });
    enqueue("messages", "insert", { data: null });
    enqueue("contacts", "update", { data: null });
    loadApprovedNativeTemplate.mockResolvedValue({
      template_name: "cz_booking_reminder",
      language: "pt_BR",
      param_keys: ["cliente"],
    });
    const ok = await deliverCustomerText({
      ownerUserId: "o1",
      contactId: "c1",
      phone: "11999999999",
      text: "lembrete",
      automationKey: "booking_reminder",
      vars: { cliente: "João" },
    });
    expect(ok).toBe(true);
    expect(evoSend).toHaveBeenCalledTimes(1);
    expect(sendZernioToContact).not.toHaveBeenCalled();
    expect(sendZernioTemplateToContact).not.toHaveBeenCalled();
  });

  it("trocou para Oficial: contato ainda marcado como QR sai no Oficial, não no QR", async () => {
    enqueue("contacts", "select", { data: { channel: "whatsapp_evolution" } });
    enqueue("zernio_accounts", "select", { data: { account_id: "acc", status: "connected" } });
    enqueue("messages", "select", { data: { created_at: new Date().toISOString() } });
    enqueue("contacts", "update", { data: null });
    const ok = await deliverCustomerText({
      ownerUserId: "o1",
      contactId: "c1",
      phone: "11999999999",
      text: "lembrete",
      automationKey: "booking_reminder",
      vars: { cliente: "João" },
    });
    expect(ok).toBe(true);
    expect(sendZernioToContact).toHaveBeenCalledTimes(1);
    expect(evoSend).not.toHaveBeenCalled();
    expect(sendZernioTemplateToContact).not.toHaveBeenCalled();
  });

  it("Instagram continua na Zernio mesmo com WhatsApp QR ligado", async () => {
    enqueue("contacts", "select", { data: { channel: "instagram" } });
    enqueue("contacts", "update", { data: null });
    const ok = await deliverCustomerText({
      ownerUserId: "o1",
      contactId: "c1",
      phone: "",
      text: "ok",
    });
    expect(ok).toBe(true);
    expect(sendZernioToContact.mock.calls[0][0].channel).toBe("instagram");
    expect(evoSend).not.toHaveBeenCalled();
  });
});
