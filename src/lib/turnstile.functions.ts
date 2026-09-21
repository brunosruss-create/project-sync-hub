import { createServerFn } from "@tanstack/react-start";
import { assertTurnstileForPublicAuth } from "@/lib/turnstile.server";

/** Valida Turnstile antes do Google OAuth no signup (não cria usuário). */
export const verifyTurnstileForAuth = createServerFn({ method: "POST" })
  .inputValidator((data: { turnstileToken?: string }) => data)
  .handler(async ({ data }) => {
    await assertTurnstileForPublicAuth(data.turnstileToken);
    return { ok: true as const };
  });
