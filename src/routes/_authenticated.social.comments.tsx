import * as React from "react";
import { createFileRoute, useRouterState } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { parseSocialChannel } from "@/features/social-compose/social-session";
import { channelCapabilities } from "@/features/social-compose/social-channel-capabilities";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import { UpgradePrompt } from "@/features/settings/upgrade-cta";
import { SocialPostThumb } from "@/features/social-compose/social-post-media";
import {
  SocialCommentDetail,
  type InboxComment,
} from "@/features/social-compose/social-comment-thread";
import {
  listSocialCommentsInbox,
  markSocialCommentRead,
  syncSocialCommentsInbox,
} from "@/lib/social-comments.functions";
import { formatCommentAge, snippet } from "@/lib/social-comment-inbox";

export const Route = createFileRoute("/_authenticated/social/comments")({
  component: SocialCommentsPage,
});

function SocialCommentsPage() {
  const search = useRouterState({ select: (s) => s.location.search }) as {
    channel?: string;
    postId?: string;
  };
  const channel = parseSocialChannel(search.channel);
  const { caps } = useWorkspacePlan();
  const cap = channelCapabilities(channel);
  const qc = useQueryClient();
  const listFn = useServerFn(listSocialCommentsInbox);
  const syncFn = useServerFn(syncSocialCommentsInbox);
  const readFn = useServerFn(markSocialCommentRead);
  const [unreadOnly, setUnreadOnly] = React.useState(false);
  const [filterPostId, setFilterPostId] = React.useState<string | null>(search.postId ?? null);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  React.useEffect(() => {
    setFilterPostId(search.postId ?? null);
    setSelectedId(null);
  }, [channel, search.postId]);

  React.useEffect(() => {
    setSelectedId(null);
  }, [filterPostId, unreadOnly]);

  const inboxQ = useQuery({
    queryKey: ["social-comments-inbox", channel, filterPostId, unreadOnly],
    queryFn: () =>
      listFn({
        data: {
          platform: channel as "instagram" | "facebook" | "youtube",
          ...(filterPostId ? { postId: filterPostId } : {}),
          unreadOnly,
        },
      }),
    enabled: cap.comments && (channel === "instagram" || channel === "facebook" || channel === "youtube"),
    refetchOnWindowFocus: true,
    placeholderData: keepPreviousData,
  });

  const syncM = useMutation({
    mutationFn: () =>
      syncFn({ data: { platform: channel as "instagram" | "facebook" | "youtube" } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["social-comments-inbox"] });
      qc.invalidateQueries({ queryKey: ["social-comments-unread"] });
    },
  });

  React.useEffect(() => {
    if (!cap.comments) return;
    if (channel !== "instagram" && channel !== "facebook" && channel !== "youtube") return;
    syncM.mutate();
    // sync ao trocar de canal; o mutate estável do react-query
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel, cap.comments]);

  const comments = (inboxQ.data?.comments ?? []) as InboxComment[];
  const posts = inboxQ.data?.posts ?? [];
  const selected = comments.find((c) => c.id === selectedId) ?? null;

  const readM = useMutation({
    mutationFn: (commentId: string) => readFn({ data: { commentId } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["social-comments-inbox"] });
      qc.invalidateQueries({ queryKey: ["social-comments-unread"] });
    },
  });

  const openComment = (c: InboxComment) => {
    setSelectedId(c.id);
    if (!c.isRead) readM.mutate(c.id);
  };

  if (!caps.publish_social) {
    return <UpgradePrompt need="publish_social" />;
  }

  if (!cap.comments) {
    return (
      <p style={{ fontSize: 14, color: "var(--text-muted)", maxWidth: 520 }}>
        O TikTok não tem API de comentários. Use o app do TikTok, ou troque o canal acima.
      </p>
    );
  }

  if (channel !== "instagram" && channel !== "facebook" && channel !== "youtube") {
    return null;
  }

  const chip = (on: boolean): React.CSSProperties => ({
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
    <div className="flex flex-col" style={{ gap: 14, maxWidth: 1100 }}>
      <div className="flex" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" style={chip(!unreadOnly)} onClick={() => setUnreadOnly(false)}>
          Todos
        </button>
        <button type="button" style={chip(unreadOnly)} onClick={() => setUnreadOnly(true)}>
          Não lidos
          {(inboxQ.data?.unreadTotal ?? 0) > 0 ? ` · ${inboxQ.data!.unreadTotal}` : ""}
        </button>
        {syncM.data?.warning && (
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{syncM.data.warning}</span>
        )}
      </div>

      {posts.length > 0 && (
        <div className="flex" style={{ gap: 8, overflowX: "auto", paddingBottom: 4, alignItems: "center" }}>
          {filterPostId ? (
            <button
              type="button"
              onClick={() => setFilterPostId(null)}
              style={{
                flexShrink: 0,
                background: "transparent",
                border: "none",
                padding: 0,
                fontSize: 12,
                color: "var(--brand-400)",
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              Ver todos
            </button>
          ) : (
            <span
              style={{
                flexShrink: 0,
                fontSize: 12,
                color: "var(--text-muted)",
                whiteSpace: "nowrap",
              }}
            >
              Filtrar por post
            </span>
          )}
          {posts.map((p) => {
            const on = p.id === filterPostId;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setFilterPostId(on ? null : p.id)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  height: 56,
                  padding: "6px 10px 6px 6px",
                  borderRadius: 10,
                  border: on ? "1px solid var(--brand-400)" : "1px solid var(--border)",
                  background: on
                    ? "color-mix(in oklab, var(--brand-400) 8%, transparent)"
                    : "var(--bg-surface)",
                  cursor: "pointer",
                  flexShrink: 0,
                  maxWidth: 220,
                  textAlign: "left",
                }}
              >
                <div style={{ width: 44, flexShrink: 0, borderRadius: 6, overflow: "hidden" }}>
                  <SocialPostThumb url={p.mediaUrl} type={p.mediaType} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12, color: "var(--text-primary)" }}>
                    {snippet(p.baseText || "Sem texto", 42)}
                  </div>
                  {p.unreadCount > 0 && (
                    <div style={{ fontSize: 11, color: "var(--brand-400)" }}>
                      {p.unreadCount} {p.unreadCount === 1 ? "novo" : "novos"}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div
        className="flex"
        style={{
          gap: 16,
          alignItems: "stretch",
          flexWrap: "wrap",
        }}
      >
        <div
          style={{
            flex: "1 1 280px",
            maxWidth: 400,
            minWidth: 260,
            border: "1px solid var(--border)",
            borderRadius: 12,
            background: "var(--bg-surface)",
            overflow: "hidden",
          }}
        >
          {inboxQ.isLoading && !inboxQ.data ? (
            <p style={{ fontSize: 13, color: "var(--text-muted)", padding: 14 }}>Carregando comentários…</p>
          ) : inboxQ.error ? (
            <p style={{ fontSize: 13, color: "var(--text-muted)", padding: 14 }}>
              Comentários indisponíveis no momento.
            </p>
          ) : comments.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--text-muted)", padding: 14 }}>
              {unreadOnly
                ? "Nada novo neste filtro."
                : syncM.data?.warning
                  ? "Ainda não há comentários gravados. A atualização da rede não rodou — no ar, comentários novos entram sozinhos."
                  : "Nenhum comentário neste canal ainda. Publique e aguarde, ou volte em alguns segundos."}
            </p>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {comments.map((c) => {
                const on = c.id === selectedId;
                return (
                  <li key={c.id} style={{ borderBottom: "1px solid var(--border)" }}>
                    <button
                      type="button"
                      onClick={() => openComment(c)}
                      style={{
                        display: "block",
                        width: "100%",
                        textAlign: "left",
                        padding: "12px 14px",
                        background: on
                          ? "color-mix(in oklab, var(--brand-400) 8%, transparent)"
                          : "transparent",
                        border: "none",
                        cursor: "pointer",
                        color: "inherit",
                      }}
                    >
                      <div className="flex" style={{ justifyContent: "space-between", gap: 8 }}>
                        <span
                          style={{
                            fontWeight: c.isRead ? 500 : 700,
                            fontSize: 13,
                          }}
                        >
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
                          color: "var(--text-primary)",
                          fontWeight: c.isRead ? 400 : 500,
                        }}
                      >
                        {snippet(c.message || "—", 90)}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>
                        {snippet(c.postText || "Post", 48)}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div style={{ flex: "2 1 360px", minWidth: 280 }}>
          {selected ? (
            <SocialCommentDetail comment={selected} />
          ) : (
            <p style={{ fontSize: 13, color: "var(--text-muted)", padding: "12px 4px" }}>
              Selecione um comentário para responder.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
