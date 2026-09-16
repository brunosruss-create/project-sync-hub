import * as React from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  getCommentAutomationPickerContext,
  listCommentAutomationPickerPosts,
  syncExternalInstagramPosts,
  type PickerPost,
} from "@/lib/comment-automation-picker.functions";
import { upsertCommentAutomation } from "@/lib/comment-automations.functions";
import { isInstagramPermalink } from "@/lib/instagram-permalink";
import { CHANNEL_LABELS } from "@/features/social-compose/social-session";
import { SocialPostMedia, SocialPostThumb } from "@/features/social-compose/social-post-media";
import { useLocale } from "@/i18n/locale-provider";

const REFRESH_MS = 15_000;

export function NewCommentAutomationWizard({
  onDone,
  platform,
  initialPostId,
}: {
  onDone: () => void;
  platform: "instagram" | "facebook";
  initialPostId?: string;
}) {
  const { t } = useLocale();
  const ctxFn = useServerFn(getCommentAutomationPickerContext);
  const listFn = useServerFn(listCommentAutomationPickerPosts);
  const syncFn = useServerFn(syncExternalInstagramPosts);
  const upsertFn = useServerFn(upsertCommentAutomation);
  const qc = useQueryClient();

  const [tab, setTab] = React.useState<"local" | "external">("local");
  const [selected, setSelected] = React.useState<PickerPost | null>(null);
  const [keyword, setKeyword] = React.useState("");
  const [dm, setDm] = React.useState("");
  const [url, setUrl] = React.useState("");
  const [refreshLocked, setRefreshLocked] = React.useState(false);
  const [trigger, setTrigger] = React.useState<"comment" | "story_reply">("comment");
  const [anyPost, setAnyPost] = React.useState(false);
  const [alsoDm, setAlsoDm] = React.useState(false);

  React.useEffect(() => {
    if (!refreshLocked) return;
    const t = window.setTimeout(() => setRefreshLocked(false), REFRESH_MS);
    return () => window.clearTimeout(t);
  }, [refreshLocked]);

  const ctx = useQuery({
    queryKey: ["comment-automation-picker-ctx", platform],
    queryFn: () => ctxFn({ data: { platform } }),
  });

  const list = useQuery({
    queryKey: ["comment-automation-picker", tab, platform],
    queryFn: () => listFn({ data: { tab, platform } }),
    enabled: Boolean(ctx.data?.connected),
  });

  React.useEffect(() => {
    if (!initialPostId || selected) return;
    const hit = (list.data?.posts ?? []).find((p) => p.postId === initialPostId);
    if (hit) setSelected(hit);
  }, [initialPostId, list.data, selected]);

  const sync = useMutation({
    mutationFn: (u?: string) => syncFn({ data: u ? { url: u } : {} }),
    onSuccess: () => {
      setRefreshLocked(true);
      qc.invalidateQueries({ queryKey: ["comment-automation-picker"] });
      toast.success(t("social.listUpdated"));
    },
    onError: (e: any) => toast.error(e?.message ?? t("social.updateFail")),
  });

  const save = useMutation({
    mutationFn: () => {
      const accountWide = !selected && (anyPost || trigger === "story_reply");
      if (!accountWide && !selected) throw new Error(t("social.pickAPost"));
      return upsertFn({
        data: {
          postId: accountWide ? undefined : selected?.postId ?? undefined,
          platformPostId: accountWide ? undefined : selected?.platformPostId,
          captionPreview: accountWide ? undefined : selected?.caption || undefined,
          keyword: keyword.trim(),
          dmMessage: dm.trim(),
          trigger: platform === "facebook" ? "comment" : trigger,
          alsoMatchInDms: alsoDm,
          platform,
          anyPost: accountWide,
        },
      });
    },
    onSuccess: () => {
      toast.success(t("social.ruleOnToast"));
      qc.invalidateQueries({ queryKey: ["comment-automations"] });
      onDone();
    },
    onError: (e: any) => toast.error(e?.message ?? t("social.enableFail")),
  });

  const cooling = refreshLocked;
  const networkLabel = CHANNEL_LABELS[platform];

  if (ctx.isLoading) {
    return <p style={{ fontSize: 13, color: "var(--text-muted)" }}>{t("common.loading")}</p>;
  }

  if (!ctx.data?.connected) {
    return (
      <div style={{ fontSize: 14, color: "var(--text-muted)" }}>
        {t("social.connectChannelLead", { channel: networkLabel })}
        <Link to="/connections" style={{ color: "var(--brand-400)" }}>
          {t("rail.connections")}
        </Link>
        {t("social.connectChannelTail")}
      </div>
    );
  }

  if (selected) {
    return (
      <div className="flex flex-col" style={{ gap: 12 }}>
        <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
          {t("social.ruleOnPostHint", { channel: networkLabel })}
        </p>
        <button type="button" onClick={() => setSelected(null)} style={ghost}>
          ← {t("social.changePost")}
        </button>
        <div style={{ maxWidth: 320 }}>
          <SocialPostMedia
            url={selected.thumbnailUrl}
            type={selected.mediaType}
            maxWidth={320}
            maxHeight={400}
          />
          <div style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 10, whiteSpace: "pre-wrap" }}>
            {selected.caption || t("social.noCaption")}
          </div>
        </div>
        <label style={label}>
          {t("social.keywordTrigger")}
          <input value={keyword} onChange={(e) => setKeyword(e.target.value)} style={input} />
        </label>
        <label style={label}>
          {t("social.dmAutoText")}
          <textarea value={dm} onChange={(e) => setDm(e.target.value)} rows={4} style={input} />
        </label>
        <button
          type="button"
          disabled={save.isPending || !keyword.trim() || !dm.trim()}
          onClick={() => save.mutate()}
          style={primary}
        >
          {save.isPending ? t("social.enabling") : t("social.enableRule")}
        </button>
      </div>
    );
  }

  const posts = list.data?.posts ?? [];

  return (
    <div className="flex flex-col" style={{ gap: 12 }}>
      <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
        {t("social.pickWhereRule", {
          channel: networkLabel,
          account: ctx.data.accountName ? t("social.accountDot", { name: ctx.data.accountName }) : "",
        })}
      </p>
      {platform === "instagram" && (
        <label style={label}>
          {t("social.whenLabel")}
          <select value={trigger} onChange={(e) => setTrigger(e.target.value as any)} style={input}>
            <option value="comment">{t("social.triggerComment")}</option>
            <option value="story_reply">{t("social.triggerStory")}</option>
          </select>
        </label>
      )}
      {trigger === "comment" && (
        <label style={{ fontSize: 12, display: "flex", gap: 8, alignItems: "center" }}>
          <input type="checkbox" checked={anyPost} onChange={(e) => setAnyPost(e.target.checked)} />
          {t("social.anyPostOfAccount")}
        </label>
      )}
      {trigger === "comment" && (
        <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" checked={alsoDm} onChange={(e) => setAlsoDm(e.target.checked)} />
            {t("social.alsoIfSameWordDm")}
          </span>
          <span style={{ color: "var(--text-muted)" }}>
            {t("social.alsoIfSameWordHint")}
          </span>
        </label>
      )}
      {(anyPost || trigger === "story_reply") && (
        <div className="flex flex-col" style={{ gap: 8 }}>
          <label style={label}>
            {t("social.keywordTrigger")}
            <input value={keyword} onChange={(e) => setKeyword(e.target.value)} style={input} />
          </label>
          <label style={label}>
            {t("social.dmAutoText")}
            <textarea value={dm} onChange={(e) => setDm(e.target.value)} rows={3} style={input} />
          </label>
          <button
            type="button"
            disabled={save.isPending || !keyword.trim() || !dm.trim()}
            onClick={() => save.mutate()}
            style={primary}
          >
            {save.isPending ? t("social.enabling") : t("social.enableRule")}
          </button>
        </div>
      )}
      {!(anyPost || trigger === "story_reply") && (
        <>
          <div className="flex" style={{ gap: 6 }}>
            <button type="button" onClick={() => setTab("local")} style={tab === "local" ? tabOn : tabOff}>
              {t("social.fromThisApp")}
            </button>
            <button
              type="button"
              onClick={() => setTab("external")}
              style={tab === "external" ? tabOn : tabOff}
            >
              {t("social.alreadyOnChannel", { channel: networkLabel })}
            </button>
          </div>

          {tab === "external" && platform === "instagram" && (
            <div className="flex flex-col" style={{ gap: 8 }}>
              <div className="flex" style={{ gap: 8 }}>
                <input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder={t("social.pasteIgUrl")}
                  style={{ ...input, flex: 1 }}
                />
                <button
                  type="button"
                  disabled={sync.isPending || !isInstagramPermalink(url)}
                  onClick={() => sync.mutate(url.trim())}
                  style={ghost}
                >
                  {t("common.search")}
                </button>
              </div>
              <button
                type="button"
                disabled={sync.isPending || cooling}
                onClick={() => sync.mutate(undefined)}
                style={ghost}
              >
                {cooling ? t("social.waitRefresh") : t("social.refreshRecent")}
              </button>
            </div>
          )}

          {list.isLoading ? (
            <p style={{ fontSize: 13, color: "var(--text-muted)" }}>{t("social.loadingPosts")}</p>
          ) : posts.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
              {tab === "local"
                ? t("social.noPostsThisChannel")
                : t("social.nothingFoundRefresh")}
            </p>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))",
                gap: 8,
              }}
            >
              {posts.map((p) => (
                <button
                  key={`${p.source}-${p.platformPostId}`}
                  type="button"
                  onClick={() => setSelected(p)}
                  style={{
                    padding: 0,
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    overflow: "hidden",
                    background: "var(--bg-surface)",
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <SocialPostThumb url={p.thumbnailUrl} type={p.mediaType} />
                  <div
                    style={{
                      padding: 6,
                      fontSize: 11,
                      color: "var(--text-muted)",
                      height: 36,
                      overflow: "hidden",
                    }}
                  >
                    {p.caption || t("social.noCaption")}
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

const label: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 4, fontSize: 12 };
const input: React.CSSProperties = {
  border: "1px solid var(--border)",
  borderRadius: 8,
  padding: "8px 10px",
  background: "var(--bg-base)",
  color: "var(--text-primary)",
  fontSize: 13,
};
const ghost: React.CSSProperties = {
  height: 32,
  padding: "0 12px",
  borderRadius: "var(--radius-pill)",
  border: "1px solid var(--border)",
  background: "transparent",
  fontSize: 12,
  cursor: "pointer",
  color: "var(--text-primary)",
};
const primary: React.CSSProperties = {
  ...ghost,
  background: "var(--brand-400)",
  color: "#fff",
  border: "none",
};
const tabOn: React.CSSProperties = { ...ghost, background: "var(--bg-overlay)" };
const tabOff: React.CSSProperties = ghost;
