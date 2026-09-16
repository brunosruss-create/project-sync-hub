import type { MessageKey } from "./t";

/** Default de workspace novo. Não inferir pelo idioma do painel. */
export const DEFAULT_BUSINESS_TIMEZONE = "America/Sao_Paulo";

export type BusinessTimezone = {
  id: string;
  labelKey: MessageKey;
};

/**
 * BR + LatAm + Europa + US. Labels vêm do catálogo (`tz.*`).
 * Todo fuso de `BUSINESS_COUNTRIES` precisa existir aqui, senão
 * `parseBusinessTimezone` joga o negócio de volta para São Paulo.
 */
export const BUSINESS_TIMEZONES: readonly BusinessTimezone[] = [
  { id: "America/Sao_Paulo", labelKey: "tz.saoPaulo" },
  { id: "America/Fortaleza", labelKey: "tz.fortaleza" },
  { id: "America/Recife", labelKey: "tz.recife" },
  { id: "America/Belem", labelKey: "tz.belem" },
  { id: "America/Manaus", labelKey: "tz.manaus" },
  { id: "America/Cuiaba", labelKey: "tz.cuiaba" },
  { id: "America/Rio_Branco", labelKey: "tz.rioBranco" },
  { id: "America/Argentina/Buenos_Aires", labelKey: "tz.buenosAires" },
  { id: "America/Montevideo", labelKey: "tz.montevideo" },
  { id: "America/Asuncion", labelKey: "tz.asuncion" },
  { id: "America/Santiago", labelKey: "tz.santiago" },
  { id: "America/La_Paz", labelKey: "tz.laPaz" },
  { id: "America/Lima", labelKey: "tz.lima" },
  { id: "America/Bogota", labelKey: "tz.bogota" },
  { id: "America/Guayaquil", labelKey: "tz.guayaquil" },
  { id: "America/Mexico_City", labelKey: "tz.mexicoCity" },
  { id: "America/Guatemala", labelKey: "tz.guatemala" },
  { id: "America/El_Salvador", labelKey: "tz.elSalvador" },
  { id: "America/Costa_Rica", labelKey: "tz.costaRica" },
  { id: "America/Panama", labelKey: "tz.panama" },
  { id: "America/Santo_Domingo", labelKey: "tz.santoDomingo" },
  { id: "America/New_York", labelKey: "tz.newYork" },
  { id: "Europe/Lisbon", labelKey: "tz.lisbon" },
  { id: "Europe/Dublin", labelKey: "tz.dublin" },
  { id: "Europe/London", labelKey: "tz.london" },
  { id: "Europe/Madrid", labelKey: "tz.madrid" },
  { id: "Europe/Paris", labelKey: "tz.paris" },
  { id: "Europe/Brussels", labelKey: "tz.brussels" },
  { id: "Europe/Amsterdam", labelKey: "tz.amsterdam" },
  { id: "Europe/Berlin", labelKey: "tz.berlin" },
  { id: "Europe/Vienna", labelKey: "tz.vienna" },
  { id: "Europe/Rome", labelKey: "tz.rome" },
  { id: "Europe/Athens", labelKey: "tz.athens" },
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
