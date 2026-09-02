import { describe, it, expect, beforeEach, vi } from "vitest";

type Result = { data?: unknown; error?: unknown };
const queue: Result[] = [];
const updates: unknown[] = [];

function builder() {
  const self: any = {
    select: () => self,
    update: (p: unknown) => {
      updates.push(p);
      return self;
    },
    eq: () => self,
    maybeSingle: () => Promise.resolve(queue.shift() ?? { data: null }),
    then: (resolve: (v: Result) => unknown) => Promise.resolve({ data: null, error: null }).then(resolve),
  };
  return self;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: () => builder() },
}));

import { patchContactKanban } from "@/lib/kanban-contact.server";

describe("patchContactKanban", () => {
  beforeEach(() => {
    queue.length = 0;
    updates.length = 0;
  });

  it("não sobrescreve resolved", async () => {
    queue.push({ data: { kanban_column: "resolved" } });
    await patchContactKanban("c1", { kanban_column: "in_progress", last_message: "oi" });
    expect(updates[0]).toEqual({ last_message: "oi" });
  });

  it("grava scheduled quando o card está em waiting", async () => {
    queue.push({ data: { kanban_column: "waiting" } });
    await patchContactKanban("c1", { kanban_column: "scheduled" });
    expect(updates[0]).toEqual({ kanban_column: "scheduled" });
  });

  it("não sobrescreve archived", async () => {
    queue.push({ data: { kanban_column: "archived" } });
    await patchContactKanban("c1", { kanban_column: "scheduled" });
    expect(updates).toHaveLength(0);
  });
});
