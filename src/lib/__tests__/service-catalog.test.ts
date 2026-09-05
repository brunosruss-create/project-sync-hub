import { describe, it, expect } from "vitest";
import { buildServicesLayer, isCatalogPhotoEligible } from "@/lib/service-catalog";

const consulta = {
  name: "Consulta",
  description: "Avaliação inicial",
  duration_minutes: 60,
  price_cents: 70000,
  price_disclosure_policy: "always" as const,
  kind: "consultation",
};

const implante = {
  name: "Implante capilar",
  description: "Transplante FUE",
  duration_minutes: 480,
  price_cents: 1_500_000,
  price_disclosure_policy: "on_request" as const,
  kind: "service",
};

describe("buildServicesLayer", () => {
  it("não mistura consulta no catálogo de serviços", () => {
    const text = buildServicesLayer([consulta, implante]);
    expect(text).toContain("=== CONSULTAS");
    expect(text).toContain("=== CATÁLOGO OFICIAL DE SERVIÇOS");
    expect(text).toMatch(/Consulta[\s\S]*Implante capilar/);
    expect(text).toContain("NÃO liste consulta como se fosse um item do catálogo");
    expect(text).toContain("sem misturar consulta");
  });

  it("consulta gratuita não vira R$ 0,00", () => {
    const text = buildServicesLayer([
      { ...consulta, price_cents: 0, price_disclosure_policy: "on_request" },
    ]);
    expect(text).toContain("gratuita");
    expect(text).not.toContain("R$ 0,00");
    expect(text).toContain("Não há procedimentos/serviços cadastrados");
  });

  it("item sem tipo continua serviço", () => {
    const text = buildServicesLayer([{ ...implante, kind: undefined }]);
    expect(text).toContain("Implante capilar");
    expect(text).not.toContain("=== CONSULTAS");
  });
});

describe("isCatalogPhotoEligible", () => {
  it("consulta não entra na camada de fotos", () => {
    expect(isCatalogPhotoEligible("consultation")).toBe(false);
    expect(isCatalogPhotoEligible("service")).toBe(true);
    expect(isCatalogPhotoEligible(null)).toBe(true);
  });
});
