import { localeToBcp47, parseUiLocale, type UiLocale } from "@/i18n/locales";
import { DEFAULT_SERVICE_CURRENCY, type ServiceCurrency } from "@/lib/service-currency";

/**
 * País do negócio (ISO 3166-1 alpha-2). É daqui que saem quatro coisas que
 * antes eram brasileiras por omissão: moeda do serviço, fuso, código de
 * discagem e se os campos de CEP/CPF/UF fazem sentido.
 *
 * Lista curada nos mercados que vendemos (LATAM + Europa), não a ISO inteira:
 * um select de 250 linhas só atrapalha quem está no onboarding.
 */
export type BusinessCountry = {
  code: string;
  /** DDI sem o "+". */
  callingCode: string;
  currency: ServiceCurrency;
  timezone: string;
};

export const BUSINESS_COUNTRIES: readonly BusinessCountry[] = [
  // América do Sul
  { code: "BR", callingCode: "55", currency: "brl", timezone: "America/Sao_Paulo" },
  { code: "AR", callingCode: "54", currency: "ars", timezone: "America/Argentina/Buenos_Aires" },
  { code: "BO", callingCode: "591", currency: "bob", timezone: "America/La_Paz" },
  { code: "CL", callingCode: "56", currency: "clp", timezone: "America/Santiago" },
  { code: "CO", callingCode: "57", currency: "cop", timezone: "America/Bogota" },
  { code: "EC", callingCode: "593", currency: "usd", timezone: "America/Guayaquil" },
  { code: "PE", callingCode: "51", currency: "pen", timezone: "America/Lima" },
  { code: "PY", callingCode: "595", currency: "pyg", timezone: "America/Asuncion" },
  { code: "UY", callingCode: "598", currency: "uyu", timezone: "America/Montevideo" },
  // América Central, Caribe e México
  { code: "MX", callingCode: "52", currency: "mxn", timezone: "America/Mexico_City" },
  { code: "CR", callingCode: "506", currency: "crc", timezone: "America/Costa_Rica" },
  { code: "DO", callingCode: "1", currency: "dop", timezone: "America/Santo_Domingo" },
  { code: "GT", callingCode: "502", currency: "gtq", timezone: "America/Guatemala" },
  { code: "PA", callingCode: "507", currency: "usd", timezone: "America/Panama" },
  { code: "SV", callingCode: "503", currency: "usd", timezone: "America/El_Salvador" },
  // Europa
  { code: "PT", callingCode: "351", currency: "eur", timezone: "Europe/Lisbon" },
  { code: "ES", callingCode: "34", currency: "eur", timezone: "Europe/Madrid" },
  { code: "FR", callingCode: "33", currency: "eur", timezone: "Europe/Paris" },
  { code: "DE", callingCode: "49", currency: "eur", timezone: "Europe/Berlin" },
  { code: "IT", callingCode: "39", currency: "eur", timezone: "Europe/Rome" },
  { code: "IE", callingCode: "353", currency: "eur", timezone: "Europe/Dublin" },
  { code: "NL", callingCode: "31", currency: "eur", timezone: "Europe/Amsterdam" },
  { code: "BE", callingCode: "32", currency: "eur", timezone: "Europe/Brussels" },
  { code: "AT", callingCode: "43", currency: "eur", timezone: "Europe/Vienna" },
  { code: "GR", callingCode: "30", currency: "eur", timezone: "Europe/Athens" },
  { code: "GB", callingCode: "44", currency: "gbp", timezone: "Europe/London" },
  // América do Norte
  { code: "US", callingCode: "1", currency: "usd", timezone: "America/New_York" },
];

export const DEFAULT_BUSINESS_COUNTRY = "BR";

const BY_CODE = new Map(BUSINESS_COUNTRIES.map((c) => [c.code, c]));

export function isBusinessCountry(raw: unknown): raw is string {
  return typeof raw === "string" && BY_CODE.has(raw.trim().toUpperCase());
}

export function parseBusinessCountry(raw: unknown): string {
  if (typeof raw !== "string") return DEFAULT_BUSINESS_COUNTRY;
  const code = raw.trim().toUpperCase();
  return BY_CODE.has(code) ? code : DEFAULT_BUSINESS_COUNTRY;
}

function entry(raw: unknown): BusinessCountry {
  return BY_CODE.get(parseBusinessCountry(raw)) as BusinessCountry;
}

/** Moeda sugerida. O lojista pode trocar — turismo na Argentina cobra em dólar. */
export function currencyForCountry(raw: unknown): ServiceCurrency {
  return entry(raw)?.currency ?? DEFAULT_SERVICE_CURRENCY;
}

export function timezoneForCountry(raw: unknown): string {
  return entry(raw).timezone;
}

export function callingCodeForCountry(raw: unknown): string {
  return entry(raw).callingCode;
}

/** CEP, ViaCEP, UF e CPF/CNPJ só existem aqui. */
export function isBrazil(raw: unknown): boolean {
  return parseBusinessCountry(raw) === "BR";
}

/**
 * Nome do país no idioma do painel. Vem do ICU, não de chaves no catálogo:
 * são 27 países em três idiomas e o navegador já sabe todos.
 */
export function countryName(raw: unknown, locale?: UiLocale | string | null): string {
  const code = parseBusinessCountry(raw);
  const names = new Intl.DisplayNames([localeToBcp47(parseUiLocale(locale))], { type: "region" });
  return names.of(code) ?? code;
}

/** Lista ordenada pelo alfabeto do idioma atual — "Alemanha" não fica no D. */
export function businessCountryOptions(
  locale?: UiLocale | string | null,
): { code: string; name: string }[] {
  const ui = parseUiLocale(locale);
  return BUSINESS_COUNTRIES.map((c) => ({ code: c.code, name: countryName(c.code, ui) })).sort(
    (a, b) => a.name.localeCompare(b.name, localeToBcp47(ui)),
  );
}
