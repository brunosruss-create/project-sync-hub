import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  editPublishedSocialCaption,
  unpublishSocialPost,
  updateUnpublishedSocialContent,
} from "@/lib/social-publishing.functions";
import { socialEditPolicy } from "@/lib/social-edit-policy";
import { resolveTargetMedia, type StoredMediaItem } from "@/lib/social-post-validation";
import { MediaDropzone } from "@/features/social-compose/media-dropzone";
import { useLocale } from "@/i18n/locale-provider";

export function SocialPostEdit({
  post,
  ownerUserId,
  alwaysOpen,
}: {
  post: any;
  ownerUserId: string | null;
  alwaysOpen?: boolean;
}) {
  const { t } = useLocale();
  const qc = useQueryClient();
  const saveDraftFn = useServerFn(updateUnpublishedSocialContent);
  const saveCaptionFn = useServerFn(editPublishedSocialCaption);
  const unpubFn = useServerFn(unpublishSocialPost);
  const policy = socialEditPolicy(post.targets ?? []);
  const initialMedia = resolveTargetMedia((post.targets ?? [])[0] ?? {});
  const [text, setText] = React.useState(String(post.base_text ?? ""));
  const [media, setMedia] = React.useState<StoredMediaItem[]>(initialMedia);
  const [ytTitle, setYtTitle] = React.useState("");
  const [open, setOpen] = React.useState(Boolean(alwaysOpen));

  const draftM = useMutation({
    mutationFn: () =>
      saveDraftFn({
        data: {
          postId: post.id,
          baseText: text,
          mediaUrls: media.map((m) => m.url),
        },
      }),
    onSuccess: () => {
      toast.success(t("social.changesSaved"));
      qc.invalidateQueries({ queryKey: ["social-posts"] });
      qc.invalidateQueries({ queryKey: ["social-post", post.id] });
      if (!alwaysOpen) setOpen(false);
    },
    onError: (e: any) => toast.error(e?.message ?? t("content.saveFail")),
  });

  const captionM = useMutation({
    mutationFn: (platform: "facebook" | "youtube") =>
      saveCaptionFn({
        data: {
          postId: post.id,
          platform,
          content: text,
          title: platform === "youtube" && ytTitle.trim() ? ytTitle.trim() : undefined,
        },
      }),
    onSuccess: () => {
      toast.success(t("social.updatedOnNetwork"));
      qc.invalidateQueries({ queryKey: ["social-posts"] });
    },
    onError: (e: any) => toast.error(e?.message ?? t("social.editPublishedFail")),
  });
  const unpubM = useMutation({
    mutationFn: (platform: "facebook" | "youtube") =>
      unpubFn({ data: { postId: post.id, platform } }),
    onSuccess: () => {
      toast.success(t("social.takenDown"));
      qc.invalidateQueries({ queryKey: ["social-posts"] });
    },
    onError: (e: any) => toast.error(e?.message ?? t("social.unpublishFail")),
  });

  if (
    !policy.canEditCopyAndMedia &&
    !policy.canEditFacebookCaption &&
    !policy.canEditYoutubeCaption &&
    !policy.canUnpublishFacebook &&
    !policy.canUnpublishYoutube &&
    !policy.instagramPublishedLocked &&
    !policy.tiktokPublishedLocked
  ) {
    return null;
  }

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
  const sectionTitle: React.CSSProperties = {
    fontSize: 12,
    fontWeight: 600,
    color: "var(--text-muted)",
    textTransform: "uppercase",
    letterSpacing: "0.04em",
  };

  return (
    <div style={{ marginTop: alwaysOpen ? 12 : 12 }}>
      {!alwaysOpen && (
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
        {open ? t("social.closeEdit") : t("common.edit")}
      </button>
      )}
      {open && (
        <div style={{ marginTop: 10, display: "grid", gap: 10 }}>
          {policy.canEditCopyAndMedia ? (
            <>
              <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                Ainda não saiu: dá para mudar texto e mídia em todos os destinos deste post.
              </p>
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} style={field} />
              <MediaDropzone items={media} onChange={setMedia} ownerUserId={ownerUserId} />
              <button
                type="button"
                className="btn-primary"
                disabled={draftM.isPending}
                onClick={() => draftM.mutate()}
              >
                {draftM.isPending ? t("common.saving") : t("social.saveScheduled")}
              </button>
            </>
          ) : (
            <>
              <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                Depois de publicado não dá para trocar a foto ou o vídeo. Dependendo da rede, ainda
                dá para ajustar o texto. Para sair em outra rede, use Publicar em outra rede abaixo.
              </p>

              {(policy.canEditFacebookCaption || policy.canEditYoutubeCaption) && (
                <div style={{ display: "grid", gap: 8 }}>
                  <div style={sectionTitle}>Ajustar texto</div>
                  <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} style={field} />
                  {policy.canEditYoutubeCaption && (
                    <input
                      value={ytTitle}
                      onChange={(e) => setYtTitle(e.target.value)}
                      placeholder={t("social.ytTitleOptional")}
                      style={field}
                    />
                  )}
                  <div className="flex" style={{ gap: 8, flexWrap: "wrap" }}>
                    {policy.canEditFacebookCaption && (
                      <button
                        type="button"
                        disabled={captionM.isPending}
                        onClick={() => captionM.mutate("facebook")}
                      >
                        Salvar texto no Facebook
                      </button>
                    )}
                    {policy.canEditYoutubeCaption && (
                      <button
                        type="button"
                        disabled={captionM.isPending}
                        onClick={() => captionM.mutate("youtube")}
                      >
                        Salvar texto no YouTube
                      </button>
                    )}
                  </div>
                </div>
              )}

              {policy.instagramPublishedLocked && (
                <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  No Instagram não dá para editar depois de publicado — edite pelo app do Instagram.
                  Facebook ou YouTube no mesmo post continuam ajustáveis.
                </p>
              )}
              {policy.tiktokPublishedLocked && (
                <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  No TikTok não dá para editar depois de publicado — use o app do TikTok.
                </p>
              )}

              {(policy.canUnpublishFacebook || policy.canUnpublishYoutube) && (
                <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
                  <div style={sectionTitle}>Tirar do ar</div>
                  <div className="flex" style={{ gap: 8, flexWrap: "wrap" }}>
                    {policy.canUnpublishFacebook && (
                      <button type="button" disabled={unpubM.isPending} onClick={() => unpubM.mutate("facebook")}>
                        Tirar do ar no Facebook
                      </button>
                    )}
                    {policy.canUnpublishYoutube && (
                      <button type="button" disabled={unpubM.isPending} onClick={() => unpubM.mutate("youtube")}>
                        Excluir do YouTube (não dá para desfazer)
                      </button>
                    )}
                  </div>
                </div>
              )}
              {policy.instagramPublishedLocked && (
                <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  O Instagram não deixa tirar do ar por aqui — use o app do Instagram.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
