/** O quadro de Atendimento liga se qualquer canal de chat estiver no ar. */

import { t, parseUiLocale, type UiLocale } from "@/i18n";

export type InboxZernioAccount = {
  platform?: string | null;
  status?: string | null;
  username?: string | null;
};

const ZERNIO_CHAT_PLATFORMS = new Set(["whatsapp", "instagram", "facebook"]);

export type InboxConnectionKind = "none" | "qr" | "cloud" | "social";

export type InboxConnectionDetail = {
  ready: boolean;
  kind: InboxConnectionKind;
  label: string | null;
  status?: "loading" | "connected" | "disconnected";
};

export function isMessagingInboxReady(input: {
  evolutionStatus?: string | null;
  zernioAccounts?: InboxZernioAccount[] | null;
}): boolean {
  return describeInboxConnection(input).ready;
}

export function describeInboxConnection(input: {
  evolutionStatus?: string | null;
  evolutionPhone?: string | null;
  zernioAccounts?: InboxZernioAccount[] | null;
}): InboxConnectionDetail {
  const accounts = input.zernioAccounts ?? [];
  const waCloud = accounts.find(
    (row) => row.platform === "whatsapp" && row.status === "connected",
  );
  const social = accounts.find(
    (row) =>
      row.status === "connected" &&
      (row.platform === "instagram" || row.platform === "facebook"),
  );

  if (input.evolutionStatus === "connected") {
    const phone = String(input.evolutionPhone ?? "").trim();
    return { ready: true, kind: "qr", label: phone || null };
  }
  if (waCloud) {
    const user = String(waCloud.username ?? "").trim();
    return { ready: true, kind: "cloud", label: user || null };
  }
  if (social) {
    const user = String(social.username ?? "").trim();
    return { ready: true, kind: "social", label: user || null };
  }
  return { ready: false, kind: "none", label: null };
}

export function inboxEmptyCopy(
  detail: InboxConnectionDetail,
  locale?: UiLocale | string | null,
): {
  title: string;
  description: string;
} {
  const loc = parseUiLocale(locale);
  if (detail.status === "loading") {
    return {
      title: t(loc, "inbox.emptyLoadingTitle"),
      description: t(loc, "inbox.emptyLoadingBody"),
    };
  }
  if (!detail.ready || detail.kind === "none") {
    return {
      title: t(loc, "inbox.emptyNoneTitle"),
      description: t(loc, "inbox.emptyNoneBody"),
    };
  }
  const who = detail.label ? `WhatsApp ${detail.label}` : "WhatsApp";
  if (detail.kind === "qr") {
    return {
      title: t(loc, "inbox.connectedAs", { who }),
      description: t(loc, "inbox.emptyQrBody"),
    };
  }
  if (detail.kind === "cloud") {
    return {
      title: t(loc, "inbox.connectedAs", { who }),
      description: t(loc, "inbox.emptyCloudBody"),
    };
  }
  return {
    title: t(loc, "inbox.emptyReadyTitle"),
    description: t(loc, "inbox.emptyReadyBody"),
  };
}
