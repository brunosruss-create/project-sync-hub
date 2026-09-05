import { describe, it, expect, vi, beforeEach } from "vitest";

type Result = { data?: unknown; error?: unknown };
const queue = new Map<string, Result[]>();
function take(table: string): Result {
  const arr = queue.get(table) ?? [];
  if (!arr.length) return { data: null, error: null };
  return arr.shift()!;
}
function enqueue(table: string, r: Result) {
  if (!queue.has(table)) queue.set(table, []);
  queue.get(table)!.push(r);
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const self: any = {
        select: () => self,
        eq: () => self,
        maybeSingle: () => Promise.resolve(take(table)),
      };
      return self;
    },
  },
}));

vi.mock("@/lib/workspace.server", () => ({
  resolveWorkspaceOwnerId: async (id: string) => id,
}));

import { assertExclusiveWhatsApp } from "@/lib/workspace-capabilities.server";

describe("assertExclusiveWhatsApp", () => {
  beforeEach(() => queue.clear());

  it("bloqueia QR se o Oficial já está conectado", async () => {
    enqueue("zernio_accounts", { data: { id: "z1" } });
    await expect(assertExclusiveWhatsApp("owner-1", "qr")).rejects.toThrow(/Oficial/);
  });

  it("permite QR se o Oficial está desconectado", async () => {
    enqueue("zernio_accounts", { data: null });
    await expect(assertExclusiveWhatsApp("owner-1", "qr")).resolves.toBeUndefined();
  });

  it("bloqueia Oficial se o QR já está conectado", async () => {
    enqueue("whatsapp_instances", { data: { id: "i1" } });
    await expect(assertExclusiveWhatsApp("owner-1", "cloud")).rejects.toThrow(/QR/);
  });

  it("permite Oficial se o QR está desconectado", async () => {
    enqueue("whatsapp_instances", { data: null });
    await expect(assertExclusiveWhatsApp("owner-1", "cloud")).resolves.toBeUndefined();
  });
});
