import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus, RefreshCw, Share2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { EmptyState } from "@/components/empty-state";
import { SkeletonCard } from "@/components/skeleton";
import { listSocialPosts, refreshSocialPublishingStatus } from "@/lib/social-publishing.functions";
import { PLATFORM_LABELS, POST_TYPE_LABELS } from "@/lib/social-post-validation";
import { parseWorkspaceCapabilities } from "@/lib/workspace-capabilities";
import { useProfile } from "@/hooks/use-profile";
import {
  SocialPostMedia,
  firstMediaFromTargets,
} from "@/features/social-compose/social-post-media";
import { SocialPostEdit } from "@/features/social-compose/social-post-edit";
import { SocialPostComments } from "@/features/social-compose/social-post-comments";

export const Route = createFileRoute("/_authenticated/social/posts" )({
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

const STATUS_LABEL: Record<string, string> = {
  draft: "Rascunho",
  scheduled: "Agendado",
  publishing: "Publicando",
  published: "Publicado",
  failed: "Falhou",
  partially_published: "Parcial",
};

function SocialPostsPage() {
  const { data: profile } = useProfile();
  const caps = parseWorkspaceCapabilities(profile?.capabilities);
  const listFn = useServerFn(listSocialPosts);
  const refreshFn = useServerFn(refreshSocialPublishingStatus);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["social-posts"],
    queryFn: () => listFn(),
    staleTime: 30_000,
  });
  const refresh = useMutation({
    mutationFn: () => refreshFn(),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["social-posts"] });
      qc.invalidateQueries({ queryKey: ["comment-automation-picker"] });
      if (r.updated > 0) toast.success("Status atualizado com a Zernio.");
      else toast.message("Nada novo na Zernio. Se já saiu na rede, cadastre o webhook de publicação (zernio-social).");
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao atualizar."),
  });

  const posts = q.data?.posts ?? [];

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div className="flex flex-wrap items-center justify-between" style={{ gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.015em" }}>
            Publicações
          </h1>
          <p style={{ marginTop: 2, fontSize: 12, color: "var(--text-muted)", maxWidth: 520 }}>
            Aqui ficam os posts publicados ou agendados. Automações (comentário → DM) são outra tela.
          </p>
        </div>
        <div className="flex items-center" style={{ gap: 8 }}>
          <button
            type="button"
            onClick={() => refresh.mutate()}
            disabled={refresh.isPending}
            className="inline-flex items-center"
            style={{
              gap: 6,
              height: 32,
              padding: "0 14px",
              borderRadius: "var(--radius-pill)",
              border: "1px solid var(--border-strong)",
              background: "transparent",
              color: "var(--text-primary)",
              fontSize: 13,
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            <RefreshCw size={14} className={refresh.isPending ? "animate-spin" : undefined} />
            {refresh.isPending ? "Consultando…" : "Atualizar"}
          </button>
            {caps.comment_to_dm && (
            <Link
              to={"/social/automations" as any}
              className="inline-flex items-center"
              style={{
                gap: 6,
                height: 32,
                padding: "0 14px",
                borderRadius: "var(--radius-pill)",
                border: "1px solid var(--border-strong)",
                background: "transparent",
                color: "var(--text-primary)",
                fontSize: 13,
                fontWeight: 500,
                textDecoration: "none",
              }}
            >
              Automações
            </Link>
            )}
            <Link
              to={"/social/compose" as any}
              className="btn-primary"
            >
            <Plus size={14} />
            Novo Post
          </Link>
        </div>
      </div>

      {posts.some((p: any) => p.status === "publishing" || (p.targets ?? []).some((t: any) => t.status === "publishing")) && (
        <p style={{ fontSize: 12, color: "var(--text-muted)", lineHeight: 1.45 }}>
          Se o post já saiu no Instagram/Facebook e continua “Publicando”, clique em Atualizar.
          Use o site em chatzen.online (sem www). Na Zernio, segundo webhook (não o de mensagens):{" "}
          <code style={{ fontSize: 11 }}>
            {typeof window !== "undefined" ? window.location.origin : ""}/api/public/zernio-social
          </code>
          , secret <code style={{ fontSize: 11 }}>ZERNIO_SOCIAL_WEBHOOK_SECRET</code>, eventos{" "}
          post.published e post.failed.
        </p>
      )}

      {q.isLoading ? (
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "1fr" }}>
          {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
      ) : posts.length === 0 ? (
        <EmptyState
          icon={<Share2 size={40} style={{ color: "var(--brand-400)" }} aria-hidden />}
          title="Nenhuma publicação ainda"
          description="Crie seu primeiro post para publicar nas redes sociais conectadas."
          action={{
            label: "Criar post",
            onClick: () => (window.location.href = "/social/compose"),
          }}
        />
      ) : (
        <div className="flex flex-col" style={{ gap: 10 }}>
          {posts.map((post: any) => {
            const media = firstMediaFromTargets(post.targets);
            const igTarget = (post.targets ?? []).find((t: any) => t.platform === "instagram");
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
                    {post.base_text || "(sem texto)"}
                  </div>
                  <div className="flex items-center" style={{ gap: 6, marginTop: 8, flexWrap: "wrap" }}>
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
                        {(PLATFORM_LABELS as any)[t.platform] ?? t.platform}{" "}
                        · {(POST_TYPE_LABELS as any)[t.post_type] ?? t.post_type}{" "}
                        · {STATUS_LABEL[t.status] ?? t.status}
                      </span>
                    ))}
                  </div>
                </div>
                <div style={{ fontSize: 11, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                  {new Date(post.created_at).toLocaleDateString("pt-BR")}
                </div>
              </div>
              {caps.comment_to_dm && igTarget && (
                <Link
                  to={"/social/automations" as any}
                  style={{
                    display: "inline-block",
                    marginTop: 12,
                    fontSize: 13,
                    color: "var(--brand-400)",
                    textDecoration: "none",
                  }}
                >
                  Responder comentários (automação) →
                </Link>
              )}
              <SocialPostEdit post={post} ownerUserId={profile?.id ?? null} />
              <SocialPostComments post={post} />
            </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}


