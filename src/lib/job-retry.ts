/** Falha transitória da fila: devolve o job sem gastar tentativa. */
export class RetryableJobError extends Error {
  readonly retryAfterMs: number;

  constructor(message: string, retryAfterMs: number) {
    super(message);
    this.name = "RetryableJobError";
    this.retryAfterMs = retryAfterMs;
  }
}

const RETRYABLE_STATUSES = new Set([429, 500, 503]);
const DEFAULT_RETRY_MS = 30_000;
const MIN_RETRY_MS = 20_000;
const MAX_RETRY_MS = 60_000;

export function isRetryableHttpStatus(status: number): boolean {
  return RETRYABLE_STATUSES.has(status);
}

export function httpStatusFromErrorMessage(message: string): number | null {
  const m = /\bHTTP\s+(\d{3})\b/i.exec(message);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function clampRetryMs(ms: number): number {
  return Math.min(MAX_RETRY_MS, Math.max(MIN_RETRY_MS, Math.round(ms)));
}

/** Segundos no header Retry-After; datas HTTP caem no default. */
function parseRetryAfterHeader(header: string | null | undefined): number | null {
  if (!header) return null;
  const trimmed = header.trim();
  if (!trimmed) return null;
  const seconds = Number(trimmed);
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  return seconds * 1000;
}

/**
 * Atraso para 429/500/503. `null` se o status não for retentável.
 * Sem Retry-After: 30s. Com header em segundos: honra, preso em 20–60s.
 */
export function retryAfterMsFromHttp(
  status: number,
  retryAfterHeader?: string | null,
): number | null {
  if (!isRetryableHttpStatus(status)) return null;
  const fromHeader = parseRetryAfterHeader(retryAfterHeader);
  return clampRetryMs(fromHeader ?? DEFAULT_RETRY_MS);
}

export function retryableErrorFromHttp(
  status: number,
  retryAfterHeader?: string | null,
): RetryableJobError | null {
  const delay = retryAfterMsFromHttp(status, retryAfterHeader);
  if (delay == null) return null;
  return new RetryableJobError(`HTTP ${status}`, delay);
}
