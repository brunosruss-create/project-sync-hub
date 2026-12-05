import { describe, it, expect, beforeEach, vi } from "vitest";
import { canMoveToScheduledOnBooking, nextColumnOnOutbound } from "@/lib/kanban-policy";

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
    gte: () => self,
    not: () => self,
    is: () => self,
    limit: () => self,
    maybeSingle: () => Promise.resolve(queue.shift() ?? { data: null }),
    then: (resolve: (v: Result) => unknown) =>
      Promise.resolve(queue.shift() ?? { data: null, error: null }).then(resolve),
  };
  return self;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: () => builder() },
}));

import {
  advanceKanbanOnOutbound,
  moveContactToScheduled,
  patchContactKanban,
  releaseKanbanIfNoActiveAppointment,
} from "@/lib/kanban-contact.server";

describe("nextColumnOnOutbound", () => {
  it("tira de Aguardando para Em Atendimento (IA ou humano)", () => {
    expect(nextColumnOnOutbound("waiting", "ai")).toBe("in_progress");
    expect(nextColumnOnOutbound("waiting", "human")).toBe("in_progress");
  });

  it("fila humana só sai quando o humano responde", () => {
    expect(nextColumnOnOutbound("waiting_human", "ai")).toBeNull();
    expect(nextColumnOnOutbound("waiting_human", "human")).toBe("in_progress");
  });

  it("não pisa em agenda, follow-up nem terminal", () => {
    expect(nextColumnOnOutbound("scheduled", "ai")).toBeNull();
    expect(nextColumnOnOutbound("scheduled", "human")).toBeNull();
    expect(nextColumnOnOutbound("urgent", "ai")).toBeNull();
    expect(nextColumnOnOutbound("resolved", "human")).toBeNull();
    expect(nextColumnOnOutbound("archived", "ai")).toBeNull();
  });
});

describe("canMoveToScheduledOnBooking", () => {
  it("sai de resolved para scheduled; archived não", () => {
    expect(canMoveToScheduledOnBooking("resolved")).toBe(true);
    expect(canMoveToScheduledOnBooking("waiting")).toBe(true);
    expect(canMoveToScheduledOnBooking("in_progress")).toBe(true);
    expect(canMoveToScheduledOnBooking("archived")).toBe(false);
  });
});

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

describe("moveContactToScheduled", () => {
  beforeEach(() => {
    queue.length = 0;
    updates.length = 0;
  });

  it("booking pode sair de resolved para scheduled", async () => {
    queue.push({ data: { kanban_column: "resolved" } });
    await moveContactToScheduled("c1");
    expect(updates[0]).toEqual({ kanban_column: "scheduled" });
  });

  it("archived não volta para scheduled", async () => {
    queue.push({ data: { kanban_column: "archived" } });
    await moveContactToScheduled("c1");
    expect(updates).toHaveLength(0);
  });
});

describe("advanceKanbanOnOutbound", () => {
  beforeEach(() => {
    queue.length = 0;
    updates.length = 0;
  });

  it("waiting + outbound → in_progress", async () => {
    queue.push({ data: { kanban_column: "waiting" } });
    await advanceKanbanOnOutbound("c1", "ai", { last_message: "oi" });
    expect(updates[0]).toEqual({ last_message: "oi", kanban_column: "in_progress" });
  });

  it("scheduled não é sobrescrito pela resposta da IA", async () => {
    queue.push({ data: { kanban_column: "scheduled" } });
    await advanceKanbanOnOutbound("c1", "ai", { last_message: "Pronto, agendado!" });
    expect(updates[0]).toEqual({ last_message: "Pronto, agendado!" });
  });

  it("waiting_human + IA não sai da fila", async () => {
    queue.push({ data: { kanban_column: "waiting_human" } });
    await advanceKanbanOnOutbound("c1", "ai", { last_message: "ok" });
    expect(updates[0]).toEqual({ last_message: "ok" });
  });

  it("waiting_human + humano → in_progress", async () => {
    queue.push({ data: { kanban_column: "waiting_human" } });
    await advanceKanbanOnOutbound("c1", "human");
    expect(updates[0]).toEqual({ kanban_column: "in_progress" });
  });
});

describe("releaseKanbanIfNoActiveAppointment", () => {
  beforeEach(() => {
    queue.length = 0;
    updates.length = 0;
  });

  it("sem horário ativo volta para in_progress", async () => {
    queue.push({ data: [] });
    queue.push({ data: { kanban_column: "scheduled" } });
    await releaseKanbanIfNoActiveAppointment("owner", "c1");
    expect(updates[0]).toEqual({ kanban_column: "in_progress" });
  });

  it("com horário ativo não mexe", async () => {
    queue.push({ data: [{ id: "a1" }] });
    await releaseKanbanIfNoActiveAppointment("owner", "c1");
    expect(updates).toHaveLength(0);
  });
});

describe("claimConversationForHuman (quem responde assume)", () => {
  beforeEach(() => {
    queue.length = 0;
    updates.length = 0;
  });

  it("atendente que responde vira responsável", async () => {
    const { claimConversationForHuman } = await import("@/lib/kanban-contact.server");
    await claimConversationForHuman("c1", "agent-1");
    expect(updates).toContainEqual({ assigned_agent_id: "agent-1" });
  });

  it("sem usuário (IA) não mexe", async () => {
    const { claimConversationForHuman } = await import("@/lib/kanban-contact.server");
    await claimConversationForHuman("c1", null);
    expect(updates).toEqual([]);
  });

  it("advanceKanbanOnOutbound humano com usuário assume e só IA não", async () => {
    queue.push({ data: { kanban_column: "waiting_human" } });
    await advanceKanbanOnOutbound("c1", "human", {}, "agent-2");
    expect(updates).toContainEqual({ assigned_agent_id: "agent-2" });
    updates.length = 0;
    queue.push({ data: { kanban_column: "waiting" } });
    await advanceKanbanOnOutbound("c1", "ai");
    expect(updates).not.toContainEqual(
      expect.objectContaining({ assigned_agent_id: expect.anything() }),
    );
  });
});
