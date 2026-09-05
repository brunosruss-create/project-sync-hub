/** Mapeamento único da tabela `social_post_comments`. */

export const SOCIAL_COMMENT_PLATFORMS = ["instagram", "facebook", "youtube"] as const;
export type SocialCommentPlatform = (typeof SOCIAL_COMMENT_PLATFORMS)[number];

export const SOCIAL_COMMENT_COLUMNS = [
  "id",
  "owner_user_id",
  "post_id",
  "social_post_target_id",
  "platform",
  "platform_comment_id",
  "platform_post_id",
  "author_name",
  "author_username",
  "message",
  "remote_created_at",
  "is_hidden",
  "is_read",
  "created_at",
  "updated_at",
].join(",");

export type SocialCommentRow = {
  id: string;
  ownerUserId: string;
  postId: string | null;
  socialPostTargetId: string | null;
  platform: SocialCommentPlatform;
  platformCommentId: string;
  platformPostId: string | null;
  authorName: string | null;
  authorUsername: string | null;
  message: string;
  remoteCreatedAt: string | null;
  isHidden: boolean;
  isRead: boolean;
  createdAt: string;
  updatedAt: string;
};

export function isSocialCommentPlatform(value: unknown): value is SocialCommentPlatform {
  return (
    typeof value === "string" &&
    (SOCIAL_COMMENT_PLATFORMS as readonly string[]).includes(value)
  );
}

export function mapSocialCommentRow(r: any): SocialCommentRow {
  const platform = isSocialCommentPlatform(r?.platform) ? r.platform : "instagram";
  return {
    id: String(r.id),
    ownerUserId: String(r.owner_user_id),
    postId: r.post_id ? String(r.post_id) : null,
    socialPostTargetId: r.social_post_target_id ? String(r.social_post_target_id) : null,
    platform,
    platformCommentId: String(r.platform_comment_id ?? ""),
    platformPostId: r.platform_post_id ? String(r.platform_post_id) : null,
    authorName: r.author_name ? String(r.author_name) : null,
    authorUsername: r.author_username ? String(r.author_username) : null,
    message: String(r.message ?? ""),
    remoteCreatedAt: r.remote_created_at ? String(r.remote_created_at) : null,
    isHidden: !!r.is_hidden,
    isRead: !!r.is_read,
    createdAt: String(r.created_at ?? ""),
    updatedAt: String(r.updated_at ?? ""),
  };
}

export function commentAuthorLabel(row: Pick<SocialCommentRow, "authorUsername" | "authorName">): string {
  return row.authorUsername || row.authorName || "alguém";
}
