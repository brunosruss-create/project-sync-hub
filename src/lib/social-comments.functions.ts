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
import {
  SOCIAL_COMMENT_COLUMNS,
  commentAuthorLabel,
  mapSocialCommentRow,
  type SocialCommentPlatform,
} from "@/features/social-compose/social-comment-row";
import {
  countUnreadSocialComments,
  syncRecentPublishedComments,
} from "@/lib/social-comments.server";

function firstMedia(targets: any[] | undefined): { url: string; type?: string } | null {
  for (const t of targets ?? []) {
    const items = Array.isArray(t.media_items) ? t.media_items : [];
    const first = items.find((it: any) => it?.url);
    if (first?.url) return { url: String(first.url), type: first.type };
    const urls = Array.isArray(t.media_urls) ? t.media_urls : [];
    if (typeof urls[0] === "string" && urls[0]) return { url: urls[0] };
  }
  return null;
}

async function resolvePublishedTarget(
  ownerUserId: string,
  postId: string,
  platform: "instagram" | "facebook" | "youtube",
) {
  const { data: target } = await supabaseAdmin
    .from("social_post_targets")
    .select(
      "id,status,platform,platform_post_id,zernio_post_id,zernio_target_id,social_account_connection_id",
    )
    .eq("post_id", postId)
    .eq("owner_user_id", ownerUserId)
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
    .eq("owner_user_id", ownerUserId)
    .maybeSingle();
  if (!conn?.account_id) throw new Error("Conta social desconectada.");
  await requireSocialAccountOfWorkspace(ownerUserId, conn.account_id as string);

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

async function patchLocalComment(
  ownerUserId: string,
  platform: SocialCommentPlatform,
  platformCommentId: string,
  patch: Record<string, unknown>,
) {
  await supabaseAdmin
    .from("social_post_comments")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("owner_user_id", ownerUserId)
    .eq("platform", platform)
    .eq("platform_comment_id", platformCommentId);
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
    const ownerId = await assertWorkspaceCapability(context.userId, "publish_social");
    const t = await resolvePublishedTarget(ownerId, data.postId, data.platform);
    const raw = await zernioPublishing.listPostComments(t.remotePostId, {
      accountId: t.accountId,
      limit: 50,
    });
    const comments = Array.isArray(raw?.comments) ? raw.comments : Array.isArray(raw?.data) ? raw.data : [];
    return { comments, accountId: t.accountId, remotePostId: t.remotePostId, platform: t.platform };
  });

export const listSocialCommentsInbox = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        platform: z.enum(["instagram", "facebook", "youtube"]),
        postId: z.string().uuid().optional(),
        unreadOnly: z.boolean().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ownerId = await assertWorkspaceCapability(context.userId, "publish_social");
    let q = supabaseAdmin
      .from("social_post_comments")
      .select(SOCIAL_COMMENT_COLUMNS)
      .eq("owner_user_id", ownerId)
      .eq("platform", data.platform)
      .order("remote_created_at", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100);
    if (data.postId) q = q.eq("post_id", data.postId);
    if (data.unreadOnly) q = q.eq("is_read", false);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);

    const comments = (rows ?? []).map(mapSocialCommentRow);
    const postIds = [...new Set(comments.map((c) => c.postId).filter(Boolean))] as string[];

    const { data: posts } = postIds.length
      ? await supabaseAdmin.from("social_posts").select("id,base_text").in("id", postIds)
      : { data: [] as any[] };
    const { data: targets } = postIds.length
      ? await supabaseAdmin
          .from("social_post_targets")
          .select("post_id,platform,status,media_urls,media_items,text")
          .in("post_id", postIds)
          .eq("platform", data.platform)
      : { data: [] as any[] };

    const { data: publishedTargets } = await supabaseAdmin
      .from("social_post_targets")
      .select("id,post_id,platform,status,media_urls,media_items,text,published_at")
      .eq("owner_user_id", ownerId)
      .eq("platform", data.platform)
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .limit(20);
    const chipPostIds = [...new Set((publishedTargets ?? []).map((t: any) => t.post_id).filter(Boolean))];
    const { data: chipPosts } = chipPostIds.length
      ? await supabaseAdmin.from("social_posts").select("id,base_text").in("id", chipPostIds)
      : { data: [] as any[] };

    const { data: unreadRows } = await supabaseAdmin
      .from("social_post_comments")
      .select("post_id")
      .eq("owner_user_id", ownerId)
      .eq("platform", data.platform)
      .eq("is_read", false);
    const unreadByPost: Record<string, number> = {};
    let unreadTotal = 0;
    for (const r of unreadRows ?? []) {
      unreadTotal += 1;
      if (r.post_id) unreadByPost[String(r.post_id)] = (unreadByPost[String(r.post_id)] ?? 0) + 1;
    }

    const postText = new Map((posts ?? []).map((p: any) => [p.id, String(p.base_text ?? "")]));
    const mediaByPost = new Map<string, { url: string; type?: string } | null>();
    for (const id of postIds) {
      mediaByPost.set(id, firstMedia((targets ?? []).filter((t: any) => t.post_id === id)));
    }

    return {
      comments: comments.map((c) => ({
        ...c,
        authorLabel: commentAuthorLabel(c),
        postText: c.postId ? (postText.get(c.postId) ?? "") : "",
        postMedia: c.postId ? (mediaByPost.get(c.postId) ?? null) : null,
      })),
      posts: (publishedTargets ?? []).map((t: any) => {
        const post = (chipPosts ?? []).find((p: any) => p.id === t.post_id);
        const media = firstMedia([t]);
        return {
          id: String(t.post_id),
          baseText: String(post?.base_text ?? t.text ?? ""),
          mediaUrl: media?.url ?? null,
          mediaType: media?.type,
          unreadCount: unreadByPost[String(t.post_id)] ?? 0,
        };
      }),
      unreadTotal,
      unreadByPost,
    };
  });

export const markSocialCommentRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ commentId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const ownerId = await assertWorkspaceCapability(context.userId, "publish_social");
    const { error } = await supabaseAdmin
      .from("social_post_comments")
      .update({ is_read: true, updated_at: new Date().toISOString() })
      .eq("id", data.commentId)
      .eq("owner_user_id", ownerId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const syncSocialCommentsInbox = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ platform: z.enum(["instagram", "facebook", "youtube"]) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const ownerId = await assertWorkspaceCapability(context.userId, "publish_social");
    return syncRecentPublishedComments(ownerId, data.platform);
  });

export const countSocialCommentsUnread = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ownerId = await assertWorkspaceCapability(context.userId, "publish_social");
    return countUnreadSocialComments(ownerId);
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
    const ownerId = await assertWorkspaceCapability(context.userId, "publish_social");
    const t = await resolvePublishedTarget(ownerId, data.postId, data.platform);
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
    const ownerId = await assertWorkspaceCapability(context.userId, "publish_social");
    const t = await resolvePublishedTarget(ownerId, data.postId, data.platform);
    if (data.hide) await zernioPublishing.hideComment(t.remotePostId, data.commentId, t.accountId);
    else await zernioPublishing.unhideComment(t.remotePostId, data.commentId, t.accountId);
    await patchLocalComment(ownerId, data.platform, data.commentId, { is_hidden: data.hide });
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
    const ownerId = await assertWorkspaceCapability(context.userId, "publish_social");
    const t = await resolvePublishedTarget(ownerId, data.postId, data.platform);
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
    const ownerId = await assertWorkspaceCapability(context.userId, "publish_social");
    const t = await resolvePublishedTarget(ownerId, data.postId, "youtube");
    await zernioPublishing.moderateYoutubeComment(t.remotePostId, data.commentId, {
      accountId: t.accountId,
      moderationStatus: data.moderationStatus,
    });
    return { ok: true };
  });
