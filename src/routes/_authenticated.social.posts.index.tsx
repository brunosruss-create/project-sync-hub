import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Share2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { EmptyState } from "@/components/empty-state";
import { SkeletonCard } from "@/components/skeleton";
import { listSocialPosts } from "@/lib/social-publishing.functions";
import {
  describePostType,
  PLATFORM_LABELS,
  postTypeLabel,
  type PostType,
  type SocialPlatform,
} from "@/lib/social-post-validation";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import { useLocale } from "@/i18n/locale-provider";
import type { MessageKey } from "@/i18n";
import {
  SocialPostMedia,
  firstMediaFromTargets,
} from "@/features/social-compose/social-post-media";
import {
  PostCommentsDrawer,
  commentableNetworks,
} from "@/features/social-compose/post-comments-drawer";

export const Route = createFileRoute("/_authenticated/social/posts/")({
  component: SocialPostsPage,
});

const STATUS_VARIANT: Record<string, BadgeVariant> = {
  draft: "neutral",
  scheduled: "info",
  publishing: "warning",
  published: "success",
  failed: "danger",
  partially_published: "warning",
};

function statusKey(status: string): MessageKey | null {
  if (status === "draft") return "social.statusDraft";
  if (status === "scheduled") return "social.statusScheduled";
  if (status === "publishing") return "social.statusPublishing";
  if (status === "published") return "social.statusPublished";
  if (status === "failed") return "social.statusFailed";
  if (status === "partially_published") return "social.statusPartial";
  return null;
}

function SocialPostsPage() {
  const { t, locale } = useLocale();
  const { caps } = useWorkspacePlan();
  const listFn = useServerFn(listSocialPosts);
  const q = useQuery({
    queryKey: ["social-posts"],
    queryFn: () => listFn(),
    staleTime: 30_000,
  });

  const [commentsPostId, setCommentsPostId] = React.useState<string | null>(null);
  const posts = q.data?.posts ?? [];
  const commentsPost = posts.find((p: any) => p.id === commentsPostId) ?? null;

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      {q.isLoading ? (
        <div className="flex flex-col" style={{ gap: 12 }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : posts.length === 0 ? (
        <EmptyState
          icon={<Share2 size={40} style={{ color: "var(--brand-400)" }} aria-hidden />}
          title={t("social.emptyPosts")}
          description={t("social.emptyPostsBody")}
          action={{
            label: t("social.newPost"),
            onClick: () => (window.location.href = "/social/compose"),
          }}
        />
      ) : (
        <div className="flex flex-col" style={{ gap: 10 }}>
          {posts.map((post: any) => {
            const media = firstMediaFromTargets(post.targets);
            const netsWithComments = commentableNetworks(post.targets);
            const hasCommentDmNetwork = (post.targets ?? []).some(
              (t: any) =>
                t.status === "published" &&
                (t.platform === "instagram" || t.platform === "facebook"),
            );
            const dmChannel = (post.targets ?? []).find(
              (t: any) =>
                t.status === "published" &&
                (t.platform === "instagram" || t.platform === "facebook"),
            )?.platform;
            return (
              <Card key={post.id} style={{ padding: 16, maxWidth: 560 }}>
                {media && (
                  <div style={{ marginBottom: 12 }}>
                    <SocialPostMedia url={media.url} type={media.type} />
                  </div>
                )}
                <div className="flex items-start justify-between" style={{ gap: 12 }}>
                  <div className="flex-1 min-w-0">
                    <div
                      style={{
                        fontSize: 14,
                        fontWeight: 500,
                        color: "var(--text-primary)",
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {post.base_text || t("social.noText")}
                    </div>
                    <div style={{ marginTop: 8 }}>
                      <Badge variant={STATUS_VARIANT[post.status] ?? "neutral"}>
                        {statusKey(post.status) ? t(statusKey(post.status)!) : post.status}
                      </Badge>
                      <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
                        {(post.targets ?? []).map((target: any) => {
                          const platform = target.platform as SocialPlatform;
                          const postType = target.post_type as PostType;
                          const format = postType ? postTypeLabel(postType, locale) : postType;
                          const hint =
                            platform && postType ? describePostType(platform, postType, locale) : "";
                          const sk = statusKey(target.status);
                          return (
                            <div key={target.id} style={{ fontSize: 12, color: "var(--text-primary)" }}>
                              <span style={{ fontWeight: 600 }}>
                                {(PLATFORM_LABELS as any)[platform] ?? platform}
                              </span>
                              {" · "}
                              <span style={{ color: "var(--brand-400)", fontWeight: 600 }}>{format}</span>
                              {hint ? (
                                <span style={{ color: "var(--text-muted)" }}> — {hint}</span>
                              ) : null}
                              <span style={{ color: "var(--text-muted)" }}>
                                {" · "}
                                {sk ? t(sk) : target.status}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  <div style={{ fontSize: 11, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                    {new Date(post.created_at).toLocaleDateString("pt-BR")}
                  </div>
                </div>
                <div className="flex flex-wrap" style={{ gap: 8, marginTop: 12 }}>
                  <Link
                    to="/social/posts/$postId"
                    params={{ postId: post.id }}
                    style={{
                      fontSize: 13,
                      padding: "6px 10px",
                      borderRadius: 8,
                      border: "1px solid var(--border)",
                      textDecoration: "none",
                      color: "var(--text-primary)",
                    }}
                  >
                    {t("common.edit")}
                  </Link>
                  {netsWithComments.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCommentsPostId(post.id)}
                      style={{
                        fontSize: 13,
                        padding: "6px 10px",
                        borderRadius: 8,
                        border: "1px solid var(--border)",
                        background: "transparent",
                        cursor: "pointer",
                        color: "var(--text-primary)",
                      }}
                    >
                      {t("social.comments")}
                    </button>
                  )}
                  {caps.comment_to_dm && hasCommentDmNetwork && (
                    <Link
                      to="/social/automations"
                      search={{ channel: dmChannel, postId: post.id } as any}
                      style={{
                        fontSize: 13,
                        color: "var(--brand-400)",
                        textDecoration: "none",
                        padding: "6px 0",
                      }}
                    >
                      {t("social.createRuleOnPost")}
                    </Link>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {commentsPost && (
        <PostCommentsDrawer
          postId={commentsPost.id}
          postText={String(commentsPost.base_text ?? "")}
          networks={commentableNetworks(commentsPost.targets)}
          onClose={() => setCommentsPostId(null)}
        />
      )}
    </div>
  );
}
