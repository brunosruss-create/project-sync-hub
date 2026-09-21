import { createServerFn } from "@tanstack/react-start";
import { registerPublicOwnerSignup } from "@/lib/public-signup.server";
import { assertTurnstileForPublicAuth } from "@/lib/turnstile.server";

export const registerPublicSignup = createServerFn({ method: "POST" })
  .inputValidator(
    (data: { email: string; password: string; fullName: string; turnstileToken?: string }) => data,
  )
  .handler(async ({ data }) => {
    await assertTurnstileForPublicAuth(data.turnstileToken);
    await registerPublicOwnerSignup({
      email: data.email,
      password: data.password,
      fullName: data.fullName,
    });
    return { ok: true as const };
  });
