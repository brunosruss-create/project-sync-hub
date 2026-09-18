/**
 * Formulários que mudam conforme o país do workspace.
 *
 * Campo brasileiro (CEP com ViaCEP, UF de 2 letras, CPF/CNPJ) não pode
 * aparecer para quem cadastrou o negócio em Portugal ou no México — e o
 * inverso também vale: um workspace BR não pode perder o autocompletar.
 * Como não renderizamos componente nos testes (ambiente `node`), a trava é
 * sobre o código-fonte: os campos precisam estar atrás de `isBrazil`.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { flattenMessages } from "@/i18n";
import { pt } from "@/i18n/messages/pt";
import { en } from "@/i18n/messages/en";
import { es } from "@/i18n/messages/es";
import { phonePlaceholder, toE164 } from "@/lib/phone";
import { BUSINESS_COUNTRIES, callingCodeForCountry } from "@/lib/business-country";

const ROOT = path.resolve(__dirname, "../../..");

function source(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

const WORKSPACE_FORM = "src/features/settings/workspace/workspace-business-form.tsx";
const WORKSPACE_HOOK = "src/features/settings/workspace/use-workspace-business.ts";
const ONBOARDING = "src/features/onboarding/onboarding-wizard.tsx";
const NEW_CONTACT = "src/features/inbox/new-contact-modal.tsx";
const SCHEDULE = "src/features/inbox/schedule-modal.tsx";

describe("campos brasileiros ficam atrás do país", () => {
  it("settings do workspace condiciona CEP, UF e CPF/CNPJ", () => {
    const code = source(WORKSPACE_FORM);
    const hook = source(WORKSPACE_HOOK);
    expect(code).toContain("brazil");
    // CEP (autocompletado pelo ViaCEP), documento e UF de 2 letras só no Brasil.
    expect(hook).toContain("viacep.com.br");
    expect(code).toMatch(
      /\{brazil \? \([\s\S]{0,300}workspace\.cep[\s\S]{0,800}workspace\.postalCode/,
    );
    expect(code).toContain('label={brazil ? t("workspace.state") : t("workspace.region")}');
    expect(code).toContain("maxLength={brazil ? 2 : 60}");
    expect(code).toMatch(/!brazil \?[\s\S]{0,200}workspace\.taxId/);
  });

  it("onboarding condiciona CEP e estado", () => {
    const code = source(ONBOARDING);
    expect(code).toMatch(/isBrazil\(country\) \?[\s\S]{0,400}workspace\.cep/);
    expect(code).toContain(
      'label={isBrazil(country) ? t("workspace.state") : t("workspace.region")}',
    );
    expect(code).toContain("maxLength={isBrazil(country) ? 2 : 60}");
  });

  it("os dois formulários pedem telefone sem máscara fixa do Brasil", () => {
    for (const rel of [WORKSPACE_FORM, ONBOARDING]) {
      const code = source(rel);
      expect(code).toContain("phonePlaceholder(country)");
      expect(code).not.toContain('placeholder="(11)');
      expect(code).not.toContain("+55 (");
    }
  });

  it("novo contato e agenda permitem escolher o país do número", () => {
    for (const rel of [NEW_CONTACT, SCHEDULE]) {
      const code = source(rel);
      expect(code).toContain("PhoneNumberField");
      expect(code).toContain("phoneCountry");
    }
  });
});

describe("rótulos genéricos existem nos três idiomas", () => {
  const catalogs = { pt, en, es } as const;
  const keys = [
    "workspace.postalCode",
    "workspace.region",
    "workspace.taxId",
    "workspace.taxIdHint",
    "workspace.cepNotFound",
    "workspace.cepFailed",
    "workspace.country",
    "workspace.serviceCurrency",
  ];

  for (const [name, catalog] of Object.entries(catalogs)) {
    it(`${name} tem os rótulos de país`, () => {
      const flat = flattenMessages(catalog);
      for (const key of keys) expect(flat[key], key).toBeTruthy();
    });
  }
});

describe("telefone por país", () => {
  it("todo país da lista tem placeholder próprio e aceita o número local", () => {
    const seen = new Set<string>();
    for (const c of BUSINESS_COUNTRIES) {
      const ph = phonePlaceholder(c.code);
      expect(ph, c.code).toMatch(/\d/);
      seen.add(ph);
      // O placeholder é um número de exemplo válido naquele país.
      expect(toE164(ph, c.code), c.code).toBeTruthy();
    }
    // Se todos caíssem no mesmo texto, o placeholder seria decorativo.
    expect(seen.size).toBeGreaterThan(10);
  });

  it("número digitado sem DDI assume o país do workspace", () => {
    expect(toE164("912 345 678", "PT")).toBe("+351912345678");
    expect(toE164("55 1234 5678", "MX")).toBe("+525512345678");
    expect(toE164("11 99359-7968", "BR")).toBe("+5511993597968");
  });

  it("DDI explícito vence o país do workspace", () => {
    expect(toE164("+351912345678", "BR")).toBe("+351912345678");
  });

  it("o DDI da lista bate com o que a lib produz", () => {
    for (const c of BUSINESS_COUNTRIES) {
      const e164 = toE164(phonePlaceholder(c.code), c.code);
      expect(e164?.startsWith(`+${callingCodeForCountry(c.code)}`), c.code).toBe(true);
    }
  });
});
