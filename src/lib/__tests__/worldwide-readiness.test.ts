/**
 * Prontidão para vender em PT, EN e ES.
 *
 * Cobre as três superfícies que o cliente de fora do Brasil encontra:
 *   1. catálogo do painel (`t()`)
 *   2. mensagens automáticas que a secretária manda no WhatsApp
 *   3. preço e moeda da landing até o checkout
 *
 * Também trava as palavras-chave que decidem comportamento (opt-out e
 * transferência para humano): se elas só existirem em português, o produto
 * responde errado lá fora mesmo com a tradução completa.
 */
import { describe, expect, it } from "vitest";
import { catalogKeyDiff, flattenMessages, t, UI_LOCALES, type UiLocale } from "@/i18n";
import { en } from "@/i18n/messages/en";
import { es } from "@/i18n/messages/es";
import { resolvePublicLocale } from "@/i18n/public-locale";
import { defaultMessageText } from "@/lib/message-defaults-i18n";
import { MESSAGE_ORDER } from "@/lib/message-defaults";
import { DEFAULT_OPTOUT, isOptOut } from "@/lib/lead-followup-policy";
import { chatIntroExample, chatLanguageInstruction } from "@/lib/workspace-i18n.server";
import { stripeCheckoutLocale } from "@/lib/workspace-i18n.server";
import {
  BILLING_CURRENCIES,
  billingCurrencyForCountry,
  formatPlanPrice,
  PLAN_PRICE_MINOR,
} from "@/lib/billing-pricing";
import { PRODUCT_PLAN_IDS } from "@/lib/workspace-plan";
import { landingCheckoutHref } from "@/features/marketing/landing-meta";

/** Diacrítico que só existe em português — denuncia texto não traduzido. */
const PT_ONLY_CHAR = /[ãõêÃÕÊç]/;
/** Em inglês, qualquer acento latino já é sinal de texto esquecido. */
const ANY_ACCENT = /[áàâãéêíóôõúüçñÁÀÂÃÉÊÍÓÔÕÚÜÇÑ]/;

/** Marca/termos que podem aparecer sem tradução em qualquer idioma. */
const ALLOWED = /chatzen|zernio|whatsapp|instagram|facebook|tiktok|youtube|stripe|meta|kanban/i;

/** Nome de cidade e nome de idioma ficam na forma nativa de propósito. */
const NATIVE_NAME_KEY = /^(tz\.|workspace\.localeNames\.)/;

function offenders(catalog: object, re: RegExp): [string, string][] {
  return Object.entries(flattenMessages(catalog)).filter(([key, value]) => {
    if (NATIVE_NAME_KEY.test(key)) return false;
    if (!re.test(value)) return false;
    const stripped = value.replace(new RegExp(ALLOWED, "gi"), "");
    return re.test(stripped);
  });
}

describe("prontidão mundial — catálogo do painel", () => {
  it("EN e ES têm exatamente as chaves do PT", () => {
    for (const d of catalogKeyDiff()) {
      expect(d.missing, `${d.locale}: faltando`).toEqual([]);
      expect(d.extra, `${d.locale}: sobrando`).toEqual([]);
    }
  });

  it("nenhuma string do catálogo EN ficou em português", () => {
    expect(offenders(en, ANY_ACCENT)).toEqual([]);
  });

  it("nenhuma string do catálogo ES ficou em português", () => {
    expect(offenders(es, PT_ONLY_CHAR)).toEqual([]);
  });

  it("nenhum valor do catálogo está vazio", () => {
    for (const locale of UI_LOCALES) {
      const catalog = { pt: undefined, en, es }[locale];
      if (!catalog) continue;
      const empty = Object.entries(flattenMessages(catalog)).filter(([, v]) => !v.trim());
      expect(empty, `${locale}: chave vazia`).toEqual([]);
    }
  });
});

describe("prontidão mundial — mensagens automáticas ao cliente", () => {
  it("todo texto padrão existe nos três idiomas", () => {
    for (const key of MESSAGE_ORDER) {
      for (const locale of UI_LOCALES) {
        expect(defaultMessageText(key, locale).trim(), `${key}/${locale}`).not.toBe("");
      }
    }
  });

  it("EN e ES não repetem o texto em português", () => {
    for (const key of MESSAGE_ORDER) {
      const pt = defaultMessageText(key, "pt");
      expect(defaultMessageText(key, "en"), `${key} em EN`).not.toBe(pt);
      expect(defaultMessageText(key, "es"), `${key} em ES`).not.toBe(pt);
    }
  });

  it("texto EN não carrega acento de português", () => {
    for (const key of MESSAGE_ORDER) {
      expect(ANY_ACCENT.test(defaultMessageText(key, "en")), `${key} em EN`).toBe(false);
    }
  });

  it("as variáveis {{}} sobrevivem à tradução", () => {
    for (const key of MESSAGE_ORDER) {
      const vars = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort();
      const pt = vars(defaultMessageText(key, "pt"));
      expect(vars(defaultMessageText(key, "en")), `${key} em EN`).toEqual(pt);
      expect(vars(defaultMessageText(key, "es")), `${key} em ES`).toEqual(pt);
    }
  });

  it("a secretária se apresenta no idioma do chat", () => {
    expect(chatIntroExample("pt", "Ana", "Clínica")).toMatch(/Olá/);
    expect(chatIntroExample("en", "Ana", "Clinic")).toMatch(/Hi!/);
    expect(chatIntroExample("es", "Ana", "Clínica")).toMatch(/Hola/);
  });

  it("a instrução de idioma vence o prompt interno em português", () => {
    for (const locale of UI_LOCALES) {
      expect(chatLanguageInstruction(locale)).toMatch(/overrides any later instruction/i);
    }
    expect(chatLanguageInstruction("en")).toMatch(/English/);
    expect(chatLanguageInstruction("es")).toMatch(/español/);
  });
});

describe("prontidão mundial — palavras que decidem comportamento", () => {
  /** Anti-spam: quem pede para parar tem de ser atendido em qualquer idioma. */
  it("opt-out do follow-up funciona em PT, EN e ES", () => {
    const frases: Record<UiLocale, string[]> = {
      pt: ["pare de me mandar mensagem", "não quero mais", "quero sair"],
      en: ["please stop", "unsubscribe me", "do not contact me again"],
      es: ["para de escribirme", "no quiero más mensajes", "dame de baja"],
    };
    for (const locale of UI_LOCALES) {
      for (const frase of frases[locale]) {
        expect(isOptOut(frase, DEFAULT_OPTOUT), `${locale}: "${frase}"`).toBe(true);
      }
    }
  });

  it("pedido de atendente humano é reconhecido em PT, EN e ES", async () => {
    const { defaultTransferKeywords } = await import("@/lib/transfer-keywords");
    const frases: Record<UiLocale, string> = {
      pt: "quero falar com um atendente humano",
      en: "i want to talk to a human agent",
      es: "quiero hablar con un agente humano",
    };
    for (const locale of UI_LOCALES) {
      const kws = defaultTransferKeywords(locale).map((k) => k.toLowerCase());
      const msg = frases[locale].toLowerCase();
      expect(
        kws.some((kw) => msg.includes(kw)),
        `${locale}: nenhuma palavra-chave bateu`,
      ).toBe(true);
    }
  });
});

describe("prontidão mundial — preço, moeda e checkout", () => {
  it("todo plano tem preço nas três moedas", () => {
    for (const plan of PRODUCT_PLAN_IDS) {
      for (const currency of BILLING_CURRENCIES) {
        expect(PLAN_PRICE_MINOR[plan][currency], `${plan}/${currency}`).toBeGreaterThan(0);
      }
    }
  });

  it("a moeda segue o país, não o idioma", () => {
    expect(billingCurrencyForCountry("BR")).toBe("brl");
    expect(billingCurrencyForCountry("PT")).toBe("eur");
    expect(billingCurrencyForCountry("ES")).toBe("eur");
    expect(billingCurrencyForCountry("MX")).toBe("usd");
    expect(billingCurrencyForCountry("US")).toBe("usd");
  });

  it("o preço sai no símbolo certo em cada idioma", () => {
    for (const locale of UI_LOCALES) {
      expect(formatPlanPrice("comecar", "brl", locale)).toMatch(/R\$/);
      expect(formatPlanPrice("comecar", "eur", locale)).toMatch(/€|EUR/);
      expect(formatPlanPrice("comecar", "usd", locale)).toMatch(/\$|USD/);
    }
  });

  it("o Checkout do Stripe abre no idioma do workspace", () => {
    expect(stripeCheckoutLocale("pt")).toBe("pt-BR");
    expect(stripeCheckoutLocale("en")).toBe("en");
    expect(stripeCheckoutLocale("es")).toBe("es");
  });

  it("a landing não oferece troca de moeda", () => {
    expect(landingCheckoutHref("comecar")).toBe("/signup?plan=comecar");
    expect(landingCheckoutHref("comecar")).not.toContain("currency=");
  });
});

describe("prontidão mundial — idioma da landing", () => {
  it("path /en|/es manda; cookie vence ?lang=; país ajuda 1ª visita", () => {
    expect(resolvePublicLocale({ search: "?lang=es", pathname: "/en", cookie: "pt" })).toBe("en");
    expect(resolvePublicLocale({ search: "?lang=en", pathname: "/", cookie: "pt" })).toBe("pt");
    expect(resolvePublicLocale({ search: "", pathname: "/en", cookie: "pt" })).toBe("en");
    expect(resolvePublicLocale({ search: "", pathname: "/", cookie: "es" })).toBe("es");
    expect(
      resolvePublicLocale({ search: "?lang=en", pathname: "/", cookie: null, geoCountry: "BR" }),
    ).toBe("en");
    expect(
      resolvePublicLocale({ search: "", pathname: "/", cookie: null, geoCountry: "BR" }),
    ).toBe("pt");
  });

  it("idioma desconhecido cai no português em vez de quebrar", () => {
    expect(resolvePublicLocale({ search: "?lang=fr", pathname: "/", cookie: null })).toBe("pt");
    expect(t("fr", "channels.title")).toBe(t("pt", "channels.title"));
  });
});
