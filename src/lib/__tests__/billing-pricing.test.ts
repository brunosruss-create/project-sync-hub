import { describe, expect, it } from "vitest";
import {
  billingCurrencyFromCookie,
  billingCurrencyForCountry,
  formatPlanPrice,
  parseBillingCurrency,
  PLAN_PRICE_MINOR,
} from "@/lib/billing-pricing";

describe("billing-pricing", () => {
  it("mantém a tabela regional aprovada", () => {
    expect(PLAN_PRICE_MINOR).toEqual({
      comecar: { brl: 19_700, usd: 3_900, eur: 4_500 },
      recepcao: { brl: 29_700, usd: 6_900, eur: 7_900 },
      operacao: { brl: 49_700, usd: 9_900, eur: 11_900 },
    });
  });

  it("sugere BRL no Brasil, EUR na zona do euro e USD nos demais países", () => {
    expect(billingCurrencyForCountry("BR")).toBe("brl");
    expect(billingCurrencyForCountry("PT")).toBe("eur");
    expect(billingCurrencyForCountry("ES")).toBe("eur");
    expect(billingCurrencyForCountry("CO")).toBe("usd");
    expect(billingCurrencyForCountry(undefined)).toBe("usd");
  });

  it("valida e formata moedas", () => {
    expect(parseBillingCurrency("USD")).toBe("usd");
    expect(parseBillingCurrency("cad")).toBeNull();
    expect(formatPlanPrice("comecar", "brl", "pt")).toContain("197");
    expect(formatPlanPrice("recepcao", "usd", "es")).toContain("69");
    expect(formatPlanPrice("operacao", "eur", "en")).toContain("119");
  });

  it("recupera somente moeda válida do cookie", () => {
    expect(billingCurrencyFromCookie("foo=1; chatzen_currency=eur")).toBe("eur");
    expect(billingCurrencyFromCookie("chatzen_currency=cad")).toBeNull();
    expect(billingCurrencyFromCookie("chatzen_currency=%E0%A4%A")).toBeNull();
  });
});
