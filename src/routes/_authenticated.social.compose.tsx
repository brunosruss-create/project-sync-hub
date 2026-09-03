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
  getLimits,
  describeComposeFit,
  suggestPostType,
  mediaSubsetForPlatform,
  type StoredMediaItem,
  type SocialPlatform,
} from "@/lib/social-post-validation";
import { PLAN_UPSELL_COPY, parseWorkspaceCapabilities } from "@/lib/workspace-capabilities";
import { useProfile } from "@/hooks/use-profile";
import { useWorkspaceOwnerId } from "@/hooks/use-workspace-owner";
import { MediaDropzone } from "@/features/social-compose/media-dropzone";
import { NetworkPicker, type TargetDraft } from "@/features/social-compose/network-picker";
import { PreviewPanel } from "@/features/social-compose/preview-panel";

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
  const { data: profile } = useProfile();
  const { workspaceOwnerId } = useWorkspaceOwnerId();
  const caps = parseWorkspaceCapabilities(profile?.capabilities);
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
  const [targets, setTargets] = React.useState<TargetDraft[]>([]);
  const [submitting, setSubmitting] = React.useState(false);
  const [scheduledFor, setScheduledFor] = React.useState("");
  const [timezone] = React.useState(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [showOverrides, setShowOverrides] = React.useState(false);
  const [aiHydrated, setAiHydrated] = React.useState(false);

  const mediaSig = media.map((m) => `${m.url}:${m.type}:${m.durationSec ?? ""}`).join("|");
  const mediaItems = media.map((m) => ({ type: m.type, mime: m.mime, durationSec: m.durationSec }));

  React.useEffect(() => {
    setTargets((prev) =>
      prev
        .map((t) => {
          if (media.length === 0) return { ...t, postType: t.postType };
          const fit = describeComposeFit(t.platform, mediaItems);
          if (!fit.compatible) return null;
          if (t.postType && fit.postTypes.includes(t.postType)) return t;
          return { ...t, postType: suggestPostType(t.platform, mediaItems) };
        })
        .filter((t): t is TargetDraft => t != null),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mediaSig captures media
  }, [mediaSig]);

  React.useEffect(() => {
    if (aiHydrated) return;
    if (!search.aiAssetId || !search.network) return;
    if (accounts.length === 0) return;
    const conn = accounts.find((a: any) => a.platform === search.network);
    if (!conn) {
      toast.error(`Você não tem uma conta ${search.network} conectada. Conecte antes de continuar.`);
      setAiHydrated(true);
      return;
    }
    const suggested = suggestPostType(search.network as SocialPlatform, mediaItems);
    setTargets([
      {
        connectionId: conn.id,
        platform: search.network as SocialPlatform,
        accountName: conn.account_name ?? conn.platform,
        postType: suggested,
      },
    ]);
    setAiHydrated(true);
  }, [aiHydrated, search.aiAssetId, search.network, accounts, mediaSig]);

  React.useEffect(() => {
    if (search.aiAssetId) return;
    if (targets.length > 0) return;
    if (accounts.length === 0) return;
    const ch = search.channel;
    if (!ch) return;
    const conn = accounts.find((a: any) => a.platform === ch);
    if (!conn) return;
    const fit = describeComposeFit(ch as SocialPlatform, mediaItems);
    const suggested =
      media.length > 0
        ? suggestPostType(ch as SocialPlatform, mediaItems)
        : (fit.postTypes[0] ?? null);
    setTargets([
      {
        connectionId: conn.id,
        platform: ch as SocialPlatform,
        accountName: conn.account_name ?? conn.platform,
        postType: suggested,
      },
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só pré-marca com destinos vazios
  }, [accounts, search.channel, search.aiAssetId, targets.length]);

  const cameFromAiFlow = Boolean(search.aiAssetId);
  const aiFlowStuck =
    cameFromAiFlow && !accountsQ.isLoading && targets.length === 0 && aiHydrated;

  const needsTitle = targets.some((t) => t.postType && getLimits(t.platform, t.postType)?.titleLimit);
  const titleLimit = targets.reduce((min, t) => {
    const lim = t.postType ? getLimits(t.platform, t.postType)?.titleLimit : null;
    if (!lim) return min;
    return Math.min(min, lim);
  }, 999);

  const onlyYoutube = targets.length > 0 && targets.every((t) => t.platform === "youtube");
  const textPlaceholder = onlyYoutube
    ? "Descrição do YouTube…"
    : targets.length === 1 && targets[0].platform === "instagram"
      ? "Legenda do Instagram…"
      : "Escreva a legenda do post…";

  const validationErrors = targets.flatMap((t) => {
    if (!t.postType) {
      return [`${PLATFORM_LABELS[t.platform]}: selecione o tipo de publicação.`];
    }
    const subset = mediaSubsetForPlatform(t.platform, media);
    const result = validatePostTarget({
      platform: t.platform,
      postType: t.postType,
      text: t.textOverride ?? baseText,
      title: t.title ?? sharedTitle,
      mediaItems: subset.map((m) => ({
        type: m.type,
        mime: m.mime,
        durationSec: m.durationSec,
      })),
    });
    const lim = getLimits(t.platform, t.postType);
    const extra: string[] = [];
    if (lim?.titleLimit && !(t.title ?? sharedTitle).trim()) {
      extra.push(`${PLATFORM_LABELS[t.platform]}: preencha o título.`);
    }
    return [
      ...result.violations.map((v) => `${PLATFORM_LABELS[t.platform]}: ${v.message}`),
      ...extra,
    ];
  });

  const canSubmit = targets.length > 0 && targets.every((t) => t.postType) && validationErrors.length === 0;

  const charHints = targets
    .filter((t) => t.postType)
    .map((t) => {
      const lim = getLimits(t.platform, t.postType!);
      const len = (t.textOverride ?? baseText).length;
      return `${PLATFORM_LABELS[t.platform]} ${len}/${lim?.charLimit ?? "—"}`;
    });

  const handleSubmit = async (mode: "now" | "scheduled") => {
    if (!canSubmit) {
      toast.error(validationErrors[0] ?? "Complete o post antes de publicar.");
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
      for (const t of targets) {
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
      await submitFn({
        data: {
          postId,
          targets: targetIds.map((id, i) => ({
            targetId: id,
            mode,
            ...(mode === "scheduled" ? { scheduledFor, timezone } : {}),
            firstComment: targets[i]?.firstComment,
            youtubePlaylistId: targets[i]?.youtubePlaylistId,
          })),
        },
      });
      const igOrFb = targets.find((t) => t.platform === "instagram" || t.platform === "facebook");
      toast.success(mode === "now" ? "Publicando..." : "Post agendado!");
      if (caps.comment_to_dm && igOrFb) {
        toast.message("Quer uma DM automática quando comentarem uma palavra?", {
          action: {
            label: "Criar regra",
            onClick: () =>
              navigate({
                to: "/social/automations" as any,
                search: { channel: igOrFb.platform, postId } as any,
              }),
          },
        });
      }
      navigate({
        to: "/social/posts" as any,
        search: { channel: (targets[0]?.platform ?? "instagram") as any },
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
        <p style={{ fontSize: 14, color: "var(--text-muted)" }}>{PLAN_UPSELL_COPY}</p>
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

        {aiFlowStuck ? (
          <Card style={{ padding: 14, background: "color-mix(in oklab, var(--danger, #EF4444) 8%, transparent)" }}>
            <div style={{ fontSize: 13 }}>
              Não conseguimos selecionar a conta. Conecte em{" "}
              <a href="/connections" style={{ color: "var(--brand-400)" }}>Integrações</a>.
            </div>
          </Card>
        ) : null}

        <Card style={{ padding: 16 }}>
          <div style={labelStyle}>Mídia</div>
          <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 10 }}>
            O mesmo arquivo vai para as redes que aceitam o formato. Foto não publica no YouTube nem no TikTok
            em vídeo.
          </p>
          <MediaDropzone items={media} onChange={setMedia} ownerUserId={workspaceOwnerId} />
        </Card>

        <Card style={{ padding: 16 }}>
          <div style={labelStyle}>{onlyYoutube ? "Descrição" : "Texto"}</div>
          {needsTitle && (
            <div style={{ marginBottom: 10 }}>
              <input
                value={sharedTitle}
                onChange={(e) => setSharedTitle(e.target.value.slice(0, titleLimit === 999 ? 100 : titleLimit))}
                placeholder="Título (YouTube ou carrossel TikTok)"
                style={inputStyle}
              />
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>
                {sharedTitle.length}/{titleLimit === 999 ? 100 : titleLimit} caracteres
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
          {charHints.length > 0 && (
            <div style={{ marginTop: 8, fontSize: 11, color: "var(--text-muted)" }}>
              {charHints.join(" · ")}
            </div>
          )}
          {targets.length > 0 && (
            <button
              type="button"
              onClick={() => setShowOverrides((v) => !v)}
              style={{
                marginTop: 10,
                background: "transparent",
                border: "none",
                color: "var(--brand-400)",
                fontSize: 12,
                cursor: "pointer",
                padding: 0,
              }}
            >
              {showOverrides ? "Ocultar ajuste por rede" : "Ajustar por rede"}
            </button>
          )}
          {showOverrides &&
            targets.map((t) => (
              <div key={t.connectionId} style={{ marginTop: 10 }}>
                <div style={{ fontSize: 12, fontWeight: 500, marginBottom: 4 }}>
                  {PLATFORM_LABELS[t.platform]}
                </div>
                <textarea
                  value={t.textOverride ?? baseText}
                  onChange={(e) =>
                    setTargets((prev) =>
                      prev.map((x) =>
                        x.connectionId === t.connectionId ? { ...x, textOverride: e.target.value } : x,
                      ),
                    )
                  }
                  style={{
                    width: "100%",
                    minHeight: 72,
                    padding: 8,
                    fontSize: 13,
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius-control)",
                    background: "var(--bg-base)",
                    color: "var(--text-primary)",
                    fontFamily: "inherit",
                  }}
                />
              </div>
            ))}
        </Card>

        <Card style={{ padding: 16 }}>
          <div style={labelStyle}>Redes</div>
          {accounts.length === 0 ? (
            <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
              Nenhuma conta conectada.{" "}
              <a href="/connections" style={{ color: "var(--brand-400)" }}>
                Conecte em Integrações →
              </a>
            </div>
          ) : (
            <NetworkPicker accounts={accounts} media={media} targets={targets} onChange={setTargets} />
          )}
        </Card>
        {targets.some((t) => t.platform === "facebook" || t.platform === "youtube") && (
          <Card style={{ padding: 16 }}>
            {targets
              .filter((t) => t.platform === "facebook" || t.platform === "youtube")
              .map((t) => (
                <div key={t.connectionId} style={{ marginBottom: 14 }}>
                  <div style={labelStyle}>
                    {t.platform === "facebook" ? "Opções do Facebook" : "Opções do YouTube"}
                  </div>
                  {t.platform === "facebook" && (
                    <label style={{ fontSize: 12 }}>
                      Primeiro comentário na Página (opcional)
                      <input
                        value={t.firstComment ?? ""}
                        onChange={(e) =>
                          setTargets((prev) =>
                            prev.map((x) =>
                              x.connectionId === t.connectionId ? { ...x, firstComment: e.target.value } : x,
                            ),
                          )
                        }
                        style={inputStyle}
                      />
                    </label>
                  )}
                  {t.platform === "youtube" && (
                    <YoutubePlaylistField
                      accountId={
                        (accounts.find((a: any) => a.id === t.connectionId) as any)?.account_id ?? ""
                      }
                      value={t.youtubePlaylistId ?? ""}
                      onChange={(youtubePlaylistId) =>
                        setTargets((prev) =>
                          prev.map((x) =>
                            x.connectionId === t.connectionId ? { ...x, youtubePlaylistId } : x,
                          ),
                        )
                      }
                    />
                  )}
                </div>
              ))}
          </Card>
        )}

        {targets.length > 0 && (
          <Card style={{ padding: 16 }}>
            {validationErrors.length > 0 && (
              <ul style={{ marginBottom: 12, paddingLeft: 18, fontSize: 12, color: "#B45309" }}>
                {validationErrors.map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            )}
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
        <div
          className="flex"
          style={{ gap: 12, overflowX: "auto", paddingBottom: 8 }}
        >
          <PreviewPanel targets={targets} media={media} baseText={baseText} sharedTitle={sharedTitle} />
        </div>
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
