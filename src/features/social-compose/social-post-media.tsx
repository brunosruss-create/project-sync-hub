import * as React from "react";
import { isVideoMediaUrl } from "@/lib/social-post-validation";

type Media = { url: string; type?: string };

function mediaIsVideo(url: string, type?: string): boolean {
  return type === "video" || type?.startsWith("video/") === true || isVideoMediaUrl(url);
}

function videoPreviewSrc(url: string): string {
  return url.includes("#") ? url : `${url}#t=0.1`;
}

/** Prévia no formato do post (não estica). object-fit contain, proporção natural. */
export function SocialPostMedia({
  url,
  type,
  maxHeight = 420,
  maxWidth = 360,
}: {
  url: string | null | undefined;
  type?: string;
  maxHeight?: number;
  maxWidth?: number;
}) {
  if (!url) {
    return (
      <div
        style={{
          width: "100%",
          maxWidth,
          aspectRatio: "4 / 5",
          background: "var(--bg-overlay)",
          borderRadius: 12,
        }}
      />
    );
  }
  const isVideo = mediaIsVideo(url, type);
  const frame: React.CSSProperties = {
    width: "100%",
    maxWidth,
    maxHeight,
    background: "#0b0b0b",
    borderRadius: 12,
    overflow: "hidden",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  };
  const media: React.CSSProperties = {
    width: "100%",
    height: "auto",
    maxHeight,
    objectFit: "contain",
    display: "block",
  };
  return (
    <div style={frame}>
      {isVideo ? (
        <video src={url} muted playsInline controls style={media} />
      ) : (
        <img src={url} alt="" style={media} />
      )}
    </div>
  );
}

function VideoThumbFill({ url }: { url: string }) {
  const ref = React.useRef<HTMLVideoElement>(null);
  const src = videoPreviewSrc(url);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    const paint = async () => {
      if (cancelled) return;
      try {
        if (el.currentTime < 0.05) el.currentTime = 0.25;
        await el.play();
        el.pause();
      } catch {
        /* autoplay bloqueado: o frame de metadata ainda pode pintar */
      }
    };
    if (el.readyState >= 2) void paint();
    else el.addEventListener("loadeddata", paint, { once: true });
    return () => {
      cancelled = true;
    };
  }, [src]);
  return (
    <video
      ref={ref}
      src={src}
      muted
      playsInline
      preload="auto"
      style={{
        width: "100%",
        height: "100%",
        objectFit: "contain",
        display: "block",
        background: "#111",
      }}
    />
  );
}

/** Miniatura quadrada da grade (capa, sem esticar). Vídeo usa <video>, não <img>. */
export function SocialPostThumb({ url, type }: { url: string | null; type?: string }) {
  const isVideo = Boolean(url && mediaIsVideo(url, type));
  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        aspectRatio: "1 / 1",
        background: "var(--bg-overlay)",
        overflow: "hidden",
      }}
    >
      {url ? (
        isVideo ? (
          <VideoThumbFill url={url} />
        ) : (
          <img
            src={url}
            alt=""
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
          />
        )
      ) : null}
      {isVideo ? (
        <span
          aria-hidden
          style={{
            position: "absolute",
            right: 6,
            bottom: 6,
            width: 22,
            height: 22,
            borderRadius: "50%",
            background: "rgba(0,0,0,0.55)",
            color: "#fff",
            fontSize: 10,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          ▶
        </span>
      ) : null}
    </div>
  );
}

export function firstMediaFromTargets(targets: any[] | undefined): Media | null {
  for (const t of targets ?? []) {
    const items = Array.isArray(t.media_items) ? t.media_items : [];
    const first = items.find((it: any) => it?.url);
    if (first?.url) {
      return { url: String(first.url), type: first.type };
    }
    const urls = Array.isArray(t.media_urls) ? t.media_urls : [];
    if (typeof urls[0] === "string" && urls[0]) {
      return { url: urls[0] };
    }
  }
  return null;
}
