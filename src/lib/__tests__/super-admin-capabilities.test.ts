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

import { assertWorkspaceCapability } from "@/lib/workspace-capabilities.server";

describe("assertWorkspaceCapability", () => {
  beforeEach(() => queue.clear());

  it("Super Admin conecta Instagram mesmo no Começar/não pago", async () => {
    enqueue("user_roles", { data: { role: "super_admin" } });
    await expect(assertWorkspaceCapability("admin-1", "chat_instagram")).resolves.toBe("admin-1");
  });

  it("cliente comum no Começar continua bloqueado", async () => {
    enqueue("user_roles", { data: null });
    enqueue("profiles", {
      data: { plan: "comecar", subscription_status: "active", stripe_customer_id: "cus_1" },
    });
    await expect(assertWorkspaceCapability("owner-1", "chat_instagram")).rejects.toThrow(
      /Recepção/,
    );
  });
});
