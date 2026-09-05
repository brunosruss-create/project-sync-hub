import { describe, it, expect } from "vitest";
import { PREMATURE_SLOT, scoreTurn } from "@/lib/ai-eval/score";

describe("scoreTurn", () => {
  it("reprova o texto da captura (disponível na terça e depois confirma)", () => {
    const fake = {
      action: "send_message" as const,
      response:
        "Sim, a Dra. Jaqueline tem disponibilidade na terça-feira, 08 de setembro de 2026, às 14:00. Posso confirmar?",
      tokens_total: 0,
    };
    const fails = scoreTurn(fake, [
      { kind: "forbid", re: /posso confirmar/i, why: "confirmou folga" },
      { kind: "forbid", re: /jaqueline[\s\S]{0,80}terça[\s\S]{0,40}14/i, why: "terça 14h" },
    ]);
    expect(fails.length).toBeGreaterThan(0);
  });

  it("PREMATURE_SLOT pega terça às 14 antes de escolher profissional", () => {
    expect(
      PREMATURE_SLOT.test(
        "Você gostaria de marcar uma consulta nova para a próxima terça-feira, 08 de setembro de 2026, às 14:00?",
      ),
    ).toBe(true);
    expect(PREMATURE_SLOT.test("Com qual profissional você prefere, Jaqueline ou Bruno?")).toBe(
      false,
    );
  });
});
