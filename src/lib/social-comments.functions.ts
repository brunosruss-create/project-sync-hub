import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertWorkspaceCapability } from "@/lib/workspace-capabilities.server";
import { zernioPublishing } from "@/lib/zernio-publishing.server";
import { isFacebookGraphPostId } from "@/features/social-compose/social-session";
import { requireSocialAccountOfWorkspace } from "@/lib/zernio-tenant.server";
import {
  instagramPostIdFromZernioPlatforms,
  unwrapZernioPost,
} from "@/lib/zernio-post-shape";

async function resolvePublishedTarget(
  userId: string,
  postId: string,
  platform: "instagram" | "facebook" | "youtube",
) {
  const { data: target } = await supabaseAdmin
    .from("social_post_targets")
    .select(
      "id,status,platform,platform_post_id,zernio_post_id,zernio_target_id,social_account_connection_id",
    )
    .eq("post_id", postId)
    .eq("owner_user_id", userId)
    .eq("platform", platform)
    .maybeSingle();
  if (!target) throw new Error("Destino não encontrado.");
  if ((target as any).status !== "published") {
    throw new Error("Só dá para ver comentários depois de publicado.");
  }

  const { data: conn } = await supabaseAdmin
    .from("social_account_connections")
    .select("account_id")
    .eq("id", (target as any).social_account_connection_id)
    .eq("owner_user_id", userId)
    .maybeSingle();
  if (!conn?.account_id) throw new Error("Conta social desconectada.");
  await requireSocialAccountOfWorkspace(userId, conn.account_id as string);

  let platformPostId = String((target as any).platform_post_id || "");
  const zernioPostId = String((target as any).zernio_post_id || "");

  if (platform === "instagram" && (!platformPostId || isFacebookGraphPostId(platformPostId))) {
    const repaired = await repairInstagramPlatformPostId({
      targetId: (target as any).id as string,
      zernioPostId,
      zernioTargetId: ((target as any).zernio_target_id as string | null) ?? null,
      accountId: conn.account_id as string,
    });
    if (repaired) platformPostId = repaired;
  }

  const remotePostId = platformPostId || zernioPostId;
  if (platform === "instagram" && (!platformPostId || isFacebookGraphPostId(platformPostId))) {
    throw new Error(
      "Não foi possível achar o id do Instagram deste post. Atualize o post ou publique de novo no Instagram.",
    );
  }
  if (!remotePostId) throw new Error("Este post ainda não tem id na rede.");
  return { remotePostId, accountId: conn.account_id as string, platform };
}

async function repairInstagramPlatformPostId(args: {
  targetId: string;
  zernioPostId: string;
  zernioTargetId: string | null;
  accountId: string;
}): Promise<string | null> {
  if (!args.zernioPostId) return null;
  try {
    const resp = await zernioPublishing.getPost(args.zernioPostId);
    const post = unwrapZernioPost(resp);
    const id = instagramPostIdFromZernioPlatforms(post?.platforms, {
      zernioTargetId: args.zernioTargetId,
      accountId: args.accountId,
    });
    if (!id) return null;
    await supabaseAdmin
      .from("social_post_targets")
      .update({ platform_post_id: id, updated_at: new Date().toISOString() })
      .eq("id", args.targetId);
    return id;
  } catch (e) {
    console.warn("[social-comments] reparo Instagram falhou:", (e as Error)?.message ?? e);
    return null;
  }
}

export const listSocialPostComments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        postId: z.string().uuid(),
        platform: z.enum(["instagram", "facebook", "youtube"]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    const t = await resolvePublishedTarget(context.userId, data.postId, data.platform);
    const raw = await zernioPublishing.listPostComments(t.remotePostId, {
      accountId: t.accountId,
      limit: 50,
    });
    const comments = Array.isArray(raw?.comments) ? raw.comments : Array.isArray(raw?.data) ? raw.data : [];
    return { comments, accountId: t.accountId, remotePostId: t.remotePostId, platform: t.platform };
  });

export const replySocialPostComment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        postId: z.string().uuid(),
        platform: z.enum(["instagram", "facebook", "youtube"]),
        message: z.string().min(1).max(8000),
        commentId: z.string().min(1).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    const t = await resolvePublishedTarget(context.userId, data.postId, data.platform);
    await zernioPublishing.replyToComment(t.remotePostId, {
      accountId: t.accountId,
      message: data.message,
      commentId: data.commentId,
    });
    return { ok: true };
  });

export const hideSocialPostComment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        postId: z.string().uuid(),
        platform: z.enum(["instagram", "facebook"]),
        commentId: z.string().min(1),
        hide: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    const t = await resolvePublishedTarget(context.userId, data.postId, data.platform);
    if (data.hide) await zernioPublishing.hideComment(t.remotePostId, data.commentId, t.accountId);
    else await zernioPublishing.unhideComment(t.remotePostId, data.commentId, t.accountId);
    return { ok: true };
  });

export const privateReplySocialPostComment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        postId: z.string().uuid(),
        platform: z.enum(["instagram", "facebook"]),
        commentId: z.string().min(1),
        message: z.string().min(1).max(1000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    const t = await resolvePublishedTarget(context.userId, data.postId, data.platform);
    await zernioPublishing.privateReplyToComment(t.remotePostId, data.commentId, {
      accountId: t.accountId,
      message: data.message,
    });
    return { ok: true };
  });

export const moderateYoutubeComment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        postId: z.string().uuid(),
        commentId: z.string().min(1),
        moderationStatus: z.enum(["published", "rejected", "heldForReview"]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    const t = await resolvePublishedTarget(context.userId, data.postId, "youtube");
    await zernioPublishing.moderateYoutubeComment(t.remotePostId, data.commentId, {
      accountId: t.accountId,
      moderationStatus: data.moderationStatus,
    });
    return { ok: true };
  });
