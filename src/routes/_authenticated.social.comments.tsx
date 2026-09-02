import * as React from "react";
import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { listSocialPosts } from "@/lib/social-publishing.functions";
import {
  hideSocialPostComment,
  listSocialPostComments,
  moderateYoutubeComment,
  privateReplySocialPostComment,
  replySocialPostComment,
} from "@/lib/social-comments.functions";
import { parseSocialChannel } from "@/features/social-compose/social-session";
import { SocialPostThumb, firstMediaFromTargets } from "@/features/social-compose/social-post-media";

export const Route = createFileRoute("/_authenticated/social/comments")({
  component: SocialCommentsPage,
});

function SocialCommentsPage() {
  const search = useRouterState({ select: (s) => s.location.search }) as {
    channel?: string;
    postId?: string;
  };
  const channel = parseSocialChannel(search.channel);
  const listFn = useServerFn(listSocialPosts);
  const postsQ = useQuery({
    queryKey: ["social-posts"],
    queryFn: () => listFn(),
    staleTime: 30_000,
  });
  const posts = (postsQ.data?.posts ?? []).filter((p: any) =>
    (p.targets ?? []).some((t: any) => t.platform === channel && t.status === "published"),
  );
  const [selectedId, setSelectedId] = React.useState<string | null>(search.postId ?? null);
  React.useEffect(() => {
    if (search.postId) {
      setSelectedId(search.postId);
      return;
    }
    setSelectedId(posts[0]?.id ?? null);
  }, [channel, search.postId, posts[0]?.id]);

  const selected = posts.find((p: any) => p.id === selectedId) ?? null;

  if (channel === "tiktok") {
    return (
      <p style={{ fontSize: 14, color: "var(--text-muted)", maxWidth: 520 }}>
        O TikTok não tem API de comentários. Use o app do TikTok, ou troque o canal acima.
      </p>
    );
  }

  if (channel !== "instagram" && channel !== "facebook" && channel !== "youtube") {
    return null;
  }

  return (
    <div className="flex flex-col" style={{ gap: 14, maxWidth: 720 }}>
      {postsQ.isLoading ? (
        <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Carregando posts…</p>
      ) : posts.length === 0 ? (
        <p style={{ fontSize: 14, color: "var(--text-muted)" }}>
          Nenhum post publicado neste canal ainda. Publique em Posts e volte aqui.
        </p>
      ) : (
        <>
          <div className="flex flex-col" style={{ gap: 6 }}>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Post deste canal</div>
            {posts.map((p: any) => {
              const media = firstMediaFromTargets(p.targets);
              const on = p.id === selectedId;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedId(p.id)}
                  style={{
                    display: "flex",
                    gap: 10,
                    textAlign: "left",
                    padding: 8,
                    borderRadius: 10,
                    border: on ? "1px solid var(--brand-400)" : "1px solid var(--border)",
                    background: on
                      ? "color-mix(in oklab, var(--brand-400) 8%, transparent)"
                      : "var(--bg-surface)",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ width: 48, flexShrink: 0 }}>
                    <SocialPostThumb url={media?.url ?? null} />
                  </div>
                  <div style={{ fontSize: 13, minWidth: 0 }}>
                    {(p.base_text || "Sem texto").slice(0, 120)}
                  </div>
                </button>
              );
            })}
          </div>
          {selected && (
            <CommentThread
              postId={selected.id}
              platform={channel as "instagram" | "facebook" | "youtube"}
            />
          )}
        </>
      )}
    </div>
  );
}

function CommentThread({
  postId,
  platform,
}: {
  postId: string;
  platform: "instagram" | "facebook" | "youtube";
}) {
  const qc = useQueryClient();
  const listFn = useServerFn(listSocialPostComments);
  const replyFn = useServerFn(replySocialPostComment);
  const hideFn = useServerFn(hideSocialPostComment);
  const privFn = useServerFn(privateReplySocialPostComment);
  const modFn = useServerFn(moderateYoutubeComment);
  const [reply, setReply] = React.useState("");
  const [replyTo, setReplyTo] = React.useState<string | null>(null);
  const [dm, setDm] = React.useState("");

  const q = useQuery({
    queryKey: ["social-comments", postId, platform],
    queryFn: () => listFn({ data: { postId, platform } }),
  });

  const replyM = useMutation({
    mutationFn: () =>
      replyFn({
        data: { postId, platform, message: reply, commentId: replyTo ?? undefined },
      }),
    onSuccess: () => {
      toast.success("Resposta publicada no post.");
      setReply("");
      setReplyTo(null);
      qc.invalidateQueries({ queryKey: ["social-comments", postId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao responder"),
  });
  const hideM = useMutation({
    mutationFn: (p: { commentId: string; hide: boolean }) =>
      hideFn({
        data: { postId, platform: platform as "instagram" | "facebook", commentId: p.commentId, hide: p.hide },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["social-comments", postId] }),
    onError: (e: any) => toast.error(e?.message ?? "Falha"),
  });
  const dmM = useMutation({
    mutationFn: (commentId: string) =>
      privFn({
        data: {
          postId,
          platform: platform as "instagram" | "facebook",
          commentId,
          message: dm,
        },
      }),
    onSuccess: () => {
      toast.success("DM enviada (até 7 dias após o comentário).");
      setDm("");
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha na DM"),
  });
  const modM = useMutation({
    mutationFn: (p: { commentId: string; moderationStatus: "published" | "rejected" | "heldForReview" }) =>
      modFn({ data: { postId, commentId: p.commentId, moderationStatus: p.moderationStatus } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["social-comments", postId] }),
    onError: (e: any) => toast.error(e?.message ?? "Falha na moderação"),
  });

  const field: React.CSSProperties = {
    width: "100%",
    padding: "8px 10px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-base)",
    color: "var(--text-primary)",
    fontSize: 13,
  };

  return (
    <Card style={{ padding: 16, display: "grid", gap: 10 }}>
      {q.isLoading && <p style={{ fontSize: 12, color: "var(--text-muted)" }}>Carregando comentários…</p>}
      {q.error && (
        <p style={{ fontSize: 12, color: "var(--danger, #c44)" }}>
          {(q.error as any).message ?? "Não deu para listar."}
        </p>
      )}
      {(q.data?.comments ?? []).map((c: any) => (
        <div key={c.id} style={{ padding: 8, borderRadius: 8, background: "var(--bg-overlay)", fontSize: 13 }}>
          <div style={{ fontWeight: 600 }}>{c.from?.name ?? c.from?.username ?? "—"}</div>
          <div>{c.message ?? c.text ?? ""}</div>
          <div className="flex" style={{ gap: 8, marginTop: 6, flexWrap: "wrap" }}>
            <button type="button" onClick={() => setReplyTo(c.id)}>
              Responder neste comentário
            </button>
            {(platform === "instagram" || platform === "facebook") && (
              <>
                <button type="button" onClick={() => hideM.mutate({ commentId: c.id, hide: !c.isHidden })}>
                  {c.isHidden ? "Mostrar" : "Ocultar"}
                </button>
                <button type="button" onClick={() => dmM.mutate(c.id)} disabled={!dm.trim()}>
                  Enviar DM
                </button>
              </>
            )}
            {platform === "youtube" && (
              <>
                <button
                  type="button"
                  onClick={() => modM.mutate({ commentId: c.id, moderationStatus: "published" })}
                >
                  Aprovar
                </button>
                <button
                  type="button"
                  onClick={() => modM.mutate({ commentId: c.id, moderationStatus: "rejected" })}
                >
                  Rejeitar
                </button>
              </>
            )}
          </div>
        </div>
      ))}
      {(platform === "instagram" || platform === "facebook") && (
        <label style={{ fontSize: 12 }}>
          DM privada (7 dias) — não é a automação por palavra
          <input
            value={dm}
            onChange={(e) => setDm(e.target.value)}
            placeholder="Texto da DM para o botão Enviar DM"
            style={{ ...field, marginTop: 4 }}
          />
        </label>
      )}
      <label style={{ fontSize: 12 }}>
        {replyTo ? "Resposta neste comentário" : "Responder no post"}
        <textarea
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          rows={3}
          placeholder="Sua resposta pública no Feed"
          style={{ ...field, marginTop: 4 }}
        />
      </label>
      <button
        type="button"
        className="btn-primary"
        disabled={replyM.isPending || !reply.trim()}
        onClick={() => replyM.mutate()}
      >
        Publicar resposta no post
      </button>
      <Link
        to="/conversations-chat"
        style={{ fontSize: 12, color: "var(--brand-400)", textDecoration: "none" }}
      >
        Conversas (DM ao vivo) →
      </Link>
    </Card>
  );
}
