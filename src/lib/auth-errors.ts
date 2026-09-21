/** Mensagens e decisões do Auth (cadastro e-mail/senha) — puro, testável. */

export const AUTH_MSG_RATE_LIMIT =
  "Aguarde alguns segundos e tente de novo. Se a conta já foi criada, use Entrar.";

export const AUTH_MSG_ALREADY_WRONG_PASSWORD =
  "Esta conta já existe. Use Entrar com o mesmo e-mail e senha.";

export function isAuthRateLimit(message: string | null | undefined): boolean {
  return /only request this after|rate limit|too many requests|429/i.test(message ?? "");
}

export function isAlreadyRegistered(message: string | null | undefined): boolean {
  return /already registered|user already exists|already been registered|email address is already/i.test(
    message ?? "",
  );
}

export function mapAuthErrorToPt(message: string | null | undefined): string {
  const raw = (message ?? "").trim();
  const after = raw.match(/after\s+(\d+)\s+seconds?/i);
  if (isAuthRateLimit(raw)) {
    if (after?.[1]) {
      return `Aguarde ${after[1]} segundos e tente de novo. Se a conta já foi criada, use Entrar.`;
    }
    return AUTH_MSG_RATE_LIMIT;
  }
  if (isAlreadyRegistered(raw)) return AUTH_MSG_ALREADY_WRONG_PASSWORD;
  return raw || "Não foi possível criar a conta.";
}

/** Depois de um signUp falho: tenta login se o Auth disse que o e-mail já existe. */
export function shouldSignInAfterSignupError(message: string | null | undefined): boolean {
  if (isAlreadyRegistered(message)) return true;
  return /já existe um usuário com este e-mail/i.test(message ?? "");
}
