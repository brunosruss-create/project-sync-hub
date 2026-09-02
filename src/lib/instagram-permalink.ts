/** URL do Instagram (post ou reel) para colar na galeria de automações. */
export function isInstagramPermalink(raw: string): boolean {
  return /instagram\.com\/(?:p|reel|reels)\//i.test(raw.trim());
}

export function instagramShortcodeFromUrl(raw: string): string | null {
  const m = raw.trim().match(/instagram\.com\/(?:p|reel|reels)\/([^/?#]+)/i);
  const code = m?.[1]?.trim();
  return code ? code : null;
}
