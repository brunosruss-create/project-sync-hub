import { describe, expect, it } from "vitest";
import {
  acceptsPayments,
  canMarkReady,
  initialPaymentStatus,
  isSaleEditable,
  itemsSubtotalCents,
  maxDiscountCents,
  randomDocNumber,
  suggestedDepositCents,
} from "@/lib/sales-policy";

describe("desconto", () => {
  it("gestor pode dar até o subtotal", () => {
    expect(maxDiscountCents(30000, true, 0)).toBe(30000);
  });
  it("atendente fica no % configurado", () => {
    expect(maxDiscountCents(30000, false, 10)).toBe(3000);
    expect(maxDiscountCents(30000, false, 0)).toBe(0);
  });
  it("arredonda para baixo (nunca passa do limite)", () => {
    expect(maxDiscountCents(999, false, 10)).toBe(99);
  });
});

describe("entrada sugerida", () => {
  it("aplica o % padrão sobre o total", () => {
    expect(suggestedDepositCents(30000, 20)).toBe(6000);
    expect(suggestedDepositCents(30000, 0)).toBe(0);
    expect(suggestedDepositCents(30000, 150)).toBe(30000);
  });
});

describe("pagamento registrado", () => {
  it("nasce confirmado por padrão (atendente é vendedor)", () => {
    expect(
      initialPaymentStatus({ methodKind: "pix", pixRequiresManager: false, isManager: false }),
    ).toBe("confirmed");
    expect(
      initialPaymentStatus({ methodKind: "cash", pixRequiresManager: true, isManager: false }),
    ).toBe("confirmed");
  });
  it("PIX de atendente fica aguardando quando o gestor exige conferência", () => {
    expect(
      initialPaymentStatus({ methodKind: "pix", pixRequiresManager: true, isManager: false }),
    ).toBe("pending");
    expect(
      initialPaymentStatus({ methodKind: "pix", pixRequiresManager: true, isManager: true }),
    ).toBe("confirmed");
  });
});

describe("Pronto (anti serviço fantasma)", () => {
  const base = { sellerUserId: "vendedor", professionalLinkedUserId: "tapeceiro" };
  it("gestor sempre pode", () => {
    expect(canMarkReady({ ...base, userId: "gestor", isManager: true })).toBe(true);
  });
  it("profissional que executa pode", () => {
    expect(canMarkReady({ ...base, userId: "tapeceiro", isManager: false })).toBe(true);
  });
  it("vendedor não marca a própria venda", () => {
    expect(canMarkReady({ ...base, userId: "vendedor", isManager: false })).toBe(false);
  });
  it("vendedor que também é o profissional não marca", () => {
    expect(
      canMarkReady({
        userId: "joao",
        isManager: false,
        sellerUserId: "joao",
        professionalLinkedUserId: "joao",
      }),
    ).toBe(false);
  });
  it("sem profissional vinculado, só o gestor", () => {
    expect(
      canMarkReady({
        userId: "outro",
        isManager: false,
        sellerUserId: "x",
        professionalLinkedUserId: null,
      }),
    ).toBe(false);
  });
});

describe("status", () => {
  it("entregue e cancelada não editam itens", () => {
    expect(isSaleEditable("open")).toBe(true);
    expect(isSaleEditable("ready")).toBe(true);
    expect(isSaleEditable("delivered")).toBe(false);
    expect(isSaleEditable("cancelled")).toBe(false);
  });
  it("entregue ainda recebe o saldo; cancelada não", () => {
    expect(acceptsPayments("delivered")).toBe(true);
    expect(acceptsPayments("cancelled")).toBe(false);
  });
});

describe("numeração", () => {
  it("sempre 5 dígitos", () => {
    expect(randomDocNumber("VEN", () => 0)).toBe("VEN-10000");
    expect(randomDocNumber("ORC", () => 0.999999)).toBe("ORC-99999");
    for (let i = 0; i < 200; i++) expect(randomDocNumber("VEN")).toMatch(/^VEN-\d{5}$/);
  });
});

describe("subtotal", () => {
  it("soma quantidade x preço", () => {
    expect(
      itemsSubtotalCents([
        { quantity: 2, unit_price_cents: 15000 },
        { quantity: 1.5, unit_price_cents: 1000 },
      ]),
    ).toBe(31500);
  });
});
