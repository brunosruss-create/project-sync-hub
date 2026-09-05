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

export function SocialPostEdit({
  post,
  ownerUserId,
  alwaysOpen,
}: {
  post: any;
  ownerUserId: string | null;
  alwaysOpen?: boolean;
}) {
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
      toast.success("Rascunho/agendado atualizado na Zernio.");
      qc.invalidateQueries({ queryKey: ["social-posts"] });
      qc.invalidateQueries({ queryKey: ["social-post", post.id] });
      if (!alwaysOpen) setOpen(false);
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao salvar"),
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
      toast.success("Legenda atualizada na rede.");
      qc.invalidateQueries({ queryKey: ["social-posts"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao editar publicado"),
  });
  const unpubM = useMutation({
    mutationFn: (platform: "facebook" | "youtube") =>
      unpubFn({ data: { postId: post.id, platform } }),
    onSuccess: () => {
      toast.success("Despublicado na rede.");
      qc.invalidateQueries({ queryKey: ["social-posts"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao despublicar"),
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
        {open ? "Fechar edição" : "Editar"}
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
                {draftM.isPending ? "Salvando…" : "Salvar nos agendados"}
              </button>
            </>
          ) : (
            <>
              <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                Depois de publicado, cada rede segue a própria API: nenhuma troca foto ou vídeo.
                Facebook ainda aceita nova legenda; YouTube aceita descrição e título. Instagram e
                TikTok não editam o que já saiu — para outra rede, use Publicar em outra rede abaixo.
              </p>
              {(policy.canEditFacebookCaption || policy.canEditYoutubeCaption) && (
                <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} style={field} />
              )}
              {policy.canEditYoutubeCaption && (
                <input
                  value={ytTitle}
                  onChange={(e) => setYtTitle(e.target.value)}
                  placeholder="Título do YouTube (opcional)"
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
                    Salvar legenda no Facebook
                  </button>
                )}
                {policy.canEditYoutubeCaption && (
                  <button
                    type="button"
                    disabled={captionM.isPending}
                    onClick={() => captionM.mutate("youtube")}
                  >
                    Salvar no YouTube
                  </button>
                )}
              </div>
              {policy.instagramPublishedLocked && (
                <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  Este destino no Instagram não edita depois de publicado. Facebook ou YouTube no
                  mesmo post continuam editáveis acima. Para sair em outra rede, use Publicar em
                  outra rede abaixo.
                </p>
              )}
              {policy.tiktokPublishedLocked && (
                <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  Este destino no TikTok não edita depois de publicado. Para outra rede, use
                  Publicar em outra rede abaixo.
                </p>
              )}
              {(policy.canUnpublishFacebook || policy.canUnpublishYoutube) && (
                <div className="flex" style={{ gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                  {policy.canUnpublishFacebook && (
                    <button type="button" disabled={unpubM.isPending} onClick={() => unpubM.mutate("facebook")}>
                      Despublicar no Facebook
                    </button>
                  )}
                  {policy.canUnpublishYoutube && (
                    <button type="button" disabled={unpubM.isPending} onClick={() => unpubM.mutate("youtube")}>
                      Apagar no YouTube (permanente)
                    </button>
                  )}
                </div>
              )}
              {policy.instagramPublishedLocked && (
                <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  Este destino no Instagram não despublica pela API.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
