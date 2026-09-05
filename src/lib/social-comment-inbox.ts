import {
  isSocialCommentPlatform,
  type SocialCommentPlatform,
} from "@/features/social-compose/social-comment-row";

export type ParsedRemoteComment = {
  platformCommentId: string;
  platform: SocialCommentPlatform | null;
  message: string;
  authorName: string | null;
  authorUsername: string | null;
  platformPostId: string | null;
  zernioPostId: string | null;
  accountId: string | null;
  remoteCreatedAt: string | null;
  isHidden: boolean;
};

const BACKFILL_UNREAD_MS = 24 * 60 * 60 * 1000;

function asNonEmpty(value: unknown): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  return s ? s : null;
}

function pickIso(value: unknown): string | null {
  const raw = asNonEmpty(value);
  if (!raw) return null;
  const n = Number(raw);
  if (Number.isFinite(n) && n > 1e11) return new Date(n).toISOString();
  if (Number.isFinite(n) && n > 1e9) return new Date(n * 1000).toISOString();
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function authorFrom(node: any): { name: string | null; username: string | null } {
  const from = node?.from ?? node?.user ?? node?.author ?? {};
  return {
    name: asNonEmpty(from.name ?? from.full_name ?? node?.name),
    username: asNonEmpty(from.username ?? from.handle ?? node?.username),
  };
}

export function parseRemoteComment(
  node: any,
  extras?: { platform?: unknown; platformPostId?: unknown; zernioPostId?: unknown; accountId?: unknown },
): ParsedRemoteComment | null {
  if (!node || typeof node !== "object") return null;
  const platformCommentId = asNonEmpty(node.id ?? node.commentId ?? node.comment_id);
  if (!platformCommentId) return null;
  const platformRaw = node.platform ?? extras?.platform;
  const author = authorFrom(node);
  return {
    platformCommentId,
    platform: isSocialCommentPlatform(platformRaw) ? platformRaw : null,
    message: String(node.message ?? node.text ?? node.text_original ?? ""),
    authorName: author.name,
    authorUsername: author.username,
    platformPostId: asNonEmpty(
      extras?.platformPostId ??
        node.platformPostId ??
        node.platform_post_id ??
        node.postId ??
        node.post_id ??
        node.mediaId ??
        node.media_id,
    ),
    zernioPostId: asNonEmpty(extras?.zernioPostId ?? node.zernioPostId ?? node.zernio_post_id),
    accountId: asNonEmpty(
      extras?.accountId ?? node.accountId ?? node.account_id ?? node.account?.accountId ?? node.account?.id,
    ),
    remoteCreatedAt: pickIso(
      node.created_at ?? node.createdAt ?? node.timestamp ?? node.time ?? node.published_at,
    ),
    isHidden: !!(node.isHidden ?? node.is_hidden ?? node.hidden),
  };
}

export function parseCommentReceivedPayload(payload: any): ParsedRemoteComment | null {
  if (!payload || typeof payload !== "object") return null;
  const comment = payload.comment ?? payload.data?.comment ?? payload;
  const post = payload.post ?? payload.data?.post ?? comment?.post ?? {};
  const account = payload.account ?? payload.data?.account ?? {};
  return parseRemoteComment(comment, {
    platform: comment?.platform ?? payload.platform ?? post.platform,
    platformPostId:
      post.platformPostId ??
      post.platform_post_id ??
      post.id ??
      payload.postId ??
      comment?.postId,
    zernioPostId: post._id ?? post.id ?? payload.postId,
    accountId: account.accountId ?? account._id ?? account.id ?? payload.accountId,
  });
}

export function flattenZernioComments(raw: any[]): any[] {
  const out: any[] = [];
  for (const c of raw) {
    if (!c || typeof c !== "object") continue;
    out.push(c);
    const nested = c.replies ?? c.comments ?? c.children;
    if (Array.isArray(nested) && nested.length) out.push(...flattenZernioComments(nested));
  }
  return out;
}

export function shouldMarkBackfillUnread(remoteCreatedAt: string | null, now = Date.now()): boolean {
  if (!remoteCreatedAt) return false;
  const t = new Date(remoteCreatedAt).getTime();
  if (Number.isNaN(t)) return false;
  return now - t <= BACKFILL_UNREAD_MS;
}

export function formatCommentAge(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const m = Math.floor((now - t) / 60000);
  if (m < 1) return "agora";
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  return `há ${d} d`;
}

export function snippet(text: string, max = 80): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1).trimEnd()}…`;
}
