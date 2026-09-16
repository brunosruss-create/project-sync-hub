import { isUiLocale, parseUiLocale, type UiLocale } from "./locales";

export const PUBLIC_LOCALE_COOKIE = "chatzen_lang";
export const PUBLIC_LOCALE_QUERY = "lang";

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

/** query > path /en|/es > cookie > idioma do browser > pt. */
export function resolvePublicLocale(input?: {
  search?: string;
  pathname?: string;
  cookie?: string | null;
}): UiLocale {
  const search =
    input?.search ?? (typeof window === "undefined" ? "" : window.location.search);
  const pathname =
    input?.pathname ?? (typeof window === "undefined" ? "/" : window.location.pathname);
  const cookie =
    input?.cookie !== undefined
      ? input.cookie
      : readCookie(PUBLIC_LOCALE_COOKIE);

  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const fromQuery = params.get(PUBLIC_LOCALE_QUERY);
  if (isUiLocale(fromQuery)) return fromQuery;

  const fromPath = localeFromPathname(pathname);
  if (fromPath) return fromPath;

  if (isUiLocale(cookie)) return cookie;

  return detectBrowserLocale();
}

export function persistPublicLocale(locale: UiLocale) {
  writePublicLocaleCookie(parseUiLocale(locale));
}
