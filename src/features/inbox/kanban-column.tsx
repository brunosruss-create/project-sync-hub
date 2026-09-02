import * as React from "react";
import { useDroppable } from "@dnd-kit/core";
import { MoreVertical, Clock, MessageCircle, CalendarCheck, AlertTriangle, CheckCircle2, Inbox, UserRound, type LucideIcon } from "lucide-react";
import { ContactCard } from "./contact-card";
import { EmptyState as SharedEmptyState } from "@/components/empty-state";
import type { ContactCard as Contact, KanbanColumnDef } from "./data";

// Ícone fixo só pras colunas de sistema — colunas customizadas pelo
// usuário continuam usando o emoji livre que ele escolheu (EMPTY_STATES não
// cobre slug custom mesmo, cai no fallback Inbox abaixo). Reusado também no
// modal de novo contato e no menu "mover para coluna" do card.
export const SYSTEM_COLUMN_ICON: Record<string, LucideIcon> = {
  waiting: Clock,
  in_progress: MessageCircle,
  waiting_human: UserRound,
  scheduled: CalendarCheck,
  urgent: AlertTriangle,
  resolved: CheckCircle2,
};

const EMPTY_STATES: Record<string, { title: string; subtitle: string }> = {
  waiting: {
    title: "Nenhuma conversa aguardando",
    subtitle: "Mensagens novas do WhatsApp aparecem aqui automaticamente.",
  },
  in_progress: {
    title: "Sem atendimentos em andamento",
    subtitle: "A IA ou um atendente conversando aparece aqui.",
  },
  waiting_human: {
    title: "Ninguém na fila humana",
    subtitle: "Quando a IA transfere, o card vem para cá.",
  },
  scheduled: {
    title: "Nenhum agendamento confirmado",
    subtitle: "Contatos com horário marcado aparecem aqui.",
  },
  urgent: {
    title: "Nenhuma urgência no momento",
    subtitle: "Marque conversas críticas como urgente quando necessário.",
  },
};

function ColumnEmptyState({ slug }: { slug: string }) {
  const state = EMPTY_STATES[slug] ?? {
    title: "Nenhum card aqui",
    subtitle: "Arraste conversas para esta coluna.",
  };
  const Icon = SYSTEM_COLUMN_ICON[slug] ?? Inbox;
  return (
    <div style={{ padding: "20px 16px" }}>
      <SharedEmptyState
        icon={<Icon size={32} style={{ color: "var(--text-muted)" }} />}
        title={state.title}
        description={state.subtitle}
      />
    </div>
  );
}

export type ColumnMenuRequestDetail = {
  column: KanbanColumnDef;
  anchor: { top: number; left: number };
};

type Props = {
  column: KanbanColumnDef;
  contacts: Contact[];
  onCardClick: (contact: Contact) => void;
};

export function KanbanColumn({ column, contacts, onCardClick }: Props) {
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
      className="shrink-0 flex flex-col zf-kanban-column"
      style={{
        width: 280,
        background: "var(--bg-overlay)",
        borderRadius: "var(--radius-modal)",
        padding: 12,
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
          {label}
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
          <button
            type="button"
            aria-label="Opções da coluna"
            className="zf-column-more"
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              const detail: ColumnMenuRequestDetail = {
                column,
                anchor: { top: r.bottom + 4, left: r.right - 200 },
              };
              window.dispatchEvent(new CustomEvent("zf:column-menu", { detail }));
            }}
            style={{
              width: 22, height: 22,
              display: "inline-flex", alignItems: "center", justifyContent: "center",
              background: "transparent",
              border: "1px solid transparent",
              borderRadius: "var(--radius-control)",
              color: "var(--text-muted)",
              opacity: 0,
              transition: "opacity 100ms, background 100ms",
              cursor: "pointer",
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = "var(--bg-surface)"; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
          >
            <MoreVertical size={14} />
          </button>
        </div>
      </div>

      <div
        className="flex-1 overflow-y-auto overflow-x-hidden flex flex-col"
        style={{ gap: 12, padding: "6px 2px" }}
      >
        {contacts.map((c) => (
          <ContactCard key={c.id} contact={c} onClick={() => onCardClick(c)} />
        ))}
        {contacts.length === 0 && <ColumnEmptyState slug={slug} />}
      </div>
    </div>
  );
}
