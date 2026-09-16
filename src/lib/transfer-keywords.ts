import { parseUiLocale, type UiLocale } from "@/i18n/locales";

/**
 * Palavras que fazem a IA passar a conversa para uma pessoa.
 * Fonte única: o wizard, o onboarding no servidor e o segmento partem daqui.
 * Sem isto, um workspace em inglês só transferia com a palavra "humano".
 */
const BY_LOCALE: Record<UiLocale, string[]> = {
  pt: ["humano", "atendente", "reclamação", "reclamacao", "falar com alguém"],
  en: ["human", "agent", "complaint", "real person", "talk to someone"],
  es: ["humano", "agente", "reclamo", "queja", "hablar con alguien"],
};

export function defaultTransferKeywords(locale?: UiLocale | string | null): string[] {
  return [...BY_LOCALE[parseUiLocale(locale)]];
}
