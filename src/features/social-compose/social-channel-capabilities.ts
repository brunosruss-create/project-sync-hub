import {
  CHANNEL_LABELS,
  type SocialChannel,
  type SocialJobId,
} from "@/features/social-compose/social-session";
import { t } from "@/i18n";
import { parseUiLocale, type UiLocale } from "@/i18n/locales";

export type SocialChannelCapabilities = {
  comments: boolean;
  hideComment: boolean;
  privateReply: boolean;
  youtubeModeration: boolean;
  commentToDmAutomation: boolean;
};

const CAPS: Record<SocialChannel, SocialChannelCapabilities> = {
  instagram: {
    comments: true,
    hideComment: true,
    privateReply: true,
    youtubeModeration: false,
    commentToDmAutomation: true,
  },
  facebook: {
    comments: true,
    hideComment: true,
    privateReply: true,
    youtubeModeration: false,
    commentToDmAutomation: true,
  },
  youtube: {
    comments: true,
    hideComment: false,
    privateReply: false,
    youtubeModeration: true,
    commentToDmAutomation: false,
  },
  tiktok: {
    comments: false,
    hideComment: false,
    privateReply: false,
    youtubeModeration: false,
    commentToDmAutomation: false,
  },
};

export function channelCapabilities(channel: SocialChannel): SocialChannelCapabilities {
  return CAPS[channel];
}

export function isSocialJobEnabled(
  job: SocialJobId,
  channel: SocialChannel,
  opts: { commentToDmPlan: boolean },
): boolean {
  const cap = channelCapabilities(channel);
  if (job === "comments") return cap.comments;
  if (job === "automations") return opts.commentToDmPlan && cap.commentToDmAutomation;
  return true;
}

export function socialJobDisabledTitle(
  job: SocialJobId,
  channel: SocialChannel,
  opts: { commentToDmPlan: boolean },
  locale?: UiLocale | string | null,
): string {
  const loc = parseUiLocale(locale);
  if (job === "comments" && !channelCapabilities(channel).comments) {
    return t(loc, "social.tiktokNoComments");
  }
  if (job === "automations") {
    if (!opts.commentToDmPlan) return t(loc, "social.commentDmPlan");
    if (!channelCapabilities(channel).commentToDmAutomation) {
      return t(loc, "social.commentDmIgFb", { channel: CHANNEL_LABELS[channel] });
    }
  }
  return CHANNEL_LABELS[channel];
}

export function socialJobHint(
  job: SocialJobId,
  channel: SocialChannel,
  locale?: UiLocale | string | null,
): string | null {
  const loc = parseUiLocale(locale);
  const cap = channelCapabilities(channel);
  if (job === "posts") {
    return t(loc, "social.yourPosts");
  }
  if (job === "compose") {
    return t(loc, "social.pickNetworks");
  }
  if (job === "comments") {
    if (!cap.comments) return null;
    if (cap.privateReply) {
      return t(loc, "social.igCommentHint");
    }
    return t(loc, "social.ytCommentHint");
  }
  if (job === "automations") {
    if (!cap.commentToDmAutomation) return null;
    return t(loc, "social.commentToDmHint");
  }
  return null;
}
