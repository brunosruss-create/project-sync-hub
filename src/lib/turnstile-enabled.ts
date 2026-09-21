/**
 * Turnstile no cadastro. Desligue com `VITE_TURNSTILE=false`.
 * Sem site key = sem widget (localhost / preview antigo).
 */
export function isTurnstileEnabled(): boolean {
  if (import.meta.env.VITE_TURNSTILE === "false") return false;
  const key = import.meta.env.VITE_TURNSTILE_SITE_KEY;
  return typeof key === "string" && key.trim().length > 0;
}

export function turnstileSiteKey(): string | null {
  if (!isTurnstileEnabled()) return null;
  return import.meta.env.VITE_TURNSTILE_SITE_KEY.trim();
}
