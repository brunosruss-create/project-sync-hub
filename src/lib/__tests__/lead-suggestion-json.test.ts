import { describe, it, expect } from "vitest";
import { extractLeadSuggestion, stripProtocolBlocks } from "@/lib/appointment-json";

describe("extractLeadSuggestion (LEAD_JSON)", () => {
  it("tira a sugestão do fim e lê status e motivo", () => {
    const r = extractLeadSuggestion(
      'Fazemos sim! Qual o ano do seu Civic?\nLEAD_JSON:{"suggestion":"qualified","reason":"Civic, couro, pediu preço"}',
    );
    expect(r).toEqual({
      found: true,
      cleanedText: "Fazemos sim! Qual o ano do seu Civic?",
      suggestion: "qualified",
      reason: "Civic, couro, pediu preço",
    });
  });

  it("não leva junto o APPOINTMENT_JSON que vem depois", () => {
    const r = extractLeadSuggestion(
      'Confirmado!\nLEAD_JSON:{"suggestion":"qualified","reason":"agendou"}\nAPPOINTMENT_JSON:{"service_id":"1"}',
    );
    expect(r.cleanedText).toBe('Confirmado!\nAPPOINTMENT_JSON:{"service_id":"1"}');
    expect(r.suggestion).toBe("qualified");
  });

  it("valor inválido ou JSON quebrado: só remove do texto", () => {
    expect(extractLeadSuggestion('Oi LEAD_JSON:{"suggestion":"talvez"}')).toMatchObject({
      found: true,
      cleanedText: "Oi",
      suggestion: null,
    });
    expect(extractLeadSuggestion("Oi LEAD_JSON:{quebrado}").cleanedText).toBe("Oi");
  });

  it("sem marcador: texto intacto", () => {
    expect(extractLeadSuggestion("Olá!")).toEqual({
      found: false,
      cleanedText: "Olá!",
      suggestion: null,
      reason: "",
    });
  });

  it("rede de segurança também limpa LEAD_JSON que sobrar", () => {
    expect(stripProtocolBlocks('Oi\nLEAD_JSON:{"suggestion":"qualified"}')).toBe("Oi");
  });
});
