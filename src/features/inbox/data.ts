import type { LucideIcon } from "lucide-react";
import { t, type MessageKey } from "@/i18n";
import { localeToBcp47, parseUiLocale } from "@/i18n/locales";
import { detectMediaKind, mediaTypeIcon, mediaKindLabel } from "@/lib/media-type-icon";
import { formatPhoneForWorkspace } from "@/lib/phone";

const COLUMN_LABEL_KEY: Record<string, MessageKey> = {
  waiting: "inbox.colWaiting",
  in_progress: "inbox.colInProgress",
  waiting_human: "inbox.colWaitingHuman",
  urgent: "inbox.colFollowup",
  scheduled: "inbox.colScheduled",
  resolved: "inbox.colResolved",
  done: "inbox.colResolved",
  archived: "inbox.colArchived",
};

export function kanbanColumnLabel(
  slug: string | null | undefined,
  locale?: string | null,
  fallback?: string,
): string {
  const key = slug ? COLUMN_LABEL_KEY[slug] : undefined;
  if (key) return t(locale, key);
  return fallback || slug || "";
}

// KanbanColumnId é um slug livre (string), pois colunas são dinâmicas por usuário.
export type KanbanColumnId = string;

export interface KanbanColumnDef {
  id: string;            // uuid (db) ou slug (default seed)
  slug: KanbanColumnId;
  label: string;
  emoji: string;
  color: string;
  position: number;
  is_system: boolean;
}

export interface ContactCard {
  id: string;
  name: string;
  phone: string;
  avatar?: string | null;
  lastMessage: string;
  lastMessageAt: Date;
  assignedAgent?: string | null;
  tags: string[];
  isUnread: boolean;
  unreadCount?: number;
  lastDirection?: "inbound" | "outbound" | null;
  priority: "normal" | "urgent";
  kanban_column: KanbanColumnId;
  /** Canal de origem. Ausente/null = whatsapp_evolution (contatos antigos). */
  channel?: "whatsapp_evolution" | "whatsapp_cloud" | "instagram" | "facebook" | null;
  email?: string | null;
  notes?: string | null;
  is_blocked?: boolean;
  is_archived?: boolean;
  document_type?: "pessoa_fisica" | "pessoa_juridica" | null;
  document_number?: string | null;
  birth_date?: string | null;
  gender?: "masculino" | "feminino" | "outro" | null;
  profession?: string | null;
  cep?: string | null;
  street?: string | null;
  address_number?: string | null;
  address_complement?: string | null;
  neighborhood?: string | null;
  city?: string | null;
  state_uf?: string | null;
  // Qualificação — supabase/manual/20261207120000_lead_qualification.sql
  /** Status do lead (vendedor decide; "customer" é automático). Ausente = "new". */
  lead_status?: "new" | "qualified" | "disqualified" | "customer";
  lead_status_reason?: string | null;
  lead_status_source?: "human" | "system" | null;
  /** Sugestão da IA — não muda nada até o vendedor aceitar. */
  lead_suggestion?: "qualified" | "disqualified" | null;
  lead_suggestion_reason?: string | null;
  /** A IA deixou de mandar a tentativa leve (caso óbvio) e está avisando. */
  lead_suggestion_skipped?: boolean;
  /** Cliente pediu para não receber mensagens (follow-up desligado). */
  followup_opted_out_at?: string | null;
  followup_optout_text?: string | null;
}

// Colunas de sistema — o quadro do dia não é personalizável. `emoji` fica
// porque a linha no banco exige NOT NULL; a UI usa SYSTEM_COLUMN_ICON por slug.
export const DEFAULT_COLUMNS: KanbanColumnDef[] = [
  { id: "waiting", slug: "waiting", label: "Aguardando", emoji: "🟡", color: "#F59E0B", position: 0, is_system: true },
  { id: "in_progress", slug: "in_progress", label: "Em Atendimento", emoji: "🔵", color: "#3B82F6", position: 1, is_system: true },
  { id: "waiting_human", slug: "waiting_human", label: "Aguardando humano", emoji: "👤", color: "#6366F1", position: 2, is_system: true },
  { id: "urgent", slug: "urgent", label: "Follow-up", emoji: "🔴", color: "#EF4444", position: 3, is_system: true },
  { id: "scheduled", slug: "scheduled", label: "Agendado", emoji: "📅", color: "#25C880", position: 4, is_system: true },
  { id: "resolved", slug: "resolved", label: "Resolvido", emoji: "✅", color: "#64748B", position: 5, is_system: true },
];

/** Colunas do quadro do dia. Resolvido existe como desfecho, não como sala. */
export const BOARD_COLUMN_SLUGS = [
  "waiting",
  "in_progress",
  "waiting_human",
  "urgent",
  "scheduled",
] as const;

export type BoardColumnSlug = (typeof BOARD_COLUMN_SLUGS)[number];

export function isBoardColumn(slug: string | null | undefined): slug is BoardColumnSlug {
  return !!slug && (BOARD_COLUMN_SLUGS as readonly string[]).includes(slug);
}

export const BOARD_COLUMNS: KanbanColumnDef[] = DEFAULT_COLUMNS.filter((c) => isBoardColumn(c.slug));

export function systemColumnDef(slug: string | null | undefined): KanbanColumnDef | undefined {
  if (!slug) return undefined;
  return DEFAULT_COLUMNS.find((c) => c.slug === slug);
}

// Compat: alguns lugares ainda importavam COLUMNS / COLUMN_COLOR.
// Mantidos como fallback estático — o estado real vem do Supabase.
export const COLUMNS = DEFAULT_COLUMNS;
export const COLUMN_COLOR: Record<string, string> = Object.fromEntries(
  DEFAULT_COLUMNS.map((c) => [c.slug, c.color]),
);

const now = Date.now();
const min = (n: number) => new Date(now - n * 60_000);
const hr = (n: number) => new Date(now - n * 3_600_000);
const day = (n: number) => new Date(now - n * 86_400_000);

// c1 e c2 têm campos de CRM de propósito e c10 não: é o que torna o filtro de
// `hasRegistration` visível em DEV (a tela de Clientes mostra 2 dos 3).
// Não remover nem reordenar entradas — features/schedule/data.ts indexa por posição.
export const MOCK_CONTACTS: ContactCard[] = [
  { id: "c1", name: "Marina Costa", phone: "+55 11 99876-1122", lastMessage: "Boa tarde! Tudo bem? Vi o anúncio e queria saber mais.", lastMessageAt: min(3), assignedAgent: null, tags: ["Site", "Novo"], isUnread: true, priority: "normal", kanban_column: "waiting", email: "marina.costa@exemplo.com", city: "São Paulo", state_uf: "SP" },
  { id: "c2", name: "Roberto Lima", phone: "+55 21 98432-7710", lastMessage: "Ainda dá pra agendar pra amanhã de manhã?", lastMessageAt: min(12), tags: ["Recorrente"], isUnread: true, priority: "normal", kanban_column: "waiting", document_type: "pessoa_fisica", document_number: "123.456.789-00", birth_date: "1988-04-17" },
  { id: "c10", name: "Thiago Nogueira", phone: "+55 11 98765-9988", lastMessage: "GENTE PRECISO MUITO DE AJUDA AGORA, sistema parou!!!", lastMessageAt: min(1), tags: ["VIP", "Suporte"], isUnread: true, priority: "urgent", kanban_column: "urgent" },
];

export function formatRelative(date: Date, locale?: string | null) {
  const loc = parseUiLocale(locale);
  const bcp = localeToBcp47(loc);
  const diff = (Date.now() - date.getTime()) / 1000;
  if (diff < 60) return t(loc, "inbox.now");
  if (diff < 3600) return t(loc, "inbox.minutesAgo", { n: Math.floor(diff / 60) });
  const today = new Date();
  const sameDay =
    date.getDate() === today.getDate() &&
    date.getMonth() === today.getMonth() &&
    date.getFullYear() === today.getFullYear();
  if (sameDay)
    return date.toLocaleTimeString(bcp, { hour: "2-digit", minute: "2-digit" });
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const wasYesterday =
    date.getDate() === yesterday.getDate() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getFullYear() === yesterday.getFullYear();
  if (wasYesterday) return t(loc, "inbox.yesterday");
  const days = (today.getTime() - date.getTime()) / 86_400_000;
  if (days < 7) {
    return date.toLocaleDateString(bcp, { weekday: "short" }).replace(".", "");
  }
  return date.toLocaleDateString(bcp, { day: "2-digit", month: "2-digit" });
}

/**
 * Exibição do telefone. `country` é o país do negócio: contato de dentro sai
 * no formato local, contato de fora sai com DDI — é o que o atendente precisa
 * saber de relance. Antes assumia sempre a máscara brasileira.
 */
export function formatPhone(phone: string, country?: string | null): string {
  if (!phone) return "";
  return formatPhoneForWorkspace(phone, country);
}

export type MessagePreview = { icon: LucideIcon | null; label: string };

/** Ícone de linha (nunca emoji) + texto — quem renderiza decide o tamanho/cor do ícone. */
export function formatMessagePreview(
  msg: string,
  direction?: "inbound" | "outbound" | null,
  locale?: string | null,
): MessagePreview {
  const text = (msg ?? "").trim();
  const kind = detectMediaKind(text);
  if (kind) return { icon: mediaTypeIcon(kind), label: mediaKindLabel(kind, locale) };
  if (direction === "outbound") return { icon: null, label: t(locale, "inbox.youPrefix", { text }) };
  return { icon: null, label: text };
}

export function initials(name: string | null | undefined) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return parts
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join("");
}

/** Busca em nome/telefone/texto sem estourar quando o campo vem null. */
export function textIncludes(
  haystack: string | null | undefined,
  query: string,
): boolean {
  if (!query) return true;
  return (haystack ?? "").toLowerCase().includes(query.toLowerCase());
}

