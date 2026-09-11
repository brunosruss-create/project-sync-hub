import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolveWorkspaceOwnerId } from "@/lib/workspace.server";
import {
  SUPPORT_TICKET_CATEGORIES,
  SUPPORT_TICKET_PRIORITIES,
  SUPPORT_TICKET_STATUSES,
} from "@/lib/support-ticket-transitions";
import {
  adminUpdateTicketStatus,
  assertSupportSuperAdmin,
  assignTicketToAgent,
  attachProfileLabels,
  computeAdminMetrics,
  createTicketForOwner,
  listAdminTickets as fetchAdminTickets,
  listMessagesForTicket,
  listTicketsForOwner,
  loadAnyTicket,
  loadWorkspaceTicket,
  sendAdminTicketMessage,
  sendUserTicketMessage,
  submitTicketCsat,
  updateUserTicketStatus,
} from "@/lib/support-tickets.server";
import {
  createSupportKbArticle,
  listSupportKb,
  setSupportKbActive,
} from "@/lib/support-kb.server";

const categorySchema = z.enum(SUPPORT_TICKET_CATEGORIES);
const prioritySchema = z.enum(SUPPORT_TICKET_PRIORITIES);
const statusSchema = z.enum(SUPPORT_TICKET_STATUSES);

export const listTickets = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    return listTicketsForOwner(ownerId);
  });

export const getTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ ticketId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const ticket = await loadWorkspaceTicket(data.ticketId, ownerId);
    const messages = await listMessagesForTicket(ticket.id, { includeInternal: false });
    return { ticket, messages };
  });

export const createTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        subject: z.string().trim().min(3).max(160),
        content: z.string().trim().min(1).max(8000),
        category: categorySchema.optional(),
        priority: prioritySchema.optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    return createTicketForOwner({
      ownerId,
      openedBy: context.userId,
      subject: data.subject,
      content: data.content,
      category: data.category ?? "outro",
      priority: data.priority ?? "media",
    });
  });

export const sendMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        ticketId: z.string().uuid(),
        content: z.string().trim().min(1).max(8000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    return sendUserTicketMessage({
      ownerId,
      userId: context.userId,
      ticketId: data.ticketId,
      content: data.content,
    });
  });

export const updateTicketStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ ticketId: z.string().uuid(), status: statusSchema }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const ticket = await updateUserTicketStatus({
      ownerId,
      ticketId: data.ticketId,
      to: data.status,
    });
    const messages = await listMessagesForTicket(ticket.id, { includeInternal: false });
    return { ticket, messages };
  });

export const submitCsat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ ticketId: z.string().uuid(), score: z.number().int().min(1).max(5) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    return submitTicketCsat({ ownerId, ticketId: data.ticketId, score: data.score });
  });

export const listAdminTickets = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        status: statusSchema.optional(),
        priority: prioritySchema.optional(),
        category: categorySchema.optional(),
        assigned: z.enum(["me", "unassigned", "all"]).optional(),
      })
      .optional()
      .default({})
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    await assertSupportSuperAdmin(context.userId);
    return fetchAdminTickets({
      status: data.status,
      priority: data.priority,
      category: data.category,
      assigned: data.assigned ?? "all",
      assigneeId: context.userId,
    });
  });

export const getAdminTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ ticketId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertSupportSuperAdmin(context.userId);
    const ticket = await loadAnyTicket(data.ticketId);
    const messages = await listMessagesForTicket(ticket.id, { includeInternal: true });
    const [meta] = await attachProfileLabels([ticket]);
    return { ticket: meta, messages };
  });

export const assignTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        ticketId: z.string().uuid(),
        agentId: z.string().uuid().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertSupportSuperAdmin(context.userId);
    const ticket = await assignTicketToAgent({
      ticketId: data.ticketId,
      agentId: data.agentId ?? context.userId,
    });
    const messages = await listMessagesForTicket(ticket.id, { includeInternal: true });
    return { ticket, messages };
  });

export const adminUpdateTicketStatusFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ ticketId: z.string().uuid(), status: statusSchema }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertSupportSuperAdmin(context.userId);
    const ticket = await adminUpdateTicketStatus(data.ticketId, data.status);
    const messages = await listMessagesForTicket(ticket.id, { includeInternal: true });
    return { ticket, messages };
  });

export const sendAdminMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        ticketId: z.string().uuid(),
        content: z.string().trim().min(1).max(8000),
        internal: z.boolean().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertSupportSuperAdmin(context.userId);
    return sendAdminTicketMessage({
      agentId: context.userId,
      ticketId: data.ticketId,
      content: data.content,
      internal: data.internal === true,
    });
  });

export const getAdminMetrics = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSupportSuperAdmin(context.userId);
    return computeAdminMetrics();
  });

export const listAdminKb = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSupportSuperAdmin(context.userId);
    return listSupportKb();
  });

export const createAdminKb = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        title: z.string().trim().min(3).max(160),
        content: z.string().trim().min(1).max(8000),
        category: categorySchema.nullable().optional(),
        source: z.string().trim().min(1).max(40).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertSupportSuperAdmin(context.userId);
    return createSupportKbArticle({
      title: data.title,
      content: data.content,
      category: data.category ?? null,
      source: data.source ?? "documentacao",
    });
  });

export const setAdminKbActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), isActive: z.boolean() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertSupportSuperAdmin(context.userId);
    return setSupportKbActive(data.id, data.isActive);
  });
