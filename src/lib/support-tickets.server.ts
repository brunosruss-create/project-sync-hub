import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  SUPPORT_TICKET_COLUMNS,
  SUPPORT_TICKET_MESSAGE_COLUMNS,
  mapSupportTicketMessageRow,
  mapSupportTicketRow,
  type SupportTicketMessageRow,
  type SupportTicketRow,
} from "@/features/support/support-ticket-row";
import {
  assertCanTransition,
  canUserTransition,
  isTerminalStatus,
  OPEN_FOR_USER_REPLY,
  slaDeadlineFrom,
  systemMessageForTransition,
  type SupportTicketCategory,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from "@/lib/support-ticket-transitions";
import { notifySupportEvent } from "@/lib/support-notifications.server";
import { loadOwnerI18n } from "@/lib/workspace-i18n.server";
import { t } from "@/i18n";

export async function assertSupportSuperAdmin(userId: string) {
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "super_admin")
    .maybeSingle();
  if (!data) throw new Error("Acesso negado");
}

export class SupportTicketNotFoundError extends Error {
  constructor() {
    super("Ticket não encontrado");
    this.name = "SupportTicketNotFoundError";
  }
}


async function loadTicketRow(id: string): Promise<SupportTicketRow> {
  const { data, error } = await supabaseAdmin
    .from("support_tickets")
    .select(SUPPORT_TICKET_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new SupportTicketNotFoundError();
  return mapSupportTicketRow(data);
}

export async function loadWorkspaceTicket(id: string, ownerId: string): Promise<SupportTicketRow> {
  const ticket = await loadTicketRow(id);
  if (ticket.owner_user_id !== ownerId) throw new SupportTicketNotFoundError();
  return ticket;
}

export async function loadAnyTicket(id: string): Promise<SupportTicketRow> {
  return loadTicketRow(id);
}

async function insertSystemMessage(ticketId: string, content: string): Promise<void> {
  const { error } = await supabaseAdmin.from("support_ticket_messages").insert({
    ticket_id: ticketId,
    author_type: "sistema",
    author_id: null,
    content,
    internal: false,
  });
  if (error) throw new Error(error.message);
}

async function insertUserMessage(
  ticketId: string,
  authorId: string,
  content: string,
): Promise<SupportTicketMessageRow> {
  const { data, error } = await supabaseAdmin
    .from("support_ticket_messages")
    .insert({
      ticket_id: ticketId,
      author_type: "usuario",
      author_id: authorId,
      content,
      internal: false,
    })
    .select(SUPPORT_TICKET_MESSAGE_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message || "Falha ao gravar mensagem");
  return mapSupportTicketMessageRow(data);
}

async function notifyResolved(ticket: SupportTicketRow): Promise<void> {
  const recipients = [ticket.opened_by, ticket.owner_user_id].filter(
    (id): id is string => typeof id === "string" && id.length > 0,
  );
  const { uiLocale } = await loadOwnerI18n(ticket.owner_user_id);
  await notifySupportEvent({
    ticketId: ticket.id,
    kind: "resolved",
    title: t(uiLocale, "support.notifyResolved"),
    body: ticket.subject,
    userIds: recipients,
  });
}

export async function applyTicketTransition(opts: {
  ticket: SupportTicketRow;
  to: SupportTicketStatus;
  extra?: Record<string, unknown>;
}): Promise<SupportTicketRow> {
  const { ticket, to, extra } = opts;
  assertCanTransition(ticket.status, to);
  const patch: Record<string, unknown> = { status: to, ...(extra ?? {}) };
  if (to === "resolvido") patch.resolved_at = new Date().toISOString();
  if (to === "reaberto") patch.resolved_at = null;
  const { data, error } = await supabaseAdmin
    .from("support_tickets")
    .update(patch)
    .eq("id", ticket.id)
    .eq("owner_user_id", ticket.owner_user_id)
    .select(SUPPORT_TICKET_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message || "Falha ao atualizar status");
  await insertSystemMessage(ticket.id, systemMessageForTransition(ticket.status, to));
  return mapSupportTicketRow(data);
}

export async function listTicketsForOwner(ownerId: string): Promise<SupportTicketRow[]> {
  const { data, error } = await supabaseAdmin
    .from("support_tickets")
    .select(SUPPORT_TICKET_COLUMNS)
    .eq("owner_user_id", ownerId)
    .order("updated_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => mapSupportTicketRow(r));
}

export async function listMessagesForTicket(
  ticketId: string,
  opts: { includeInternal: boolean },
): Promise<SupportTicketMessageRow[]> {
  let q = supabaseAdmin
    .from("support_ticket_messages")
    .select(SUPPORT_TICKET_MESSAGE_COLUMNS)
    .eq("ticket_id", ticketId)
    .order("created_at", { ascending: true });
  if (!opts.includeInternal) q = q.eq("internal", false);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => mapSupportTicketMessageRow(r));
}

async function enqueueSupportAiReply(ownerId: string, ticketId: string): Promise<void> {
  const { error } = await supabaseAdmin.from("message_jobs").insert({
    workspace_owner_id: ownerId,
    contact_id: null,
    instance_name: "support",
    job_type: "support_ai_reply",
    status: "pending",
    payload: { ticket_id: ticketId },
  });
  if (error) {
    console.warn("[support] falha ao enfileirar support_ai_reply:", error.message);
  }
}

export async function createTicketForOwner(opts: {
  ownerId: string;
  openedBy: string;
  subject: string;
  content: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
}): Promise<{ ticket: SupportTicketRow; messages: SupportTicketMessageRow[] }> {
  const sla = slaDeadlineFrom(opts.priority).toISOString();
  const { data, error } = await supabaseAdmin
    .from("support_tickets")
    .insert({
      owner_user_id: opts.ownerId,
      opened_by: opts.openedBy,
      subject: opts.subject,
      status: "em_atendimento_ia",
      priority: opts.priority,
      category: opts.category,
      sla_deadline: sla,
    })
    .select(SUPPORT_TICKET_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message || "Falha ao abrir ticket");
  const ticket = mapSupportTicketRow(data);
  await insertSystemMessage(ticket.id, systemMessageForTransition("aberto", "em_atendimento_ia"));
  await insertUserMessage(ticket.id, opts.openedBy, opts.content);
  await enqueueSupportAiReply(opts.ownerId, ticket.id);
  const messages = await listMessagesForTicket(ticket.id, { includeInternal: false });
  return { ticket, messages };
}

export async function sendUserTicketMessage(opts: {
  ownerId: string;
  userId: string;
  ticketId: string;
  content: string;
}): Promise<{ ticket: SupportTicketRow; messages: SupportTicketMessageRow[] }> {
  let ticket = await loadWorkspaceTicket(opts.ticketId, opts.ownerId);
  if (isTerminalStatus(ticket.status)) {
    ticket = await applyTicketTransition({ ticket, to: "reaberto" });
  } else if (ticket.status === "aguardando_usuario") {
    ticket = await applyTicketTransition({ ticket, to: "em_atendimento_humano" });
  } else if (!OPEN_FOR_USER_REPLY.has(ticket.status)) {
    throw new Error("Este ticket não aceita novas mensagens.");
  }
  if (ticket.status === "reaberto") {
    ticket = await applyTicketTransition({
      ticket,
      to: ticket.assigned_to ? "em_atendimento_humano" : "em_atendimento_ia",
    });
  }
  await insertUserMessage(ticket.id, opts.userId, opts.content);
  if (ticket.status === "em_atendimento_ia") {
    await enqueueSupportAiReply(opts.ownerId, ticket.id);
  }
  const messages = await listMessagesForTicket(ticket.id, { includeInternal: false });
  return { ticket, messages };
}

export async function updateUserTicketStatus(opts: {
  ownerId: string;
  ticketId: string;
  to: SupportTicketStatus;
}): Promise<SupportTicketRow> {
  const ticket = await loadWorkspaceTicket(opts.ticketId, opts.ownerId);
  if (!canUserTransition(ticket.status, opts.to)) {
    throw new Error(`Transição inválida: ${ticket.status} → ${opts.to}`);
  }
  const updated = await applyTicketTransition({ ticket, to: opts.to });
  if (opts.to === "resolvido") await notifyResolved(ticket);
  return updated;
}

export async function submitTicketCsat(opts: {
  ownerId: string;
  ticketId: string;
  score: number;
}): Promise<SupportTicketRow> {
  const ticket = await loadWorkspaceTicket(opts.ticketId, opts.ownerId);
  if (ticket.status !== "resolvido" && ticket.status !== "fechado") {
    throw new Error("Avalie o ticket depois que ele for resolvido.");
  }
  if (ticket.csat != null) throw new Error("Este ticket já foi avaliado.");
  const { data, error } = await supabaseAdmin
    .from("support_tickets")
    .update({ csat: opts.score })
    .eq("id", ticket.id)
    .eq("owner_user_id", opts.ownerId)
    .select(SUPPORT_TICKET_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message || "Falha ao registrar avaliação");
  return mapSupportTicketRow(data);
}

export type AdminTicketFilters = {
  status?: SupportTicketStatus;
  priority?: SupportTicketPriority;
  category?: SupportTicketCategory;
  assigned?: "me" | "unassigned" | "all";
  assigneeId?: string;
};

export type AdminTicketListItem = SupportTicketRow & {
  owner_email: string | null;
  owner_name: string | null;
  assigned_email: string | null;
};

export async function attachProfileLabels(tickets: SupportTicketRow[]): Promise<AdminTicketListItem[]> {
  const ids = [
    ...new Set(
      tickets.flatMap((t) => [t.owner_user_id, t.assigned_to].filter((x): x is string => !!x)),
    ),
  ];
  const map = new Map<string, { email: string | null; name: string | null }>();
  if (ids.length) {
    const { data } = await supabaseAdmin
      .from("profiles")
      .select("id, email, full_name, business_name")
      .in("id", ids);
    for (const row of data ?? []) {
      const r = row as {
        id: string;
        email?: string | null;
        full_name?: string | null;
        business_name?: string | null;
      };
      map.set(r.id, {
        email: r.email ?? null,
        name: r.business_name?.trim() || r.full_name?.trim() || null,
      });
    }
  }
  return tickets.map((t) => ({
    ...t,
    owner_email: map.get(t.owner_user_id)?.email ?? null,
    owner_name: map.get(t.owner_user_id)?.name ?? null,
    assigned_email: t.assigned_to ? (map.get(t.assigned_to)?.email ?? null) : null,
  }));
}

export async function listAdminTickets(filters: AdminTicketFilters): Promise<AdminTicketListItem[]> {
  let q = supabaseAdmin
    .from("support_tickets")
    .select(SUPPORT_TICKET_COLUMNS)
    .order("sla_deadline", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (filters.status) q = q.eq("status", filters.status);
  if (filters.priority) q = q.eq("priority", filters.priority);
  if (filters.category) q = q.eq("category", filters.category);
  if (filters.assigned === "unassigned") q = q.is("assigned_to", null);
  if (filters.assigned === "me" && filters.assigneeId) q = q.eq("assigned_to", filters.assigneeId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const tickets = (data ?? []).map((r) => mapSupportTicketRow(r));
  return attachProfileLabels(tickets);
}

export async function adminUpdateTicketStatus(
  ticketId: string,
  to: SupportTicketStatus,
): Promise<SupportTicketRow> {
  const ticket = await loadTicketRow(ticketId);
  const updated = await applyTicketTransition({ ticket, to });
  if (to === "resolvido") await notifyResolved(ticket);
  return updated;
}

export async function assignTicketToAgent(opts: {
  ticketId: string;
  agentId: string;
}): Promise<SupportTicketRow> {
  let ticket = await loadTicketRow(opts.ticketId);
  const { error: assignErr } = await supabaseAdmin
    .from("support_tickets")
    .update({ assigned_to: opts.agentId })
    .eq("id", ticket.id);
  if (assignErr) throw new Error(assignErr.message);
  ticket = { ...ticket, assigned_to: opts.agentId };
  if (ticket.status === "em_atendimento_ia") {
    ticket = await applyTicketTransition({ ticket, to: "escalado" });
    ticket = { ...ticket, assigned_to: opts.agentId };
  }
  if (ticket.status === "escalado" || ticket.status === "reaberto") {
    return applyTicketTransition({ ticket, to: "em_atendimento_humano" });
  }
  return loadTicketRow(ticket.id);
}

export async function sendAdminTicketMessage(opts: {
  agentId: string;
  ticketId: string;
  content: string;
  internal: boolean;
}): Promise<{ ticket: SupportTicketRow; messages: SupportTicketMessageRow[] }> {
  let ticket = await loadTicketRow(opts.ticketId);
  if (!opts.internal && (ticket.status === "escalado" || ticket.status === "reaberto" || ticket.status === "em_atendimento_ia")) {
    ticket = await assignTicketToAgent({ ticketId: ticket.id, agentId: opts.agentId });
  }
  const { error } = await supabaseAdmin.from("support_ticket_messages").insert({
    ticket_id: ticket.id,
    author_type: "agente",
    author_id: opts.agentId,
    content: opts.content,
    internal: opts.internal,
  });
  if (error) throw new Error(error.message);
  if (!opts.internal && ticket.status === "em_atendimento_humano") {
    ticket = await applyTicketTransition({ ticket, to: "aguardando_usuario" });
  }
  if (!opts.internal) {
    const recipients = [ticket.opened_by, ticket.owner_user_id].filter(
      (id): id is string => typeof id === "string" && id.length > 0,
    );
    const { uiLocale } = await loadOwnerI18n(ticket.owner_user_id);
    await notifySupportEvent({
      ticketId: ticket.id,
      kind: "agent_reply",
      title: t(uiLocale, "support.notifyAgentReply"),
      body: opts.content.slice(0, 140),
      userIds: recipients,
    });
  }
  const messages = await listMessagesForTicket(ticket.id, { includeInternal: true });
  return { ticket: await loadTicketRow(ticket.id), messages };
}

function isHumanInvolved(t: {
  assigned_to: string | null;
  ai_summary: string | null;
}): boolean {
  return !!t.assigned_to || !!t.ai_summary;
}

export type SupportAdminMetrics = {
  resolvedTotal: number;
  resolvedIaOnly: number;
  resolvedHuman: number;
  pctResolvedWithoutHuman: number | null;
  avgResolveMsIa: number | null;
  avgResolveMsHuman: number | null;
  csatAvgIa: number | null;
  csatAvgHuman: number | null;
  reopenRate: number | null;
  byCategory: { category: SupportTicketCategory; count: number }[];
  escalatedOpen: number;
};

export async function computeAdminMetrics(): Promise<SupportAdminMetrics> {
  const { data, error } = await supabaseAdmin
    .from("support_tickets")
    .select("status,assigned_to,ai_summary,csat,resolved_at,created_at,category");
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Array<{
    status: string;
    assigned_to: string | null;
    ai_summary: string | null;
    csat: number | null;
    resolved_at: string | null;
    created_at: string;
    category: string;
  }>;

  const resolved = rows.filter((r) => r.status === "resolvido" || r.status === "fechado");
  const iaOnly = resolved.filter((r) => !isHumanInvolved(r));
  const human = resolved.filter((r) => isHumanInvolved(r));
  const meanMs = (list: typeof rows) => {
    const times = list
      .filter((r) => r.resolved_at && r.created_at)
      .map((r) => new Date(r.resolved_at as string).getTime() - new Date(r.created_at).getTime())
      .filter((n) => Number.isFinite(n) && n >= 0);
    if (!times.length) return null;
    return times.reduce((a, b) => a + b, 0) / times.length;
  };
  const meanCsat = (list: typeof rows) => {
    const scores = list.map((r) => r.csat).filter((n): n is number => typeof n === "number");
    if (!scores.length) return null;
    return scores.reduce((a, b) => a + b, 0) / scores.length;
  };
  const denom = resolved.length + rows.filter((r) => r.status === "reaberto").length;
  const reopened = rows.filter((r) => r.status === "reaberto").length;
  const catMap = new Map<string, number>();
  for (const r of rows) {
    catMap.set(r.category, (catMap.get(r.category) ?? 0) + 1);
  }
  const byCategory = [...catMap.entries()]
    .map(([category, count]) => ({
      category: category as SupportTicketCategory,
      count,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    resolvedTotal: resolved.length,
    resolvedIaOnly: iaOnly.length,
    resolvedHuman: human.length,
    pctResolvedWithoutHuman: resolved.length ? iaOnly.length / resolved.length : null,
    avgResolveMsIa: meanMs(iaOnly),
    avgResolveMsHuman: meanMs(human),
    csatAvgIa: meanCsat(iaOnly),
    csatAvgHuman: meanCsat(human),
    reopenRate: denom ? reopened / denom : null,
    byCategory,
    escalatedOpen: rows.filter((r) => r.status === "escalado").length,
  };
}

