/**
 * Comissão de afiliado: puro, sem I/O. Centavos e bps — nunca float.
 * Arredonda para baixo (nunca a favor do afiliado).
 */
import { GUARANTEE_MS } from "@/lib/stripe-guarantee";

export const MIN_PAYOUT_DAY = 1;
export const MAX_PAYOUT_DAY = 28;
export const DEFAULT_PAYOUT_DAY = 10;
export const MAX_BPS = 10_000;
export const AFF_COOKIE_KEY = "cz:aff";
export const AFF_COOKIE_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export type AffiliateCommissionKind = "first" | "recurring" | "upgrade" | "void_adjust";
export type AffiliateCommissionStatus = "hold" | "due" | "paid" | "void";
export type AffiliateStatus = "invited" | "active" | "blocked";
export type AffiliateAttributionSource = "link" | "manual";
export type AffiliatePersonType = "pf" | "pj";

export function parseBps(raw: unknown): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > MAX_BPS) {
    throw new Error("Taxa deve ser um inteiro de 0 a 10000 bps (100,00%).");
  }
  return n;
}

/** 10 → 1000 bps. Aceita vírgula. */
export function percentToBps(raw: unknown): number {
  const n = typeof raw === "number" ? raw : Number(String(raw).trim().replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > 100) {
    throw new Error("Informe a porcentagem de 0 a 100.");
  }
  return parseBps(Math.round(n * 100));
}

export function bpsToPercent(bps: number): number {
  return parseBps(bps) / 100;
}

export function parsePayoutDay(raw: unknown): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isInteger(n) || n < MIN_PAYOUT_DAY || n > MAX_PAYOUT_DAY) {
    throw new Error("Dia de repasse deve ser entre 1 e 28.");
  }
  return n;
}

/** floor(amount * bps / 10000). */
export function commissionCents(amountPaidCents: number, bps: number): number {
  if (!Number.isFinite(amountPaidCents) || amountPaidCents <= 0) return 0;
  if (!Number.isFinite(bps) || bps <= 0) return 0;
  return Math.floor((Math.trunc(amountPaidCents) * Math.trunc(bps)) / MAX_BPS);
}

export function bpsForKind(
  kind: AffiliateCommissionKind,
  firstMonthBps: number,
  recurringBps: number,
): number {
  if (kind === "first") return firstMonthBps;
  if (kind === "void_adjust") return 0;
  return recurringBps;
}

export function commissionKind(
  billingReason: string | null | undefined,
  alreadyHasFirst: boolean,
): AffiliateCommissionKind {
  if (billingReason === "subscription_update") return "upgrade";
  if (alreadyHasFirst) return "recurring";
  return "first";
}

export function initialCommissionStatus(kind: AffiliateCommissionKind): AffiliateCommissionStatus {
  return kind === "first" ? "hold" : "due";
}

export function shouldReleaseHold(createdAtMs: number, nowMs = Date.now()): boolean {
  if (!Number.isFinite(createdAtMs)) return false;
  return nowMs - createdAtMs >= GUARANTEE_MS;
}

function utcYmd(d: Date): { y: number; m: number; day: number } {
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), day: d.getUTCDate() };
}

function utcDate(y: number, monthIndex: number, day: number): Date {
  return new Date(Date.UTC(y, monthIndex, day, 0, 0, 0, 0));
}

export function startOfUtcDay(d: Date): Date {
  const { y, m, day } = utcYmd(d);
  return utcDate(y, m, day);
}

/** Primeiro payout_day em UTC em ou após `from` (mesmo dia conta). */
export function nextPayoutOnOrAfter(from: Date, payoutDay: number): Date {
  const day = parsePayoutDay(payoutDay);
  const { y, m, day: d } = utcYmd(from);
  if (d <= day) return utcDate(y, m, day);
  return utcDate(y, m + 1, day);
}

/** Data do lote em que uma comissão `due` entra. */
export function payoutCycleDate(becameDueAt: Date, payoutDay: number): Date {
  return nextPayoutOnOrAfter(becameDueAt, payoutDay);
}

/**
 * Paga agora (incluindo atraso): o dia do ciclo já chegou ou passou.
 * Hold nunca deve ser passado aqui.
 */
export function isPayableNow(becameDueAt: Date, payoutDay: number, today: Date): boolean {
  const cycle = payoutCycleDate(becameDueAt, payoutDay);
  return startOfUtcDay(cycle).getTime() <= startOfUtcDay(today).getTime();
}

/** A comissão `due` entra no lote cujo payout_day cai no mês de `cycleMonth` (UTC). */
export function belongsToPayoutCycle(
  becameDueAt: Date,
  payoutDay: number,
  cycleMonth: Date,
): boolean {
  const cycle = payoutCycleDate(becameDueAt, payoutDay);
  const expected = utcDate(
    cycleMonth.getUTCFullYear(),
    cycleMonth.getUTCMonth(),
    parsePayoutDay(payoutDay),
  );
  return startOfUtcDay(cycle).getTime() === startOfUtcDay(expected).getTime();
}

/** Webhook retried / taxa 0: não grava linha. */
export function canInsertCommissionRow(opts: {
  alreadyHasInvoice: boolean;
  amountPaidCents: number;
  commissionCents: number;
}): boolean {
  if (opts.alreadyHasInvoice) return false;
  if (opts.amountPaidCents <= 0) return false;
  if (opts.commissionCents <= 0) return false;
  return true;
}

export const COMMISSION_KIND_LABEL: Record<AffiliateCommissionKind, string> = {
  first: "1ª mensalidade",
  recurring: "Recorrência",
  upgrade: "Upgrade",
  void_adjust: "Estorno",
};

export const COMMISSION_STATUS_LABEL: Record<AffiliateCommissionStatus, string> = {
  hold: "Garantia",
  due: "A pagar",
  paid: "Pago",
  void: "Cancelado",
};

export function affiliatePublicLink(code: string): string {
  return `https://www.chatzen.online/r/${code}`;
}

export function normalizeAffiliateCode(raw: string): string {
  const code = raw.trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
  if (code.length < 3 || code.length > 32) {
    throw new Error("Código do afiliado: 3 a 32 caracteres (letras, números, hífen).");
  }
  return code;
}

export type AffCookie = { code: string; exp: number };

export function serializeAffCookie(code: string, nowMs = Date.now()): string {
  const payload: AffCookie = { code: normalizeAffiliateCode(code), exp: nowMs + AFF_COOKIE_TTL_MS };
  return JSON.stringify(payload);
}

export function parseAffCookie(raw: string | null | undefined, nowMs = Date.now()): string | null {
  if (!raw) return null;
  try {
    const j = JSON.parse(raw) as AffCookie;
    if (typeof j?.code !== "string" || typeof j.exp !== "number") return null;
    if (j.exp <= nowMs) return null;
    return normalizeAffiliateCode(j.code);
  } catch {
    return null;
  }
}

export function canBindAttribution(opts: {
  lockedAt: string | null | undefined;
  existingAffiliateId: string | null | undefined;
  alreadyPaid: boolean;
}): { ok: true } | { ok: false; reason: string } {
  if (opts.lockedAt || opts.existingAffiliateId || opts.alreadyPaid) {
    return { ok: false, reason: "Este workspace já tem afiliado travado." };
  }
  return { ok: true };
}

export function persistReferralCode(raw: string | null | undefined): void {
  if (typeof window === "undefined" || !raw) return;
  try {
    localStorage.setItem(AFF_COOKIE_KEY, serializeAffCookie(raw));
  } catch {
    /* ignore */
  }
}

export function readStoredReferralCode(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return parseAffCookie(localStorage.getItem(AFF_COOKIE_KEY));
  } catch {
    return null;
  }
}

export function persistReferralFromSearch(search: URLSearchParams): void {
  persistReferralCode(search.get("ref"));
}

export function digitsOnly(raw: string): string {
  return raw.replace(/\D/g, "");
}

export function parsePersonType(raw: unknown): AffiliatePersonType {
  if (raw === "pf" || raw === "pj") return raw;
  throw new Error("Informe se é pessoa física ou jurídica.");
}

export function parseTaxId(personType: AffiliatePersonType, raw: string): string {
  const digits = digitsOnly(raw);
  if (personType === "pf" && digits.length !== 11) {
    throw new Error("CPF deve ter 11 dígitos.");
  }
  if (personType === "pj" && digits.length !== 14) {
    throw new Error("CNPJ deve ter 14 dígitos.");
  }
  return digits;
}

export function parseAffiliatePhone(raw: string): string {
  const digits = digitsOnly(raw);
  if (digits.length < 10 || digits.length > 13) {
    throw new Error("Informe um telefone com DDD.");
  }
  return digits;
}

export function parsePixKey(raw: string): string {
  const key = raw.trim();
  if (key.length < 5 || key.length > 120) {
    throw new Error("Informe a chave PIX.");
  }
  return key;
}

export function isRecebedorComplete(opts: {
  personType: string | null | undefined;
  legalName: string | null | undefined;
  taxId: string | null | undefined;
  phone: string | null | undefined;
  pixKey: string | null | undefined;
  pixKeyType: string | null | undefined;
}): boolean {
  try {
    const personType = parsePersonType(opts.personType);
    const name = (opts.legalName ?? "").trim();
    if (name.length < 2) return false;
    parseTaxId(personType, opts.taxId ?? "");
    parseAffiliatePhone(opts.phone ?? "");
    parsePixKey(opts.pixKey ?? "");
    if (!(opts.pixKeyType ?? "").trim()) return false;
    return true;
  } catch {
    return false;
  }
}

export function canShowSalesLink(status: AffiliateStatus, code: string | null | undefined): boolean {
  return status === "active" && Boolean(code && code.length >= 3);
}

/** Slug a partir do nome; o servidor resolve colisão. */
export function suggestAffiliateCode(legalName: string): string {
  const base = legalName
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  if (base.length >= 3) return base;
  return "aff";
}
