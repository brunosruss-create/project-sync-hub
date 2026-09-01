/** Canais persistidos em contacts.channel / messages.channel. */
export type ContactChannel =
  | "whatsapp_evolution"
  | "whatsapp_cloud"
  | "instagram"
  | "facebook";

export function isZernioMessagingChannel(
  channel: string | null | undefined,
): channel is "whatsapp_cloud" | "instagram" | "facebook" {
  return channel === "whatsapp_cloud" || channel === "instagram" || channel === "facebook";
}

export function parseContactChannel(raw: string | null | undefined): ContactChannel {
  if (raw === "whatsapp_cloud" || raw === "instagram" || raw === "facebook") return raw;
  return "whatsapp_evolution";
}
