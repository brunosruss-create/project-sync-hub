export const BROADCAST_RECIPIENT_LIMIT = 200;

export type BroadcastOfficialChannel = {
  id: string;
  platform: string;
  account_id: string;
  username: string | null;
  display_name: string | null;
  status: string;
};

export type BroadcastEvolutionDisplay = {
  phone: string | null;
  profileName: string | null;
};

export type BroadcastWorkspaceState = {
  officialChannels: BroadcastOfficialChannel[];
  canSend: boolean;
  /** QR ligado e sem WhatsApp Oficial — a página congela se também não houver IG/FB. */
  evolutionOnly: boolean;
  hasEvolution: boolean;
  hasOfficialWhatsapp: boolean;
  evolutionDisplay: BroadcastEvolutionDisplay | null;
};

export function classifyBroadcastWorkspace(input: {
  officialChannels: BroadcastOfficialChannel[];
  evolutionConnected: boolean;
  evolutionPhone?: string | null;
  evolutionProfileName?: string | null;
}): BroadcastWorkspaceState {
  const officialChannels = input.officialChannels.filter((c) =>
    Boolean(c.account_id) && (c.platform === "whatsapp" || c.platform === "instagram" || c.platform === "facebook"),
  );
  const hasOfficialWhatsapp = officialChannels.some((c) => c.platform === "whatsapp");
  const hasEvolution = input.evolutionConnected;
  return {
    officialChannels,
    canSend: officialChannels.length > 0,
    evolutionOnly: hasEvolution && !hasOfficialWhatsapp,
    hasEvolution,
    hasOfficialWhatsapp,
    evolutionDisplay: hasEvolution
      ? {
          phone: input.evolutionPhone?.trim() || null,
          profileName: input.evolutionProfileName?.trim() || null,
        }
      : null,
  };
}

/** Contato com telefone elegível para disparo pelo WhatsApp Oficial (inclui QR/evolution). */
export function isWhatsAppOfficialBroadcastContact(row: {
  channel?: string | null;
  phone?: unknown;
}): boolean {
  const phone = String(row.phone ?? "").trim();
  if (!phone) return false;
  const ch = row.channel ?? "whatsapp_evolution";
  if (ch === "instagram" || ch === "facebook") return false;
  return ch === "whatsapp_cloud" || ch === "whatsapp_evolution" || !row.channel;
}

/** @deprecated use isWhatsAppOfficialBroadcastContact */
export function isWhatsAppCloudBroadcastContact(row: {
  channel?: string | null;
  phone?: unknown;
}): boolean {
  return isWhatsAppOfficialBroadcastContact(row);
}

export function normalizeContactTags(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .filter((t): t is string => typeof t === "string")
      .map((t) => t.trim())
      .filter(Boolean);
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      return normalizeContactTags(JSON.parse(raw));
    } catch {
      return [];
    }
  }
  return [];
}

export function contactHasTag(tags: unknown, tag: string): boolean {
  const needle = tag.trim();
  if (!needle) return true;
  return normalizeContactTags(tags).includes(needle);
}

export function collectRecipientTags(
  recipients: Array<{ tags?: unknown }>,
): string[] {
  return [...new Set(recipients.flatMap((r) => normalizeContactTags(r.tags)))].sort((a, b) =>
    a.localeCompare(b, "pt"),
  );
}

export function isApprovedMetaTemplateStatus(status: string | null | undefined): boolean {
  if (!status) return true;
  return String(status).toUpperCase() === "APPROVED";
}

export function collectWhatsAppBroadcastTags(
  contacts: Array<{ phone?: unknown; channel?: unknown; tags?: unknown }>,
): string[] {
  return collectRecipientTags(
    contacts.filter((c) =>
      isWhatsAppOfficialBroadcastContact({
        channel: typeof c.channel === "string" ? c.channel : c.channel === null ? null : undefined,
        phone: c.phone,
      }),
    ),
  );
}

export function mapWhatsAppCloudRecipients(
  contacts: Array<{
    id?: unknown;
    name?: unknown;
    phone?: unknown;
    channel?: unknown;
    tags?: unknown;
    kanban_column?: unknown;
  }>,
  search?: string,
  tagFilter?: string,
): Array<{
  id: string;
  name: string;
  identifier: string;
  kind: "phone";
  tags: string[];
  stage: string | null;
}> {
  const q = (search ?? "").trim().toLowerCase();
  return contacts
    .filter((c) =>
      isWhatsAppOfficialBroadcastContact({
        channel: typeof c.channel === "string" ? c.channel : c.channel === null ? null : undefined,
        phone: c.phone,
      }),
    )
    .filter((c) => {
      if (tagFilter?.trim() && !contactHasTag(c.tags, tagFilter)) return false;
      if (!q) return true;
      const tagText = normalizeContactTags(c.tags).join(" ").toLowerCase();
      return (
        String(c.name ?? "").toLowerCase().includes(q) ||
        String(c.phone ?? "").includes(q) ||
        tagText.includes(q)
      );
    })
    .map((c) => ({
      id: String(c.id),
      name: String(c.name ?? ""),
      identifier: String(c.phone ?? ""),
      kind: "phone" as const,
      tags: normalizeContactTags(c.tags),
      stage: typeof c.kanban_column === "string" ? c.kanban_column : null,
    }));
}

export function evolutionChannelLabel(display: BroadcastEvolutionDisplay | null): string {
  const phone = display?.phone?.trim();
  const name = display?.profileName?.trim();
  if (phone && name) return `${name} · ${phone}`;
  return phone || name || "";
}

