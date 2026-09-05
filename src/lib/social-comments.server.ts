import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  SOCIAL_COMMENT_COLUMNS,
  isSocialCommentPlatform,
  mapSocialCommentRow,
  type SocialCommentPlatform,
  type SocialCommentRow,
} from "@/features/social-compose/social-comment-row";
import {
  flattenZernioComments,
  parseCommentReceivedPayload,
  parseRemoteComment,
  shouldMarkBackfillUnread,
  type ParsedRemoteComment,
} from "@/lib/social-comment-inbox";
import { zernioPublishing } from "@/lib/zernio-publishing.server";

export type SocialCommentTargetMatch = {
  ownerUserId: string;
  postId: string | null;
  socialPostTargetId: string | null;
  platform: SocialCommentPlatform;
};

const TARGET_COLS =
  "id,post_id,owner_user_id,platform,platform_post_id,zernio_post_id,social_account_connection_id";

export async function resolveSocialCommentTarget(input: {
  platform?: string | null;
  platformPostId?: string | null;
  zernioPostId?: string | null;
  accountId?: string | null;
}): Promise<SocialCommentTargetMatch | null> {
  const platform = isSocialCommentPlatform(input.platform) ? input.platform : null;

  if (input.platformPostId) {
    let q = supabaseAdmin
      .from("social_post_targets")
      .select(TARGET_COLS)
      .eq("platform_post_id", input.platformPostId)
      .limit(2);
    if (platform) q = q.eq("platform", platform);
    const { data } = await q;
    if (data?.[0]) return matchFromTarget(data[0], platform);
  }

  if (input.zernioPostId) {
    let q = supabaseAdmin
      .from("social_post_targets")
      .select(TARGET_COLS)
      .eq("zernio_post_id", input.zernioPostId)
      .limit(2);
    if (platform) q = q.eq("platform", platform);
    const { data } = await q;
    if (data?.[0]) return matchFromTarget(data[0], platform);
  }

  if (input.accountId) {
    const { data: conn } = await supabaseAdmin
      .from("social_account_connections")
      .select("owner_user_id,platform")
      .eq("account_id", input.accountId)
      .maybeSingle();
    if (conn?.owner_user_id) {
      const connPlatform = isSocialCommentPlatform(conn.platform) ? conn.platform : platform;
      if (!connPlatform) return null;
      return {
        ownerUserId: String(conn.owner_user_id),
        postId: null,
        socialPostTargetId: null,
        platform: connPlatform,
      };
    }
  }

  return null;
}

function matchFromTarget(row: any, fallback: SocialCommentPlatform | null): SocialCommentTargetMatch | null {
  const platform = isSocialCommentPlatform(row.platform) ? row.platform : fallback;
  if (!platform || !row.owner_user_id) return null;
  return {
    ownerUserId: String(row.owner_user_id),
    postId: row.post_id ? String(row.post_id) : null,
    socialPostTargetId: row.id ? String(row.id) : null,
    platform,
  };
}

export async function upsertSocialPostComment(input: {
  ownerUserId: string;
  postId?: string | null;
  socialPostTargetId?: string | null;
  platform: SocialCommentPlatform;
  platformCommentId: string;
  platformPostId?: string | null;
  authorName?: string | null;
  authorUsername?: string | null;
  message: string;
  remoteCreatedAt?: string | null;
  isHidden?: boolean;
  markUnreadIfInsert: boolean;
}): Promise<SocialCommentRow | null> {
  if (!input.platformCommentId) return null;
  const now = new Date().toISOString();
  const { data: existing } = await supabaseAdmin
    .from("social_post_comments")
    .select(SOCIAL_COMMENT_COLUMNS)
    .eq("owner_user_id", input.ownerUserId)
    .eq("platform", input.platform)
    .eq("platform_comment_id", input.platformCommentId)
    .maybeSingle();

  if (existing) {
    const patch: Record<string, unknown> = {
      message: input.message,
      author_name: input.authorName,
      author_username: input.authorUsername,
      is_hidden: input.isHidden ?? existing.is_hidden,
      updated_at: now,
    };
    if (!existing.post_id && input.postId) patch.post_id = input.postId;
    if (!existing.social_post_target_id && input.socialPostTargetId) {
      patch.social_post_target_id = input.socialPostTargetId;
    }
    if (!existing.platform_post_id && input.platformPostId) {
      patch.platform_post_id = input.platformPostId;
    }
    if (!existing.remote_created_at && input.remoteCreatedAt) {
      patch.remote_created_at = input.remoteCreatedAt;
    }
    const { data } = await supabaseAdmin
      .from("social_post_comments")
      .update(patch)
      .eq("id", existing.id)
      .select(SOCIAL_COMMENT_COLUMNS)
      .maybeSingle();
    return data ? mapSocialCommentRow(data) : mapSocialCommentRow(existing);
  }

  const { data, error } = await supabaseAdmin
    .from("social_post_comments")
    .insert({
      owner_user_id: input.ownerUserId,
      post_id: input.postId ?? null,
      social_post_target_id: input.socialPostTargetId ?? null,
      platform: input.platform,
      platform_comment_id: input.platformCommentId,
      platform_post_id: input.platformPostId ?? null,
      author_name: input.authorName ?? null,
      author_username: input.authorUsername ?? null,
      message: input.message,
      remote_created_at: input.remoteCreatedAt ?? null,
      is_hidden: input.isHidden ?? false,
      is_read: !input.markUnreadIfInsert,
      created_at: now,
      updated_at: now,
    })
    .select(SOCIAL_COMMENT_COLUMNS)
    .maybeSingle();
  if (error) {
    console.warn("[social-comments] upsert insert:", error.message);
    return null;
  }
  return data ? mapSocialCommentRow(data) : null;
}

export async function ingestParsedComment(
  parsed: ParsedRemoteComment,
  opts: { markUnreadIfInsert: boolean; knownTarget?: SocialCommentTargetMatch | null },
): Promise<SocialCommentRow | null> {
  const target =
    opts.knownTarget ??
    (await resolveSocialCommentTarget({
      platform: parsed.platform,
      platformPostId: parsed.platformPostId,
      zernioPostId: parsed.zernioPostId,
      accountId: parsed.accountId,
    }));
  const platform = parsed.platform ?? target?.platform;
  if (!platform || !target) return null;
  return upsertSocialPostComment({
    ownerUserId: target.ownerUserId,
    postId: target.postId,
    socialPostTargetId: target.socialPostTargetId,
    platform,
    platformCommentId: parsed.platformCommentId,
    platformPostId: parsed.platformPostId ?? null,
    authorName: parsed.authorName,
    authorUsername: parsed.authorUsername,
    message: parsed.message,
    remoteCreatedAt: parsed.remoteCreatedAt,
    isHidden: parsed.isHidden,
    markUnreadIfInsert: opts.markUnreadIfInsert,
  });
}

export async function ingestCommentReceived(payload: any): Promise<SocialCommentRow | null> {
  const parsed = parseCommentReceivedPayload(payload);
  if (!parsed) {
    console.warn("[zernio-social] comment.received sem id de comentário");
    return null;
  }
  const row = await ingestParsedComment(parsed, { markUnreadIfInsert: true });
  if (!row) {
    console.warn("[zernio-social] comment.received sem workspace:", {
      platform: parsed.platform,
      commentId: parsed.platformCommentId,
      postId: parsed.platformPostId ?? parsed.zernioPostId,
    });
  }
  return row;
}

export async function ingestZernioCommentList(opts: {
  ownerUserId: string;
  postId: string;
  socialPostTargetId: string;
  platform: SocialCommentPlatform;
  platformPostId?: string | null;
  accountId?: string | null;
  comments: any[];
}): Promise<number> {
  const knownTarget: SocialCommentTargetMatch = {
    ownerUserId: opts.ownerUserId,
    postId: opts.postId,
    socialPostTargetId: opts.socialPostTargetId,
    platform: opts.platform,
  };
  let n = 0;
  for (const raw of flattenZernioComments(opts.comments)) {
    const parsed = parseRemoteComment(raw, {
      platform: opts.platform,
      platformPostId: opts.platformPostId,
      accountId: opts.accountId,
    });
    if (!parsed) continue;
    const unread = shouldMarkBackfillUnread(parsed.remoteCreatedAt);
    const row = await ingestParsedComment(parsed, { markUnreadIfInsert: unread, knownTarget });
    if (row) n += 1;
  }
  return n;
}

export async function syncRecentPublishedComments(
  ownerUserId: string,
  platform: SocialCommentPlatform,
  limit = 10,
): Promise<{ synced: number; warning?: string }> {
  const { data: targets, error } = await supabaseAdmin
    .from("social_post_targets")
    .select("id,post_id,platform_post_id,zernio_post_id,social_account_connection_id")
    .eq("owner_user_id", ownerUserId)
    .eq("platform", platform)
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  if (!targets?.length) return { synced: 0 };

  const connIds = [
    ...new Set(targets.map((t: any) => t.social_account_connection_id).filter(Boolean)),
  ];
  const { data: conns } = await supabaseAdmin
    .from("social_account_connections")
    .select("id,account_id")
    .in("id", connIds);
  const accountByConn = new Map((conns ?? []).map((c: any) => [c.id, c.account_id as string]));

  let synced = 0;
  try {
    for (const t of targets) {
      const accountId = accountByConn.get((t as any).social_account_connection_id);
      const remotePostId = String((t as any).platform_post_id || (t as any).zernio_post_id || "");
      if (!accountId || !remotePostId) continue;
      const raw = await zernioPublishing.listPostComments(remotePostId, {
        accountId,
        limit: 50,
      });
      const comments = Array.isArray(raw?.comments)
        ? raw.comments
        : Array.isArray(raw?.data)
          ? raw.data
          : [];
      synced += await ingestZernioCommentList({
        ownerUserId,
        postId: String((t as any).post_id),
        socialPostTargetId: String((t as any).id),
        platform,
        platformPostId: (t as any).platform_post_id ?? null,
        accountId,
        comments,
      });
    }
  } catch (e: any) {
    return { synced, warning: e?.message ?? "Não deu para atualizar da Zernio." };
  }
  return { synced };
}

export async function countUnreadSocialComments(
  ownerUserId: string,
): Promise<{ total: number; byPlatform: Record<SocialCommentPlatform, number> }> {
  const { data, error } = await supabaseAdmin
    .from("social_post_comments")
    .select("platform")
    .eq("owner_user_id", ownerUserId)
    .eq("is_read", false);
  if (error) throw new Error(error.message);
  const byPlatform: Record<SocialCommentPlatform, number> = {
    instagram: 0,
    facebook: 0,
    youtube: 0,
  };
  for (const r of data ?? []) {
    if (isSocialCommentPlatform(r.platform)) byPlatform[r.platform] += 1;
  }
  return {
    total: byPlatform.instagram + byPlatform.facebook + byPlatform.youtube,
    byPlatform,
  };
}
