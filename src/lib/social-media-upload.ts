import { supabase } from "@/integrations/supabase/client";
import { mediaTypeFromMimeOrUrl, type MediaType } from "@/lib/social-post-validation";

export const IMAGE_MAX_BYTES = 15 * 1024 * 1024;
export const VIDEO_MAX_BYTES = 500 * 1024 * 1024;

const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const VIDEO_MIMES = new Set(["video/mp4", "video/quicktime", "video/webm"]);

export function isWebpFile(file: { type?: string; name?: string }): boolean {
  const mime = (file.type || "").toLowerCase();
  return mime === "image/webp" || /\.webp(\?|#|$)/i.test(file.name || "");
}

export async function webpFileToJpeg(file: File, quality = 0.9): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Não foi possível ler o WebP."));
      el.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas indisponível.");
    ctx.drawImage(img, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Falha ao converter WebP."))),
        "image/jpeg",
        quality,
      );
    });
    const base = (file.name || "imagem").replace(/\.webp$/i, "");
    return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function classifyFile(file: File): { type: MediaType; ok: boolean; reason?: string } {
  const mime = (file.type || "").toLowerCase();
  const type = mediaTypeFromMimeOrUrl(mime, file.name);
  if (type === "image" && !IMAGE_MIMES.has(mime) && mime) {
    return { type, ok: false, reason: `Formato de imagem não aceito (${mime || file.name}). Use JPEG, PNG, WebP ou GIF.` };
  }
  if (type === "video" && mime && !VIDEO_MIMES.has(mime)) {
    return { type, ok: false, reason: `Formato de vídeo não aceito (${mime}). Use MP4, MOV ou WebM.` };
  }
  if (type === "image" && file.size > IMAGE_MAX_BYTES) {
    return { type, ok: false, reason: "Imagem acima de 15 MB." };
  }
  if (type === "video" && file.size > VIDEO_MAX_BYTES) {
    return { type, ok: false, reason: "Vídeo acima de 500 MB." };
  }
  if (!mime && type === "image") {
    return { type, ok: false, reason: "Não foi possível identificar o arquivo. Envie uma foto ou vídeo." };
  }
  return { type, ok: true };
}

export async function probeImage(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    img.src = url;
  });
}

export async function probeVideo(url: string): Promise<{ durationSec: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const el = document.createElement("video");
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      resolve({
        durationSec: Number.isFinite(el.duration) ? Math.round(el.duration) : 0,
        width: el.videoWidth,
        height: el.videoHeight,
      });
      el.src = "";
    };
    el.onerror = () => reject(new Error("Não foi possível ler o vídeo."));
    el.src = url;
  });
}

export async function uploadSocialMedia(
  file: File,
  ownerUserId: string,
): Promise<{ url: string; path: string; mime: string; name: string }> {
  if (!ownerUserId) throw new Error("Sessão expirada.");
  let toUpload = file;
  if (isWebpFile(file)) {
    toUpload = await webpFileToJpeg(file);
  }
  const mime = toUpload.type || file.type || "application/octet-stream";
  const safeName = toUpload.name.replace(/[^\w.-]/g, "_").slice(-80);
  const path = `${ownerUserId}/${Date.now()}-${crypto.randomUUID()}-${safeName}`;
  const { error } = await supabase.storage
    .from("social-media")
    .upload(path, toUpload, { contentType: mime, upsert: false });
  if (error) throw new Error(`Upload falhou: ${error.message}`);
  const { data } = supabase.storage.from("social-media").getPublicUrl(path);
  return { url: data.publicUrl, path, mime, name: toUpload.name };
}
