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

export function isWhatsAppCloudBroadcastContact(row: {
  channel?: string | null;
  phone?: unknown;
}): boolean {
  if (row.channel !== "whatsapp_cloud") return false;
  return String(row.phone ?? "").trim().length > 0;
}

export function isApprovedMetaTemplateStatus(status: string | null | undefined): boolean {
  if (!status) return true;
  return String(status).toUpperCase() === "APPROVED";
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
      isWhatsAppCloudBroadcastContact({
        channel: typeof c.channel === "string" ? c.channel : null,
        phone: c.phone,
      }),
    )
    .filter((c) => {
      if (!q) return true;
      return (
        String(c.name ?? "").toLowerCase().includes(q) || String(c.phone ?? "").includes(q)
      );
    })
    .map((c) => ({
      id: String(c.id),
      name: String(c.name ?? ""),
      identifier: String(c.phone ?? ""),
      kind: "phone" as const,
      tags: Array.isArray(c.tags) ? (c.tags as string[]) : [],
      stage: typeof c.kanban_column === "string" ? c.kanban_column : null,
    }));
}

export function evolutionChannelLabel(display: BroadcastEvolutionDisplay | null): string {
  const phone = display?.phone?.trim();
  const name = display?.profileName?.trim();
  if (phone && name) return `${name} · ${phone}`;
  return phone || name || "";
}

