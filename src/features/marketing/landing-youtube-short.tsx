import * as React from "react";
import { Play, Volume2 } from "lucide-react";
import { useLocale } from "@/i18n/locale-provider";

/** Short da LP em espanhol (YouTube). */
export const LANDING_YOUTUBE_SHORT_ES = "g80sgS3fKQM";

function embedSrc(videoId: string, opts: { autoplay: boolean; mute: boolean }) {
  const params = new URLSearchParams({
    playsinline: "1",
    rel: "0",
    modestbranding: "1",
    enablejsapi: "1",
    controls: "1",
    fs: "0",
  });
  if (opts.autoplay) params.set("autoplay", "1");
  if (opts.mute) params.set("mute", "1");
  if (typeof window !== "undefined") {
    params.set("origin", window.location.origin);
  }
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}

function posterSrc(videoId: string) {
  return `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;
}

type EmbedMode = false | "auto" | "play";

export function LandingYoutubeShort({ videoId }: { videoId: string }) {
  const { t } = useLocale();
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const [embed, setEmbed] = React.useState<EmbedMode>(false);
  const [soundOn, setSoundOn] = React.useState(false);

  React.useEffect(() => {
    const node = wrapRef.current;
    if (!node || embed) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setEmbed("auto");
      },
      { rootMargin: "120px", threshold: 0.1 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [embed]);

  const [poster, setPoster] = React.useState(() => posterSrc(videoId));

  const withSound = soundOn || embed === "play";
  const src = embedSrc(videoId, { autoplay: true, mute: !withSound });
  const iframeKey = withSound ? "sound" : "muted";

  const startWithSound = () => {
    setSoundOn(true);
    setEmbed("play");
  };

  return (
    <div ref={wrapRef} className="mkt-youtube-short">
      {embed ? (
        <div className="mkt-youtube-short-clip">
          <iframe
            key={iframeKey}
            className="mkt-youtube-short-frame"
            title={t("marketing.landingVideoTitle")}
            src={src}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          />
          {!withSound ? (
            <button
              type="button"
              className="mkt-youtube-short-unmute"
              onClick={() => setSoundOn(true)}
            >
              <Volume2 size={18} aria-hidden />
              {t("marketing.landingVideoUnmute")}
            </button>
          ) : null}
        </div>
      ) : (
        <button
          type="button"
          className="mkt-youtube-short-poster"
          onClick={startWithSound}
          aria-label={t("marketing.landingVideoPlay")}
        >
          <img
            src={poster}
            alt=""
            width={720}
            height={1280}
            decoding="async"
            onError={() => setPoster(`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`)}
          />
          <span className="mkt-youtube-short-play">
            <Play size={28} fill="currentColor" />
          </span>
        </button>
      )}
    </div>
  );
}
