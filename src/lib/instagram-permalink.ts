/** URL do Instagram (post ou reel) para colar na galeria de automações. */
import { isFacebookGraphPostId } from "@/features/social-compose/social-session";

export function isInstagramPermalink(raw: string): boolean {
  return /instagram\.com\/(?:p|reel|reels)\//i.test(raw.trim());
}

export function instagramShortcodeFromUrl(raw: string): string | null {
  const m = raw.trim().match(/instagram\.com\/(?:p|reel|reels)\/([^/?#]+)/i);
  const code = m?.[1]?.trim();
  return code ? code : null;
}

/**
 * Id que a API de comentários do Instagram aceita.
 * Descarta `página_post` do Facebook; cai no shortcode do permalink se precisar.
 */
export function pickInstagramPlatformPostId(
  rawId: string | null | undefined,
  url: string | null | undefined,
): string | null {
  const id = typeof rawId === "string" ? rawId.trim() : "";
  if (id && !/^https?:/i.test(id) && !isFacebookGraphPostId(id)) return id;
  if (url) return instagramShortcodeFromUrl(url);
  return null;
}
