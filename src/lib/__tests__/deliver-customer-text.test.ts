import { describe, it, expect, vi, beforeEach } from "vitest";

const sendZernioToContact = vi.fn(async () => ({ ok: true, externalId: "z1" }));
vi.mock("@/lib/zernio.server", () => ({
  sendZernioToContact: (...a: any[]) => sendZernioToContact(...a),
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
});
