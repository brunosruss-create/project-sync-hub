import * as React from "react";

type Media = { url: string; type?: string };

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
  const isVideo = type === "video" || /\.(mp4|mov|webm)(\?|$)/i.test(url);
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

/** Miniatura quadrada da grade (capa, sem esticar). */
export function SocialPostThumb({ url }: { url: string | null }) {
  return (
    <div
      style={{
        width: "100%",
        aspectRatio: "1 / 1",
        background: "var(--bg-overlay)",
        overflow: "hidden",
      }}
    >
      {url ? (
        <img
          src={url}
          alt=""
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        />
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
