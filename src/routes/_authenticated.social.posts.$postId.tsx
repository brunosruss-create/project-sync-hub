import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card } from "@/components/ui/card";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { getSocialPost } from "@/lib/social-publishing.functions";
import { PLATFORM_LABELS, POST_TYPE_LABELS } from "@/lib/social-post-validation";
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

const STATUS_LABEL: Record<string, string> = {
  draft: "Rascunho",
  scheduled: "Agendado",
  publishing: "Publicando",
  published: "Publicado",
  failed: "Falhou",
  partially_published: "Parcial",
};

function SocialPostEditPage() {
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
    return <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Carregando…</p>;
  }
  if (q.error || !post) {
    return (
      <p style={{ fontSize: 14, color: "var(--text-muted)" }}>
        Post não encontrado.{" "}
        <Link to="/social/posts" style={{ color: "var(--brand-400)" }}>
          Voltar aos posts
        </Link>
      </p>
    );
  }

  const media = firstMediaFromTargets(post.targets);
  const netsWithComments = commentableNetworks(post.targets);

  return (
    <div className="flex flex-col" style={{ gap: 12, maxWidth: 560 }}>
      <Link to="/social/posts" style={{ fontSize: 13, color: "var(--brand-400)" }}>
        ← Posts
      </Link>
      <Card style={{ padding: 16 }}>
        {media && (
          <div style={{ marginBottom: 12 }}>
            <SocialPostMedia url={media.url} type={media.type} />
          </div>
        )}
        <div style={{ fontSize: 14, whiteSpace: "pre-wrap" }}>{post.base_text || "(sem texto)"}</div>
        <div className="flex" style={{ gap: 6, marginTop: 8, flexWrap: "wrap" }}>
          <Badge variant={STATUS_VARIANT[post.status] ?? "neutral"}>
            {STATUS_LABEL[post.status] ?? post.status}
          </Badge>
          {(post.targets ?? []).map((t: any) => (
            <span
              key={t.id}
              style={{
                fontSize: 11,
                padding: "2px 6px",
                borderRadius: "var(--radius-pill)",
                background: "var(--bg-overlay)",
                color: "var(--text-muted)",
              }}
            >
              {(PLATFORM_LABELS as any)[t.platform] ?? t.platform} ·{" "}
              {(POST_TYPE_LABELS as any)[t.post_type] ?? t.post_type} · {STATUS_LABEL[t.status] ?? t.status}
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
            Ver comentários deste post →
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
