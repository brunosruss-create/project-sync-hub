import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { PRODUCT_PLAN_IDS } from "@/lib/workspace-plan";

export const reportCheckoutConversion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        eventId: z.string().min(8).max(200),
        plan: z.enum(PRODUCT_PLAN_IDS),
        fbp: z.string().max(200).optional(),
        fbc: z.string().max(500).optional(),
        sourceUrl: z.string().max(2000).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { reportCheckoutConversionServer } = await import("@/lib/meta-ads-conversion.server");
    return reportCheckoutConversionServer({
      ...data,
      email: context.user.email,
    });
  });
