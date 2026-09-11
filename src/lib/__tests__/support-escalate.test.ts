import { describe, expect, it } from "vitest";
import {
  CONFIDENCE_THRESHOLD,
  countUserTurns,
  deveEscalar,
  deveEscalarAposRag,
  MAX_IA_TURNS_BEFORE_ESCALATE,
  pedeHumano,
  type DeveEscalarAposRagInput,
} from "@/lib/support-escalate";

const base = (over: Partial<DeveEscalarAposRagInput> = {}): DeveEscalarAposRagInput => ({
  lastUserText: "O WhatsApp não conecta o QR",
  deveEscalarSugestao: false,
  confianca: 0.9,
  userTurnCount: 1,
  category: "duvida_uso",
  priority: "media",
  bugCritico: false,
  sentimento: "neutro",
  ragHitCount: 0,
  ...over,
});

describe("pedeHumano", () => {
  it("detecta pedido explícito", () => {
    expect(pedeHumano("quero falar com um humano")).toBe(true);
    expect(pedeHumano("Pessoa real, por favor")).toBe(true);
    expect(pedeHumano("me passa um ATENDENTE")).toBe(true);
    expect(pedeHumano("falar com alguém agora")).toBe(true);
  });

  it("ignora conversa normal", () => {
    expect(pedeHumano("como conecto o WhatsApp?")).toBe(false);
    expect(pedeHumano("")).toBe(false);
  });
});

describe("deveEscalar", () => {
  it("não escala no caso feliz", () => {
    expect(deveEscalar(base())).toBe(false);
  });

  it("escala na sugestão da IA", () => {
    expect(deveEscalar(base({ deveEscalarSugestao: true }))).toBe(true);
  });

  it("escala no pedido de humano", () => {
    expect(deveEscalar(base({ lastUserText: "quero um atendente" }))).toBe(true);
  });

  it(`escala com confiança abaixo de ${CONFIDENCE_THRESHOLD}`, () => {
    expect(deveEscalar(base({ confianca: 0.59 }))).toBe(true);
    expect(deveEscalar(base({ confianca: CONFIDENCE_THRESHOLD }))).toBe(false);
  });

  it(`escala depois de mais de ${MAX_IA_TURNS_BEFORE_ESCALATE} turnos do usuário`, () => {
    expect(deveEscalar(base({ userTurnCount: 3 }))).toBe(false);
    expect(deveEscalar(base({ userTurnCount: 4 }))).toBe(true);
  });

  it("não escala FAQ de cobrança só pela categoria", () => {
    expect(deveEscalar(base({ category: "cobranca", confianca: 0.99 }))).toBe(false);
  });

  it("escala cobrança grave pela sugestão da IA", () => {
    expect(
      deveEscalar(base({ category: "cobranca", deveEscalarSugestao: true, confianca: 0.99 })),
    ).toBe(true);
  });

  it("escala bug crítico ou urgente", () => {
    expect(deveEscalar(base({ category: "bug", bugCritico: true }))).toBe(true);
    expect(deveEscalar(base({ category: "bug", priority: "urgente" }))).toBe(true);
    expect(deveEscalar(base({ category: "bug", bugCritico: false, priority: "media" }))).toBe(false);
  });

  it("escala sentimento negativo", () => {
    expect(deveEscalar(base({ sentimento: "negativo" }))).toBe(true);
  });
});

describe("deveEscalarAposRag", () => {
  it("responde FAQ quando há trecho na KB mesmo se a IA sugerir escalar", () => {
    expect(
      deveEscalarAposRag(
        base({ deveEscalarSugestao: true, confianca: 0.9, ragHitCount: 2 }),
      ),
    ).toBe(false);
  });

  it("escala sem RAG se a IA sugerir", () => {
    expect(
      deveEscalarAposRag(base({ deveEscalarSugestao: true, ragHitCount: 0 })),
    ).toBe(true);
  });

  it("ainda escala pedido de humano com RAG", () => {
    expect(
      deveEscalarAposRag(
        base({ lastUserText: "quero um atendente", ragHitCount: 3, confianca: 0.95 }),
      ),
    ).toBe(true);
  });
});

describe("countUserTurns", () => {
  it("conta só mensagens do usuário", () => {
    expect(
      countUserTurns([
        { author_type: "sistema" },
        { author_type: "usuario" },
        { author_type: "ia" },
        { author_type: "usuario" },
      ]),
    ).toBe(2);
  });
});
