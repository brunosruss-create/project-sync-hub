import { describe, it, expect } from "vitest";
import {
  isOptOut,
  delayHoursForAttempt,
  toneLine,
  toHoursArray,
  clampInt,
  nextAllowedSendTime,
  followupDecision,
  maxAttemptsForLead,
  parseLeadStatus,
  shouldSkipLightAttempt,
  followupSendHours,
  DISABLED_CONFIG,
  DEFAULT_INTERVALS_HOURS,
  type FollowupConfig,
} from "@/lib/lead-followup-policy";

const cfg = (over: Partial<FollowupConfig> = {}): FollowupConfig => ({
  ...DISABLED_CONFIG,
  enabled: true,
  ...over,
});

describe("isOptOut", () => {
  const kws = DISABLED_CONFIG.optoutKeywords;
  it("detecta pedidos de parar", () => {
    expect(isOptOut("por favor PARE de mandar", kws)).toBe(true);
    expect(isOptOut("Não quero mais receber", kws)).toBe(true);
    expect(isOptOut("stop", kws)).toBe(true);
  });
  it("ignora mensagem normal", () => {
    expect(isOptOut("quero agendar amanhã", kws)).toBe(false);
    expect(isOptOut("", kws)).toBe(false);
    expect(isOptOut(null, kws)).toBe(false);
  });
});

describe("delayHoursForAttempt", () => {
  it("usa firstDelayHours na 1ª tentativa (attemptsMade=0)", () => {
    expect(delayHoursForAttempt(cfg(), 0, 4)).toBe(4);
    expect(delayHoursForAttempt(cfg(), 0, 0)).toBe(0);
  });
  it("usa os intervalos da 2ª tentativa em diante", () => {
    const c = cfg({ intervalsHours: [24, 72, 168] });
    expect(delayHoursForAttempt(c, 1, 4)).toBe(24); // tentativa 2
    expect(delayHoursForAttempt(c, 2, 4)).toBe(72); // tentativa 3
  });
  it("repete o último intervalo quando acabam", () => {
    const c = cfg({ intervalsHours: [24] });
    expect(delayHoursForAttempt(c, 3, 4)).toBe(24);
  });
});

describe("toneLine", () => {
  it("escala o tom: leve → valor → última chamada", () => {
    expect(toneLine(1, 3).toLowerCase()).toContain("leve");
    expect(toneLine(2, 3).toLowerCase()).toContain("valor");
    expect(toneLine(3, 3).toLowerCase()).toContain("última");
  });
  it("com 1 tentativa não vira breakup", () => {
    expect(toneLine(1, 1).toLowerCase()).toContain("leve");
  });
});

describe("toHoursArray / clampInt", () => {
  it("cai no default quando não é array válido", () => {
    expect(toHoursArray(null)).toEqual(DEFAULT_INTERVALS_HOURS);
    expect(toHoursArray([])).toEqual(DEFAULT_INTERVALS_HOURS);
    expect(toHoursArray(["x", -3, 0])).toEqual(DEFAULT_INTERVALS_HOURS);
  });
  it("filtra e limita valores", () => {
    expect(toHoursArray([1, 2, 999])).toEqual([1, 2, 336]);
  });
  it("clampInt respeita limites", () => {
    expect(clampInt(10, 1, 5, 3)).toBe(5);
    expect(clampInt(0, 1, 5, 3)).toBe(1);
    expect(clampInt("abc", 1, 5, 3)).toBe(3);
  });
});

describe("nextAllowedSendTime", () => {
  const tz = "America/Sao_Paulo";
  // Seg-Sex 09:00-18:00
  const hours = {
    mon: { active: true, start: "09:00", end: "18:00" },
    tue: { active: true, start: "09:00", end: "18:00" },
    wed: { active: true, start: "09:00", end: "18:00" },
    thu: { active: true, start: "09:00", end: "18:00" },
    fri: { active: true, start: "09:00", end: "18:00" },
    sat: { active: false, start: "09:00", end: "18:00" },
    sun: { active: false, start: "09:00", end: "18:00" },
  };

  it("não mexe quando respect=false", () => {
    const at = new Date("2026-09-08T03:00:00-03:00"); // 3h da manhã, terça
    expect(nextAllowedSendTime(hours, tz, at, false)).toBe(at);
  });

  it("não mexe quando não há horário configurado", () => {
    const at = new Date("2026-09-08T03:00:00-03:00");
    expect(nextAllowedSendTime(null, tz, at, true)).toBe(at);
  });

  it("empurra madrugada para o horário de abertura do mesmo dia", () => {
    const at = new Date("2026-09-08T03:00:00-03:00"); // terça 03:00 BRT
    const out = nextAllowedSendTime(hours, tz, at, true);
    // Deve cair dentro de 09:00-18:00 BRT da terça.
    const hourBRT = Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        hour: "2-digit",
        hour12: false,
      }).format(out),
    );
    expect(hourBRT).toBeGreaterThanOrEqual(9);
    expect(hourBRT).toBeLessThan(18);
    expect(out.getTime()).toBeGreaterThanOrEqual(at.getTime());
  });

  it("mantém horário que já está dentro da janela", () => {
    const at = new Date("2026-09-08T14:00:00-03:00"); // terça 14:00 BRT
    expect(nextAllowedSendTime(hours, tz, at, true).getTime()).toBe(at.getTime());
  });

  it("pula fim de semana fechado para a próxima abertura", () => {
    const at = new Date("2026-09-12T10:00:00-03:00"); // sábado (fechado)
    const out = nextAllowedSendTime(hours, tz, at, true);
    const wd = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(out);
    expect(["Mon"]).toContain(wd); // segunda
  });
});

describe("followupDecision", () => {
  const now = new Date("2026-12-05T18:00:00Z");
  const base = { assignedAgentId: null, kanbanColumn: "in_progress", appointments: [] };

  it("libera contato sem agendamento e sem humano", () => {
    expect(followupDecision(base, now)).toEqual({ kind: "auto" });
  });

  it("bloqueia quem tem agendamento futuro ativo", () => {
    const st = {
      ...base,
      appointments: [
        { starts_at: "2026-12-07T12:00:00Z", ends_at: "2026-12-07T12:30:00Z", status: "scheduled" },
      ],
    };
    expect(followupDecision(st, now)).toEqual({ kind: "blocked", reason: "upcoming_appointment" });
  });

  it("bloqueia agendamento em andamento (ends_at ainda no futuro)", () => {
    const st = {
      ...base,
      appointments: [
        {
          starts_at: "2026-12-05T17:30:00Z",
          ends_at: "2026-12-05T18:30:00Z",
          status: "in_progress",
        },
      ],
    };
    expect(followupDecision(st, now)).toEqual({ kind: "blocked", reason: "upcoming_appointment" });
  });

  it("ignora agendamento cancelado, concluído ou já passado", () => {
    const st = {
      ...base,
      appointments: [
        { starts_at: "2026-12-07T12:00:00Z", status: "cancelled" },
        { starts_at: "2026-12-07T12:00:00Z", status: "completed" },
        { starts_at: "2026-12-04T12:00:00Z", ends_at: "2026-12-04T12:30:00Z", status: "scheduled" },
      ],
    };
    expect(followupDecision(st, now)).toEqual({ kind: "auto" });
  });

  it("aguardando humano (fila) fica bloqueado, mesmo com responsável", () => {
    const blocked = { kind: "blocked", reason: "human_queue" };
    expect(followupDecision({ ...base, kanbanColumn: "waiting_human" }, now)).toEqual(blocked);
    expect(
      followupDecision({ ...base, kanbanColumn: "waiting_human", assignedAgentId: "a1" }, now),
    ).toEqual(blocked);
  });

  it("com atendente responsável vira assistido (IA sugere, atendente envia)", () => {
    expect(followupDecision({ ...base, assignedAgentId: "agent-1" }, now)).toEqual({
      kind: "assisted",
    });
  });

  it("agendamento futuro ganha de responsável", () => {
    const st = {
      ...base,
      assignedAgentId: "agent-1",
      appointments: [{ starts_at: "2026-12-07T12:00:00Z", status: "confirmed" }],
    };
    expect(followupDecision(st, now)).toEqual({ kind: "blocked", reason: "upcoming_appointment" });
  });
});

describe("followupSendHours", () => {
  const biz = { mon: { active: true, ranges: [{ start: "08:00", end: "18:00" }] } };
  const ai = { mon: { active: true, ranges: [{ start: "00:00", end: "23:59" }] } };

  it("prefere o horário do negócio ao da IA", () => {
    expect(followupSendHours(biz, ai)).toBe(biz);
  });
  it("cai no horário da IA quando o negócio não tem horário", () => {
    expect(followupSendHours(null, ai)).toBe(ai);
    expect(followupSendHours({}, ai)).toBe(ai);
  });
  it("com horário do negócio, 21:27 de sexta vai para 08:00 de sábado", () => {
    const bizWeek = {
      fri: { active: true, ranges: [{ start: "08:00", end: "18:00" }] },
      sat: { active: true, ranges: [{ start: "08:00", end: "12:00" }] },
    };
    const from = new Date("2026-12-05T00:27:00Z"); // sex 04/12 21:27 em São Paulo
    const out = nextAllowedSendTime(
      followupSendHours(bizWeek, ai),
      "America/Sao_Paulo",
      from,
      true,
    );
    expect(out.toISOString()).toBe("2026-12-05T11:27:00.000Z"); // sáb 08:27 (passo de 30 min)
  });
});

describe("qualificação do lead × follow-up", () => {
  const now = new Date("2026-12-07T12:00:00Z");
  const base = { assignedAgentId: null, kanbanColumn: "in_progress", appointments: [] };

  it("desqualificado não recebe follow-up", () => {
    expect(followupDecision({ ...base, leadStatus: "disqualified" }, now)).toEqual({
      kind: "blocked",
      reason: "disqualified",
    });
  });

  it("pedido para parar bloqueia qualquer gatilho, inclusive no-show", () => {
    const st = { ...base, leadStatus: "qualified" as const, optedOut: true };
    expect(followupDecision(st, now, "ghosted")).toEqual({ kind: "blocked", reason: "opted_out" });
    expect(followupDecision(st, now, "no_show")).toEqual({ kind: "blocked", reason: "opted_out" });
  });

  it("cliente não recebe follow-up de venda, mas recebe o de falta (no-show)", () => {
    const st = { ...base, leadStatus: "customer" as const };
    expect(followupDecision(st, now, "ghosted")).toEqual({ kind: "blocked", reason: "customer" });
    expect(followupDecision(st, now, "no_show")).toEqual({ kind: "auto" });
  });

  it("novo e qualificado seguem (auto)", () => {
    expect(followupDecision({ ...base, leadStatus: "new" }, now)).toEqual({ kind: "auto" });
    expect(followupDecision({ ...base, leadStatus: "qualified" }, now)).toEqual({ kind: "auto" });
  });

  it("tentativas: qualificado = cadência; novo = 1; no-show = cadência", () => {
    expect(maxAttemptsForLead("qualified", 3)).toBe(3);
    expect(maxAttemptsForLead("new", 3)).toBe(1);
    expect(maxAttemptsForLead(undefined, 3)).toBe(1);
    expect(maxAttemptsForLead("new", 3, "no_show")).toBe(3);
  });

  it("IA só pula a tentativa leve de lead NOVO em caso óbvio", () => {
    expect(shouldSkipLightAttempt("new", { junk: true })).toBe(true);
    expect(shouldSkipLightAttempt("new", { junk: false })).toBe(false);
    // vendedor qualificou → a IA nunca barra
    expect(shouldSkipLightAttempt("qualified", { junk: true })).toBe(false);
  });

  it("parseLeadStatus: desconhecido vira novo", () => {
    expect(parseLeadStatus("qualified")).toBe("qualified");
    expect(parseLeadStatus("xyz")).toBe("new");
    expect(parseLeadStatus(null)).toBe("new");
  });
});
