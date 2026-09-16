import type { MessageKey } from "./t";

/** Default de workspace novo. Não inferir pelo idioma do painel. */
export const DEFAULT_BUSINESS_TIMEZONE = "America/Sao_Paulo";

export type BusinessTimezone = {
  id: string;
  labelKey: MessageKey;
};

/** BR + LatAm + EU/US. Labels vêm do catálogo (`tz.*`). */
export const BUSINESS_TIMEZONES: readonly BusinessTimezone[] = [
  { id: "America/Sao_Paulo", labelKey: "tz.saoPaulo" },
  { id: "America/Fortaleza", labelKey: "tz.fortaleza" },
  { id: "America/Recife", labelKey: "tz.recife" },
  { id: "America/Belem", labelKey: "tz.belem" },
  { id: "America/Manaus", labelKey: "tz.manaus" },
  { id: "America/Cuiaba", labelKey: "tz.cuiaba" },
  { id: "America/Rio_Branco", labelKey: "tz.rioBranco" },
  { id: "America/Mexico_City", labelKey: "tz.mexicoCity" },
  { id: "America/Bogota", labelKey: "tz.bogota" },
  { id: "America/Argentina/Buenos_Aires", labelKey: "tz.buenosAires" },
  { id: "Europe/Lisbon", labelKey: "tz.lisbon" },
  { id: "Europe/Madrid", labelKey: "tz.madrid" },
  { id: "America/New_York", labelKey: "tz.newYork" },
];

const IDS = new Set(BUSINESS_TIMEZONES.map((z) => z.id));

export function isBusinessTimezone(raw: unknown): raw is string {
  return typeof raw === "string" && IDS.has(raw);
}

export function parseBusinessTimezone(raw: unknown): string {
  return isBusinessTimezone(raw) ? raw : DEFAULT_BUSINESS_TIMEZONE;
}

/** Compatível com o onboarding antigo (`value`/`label` PT). Prefira `BUSINESS_TIMEZONES` + `t()`. */
export const TIMEZONE_OPTIONS = BUSINESS_TIMEZONES.map((z) => ({
  value: z.id,
  labelKey: z.labelKey,
}));
