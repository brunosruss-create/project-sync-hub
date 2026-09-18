import * as React from "react";
import { Play } from "lucide-react";
import { useLocale } from "@/i18n/locale-provider";

/** Short da LP em espanhol (YouTube). */
export const LANDING_YOUTUBE_SHORT_ES = "g80sgS3fKQM";

export function LandingYoutubeShort({ videoId }: { videoId: string }) {
  const { t } = useLocale();
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const [embed, setEmbed] = React.useState(false);

  React.useEffect(() => {
    const node = wrapRef.current;
    if (!node || embed) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setEmbed(true);
      },
      { rootMargin: "120px", threshold: 0.1 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [embed]);

  const thumb = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  const src = `https://www.youtube-nocookie.com/embed/${videoId}?playsinline=1&rel=0&modestbranding=1`;

  return (
    <div ref={wrapRef} className="mkt-youtube-short">
      {embed ? (
        <iframe
          className="mkt-youtube-short-frame"
          title={t("marketing.landingVideoTitle")}
          src={src}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          loading="lazy"
        />
      ) : (
        <button
          type="button"
          className="mkt-youtube-short-poster"
          onClick={() => setEmbed(true)}
          aria-label={t("marketing.landingVideoPlay")}
        >
          <img src={thumb} alt="" width={480} height={854} decoding="async" />
          <span className="mkt-youtube-short-play">
            <Play size={28} fill="currentColor" />
          </span>
        </button>
      )}
    </div>
  );
}
