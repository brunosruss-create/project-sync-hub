import { describe, expect, it } from "vitest";
import { catalogKeyDiff, formatDate, formatRelative, parseUiLocale, t } from "@/i18n";
import {
  publicLocaleHref,
  redirectHrefForLegacyLangQuery,
  resolvePublicLocale,
} from "@/i18n/public-locale";
import { parseBusinessTimezone, DEFAULT_BUSINESS_TIMEZONE } from "@/i18n/timezones";
import { defaultMessageText } from "@/lib/message-defaults-i18n";
import { chatIntroExample, chatLanguageInstruction } from "@/lib/workspace-i18n.server";

describe("i18n", () => {
  it("cai no português se a chave faltar no locale", () => {
    expect(t("pt", "channels.title")).toBe("Saúde dos canais");
    expect(t("en", "channels.title")).toBe("Channels");
  });

  it("não devolve a chave crua", () => {
    expect(t("pt", "channels.title")).not.toContain("channels.");
  });

  it("interpola variáveis", () => {
    expect(t("pt", "channels.relative.minutes", { n: 5 })).toBe("há 5min");
    expect(t("en", "channels.relative.minutes", { n: 5 })).toBe("5m ago");
  });

  it("parseUiLocale só aceita pt/en/es", () => {
    expect(parseUiLocale("es")).toBe("es");
    expect(parseUiLocale("fr")).toBe("pt");
    expect(parseUiLocale(null)).toBe("pt");
  });

  it("EN e ES têm as mesmas chaves que PT", () => {
    for (const d of catalogKeyDiff()) {
      expect(d.missing, `${d.locale} missing`).toEqual([]);
      expect(d.extra, `${d.locale} extra`).toEqual([]);
    }
  });

  it("formatRelative sem data é travessão", () => {
    expect(formatRelative("pt", null)).toBe("—");
  });

  it("formatDate usa o fuso do negócio, não o do notebook", () => {
    const d = new Date("2026-06-10T15:00:00.000Z");
    const sp = formatDate("pt", d, "America/Sao_Paulo");
    const ny = formatDate("pt", d, "America/New_York");
    expect(sp).not.toBe(ny);
  });

  it("resolvePublicLocale: path > workspace > home pt > query (auth) > cookie", () => {
    expect(resolvePublicLocale({ search: "?lang=es", pathname: "/en", cookie: "pt" })).toBe("en");
    expect(resolvePublicLocale({ search: "", pathname: "/es", workspaceLocale: "pt" })).toBe("es");
    expect(resolvePublicLocale({ search: "", pathname: "/en", workspaceLocale: "pt" })).toBe("en");
    expect(resolvePublicLocale({ search: "?lang=es", pathname: "/", cookie: "pt" })).toBe("pt");
    expect(resolvePublicLocale({ search: "?lang=es", pathname: "/", cookie: null })).toBe("pt");
    expect(resolvePublicLocale({ search: "?lang=es", pathname: "/login", cookie: null })).toBe("es");
    expect(resolvePublicLocale({ search: "?lang=pt", pathname: "/signup", cookie: "es" })).toBe("pt");
    expect(resolvePublicLocale({ search: "", pathname: "/", cookie: "en" })).toBe("pt");
    expect(resolvePublicLocale({ search: "", pathname: "/", workspaceLocale: "en" })).toBe("en");
  });

  it("publicLocaleHref tira ?lang= e mantém o resto", () => {
    expect(publicLocaleHref("pt", "?lang=en&plan=comecar")).toBe("/?plan=comecar");
    expect(publicLocaleHref("en", "")).toBe("/en");
  });

  it("redirectHrefForLegacyLangQuery manda ?lang= para /en ou /es", () => {
    expect(redirectHrefForLegacyLangQuery("/", "?lang=en&plan=comecar")).toBe("/en?plan=comecar");
    expect(redirectHrefForLegacyLangQuery("/", "?lang=pt")).toBe("/");
  });

  it("fuso inválido cai em São Paulo", () => {
    expect(parseBusinessTimezone("Mars/Phobos")).toBe(DEFAULT_BUSINESS_TIMEZONE);
    expect(parseBusinessTimezone("America/Mexico_City")).toBe("America/Mexico_City");
  });

  it("defaultMessageText segue o chat_locale", () => {
    expect(defaultMessageText("welcome", "en")).toMatch(/Hi!/);
    expect(defaultMessageText("welcome", "es")).toMatch(/Hola/);
    expect(defaultMessageText("welcome", "pt")).toMatch(/Olá/);
  });

  it("chatLanguageInstruction manda responder no locale, mesmo com prompt interno em PT", () => {
    expect(chatLanguageInstruction("en")).toMatch(/English/);
    expect(chatLanguageInstruction("en")).toMatch(/Portuguese/);
    expect(chatLanguageInstruction("es")).toMatch(/español/);
    expect(chatLanguageInstruction("pt")).toMatch(/português/);
  });

  it("chatLanguageInstruction prevalece sobre instrução posterior de idioma", () => {
    expect(chatLanguageInstruction("en")).toMatch(/overrides any later instruction/i);
    expect(chatLanguageInstruction("es")).toMatch(/overrides any later instruction/i);
    expect(chatLanguageInstruction("pt")).toMatch(/overrides any later instruction/i);
  });

  it("handoff do ticket segue o ui_locale", () => {
    expect(t("pt", "support.handoffHuman")).toMatch(/time humano/);
    expect(t("en", "support.handoffHuman")).toMatch(/human team/);
    expect(t("es", "support.handoffHuman")).toMatch(/equipo humano/);
  });

  it("saudação da secretária segue o chat_locale", () => {
    expect(chatIntroExample("pt", "Ana", "Clínica")).toBe("Olá! Eu sou a Ana, do Clínica.");
    expect(chatIntroExample("en", "Ana", "Clinic")).toBe("Hi! I'm Ana, from Clinic.");
    expect(chatIntroExample("es", "Ana", "Clínica")).toBe("¡Hola! Soy Ana, de Clínica.");
  });

  it("mockup da landing traduz o chrome do inbox", () => {
    expect(t("pt", "marketing.demo.conversations")).toBe("Conversas");
    expect(t("en", "marketing.demo.conversations")).toBe("Inbox");
    expect(t("es", "marketing.demo.conversations")).toBe("Chats");
    expect(t("en", "marketing.demo.book")).toBe("Book");
    expect(t("es", "marketing.demo.live")).toBe("sistema activo");
  });
});
