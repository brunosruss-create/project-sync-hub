import { localeToBcp47, parseUiLocale, type UiLocale } from "@/i18n/locales";

/**
 * Moeda em que o LOJISTA cobra os clientes dele (preço de serviço).
 *
 * Não confundir com `BillingCurrency` em `billing-pricing.ts`, que é o que o
 * lojista paga ao chatzen. As duas são independentes de propósito: um salão
 * mexicano assina em dólar e cobra em peso.
 */
export const SERVICE_CURRENCIES = [
  "brl",
  "mxn",
  "ars",
  "cop",
  "clp",
  "pen",
  "uyu",
  "pyg",
  "bob",
  "crc",
  "gtq",
  "dop",
  "usd",
  "eur",
  "gbp",
] as const;

export type ServiceCurrency = (typeof SERVICE_CURRENCIES)[number];

export const DEFAULT_SERVICE_CURRENCY: ServiceCurrency = "brl";

export function isServiceCurrency(raw: unknown): raw is ServiceCurrency {
  return (
    typeof raw === "string" &&
    (SERVICE_CURRENCIES as readonly string[]).includes(raw.trim().toLowerCase())
  );
}

export function parseServiceCurrency(raw: unknown): ServiceCurrency {
  if (typeof raw !== "string") return DEFAULT_SERVICE_CURRENCY;
  const normalized = raw.trim().toLowerCase();
  return isServiceCurrency(normalized) ? normalized : DEFAULT_SERVICE_CURRENCY;
}

const minorUnitsCache = new Map<ServiceCurrency, number>();

/**
 * Quantas casas a moeda tem. Peso chileno e guarani não têm centavo: guardar
 * 15000 significa 15.000, não 150,00. Quem sabe disso é o próprio ICU — manter
 * tabela à mão aqui só criaria uma segunda verdade para sair de sincronia.
 */
export function serviceCurrencyMinorUnits(currency: ServiceCurrency): number {
  const cached = minorUnitsCache.get(currency);
  if (cached !== undefined) return cached;
  const resolved = new Intl.NumberFormat("en", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).resolvedOptions().maximumFractionDigits;
  const digits = resolved ?? 2;
  minorUnitsCache.set(currency, digits);
  return digits;
}

/**
 * O ICU só conhece símbolo curto de moeda latino-americana no locale nativo:
 * em `pt-BR` o sol peruano sai como "PEN 10,00". Esta tabela cobre só esse
 * buraco — onde o ICU tem símbolo, ele continua mandando.
 */
const SYMBOL_FALLBACK: Partial<Record<ServiceCurrency, string>> = {
  pen: "S/",
  bob: "Bs",
  gtq: "Q",
  crc: "₡",
  dop: "RD$",
  pyg: "₲",
  uyu: "$U",
  cop: "$",
  clp: "$",
  ars: "$",
  mxn: "$",
};

function partsFor(
  minor: number,
  currency: ServiceCurrency,
  locale?: UiLocale | string | null,
): Intl.NumberFormatPart[] {
  const digits = serviceCurrencyMinorUnits(currency);
  const amount = (Number.isFinite(minor) ? minor : 0) / 10 ** digits;
  return new Intl.NumberFormat(localeToBcp47(parseUiLocale(locale)), {
    style: "currency",
    currency: currency.toUpperCase(),
    // Sem isto o es-419 imprime "MXN 150" em vez de "$150".
    currencyDisplay: "narrowSymbol",
  }).formatToParts(amount);
}

/** Troca o código cru pelo símbolo quando o ICU não tem um. */
function withSymbol(parts: Intl.NumberFormatPart[], currency: ServiceCurrency): string {
  const code = currency.toUpperCase();
  const fallback = SYMBOL_FALLBACK[currency];
  return parts
    .map((p) => (p.type === "currency" && p.value === code && fallback ? fallback : p.value))
    .join("");
}

/** Valor guardado no banco (menor unidade) → texto para o cliente final. */
export function formatServiceMoney(
  minor: number,
  currency: ServiceCurrency,
  locale?: UiLocale | string | null,
): string {
  return withSymbol(partsFor(minor, currency, locale), currency);
}

/** Texto digitado no campo de preço → menor unidade. Só os dígitos contam. */
export function serviceMoneyToMinor(input: string): number {
  const digits = input.replace(/\D/g, "");
  if (!digits) return 0;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Menor unidade → texto do campo, sem símbolo (o símbolo fica ao lado). */
export function serviceMoneyInputValue(
  minor: number,
  currency: ServiceCurrency,
  locale?: UiLocale | string | null,
): string {
  const digits = serviceCurrencyMinorUnits(currency);
  const amount = (Number.isFinite(minor) ? minor : 0) / 10 ** digits;
  return new Intl.NumberFormat(localeToBcp47(parseUiLocale(locale)), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount);
}

/** Só o símbolo, para o prefixo do input (era `R$` cravado). */
export function serviceCurrencySymbol(
  currency: ServiceCurrency,
  locale?: UiLocale | string | null,
): string {
  const code = currency.toUpperCase();
  const found = partsFor(0, currency, locale).find((p) => p.type === "currency")?.value;
  if (!found || found === code) return SYMBOL_FALLBACK[currency] ?? code;
  return found;
}
