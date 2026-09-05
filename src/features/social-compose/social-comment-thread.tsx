import * as React from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import {
  hideSocialPostComment,
  moderateYoutubeComment,
  privateReplySocialPostComment,
  replySocialPostComment,
} from "@/lib/social-comments.functions";
import { channelCapabilities } from "@/features/social-compose/social-channel-capabilities";
import { SocialPostThumb } from "@/features/social-compose/social-post-media";
import { formatCommentAge, snippet } from "@/lib/social-comment-inbox";
import type { SocialCommentPlatform } from "@/features/social-compose/social-comment-row";

export type InboxComment = {
  id: string;
  postId: string | null;
  platform: SocialCommentPlatform;
  platformCommentId: string;
  authorLabel: string;
  message: string;
  remoteCreatedAt: string | null;
  createdAt: string;
  isHidden: boolean;
  isRead: boolean;
  postText: string;
  postMedia: { url: string; type?: string } | null;
};

export function SocialCommentDetail({ comment }: { comment: InboxComment }) {
  const cap = channelCapabilities(comment.platform);
  const qc = useQueryClient();
  const replyFn = useServerFn(replySocialPostComment);
  const hideFn = useServerFn(hideSocialPostComment);
  const privFn = useServerFn(privateReplySocialPostComment);
  const modFn = useServerFn(moderateYoutubeComment);
  const [reply, setReply] = React.useState("");
  const [dm, setDm] = React.useState("");
  const [mode, setMode] = React.useState<"reply" | "post">("reply");

  React.useEffect(() => {
    setReply("");
    setDm("");
    setMode("reply");
  }, [comment.id]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["social-comments-inbox"] });
    qc.invalidateQueries({ queryKey: ["social-comments-unread"] });
  };

  const postId = comment.postId;
  const canAct = Boolean(postId);

  const replyM = useMutation({
    mutationFn: (opts: { onPost?: boolean }) =>
      replyFn({
        data: {
          postId: postId!,
          platform: comment.platform,
          message: reply,
          ...(opts.onPost ? {} : { commentId: comment.platformCommentId }),
        },
      }),
    onSuccess: (_d, opts) => {
      toast.success(opts.onPost ? "Comentário publicado no post." : "Resposta publicada.");
      setReply("");
      invalidate();
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao responder"),
  });
  const hideM = useMutation({
    mutationFn: (hide: boolean) =>
      hideFn({
        data: {
          postId: postId!,
          platform: comment.platform as "instagram" | "facebook",
          commentId: comment.platformCommentId,
          hide,
        },
      }),
    onSuccess: () => invalidate(),
    onError: (e: any) => toast.error(e?.message ?? "Falha"),
  });
  const dmM = useMutation({
    mutationFn: () =>
      privFn({
        data: {
          postId: postId!,
          platform: comment.platform as "instagram" | "facebook",
          commentId: comment.platformCommentId,
          message: dm.trim(),
        },
      }),
    onSuccess: () => {
      toast.success("Direct enviado.");
      setDm("");
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha no Direct"),
  });
  const modM = useMutation({
    mutationFn: (moderationStatus: "published" | "rejected") =>
      modFn({ data: { postId: postId!, commentId: comment.platformCommentId, moderationStatus } }),
    onSuccess: () => invalidate(),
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
    fontSize: 13,
    background: "transparent",
    border: "none",
    padding: 0,
    cursor: "pointer",
    color: "var(--brand-400)",
  };

  return (
    <Card style={{ padding: 16, display: "grid", gap: 14, minHeight: 280 }}>
      <div className="flex" style={{ gap: 10, alignItems: "center" }}>
        <div style={{ width: 48, flexShrink: 0, borderRadius: 8, overflow: "hidden" }}>
          <SocialPostThumb url={comment.postMedia?.url ?? null} type={comment.postMedia?.type} />
        </div>
        <div style={{ minWidth: 0, fontSize: 12, color: "var(--text-muted)" }}>
          No post
          <div style={{ color: "var(--text-primary)", fontSize: 13 }}>
            {snippet(comment.postText || "Sem texto", 140)}
          </div>
        </div>
      </div>

      <div>
        <div className="flex" style={{ justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
          <div style={{ fontWeight: 600, fontSize: 14 }}>{comment.authorLabel}</div>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {formatCommentAge(comment.remoteCreatedAt ?? comment.createdAt)}
          </div>
        </div>
        <div style={{ fontSize: 14, marginTop: 6, whiteSpace: "pre-wrap" }}>{comment.message || "—"}</div>
        {comment.isHidden && (
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 6 }}>Oculto no Instagram/Facebook</div>
        )}
      </div>

      {!canAct && (
        <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
          Este comentário chegou, mas ainda não achamos o post correspondente no chatzen. Dá para ler; responder
          volta quando o post estiver ligado.
        </p>
      )}

      {canAct && (
        <div className="flex" style={{ gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          {cap.hideComment && (
            <button
              type="button"
              style={ghost}
              onClick={() => hideM.mutate(!comment.isHidden)}
              disabled={hideM.isPending}
            >
              {comment.isHidden ? "Mostrar" : "Ocultar"}
            </button>
          )}
          {cap.youtubeModeration && (
            <>
              <button type="button" style={ghost} onClick={() => modM.mutate("published")}>
                Aprovar
              </button>
              <button type="button" style={ghost} onClick={() => modM.mutate("rejected")}>
                Rejeitar
              </button>
            </>
          )}
        </div>
      )}

      {canAct && (
        <label style={{ fontSize: 12, color: "var(--text-muted)" }}>
          {mode === "post" ? "Novo comentário no post" : `Responder ${comment.authorLabel}`}
          <textarea
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            rows={3}
            placeholder={mode === "post" ? "Escreva um comentário no post" : "Escreva a resposta"}
            style={{ ...field, marginTop: 4 }}
          />
        </label>
      )}
      {canAct && (
        <div className="flex" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className="btn-primary"
            disabled={replyM.isPending || !reply.trim() || mode !== "reply"}
            onClick={() => replyM.mutate({})}
          >
            Responder
          </button>
          <button
            type="button"
            disabled={replyM.isPending || !reply.trim()}
            onClick={() => {
              if (mode !== "post") {
                setMode("post");
                return;
              }
              replyM.mutate({ onPost: true });
            }}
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
            {mode === "post" ? "Publicar no post" : "Comentar no post"}
          </button>
          {mode === "post" && (
            <button type="button" style={ghost} onClick={() => setMode("reply")}>
              Voltar para responder
            </button>
          )}
        </div>
      )}

      {canAct && cap.privateReply && (
        <div style={{ display: "grid", gap: 6 }}>
          <input
            value={dm}
            onChange={(e) => setDm(e.target.value)}
            placeholder="Mensagem no Direct"
            style={field}
          />
          <div className="flex" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              style={ghost}
              disabled={!dm.trim() || dmM.isPending}
              onClick={() => dmM.mutate()}
            >
              Enviar Direct
            </button>
            <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
              Até 7 dias após o comentário.
            </span>
          </div>
        </div>
      )}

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
