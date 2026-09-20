import * as React from "react";
import { useLocale } from "@/i18n/locale-provider";

/** Short da LP em espanhol (YouTube). */
export const LANDING_YOUTUBE_SHORT_ES = "g80sgS3fKQM";
/** Mesmo criativo, versão em português (YouTube). */
export const LANDING_YOUTUBE_SHORT_PT = "egudHozT3i0";

export function landingYoutubeShortId(locale: string): string | null {
  if (locale === "es") return LANDING_YOUTUBE_SHORT_ES;
  if (locale === "pt") return LANDING_YOUTUBE_SHORT_PT;
  return null;
}

function embedSrc(videoId: string) {
  const params = new URLSearchParams({
    playsinline: "1",
    rel: "0",
    modestbranding: "1",
    controls: "1",
  });
  if (typeof window !== "undefined") {
    params.set("origin", window.location.origin);
  }
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}

/** Sem autoplay: play e som só pelo botão nativo do YouTube (gesto do usuário). */
export function LandingYoutubeShort({ videoId }: { videoId: string }) {
  const { t } = useLocale();
  const src = embedSrc(videoId);

  return (
    <div className="mkt-youtube-short">
      <div className="mkt-youtube-short-clip">
        <iframe
          className="mkt-youtube-short-frame"
          title={t("marketing.landingVideoTitle")}
          src={src}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          loading="lazy"
        />
      </div>
    </div>
  );
}
