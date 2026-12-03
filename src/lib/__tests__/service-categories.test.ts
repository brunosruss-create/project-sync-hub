import { describe, expect, it } from "vitest";
import {
  keywordTokens,
  mapCategoryRow,
  parseSuggestedCategories,
  pickRelevantServices,
  type ServiceCategory,
} from "@/lib/service-categories";
import { buildServicesLayer, type CatalogItem } from "@/lib/service-catalog";

const cats: ServiceCategory[] = [
  {
    id: "bancos",
    name: "Bancos",
    scope: "revestimento de bancos, couro, tecido",
    unlisted_policy: "quote",
    sort_order: 0,
  },
  {
    id: "teto",
    name: "Teto",
    scope: "forro de teto caído ou manchado",
    unlisted_policy: "quote",
    sort_order: 1,
  },
  {
    id: "acess",
    name: "Acessórios",
    scope: "tapetes prontos",
    unlisted_policy: "not_offered",
    sort_order: 2,
  },
];

function svc(name: string, category_id: string | null, description = ""): CatalogItem {
  return {
    name,
    description,
    duration_minutes: 60,
    price_cents: 0,
    price_disclosure_policy: "never",
    kind: "service",
    category_id,
  };
}

const big: CatalogItem[] = [
  svc("Revestimento banco dianteiro couro", "bancos"),
  svc("Conserto de faixa de banco", "bancos", "troca de faixa rasgada"),
  svc("Troca de forro de teto", "teto"),
  ...Array.from({ length: 40 }, (_, i) => svc(`Tapete modelo ${i}`, "acess")),
];

describe("categorias de serviço", () => {
  it("tokens ignoram acento, stopwords e números", () => {
    expect(keywordTokens("Quero um orçamento do BANCO rasgado, 2015")).toEqual([
      "banco",
      "rasgado",
    ]);
  });

  it("escolhe os serviços ligados à conversa (plural/singular, descrição, categoria)", () => {
    const picked = pickRelevantServices(big, cats, "meus bancos estão rasgados").map((s) => s.name);
    expect(picked[0]).toBe("Conserto de faixa de banco");
    expect(picked).toContain("Revestimento banco dianteiro couro");
    expect(picked.some((n) => n.startsWith("Tapete"))).toBe(false);
  });

  it("conversa sem palavra útil não puxa nada", () => {
    expect(pickRelevantServices(big, cats, "oi, bom dia")).toEqual([]);
  });

  it("mapeia linhas e sugestões com defaults seguros", () => {
    expect(mapCategoryRow({ id: 1, name: " X ", unlisted_policy: "zzz" }).unlisted_policy).toBe(
      "not_offered",
    );
    expect(
      parseSuggestedCategories([{ name: "A", unlisted_policy: "quote" }, { scope: "sem nome" }, 3]),
    ).toEqual([{ name: "A", scope: "", unlisted_policy: "quote" }]);
  });
});

describe("prompt do catálogo com categorias", () => {
  it("catálogo grande: lista categorias, só os serviços relevantes e regra de orçamento", () => {
    const text = buildServicesLayer(big, "brl", "pt", {
      categories: cats,
      conversationText: "o teto caiu",
    });
    expect(text).toContain("=== CATEGORIAS DE SERVIÇO");
    expect(text).toContain("- Bancos [SOB MEDIDA]");
    expect(text).toContain("- Acessórios — tapetes prontos");
    expect(text).toContain("Troca de forro de teto");
    expect(text).not.toContain("Tapete modelo 3");
    expect(text).toContain("de 43 no total");
    expect(text).toContain("responda com as CATEGORIAS");
    expect(text).toContain('NÃO diga que "é sob orçamento"');
    expect(text).toContain("HANDOFF_JSON:");
    expect(text).toContain("NÃO diga que não fazemos");
    // serviço sem preço em categoria sob medida não vira "valores com atendente"
    expect(text).toContain("Valor: sob medida");
    expect(text).not.toContain("passados por um atendente");
  });

  it("catálogo pequeno com categorias: lista tudo agrupado e nega o que não consta", () => {
    const small = big.slice(0, 3);
    const text = buildServicesLayer(small, "brl", "pt", {
      categories: [{ ...cats[2], id: "bancos" }],
    });
    expect(text).toContain("[Categoria: Acessórios]");
    expect(text).toContain("Troca de forro de teto");
    expect(text).toContain("não consta no catálogo");
    expect(text).not.toContain("SOB MEDIDA]");
  });

  it("catálogo grande sem categorias: manda só o trecho e não nega serviço", () => {
    const text = buildServicesLayer(big, "brl", "pt", { conversationText: "faixa do banco" });
    expect(text).toContain("TRECHO RELACIONADO À CONVERSA");
    expect(text).toContain("Conserto de faixa de banco");
    expect(text).not.toContain("Tapete modelo 1");
    expect(text).toContain("NÃO diga que não fazemos");
  });

  it("sem categorias e catálogo pequeno: comportamento antigo", () => {
    const text = buildServicesLayer(big.slice(0, 2));
    expect(text).toContain("CATÁLOGO OFICIAL DE SERVIÇOS (FONTE ÚNICA DE VERDADE)");
    expect(text).not.toContain("CATEGORIAS");
  });
});
