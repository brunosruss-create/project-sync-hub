import * as React from "react";
import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { RefreshCw, Share2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { EmptyState } from "@/components/empty-state";
import { SkeletonCard } from "@/components/skeleton";
import { listSocialAccounts, listSocialPosts, refreshSocialPublishingStatus } from "@/lib/social-publishing.functions";
import {
  describePostType,
  PLATFORM_LABELS,
  POST_TYPE_LABELS,
  type PostType,
  type SocialPlatform,
} from "@/lib/social-post-validation";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import {
  SocialPostMedia,
  firstMediaFromTargets,
} from "@/features/social-compose/social-post-media";
import { parseSocialChannel } from "@/features/social-compose/social-session";
import { channelCapabilities } from "@/features/social-compose/social-channel-capabilities";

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

const STATUS_LABEL: Record<string, string> = {
  draft: "Rascunho",
  scheduled: "Agendado",
  publishing: "Publicando",
  published: "Publicado",
  failed: "Falhou",
  partially_published: "Parcial",
};

function SocialPostsPage() {
  const search = useRouterState({ select: (s) => s.location.search }) as { channel?: string };
  const channel = parseSocialChannel(search.channel);
  const cap = channelCapabilities(channel);
  const { caps } = useWorkspacePlan();
  const listFn = useServerFn(listSocialPosts);
  const accountsFn = useServerFn(listSocialAccounts);
  const refreshFn = useServerFn(refreshSocialPublishingStatus);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["social-posts"],
    queryFn: () => listFn(),
    staleTime: 30_000,
  });
  const accountsQ = useQuery({
    queryKey: ["social-accounts"],
    queryFn: () => accountsFn(),
    staleTime: 30_000,
  });
  const connectedPlatforms = new Set(
    ((accountsQ.data?.accounts ?? []) as Array<{ platform?: string; status?: string }>)
      .filter((a) => a.status === "connected")
      .map((a) => a.platform),
  );
  const refresh = useMutation({
    mutationFn: () => refreshFn(),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["social-posts"] });
      qc.invalidateQueries({ queryKey: ["comment-automation-picker"] });
      if (r.updated > 0) toast.success("Status atualizado com a Zernio.");
      else toast.message("Nada novo na Zernio.");
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao atualizar."),
  });

  const posts = (q.data?.posts ?? []).filter((p: any) =>
    (p.targets ?? []).some((t: any) => t.platform === channel),
  );

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div className="flex justify-end">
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
      </div>

      {q.isLoading ? (
        <div className="flex flex-col" style={{ gap: 12 }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : posts.length === 0 ? (
        <EmptyState
          icon={<Share2 size={40} style={{ color: "var(--brand-400)" }} aria-hidden />}
          title="Nenhuma publicação neste canal"
          description="Crie um post e marque esta rede, ou troque o canal acima."
          action={{
            label: "Novo post",
            onClick: () => (window.location.href = `/social/compose?channel=${channel}`),
          }}
        />
      ) : (
        <div className="flex flex-col" style={{ gap: 10 }}>
          {posts.map((post: any) => {
            const media = firstMediaFromTargets(post.targets);
            const targetHere = (post.targets ?? []).find((t: any) => t.platform === channel);
            const publishedHere = targetHere?.status === "published";
            const usedPlatforms = new Set((post.targets ?? []).map((t: any) => t.platform));
            const canAddNetwork = [...connectedPlatforms].some((p) => p && !usedPlatforms.has(p));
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
                    <div style={{ marginTop: 8 }}>
                      <Badge variant={STATUS_VARIANT[post.status] ?? "neutral"}>
                        {STATUS_LABEL[post.status] ?? post.status}
                      </Badge>
                      <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
                        {(post.targets ?? []).map((t: any) => {
                          const platform = t.platform as SocialPlatform;
                          const postType = t.post_type as PostType;
                          const format = (POST_TYPE_LABELS as any)[postType] ?? postType;
                          const hint =
                            platform && postType ? describePostType(platform, postType) : "";
                          return (
                            <div key={t.id} style={{ fontSize: 12, color: "var(--text-primary)" }}>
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
                                {STATUS_LABEL[t.status] ?? t.status}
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
                    search={{ channel } as any}
                    style={{
                      fontSize: 13,
                      padding: "6px 10px",
                      borderRadius: 8,
                      border: "1px solid var(--border)",
                      textDecoration: "none",
                      color: "var(--text-primary)",
                    }}
                  >
                    Editar
                  </Link>
                  <Link
                    to="/social/posts/$postId"
                    params={{ postId: post.id }}
                    search={{ channel } as any}
                    style={{
                      fontSize: 13,
                      padding: "6px 10px",
                      borderRadius: 8,
                      border: "1px solid var(--border)",
                      textDecoration: "none",
                      color: canAddNetwork ? "var(--brand-400)" : "var(--text-muted)",
                    }}
                  >
                    {canAddNetwork ? "Publicar em outra rede" : "Ver formatos"}
                  </Link>
                  {publishedHere && cap.comments && (
                    <Link
                      to="/social/comments"
                      search={{ channel, postId: post.id } as any}
                      style={{
                        fontSize: 13,
                        padding: "6px 10px",
                        borderRadius: 8,
                        border: "1px solid var(--border)",
                        textDecoration: "none",
                        color: "var(--text-primary)",
                      }}
                    >
                      Comentários
                    </Link>
                  )}
                  {caps.comment_to_dm && publishedHere && cap.commentToDmAutomation && (
                      <Link
                        to="/social/automations"
                        search={{ channel, postId: post.id } as any}
                        style={{
                          fontSize: 13,
                          color: "var(--brand-400)",
                          textDecoration: "none",
                          padding: "6px 0",
                        }}
                      >
                        Criar regra neste post
                      </Link>
                    )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
