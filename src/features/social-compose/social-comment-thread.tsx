import * as React from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import {
  hideSocialPostComment,
  listSocialPostComments,
  moderateYoutubeComment,
  privateReplySocialPostComment,
  replySocialPostComment,
} from "@/lib/social-comments.functions";
import { channelCapabilities } from "@/features/social-compose/social-channel-capabilities";

type CommentPlatform = "instagram" | "facebook" | "youtube";

function commentAuthor(c: any): string {
  return String(c.from?.username ?? c.from?.name ?? "alguém");
}

function commentText(c: any): string {
  return String(c.message ?? c.text ?? "");
}

export function SocialCommentThread({
  postId,
  platform,
}: {
  postId: string;
  platform: CommentPlatform;
}) {
  const cap = channelCapabilities(platform);
  const qc = useQueryClient();
  const listFn = useServerFn(listSocialPostComments);
  const replyFn = useServerFn(replySocialPostComment);
  const hideFn = useServerFn(hideSocialPostComment);
  const privFn = useServerFn(privateReplySocialPostComment);
  const modFn = useServerFn(moderateYoutubeComment);
  const [reply, setReply] = React.useState("");
  const [replyTo, setReplyTo] = React.useState<string | null>(null);
  const [dmById, setDmById] = React.useState<Record<string, string>>({});

  const q = useQuery({
    queryKey: ["social-comments", postId, platform],
    queryFn: () => listFn({ data: { postId, platform } }),
  });

  const comments = q.data?.comments ?? [];
  const selected = comments.find((c: any) => c.id === replyTo) ?? null;

  const replyM = useMutation({
    mutationFn: (opts: { commentId?: string }) =>
      replyFn({
        data: {
          postId,
          platform,
          message: reply,
          ...(opts.commentId ? { commentId: opts.commentId } : {}),
        },
      }),
    onSuccess: (_d, opts) => {
      toast.success(opts.commentId ? "Resposta publicada no fio." : "Comentário publicado no post.");
      setReply("");
      setReplyTo(null);
      qc.invalidateQueries({ queryKey: ["social-comments", postId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao responder"),
  });
  const hideM = useMutation({
    mutationFn: (p: { commentId: string; hide: boolean }) =>
      hideFn({
        data: {
          postId,
          platform: platform as "instagram" | "facebook",
          commentId: p.commentId,
          hide: p.hide,
        },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["social-comments", postId] }),
    onError: (e: any) => toast.error(e?.message ?? "Falha"),
  });
  const dmM = useMutation({
    mutationFn: (p: { commentId: string; message: string }) =>
      privFn({
        data: {
          postId,
          platform: platform as "instagram" | "facebook",
          commentId: p.commentId,
          message: p.message,
        },
      }),
    onSuccess: (_d, p) => {
      toast.success("Inbox enviada (até 7 dias após o comentário).");
      setDmById((prev) => ({ ...prev, [p.commentId]: "" }));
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
  const ghost: React.CSSProperties = {
    fontSize: 12,
    background: "transparent",
    border: "none",
    padding: 0,
    cursor: "pointer",
    color: "var(--brand-400)",
  };

  return (
    <Card style={{ padding: 16, display: "grid", gap: 10 }}>
      {q.isLoading && <p style={{ fontSize: 12, color: "var(--text-muted)" }}>Carregando comentários…</p>}
      {q.error && (
        <p style={{ fontSize: 12, color: "var(--danger, #c44)" }}>
          {(q.error as any).message ?? "Não deu para listar."}
        </p>
      )}
      {comments.map((c: any) => {
        const on = c.id === replyTo;
        const dm = dmById[c.id] ?? "";
        return (
          <div
            key={c.id}
            style={{
              padding: 10,
              borderRadius: 8,
              background: on
                ? "color-mix(in oklab, var(--brand-400) 10%, var(--bg-overlay))"
                : "var(--bg-overlay)",
              border: on ? "1px solid var(--brand-400)" : "1px solid transparent",
              fontSize: 13,
            }}
          >
            <button
              type="button"
              onClick={() => setReplyTo(on ? null : c.id)}
              style={{
                display: "block",
                width: "100%",
                textAlign: "left",
                background: "transparent",
                border: "none",
                padding: 0,
                cursor: "pointer",
                color: "inherit",
              }}
            >
              <div style={{ fontWeight: 600 }}>{commentAuthor(c)}</div>
              <div>{commentText(c)}</div>
            </button>
            <div className="flex" style={{ gap: 10, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button type="button" style={ghost} onClick={() => setReplyTo(c.id)}>
                {on ? "Respondendo neste fio" : "Responder neste fio"}
              </button>
              {cap.hideComment && (
                <button
                  type="button"
                  style={ghost}
                  onClick={() => hideM.mutate({ commentId: c.id, hide: !c.isHidden })}
                >
                  {c.isHidden ? "Mostrar" : "Ocultar"}
                </button>
              )}
              {cap.youtubeModeration && (
                <>
                  <button
                    type="button"
                    style={ghost}
                    onClick={() => modM.mutate({ commentId: c.id, moderationStatus: "published" })}
                  >
                    Aprovar
                  </button>
                  <button
                    type="button"
                    style={ghost}
                    onClick={() => modM.mutate({ commentId: c.id, moderationStatus: "rejected" })}
                  >
                    Rejeitar
                  </button>
                </>
              )}
            </div>
            {cap.privateReply && (
              <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
                <input
                  value={dm}
                  onChange={(e) => setDmById((prev) => ({ ...prev, [c.id]: e.target.value }))}
                  placeholder="Texto da inbox (Direct)"
                  style={field}
                />
                <div className="flex" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    style={ghost}
                    disabled={!dm.trim() || dmM.isPending}
                    onClick={() => dmM.mutate({ commentId: c.id, message: dm.trim() })}
                  >
                    Enviar inbox
                  </button>
                  <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                    Direct, até 7 dias após o comentário. Não é Conversas ao vivo nem a regra automática.
                  </span>
                </div>
              </div>
            )}
          </div>
        );
      })}

      <label style={{ fontSize: 12 }}>
        {selected ? `Respondendo @${commentAuthor(selected)}` : "Comentário no post"}
        <textarea
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          rows={3}
          placeholder={
            selected ? "Sua resposta pública neste fio" : "Selecione um comentário para responder no fio"
          }
          style={{ ...field, marginTop: 4 }}
        />
      </label>
      <div className="flex" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button
          type="button"
          className="btn-primary"
          disabled={replyM.isPending || !reply.trim() || !replyTo}
          onClick={() => replyM.mutate({ commentId: replyTo! })}
        >
          Publicar resposta
        </button>
        <button
          type="button"
          disabled={replyM.isPending || !reply.trim()}
          onClick={() => replyM.mutate({})}
          style={{
            height: 32,
            padding: "0 12px",
            borderRadius: "var(--radius-pill)",
            border: "1px solid var(--border)",
            background: "transparent",
            fontSize: 13,
            cursor: "pointer",
            color: "var(--text-primary)",
          }}
        >
          Comentar no post
        </button>
      </div>
      {cap.privateReply && (
        <Link
          to="/conversations-chat"
          style={{ fontSize: 12, color: "var(--brand-400)", textDecoration: "none" }}
        >
          Conversas (chat ao vivo) →
        </Link>
      )}
    </Card>
  );
}
