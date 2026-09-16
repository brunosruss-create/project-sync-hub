import * as React from "react";
import { useDroppable } from "@dnd-kit/core";
import { Clock, MessageCircle, CalendarCheck, AlertTriangle, CheckCircle2, Inbox, UserRound, type LucideIcon } from "lucide-react";
import { ContactCard } from "./contact-card";
import { EmptyState as SharedEmptyState } from "@/components/empty-state";
import type { ContactCard as Contact, KanbanColumnDef } from "./data";
import { kanbanColumnLabel } from "./data";
import type { OpenAppointmentRef } from "./use-open-appointments-by-contact";
import { useLocale } from "@/i18n/locale-provider";

// Ícone fixo das colunas de sistema. O quadro do dia não é personalizável.
export const SYSTEM_COLUMN_ICON: Record<string, LucideIcon> = {
  waiting: Clock,
  in_progress: MessageCircle,
  waiting_human: UserRound,
  scheduled: CalendarCheck,
  urgent: AlertTriangle,
  resolved: CheckCircle2,
};

const EMPTY_STATE_KEYS: Record<string, { title: "inbox.emptyWaitingTitle" | "inbox.emptyInProgressTitle" | "inbox.emptyWaitingHumanTitle" | "inbox.emptyScheduledTitle" | "inbox.emptyFollowupTitle"; body: "inbox.emptyWaitingBody" | "inbox.emptyInProgressBody" | "inbox.emptyWaitingHumanBody" | "inbox.emptyScheduledBody" | "inbox.emptyFollowupBody" }> = {
  waiting: { title: "inbox.emptyWaitingTitle", body: "inbox.emptyWaitingBody" },
  in_progress: { title: "inbox.emptyInProgressTitle", body: "inbox.emptyInProgressBody" },
  waiting_human: { title: "inbox.emptyWaitingHumanTitle", body: "inbox.emptyWaitingHumanBody" },
  scheduled: { title: "inbox.emptyScheduledTitle", body: "inbox.emptyScheduledBody" },
  urgent: { title: "inbox.emptyFollowupTitle", body: "inbox.emptyFollowupBody" },
};

function ColumnEmptyState({ slug }: { slug: string }) {
  const { t } = useLocale();
  const keys = EMPTY_STATE_KEYS[slug];
  const title = keys ? t(keys.title) : t("inbox.emptyColumnTitle");
  const description = keys ? t(keys.body) : t("inbox.emptyColumnBody");
  const Icon = SYSTEM_COLUMN_ICON[slug] ?? Inbox;
  return (
    <div style={{ padding: "20px 16px" }}>
      <SharedEmptyState
        icon={<Icon size={32} style={{ color: "var(--text-muted)" }} />}
        title={title}
        description={description}
      />
    </div>
  );
}

type Props = {
  column: KanbanColumnDef;
  contacts: Contact[];
  onCardClick: (contact: Contact) => void;
  /** contact_id → progresso do resgate de lead ("Follow-up N/M"). */
  followupByContact?: Record<string, { attempt: number; max: number }>;
  attendanceByContact?: Record<string, OpenAppointmentRef>;
};

export function KanbanColumn({
  column,
  contacts,
  onCardClick,
  followupByContact,
  attendanceByContact,
}: Props) {
  const { locale } = useLocale();
  const { id, slug, label, emoji, color, is_system } = column;
  const SystemIcon = is_system ? SYSTEM_COLUMN_ICON[slug] : undefined;
  const { setNodeRef, isOver } = useDroppable({ id: slug });
  const prevCount = React.useRef(contacts.length);
  const [bump, setBump] = React.useState(false);
  const [pulse, setPulse] = React.useState(false);

  React.useEffect(() => {
    if (contacts.length > prevCount.current) {
      setBump(true);
      setPulse(true);
      const t1 = window.setTimeout(() => setBump(false), 320);
      const t2 = window.setTimeout(() => setPulse(false), 2000);
      prevCount.current = contacts.length;
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
      };
    }
    prevCount.current = contacts.length;
  }, [contacts.length]);

  return (
    <div
      ref={setNodeRef}
      data-column-slug={slug}
      data-column-id={id}
      className="flex flex-col zf-kanban-column"
      style={{
        // Ocupa o vão da direita sem virar faixa em tela larga:
        // encolhe até ~192 (notebook) e para em 320 (ultrawide).
        flex: "1 1 0",
        minWidth: 192,
        maxWidth: 320,
        background: "var(--bg-overlay)",
        borderRadius: "var(--radius-modal)",
        padding: 10,
        borderTop: `3px solid ${color}`,
        outline: isOver ? "2px dashed var(--brand-400)" : "none",
        outlineOffset: -2,
        boxShadow: pulse
          ? `0 0 0 2px color-mix(in oklab, ${color} 40%, transparent), 0 0 24px color-mix(in oklab, ${color} 30%, transparent)`
          : undefined,
        transition: "outline 120ms var(--ease-default), box-shadow 600ms ease-out",
        maxHeight: "100%",
      }}
    >
      <div
        className="flex items-center justify-between zf-column-header"
        style={{ padding: "0 4px 10px", position: "relative" }}
      >
        <div
          className="flex items-center gap-1.5"
          style={{
            fontSize: 12,
            fontWeight: 600,
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            color: "var(--text-primary)",
          }}
        >
          {SystemIcon ? (
            <SystemIcon size={13} style={{ color, flexShrink: 0 }} />
          ) : (
            <span>{emoji}</span>
          )}
          {kanbanColumnLabel(slug, locale, label)}
        </div>
        <div className="flex items-center" style={{ gap: 6 }}>
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              padding: "2px 8px",
              borderRadius: "var(--radius-pill)",
              background: "var(--bg-surface)",
              color: "var(--text-muted)",
              border: "1px solid var(--border)",
              display: "inline-block",
              transform: bump ? "scale(1.3)" : "scale(1)",
              transition: "transform 300ms cubic-bezier(.34,1.56,.64,1)",
            }}
          >
            {contacts.length}
          </span>
        </div>
      </div>

      <div
        className="flex-1 overflow-y-auto overflow-x-hidden flex flex-col"
        style={{ gap: 12, padding: "6px 2px" }}
      >
        {contacts.map((c) => (
          <ContactCard
            key={c.id}
            contact={c}
            onClick={() => onCardClick(c)}
            followup={followupByContact?.[c.id] ?? null}
            attendance={attendanceByContact?.[c.id] ?? null}
          />
        ))}
        {contacts.length === 0 && <ColumnEmptyState slug={slug} />}
      </div>
    </div>
  );
}
