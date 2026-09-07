/** O quadro de Atendimento liga se qualquer canal de chat estiver no ar. */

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

export function inboxEmptyCopy(detail: InboxConnectionDetail): {
  title: string;
  description: string;
} {
  if (detail.status === "loading") {
    return {
      title: "Carregando…",
      description: "Conferindo se o WhatsApp já está ligado.",
    };
  }
  if (!detail.ready || detail.kind === "none") {
    return {
      title: "Nenhum canal conectado",
      description: "Conecte o WhatsApp (QR ou Oficial) para começar a receber conversas.",
    };
  }
  const who = detail.label ? `WhatsApp ${detail.label}` : "WhatsApp";
  if (detail.kind === "qr") {
    return {
      title: `${who} conectado`,
      description:
        "As últimas conversas do celular devem aparecer aqui em instantes. Mensagens novas entram na hora.",
    };
  }
  if (detail.kind === "cloud") {
    return {
      title: `${who} conectado`,
      description:
        "Conversas antigas da Meta não entram no chatzen. A partir de agora, cada mensagem nova aparece aqui.",
    };
  }
  return {
    title: "Canal conectado",
    description: "Aguardando a primeira mensagem. Conversas novas aparecem aqui.",
  };
}
