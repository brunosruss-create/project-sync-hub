import * as React from "react";
import { ChevronDown } from "lucide-react";
import { useContactActions } from "@/hooks/use-contact-actions";
import { BOARD_COLUMNS, kanbanColumnLabel, systemColumnDef, type ContactCard as Contact } from "./data";
import { SYSTEM_COLUMN_ICON } from "./kanban-column";
import { useLocale } from "@/i18n/locale-provider";

export function KanbanStageBadge({
  contact,
  onMoved,
}: {
  contact: Contact;
  onMoved?: (column: string) => void;
}) {
  const actions = useContactActions();
  const { t, locale } = useLocale();
  const [open, setOpen] = React.useState(false);
  const wrapRef = React.useRef<HTMLDivElement | null>(null);

  const current = systemColumnDef(contact.kanban_column) ?? systemColumnDef("waiting")!;
  const currentLabel = kanbanColumnLabel(current.slug, locale, current.label);

  React.useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const move = async (slug: string) => {
    if (slug === contact.kanban_column) {
      setOpen(false);
      return;
    }
    const ok = await actions.moveToColumn(contact.id, slug);
    if (ok) onMoved?.(slug);
    setOpen(false);
  };

  return (
    <div ref={wrapRef} style={{ position: "relative", flexShrink: 0 }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={t("inbox.kanbanStage", { label: currentLabel })}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="inline-flex items-center"
        style={{
          gap: 5,
          maxWidth: 148,
          height: 24,
          padding: "0 8px 0 7px",
          borderRadius: "var(--radius-pill)",
          border: `1px solid color-mix(in oklab, ${current.color} 45%, var(--border))`,
          background: `color-mix(in oklab, ${current.color} 14%, transparent)`,
          color: "var(--text-primary)",
          fontSize: 11,
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        <span
          aria-hidden
          style={{
            width: 7,
            height: 7,
            borderRadius: "var(--radius-pill)",
            background: current.color,
            flexShrink: 0,
          }}
        />
        <span className="truncate">{currentLabel}</span>
        <ChevronDown size={11} style={{ flexShrink: 0, color: "var(--text-muted)" }} />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label={t("inbox.moveColumn")}
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            right: 0,
            width: 200,
            background: "var(--bg-surface)",
            border: "1px solid var(--border-strong)",
            borderRadius: "var(--radius-card)",
            boxShadow: "0 12px 28px rgba(0,0,0,0.22)",
            padding: 4,
            zIndex: 80,
          }}
        >
          {BOARD_COLUMNS.map((col) => {
            const SystemIcon = SYSTEM_COLUMN_ICON[col.slug];
            const active = col.slug === contact.kanban_column;
            return (
              <button
                key={col.slug}
                type="button"
                role="option"
                aria-selected={active}
                disabled={active}
                onClick={() => void move(col.slug)}
                className="flex items-center"
                style={{
                  gap: 8,
                  width: "100%",
                  padding: "7px 8px",
                  background: active ? "var(--bg-overlay)" : "transparent",
                  border: 0,
                  borderRadius: "var(--radius-control)",
                  color: active ? "var(--text-muted)" : "var(--text-primary)",
                  fontSize: 12,
                  textAlign: "left",
                  cursor: active ? "default" : "pointer",
                }}
                onMouseEnter={(e) => {
                  if (!active) e.currentTarget.style.background = "var(--bg-overlay)";
                }}
                onMouseLeave={(e) => {
                  if (!active) e.currentTarget.style.background = "transparent";
                }}
              >
                {SystemIcon ? (
                  <SystemIcon size={13} aria-hidden style={{ color: col.color, flexShrink: 0 }} />
                ) : null}
                <span className="truncate" style={{ flex: 1 }}>
                  {kanbanColumnLabel(col.slug, locale, col.label)}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
