/**
 * Flags derivadas do plano do workspace (Começar / Recepção / Operação).
 * Fonte de verdade: `profiles.plan` via `capabilitiesForPlan`.
 */
export type WorkspaceCapabilityKey =
  | "chat_whatsapp_qr"
  | "chat_whatsapp_cloud"
  | "chat_instagram"
  | "chat_messenger"
  | "publish_social"
  | "comment_to_dm"
  | "departments"
  | "rotation"
  | "meta_templates";

export type WorkspaceCapabilities = Record<WorkspaceCapabilityKey, boolean>;

export const DEFAULT_WORKSPACE_CAPABILITIES: WorkspaceCapabilities = {
  chat_whatsapp_qr: true,
  chat_whatsapp_cloud: true,
  chat_instagram: false,
  chat_messenger: false,
  publish_social: false,
  comment_to_dm: false,
  departments: false,
  rotation: false,
  meta_templates: false,
};

export function upsellCopy(key: WorkspaceCapabilityKey): string {
  if (key === "chat_instagram" || key === "chat_messenger") {
    return "Instagram e Facebook no inbox entram a partir do plano Recepção.";
  }
  if (key === "publish_social" || key === "comment_to_dm") {
    return "Publicação e comentários nas redes entram no plano Operação.";
  }
  if (key === "departments" || key === "rotation" || key === "meta_templates") {
    return "Departamentos, rodízio e templates da Meta entram a partir do plano Recepção.";
  }
  if (key === "chat_whatsapp_qr") {
    return "Conexão por QR está no plano Começar. Neste plano use o WhatsApp Oficial.";
  }
  if (key === "chat_whatsapp_cloud") {
    return "WhatsApp Oficial não está disponível neste plano.";
  }
  return "Este recurso não está disponível no plano atual.";
}

export const PLAN_UPSELL_COPY = "Este recurso não está disponível no plano atual.";

/** Ausente ou false = bloqueado. */
export function parseWorkspaceCapabilities(raw: unknown): WorkspaceCapabilities {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const flag = (key: WorkspaceCapabilityKey): boolean => o[key] === true;
  return {
    chat_whatsapp_qr: flag("chat_whatsapp_qr"),
    chat_whatsapp_cloud: flag("chat_whatsapp_cloud"),
    chat_instagram: flag("chat_instagram"),
    chat_messenger: flag("chat_messenger"),
    publish_social: flag("publish_social"),
    comment_to_dm: flag("comment_to_dm"),
    departments: flag("departments"),
    rotation: flag("rotation"),
    meta_templates: flag("meta_templates"),
  };
}

export function chatCapabilityForZernioPlatform(
  platform: "whatsapp" | "instagram" | "facebook",
): WorkspaceCapabilityKey {
  if (platform === "instagram") return "chat_instagram";
  if (platform === "facebook") return "chat_messenger";
  return "chat_whatsapp_cloud";
}

/**
 * Inbox/Kanban: IG e Messenger só se o plano tiver o canal. WhatsApp sempre.
 * Super admin vê tudo — o plano do workspace não esconde conversa já existente.
 */
export function isInboxChannelAllowed(
  channel: string | null | undefined,
  caps: WorkspaceCapabilities,
  bypass = false,
): boolean {
  if (bypass) return true;
  if (channel === "instagram") return caps.chat_instagram;
  if (channel === "facebook") return caps.chat_messenger;
  return true;
}
