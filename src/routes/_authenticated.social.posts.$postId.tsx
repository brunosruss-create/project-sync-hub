import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card } from "@/components/ui/card";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { getSocialPost } from "@/lib/social-publishing.functions";
import { PLATFORM_LABELS, postTypeLabel } from "@/lib/social-post-validation";
import { useProfile } from "@/hooks/use-profile";
import { SocialPostEdit } from "@/features/social-compose/social-post-edit";
import { AddNetworkPanel } from "@/features/social-compose/add-network-panel";
import {
  SocialPostMedia,
  firstMediaFromTargets,
} from "@/features/social-compose/social-post-media";
import {
  PostCommentsDrawer,
  commentableNetworks,
} from "@/features/social-compose/post-comments-drawer";
import { useLocale } from "@/i18n/locale-provider";
import type { MessageKey } from "@/i18n";

export const Route = createFileRoute("/_authenticated/social/posts/$postId")({
  component: SocialPostEditPage,
});

const STATUS_VARIANT: Record<string, BadgeVariant> = {
  draft: "neutral",
  scheduled: "info",
  publishing: "warning",
  published: "success",
  failed: "danger",
  partially_published: "warning",
};

function postStatusKey(status: string): MessageKey | null {
  if (status === "draft") return "social.statusDraft";
  if (status === "scheduled") return "social.statusScheduled";
  if (status === "publishing") return "social.statusPublishing";
  if (status === "published") return "social.statusPublished";
  if (status === "failed") return "social.statusFailed";
  if (status === "partially_published") return "social.statusPartial";
  return null;
}

function SocialPostEditPage() {
  const { t, locale } = useLocale();
  const { postId } = Route.useParams();
  const { data: profile } = useProfile();
  const qc = useQueryClient();
  const getFn = useServerFn(getSocialPost);
  const q = useQuery({
    queryKey: ["social-post", postId],
    queryFn: () => getFn({ data: { postId } }),
  });
  const post = q.data?.post;
  const [commentsOpen, setCommentsOpen] = React.useState(false);

  if (q.isLoading) {
    return <p style={{ fontSize: 13, color: "var(--text-muted)" }}>{t("common.loading")}</p>;
  }
  if (q.error || !post) {
    return (
      <p style={{ fontSize: 14, color: "var(--text-muted)" }}>
        {t("social.postNotFound")}{" "}
        <Link to="/social/posts" style={{ color: "var(--brand-400)" }}>
          {t("social.backToPosts")}
        </Link>
      </p>
    );
  }

  const media = firstMediaFromTargets(post.targets);
  const netsWithComments = commentableNetworks(post.targets);

  return (
    <div className="flex flex-col" style={{ gap: 12, maxWidth: 560 }}>
      <Link to="/social/posts" style={{ fontSize: 13, color: "var(--brand-400)" }}>
        ← {t("social.posts")}
      </Link>
      <Card style={{ padding: 16 }}>
        {media && (
          <div style={{ marginBottom: 12 }}>
            <SocialPostMedia url={media.url} type={media.type} />
          </div>
        )}
        <div style={{ fontSize: 14, whiteSpace: "pre-wrap" }}>{post.base_text || t("social.noText")}</div>
        <div className="flex" style={{ gap: 6, marginTop: 8, flexWrap: "wrap" }}>
          <Badge variant={STATUS_VARIANT[post.status] ?? "neutral"}>
            {postStatusKey(post.status) ? t(postStatusKey(post.status)!) : post.status}
          </Badge>
          {(post.targets ?? []).map((target: any) => (
            <span
              key={target.id}
              style={{
                fontSize: 11,
                padding: "2px 6px",
                borderRadius: "var(--radius-pill)",
                background: "var(--bg-overlay)",
                color: "var(--text-muted)",
              }}
            >
              {(PLATFORM_LABELS as any)[target.platform] ?? target.platform} ·{" "}
              {postTypeLabel(target.post_type, locale)} ·{" "}
              {postStatusKey(target.status) ? t(postStatusKey(target.status)!) : target.status}
            </span>
          ))}
        </div>
        <SocialPostEdit post={post} ownerUserId={profile?.id ?? null} alwaysOpen />
        <AddNetworkPanel
          postId={post.id}
          baseText={String(post.base_text ?? "")}
          targets={post.targets ?? []}
          onPublished={() => {
            qc.invalidateQueries({ queryKey: ["social-post", post.id] });
            qc.invalidateQueries({ queryKey: ["social-posts"] });
          }}
        />
        {netsWithComments.length > 0 && (
          <button
            type="button"
            onClick={() => setCommentsOpen(true)}
            style={{
              display: "inline-block",
              marginTop: 12,
              fontSize: 13,
              color: "var(--brand-400)",
              background: "transparent",
              border: "none",
              cursor: "pointer",
              padding: 0,
            }}
          >
            {t("social.viewPostComments")}
          </button>
        )}
      </Card>
      {commentsOpen && (
        <PostCommentsDrawer
          postId={post.id}
          postText={String(post.base_text ?? "")}
          networks={netsWithComments}
          onClose={() => setCommentsOpen(false)}
        />
      )}
    </div>
  );
}
