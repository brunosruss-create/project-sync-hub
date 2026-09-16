export const UI_LOCALES = ["pt", "en", "es"] as const;
export type UiLocale = (typeof UI_LOCALES)[number];

const BCP47: Record<UiLocale, string> = {
  pt: "pt-BR",
  en: "en-US",
  es: "es-419",
};

export function isUiLocale(raw: unknown): raw is UiLocale {
  return raw === "pt" || raw === "en" || raw === "es";
}

export function parseUiLocale(raw: unknown): UiLocale {
  return isUiLocale(raw) ? raw : "pt";
}

export function localeToBcp47(locale: UiLocale): string {
  return BCP47[locale];
}
