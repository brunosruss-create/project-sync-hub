/** O quadro de Atendimento liga se qualquer canal de chat estiver no ar. */

export type InboxZernioAccount = {
  platform?: string | null;
  status?: string | null;
};

const ZERNIO_CHAT_PLATFORMS = new Set(["whatsapp", "instagram", "facebook"]);

export function isMessagingInboxReady(input: {
  evolutionStatus?: string | null;
  zernioAccounts?: InboxZernioAccount[] | null;
}): boolean {
  if (input.evolutionStatus === "connected") return true;
  return (input.zernioAccounts ?? []).some(
    (row) => row.status === "connected" && ZERNIO_CHAT_PLATFORMS.has(String(row.platform ?? "")),
  );
}
