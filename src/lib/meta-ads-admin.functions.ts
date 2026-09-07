import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { isLikelyPixelId } from "@/lib/meta-ads";

async function assertSuperAdmin(userId: string) {
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "super_admin")
    .maybeSingle();
  if (!data) throw new Error("Acesso negado");
}

export const getMetaAdsAdminSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context.userId);
    const { loadMetaAdsConfig } = await import("@/lib/meta-ads-settings.server");
    const { maskSecret } = await import("@/lib/stripe-settings.server");
    const cfg = await loadMetaAdsConfig();
    return {
      pixelId: cfg.META_PIXEL_ID || null,
      accessToken: maskSecret(cfg.META_CAPI_ACCESS_TOKEN),
      testEventCode: cfg.META_CAPI_TEST_EVENT_CODE || null,
      pixelReady: Boolean(cfg.META_PIXEL_ID),
      capiReady: Boolean(cfg.META_PIXEL_ID && cfg.META_CAPI_ACCESS_TOKEN),
    };
  });

export const saveMetaAdsAdminSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        pixelId: z.string().optional(),
        accessToken: z.string().optional(),
        testEventCode: z.string().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.userId);
    const { saveMetaAdsSettings } = await import("@/lib/meta-ads-settings.server");
    const patch: Partial<
      Record<"meta_pixel_id" | "meta_capi_access_token" | "meta_capi_test_event_code", string>
    > = {};

    const pixel = data.pixelId?.trim() ?? "";
    if (pixel) {
      if (!isLikelyPixelId(pixel)) {
        throw new Error("O Pixel ID deve ter só números (Events Manager → fonte de dados).");
      }
      patch.meta_pixel_id = pixel;
    }

    const token = data.accessToken?.trim() ?? "";
    if (token) {
      if (token.length < 20) {
        throw new Error("O token da Conversions API parece curto demais.");
      }
      patch.meta_capi_access_token = token;
    }

    if (data.testEventCode !== undefined) {
      const code = data.testEventCode.trim();
      if (code && !/^TEST[A-Za-z0-9]+$/i.test(code)) {
        throw new Error("O código de teste deve parecer com TEST12345.");
      }
      patch.meta_capi_test_event_code = code;
    }

    if (Object.keys(patch).length === 0) {
      throw new Error("Cole o Pixel ID, o token ou o código de teste para salvar.");
    }
    await saveMetaAdsSettings(patch);
    return { ok: true as const };
  });
