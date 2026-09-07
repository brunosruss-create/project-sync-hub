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

/** Super Admin: nada de plano, nada de upsell. */
export const FULL_WORKSPACE_CAPABILITIES: WorkspaceCapabilities = {
  chat_whatsapp_qr: true,
  chat_whatsapp_cloud: true,
  chat_instagram: true,
  chat_messenger: true,
  publish_social: true,
  comment_to_dm: true,
  departments: true,
  rotation: true,
  meta_templates: true,
};

export function capabilitiesForActor(
  isSuperAdmin: boolean,
  workspaceCaps: WorkspaceCapabilities,
): WorkspaceCapabilities {
  return isSuperAdmin ? FULL_WORKSPACE_CAPABILITIES : workspaceCaps;
}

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
    return "Conexão por QR não está disponível neste workspace.";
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

export const INBOX_CHANNEL_GROUPS = ["whatsapp", "instagram", "messenger"] as const;
export type InboxChannelGroup = (typeof INBOX_CHANNEL_GROUPS)[number];

export const INBOX_CHANNEL_GROUP_LABELS: Record<InboxChannelGroup, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  messenger: "Messenger",
};

/** QR e Cloud entram no mesmo grupo WhatsApp. Sem canal = WhatsApp (legado). */
export function inboxChannelGroup(
  channel: string | null | undefined,
): InboxChannelGroup {
  if (channel === "instagram") return "instagram";
  if (channel === "facebook") return "messenger";
  return "whatsapp";
}

export function channelGroupsForPlan(
  caps: WorkspaceCapabilities,
  bypass = false,
): InboxChannelGroup[] {
  if (bypass) return [...INBOX_CHANNEL_GROUPS];
  const groups: InboxChannelGroup[] = [];
  if (caps.chat_whatsapp_qr || caps.chat_whatsapp_cloud) groups.push("whatsapp");
  if (caps.chat_instagram) groups.push("instagram");
  if (caps.chat_messenger) groups.push("messenger");
  return groups;
}

export function isResolvedConversation(column: string | null | undefined): boolean {
  return column === "resolved";
}

/** Todos/Meus/Sem atend. escondem resolvido. A aba Resolvidos mostra só eles. */
export function matchesConversationScope(
  column: string | null | undefined,
  filter: "all" | "mine" | "unassigned" | "resolved",
): boolean {
  const resolved = isResolvedConversation(column);
  return filter === "resolved" ? resolved : !resolved;
}
