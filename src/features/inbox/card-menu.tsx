import * as React from "react";
import {
  Edit3, Tag, UserPlus, AlertOctagon, Move, CalendarPlus,
  MessageSquare, Archive, ShieldOff, ChevronRight, CheckCheck, Bot,
} from "lucide-react";
import {
  isBoardColumn,
  kanbanColumnLabel,
  type ContactCard as Contact,
  type KanbanColumnDef,
  type KanbanColumnId,
} from "./data";
import { SYSTEM_COLUMN_ICON } from "./kanban-column";
import { useLocale } from "@/i18n/locale-provider";

type ActionId =
  | "edit"
  | "add-tag"
  | "assign"
  | "toggle-urgent"
  | "open-chat"
  | "schedule"
  | "archive"
  | "resolve"
  | "release-ai";

export type CardMenuAction =
  | { type: ActionId; contact: Contact }
  | { type: "move"; contact: Contact; column: KanbanColumnId };

type Props = {
  contact: Contact;
  columns: KanbanColumnDef[];
  anchor: { top: number; left: number };
  onClose: () => void;
  onAction: (a: CardMenuAction) => void;
};

export function CardMenu({ contact, columns, anchor, onClose, onAction }: Props) {
  const { t, locale } = useLocale();
  const ref = React.useRef<HTMLDivElement | null>(null);
  const [showMove, setShowMove] = React.useState(false);

  React.useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!ref.current) return;
      if (!ref.current.contains(e.target as Node)) onClose();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  // Mantém o menu dentro da viewport
  const top = Math.min(anchor.top, window.innerHeight - 360);
  const left = Math.min(anchor.left, window.innerWidth - 200);

  const isUrgent = contact.priority === "urgent";

  return (
    <div
      ref={ref}
      role="menu"
      style={{
        position: "fixed",
        top, left,
        width: 200,
        background: "var(--bg-surface)",
        border: "1px solid var(--border-strong)",
        borderRadius: "var(--radius-card)",
        boxShadow: "0 12px 28px rgba(0,0,0,0.32)",
        padding: 4,
        zIndex: 70,
        animation: "zfMenuIn 130ms ease-out",
        fontSize: 13,
      }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <style>{`@keyframes zfMenuIn { from { opacity:0; transform: translateY(-4px);} to { opacity:1; transform: translateY(0);} }`}</style>

      <SectionLabel>{t("inbox.sectionContact")}</SectionLabel>
      <Item icon={<Edit3 size={14} />} onClick={() => { onAction({ type: "edit", contact }); onClose(); }}>
        {t("inbox.editContact")}
      </Item>
      <Item icon={<Tag size={14} />} onClick={() => { onAction({ type: "add-tag", contact }); onClose(); }}>
        {t("inbox.addTag")}
      </Item>
      <Item icon={<UserPlus size={14} />} onClick={() => { onAction({ type: "assign", contact }); onClose(); }}>
        {t("inbox.assignAgent")}
      </Item>
      {contact.assignedAgent && (
        <Item icon={<Bot size={14} />} onClick={() => { onAction({ type: "release-ai", contact }); onClose(); }}>
          {t("inbox.releaseToAi")}
        </Item>
      )}

      <Sep />
      <SectionLabel>{t("inbox.sectionKanban")}</SectionLabel>
      <Item
        icon={<AlertOctagon size={14} style={{ color: isUrgent ? "var(--text-muted)" : "#EF4444" }} />}
        onClick={() => { onAction({ type: "toggle-urgent", contact }); onClose(); }}
      >
        {isUrgent ? t("inbox.removeUrgent") : t("inbox.markUrgent")}
      </Item>

      <Item
        icon={<CheckCheck size={14} style={{ color: "#64748B" }} />}
        onClick={() => { onAction({ type: "resolve", contact }); onClose(); }}
        disabled={contact.kanban_column === "resolved"}
      >
        {t("inbox.resolveConversation")}
      </Item>

      {/* Move com submenu */}
      <div
        onMouseEnter={() => setShowMove(true)}
        onMouseLeave={() => setShowMove(false)}
        style={{ position: "relative" }}
      >
        <Item
          icon={<Move size={14} />}
          onClick={() => setShowMove((v) => !v)}
          rightSlot={<ChevronRight size={12} style={{ color: "var(--text-muted)" }} />}
        >
          {t("inbox.moveColumn")}
        </Item>
        {showMove && (
          <div
            style={{
              position: "absolute",
              top: 0, left: "100%", marginLeft: 4,
              width: 180,
              background: "var(--bg-surface)",
              border: "1px solid var(--border-strong)",
              borderRadius: "var(--radius-card)",
              boxShadow: "0 12px 28px rgba(0,0,0,0.32)",
              padding: 4,
              zIndex: 71,
            }}
          >
            {columns.filter((c) => isBoardColumn(c.slug)).map((c) => {
              const SystemIcon = c.is_system ? SYSTEM_COLUMN_ICON[c.slug] : undefined;
              return (
              <Item
                key={c.id}
                icon={SystemIcon ? <SystemIcon size={13} aria-hidden /> : <span aria-hidden>{c.emoji}</span>}
                disabled={c.slug === contact.kanban_column}
                onClick={() => {
                  if (c.slug === contact.kanban_column) return;
                  onAction({ type: "move", contact, column: c.slug });
                  onClose();
                }}
              >
                {kanbanColumnLabel(c.slug, locale, c.label)}
              </Item>
              );
            })}
          </div>
        )}
      </div>

      <Sep />
      <SectionLabel>{t("inbox.sectionActions")}</SectionLabel>
      <Item icon={<CalendarPlus size={14} />} onClick={() => { onAction({ type: "schedule", contact }); onClose(); }}>
        {t("inbox.bookSlot")}
      </Item>
      <Item icon={<MessageSquare size={14} />} onClick={() => { onAction({ type: "open-chat", contact }); onClose(); }}>
        {t("inbox.openChat")}
      </Item>

      <Sep />
      <Item
        icon={<Archive size={14} style={{ color: "#EF4444" }} />}
        danger
        onClick={() => {
          if (confirm(t("inbox.archiveConfirm", { name: contact.name }))) {
            onAction({ type: "archive", contact });
            onClose();
          }
        }}
      >
        {t("inbox.archiveContact")}
      </Item>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      padding: "6px 8px 4px", fontSize: 10, fontWeight: 600,
      color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: ".06em",
    }}>
      {children}
    </div>
  );
}

function Sep() {
  return <div style={{ height: 1, background: "var(--border)", margin: "4px 0" }} />;
}

function Item({
  icon, children, onClick, danger, disabled, rightSlot,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  rightSlot?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      style={{
        display: "flex", alignItems: "center", gap: 8,
        width: "100%", padding: "7px 8px",
        background: "transparent", border: 0, borderRadius: "var(--radius-control)",
        color: disabled ? "var(--text-muted)" : danger ? "#EF4444" : "var(--text-primary)",
        fontSize: 12, textAlign: "left",
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
      }}
      onMouseEnter={(e) => {
        if (disabled) return;
        e.currentTarget.style.background = "var(--bg-overlay)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = "transparent";
      }}
    >
      <span style={{ width: 16, display: "inline-flex", justifyContent: "center" }}>{icon}</span>
      <span style={{ flex: 1 }}>{children}</span>
      {rightSlot}
    </button>
  );
}

