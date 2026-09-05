import { describe, expect, it } from "vitest";
import { MESSAGE_DEFAULTS } from "@/lib/message-defaults";
import {
  baseNativeTemplateName,
  bodyParamsFromVars,
  convertCopyToMetaBody,
  isNativeMetaMessageKey,
  isNativeTemplateName,
  isWithinCustomerCareWindow,
  mapMetaApiStatus,
  MetaTemplateCopyError,
  nativeMetaNeedsSubmit,
  nativeMetaRequiredApproved,
  nativeMetaRequiredNeedsSubmit,
  nextNativeTemplateName,
} from "@/lib/meta-automation-template";

describe("convertCopyToMetaBody", () => {
  it("converte {{cliente}} na ordem de aparição para {{1}}", () => {
    const r = convertCopyToMetaBody(
      MESSAGE_DEFAULTS.booking_reminder.default,
      "booking_reminder",
    );
    expect(r.body).toBe(
      "Oi {{1}}, amanhã às {{2}} você tem *{{3}}* em {{4}}. Confirma sua presença?",
    );
    expect(r.paramKeys).toEqual(["cliente", "hora", "servico", "negocio"]);
    expect(r.examples).toEqual(["João", "14:00", "Serviço agendado", "Sua Empresa"]);
  });

  it("reusa o mesmo índice quando a variável se repete", () => {
    const r = convertCopyToMetaBody(
      "Oi {{cliente}}, {{cliente}} confirmou {{servico}} agora.",
      "booking_reminder",
    );
    expect(r.body).toBe("Oi {{1}}, {{1}} confirmou {{2}} agora.");
    expect(r.paramKeys).toEqual(["cliente", "servico"]);
  });

  it("recusa variável que não existe na mensagem", () => {
    expect(() => convertCopyToMetaBody("Oi {{lista}}", "csat_survey")).toThrow(
      MetaTemplateCopyError,
    );
  });

  it("recusa variáveis coladas", () => {
    expect(() => convertCopyToMetaBody("{{cliente}}{{negocio}}", "csat_survey")).toThrow(
      /coladas/,
    );
  });

  it("recusa texto que termina na variável", () => {
    expect(() =>
      convertCopyToMetaBody("Oi {{cliente}}, horário {{hora}}.", "booking_reminder"),
    ).toThrow(/fim do texto/);
  });

  it("aceita texto sem variáveis", () => {
    const r = convertCopyToMetaBody("Obrigado pela visita.", "csat_survey");
    expect(r.body).toBe("Obrigado pela visita.");
    expect(r.paramKeys).toEqual([]);
  });
});

describe("nextNativeTemplateName", () => {
  it("usa cz_booking_reminder na primeira vez", () => {
    expect(
      nextNativeTemplateName({
        key: "booking_reminder",
        currentName: null,
        status: null,
        sourceChanged: true,
      }),
    ).toBe("cz_booking_reminder");
  });

  it("incrementa versão depois de aprovado com texto novo", () => {
    expect(
      nextNativeTemplateName({
        key: "booking_reminder",
        currentName: "cz_booking_reminder",
        status: "approved",
        sourceChanged: true,
      }),
    ).toBe("cz_booking_reminder_v2");
    expect(
      nextNativeTemplateName({
        key: "booking_reminder",
        currentName: "cz_booking_reminder_v2",
        status: "approved",
        sourceChanged: true,
      }),
    ).toBe("cz_booking_reminder_v3");
  });

  it("reenvia o mesmo nome quando recusado", () => {
    expect(
      nextNativeTemplateName({
        key: "csat_survey",
        currentName: "cz_csat_survey",
        status: "rejected",
        sourceChanged: true,
      }),
    ).toBe("cz_csat_survey");
  });
});

describe("mapMetaApiStatus / janela / params", () => {
  it("mapeia status da Meta", () => {
    expect(mapMetaApiStatus("APPROVED")).toBe("approved");
    expect(mapMetaApiStatus("REJECTED")).toBe("rejected");
    expect(mapMetaApiStatus("PENDING")).toBe("pending");
    expect(mapMetaApiStatus("PAUSED")).toBe("paused");
    expect(mapMetaApiStatus("foo")).toBeNull();
  });

  it("janela de 24h só com inbound recente", () => {
    const now = Date.parse("2026-09-07T12:00:00.000Z");
    expect(isWithinCustomerCareWindow("2026-09-07T10:00:00.000Z", now)).toBe(true);
    expect(isWithinCustomerCareWindow("2026-09-06T11:59:00.000Z", now)).toBe(false);
    expect(isWithinCustomerCareWindow(null, now)).toBe(false);
  });

  it("monta bodyParams na ordem dos param_keys", () => {
    expect(
      bodyParamsFromVars(["cliente", "hora"], { cliente: "Maria", hora: "14:00", extra: "x" }),
    ).toEqual(["Maria", "14:00"]);
  });

  it("reconhece as 5 chaves nativas", () => {
    expect(isNativeMetaMessageKey("booking_reminder")).toBe(true);
    expect(isNativeMetaMessageKey("welcome")).toBe(false);
    expect(baseNativeTemplateName("csat_survey")).toBe("cz_csat_survey");
  });

  it("nativeMetaNeedsSubmit cobre não enviado, recusado e texto novo", () => {
    expect(nativeMetaNeedsSubmit({ status: "not_sent" })).toBe(true);
    expect(nativeMetaNeedsSubmit({ status: "rejected" })).toBe(true);
    expect(nativeMetaNeedsSubmit({ status: "approved" })).toBe(false);
    expect(nativeMetaNeedsSubmit({ status: "approved", sourceChanged: true })).toBe(true);
    expect(nativeMetaNeedsSubmit({ status: "pending" })).toBe(false);
  });

  it("checklist só olha o lembrete, não a confirmação ao vivo", () => {
    const rows = [
      { key: "booking_reminder", status: "not_sent" as const },
      { key: "booking_confirmed", status: "not_sent" as const },
    ];
    expect(nativeMetaRequiredNeedsSubmit(rows)).toBe(true);
    expect(
      nativeMetaRequiredNeedsSubmit([
        { key: "booking_reminder", status: "pending" },
        { key: "booking_confirmed", status: "not_sent" },
      ]),
    ).toBe(false);
    expect(
      nativeMetaRequiredApproved([
        { key: "booking_reminder", status: "approved" },
        { key: "booking_confirmed", status: "not_sent" },
      ]),
    ).toBe(true);
    expect(nativeMetaRequiredApproved([{ key: "booking_reminder", status: "pending" }])).toBe(
      false,
    );
  });
});

describe("isNativeTemplateName (automático vs avulso)", () => {
  it("reconhece os cz_<key> e suas versões", () => {
    expect(isNativeTemplateName("cz_booking_confirmed")).toBe(true);
    expect(isNativeTemplateName("cz_booking_reminder")).toBe(true);
    expect(isNativeTemplateName("cz_csat_survey_v2")).toBe(true);
    expect(isNativeTemplateName("cz_booking_cancelled_v10")).toBe(true);
  });

  it("trata avulsos e nomes parecidos como não-nativos", () => {
    expect(isNativeTemplateName("confirmacao_horario")).toBe(false);
    expect(isNativeTemplateName("cz_promo")).toBe(false);
    expect(isNativeTemplateName("cz_booking_confirmed_extra")).toBe(false);
    expect(isNativeTemplateName("")).toBe(false);
    expect(isNativeTemplateName(null)).toBe(false);
    expect(isNativeTemplateName(undefined)).toBe(false);
  });

  it("particiona uma lista de modelos da conta", () => {
    const rows = [
      { name: "cz_booking_confirmed" },
      { name: "cz_csat_survey_v3" },
      { name: "confirmacao_horario" },
      { name: "promo_junho" },
    ];
    const avulsos = rows.filter((r) => !isNativeTemplateName(r.name));
    expect(avulsos.map((r) => r.name)).toEqual(["confirmacao_horario", "promo_junho"]);
  });
});
