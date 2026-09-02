import { describe, expect, it } from "vitest";
import { slugTemplateName } from "../whatsapp-cloud-template";

describe("slugTemplateName", () => {
  it("normaliza acento e espaço", () => {
    expect(slugTemplateName(" Confirmação Horário ")).toBe("confirma_o_hor_rio");
  });

  it("mantém underscore", () => {
    expect(slugTemplateName("confirmacao_horario")).toBe("confirmacao_horario");
  });
});
