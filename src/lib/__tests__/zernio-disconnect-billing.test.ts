import { describe, it, expect, vi, beforeEach } from "vitest";

// Mocks da Zernio remota. disconnectAccount é o caminho feliz de
// deleteRemoteIfUnused (só cai no deleteAccount se disconnect lançar).
const disconnectAccount = vi.fn(async () => undefined);
const deleteAccount = vi.fn(async () => undefined);
vi.mock("@/lib/zernio-publishing.server", () => ({
  zernioPublishing: { disconnectAccount: (...a: any[]) => disconnectAccount(...a) },
}));
vi.mock("@/lib/zernio.server", () => ({
  zernio: { deleteAccount: (...a: any[]) => deleteAccount(...a) },
}));

type Result = { data?: unknown; error?: unknown };
const selects = new Map<string, Result[]>();
const updates: Array<{ table: string; patch: any }> = [];
const inserts: Array<{ table: string; row: any }> = [];

function enqueueSelect(table: string, r: Result) {
  if (!selects.has(table)) selects.set(table, []);
  selects.get(table)!.push(r);
}
function takeSelect(table: string): Result {
  const arr = selects.get(table) ?? [];
  return arr.length ? arr.shift()! : { data: null, error: null };
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      let op = "select";
      let payload: any = null;
      const self: any = {
        select: () => self,
        update: (p: any) => {
          op = "update";
          payload = p;
          return self;
        },
        insert: (p: any) => {
          op = "insert";
          inserts.push({ table, row: p });
          return Promise.resolve({ data: null, error: null });
        },
        eq: () => self,
        maybeSingle: () => Promise.resolve(takeSelect(table)),
        then: (resolve: (v: Result) => unknown) => {
          if (op === "update") {
            updates.push({ table, patch: payload });
            return Promise.resolve({ data: null, error: null }).then(resolve);
          }
          return Promise.resolve(takeSelect(table)).then(resolve);
        },
      };
      return self;
    },
  },
}));

import { disconnectAllZernioForWorkspace } from "@/lib/zernio-account-sync.server";

describe("disconnectAllZernioForWorkspace", () => {
  beforeEach(() => {
    selects.clear();
    updates.length = 0;
    inserts.length = 0;
    disconnectAccount.mockClear();
    deleteAccount.mockClear();
  });

  it("solta chat e publicação e apaga cada account_id na Zernio uma vez", async () => {
    // lista de conectados: WhatsApp Oficial + Instagram (mesmo account do social)
    enqueueSelect("zernio_accounts", {
      data: [
        { id: "z1", account_id: "acc_wa" },
        { id: "z2", account_id: "acc_ig" },
      ],
    });
    enqueueSelect("social_account_connections", {
      data: [{ id: "s1", account_id: "acc_ig" }],
    });

    const res = await disconnectAllZernioForWorkspace("owner-1");

    expect(res.disconnected).toBe(2);
    // marcou os dois lados como desconectados localmente
    const disconnectedTables = updates
      .filter((u) => u.patch?.status === "disconnected")
      .map((u) => u.table);
    expect(disconnectedTables).toContain("zernio_accounts");
    expect(disconnectedTables).toContain("social_account_connections");
    // hard delete remoto: um por account_id único
    expect(disconnectAccount).toHaveBeenCalledTimes(2);
    const deleted = disconnectAccount.mock.calls.map((c) => c[0]).sort();
    expect(deleted).toEqual(["acc_ig", "acc_wa"]);
  });

  it("não faz nada quando não há conta conectada", async () => {
    enqueueSelect("zernio_accounts", { data: [] });
    enqueueSelect("social_account_connections", { data: [] });

    const res = await disconnectAllZernioForWorkspace("owner-2");

    expect(res.disconnected).toBe(0);
    expect(disconnectAccount).not.toHaveBeenCalled();
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("404 na Zernio conta como já desconectado", async () => {
    enqueueSelect("zernio_accounts", { data: [{ id: "z1", account_id: "acc_fb" }] });
    enqueueSelect("social_account_connections", { data: [] });
    disconnectAccount.mockRejectedValueOnce(new Error("Zernio 404"));

    const res = await disconnectAllZernioForWorkspace("owner-3");
    expect(res.disconnected).toBe(1);
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("erro remoto que não é 404 propaga e não marca local", async () => {
    enqueueSelect("zernio_accounts", { data: [{ id: "z1", account_id: "acc_tt" }] });
    enqueueSelect("social_account_connections", { data: [] });
    disconnectAccount.mockRejectedValueOnce(new Error("Zernio 500"));
    deleteAccount.mockRejectedValueOnce(new Error("Zernio 500"));

    await expect(disconnectAllZernioForWorkspace("owner-4")).rejects.toThrow(/500/);
    expect(updates).toHaveLength(0);
  });
});
