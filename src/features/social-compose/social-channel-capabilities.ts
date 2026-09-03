import {
  CHANNEL_LABELS,
  type SocialChannel,
  type SocialJobId,
} from "@/features/social-compose/social-session";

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
): string {
  if (job === "comments" && !channelCapabilities(channel).comments) {
    return "O TikTok não tem API de comentários. Use o app do TikTok.";
  }
  if (job === "automations") {
    if (!opts.commentToDmPlan) return "Automações de comentário no seu plano.";
    if (!channelCapabilities(channel).commentToDmAutomation) {
      return `Comentário → DM automática só no Instagram e no Facebook, não no ${CHANNEL_LABELS[channel]}.`;
    }
  }
  return CHANNEL_LABELS[channel];
}

export function socialJobHint(job: SocialJobId, channel: SocialChannel): string | null {
  const cap = channelCapabilities(channel);
  if (job === "posts") {
    return "Publicações deste canal. Editar e comentários abrem em telas próprias.";
  }
  if (job === "compose") {
    if (channel === "youtube") return "Título, descrição e playlist são deste canal. Dá para marcar outras redes no mesmo post.";
    if (channel === "tiktok") return "Vídeo neste canal. Foto não publica no TikTok. Dá para marcar outras redes no mesmo post.";
    if (channel === "facebook") return "Legenda neste canal. Opcional: primeiro comentário na Página. Dá para marcar outras redes no mesmo post.";
    return "Legenda neste canal. Dá para marcar outras redes no mesmo post.";
  }
  if (job === "comments") {
    if (!cap.comments) return null;
    if (cap.privateReply) {
      return "Resposta pública no fio ou DM no Direct, até 7 dias após o comentário. Chat ao vivo continua em Conversas.";
    }
    return "Comentários deste vídeo. Aprovar ou rejeitar no YouTube. Sem Direct.";
  }
  if (job === "automations") {
    if (!cap.commentToDmAutomation) return null;
    return "Isto não publica e não é você respondendo agora. Quando alguém comentar a palavra neste canal, o sistema manda a DM sozinho.";
  }
  return null;
}
