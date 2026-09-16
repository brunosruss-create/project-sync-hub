import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { X } from "lucide-react";
import {
  listSocialCommentsInbox,
  markSocialCommentRead,
  syncSocialCommentsInbox,
} from "@/lib/social-comments.functions";
import {
  SocialCommentDetail,
  type InboxComment,
} from "@/features/social-compose/social-comment-thread";
import { CHANNEL_LABELS } from "@/features/social-compose/social-session";
import {
  isSocialCommentPlatform,
  type SocialCommentPlatform,
} from "@/features/social-compose/social-comment-row";
import { formatCommentAge, snippet } from "@/lib/social-comment-inbox";
import { useLocale } from "@/i18n/locale-provider";

const COMMENT_NETWORKS: SocialCommentPlatform[] = ["instagram", "facebook", "youtube"];

/** Redes deste post que já publicaram e têm comentários (IG/FB/YT). */
export function commentableNetworks(targets: any[] | undefined): SocialCommentPlatform[] {
  const set = new Set<SocialCommentPlatform>();
  for (const t of targets ?? []) {
    if (
      t?.status === "published" &&
      isSocialCommentPlatform(t?.platform) &&
      COMMENT_NETWORKS.includes(t.platform)
    ) {
      set.add(t.platform);
    }
  }
  return [...set];
}

export function PostCommentsDrawer({
  postId,
  postText,
  networks,
  onClose,
}: {
  postId: string;
  postText: string;
  networks: SocialCommentPlatform[];
  onClose: () => void;
}) {
  const { t } = useLocale();
  const qc = useQueryClient();
  const listFn = useServerFn(listSocialCommentsInbox);
  const syncFn = useServerFn(syncSocialCommentsInbox);
  const readFn = useServerFn(markSocialCommentRead);
  const [platform, setPlatform] = React.useState<SocialCommentPlatform>(
    networks[0] ?? "instagram",
  );
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  React.useEffect(() => {
    setSelectedId(null);
  }, [platform]);

  const inboxQ = useQuery({
    queryKey: ["social-comments-inbox", platform, postId, false],
    queryFn: () => listFn({ data: { platform, postId } }),
  });

  const syncM = useMutation({
    mutationFn: () => syncFn({ data: { platform } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["social-comments-inbox"] });
      qc.invalidateQueries({ queryKey: ["social-comments-unread"] });
    },
  });

  React.useEffect(() => {
    syncM.mutate();
    // sincroniza ao abrir e ao trocar de rede
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platform, postId]);

  const readM = useMutation({
    mutationFn: (commentId: string) => readFn({ data: { commentId } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["social-comments-inbox"] });
      qc.invalidateQueries({ queryKey: ["social-comments-unread"] });
    },
  });

  const comments = (inboxQ.data?.comments ?? []) as InboxComment[];
  const selected = comments.find((c) => c.id === selectedId) ?? null;

  const openComment = (c: InboxComment) => {
    setSelectedId(c.id);
    if (!c.isRead) readM.mutate(c.id);
  };

  const pill = (on: boolean): React.CSSProperties => ({
    height: 28,
    padding: "0 10px",
    borderRadius: "var(--radius-pill)",
    border: on ? "1px solid var(--brand-400)" : "1px solid var(--border)",
    background: on ? "color-mix(in oklab, var(--brand-400) 10%, transparent)" : "transparent",
    color: on ? "var(--brand-400)" : "var(--text-primary)",
    fontSize: 12,
    cursor: "pointer",
  });

  return (
    <>
      <div
        onClick={onClose}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,0.45)",
          zIndex: 50,
        }}
      />
      <aside
        role="dialog"
        aria-label={t("social.commentsAria")}
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          height: "100vh",
          width: 460,
          maxWidth: "100vw",
          background: "var(--bg-surface)",
          borderLeft: "1px solid var(--border)",
          zIndex: 51,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          className="flex items-start justify-between"
          style={{ gap: 10, padding: "14px 16px", borderBottom: "1px solid var(--border)" }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>{t("social.comments")}</div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              {snippet(postText || t("social.noTextSnippet"), 60)}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              color: "var(--text-muted)",
              padding: 4,
            }}
          >
            <X size={18} />
          </button>
        </div>

        {networks.length > 1 && (
          <div className="flex" style={{ gap: 8, padding: "10px 16px 0", flexWrap: "wrap" }}>
            {networks.map((n) => (
              <button
                key={n}
                type="button"
                style={pill(n === platform)}
                onClick={() => setPlatform(n)}
              >
                {CHANNEL_LABELS[n]}
              </button>
            ))}
          </div>
        )}

        <div style={{ flex: 1, overflowY: "auto", padding: 16 }}>
          {selected ? (
            <div className="flex flex-col" style={{ gap: 10 }}>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                style={{
                  alignSelf: "flex-start",
                  fontSize: 13,
                  color: "var(--brand-400)",
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  padding: 0,
                }}
              >
                ← {t("social.backToComments")}
              </button>
              <SocialCommentDetail comment={selected} />
            </div>
          ) : inboxQ.isLoading ? (
            <p style={{ fontSize: 13, color: "var(--text-muted)" }}>{t("social.loadingComments")}</p>
          ) : inboxQ.error ? (
            <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
              {t("social.commentsUnavailable")}
            </p>
          ) : comments.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
              {t("social.noCommentsOnPost")}
            </p>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 4 }}>
              {comments.map((c) => (
                <li key={c.id} style={{ borderBottom: "1px solid var(--border)" }}>
                  <button
                    type="button"
                    onClick={() => openComment(c)}
                    style={{
                      display: "block",
                      width: "100%",
                      textAlign: "left",
                      padding: "10px 4px",
                      background: "transparent",
                      border: "none",
                      cursor: "pointer",
                      color: "inherit",
                    }}
                  >
                    <div className="flex" style={{ justifyContent: "space-between", gap: 8 }}>
                      <span style={{ fontWeight: c.isRead ? 500 : 700, fontSize: 13 }}>
                        {c.authorLabel}
                      </span>
                      <span style={{ fontSize: 11, color: "var(--text-muted)", flexShrink: 0 }}>
                        {formatCommentAge(c.remoteCreatedAt ?? c.createdAt)}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: 13,
                        marginTop: 2,
                        fontWeight: c.isRead ? 400 : 500,
                      }}
                    >
                      {snippet(c.message || "—", 90)}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </>
  );
}
