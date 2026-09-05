import { describe, expect, it } from "vitest";
import { slugTemplateName, toZernioTemplateComponents } from "../whatsapp-cloud-template";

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
      { type: "BODY", text: "Oi {{1}}" },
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
