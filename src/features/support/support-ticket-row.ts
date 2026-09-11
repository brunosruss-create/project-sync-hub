import type {
  SupportTicketAuthorType,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketStatus,
} from "@/lib/support-ticket-transitions";
import {
  SUPPORT_TICKET_AUTHOR_TYPES,
  SUPPORT_TICKET_CATEGORIES,
  SUPPORT_TICKET_PRIORITIES,
  SUPPORT_TICKET_STATUSES,
} from "@/lib/support-ticket-transitions";

export const SUPPORT_TICKET_COLUMNS = [
  "id",
  "owner_user_id",
  "opened_by",
  "subject",
  "status",
  "priority",
  "category",
  "assigned_to",
  "sla_deadline",
  "ai_summary",
  "ai_confidence",
  "csat",
  "resolved_at",
  "created_at",
  "updated_at",
].join(",");

export type SupportTicketRow = {
  id: string;
  owner_user_id: string;
  opened_by: string | null;
  subject: string;
  status: SupportTicketStatus;
  priority: SupportTicketPriority;
  category: SupportTicketCategory;
  assigned_to: string | null;
  sla_deadline: string | null;
  ai_summary: string | null;
  ai_confidence: number | null;
  csat: number | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
};

function asStatus(v: unknown): SupportTicketStatus {
  return SUPPORT_TICKET_STATUSES.includes(v as SupportTicketStatus)
    ? (v as SupportTicketStatus)
    : "aberto";
}

function asPriority(v: unknown): SupportTicketPriority {
  return SUPPORT_TICKET_PRIORITIES.includes(v as SupportTicketPriority)
    ? (v as SupportTicketPriority)
    : "media";
}

function asCategory(v: unknown): SupportTicketCategory {
  return SUPPORT_TICKET_CATEGORIES.includes(v as SupportTicketCategory)
    ? (v as SupportTicketCategory)
    : "outro";
}

export function mapSupportTicketRow(r: any): SupportTicketRow {
  if (!r || typeof r.id !== "string") {
    throw new Error("Linha de ticket inválida");
  }
  return {
    id: r.id,
    owner_user_id: typeof r.owner_user_id === "string" ? r.owner_user_id : "",
    opened_by: typeof r.opened_by === "string" ? r.opened_by : null,
    subject: typeof r.subject === "string" ? r.subject : "",
    status: asStatus(r.status),
    priority: asPriority(r.priority),
    category: asCategory(r.category),
    assigned_to: typeof r.assigned_to === "string" ? r.assigned_to : null,
    sla_deadline: typeof r.sla_deadline === "string" ? r.sla_deadline : null,
    ai_summary: typeof r.ai_summary === "string" ? r.ai_summary : null,
    ai_confidence: typeof r.ai_confidence === "number" ? r.ai_confidence : null,
    csat: typeof r.csat === "number" ? r.csat : null,
    resolved_at: typeof r.resolved_at === "string" ? r.resolved_at : null,
    created_at: typeof r.created_at === "string" ? r.created_at : "",
    updated_at: typeof r.updated_at === "string" ? r.updated_at : "",
  };
}

export const SUPPORT_TICKET_MESSAGE_COLUMNS = [
  "id",
  "ticket_id",
  "author_type",
  "author_id",
  "content",
  "attachments",
  "internal",
  "created_at",
].join(",");

export type SupportTicketMessageRow = {
  id: string;
  ticket_id: string;
  author_type: SupportTicketAuthorType;
  author_id: string | null;
  content: string;
  attachments: string[];
  internal: boolean;
  created_at: string;
};

function asAuthorType(v: unknown): SupportTicketAuthorType {
  return SUPPORT_TICKET_AUTHOR_TYPES.includes(v as SupportTicketAuthorType)
    ? (v as SupportTicketAuthorType)
    : "sistema";
}

export function mapSupportTicketMessageRow(r: any): SupportTicketMessageRow {
  if (!r || typeof r.id !== "string") {
    throw new Error("Linha de mensagem de ticket inválida");
  }
  return {
    id: r.id,
    ticket_id: typeof r.ticket_id === "string" ? r.ticket_id : "",
    author_type: asAuthorType(r.author_type),
    author_id: typeof r.author_id === "string" ? r.author_id : null,
    content: typeof r.content === "string" ? r.content : "",
    attachments: Array.isArray(r.attachments)
      ? r.attachments.filter((x: unknown): x is string => typeof x === "string")
      : [],
    internal: !!r.internal,
    created_at: typeof r.created_at === "string" ? r.created_at : "",
  };
}

export const SUPPORT_KB_COLUMNS = ["id", "title", "content", "category", "source", "is_active", "created_at"].join(
  ",",
);

export type SupportKbRow = {
  id: string;
  title: string;
  content: string;
  category: SupportTicketCategory | null;
  source: string;
  is_active: boolean;
  created_at: string;
};

export function mapSupportKbRow(r: any): SupportKbRow {
  if (!r || typeof r.id !== "string") {
    throw new Error("Linha de KB inválida");
  }
  return {
    id: r.id,
    title: typeof r.title === "string" ? r.title : "",
    content: typeof r.content === "string" ? r.content : "",
    category: SUPPORT_TICKET_CATEGORIES.includes(r.category as SupportTicketCategory)
      ? (r.category as SupportTicketCategory)
      : null,
    source: typeof r.source === "string" ? r.source : "",
    is_active: r.is_active !== false,
    created_at: typeof r.created_at === "string" ? r.created_at : "",
  };
}
