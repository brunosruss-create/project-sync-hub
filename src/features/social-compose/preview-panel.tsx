import * as React from "react";
import { Crop } from "lucide-react";
import {
  PLATFORM_LABELS,
  postTypeLabel,
  type PostType,
  type SocialPlatform,
  type StoredMediaItem,
} from "@/lib/social-post-validation";
import { mediaSubsetForPlatform } from "@/lib/social-post-validation";
import type { TargetDraft } from "@/features/social-compose/network-picker";
import { useLocale } from "@/i18n/locale-provider";

type Props = {
  targets: TargetDraft[];
  media: StoredMediaItem[];
  baseText: string;
  sharedTitle: string;
};

function aspectFor(platform: SocialPlatform, postType: PostType | null, media: StoredMediaItem): string {
  if (!postType) return "4 / 5";
  if (platform === "youtube" && postType === "video") return "16 / 9";
  if (
    postType === "story" ||
    postType === "stories" ||
    postType === "reel" ||
    postType === "reels" ||
    postType === "short" ||
    (postType === "video" && platform === "tiktok") ||
    postType === "photo_carousel"
  ) {
    return "9 / 16";
  }
  if (platform === "facebook" && postType === "feed") {
    if (media.width && media.height && media.width > media.height) return "1.91 / 1";
    return "4 / 5";
  }
  if (platform === "instagram" && (postType === "feed" || postType === "carousel")) {
    if (media.width && media.height && Math.abs(media.width - media.height) < 8) return "1 / 1";
    return "4 / 5";
  }
  return "4 / 5";
}

function MediaFill({ item, aspect }: { item: StoredMediaItem; aspect: string }) {
  return (
    <div style={{ aspectRatio: aspect, background: "#111", overflow: "hidden", position: "relative" }}>
      {item.type === "video" ? (
        <video
          src={item.url}
          muted
          playsInline
          controls
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : (
        <img src={item.url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      )}
    </div>
  );
}

function CaptionClamp({ text, max }: { text: string; max: number }) {
  const { t } = useLocale();
  if (!text.trim()) return <span style={{ color: "#888" }}>{t("social.captionEllipsis")}</span>;
  if (text.length <= max) return <>{text}</>;
  return (
    <>
      {text.slice(0, max)}… <span style={{ color: "#3897f0" }}>{t("social.seeMore")}</span>
    </>
  );
}

function PreviewFrame({
  t,
  media,
  baseText,
  sharedTitle,
}: {
  t: TargetDraft;
  media: StoredMediaItem[];
  baseText: string;
  sharedTitle: string;
}) {
  const { t: tr, locale } = useLocale();
  const caption = (t.textOverride ?? baseText).trim();
  const title = (t.title ?? sharedTitle).trim();
  const subset = mediaSubsetForPlatform(t.platform, media);
  const first = subset[0];
  const pt = t.postType;
  const isStory = pt === "story" || pt === "stories";
  const isReelFamily = pt === "reel" || pt === "reels";
  const isTikTokVideo = t.platform === "tiktok" && pt === "video";
  const isTikTokCarousel = t.platform === "tiktok" && pt === "photo_carousel";
  const isYt = t.platform === "youtube";
  const aspect = first ? aspectFor(t.platform, pt, first) : "4 / 5";
  const [slide, setSlide] = React.useState(0);
  const carousel = (pt === "carousel" || isTikTokCarousel) && subset.length > 1;
  const shown = carousel ? subset[slide] ?? first : first;

  const header = (
    <div className="flex items-center" style={{ gap: 8, padding: "8px 10px" }}>
      <div
        style={{
          width: 28,
          height: 28,
          borderRadius: "50%",
          background: "linear-gradient(135deg, #f58529, #dd2a7b, #8134af)",
          flexShrink: 0,
        }}
      />
      <div style={{ fontSize: 12, fontWeight: 600 }}>{t.accountName || PLATFORM_LABELS[t.platform]}</div>
    </div>
  );

  return (
    <div
      style={{
        border: "1px solid var(--border)",
        borderRadius: 12,
        overflow: "hidden",
        background: "var(--bg-surface)",
        maxWidth: 320,
        width: "100%",
      }}
    >
      <div
        className="flex items-center justify-between"
        style={{ padding: "8px 10px", borderBottom: "1px solid var(--border)", fontSize: 11, color: "var(--text-muted)" }}
      >
        <span>
          {PLATFORM_LABELS[t.platform]}
          {pt ? ` · ${postTypeLabel(pt, locale)}` : ""}
        </span>
        <span className="inline-flex items-center" style={{ gap: 4 }}>
          <Crop size={11} />
          {tr("social.networkCrops")}
        </span>
      </div>

      {isYt && pt === "video" ? (
        <div style={{ padding: 10 }}>
          {shown ? <MediaFill item={shown} aspect="16 / 9" /> : <EmptySlot aspect="16 / 9" />}
          <div style={{ fontSize: 14, fontWeight: 700, marginTop: 8 }}>{title || tr("social.videoTitlePh")}</div>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4, whiteSpace: "pre-wrap" }}>
            {caption || tr("social.descPh")}
          </div>
        </div>
      ) : isYt && pt === "short" ? (
        <div>
          {header}
          {shown ? <MediaFill item={shown} aspect="9 / 16" /> : <EmptySlot aspect="9 / 16" />}
          <div style={{ padding: 10, fontSize: 13, fontWeight: 600 }}>{title || tr("social.shortTitlePh")}</div>
        </div>
      ) : t.platform === "facebook" && pt === "feed" ? (
        <div>
          {header}
          <div style={{ padding: "0 10px 8px", fontSize: 13, whiteSpace: "pre-wrap" }}>
            {caption || <span style={{ color: "#888" }}>{tr("social.postTextPh")}</span>}
          </div>
          {shown ? <MediaFill item={shown} aspect={aspect} /> : <EmptySlot aspect={aspect} />}
        </div>
      ) : isStory ? (
        <div>
          {shown ? <MediaFill item={shown} aspect="9 / 16" /> : <EmptySlot aspect="9 / 16" />}
          <div style={{ padding: 10, fontSize: 11, color: "var(--text-muted)", lineHeight: 1.4 }}>
            {tr("social.storyCaptionHint")}
          </div>
        </div>
      ) : isTikTokVideo ? (
        <div style={{ position: "relative" }}>
          {shown ? <MediaFill item={shown} aspect="9 / 16" /> : <EmptySlot aspect="9 / 16" />}
          <div
            style={{
              position: "absolute",
              left: 10,
              right: 40,
              bottom: 16,
              color: "#fff",
              fontSize: 13,
              textShadow: "0 1px 4px #000",
            }}
          >
            <div style={{ fontWeight: 600 }}>@{t.accountName}</div>
            <div style={{ marginTop: 4 }}>
              <CaptionClamp text={caption} max={80} />
            </div>
          </div>
        </div>
      ) : isReelFamily ? (
        <div>
          {shown ? <MediaFill item={shown} aspect="9 / 16" /> : <EmptySlot aspect="9 / 16" />}
          {header}
          <div style={{ padding: "0 10px 10px", fontSize: 12 }}>
            <CaptionClamp text={caption} max={125} />
          </div>
        </div>
      ) : (
        <div>
          {header}
          {shown ? <MediaFill item={shown} aspect={aspect} /> : <EmptySlot aspect={aspect} />}
          {carousel && (
            <div className="flex justify-center" style={{ gap: 4, padding: 8 }}>
              {subset.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setSlide(i)}
                  aria-label={`Slide ${i + 1}`}
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    border: "none",
                    background: i === slide ? "var(--brand-400)" : "var(--border-strong)",
                    cursor: "pointer",
                    padding: 0,
                  }}
                />
              ))}
            </div>
          )}
          {isTikTokCarousel && title ? (
            <div style={{ padding: "0 10px", fontSize: 13, fontWeight: 600 }}>{title}</div>
          ) : null}
          <div style={{ padding: 10, fontSize: 12 }}>
            <CaptionClamp text={caption} max={125} />
          </div>
        </div>
      )}
      <div style={{ padding: "6px 10px 10px", fontSize: 10, color: "var(--text-muted)" }}>
        {tr("social.approxPreview")}
      </div>
    </div>
  );
}

function EmptySlot({ aspect }: { aspect: string }) {
  const { t } = useLocale();
  return (
    <div
      className="flex items-center justify-center"
      style={{
        aspectRatio: aspect,
        background: "var(--bg-overlay)",
        fontSize: 12,
        color: "var(--text-muted)",
      }}
    >
      {t("social.noMedia")}
    </div>
  );
}

export function PreviewPanel({ targets, media, baseText, sharedTitle }: Props) {
  const { t } = useLocale();
  const ready = targets.filter((t) => t.postType);
  if (ready.length === 0) {
    return (
      <div
        style={{
          padding: 20,
          border: "1px dashed var(--border)",
          borderRadius: 12,
          fontSize: 13,
          color: "var(--text-muted)",
        }}
      >
        {t("social.pickFormatPreview")}
      </div>
    );
  }
  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      {ready.map((t) => (
        <PreviewFrame
          key={t.connectionId}
          t={t}
          media={media}
          baseText={baseText}
          sharedTitle={sharedTitle}
        />
      ))}
    </div>
  );
}
