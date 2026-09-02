import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertWorkspaceCapability } from "@/lib/workspace-capabilities.server";
import { zernioPublishing } from "@/lib/zernio-publishing.server";
import { requireSocialAccountOfWorkspace } from "@/lib/zernio-tenant.server";

export const getInstagramIceBreakers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ accountId: z.string().min(1) }).parse(input))
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    await requireSocialAccountOfWorkspace(context.userId, data.accountId);
    const raw = await zernioPublishing.getInstagramIceBreakers(data.accountId);
    return { ice_breakers: raw?.ice_breakers ?? raw?.iceBreakers ?? [] };
  });

export const saveInstagramIceBreakers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        accountId: z.string().min(1),
        questions: z.array(z.string().min(1).max(80)).max(4),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    await requireSocialAccountOfWorkspace(context.userId, data.accountId);
    await zernioPublishing.setInstagramIceBreakers(
      data.accountId,
      data.questions.map((question) => ({ question, payload: question })),
    );
    return { ok: true };
  });

export const getFacebookMessengerMenu = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ accountId: z.string().min(1) }).parse(input))
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    await requireSocialAccountOfWorkspace(context.userId, data.accountId);
    return { menu: await zernioPublishing.getMessengerMenu(data.accountId) };
  });

export const saveFacebookMessengerMenu = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        accountId: z.string().min(1),
        title: z.string().min(1).max(30),
        payload: z.string().min(1).max(80),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    await requireSocialAccountOfWorkspace(context.userId, data.accountId);
    await zernioPublishing.setMessengerMenu(data.accountId, {
      locale: "default",
      call_to_actions: [{ type: "postback", title: data.title, payload: data.payload }],
    });
    return { ok: true };
  });
