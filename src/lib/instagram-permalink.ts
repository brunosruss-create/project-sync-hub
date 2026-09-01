/** URL do Instagram (post ou reel) para colar na galeria de automações. */
export function isInstagramPermalink(raw: string): boolean {
  return /instagram\.com\/(?:p|reel|reels)\//i.test(raw.trim());
}
