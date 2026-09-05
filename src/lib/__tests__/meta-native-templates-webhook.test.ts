import { describe, it, expect, vi, beforeEach } from "vitest";

type Result = { data?: unknown; error?: unknown };
const queue = new Map<string, Result[]>();
const calls: Array<{ table: string; op: string; payload?: unknown }> = [];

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
      let payload: unknown;
      const self: any = {
        select: () => self,
        update: (p: unknown) => {
          op = "update";
          payload = p;
          return self;
        },
        eq: () => self,
        maybeSingle: () => {
          calls.push({ table, op, payload });
          return Promise.resolve(take(table, op));
        },
        then: (resolve: (v: Result) => unknown, reject: (e: unknown) => unknown) => {
          calls.push({ table, op, payload });
          return Promise.resolve(take(table, op)).then(resolve, reject);
        },
      };
      return self;
    },
  },
}));

vi.mock("@/lib/zernio.server", () => ({
  zernio: { createWhatsAppTemplate: vi.fn(), patchWhatsAppTemplate: vi.fn(), listTemplates: vi.fn() },
}));

import { applyWhatsAppTemplateStatusUpdate } from "@/lib/meta-native-templates.server";

describe("applyWhatsAppTemplateStatusUpdate", () => {
  beforeEach(() => {
    queue.clear();
    calls.length = 0;
  });

  it("grava approved a partir do webhook", async () => {
    enqueue("zernio_accounts", "select", {
      data: { owner_user_id: "owner-1" },
    });
    enqueue("whatsapp_cloud_native_templates", "update", {
      data: [{ id: "row-1" }],
      error: null,
    });

    const ok = await applyWhatsAppTemplateStatusUpdate({
      event: "whatsapp.template.status_updated",
      account: { accountId: "acc-1" },
      template: { name: "cz_booking_reminder", status: "APPROVED" },
    });

    expect(ok).toBe(true);
    const upd = calls.find((c) => c.table === "whatsapp_cloud_native_templates" && c.op === "update");
    expect((upd!.payload as any).status).toBe("approved");
  });

  it("grava recusa com motivo", async () => {
    enqueue("zernio_accounts", "select", {
      data: { owner_user_id: "owner-1" },
    });
    enqueue("whatsapp_cloud_native_templates", "update", {
      data: [{ id: "row-1" }],
      error: null,
    });

    await applyWhatsAppTemplateStatusUpdate({
      account: { accountId: "acc-1" },
      name: "cz_csat_survey",
      status: "REJECTED",
      reason: "Variável inválida",
    });

    const upd = calls.find((c) => c.table === "whatsapp_cloud_native_templates" && c.op === "update");
    expect((upd!.payload as any).status).toBe("rejected");
    expect((upd!.payload as any).rejection_reason).toBe("Variável inválida");
  });

  it("ignora evento sem nome", async () => {
    const ok = await applyWhatsAppTemplateStatusUpdate({ status: "APPROVED" });
    expect(ok).toBe(false);
    expect(calls).toHaveLength(0);
  });
});
