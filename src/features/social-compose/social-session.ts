import type { SocialPlatform } from "@/lib/social-post-validation";
import { t } from "@/i18n";
import { parseUiLocale, type UiLocale } from "@/i18n/locales";

export const SOCIAL_CHANNELS = ["instagram", "facebook", "youtube", "tiktok"] as const;
export type SocialChannel = (typeof SOCIAL_CHANNELS)[number];

export const CHANNEL_LABELS: Record<SocialChannel, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  youtube: "YouTube",
  tiktok: "TikTok",
};

export const SOCIAL_JOBS = [
  { id: "posts", label: "Posts", to: "/social/posts" },
  { id: "compose", label: "Novo", to: "/social/compose" },
  { id: "comments", label: "Comentários", to: "/social/comments" },
  { id: "automations", label: "Automações", to: "/social/automations" },
] as const;

export type SocialJobId = (typeof SOCIAL_JOBS)[number]["id"];

export function parseSocialChannel(value: unknown): SocialChannel {
  if (typeof value === "string" && (SOCIAL_CHANNELS as readonly string[]).includes(value)) {
    return value as SocialChannel;
  }
  return "instagram";
}

export function jobFromPath(path: string): SocialJobId {
  if (path.startsWith("/social/compose")) return "compose";
  if (path.startsWith("/social/comments")) return "comments";
  if (path.startsWith("/social/automations")) return "automations";
  return "posts";
}

export function jobTitle(job: SocialJobId, locale?: UiLocale | string | null): string {
  const loc = parseUiLocale(locale);
  switch (job) {
    case "compose":
      return t(loc, "social.newPost");
    case "comments":
      return t(loc, "social.comments");
    case "automations":
      return t(loc, "social.automations");
    default:
      return t(loc, "social.posts");
  }
}

export function isFacebookGraphPostId(id: string): boolean {
  return /^\d+_\d+$/.test(id.trim());
}

export function connectedAccountName(
  accounts: Array<{ platform?: string; status?: string; account_name?: string | null }>,
  channel: SocialChannel,
): string | null {
  const row = accounts.find((a) => a.platform === channel && a.status === "connected");
  return row?.account_name ?? null;
}

export function isChannelConnected(
  accounts: Array<{ platform?: string; status?: string }>,
  channel: SocialChannel,
): boolean {
  return accounts.some((a) => a.platform === channel && a.status === "connected");
}

export function firstConnectedChannel(
  accounts: Array<{ platform?: string; status?: string }>,
): SocialChannel {
  for (const ch of SOCIAL_CHANNELS) {
    if (isChannelConnected(accounts, ch)) return ch;
  }
  return "instagram";
}

export function asSocialPlatform(channel: SocialChannel): SocialPlatform {
  return channel;
}
