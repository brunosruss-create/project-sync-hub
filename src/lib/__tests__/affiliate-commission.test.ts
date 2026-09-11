import { describe, expect, it } from "vitest";
import { GUARANTEE_MS } from "@/lib/stripe-guarantee";
import {
  bpsForKind,
  commissionCents,
  commissionKind,
  initialCommissionStatus,
  isPayableNow,
  nextPayoutOnOrAfter,
  normalizeAffiliateCode,
  canBindAttribution,
  parseAffCookie,
  parseBps,
  percentToBps,
  bpsToPercent,
  parsePayoutDay,
  payoutCycleDate,
  serializeAffCookie,
  shouldReleaseHold,
  belongsToPayoutCycle,
  canInsertCommissionRow,
  canShowSalesLink,
  isRecebedorComplete,
  parseTaxId,
  suggestAffiliateCode,
} from "@/lib/affiliate-commission";

describe("percent ↔ bps", () => {
  it("10% vira 1000 bps", () => {
    expect(percentToBps(10)).toBe(1000);
    expect(percentToBps("10,5")).toBe(1050);
    expect(bpsToPercent(1000)).toBe(10);
  });
});

describe("commissionCents", () => {
  it("arredonda para baixo", () => {
    expect(commissionCents(19700, 3333)).toBe(6566);
    expect(commissionCents(1, 1)).toBe(0);
    expect(commissionCents(10000, 1000)).toBe(1000);
  });

  it("zero se taxa ou valor inválido", () => {
    expect(commissionCents(0, 5000)).toBe(0);
    expect(commissionCents(19700, 0)).toBe(0);
    expect(commissionCents(-10, 1000)).toBe(0);
  });
});

describe("commissionKind", () => {
  it("primeira fatura sem first anterior", () => {
    expect(commissionKind("subscription_create", false)).toBe("first");
    expect(commissionKind(null, false)).toBe("first");
    expect(commissionKind("subscription_cycle", false)).toBe("first");
  });

  it("ciclo depois da primeira é recorrência", () => {
    expect(commissionKind("subscription_cycle", true)).toBe("recurring");
  });

  it("upgrade/prorata", () => {
    expect(commissionKind("subscription_update", false)).toBe("upgrade");
    expect(commissionKind("subscription_update", true)).toBe("upgrade");
  });
});

describe("bpsForKind / status inicial", () => {
  it("usa 1ª vs recorrência", () => {
    expect(bpsForKind("first", 4000, 1000)).toBe(4000);
    expect(bpsForKind("recurring", 4000, 1000)).toBe(1000);
    expect(bpsForKind("upgrade", 4000, 1000)).toBe(1000);
  });

  it("1ª entra em hold", () => {
    expect(initialCommissionStatus("first")).toBe("hold");
    expect(initialCommissionStatus("recurring")).toBe("due");
    expect(initialCommissionStatus("upgrade")).toBe("due");
  });
});

describe("shouldReleaseHold", () => {
  it("só depois da garantia", () => {
    const t0 = 1_000_000;
    expect(shouldReleaseHold(t0, t0 + GUARANTEE_MS - 1)).toBe(false);
    expect(shouldReleaseHold(t0, t0 + GUARANTEE_MS)).toBe(true);
  });
});

describe("payout day", () => {
  it("rejeita 29–31", () => {
    expect(() => parsePayoutDay(29)).toThrow();
    expect(parsePayoutDay(10)).toBe(10);
  });

  it("nextPayoutOnOrAfter no mesmo mês ou no próximo", () => {
    expect(nextPayoutOnOrAfter(new Date("2026-10-05T12:00:00Z"), 10).toISOString()).toBe(
      "2026-10-10T00:00:00.000Z",
    );
    expect(nextPayoutOnOrAfter(new Date("2026-10-10T00:00:00Z"), 10).toISOString()).toBe(
      "2026-10-10T00:00:00.000Z",
    );
    expect(nextPayoutOnOrAfter(new Date("2026-10-11T00:00:00Z"), 10).toISOString()).toBe(
      "2026-11-10T00:00:00.000Z",
    );
  });

  it("1ª em hold não é payable mesmo no dia 10", () => {
    const becameDue = new Date("2026-10-12T00:00:00Z");
    expect(isPayableNow(becameDue, 10, new Date("2026-10-10T00:00:00Z"))).toBe(false);
  });

  it("1ª que vira due depois do dia 10 entra no ciclo seguinte", () => {
    const becameDue = new Date("2026-10-12T00:00:00Z");
    expect(payoutCycleDate(becameDue, 10).toISOString()).toBe("2026-11-10T00:00:00.000Z");
    expect(belongsToPayoutCycle(becameDue, 10, new Date("2026-10-10T00:00:00Z"))).toBe(false);
    expect(belongsToPayoutCycle(becameDue, 10, new Date("2026-11-10T00:00:00Z"))).toBe(true);
    expect(isPayableNow(becameDue, 10, new Date("2026-11-10T00:00:00Z"))).toBe(true);
  });

  it("due antes do dia 10 entra no lote do dia 10; atraso continua visível", () => {
    const due = new Date("2026-10-03T00:00:00Z");
    expect(payoutCycleDate(due, 10).toISOString()).toBe("2026-10-10T00:00:00.000Z");
    expect(belongsToPayoutCycle(due, 10, new Date("2026-10-10T00:00:00Z"))).toBe(true);
    expect(isPayableNow(due, 10, new Date("2026-10-05T00:00:00Z"))).toBe(false);
    expect(isPayableNow(due, 10, new Date("2026-10-10T00:00:00Z"))).toBe(true);
    expect(isPayableNow(due, 10, new Date("2026-10-11T00:00:00Z"))).toBe(true);
  });
});

describe("canInsertCommissionRow", () => {
  it("webhook duplicado não cria 2ª linha", () => {
    expect(
      canInsertCommissionRow({ alreadyHasInvoice: true, amountPaidCents: 19700, commissionCents: 1970 }),
    ).toBe(false);
    expect(
      canInsertCommissionRow({ alreadyHasInvoice: false, amountPaidCents: 19700, commissionCents: 1970 }),
    ).toBe(true);
    expect(
      canInsertCommissionRow({ alreadyHasInvoice: false, amountPaidCents: 19700, commissionCents: 0 }),
    ).toBe(false);
  });
});

describe("parseBps / code / cookie", () => {
  it("bps inteiro 0–10000", () => {
    expect(parseBps(0)).toBe(0);
    expect(parseBps(10000)).toBe(10000);
    expect(() => parseBps(10001)).toThrow();
    expect(() => parseBps(12.5)).toThrow();
  });

  it("normaliza código", () => {
    expect(normalizeAffiliateCode("Ana-01")).toBe("ana-01");
    expect(() => normalizeAffiliateCode("ab")).toThrow();
  });

  it("cookie expira", () => {
    const raw = serializeAffCookie("venda1", 1000);
    expect(parseAffCookie(raw, 1000)).toBe("venda1");
    expect(parseAffCookie(raw, 1000 + 91 * 24 * 60 * 60 * 1000)).toBeNull();
  });
});

describe("canBindAttribution", () => {
  it("recusa se já pagou ou já tem lock", () => {
    expect(canBindAttribution({ lockedAt: null, existingAffiliateId: null, alreadyPaid: false }).ok).toBe(
      true,
    );
    expect(
      canBindAttribution({ lockedAt: "2026-01-01", existingAffiliateId: null, alreadyPaid: false }).ok,
    ).toBe(false);
    expect(
      canBindAttribution({ lockedAt: null, existingAffiliateId: "aff-1", alreadyPaid: false }).ok,
    ).toBe(false);
    expect(canBindAttribution({ lockedAt: null, existingAffiliateId: null, alreadyPaid: true }).ok).toBe(
      false,
    );
  });
});

describe("recebedor / onboarding", () => {
  it("CPF 11 e CNPJ 14", () => {
    expect(parseTaxId("pf", "123.456.789-09")).toBe("12345678909");
    expect(parseTaxId("pj", "12.345.678/0001-95")).toBe("12345678000195");
    expect(() => parseTaxId("pf", "123")).toThrow();
  });

  it("ficha incompleta não ativa", () => {
    expect(
      isRecebedorComplete({
        personType: "pf",
        legalName: "Ana",
        taxId: "12345678909",
        phone: "11988887777",
        pixKey: "ana@pix.com",
        pixKeyType: "email",
      }),
    ).toBe(true);
    expect(
      isRecebedorComplete({
        personType: "pj",
        legalName: "Ana ME",
        taxId: "12345678000195",
        phone: "11988887777",
        pixKey: "ana@pix.com",
        pixKeyType: "email",
      }),
    ).toBe(true);
    expect(
      isRecebedorComplete({
        personType: "pj",
        legalName: "Ana ME",
        taxId: "12345678909",
        phone: "11988887777",
        pixKey: "ana@pix.com",
        pixKeyType: "email",
      }),
    ).toBe(false);
    expect(
      isRecebedorComplete({
        personType: null,
        legalName: "Ana",
        taxId: "12345678909",
        phone: "11988887777",
        pixKey: "ana@pix.com",
        pixKeyType: "email",
      }),
    ).toBe(false);
    expect(
      isRecebedorComplete({
        personType: "pf",
        legalName: "Ana",
        taxId: "123",
        phone: "11988887777",
        pixKey: "ana@pix.com",
        pixKeyType: "email",
      }),
    ).toBe(false);
    expect(
      isRecebedorComplete({
        personType: "pf",
        legalName: "Ana",
        taxId: "12345678909",
        phone: "11988887777",
        pixKey: "",
        pixKeyType: "email",
      }),
    ).toBe(false);
  });

  it("link de venda só depois de active + código", () => {
    expect(canShowSalesLink("invited", "ana-01")).toBe(false);
    expect(canShowSalesLink("active", null)).toBe(false);
    expect(canShowSalesLink("active", "ana-01")).toBe(true);
    expect(canShowSalesLink("blocked", "ana-01")).toBe(false);
  });

  it("slug do código a partir do nome", () => {
    expect(suggestAffiliateCode("Ana Souza")).toBe("ana-souza");
    expect(suggestAffiliateCode("A")).toBe("aff");
  });
});
