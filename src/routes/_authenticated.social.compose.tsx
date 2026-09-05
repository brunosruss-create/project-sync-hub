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
  validatePostTarget,
  PLATFORM_LABELS,
  POST_TYPE_LABELS,
  getLimits,
  getSupportedPostTypes,
  suggestPostType,
  mediaSubsetForPlatform,
  describePostType,
  compatibleCrossPosts,
  type StoredMediaItem,
  type SocialPlatform,
  type PostType,
} from "@/lib/social-post-validation";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import { UpgradePrompt } from "@/features/settings/upgrade-cta";
import { useWorkspaceOwnerId } from "@/hooks/use-workspace-owner";
import { MediaDropzone } from "@/features/social-compose/media-dropzone";
import { AlsoPublishPicker, type TargetDraft } from "@/features/social-compose/network-picker";
import { FormatPicker } from "@/features/social-compose/format-picker";
import { PreviewPanel } from "@/features/social-compose/preview-panel";
import { parseSocialChannel } from "@/features/social-compose/social-session";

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

function SocialComposePage() {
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

  const accounts = (accountsQ.data?.accounts ?? []).filter(
    (a: any) => a.status === "connected",
  );

  const channel = parseSocialChannel(search.network ?? search.channel);
  const channelTypes = getSupportedPostTypes(channel);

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
  const [sharedTitle, setSharedTitle] = React.useState("");
  const [media, setMedia] = React.useState<StoredMediaItem[]>(
    search.mediaUrl
      ? [{ url: search.mediaUrl, type: /\.(mp4|mov|webm)$/i.test(search.mediaUrl) ? "video" : "image" }]
      : [],
  );
  const [postType, setPostType] = React.useState<PostType | null>(channelTypes[0] ?? null);
  const [alsoTargets, setAlsoTargets] = React.useState<TargetDraft[]>([]);
  const [firstComment, setFirstComment] = React.useState("");
  const [youtubePlaylistId, setYoutubePlaylistId] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [scheduledFor, setScheduledFor] = React.useState("");
  const [timezone] = React.useState(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [aiHydrated, setAiHydrated] = React.useState(false);

  const mediaItems = media.map((m) => ({ type: m.type, mime: m.mime, durationSec: m.durationSec }));
  const mediaSig = media.map((m) => `${m.url}:${m.type}:${m.durationSec ?? ""}:${m.mime ?? ""}`).join("|");

  React.useEffect(() => {
    const types = getSupportedPostTypes(channel);
    const next =
      media.length > 0
        ? (suggestPostType(channel, mediaItems) ?? types[0] ?? null)
        : (types[0] ?? null);
    setPostType(next);
    setAlsoTargets([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao trocar o canal
  }, [channel]);

  React.useEffect(() => {
    if (!postType) {
      setAlsoTargets([]);
      return;
    }
    const ok = compatibleCrossPosts(channel, postType, mediaItems);
    setAlsoTargets((prev) =>
      prev.filter((t) => ok.some((o) => o.platform === t.platform && o.postType === t.postType)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaSig, postType, channel]);

  React.useEffect(() => {
    if (aiHydrated) return;
    if (!search.aiAssetId || !search.network) return;
    const suggested = suggestPostType(search.network as SocialPlatform, mediaItems);
    if (suggested) setPostType(suggested);
    setAiHydrated(true);
  }, [aiHydrated, search.aiAssetId, search.network, mediaSig]);

  const primaryAccount = accounts.find((a: any) => a.platform === channel) ?? null;
  const cameFromAiFlow = Boolean(search.aiAssetId);
  const aiFlowStuck =
    cameFromAiFlow && !accountsQ.isLoading && !primaryAccount && aiHydrated;

  const activeType =
    postType && channelTypes.includes(postType) ? postType : (channelTypes[0] ?? null);
  const limits = activeType ? getLimits(channel, activeType) : null;
  const titleLimit = limits?.titleLimit ?? null;
  const needsTitle = Boolean(titleLimit);
  const dropAccept = limits
    ? [...limits.imageFormats, ...limits.videoFormats].join(",")
    : undefined;
  const dropHelper = activeType
    ? `${POST_TYPE_LABELS[activeType]}: ${describePostType(channel, activeType)}. WebP vira JPEG no envio.`
    : undefined;

  const primaryDraft: TargetDraft | null = primaryAccount && activeType
    ? {
        connectionId: primaryAccount.id,
        platform: channel,
        accountName: primaryAccount.account_name ?? channel,
        postType: activeType,
        title: sharedTitle || undefined,
        firstComment: channel === "facebook" ? firstComment : undefined,
        youtubePlaylistId: channel === "youtube" ? youtubePlaylistId : undefined,
      }
    : null;

  const allTargets = primaryDraft ? [primaryDraft, ...alsoTargets] : alsoTargets;

  const primaryValidation = activeType
    ? validatePostTarget({
        platform: channel,
        postType: activeType,
        text: baseText,
        title: sharedTitle || undefined,
        mediaItems,
      })
    : null;
  const titleMissing = Boolean(titleLimit && !sharedTitle.trim());
  const mediaWarning =
    primaryValidation && !primaryValidation.valid
      ? primaryValidation.violations[0]?.message
      : null;

  const isStory = activeType === "story" || activeType === "stories";
  const onlyYoutube = channel === "youtube";
  const textPlaceholder = onlyYoutube
    ? "Descrição do YouTube…"
    : activeType
      ? `Legenda do ${POST_TYPE_LABELS[activeType]}…`
      : "Escreva a legenda…";

  const canSubmit =
    Boolean(primaryDraft && activeType && primaryValidation?.valid && !titleMissing);

  const handleSubmit = async (mode: "now" | "scheduled") => {
    if (!canSubmit || !primaryDraft) {
      toast.error(mediaWarning ?? "Complete o post antes de publicar.");
      return;
    }
    if (mode === "scheduled" && !scheduledFor) {
      toast.error("Defina a data e hora do agendamento.");
      return;
    }
    if (mode === "scheduled" && new Date(scheduledFor).getTime() <= Date.now()) {
      toast.error("O horário de agendamento precisa ser no futuro.");
      return;
    }

    setSubmitting(true);
    try {
      const { id: postId } = await createDraftFn({ data: { baseText } });
      const targetIds: string[] = [];
      for (const t of allTargets) {
        const subset = mediaSubsetForPlatform(t.platform, media);
        const { id: targetId } = await addTargetFn({
          data: {
            postId,
            connectionId: t.connectionId,
            platform: t.platform,
            postType: t.postType!,
            text: t.textOverride ?? baseText,
            title: (t.title ?? sharedTitle) || undefined,
            mediaUrls: subset.map((m) => m.url),
            mediaItems: subset,
          },
        });
        targetIds.push(targetId);
      }
      const iso =
        mode === "scheduled" && scheduledFor
          ? new Date(scheduledFor).toISOString()
          : undefined;
      await submitFn({
        data: {
          postId,
          targets: targetIds.map((id, i) => ({
            targetId: id,
            mode,
            ...(mode === "scheduled" ? { scheduledFor: iso, timezone } : {}),
            firstComment: allTargets[i]?.firstComment,
            youtubePlaylistId: allTargets[i]?.youtubePlaylistId,
          })),
        },
      });
      toast.success(mode === "now" ? "Publicando..." : "Post agendado!");
      if (caps.comment_to_dm && (channel === "instagram" || channel === "facebook")) {
        toast.message("Quer uma DM automática quando comentarem uma palavra?", {
          action: {
            label: "Criar regra",
            onClick: () =>
              navigate({
                to: "/social/automations" as any,
                search: { channel, postId } as any,
              }),
          },
        });
      }
      navigate({
        to: "/social/posts" as any,
        search: { channel } as any,
      });
    } catch (e: any) {
      toast.error(e?.message ?? "Falha ao publicar.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!caps.publish_social) {
    return (
      <div className="flex flex-col" style={{ gap: 12, maxWidth: 520 }}>
        <h1 style={{ fontSize: 22, fontWeight: 600 }}>Novo Post</h1>
        <UpgradePrompt need="publish_social" />
      </div>
    );
  }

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

        {aiFlowStuck || (!accountsQ.isLoading && !primaryAccount) ? (
          <Card style={{ padding: 14, background: "color-mix(in oklab, var(--danger, #EF4444) 8%, transparent)" }}>
            <div style={{ fontSize: 13 }}>
              Nenhuma conta de {PLATFORM_LABELS[channel]} conectada.{" "}
              <a href="/connections" style={{ color: "var(--brand-400)" }}>
                Conecte em Integrações
              </a>
              .
            </div>
          </Card>
        ) : null}

        <Card style={{ padding: 16 }}>
          <FormatPicker platform={channel} value={activeType} onChange={setPostType} />
        </Card>

        <Card style={{ padding: 16 }}>
          <div style={labelStyle}>Mídia</div>
          <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 10 }}>
            Arquivo deste formato. Para outro formato, troque a faixa acima e envie o arquivo certo.
          </p>
          <MediaDropzone
            items={media}
            onChange={setMedia}
            ownerUserId={workspaceOwnerId}
            accept={dropAccept}
            helper={dropHelper}
          />
          {mediaWarning ? (
            <p style={{ fontSize: 12, color: "#B45309", marginTop: 10 }}>{mediaWarning}</p>
          ) : null}
        </Card>

        <Card style={{ padding: 16 }}>
          <div style={labelStyle}>{onlyYoutube ? "Descrição" : "Texto"}</div>
          {needsTitle && (
            <div style={{ marginBottom: 10 }}>
              <input
                value={sharedTitle}
                onChange={(e) => setSharedTitle(e.target.value.slice(0, titleLimit === 999 ? 100 : titleLimit ?? 100))}
                placeholder="Título (YouTube ou carrossel TikTok)"
                style={inputStyle}
              />
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>
                {sharedTitle.length}/{titleLimit ?? 100} caracteres
              </div>
            </div>
          )}
          <textarea
            value={baseText}
            onChange={(e) => setBaseText(e.target.value)}
            placeholder={textPlaceholder}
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
          {limits ? (
            <div style={{ marginTop: 8, fontSize: 11, color: "var(--text-muted)" }}>
              {baseText.length}/{limits.charLimit}
            </div>
          ) : null}
          {isStory ? (
            <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>
              No Stories a API não desenha a legenda em cima da arte. Se a frase precisa aparecer, coloque na
              imagem.
            </p>
          ) : null}
        </Card>

        {activeType ? (
          <AlsoPublishPicker
            accounts={accounts}
            media={media}
            sourcePlatform={channel}
            sourceType={activeType}
            selected={alsoTargets}
            onChange={setAlsoTargets}
          />
        ) : null}

        {(channel === "facebook" || channel === "youtube") && primaryAccount && (
          <Card style={{ padding: 16 }}>
            <div style={labelStyle}>
              {channel === "facebook" ? "Opções do Facebook" : "Opções do YouTube"}
            </div>
            {channel === "facebook" && (
              <label style={{ fontSize: 12 }}>
                Primeiro comentário na Página (opcional)
                <input
                  value={firstComment}
                  onChange={(e) => setFirstComment(e.target.value)}
                  style={inputStyle}
                />
              </label>
            )}
            {channel === "youtube" && (
              <YoutubePlaylistField
                accountId={(primaryAccount as any).account_id ?? ""}
                value={youtubePlaylistId}
                onChange={setYoutubePlaylistId}
              />
            )}
          </Card>
        )}

        {primaryDraft && (
          <Card style={{ padding: 16 }}>
            {titleMissing ? (
              <p style={{ marginBottom: 12, fontSize: 12, color: "#B45309" }}>Preencha o título.</p>
            ) : null}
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
                {submitting ? "Publicando..." : "Publicar agora"}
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
                Agendar
              </button>
            </div>
          </Card>
        )}
      </div>

      <aside className="zf-compose-preview" style={{ position: "sticky", top: 16 }}>
        <div style={{ ...labelStyle, marginBottom: 10 }}>Preview</div>
        <PreviewPanel
          targets={
            allTargets.length > 0
              ? allTargets
              : activeType
                ? [
                    {
                      connectionId: "preview",
                      platform: channel,
                      accountName: PLATFORM_LABELS[channel],
                      postType: activeType,
                    },
                  ]
                : []
          }
          media={media}
          baseText={baseText}
          sharedTitle={sharedTitle}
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
  const listFn = useServerFn(listYoutubePlaylists);
  const q = useQuery({
    queryKey: ["yt-playlists", accountId],
    queryFn: () => listFn({ data: { accountId } }),
    enabled: Boolean(accountId),
  });
  const playlists = q.data?.playlists ?? [];
  return (
    <label style={{ fontSize: 12, display: "block" }}>
      Playlist YouTube
      <select value={value} onChange={(e) => onChange(e.target.value)} style={inputStyle}>
        <option value="">Nenhuma</option>
        {playlists.map((p: any) => (
          <option key={p.id ?? p.playlistId} value={String(p.id ?? p.playlistId)}>
            {p.title ?? p.name ?? p.id}
          </option>
        ))}
      </select>
    </label>
  );
}
