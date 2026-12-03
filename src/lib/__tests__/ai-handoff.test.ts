import { describe, expect, it } from "vitest";
import {
  HANDOFF_MARKER,
  buildHandoffLayer,
  countAiStreak,
  handoffMaxMessages,
  handoffNoteText,
  isLastAiTurn,
  parseHandoff,
  parseHandoffMode,
} from "@/lib/ai-handoff";

describe("modo coleta", () => {
  it("só liga com 'collect'", () => {
    expect(parseHandoffMode("collect")).toBe("collect");
    expect(parseHandoffMode(null)).toBe("off");
    expect(parseHandoffMode("qualquer")).toBe("off");
  });
  it("teto entre 2 e 20 (padrão 4)", () => {
    expect(handoffMaxMessages(undefined)).toBe(4);
    expect(handoffMaxMessages(1)).toBe(2);
    expect(handoffMaxMessages(50)).toBe(20);
    expect(handoffMaxMessages(5)).toBe(5);
  });
});

describe("sequência da IA", () => {
  it("conta mensagens da IA até achar uma pessoa", () => {
    expect(
      countAiStreak([{ is_ai: true }, { is_ai: true }, { is_ai: false }, { is_ai: true }]),
    ).toBe(2);
    expect(countAiStreak([{ is_ai: false }, { is_ai: true }])).toBe(0);
    expect(countAiStreak([])).toBe(0);
  });
  it("última mensagem quando a próxima atinge o teto", () => {
    expect(isLastAiTurn(2, 4)).toBe(false);
    expect(isLastAiTurn(3, 4)).toBe(true);
    expect(isLastAiTurn(9, 4)).toBe(true);
  });
  it("prompt avisa a última mensagem", () => {
    expect(buildHandoffLayer({ maxMessages: 4, aiStreak: 1 })).not.toContain("ÚLTIMA MENSAGEM");
    expect(buildHandoffLayer({ maxMessages: 4, aiStreak: 3 })).toContain("ÚLTIMA MENSAGEM");
  });
});

describe("marcador HANDOFF_JSON", () => {
  it("extrai o resumo e esconde o bloco do cliente", () => {
    const r = parseHandoff(
      `Perfeito! Um atendente já continua com você por aqui.\n${HANDOFF_MARKER}{"summary":"Gol 2015, teto caído, mandou foto"}`,
    );
    expect(r.found).toBe(true);
    expect(r.summary).toBe("Gol 2015, teto caído, mandou foto");
    expect(r.cleanedText).toBe("Perfeito! Um atendente já continua com você por aqui.");
  });
  it("JSON quebrado: ainda esconde o bloco", () => {
    const r = parseHandoff(`Já passo para a equipe.\n${HANDOFF_MARKER}{"summary": "sem fechar`);
    expect(r.found).toBe(true);
    expect(r.summary).toBe("");
    expect(r.cleanedText).toBe("Já passo para a equipe.");
  });
  it("sem marcador não mexe no texto", () => {
    expect(parseHandoff("Qual o modelo do carro?")).toEqual({
      found: false,
      summary: "",
      cleanedText: "Qual o modelo do carro?",
    });
  });
  it("nota interna tem cabeçalho e cai para aviso sem resumo", () => {
    expect(handoffNoteText("Palio 2012", false)).toContain("Palio 2012");
    expect(handoffNoteText("", true)).toContain("limite");
  });
});
