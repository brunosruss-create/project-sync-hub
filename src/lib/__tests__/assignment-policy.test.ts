import { describe, expect, it } from "vitest";
import {
  canAssignToPerson,
  canReleaseToAi,
  isReleaseToAi,
  patchOnReopenFromTerminal,
  RESOLVE_CONTACT_PATCH,
  RELEASE_TO_AI_PATCH,
} from "@/lib/assignment-policy";

const MANAGER = "mgr-1";
const AGENT = "agent-1";
const OTHER = "agent-2";

describe("isReleaseToAi", () => {
  it("é release quando não há pessoa nem departamento", () => {
    expect(isReleaseToAi({ agentUserId: null })).toBe(true);
    expect(isReleaseToAi({ agentUserId: null, departmentId: null })).toBe(true);
  });

  it("não é release se escolheu pessoa ou departamento", () => {
    expect(isReleaseToAi({ agentUserId: AGENT })).toBe(false);
    expect(isReleaseToAi({ agentUserId: null, departmentId: "dept-1" })).toBe(false);
  });
});

describe("canAssignToPerson", () => {
  it("só o manager transfere para outra pessoa", () => {
    expect(canAssignToPerson(true)).toBe(true);
    expect(canAssignToPerson(false)).toBe(false);
  });
});

describe("canReleaseToAi", () => {
  it("manager solta qualquer conversa", () => {
    expect(
      canReleaseToAi({
        isManager: true,
        userId: MANAGER,
        currentAssignedAgentId: AGENT,
      }),
    ).toBe(true);
  });

  it("o atendente da conversa solta a própria", () => {
    expect(
      canReleaseToAi({
        isManager: false,
        userId: AGENT,
        currentAssignedAgentId: AGENT,
      }),
    ).toBe(true);
  });

  it("outro agente é recusado", () => {
    expect(
      canReleaseToAi({
        isManager: false,
        userId: OTHER,
        currentAssignedAgentId: AGENT,
      }),
    ).toBe(false);
  });

  it("agente sem conversa atribuída não solta", () => {
    expect(
      canReleaseToAi({
        isManager: false,
        userId: AGENT,
        currentAssignedAgentId: null,
      }),
    ).toBe(false);
  });
});

describe("RESOLVE_CONTACT_PATCH / RELEASE_TO_AI_PATCH", () => {
  it("Resolver zera o atendente", () => {
    expect(RESOLVE_CONTACT_PATCH).toEqual({
      kanban_column: "resolved",
      assigned_agent_id: null,
    });
  });

  it("devolver à IA zera atendente e volta para waiting", () => {
    expect(RELEASE_TO_AI_PATCH).toEqual({
      assigned_agent_id: null,
      kanban_column: "waiting",
    });
  });
});

describe("patchOnReopenFromTerminal", () => {
  it("IA ligada: resolved → waiting e zera atendente preso", () => {
    expect(
      patchOnReopenFromTerminal({
        aiEnabled: true,
        currentAssignedId: AGENT,
        autoAssign: null,
      }),
    ).toEqual({ kanban_column: "waiting", assigned_agent_id: null });
  });

  it("IA desligada sem responsável: aplica o rodízio", () => {
    expect(
      patchOnReopenFromTerminal({
        aiEnabled: false,
        currentAssignedId: null,
        autoAssign: AGENT,
      }),
    ).toEqual({ kanban_column: "waiting", assigned_agent_id: AGENT });
  });

  it("IA desligada com responsável: não troca o atendente", () => {
    expect(
      patchOnReopenFromTerminal({
        aiEnabled: false,
        currentAssignedId: AGENT,
        autoAssign: OTHER,
      }),
    ).toEqual({ kanban_column: "waiting" });
  });
});
