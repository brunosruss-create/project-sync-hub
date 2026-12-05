import { describe, it, expect } from "vitest";
import {
  matchServiceByName,
  normalizeServiceName,
  searchServices,
  serviceMatchesQuery,
} from "@/lib/service-match";
import { renderTemplate } from "@/lib/message-templates";

const svc = (id: string, name: string) => ({ id, name });

describe("normalizeServiceName", () => {
  it("tira acento, maiúscula e pontuação", () => {
    expect(normalizeServiceName("  Revestimento — Couro ECOLÓGICO! ")).toBe(
      "revestimento couro ecologico",
    );
  });
});

describe("matchServiceByName", () => {
  const catalog = [
    svc("1", "Revestimento couro ecologico"),
    svc("2", "Revestimento banco e laterais HRV"),
    svc("3", "Avaliação"),
    svc("4", "Higienização de bancos"),
  ];

  it("acha com acento diferente (caso Nilcar)", () => {
    const m = matchServiceByName(catalog, "Revestimento couro ecológico");
    expect(m).toEqual({ kind: "found", service: catalog[0] });
  });

  it("acha ignorando 'em'/'de' e maiúsculas", () => {
    const m = matchServiceByName(catalog, "revestimento EM couro ecológico");
    expect(m).toEqual({ kind: "found", service: catalog[0] });
  });

  it("acha consulta pelo nome sem acento", () => {
    expect(matchServiceByName(catalog, "avaliacao")).toEqual({
      kind: "found",
      service: catalog[2],
    });
  });

  it("acha quando o nome escrito é parte única do nome do catálogo", () => {
    expect(matchServiceByName(catalog, "higienização")).toEqual({
      kind: "found",
      service: catalog[3],
    });
  });

  it("ambíguo quando o nome bate em mais de um serviço — nunca chuta", () => {
    const m = matchServiceByName(catalog, "revestimento");
    expect(m.kind).toBe("ambiguous");
    if (m.kind === "ambiguous") expect(m.candidates.map((c) => c.id)).toEqual(["1", "2"]);
  });

  it("nada quando não existe", () => {
    expect(matchServiceByName(catalog, "polimento")).toEqual({ kind: "none" });
    expect(matchServiceByName(catalog, "")).toEqual({ kind: "none" });
    expect(matchServiceByName(catalog, null)).toEqual({ kind: "none" });
  });

  it("nome exato ganha de parecidos", () => {
    const c = [svc("a", "Corte"), svc("b", "Corte e barba")];
    expect(matchServiceByName(c, "corte")).toEqual({ kind: "found", service: c[0] });
  });
});

describe("renderTemplate", () => {
  const tpl =
    "Seu agendamento em *{{negocio}}* foi confirmado:\n\n" +
    "*{{data}} às {{hora}}*\n" +
    "{{servico}}\n" +
    "{{profissional}}\n\n" +
    "Até lá! 😊";

  it("some com a linha do profissional quando não há profissional", () => {
    const out = renderTemplate(tpl, {
      negocio: "Nilcar",
      data: "segunda",
      hora: "09:00",
      servico: "Revestimento",
      profissional: "",
    });
    expect(out).toBe(
      "Seu agendamento em *Nilcar* foi confirmado:\n\n*segunda às 09:00*\nRevestimento\n\nAté lá! 😊",
    );
  });

  it("mantém a linha quando há profissional", () => {
    const out = renderTemplate(tpl, {
      negocio: "N",
      data: "d",
      hora: "h",
      servico: "s",
      profissional: "Carla",
    });
    expect(out).toContain("s\nCarla\n\nAté lá");
  });

  it("variável vazia no meio do texto não apaga a linha", () => {
    expect(renderTemplate("Olá {{cliente}}, tudo bem?", { cliente: "" })).toBe("Olá , tudo bem?");
  });
});

describe("searchServices (busca do atendente)", () => {
  const list = [
    { name: "Revestimento couro banco HRV", cat: "Couro e couro ecológico" },
    { name: "Revestimento couro ecologico Civic", cat: "Couro e couro ecológico" },
    { name: "Higienização de bancos", cat: "Limpeza" },
  ];
  const extra = (s: { cat: string }) => [s.cat];

  it("palavras em qualquer ordem, sem acento", () => {
    expect(searchServices(list, "hrv couro", extra).map((s) => s.name)).toEqual([
      "Revestimento couro banco HRV",
    ]);
    expect(searchServices(list, "higieniza", extra).map((s) => s.name)).toEqual([
      "Higienização de bancos",
    ]);
  });

  it("acha pela categoria", () => {
    expect(searchServices(list, "limpeza", extra)).toHaveLength(1);
  });

  it("começo de palavra (digitando aos poucos)", () => {
    expect(searchServices(list, "revest civ", extra).map((s) => s.name)).toEqual([
      "Revestimento couro ecologico Civic",
    ]);
  });

  it("vazio devolve tudo", () => {
    expect(searchServices(list, "  ", extra)).toHaveLength(3);
  });

  it("não acha pedaço do meio da palavra", () => {
    expect(serviceMatchesQuery("Revestimento", "vestim")).toBe(false);
  });
});
