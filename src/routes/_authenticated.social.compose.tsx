import * as React from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";
import { Send, Clock } from "lucide-react";
import { Card } from "@/components/ui/card";
import {
  createSocialDraft,
  addSocialPostTarget,
  submitSocialPost,
  listSocialAccounts,
  listYoutubePlaylists,
} from "@/lib/social-publishing.functions";
import {
  PLATFORM_LABELS,
  getLimits,
  mediaSubsetForPlatform,
  type StoredMediaItem,
  type SocialPlatform,
} from "@/lib/social-post-validation";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import { UpgradePrompt } from "@/features/settings/upgrade-cta";
import { useWorkspaceOwnerId } from "@/hooks/use-workspace-owner";
import { MediaDropzone } from "@/features/social-compose/media-dropzone";
import { type TargetDraft } from "@/features/social-compose/network-picker";
import { FormatPicker } from "@/features/social-compose/format-picker";
import { PreviewPanel } from "@/features/social-compose/preview-panel";
import {
  compatibleTypesFor,
  enabledSelections,
  newNetSel,
  reconcileSelection,
  selectionValid,
  type NetSel,
} from "@/features/social-compose/compose-selection";
import { useLocale } from "@/i18n/locale-provider";

const ComposeSearchSchema = z.object({
  aiAssetId: z.string().optional(),
  network: z.enum(["facebook", "instagram", "tiktok", "youtube"]).optional(),
  text: z.string().optional(),
  mediaUrl: z.string().url().optional(),
  hashtags: z.string().optional(),
  channel: z.enum(["facebook", "instagram", "tiktok", "youtube"]).optional(),
  postId: z.string().uuid().optional(),
});

export const Route = createFileRoute("/_authenticated/social/compose")({
  component: SocialComposePage,
  validateSearch: (search) => ComposeSearchSchema.parse(search),
});

type Account = {
  id: string;
  platform: SocialPlatform;
  account_id?: string;
  account_name?: string | null;
  status?: string;
};

function SocialComposePage() {
  const { t, locale } = useLocale();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const { workspaceOwnerId } = useWorkspaceOwnerId();
  const { caps } = useWorkspacePlan();
  const createDraftFn = useServerFn(createSocialDraft);
  const addTargetFn = useServerFn(addSocialPostTarget);
  const submitFn = useServerFn(submitSocialPost);
  const listAccountsFn = useServerFn(listSocialAccounts);

  const accountsQ = useQuery({
    queryKey: ["social-accounts"],
    queryFn: () => listAccountsFn(),
  });

  const accounts: Account[] = (accountsQ.data?.accounts ?? []).filter(
    (a: any) => a.status === "connected",
  );
  const accountSig = accounts.map((a) => `${a.id}:${a.platform}`).join("|");

  const preferredPlatform = search.network ?? search.channel;

  const initialText = React.useMemo(() => {
    if (!search.text) return "";
    const tags = search.hashtags
      ? search.hashtags
          .split(",")
          .filter(Boolean)
          .map((t) => (t.startsWith("#") ? t : `#${t}`))
          .join(" ")
      : "";
    return tags ? `${search.text}\n\n${tags}` : search.text;
  }, [search.text, search.hashtags]);

  const [baseText, setBaseText] = React.useState(initialText);
  const [media, setMedia] = React.useState<StoredMediaItem[]>(
    search.mediaUrl
      ? [{ url: search.mediaUrl, type: /\.(mp4|mov|webm)$/i.test(search.mediaUrl) ? "video" : "image" }]
      : [],
  );
  const [selections, setSelections] = React.useState<NetSel[]>([]);
  const [scheduledFor, setScheduledFor] = React.useState("");
  const [timezone] = React.useState(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [submitting, setSubmitting] = React.useState(false);

  const mediaSig = media.map((m) => `${m.url}:${m.type}:${m.durationSec ?? ""}:${m.mime ?? ""}`).join("|");

  // Monta/atualiza a lista de redes a partir das contas conectadas, preservando
  // o que o usuário já editou, e recalcula formato/compatibilidade pela mídia.
  React.useEffect(() => {
    if (!accountsQ.data) return;
    setSelections((prev) => {
      const byId = new Map(prev.map((s) => [s.connectionId, s]));
      const next: NetSel[] = accounts.map((a) => {
        const existing = byId.get(a.id);
        if (existing) return existing;
        return newNetSel({
          connectionId: a.id,
          platform: a.platform,
          accountName: a.account_name ?? a.platform,
          enabled: preferredPlatform ? a.platform === preferredPlatform : false,
        });
      });
      if (next.length > 0 && !next.some((n) => n.enabled)) {
        next[0] = { ...next[0], enabled: true };
      }
      return reconcileSelection(next, media);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountSig, accountsQ.data]);

  // Ao trocar a mídia: re-sugere formato e reavalia compatibilidade de cada rede.
  React.useEffect(() => {
    setSelections((prev) => reconcileSelection(prev, media));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaSig]);

  const patchSel = (connectionId: string, patch: Partial<NetSel>) =>
    setSelections((prev) =>
      prev.map((n) => (n.connectionId === connectionId ? { ...n, ...patch } : n)),
    );
  const toggleSel = (connectionId: string) =>
    setSelections((prev) =>
      prev.map((n) => (n.connectionId === connectionId ? { ...n, enabled: !n.enabled } : n)),
    );

  const validation = selectionValid(selections, baseText, media, locale);
  const enabled = enabledSelections(selections);
  const canSubmit = validation.canSubmit;
  const errorByConn = new Map(validation.errors.map((e) => [e.connectionId, e.message]));

  const previewTargets: TargetDraft[] = enabled.map((n) => ({
    connectionId: n.connectionId,
    platform: n.platform,
    accountName: n.accountName,
    postType: n.postType,
    title: n.title || undefined,
    firstComment: n.platform === "facebook" ? n.firstComment || undefined : undefined,
    youtubePlaylistId: n.platform === "youtube" ? n.youtubePlaylistId || undefined : undefined,
  }));

  const handleSubmit = async (mode: "now" | "scheduled") => {
    const v = selectionValid(selections, baseText, media, locale);
    if (!v.canSubmit) {
      toast.error(v.errors[0]?.message ?? t("social.pickCompatible"));
      return;
    }
    if (mode === "scheduled" && !scheduledFor) {
      toast.error(t("social.defineSchedule"));
      return;
    }
    if (mode === "scheduled" && new Date(scheduledFor).getTime() <= Date.now()) {
      toast.error(t("social.scheduleFuture"));
      return;
    }

    setSubmitting(true);
    try {
      const targets = enabledSelections(selections);
      const { id: postId } = await createDraftFn({ data: { baseText } });
      const meta: Array<{
        targetId: string;
        platform: SocialPlatform;
        accountName: string;
        firstComment?: string;
        youtubePlaylistId?: string;
      }> = [];
      for (const t of targets) {
        const subset = mediaSubsetForPlatform(t.platform, media);
        const { id: targetId } = await addTargetFn({
          data: {
            postId,
            connectionId: t.connectionId,
            platform: t.platform,
            postType: t.postType!,
            text: baseText,
            title: t.title || undefined,
            mediaUrls: subset.map((m) => m.url),
            mediaItems: subset,
          },
        });
        meta.push({
          targetId,
          platform: t.platform,
          accountName: t.accountName,
          firstComment: t.platform === "facebook" ? t.firstComment || undefined : undefined,
          youtubePlaylistId: t.platform === "youtube" ? t.youtubePlaylistId || undefined : undefined,
        });
      }
      const iso =
        mode === "scheduled" && scheduledFor
          ? new Date(scheduledFor).toISOString()
          : undefined;
      const resp = await submitFn({
        data: {
          postId,
          targets: meta.map((m) => ({
            targetId: m.targetId,
            mode,
            ...(mode === "scheduled" ? { scheduledFor: iso, timezone } : {}),
            firstComment: m.firstComment,
            youtubePlaylistId: m.youtubePlaylistId,
          })),
        },
      });

      const failed = (resp?.results ?? []).filter((r: { ok: boolean }) => !r.ok);
      if (failed.length > 0) {
        const names = failed.map((f: { targetId: string }) => {
          const m = meta.find((x) => x.targetId === f.targetId);
          return m ? PLATFORM_LABELS[m.platform] : t("social.network");
        });
        toast.error(t("social.didNotPublish", { names: names.join(", ") }));
      } else {
        toast.success(mode === "now" ? t("social.publishing") : t("social.postScheduled"));
      }

      const dmPlatform = enabled.find(
        (n) => n.platform === "instagram" || n.platform === "facebook",
      )?.platform;
      if (caps.comment_to_dm && dmPlatform) {
        toast.message(t("social.dmPrompt"), {
          action: {
            label: t("social.createRule"),
            onClick: () =>
              navigate({
                to: "/social/automations" as any,
                search: { channel: dmPlatform, postId } as any,
              }),
          },
        });
      }
      navigate({ to: "/social/posts" as any, search: {} as any });
    } catch (e: any) {
      toast.error(e?.message ?? t("social.publishFail"));
    } finally {
      setSubmitting(false);
    }
  };

  if (!caps.publish_social) {
    return (
      <div className="flex flex-col" style={{ gap: 12, maxWidth: 520 }}>
        <h1 style={{ fontSize: 22, fontWeight: 600 }}>{t("social.newPost")}</h1>
        <UpgradePrompt need="publish_social" />
      </div>
    );
  }

  const noAccounts = !accountsQ.isLoading && accounts.length === 0;

  return (
    <div
      className="zf-compose-grid grid"
      style={{
        gap: 20,
        alignItems: "start",
        gridTemplateColumns: "minmax(0, 1fr) minmax(260px, 340px)",
      }}
    >
      <style>{`
        @media (max-width: 900px) {
          .zf-compose-grid { grid-template-columns: 1fr !important; }
          .zf-compose-preview { position: static !important; }
        }
      `}</style>
      <div className="flex flex-col" style={{ gap: 16, minWidth: 0 }}>
        {noAccounts ? (
          <Card style={{ padding: 14, background: "color-mix(in oklab, var(--danger, #EF4444) 8%, transparent)" }}>
            <div style={{ fontSize: 13 }}>
              {t("social.noAccountConnected")}{" "}
              <a href="/connections" style={{ color: "var(--brand-400)" }}>
                {t("social.connectInIntegrations")}
              </a>
              .
            </div>
          </Card>
        ) : null}

        <Card style={{ padding: 16 }}>
          <div style={labelStyle}>{t("social.media")}</div>
          <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 10 }}>
            {t("social.mediaShared")}
          </p>
          <MediaDropzone
            items={media}
            onChange={setMedia}
            ownerUserId={workspaceOwnerId}
            helper={t("social.mediaHelper")}
          />
        </Card>

        <Card style={{ padding: 16 }}>
          <div style={labelStyle}>{t("social.title")}</div>
          {media.length === 0 ? (
            <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {t("social.sendMediaFirst")}
            </p>
          ) : selections.length === 0 ? (
            <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {t("social.noAccountConnected")}
            </p>
          ) : (
            <div className="flex flex-col" style={{ gap: 14 }}>
              {selections.map((n) => {
                const account = accounts.find((a) => a.id === n.connectionId);
                const rowError = errorByConn.get(n.connectionId);
                const titleLimit = n.postType
                  ? getLimits(n.platform, n.postType)?.titleLimit ?? null
                  : null;
                return (
                  <div
                    key={n.connectionId}
                    style={{
                      border: "1px solid var(--border)",
                      borderRadius: "var(--radius-control)",
                      padding: 12,
                      opacity: n.incompatible ? 0.7 : 1,
                    }}
                  >
                    <label className="flex items-center" style={{ gap: 8, cursor: n.incompatible ? "not-allowed" : "pointer" }}>
                      <input
                        type="checkbox"
                        checked={n.enabled}
                        disabled={n.incompatible}
                        onChange={() => toggleSel(n.connectionId)}
                      />
                      <span style={{ fontSize: 14, fontWeight: 600 }}>
                        {PLATFORM_LABELS[n.platform]}
                        {n.accountName ? (
                          <span style={{ fontWeight: 400, color: "var(--text-muted)" }}>
                            {" "}({n.accountName})
                          </span>
                        ) : null}
                      </span>
                    </label>

                    {n.incompatible ? (
                      <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>
                        {n.incompatibleReason ?? t("social.incompatibleFile")}
                      </p>
                    ) : n.enabled ? (
                      <div style={{ marginTop: 10 }}>
                        <FormatPicker
                          platform={n.platform}
                          value={n.postType}
                          types={compatibleTypesFor(n.platform, media)}
                          onChange={(pt) => patchSel(n.connectionId, { postType: pt })}
                        />
                        {titleLimit ? (
                          <input
                            value={n.title}
                            onChange={(e) =>
                              patchSel(n.connectionId, { title: e.target.value.slice(0, titleLimit) })
                            }
                            placeholder={t("social.titleRequired")}
                            style={{ ...inputStyle, marginTop: 10 }}
                          />
                        ) : null}
                        {n.platform === "facebook" ? (
                          <input
                            value={n.firstComment}
                            onChange={(e) => patchSel(n.connectionId, { firstComment: e.target.value })}
                            placeholder={t("social.firstCommentPh")}
                            style={{ ...inputStyle, marginTop: 10 }}
                          />
                        ) : null}
                        {n.platform === "youtube" ? (
                          <div style={{ marginTop: 10 }}>
                            <YoutubePlaylistField
                              accountId={account?.account_id ?? ""}
                              value={n.youtubePlaylistId}
                              onChange={(id) => patchSel(n.connectionId, { youtubePlaylistId: id })}
                            />
                          </div>
                        ) : null}
                        {rowError ? (
                          <p style={{ fontSize: 12, color: "#B45309", marginTop: 8 }}>{rowError}</p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card style={{ padding: 16 }}>
          <div style={labelStyle}>{t("social.caption")}</div>
          <textarea
            value={baseText}
            onChange={(e) => setBaseText(e.target.value)}
            placeholder={t("social.captionPh")}
            style={{
              width: "100%",
              minHeight: 120,
              padding: 12,
              border: "1px solid var(--border-strong)",
              borderRadius: "var(--radius-control)",
              background: "var(--bg-base)",
              color: "var(--text-primary)",
              fontSize: 14,
              fontFamily: "inherit",
              resize: "vertical",
            }}
          />
          {validation.charLimit != null ? (
            <div style={{ marginTop: 8, fontSize: 11, color: "var(--text-muted)" }}>
              {baseText.length}/{validation.charLimit}
            </div>
          ) : null}
        </Card>

        <Card style={{ padding: 16 }}>
          <div className="flex flex-wrap items-center" style={{ gap: 10, marginBottom: 12 }}>
            <input
              type="datetime-local"
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
              style={{
                height: 34,
                padding: "0 10px",
                borderRadius: "var(--radius-control)",
                border: "1px solid var(--border-strong)",
                background: "var(--bg-surface)",
                color: "var(--text-primary)",
                fontSize: 13,
              }}
            />
            <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{timezone}</span>
          </div>
          <div className="flex items-center" style={{ gap: 8 }}>
            <button
              type="button"
              onClick={() => handleSubmit("now")}
              disabled={submitting || !canSubmit}
              className="btn-primary"
            >
              <Send size={14} />
              {submitting ? t("social.publishing") : t("social.publishNow")}
            </button>
            <button
              type="button"
              onClick={() => handleSubmit("scheduled")}
              disabled={submitting || !canSubmit}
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
              <Clock size={14} />
              {t("social.schedule")}
            </button>
          </div>
        </Card>
      </div>

      <aside className="zf-compose-preview" style={{ position: "sticky", top: 16 }}>
        <div style={{ ...labelStyle, marginBottom: 10 }}>Preview</div>
        <PreviewPanel
          targets={previewTargets}
          media={media}
          baseText={baseText}
          sharedTitle={enabled.find((n) => n.title)?.title ?? ""}
        />
      </aside>
    </div>
  );
}

const labelStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  color: "var(--text-muted)",
  marginBottom: 8,
  textTransform: "uppercase",
  letterSpacing: "0.04em",
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  height: 36,
  padding: "0 10px",
  borderRadius: "var(--radius-control)",
  border: "1px solid var(--border-strong)",
  background: "var(--bg-base)",
  color: "var(--text-primary)",
  fontSize: 14,
};

function YoutubePlaylistField({
  accountId,
  value,
  onChange,
}: {
  accountId: string;
  value: string;
  onChange: (id: string) => void;
}) {
  const { t } = useLocale();
  const listFn = useServerFn(listYoutubePlaylists);
  const q = useQuery({
    queryKey: ["yt-playlists", accountId],
    queryFn: () => listFn({ data: { accountId } }),
    enabled: Boolean(accountId),
  });
  const playlists = q.data?.playlists ?? [];
  return (
    <label style={{ fontSize: 12, display: "block" }}>
      {t("social.ytPlaylist")}
      <select value={value} onChange={(e) => onChange(e.target.value)} style={inputStyle}>
        <option value="">{t("social.nonePlaylist")}</option>
        {playlists.map((p: any) => (
          <option key={p.id ?? p.playlistId} value={String(p.id ?? p.playlistId)}>
            {p.title ?? p.name ?? p.id}
          </option>
        ))}
      </select>
    </label>
  );
}
