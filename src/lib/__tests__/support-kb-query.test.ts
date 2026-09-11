import { describe, expect, it } from "vitest";
import { kbSearchQuery } from "@/lib/support-kb.server";

describe("kbSearchQuery", () => {
  it("vira OR e tira stopwords", () => {
    expect(kbSearchQuery("Quanto custa o plano Recepção por mês?")).toBe(
      "plano or Recepção or mês",
    );
  });

  it("mantém termos de FAQ de horário", () => {
    const q = kbSearchQuery(
      "Qual a diferença entre o horário de funcionamento da loja e o horário da secretária de IA?",
    );
    expect(q).toContain("horário");
    expect(q).toContain("loja");
    expect(q).toContain("or");
    expect(q).not.toContain("Qual");
  });
});
