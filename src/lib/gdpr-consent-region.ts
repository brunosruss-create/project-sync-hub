/** UE + EEE (IS, LI, NO) + GB/UK — região com recusa explícita de cookies de anúncio. */
const GDPR_CONSENT_COUNTRIES = new Set([
  "AT",
  "BE",
  "BG",
  "HR",
  "CY",
  "CZ",
  "DK",
  "EE",
  "FI",
  "FR",
  "DE",
  "GR",
  "HU",
  "IE",
  "IT",
  "LV",
  "LT",
  "LU",
  "MT",
  "NL",
  "PL",
  "PT",
  "RO",
  "SK",
  "SI",
  "ES",
  "SE",
  "IS",
  "LI",
  "NO",
  "GB",
  "UK",
]);

export function isGdprConsentRegion(country: string | null | undefined): boolean {
  if (!country?.trim()) return false;
  return GDPR_CONSENT_COUNTRIES.has(country.trim().toUpperCase());
}

/**
 * Dois botões (aceitar + só essenciais) só quando o país **conhecido** é UE/EEE/UK.
 * Geo desconhecida (localhost, etc.) = um botão — alinhado ao copy “fora da Europa”.
 */
export function requiresRejectCookieOption(country: string | null | undefined): boolean {
  if (!country?.trim()) return false;
  return isGdprConsentRegion(country);
}
