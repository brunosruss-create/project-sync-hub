import type { UiLocale } from "@/i18n";

/** Termos/privacidade EN/ES ficam fora do catálogo t(). Revisão humana antes de vender fora. */
export const LEGAL_REVIEW_BANNER: Record<"en" | "es", string> = {
  en: "Working translation — pending human legal review before we sell outside Brazil.",
  es: "Traducción de trabajo — pendiente de revisión legal humana antes de vender fuera de Brasil.",
};

export function legalLocale(locale: UiLocale): "pt" | "en" | "es" {
  return locale === "en" || locale === "es" ? locale : "pt";
}
