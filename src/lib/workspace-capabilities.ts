/**
 * Flags de plano por workspace. A Zernio cobra a account conectada;
 * o ZapFlow só esconde/libera Chat, Publicações e comment-to-DM.
 * Default = tudo ligado para ninguém perder acesso até haver cobrança.
 *
 * comment_to_dm: automação ManyChat (comente a palavra → DM no Instagram).
 */
export type WorkspaceCapabilityKey =
  | "chat_instagram"
  | "chat_messenger"
  | "chat_whatsapp_cloud"
  | "publish_social"
  | "comment_to_dm";

export type WorkspaceCapabilities = Record<WorkspaceCapabilityKey, boolean>;

export const DEFAULT_WORKSPACE_CAPABILITIES: WorkspaceCapabilities = {
  chat_instagram: true,
  chat_messenger: true,
  chat_whatsapp_cloud: true,
  publish_social: true,
  comment_to_dm: true,
};

export const PLAN_UPSELL_COPY = "Disponível no plano superior.";

export function parseWorkspaceCapabilities(raw: unknown): WorkspaceCapabilities {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const flag = (key: WorkspaceCapabilityKey): boolean => o[key] !== false;
  return {
    chat_instagram: flag("chat_instagram"),
    chat_messenger: flag("chat_messenger"),
    chat_whatsapp_cloud: flag("chat_whatsapp_cloud"),
    publish_social: flag("publish_social"),
    comment_to_dm: flag("comment_to_dm"),
  };
}

export function chatCapabilityForZernioPlatform(
  platform: "whatsapp" | "instagram" | "facebook",
): WorkspaceCapabilityKey {
  if (platform === "instagram") return "chat_instagram";
  if (platform === "facebook") return "chat_messenger";
  return "chat_whatsapp_cloud";
}
