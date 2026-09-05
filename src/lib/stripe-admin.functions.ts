import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

async function assertSuperAdmin(userId: string) {
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "super_admin")
    .maybeSingle();
  if (!data) throw new Error("Acesso negado");
}

export const getStripeAdminSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context.userId);
    const { loadStripeConfig, maskSecret } = await import("@/lib/stripe-settings.server");
    const { stripeCatalogReady } = await import("@/lib/stripe-plan");
    const { appPublicUrl } = await import("@/lib/stripe.server");
    const cfg = await loadStripeConfig();
    const catalogReady = stripeCatalogReady(cfg);
    const webhookReady = Boolean(cfg.STRIPE_WEBHOOK_SECRET);
    return {
      secretKey: maskSecret(cfg.STRIPE_SECRET_KEY),
      webhookSecret: maskSecret(cfg.STRIPE_WEBHOOK_SECRET),
      prices: {
        comecar: cfg.STRIPE_PRICE_COMECAR || null,
        recepcao: cfg.STRIPE_PRICE_RECEPCAO || null,
        operacao: cfg.STRIPE_PRICE_OPERACAO || null,
      },
      portalConfigurationId: cfg.STRIPE_PORTAL_CONFIGURATION_ID || null,
      catalogReady,
      webhookReady,
      ready: catalogReady && webhookReady,
      appUrl: appPublicUrl(),
    };
  });

export const saveStripeAdminSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        secretKey: z.string().optional(),
        webhookSecret: z.string().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.userId);
    const { saveStripeSettings } = await import("@/lib/stripe-settings.server");
    const patch: Partial<Record<"stripe_secret_key" | "stripe_webhook_secret", string>> = {};
    const secret = data.secretKey?.trim() ?? "";
    const webhook = data.webhookSecret?.trim() ?? "";
    if (secret) {
      if (!secret.startsWith("sk_test_") && !secret.startsWith("sk_live_")) {
        throw new Error("A chave secreta deve começar com sk_test_ ou sk_live_.");
      }
      patch.stripe_secret_key = secret;
    }
    if (webhook) {
      if (!webhook.startsWith("whsec_")) {
        throw new Error("O signing secret do webhook deve começar com whsec_.");
      }
      patch.stripe_webhook_secret = webhook;
    }
    if (Object.keys(patch).length === 0) {
      throw new Error("Cole a chave secreta ou o signing secret para salvar.");
    }
    await saveStripeSettings(patch);
    return { ok: true as const };
  });

export const ensureStripeCatalogAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context.userId);
    const stripe = await import("@/lib/stripe.server");
    return stripe.ensureStripeCatalog();
  });
