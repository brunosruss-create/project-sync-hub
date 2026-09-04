import * as React from "react";
import { createFileRoute, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listSocialPosts } from "@/lib/social-publishing.functions";
import { parseSocialChannel } from "@/features/social-compose/social-session";
import { channelCapabilities } from "@/features/social-compose/social-channel-capabilities";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import { UpgradePrompt } from "@/features/settings/upgrade-cta";
import { SocialPostThumb, firstMediaFromTargets } from "@/features/social-compose/social-post-media";
import { SocialCommentThread } from "@/features/social-compose/social-comment-thread";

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
                    <SocialPostThumb url={media?.url ?? null} type={media?.type} />
                  </div>
                  <div style={{ fontSize: 13, minWidth: 0 }}>
                    {(p.base_text || "Sem texto").slice(0, 120)}
                  </div>
                </button>
              );
            })}
          </div>
          {selected && (
            <SocialCommentThread
              postId={selected.id}
              platform={channel as "instagram" | "facebook" | "youtube"}
            />
          )}
        </>
      )}
    </div>
  );
}
