import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  hideSocialPostComment,
  listSocialPostComments,
  moderateYoutubeComment,
  privateReplySocialPostComment,
  replySocialPostComment,
} from "@/lib/social-comments.functions";

type Platform = "instagram" | "facebook" | "youtube";

export function SocialPostComments({ post }: { post: any }) {
  const targets = (post.targets ?? []) as any[];
  const options: Platform[] = ["instagram", "facebook", "youtube"].filter((p) =>
    targets.some((t) => t.platform === p && t.status === "published"),
  ) as Platform[];
  const tiktokPublished = targets.some((t) => t.platform === "tiktok" && t.status === "published");
  const [platform, setPlatform] = React.useState<Platform | null>(options[0] ?? null);
  const [open, setOpen] = React.useState(false);
  const [reply, setReply] = React.useState("");
  const [replyTo, setReplyTo] = React.useState<string | null>(null);
  const [dm, setDm] = React.useState("");

  const qc = useQueryClient();
  const listFn = useServerFn(listSocialPostComments);
  const replyFn = useServerFn(replySocialPostComment);
  const hideFn = useServerFn(hideSocialPostComment);
  const privFn = useServerFn(privateReplySocialPostComment);
  const modFn = useServerFn(moderateYoutubeComment);

  const q = useQuery({
    queryKey: ["social-comments", post.id, platform],
    queryFn: () => listFn({ data: { postId: post.id, platform: platform! } }),
    enabled: open && !!platform,
  });

  const replyM = useMutation({
    mutationFn: () =>
      replyFn({
        data: { postId: post.id, platform: platform!, message: reply, commentId: replyTo ?? undefined },
      }),
    onSuccess: () => {
      toast.success("Resposta publicada.");
      setReply("");
      setReplyTo(null);
      qc.invalidateQueries({ queryKey: ["social-comments", post.id] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao responder"),
  });
  const hideM = useMutation({
    mutationFn: (p: { commentId: string; hide: boolean }) =>
      hideFn({ data: { postId: post.id, platform: platform as "instagram" | "facebook", commentId: p.commentId, hide: p.hide } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["social-comments", post.id] }),
    onError: (e: any) => toast.error(e?.message ?? "Falha"),
  });
  const dmM = useMutation({
    mutationFn: (commentId: string) =>
      privFn({
        data: { postId: post.id, platform: platform as "instagram" | "facebook", commentId, message: dm },
      }),
    onSuccess: () => {
      toast.success("DM enviada (até 7 dias após o comentário).");
      setDm("");
      qc.invalidateQueries({ queryKey: ["social-comments", post.id] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha na DM"),
  });
  const modM = useMutation({
    mutationFn: (p: { commentId: string; moderationStatus: "published" | "rejected" | "heldForReview" }) =>
      modFn({ data: { postId: post.id, commentId: p.commentId, moderationStatus: p.moderationStatus } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["social-comments", post.id] }),
    onError: (e: any) => toast.error(e?.message ?? "Falha na moderação"),
  });

  if (options.length === 0 && !tiktokPublished) return null;

  const field: React.CSSProperties = {
    width: "100%",
    marginTop: 4,
    padding: "8px 10px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-base)",
    color: "var(--text-primary)",
    fontSize: 13,
  };

  return (
    <div style={{ marginTop: 10 }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        style={{
          fontSize: 13,
          background: "transparent",
          border: "1px solid var(--border)",
          borderRadius: 8,
          padding: "6px 10px",
          cursor: "pointer",
        }}
      >
        {open ? "Fechar comentários" : "Comentários"}
      </button>
      {open && (
        <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
          {tiktokPublished && (
            <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
              TikTok não tem API de comentários. Use Instagram, Facebook ou YouTube.
            </p>
          )}
          {options.length > 0 && (
            <select
              value={platform ?? ""}
              onChange={(e) => setPlatform(e.target.value as Platform)}
              style={field}
            >
              {options.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          )}
          {q.isLoading && <p style={{ fontSize: 12, color: "var(--text-muted)" }}>Carregando…</p>}
          {q.error && (
            <p style={{ fontSize: 12, color: "var(--danger, #c44)" }}>
              {(q.error as any).message ?? "Não deu para listar."}
            </p>
          )}
          {(q.data?.comments ?? []).map((c: any) => (
            <div
              key={c.id}
              style={{ padding: 8, borderRadius: 8, background: "var(--bg-overlay)", fontSize: 13 }}
            >
              <div style={{ fontWeight: 600 }}>{c.from?.name ?? c.from?.username ?? "—"}</div>
              <div>{c.message ?? c.text ?? ""}</div>
              <div className="flex" style={{ gap: 8, marginTop: 6, flexWrap: "wrap" }}>
                <button type="button" onClick={() => setReplyTo(c.id)}>
                  Responder
                </button>
                {(platform === "instagram" || platform === "facebook") && (
                  <>
                    <button
                      type="button"
                      onClick={() => hideM.mutate({ commentId: c.id, hide: !c.isHidden })}
                    >
                      {c.isHidden ? "Mostrar" : "Ocultar"}
                    </button>
                    <button type="button" onClick={() => dmM.mutate(c.id)} disabled={!dm.trim()}>
                      DM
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
          {platform && (
            <>
              {(platform === "instagram" || platform === "facebook") && (
                <input
                  value={dm}
                  onChange={(e) => setDm(e.target.value)}
                  placeholder="Texto da DM privada (7 dias)"
                  style={field}
                />
              )}
              <textarea
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder={replyTo ? "Resposta ao comentário…" : "Responder no post…"}
                rows={2}
                style={field}
              />
              <button type="button" className="btn-primary" disabled={replyM.isPending || !reply.trim()} onClick={() => replyM.mutate()}>
                Publicar resposta
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
