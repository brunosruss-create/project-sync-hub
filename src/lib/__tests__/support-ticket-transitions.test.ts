import { describe, expect, it } from "vitest";
import {
  assertCanTransition,
  canTransition,
  canUserTransition,
  isTerminalStatus,
  OPEN_FOR_USER_REPLY,
  slaDeadlineFrom,
  SLA_HOURS,
  SUPPORT_TICKET_TRANSITIONS,
  systemMessageForTransition,
  type SupportTicketStatus,
} from "@/lib/support-ticket-transitions";

describe("canTransition", () => {
  it("aberto só vai para em_atendimento_ia", () => {
    expect(canTransition("aberto", "em_atendimento_ia")).toBe(true);
    expect(canTransition("aberto", "resolvido")).toBe(false);
    expect(canTransition("aberto", "escalado")).toBe(false);
  });

  it("IA escala ou resolve", () => {
    expect(canTransition("em_atendimento_ia", "escalado")).toBe(true);
    expect(canTransition("em_atendimento_ia", "resolvido")).toBe(true);
    expect(canTransition("em_atendimento_ia", "em_atendimento_humano")).toBe(false);
  });

  it("escalado só é assumido por humano", () => {
    expect(canTransition("escalado", "em_atendimento_humano")).toBe(true);
    expect(canTransition("escalado", "resolvido")).toBe(false);
  });

  it("humano espera o cliente ou resolve", () => {
    expect(canTransition("em_atendimento_humano", "aguardando_usuario")).toBe(true);
    expect(canTransition("em_atendimento_humano", "resolvido")).toBe(true);
    expect(canTransition("em_atendimento_humano", "fechado")).toBe(false);
  });

  it("resposta do cliente retoma o humano", () => {
    expect(canTransition("aguardando_usuario", "em_atendimento_humano")).toBe(true);
    expect(canTransition("aguardando_usuario", "resolvido")).toBe(true);
  });

  it("resolvido fecha ou reabre; fechado só reabre", () => {
    expect(canTransition("resolvido", "fechado")).toBe(true);
    expect(canTransition("resolvido", "reaberto")).toBe(true);
    expect(canTransition("fechado", "reaberto")).toBe(true);
    expect(canTransition("fechado", "em_atendimento_ia")).toBe(false);
  });

  it("reaberto volta para IA, fila ou humano", () => {
    expect(canTransition("reaberto", "em_atendimento_ia")).toBe(true);
    expect(canTransition("reaberto", "escalado")).toBe(true);
    expect(canTransition("reaberto", "em_atendimento_humano")).toBe(true);
    expect(canTransition("reaberto", "resolvido")).toBe(false);
  });

  it("não há auto-transição para o mesmo status", () => {
    for (const from of Object.keys(SUPPORT_TICKET_TRANSITIONS) as SupportTicketStatus[]) {
      expect(canTransition(from, from)).toBe(false);
    }
  });

  it("toda transição válida tem mensagem de sistema", () => {
    for (const [from, tos] of Object.entries(SUPPORT_TICKET_TRANSITIONS) as [
      SupportTicketStatus,
      readonly SupportTicketStatus[],
    ][]) {
      for (const to of tos) {
        expect(systemMessageForTransition(from, to).length).toBeGreaterThan(0);
      }
    }
  });
});

describe("canUserTransition", () => {
  it("cliente confirma que a IA resolveu", () => {
    expect(canUserTransition("em_atendimento_ia", "resolvido")).toBe(true);
  });

  it("cliente reabre resolvido ou fechado", () => {
    expect(canUserTransition("resolvido", "reaberto")).toBe(true);
    expect(canUserTransition("fechado", "reaberto")).toBe(true);
  });

  it("cliente não assume nem escala", () => {
    expect(canUserTransition("em_atendimento_ia", "escalado")).toBe(false);
    expect(canUserTransition("escalado", "em_atendimento_humano")).toBe(false);
    expect(canUserTransition("resolvido", "fechado")).toBe(false);
  });
});

describe("systemMessageForTransition", () => {
  it("explica o handoff para humano", () => {
    expect(systemMessageForTransition("em_atendimento_ia", "escalado")).toBe(
      "Ticket escalado para atendimento humano.",
    );
  });

  it("explica a abertura com a assistente", () => {
    expect(systemMessageForTransition("aberto", "em_atendimento_ia")).toMatch(
      /assistente do ChatZen/,
    );
  });

  it("recusa transição inválida", () => {
    expect(() => systemMessageForTransition("aberto", "resolvido")).toThrow(/inválida/);
    expect(() => assertCanTransition("fechado", "resolvido")).toThrow(/inválida/);
  });
});

describe("slaDeadlineFrom", () => {
  it("urgente é mais curto que baixa", () => {
    const now = new Date("2026-09-11T12:00:00Z");
    const urgent = slaDeadlineFrom("urgente", now).getTime() - now.getTime();
    const low = slaDeadlineFrom("baixa", now).getTime() - now.getTime();
    expect(urgent).toBe(SLA_HOURS.urgente * 3_600_000);
    expect(low).toBe(SLA_HOURS.baixa * 3_600_000);
    expect(urgent).toBeLessThan(low);
  });
});

describe("helpers de status", () => {
  it("resolvido e fechado são terminais", () => {
    expect(isTerminalStatus("resolvido")).toBe(true);
    expect(isTerminalStatus("fechado")).toBe(true);
    expect(isTerminalStatus("em_atendimento_ia")).toBe(false);
  });

  it("cliente pode responder nos status abertos", () => {
    expect(OPEN_FOR_USER_REPLY.has("em_atendimento_ia")).toBe(true);
    expect(OPEN_FOR_USER_REPLY.has("resolvido")).toBe(false);
    expect(OPEN_FOR_USER_REPLY.has("fechado")).toBe(false);
  });
});
