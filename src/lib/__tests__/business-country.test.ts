import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import {
  BUSINESS_COUNTRIES,
  businessCountryOptions,
  callingCodeForCountry,
  countryName,
  currencyForCountry,
  isBrazil,
  parseBusinessCountry,
  timezoneForCountry,
} from "@/lib/business-country";
import {
  formatServiceMoney,
  parseServiceCurrency,
  SERVICE_CURRENCIES,
  serviceCurrencyMinorUnits,
  serviceCurrencySymbol,
  serviceMoneyInputValue,
  serviceMoneyToMinor,
  type ServiceCurrency,
} from "@/lib/service-currency";
import { BUSINESS_TIMEZONES } from "@/i18n/timezones";
import { buildServicesLayer } from "@/lib/service-catalog";

const MIGRATION = join(
  process.cwd(),
  "supabase/manual/20260916181000_workspace_country_and_service_currency.sql",
);

function digitsOf(text: string): string {
  return text.replace(/\D/g, "");
}

describe("país → moeda, fuso e DDI", () => {
  it("todo fuso de país existe no seletor", () => {
    // Sem isto, `parseBusinessTimezone` devolve São Paulo e o salão chileno
    // agenda três horas errado sem nenhum erro aparecer.
    const known = new Set(BUSINESS_TIMEZONES.map((z) => z.id));
    const missing = BUSINESS_COUNTRIES.filter((c) => !known.has(c.timezone)).map((c) => c.code);
    expect(missing).toEqual([]);
  });

  it("toda moeda de país está na lista de moedas", () => {
    const known = new Set<string>(SERVICE_CURRENCIES);
    const missing = BUSINESS_COUNTRIES.filter((c) => !known.has(c.currency)).map((c) => c.code);
    expect(missing).toEqual([]);
  });

  it("país desconhecido cai no Brasil em vez de explodir", () => {
    expect(parseBusinessCountry("ZZ")).toBe("BR");
    expect(parseBusinessCountry(null)).toBe("BR");
    expect(parseBusinessCountry("mx")).toBe("MX");
  });

  it("derivações não brasileiras estão certas", () => {
    expect(currencyForCountry("CL")).toBe("clp");
    expect(timezoneForCountry("CL")).toBe("America/Santiago");
    expect(callingCodeForCountry("PT")).toBe("351");
    expect(isBrazil("PT")).toBe(false);
    expect(isBrazil("BR")).toBe(true);
  });

  it("nome do país sai no idioma do painel", () => {
    expect(countryName("DE", "pt")).toBe("Alemanha");
    expect(countryName("DE", "en")).toBe("Germany");
    expect(countryName("DE", "es")).toBe("Alemania");
  });

  it("lista ordena pelo alfabeto do idioma atual", () => {
    // "Alemanha" em PT vem antes de "Argentina"; em EN, "Germany" vem depois.
    const pt = businessCountryOptions("pt").map((c) => c.code);
    const en = businessCountryOptions("en").map((c) => c.code);
    expect(pt.indexOf("DE")).toBeLessThan(pt.indexOf("AR"));
    expect(en.indexOf("DE")).toBeGreaterThan(en.indexOf("AR"));
  });
});

describe("moeda de serviço", () => {
  it("moeda sem centavo não divide por 100", () => {
    // 15000 em CLP são quinze mil pesos, não cento e cinquenta.
    expect(serviceCurrencyMinorUnits("clp")).toBe(0);
    expect(digitsOf(formatServiceMoney(15000, "clp", "es"))).toBe("15000");
    // Em BRL o mesmo número é R$ 150,00.
    expect(serviceCurrencyMinorUnits("brl")).toBe(2);
    expect(digitsOf(formatServiceMoney(15000, "brl", "pt"))).toBe("15000");
    expect(formatServiceMoney(15000, "brl", "pt")).toContain("150");
  });

  it("nunca imprime o código da moeda no lugar do símbolo", () => {
    for (const currency of SERVICE_CURRENCIES) {
      for (const locale of ["pt", "en", "es"] as const) {
        const text = formatServiceMoney(1000, currency, locale);
        expect(text, `${currency}/${locale}`).not.toContain(currency.toUpperCase());
      }
    }
  });

  it("símbolo do campo acompanha a moeda", () => {
    expect(serviceCurrencySymbol("brl", "pt")).toBe("R$");
    expect(serviceCurrencySymbol("eur", "pt")).toBe("€");
    expect(serviceCurrencySymbol("gbp", "en")).toBe("£");
  });

  it("digitar no campo e reformatar preserva o valor", () => {
    const cases: [ServiceCurrency, number][] = [
      ["brl", 15000],
      ["clp", 15000],
      ["eur", 4990],
      ["pyg", 250000],
    ];
    for (const [currency, minor] of cases) {
      const shown = serviceMoneyInputValue(minor, currency, "pt");
      expect(serviceMoneyToMinor(shown), `${currency}`).toBe(minor);
    }
  });

  it("moeda inválida cai em real", () => {
    expect(parseServiceCurrency("xxx")).toBe("brl");
    expect(parseServiceCurrency("EUR")).toBe("eur");
  });
});

describe("catálogo da IA", () => {
  const servico = {
    name: "Corte",
    description: "Corte masculino",
    duration_minutes: 30,
    price_cents: 15000,
    price_disclosure_policy: "always" as const,
    kind: "service",
  };

  it("preço no prompt sai na moeda do workspace, não em real", () => {
    const mx = buildServicesLayer([servico], "mxn", "es");
    expect(mx).toContain("Corte");
    expect(mx).not.toContain("R$");
  });

  it("moeda sem centavo não vira preço cem vezes menor no prompt", () => {
    const cl = buildServicesLayer([servico], "clp", "es");
    const valor = cl.split("\n").find((l) => l.includes("Valor:")) ?? "";
    expect(digitsOf(valor)).toBe("15000");
  });

  it("sem moeda informada continua em real (worker antigo)", () => {
    expect(buildServicesLayer([servico])).toContain("R$");
  });
});

describe("migration acompanha o código", () => {
  const sql = readFileSync(MIGRATION, "utf8");

  it("constraint de país lista os mesmos códigos", () => {
    for (const c of BUSINESS_COUNTRIES) {
      expect(sql, c.code).toContain(`'${c.code}'`);
    }
  });

  it("constraint de moeda lista as mesmas moedas", () => {
    for (const c of SERVICE_CURRENCIES) {
      expect(sql, c).toContain(`'${c}'`);
    }
  });

  it("registra-se no ledger", () => {
    expect(sql).toContain("insert into public.schema_manual_migrations (filename)");
  });
});
