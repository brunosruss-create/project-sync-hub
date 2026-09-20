import * as React from "react";
import { Pause, Play } from "lucide-react";
import { useLocale } from "@/i18n/locale-provider";

/** VSL self-hosted por idioma (qualidade nativa, controles custom). */
export const LANDING_VSL_PT_SRC = "/marketing/vsl-chatzen-pt.mp4";
export const LANDING_VSL_ES_SRC = "/marketing/vsl-chatzen-es.mp4";

export function landingSelfHostedVslSrc(locale: string): string | null {
  if (locale === "pt") return LANDING_VSL_PT_SRC;
  if (locale === "es") return LANDING_VSL_ES_SRC;
  return null;
}

function vslPosterFromSrc(src: string) {
  return src.replace(/\.mp4$/i, "-poster.jpg");
}

export function LandingVslVideo({ src }: { src: string }) {
  const { t } = useLocale();
  const poster = vslPosterFromSrc(src);
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const hideUiTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [controlsVisible, setControlsVisible] = React.useState(true);

  const clearHideTimer = React.useCallback(() => {
    if (hideUiTimer.current) {
      clearTimeout(hideUiTimer.current);
      hideUiTimer.current = null;
    }
  }, []);

  const scheduleHideControls = React.useCallback(() => {
    clearHideTimer();
    hideUiTimer.current = setTimeout(() => setControlsVisible(false), 2400);
  }, [clearHideTimer]);

  const togglePlayback = React.useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      try {
        await video.play();
      } catch {
        /* autoplay policy — ignore */
      }
    } else {
      video.pause();
    }
  }, []);

  const onSurfaceClick = React.useCallback(() => {
    if (!playing) return;
    setControlsVisible(true);
    scheduleHideControls();
  }, [playing, scheduleHideControls]);

  const onPlayOverlayClick = React.useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      setControlsVisible(true);
      void togglePlayback();
    },
    [togglePlayback],
  );

  const onPauseFabClick = React.useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      void togglePlayback();
    },
    [togglePlayback],
  );

  React.useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onPlay = () => {
      setPlaying(true);
      setControlsVisible(true);
      scheduleHideControls();
    };
    const onPause = () => {
      setPlaying(false);
      setControlsVisible(true);
      clearHideTimer();
    };
    const onTimeUpdate = () => {
      if (!video.duration || !Number.isFinite(video.duration)) return;
      setProgress(video.currentTime / video.duration);
    };
    const onEnded = () => {
      setPlaying(false);
      setProgress(1);
      setControlsVisible(true);
      clearHideTimer();
    };

    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("timeupdate", onTimeUpdate);
    video.addEventListener("ended", onEnded);
    return () => {
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("timeupdate", onTimeUpdate);
      video.removeEventListener("ended", onEnded);
      clearHideTimer();
    };
  }, [clearHideTimer, scheduleHideControls]);

  return (
    <div className="mkt-youtube-short mkt-vsl-video">
      <div
        className="mkt-youtube-short-clip mkt-vsl-video-clip"
        role="group"
        aria-label={t("marketing.landingVideoTitle")}
        onClick={onSurfaceClick}
      >
        <video
          ref={videoRef}
          className="mkt-vsl-video-media"
          src={src}
          poster={poster}
          playsInline
          preload="none"
          aria-hidden
        />

        <div className="mkt-vsl-progress" aria-hidden>
          <div className="mkt-vsl-progress-fill" style={{ width: `${progress * 100}%` }} />
        </div>

        {!playing ? (
          <div className="mkt-vsl-idle-layer">
            <button
              type="button"
              className="mkt-vsl-play-btn"
              onClick={onPlayOverlayClick}
              aria-label={t("marketing.landingVideoPlay")}
            >
              <span className="mkt-vsl-play-ring" aria-hidden />
              <Play className="mkt-vsl-play-icon" aria-hidden strokeWidth={2.2} />
            </button>
            <span className="mkt-vsl-play-hint">{t("marketing.landingVideoPlayHint")}</span>
          </div>
        ) : null}

        {playing && controlsVisible ? (
          <button
            type="button"
            className="mkt-vsl-pause-btn"
            onClick={onPauseFabClick}
            aria-label={t("marketing.landingVideoPause")}
          >
            <Pause aria-hidden strokeWidth={2.4} />
          </button>
        ) : null}
      </div>
    </div>
  );
}
