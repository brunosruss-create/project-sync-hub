import { isUiLocale, parseUiLocale, type UiLocale } from "./locales";

export const PUBLIC_LOCALE_COOKIE = "chatzen_lang";
export const PUBLIC_LOCALE_QUERY = "lang";
/** Preenchido na landing a partir do país da Vercel — só 1ª visita, sem cookie. */
export const PUBLIC_GEO_COUNTRY_KEY = "chatzen_geo_country";

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const parts = document.cookie.split("; ");
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (decodeURIComponent(part.slice(0, eq)) === name) {
      return decodeURIComponent(part.slice(eq + 1));
    }
  }
  return null;
}

export function writePublicLocaleCookie(locale: UiLocale) {
  if (typeof document === "undefined") return;
  const maxAge = 60 * 60 * 24 * 365;
  document.cookie = `${PUBLIC_LOCALE_COOKIE}=${locale}; path=/; max-age=${maxAge}; SameSite=Lax`;
}

export function detectBrowserLocale(): UiLocale {
  if (typeof navigator === "undefined") return "pt";
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const raw of langs) {
    const lower = String(raw || "").toLowerCase();
    if (lower.startsWith("pt")) return "pt";
    if (lower.startsWith("es")) return "es";
    if (lower.startsWith("en")) return "en";
  }
  return "pt";
}

export function localeFromPathname(pathname: string): UiLocale | null {
  if (pathname === "/en" || pathname.startsWith("/en/")) return "en";
  if (pathname === "/es" || pathname.startsWith("/es/")) return "es";
  return null;
}

export function publicHomePath(locale: UiLocale): string {
  if (locale === "en") return "/en";
  if (locale === "es") return "/es";
  return "/";
}

/** URL da home pública sem ?lang= (evita travar o seletor). */
export function publicLocaleHref(locale: UiLocale, search = ""): string {
  const path = publicHomePath(locale);
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  params.delete(PUBLIC_LOCALE_QUERY);
  const q = params.toString();
  return q ? `${path}?${q}` : path;
}

function readGeoCountryHint(): string | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(PUBLIC_GEO_COUNTRY_KEY);
    return raw?.trim() || null;
  } catch {
    return null;
  }
}

export function persistGeoCountryHint(country: string | null | undefined) {
  if (typeof sessionStorage === "undefined" || !country?.trim()) return;
  try {
    sessionStorage.setItem(PUBLIC_GEO_COUNTRY_KEY, country.trim().toUpperCase());
    window.dispatchEvent(new Event("chatzen:geo-country-hint"));
  } catch {
    /* quota / modo privado */
  }
}

/** País da borda (Vercel) → idioma provável quando não há cookie nem ?lang=. */
export function localeFromCountry(country: string | null | undefined): UiLocale | null {
  if (!country?.trim()) return null;
  const c = country.trim().toUpperCase();
  if (c === "BR") return "pt";
  if (c === "PT") return "pt";
  if (
    [
      "MX",
      "AR",
      "CL",
      "CO",
      "PE",
      "ES",
      "UY",
      "PY",
      "BO",
      "EC",
      "VE",
      "CR",
      "PA",
      "GT",
      "HN",
      "SV",
      "NI",
      "DO",
      "PR",
    ].includes(c)
  ) {
    return "es";
  }
  if (["US", "GB", "CA", "AU", "NZ", "IE"].includes(c)) return "en";
  return null;
}

/**
 * path /en|/es > cookie (escolha salva) > ?lang= (link de campanha) >
 * país (1ª visita) > idioma do browser > pt.
 */
export function resolvePublicLocale(input?: {
  search?: string;
  cookie?: string | null;
  pathname?: string;
  geoCountry?: string | null;
}): UiLocale {
  const search =
    input?.search ?? (typeof window === "undefined" ? "" : window.location.search);
  const pathname =
    input?.pathname ?? (typeof window === "undefined" ? "/" : window.location.pathname);
  const cookie =
    input?.cookie !== undefined
      ? input.cookie
      : readCookie(PUBLIC_LOCALE_COOKIE);

  const fromPath = localeFromPathname(pathname);
  if (fromPath) return fromPath;

  if (isUiLocale(cookie)) return cookie;

  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const fromQuery = params.get(PUBLIC_LOCALE_QUERY);
  if (isUiLocale(fromQuery)) return fromQuery;

  const geo = input?.geoCountry !== undefined ? input.geoCountry : readGeoCountryHint();
  const fromCountry = localeFromCountry(geo);
  if (fromCountry) return fromCountry;

  return detectBrowserLocale();
}

export function persistPublicLocale(locale: UiLocale) {
  writePublicLocaleCookie(parseUiLocale(locale));
}
