import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type SupportNotifyKind = "ia_reply" | "escalated" | "agent_reply" | "resolved";

export type SupportNotifyEvent = {
  ticketId: string;
  kind: SupportNotifyKind;
  title: string;
  body: string;
  /** Destinatários do workspace (opened_by / owner). */
  userIds: string[];
  /** Também avisa Super Admins (escala). */
  notifySuperAdmins?: boolean;
};

/**
 * E-mail ainda não tem provedor no repo. Mantém a chamada para não espalhar
 * `if (resend)` pelo worker; quando houver, vira insert em message_jobs.
 */
export async function enqueueSupportEmail(_event: SupportNotifyEvent): Promise<void> {
  // no-op de propósito
}

async function superAdminUserIds(): Promise<string[]> {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("user_id")
    .eq("role", "super_admin");
  if (error) {
    console.warn("[support] listar super_admin falhou:", error.message);
    return [];
  }
  return (data ?? [])
    .map((r) => (r as { user_id?: string }).user_id)
    .filter((id): id is string => typeof id === "string");
}

export async function notifySupportEvent(event: SupportNotifyEvent): Promise<void> {
  const ids = new Set(event.userIds.filter(Boolean));
  if (event.notifySuperAdmins) {
    for (const id of await superAdminUserIds()) ids.add(id);
  }
  const rows = [...ids].map((user_id) => ({
    user_id,
    ticket_id: event.ticketId,
    kind: event.kind,
    title: event.title,
    body: event.body.slice(0, 500),
  }));
  if (rows.length) {
    const { error } = await supabaseAdmin.from("support_notifications").insert(rows);
    if (error) console.warn("[support] notify insert falhou:", error.message);
  }
  await enqueueSupportEmail(event);
}
