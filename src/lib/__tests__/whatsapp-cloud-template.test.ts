import { describe, expect, it } from "vitest";
import {
  bodyComponentForMeta,
  exampleValuesForMetaBody,
  metaBodyVariableIssue,
  slugTemplateName,
  toZernioTemplateComponents,
  translateMetaTemplateError,
} from "../whatsapp-cloud-template";

describe("slugTemplateName", () => {
  it("normaliza acento e espaço", () => {
    expect(slugTemplateName(" Confirmação Horário ")).toBe("confirma_o_hor_rio");
  });

  it("mantém underscore", () => {
    expect(slugTemplateName("confirmacao_horario")).toBe("confirmacao_horario");
  });
});

describe("toZernioTemplateComponents", () => {
  it("converte BODY da Meta para o discriminator body da Zernio", () => {
    const all = toZernioTemplateComponents([
      { type: "BODY", text: "Oi {{1}} sim" },
      { type: "HEADER", format: "TEXT", text: "Título" },
      {
        type: "BUTTONS",
        buttons: [{ type: "QUICK_REPLY", text: "Sim" }],
      },
    ]);
    expect(all.map((x) => x.type)).toEqual(["body", "header", "buttons"]);
    expect(all[1].format).toBe("text");
    expect((all[2].buttons as Array<{ type: string }>)[0].type).toBe("quick_reply");
  });
});

describe("metaBodyVariableIssue", () => {
  it("recusa o texto padrão antigo que termina em {{2}}.", () => {
    const issue = metaBodyVariableIssue(
      "Olá {{1}}, seu horário está confirmado para {{2}}.",
    );
    expect(issue).toMatch(/fim do texto/);
  });

  it("aceita palavra depois da última variável", () => {
    expect(
      metaBodyVariableIssue("Olá {{1}}, seu horário está confirmado para {{2}}. Até breve!"),
    ).toBeNull();
  });

  it("recusa variável no começo", () => {
    expect(metaBodyVariableIssue("{{1}}, seu horário está ok.")).toMatch(/começo/);
  });
});

describe("bodyComponentForMeta", () => {
  it("inclui exemplos das variáveis para a Meta", () => {
    const c = bodyComponentForMeta("Olá {{1}}, horário {{2}}. Até breve!");
    expect(c.type).toBe("BODY");
    expect(c.example).toEqual({ body_text: [exampleValuesForMetaBody(String(c.text))] });
    expect((c.example as { body_text: string[][] }).body_text[0]).toEqual([
      "Maria",
      "sábado 15:00",
    ]);
  });
});

describe("translateMetaTemplateError", () => {
  it("traduz o erro de variável no fim", () => {
    expect(translateMetaTemplateError("Variables can't be at the start or end of the template.")).toMatch(
      /palavra/,
    );
  });
});
