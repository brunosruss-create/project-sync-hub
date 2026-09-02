export type SocialEditTarget = { platform?: string | null; status?: string | null };

export function socialEditPolicy(targets: SocialEditTarget[]) {
  const rows = targets ?? [];
  const unpublished =
    rows.length > 0 &&
    rows.every((t) => t.status === "draft" || t.status === "scheduled");
  const published = (platform: string) =>
    rows.some((t) => t.platform === platform && t.status === "published");
  return {
    canEditCopyAndMedia: unpublished,
    canEditFacebookCaption: published("facebook"),
    canEditYoutubeCaption: published("youtube"),
    canUnpublishFacebook: published("facebook"),
    canUnpublishYoutube: published("youtube"),
    instagramPublishedLocked: published("instagram"),
    tiktokPublishedLocked: published("tiktok"),
  };
}
