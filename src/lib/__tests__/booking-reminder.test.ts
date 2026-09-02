import { describe, it, expect, beforeEach, vi } from "vitest";
import { computeReminderSlots } from "@/lib/booking-reminder-slots";

describe("computeReminderSlots", () => {
  const startsAt = new Date("2026-06-10T17:00:00.000Z");

  it("enfileira 24h e 1h quando os dois cabem", () => {
    const now = new Date("2026-06-08T12:00:00.000Z");
    const slots = computeReminderSlots({ startsAt, hours1: 24, hours2: 1, now });
    expect(slots.map((s) => s.slot)).toEqual(["1", "2"]);
    expect(slots[0].scheduledAt.toISOString()).toBe("2026-06-09T17:00:00.000Z");
    expect(slots[1].scheduledAt.toISOString()).toBe("2026-06-10T16:00:00.000Z");
  });

  it("descarta o de 24h se o horário já passou do slot", () => {
    const now = new Date("2026-06-10T15:40:00.000Z");
    const slots = computeReminderSlots({ startsAt, hours1: 24, hours2: 1, now });
    expect(slots.map((s) => s.hoursBefore)).toEqual([1]);
  });

  it("não enfileira nada se o atendimento é daqui a 30 min", () => {
    const now = new Date("2026-06-10T16:30:00.000Z");
    expect(computeReminderSlots({ startsAt, hours1: 24, hours2: 1, now })).toEqual([]);
  });

  it("omite o segundo envio quando hours2 é null", () => {
    const now = new Date("2026-06-08T12:00:00.000Z");
    const slots = computeReminderSlots({ startsAt, hours1: 24, hours2: null, now });
    expect(slots).toHaveLength(1);
    expect(slots[0].slot).toBe("1");
  });

  it("não duplica se as duas antecedências são iguais", () => {
    const now = new Date("2026-06-08T12:00:00.000Z");
    const slots = computeReminderSlots({ startsAt, hours1: 24, hours2: 24, now });
    expect(slots).toHaveLength(1);
  });
});

type Op = "select" | "insert" | "update";
type Result = { data?: unknown; error?: unknown };
const queue = new Map<string, Result[]>();
const calls: Array<{ table: string; op: Op; payload?: unknown }> = [];

function key(table: string, op: Op) {
  return `${table}:${op}`;
}
function enqueue(table: string, op: Op, result: Result) {
  const k = key(table, op);
  if (!queue.has(k)) queue.set(k, []);
  queue.get(k)!.push(result);
}
function takeResult(table: string, op: Op): Result {
  const arr = queue.get(key(table, op));
  if (!arr || arr.length === 0) return { data: null, error: null };
  return arr.shift()!;
}

function builder(table: string) {
  let op: Op = "select";
  let payload: unknown;
  const self: any = {
    select: () => self,
    insert: (p: unknown) => ((op = "insert"), (payload = p), self),
    update: (p: unknown) => ((op = "update"), (payload = p), self),
    eq: () => self,
    filter: () => self,
    maybeSingle: () => {
      calls.push({ table, op, payload });
      return Promise.resolve(takeResult(table, op));
    },
    then: (resolve: (v: Result) => unknown, reject: (e: unknown) => unknown) => {
      calls.push({ table, op, payload });
      return Promise.resolve(takeResult(table, op)).then(resolve, reject);
    },
  };
  return self;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (t: string) => builder(t) },
}));

vi.mock("@/lib/evolution.server", () => ({
  evo: { sendText: vi.fn(async () => ({ key: { id: "wamid-rem" } })) },
  instanceNameForOwner: (id: string) => `zf_${id}`,
}));

const loadTemplate = vi.fn<(...a: any[]) => any>();
const getConnectedInstance = vi.fn<(...a: any[]) => any>();
const persistOutboundMessage = vi.fn<(...a: any[]) => any>(async () => undefined);
vi.mock("@/lib/booking-confirmation.server", () => ({
  loadTemplate: (...a: any[]) => loadTemplate(...a),
  getConnectedInstance: (...a: any[]) => getConnectedInstance(...a),
  persistOutboundMessage: (...a: any[]) => persistOutboundMessage(...a),
  normalizePhone: (s: string) => String(s).replace(/\D/g, ""),
}));

import { sendBookingReminder } from "@/lib/booking-reminder.server";
import { evo } from "@/lib/evolution.server";

const APPT = "appt-1";
const OWNER = "owner-1";
const CONTACT = "contact-1";
const futureStart = () => new Date(Date.now() + 2 * 3600_000).toISOString();

describe("sendBookingReminder", () => {
  beforeEach(() => {
    queue.clear();
    calls.length = 0;
    loadTemplate.mockReset();
    getConnectedInstance.mockReset();
    persistOutboundMessage.mockReset();
    (evo.sendText as any).mockClear();
    loadTemplate.mockResolvedValue({
      enabled: true,
      text: "Oi {{cliente}} às {{hora}} *{{servico}}*",
    });
    getConnectedInstance.mockResolvedValue("zf_owner");
  });

  it("não envia se o agendamento foi cancelado", async () => {
    enqueue("appointments", "select", {
      data: {
        id: APPT,
        owner_user_id: OWNER,
        contact_id: CONTACT,
        service_id: "svc-1",
        starts_at: futureStart(),
        status: "cancelled",
        notify_whatsapp: true,
        client_name: "João",
      },
    });
    await sendBookingReminder({ appointmentId: APPT, scheduledAt: new Date().toISOString() });
    expect(evo.sendText).not.toHaveBeenCalled();
  });

  it("não envia se o horário já passou", async () => {
    enqueue("appointments", "select", {
      data: {
        id: APPT,
        owner_user_id: OWNER,
        contact_id: CONTACT,
        service_id: "svc-1",
        starts_at: new Date(Date.now() - 60_000).toISOString(),
        status: "scheduled",
        notify_whatsapp: true,
        client_name: "João",
      },
    });
    await sendBookingReminder({ appointmentId: APPT, scheduledAt: new Date().toISOString() });
    expect(evo.sendText).not.toHaveBeenCalled();
  });

  it("não envia se o serviço desligou o lembrete", async () => {
    enqueue("appointments", "select", {
      data: {
        id: APPT,
        owner_user_id: OWNER,
        contact_id: CONTACT,
        service_id: "svc-1",
        professional_id: null,
        starts_at: futureStart(),
        status: "scheduled",
        notify_whatsapp: true,
        client_name: "João",
      },
    });
    enqueue("services", "select", {
      data: { id: "svc-1", name: "Corte", reminder_enabled: false },
    });
    await sendBookingReminder({ appointmentId: APPT, scheduledAt: new Date().toISOString() });
    expect(evo.sendText).not.toHaveBeenCalled();
  });

  it("envia o molde quando tudo está ok", async () => {
    enqueue("appointments", "select", {
      data: {
        id: APPT,
        owner_user_id: OWNER,
        contact_id: CONTACT,
        service_id: "svc-1",
        professional_id: null,
        starts_at: futureStart(),
        status: "scheduled",
        notify_whatsapp: true,
        client_name: "João",
      },
    });
    enqueue("services", "select", {
      data: { id: "svc-1", name: "Corte", reminder_enabled: true },
    });
    enqueue("profiles", "select", {
      data: { id: OWNER, business_name: "Salão X", business_timezone: "America/Sao_Paulo" },
    });
    enqueue("contacts", "select", {
      data: { name: "João", phone: "11999999999" },
    });
    await sendBookingReminder({ appointmentId: APPT, scheduledAt: new Date().toISOString() });
    expect(evo.sendText).toHaveBeenCalledTimes(1);
    expect(persistOutboundMessage).toHaveBeenCalled();
  });
});
