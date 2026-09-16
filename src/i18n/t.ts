import { en } from "./messages/en";
import { es } from "./messages/es";
import { pt } from "./messages/pt";
import type { Messages } from "./messages/shape";
import { localeToBcp47, parseUiLocale, type UiLocale } from "./locales";

export type { Messages };
export type MessageKey = Leaves<typeof pt>;

type Leaves<T, P extends string = ""> = T extends string
  ? P extends ""
    ? never
    : P
  : {
      [K in keyof T & string]: Leaves<T[K], P extends "" ? K : `${P}.${K}`>;
    }[keyof T & string];

const CATALOGS: Record<UiLocale, Messages> = { pt, en, es };

export function flattenMessages(tree: unknown, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  if (!tree || typeof tree !== "object") return out;
  for (const [k, v] of Object.entries(tree as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out[path] = v;
    else Object.assign(out, flattenMessages(v, path));
  }
  return out;
}

function lookup(tree: unknown, key: string): string | undefined {
  let cur: unknown = tree;
  for (const part of key.split(".")) {
    if (!cur || typeof cur !== "object" || !(part in cur)) return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return typeof cur === "string" ? cur : undefined;
}

function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) =>
    vars[name] == null ? `{${name}}` : String(vars[name]),
  );
}

/** Sempre cai no PT se a chave faltar. Nunca devolve a chave crua. */
export function t(
  locale: UiLocale | string | null | undefined,
  key: MessageKey,
  vars?: Record<string, string | number>,
): string {
  const loc = parseUiLocale(locale);
  const fromLocale = lookup(CATALOGS[loc], key);
  const fromPt = lookup(CATALOGS.pt, key);
  const raw = fromLocale ?? fromPt ?? "";
  return interpolate(raw, vars);
}

export function formatDate(
  locale: UiLocale | string | null | undefined,
  date: Date,
  timeZone?: string | null,
): string {
  const loc = parseUiLocale(locale);
  const tz = timeZone && String(timeZone).trim() ? String(timeZone) : "America/Sao_Paulo";
  return date.toLocaleString(localeToBcp47(loc), {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: tz,
  });
}

export function formatRelative(
  locale: UiLocale | string | null | undefined,
  dateIso: string | null,
): string {
  if (!dateIso) return "—";
  const loc = parseUiLocale(locale);
  const d = new Date(dateIso);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return t(loc, "channels.relative.now");
  if (diff < 3600) return t(loc, "channels.relative.minutes", { n: Math.floor(diff / 60) });
  if (diff < 86400) return t(loc, "channels.relative.hours", { n: Math.floor(diff / 3600) });
  return t(loc, "channels.relative.days", { n: Math.floor(diff / 86400) });
}

export function catalogKeyDiff(): { locale: UiLocale; missing: string[]; extra: string[] }[] {
  const ptKeys = new Set(Object.keys(flattenMessages(pt)));
  return (["en", "es"] as const).map((locale) => {
    const keys = new Set(Object.keys(flattenMessages(CATALOGS[locale])));
    return {
      locale,
      missing: [...ptKeys].filter((k) => !keys.has(k)).sort(),
      extra: [...keys].filter((k) => !ptKeys.has(k)).sort(),
    };
  });
}
