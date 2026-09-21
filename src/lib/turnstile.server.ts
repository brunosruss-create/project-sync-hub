import { getRequestHeader } from "@tanstack/react-start/server";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export const TURNSTILE_MSG_VERIFY_FAIL =
  "Não foi possível validar a verificação. Tente de novo.";
export const TURNSTILE_MSG_NOT_CONFIGURED = "Proteção anti-bot não configurada.";

function turnstileDisabled(env: NodeJS.Dict<string> = process.env): boolean {
  return env.VITE_TURNSTILE === "false";
}

function secretKey(env: NodeJS.Dict<string> = process.env): string {
  return env.TURNSTILE_SECRET_KEY?.trim() ?? "";
}

function siteKeyConfigured(env: NodeJS.Dict<string> = process.env): boolean {
  return Boolean(env.VITE_TURNSTILE_SITE_KEY?.trim());
}

/** Servidor exige token válido antes de criar conta / validar OAuth. */
export function isTurnstileEnforced(env: NodeJS.Dict<string> = process.env): boolean {
  if (turnstileDisabled(env)) return false;
  return secretKey(env).length > 0;
}

/** Site key no build sem secret no servidor — falha fechada. */
export function isTurnstileMisconfigured(env: NodeJS.Dict<string> = process.env): boolean {
  if (turnstileDisabled(env)) return false;
  if (!siteKeyConfigured(env)) return false;
  return secretKey(env).length === 0;
}

export function requestClientIp(): string | undefined {
  const forwarded = getRequestHeader("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const cf = getRequestHeader("cf-connecting-ip")?.trim();
  return cf || undefined;
}

type SiteverifyResponse = { success?: boolean; "error-codes"?: string[] };

export async function verifyTurnstileToken(
  token: string,
  opts?: { remoteIp?: string; fetchImpl?: typeof fetch; secret?: string },
): Promise<void> {
  const secret = opts?.secret ?? secretKey();
  if (!secret) return;

  const body = new URLSearchParams({
    secret,
    response: token.trim(),
  });
  let ip = opts?.remoteIp;
  if (ip === undefined) {
    try {
      ip = requestClientIp();
    } catch {
      ip = undefined;
    }
  }
  if (ip) body.set("remoteip", ip);

  const fetchFn = opts?.fetchImpl ?? fetch;
  const res = await fetchFn(SITEVERIFY_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) {
    throw new Error(TURNSTILE_MSG_VERIFY_FAIL);
  }
  const json = (await res.json()) as SiteverifyResponse;
  if (!json.success) {
    throw new Error(TURNSTILE_MSG_VERIFY_FAIL);
  }
}

/** Gate único para cadastro e Google no signup. */
export async function assertTurnstileForPublicAuth(
  turnstileToken: string | null | undefined,
  env: NodeJS.Dict<string> = process.env,
): Promise<void> {
  if (isTurnstileMisconfigured(env)) {
    throw new Error(TURNSTILE_MSG_NOT_CONFIGURED);
  }
  if (!isTurnstileEnforced(env)) return;
  if (!turnstileToken?.trim()) {
    throw new Error(TURNSTILE_MSG_VERIFY_FAIL);
  }
  await verifyTurnstileToken(turnstileToken, { secret: secretKey(env) });
}
