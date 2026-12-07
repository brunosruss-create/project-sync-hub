import * as React from "react";
import { useDraggable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { AlertTriangle, Check, Lock, MoreVertical, X } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import {
  type ContactCard as Contact,
  formatRelative,
  formatPhone,
  formatMessagePreview,
} from "./data";
import { ContactAvatar } from "./contact-avatar";
import { applyAttendanceOutcome } from "./apply-attendance";
import { canMarkAttendance } from "./appointment-outcome";
import { markAppointmentAttendance } from "@/lib/appointments.functions";
import type { OpenAppointmentRef } from "./use-open-appointments-by-contact";
import { useLocale } from "@/i18n/locale-provider";
import { LeadStatusChip } from "./lead-status";

// Evento global emitido ao clicar no ⋮ — escutado pelo /inbox
export type CardMenuRequestDetail = {
  contact: Contact;
  anchor: { top: number; left: number };
};

type Props = {
  contact: Contact;
  onClick: () => void;
  isOverlay?: boolean;
  isSelected?: boolean;
  /** Sequência de resgate ativa: mostra "Follow-up N/M" no card. */
  followup?: { attempt: number; max: number } | null;
  /** Próximo horário aberto — Compareceu/Faltou só depois do início. */
  attendance?: OpenAppointmentRef | null;
};

// Hash determinístico → cor do avatar
function avatarColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return `hsl(${hue}, 55%, 45%)`;
}

function useTick(ms = 60_000) {
  const [, setT] = React.useState(0);
  React.useEffect(() => {
    const id = window.setInterval(() => setT((v) => v + 1), ms);
    return () => window.clearInterval(id);
  }, [ms]);
}

function CardAttendanceButtons({
  contactId,
  attendance,
}: {
  contactId: string;
  attendance: OpenAppointmentRef;
}) {
  const { t } = useLocale();
  useTick(30_000);
  const markFn = useServerFn(markAppointmentAttendance);
  const [busy, setBusy] = React.useState<"completed" | "no_show" | null>(null);
  if (!canMarkAttendance(attendance.starts_at)) return null;

  const mark = (outcome: "completed" | "no_show") => {
    void (async () => {
      setBusy(outcome);
      try {
        const ok = await applyAttendanceOutcome({
          appointmentId: attendance.id,
          contactId,
          outcome,
          startsAt: attendance.starts_at,
        });
        if (ok) {
          void markFn({ data: { appointmentId: attendance.id, outcome } }).catch(() => {});
        }
      } finally {
        setBusy(null);
      }
    })();
  };

  return (
    <div
      className="flex items-center"
      style={{ marginTop: 8, gap: 6 }}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        disabled={!!busy}
        aria-label={t("schedule.statusCompleted")}
        onClick={() => mark("completed")}
        style={{
          height: 24,
          padding: "0 8px",
          borderRadius: "var(--radius-pill)",
          border: "1px solid color-mix(in oklab, #25C880 45%, var(--border))",
          background: "color-mix(in oklab, #25C880 16%, transparent)",
          color: "var(--text-primary)",
          fontSize: 10,
          fontWeight: 600,
          cursor: busy ? "wait" : "pointer",
          display: "inline-flex",
          alignItems: "center",
          gap: 3,
          opacity: busy && busy !== "completed" ? 0.5 : 1,
        }}
      >
        <Check size={11} />
        {busy === "completed" ? "…" : t("schedule.statusCompleted")}
      </button>
      <button
        type="button"
        disabled={!!busy}
        aria-label={t("schedule.statusNoShow")}
        onClick={() => mark("no_show")}
        style={{
          height: 24,
          padding: "0 8px",
          borderRadius: "var(--radius-pill)",
          border: "1px solid color-mix(in oklab, #F59E0B 45%, var(--border))",
          background: "color-mix(in oklab, #F59E0B 14%, transparent)",
          color: "var(--text-primary)",
          fontSize: 10,
          fontWeight: 600,
          cursor: busy ? "wait" : "pointer",
          display: "inline-flex",
          alignItems: "center",
          gap: 3,
          opacity: busy && busy !== "no_show" ? 0.5 : 1,
        }}
      >
        <X size={11} />
        {busy === "no_show" ? "…" : t("schedule.statusNoShow")}
      </button>
    </div>
  );
}

export function ContactCard({
  contact,
  onClick,
  isOverlay,
  isSelected,
  followup,
  attendance,
}: Props) {
  const { t, locale, country } = useLocale();
  useTick(60_000); // recalcula tempo relativo a cada 60s sem refetch
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: contact.id,
    data: { contact },
  });

  const unread = contact.unreadCount ?? 0;
  const showBadge = unread > 0;

  const isBlocked = !!contact.is_blocked;

  const style: React.CSSProperties = {
    width: "100%",
    background: isSelected ? "color-mix(in oklab, var(--brand-400) 6%, var(--bg-surface))" : "var(--bg-surface)",
    border: `1px solid ${isSelected ? "var(--brand-400)" : "var(--border)"}`,
    borderRadius: "var(--radius-card)",
    padding: 12,
    position: "relative",
    cursor: isOverlay ? "grabbing" : "grab",
    opacity: isDragging && !isOverlay ? 0 : isBlocked ? 0.7 : 1,
    transform: CSS.Translate.toString(transform),
    transition: isOverlay
      ? undefined
      : "transform 150ms var(--ease-default), border-color 150ms, background 150ms, box-shadow 150ms, opacity 150ms",
    ...(isOverlay
      ? {
          opacity: 0.92,
          transform: "rotate(1.5deg)",
          boxShadow: "0 12px 24px rgba(0,0,0,0.35), 0 2px 6px rgba(0,0,0,0.2)",
        }
      : {}),
  };

  

  return (
    <div
      ref={setNodeRef}
      data-contact-id={contact.id}
      className="zf-contact-card"
      style={style}
      {...listeners}
      {...attributes}
      onClick={(e) => {
        if (isDragging) return;
        e.stopPropagation();
        onClick();
      }}
      onMouseEnter={(e) => {
        if (isOverlay || isSelected) return;
        e.currentTarget.style.transform = "translateY(-1px)";
        e.currentTarget.style.borderColor = "var(--border-strong)";
        e.currentTarget.style.background = "var(--bg-overlay)";
        e.currentTarget.style.boxShadow = "0 6px 16px rgba(0,0,0,0.18)";
      }}
      onMouseLeave={(e) => {
        if (isOverlay || isSelected) return;
        e.currentTarget.style.transform = "";
        e.currentTarget.style.borderColor = "var(--border)";
        e.currentTarget.style.background = "var(--bg-surface)";
        e.currentTarget.style.boxShadow = "";
      }}
    >
      {/* Badge não lidas (canto superior direito) */}
      {showBadge && (
        <div
          aria-label={t(unread === 1 ? "inbox.unreadOne" : "inbox.unreadMany", { n: unread })}
          style={{
            position: "absolute",
            top: 6,
            right: 6,
            minWidth: unread > 9 ? 24 : 18,
            height: 18,
            padding: unread > 9 ? "0 5px" : 0,
            borderRadius: "var(--radius-card)",
            background: "var(--brand-400, #3654FF)",
            color: "#fff",
            fontSize: 10,
            fontWeight: 700,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            border: "2px solid var(--bg-surface)",
            boxShadow: "0 2px 6px rgba(0,0,0,0.25)",
            animation: "zfBadgeIn 200ms cubic-bezier(.34,1.56,.64,1)",
            lineHeight: 1,
          }}
        >
          {unread > 99 ? "99+" : unread}
        </div>
      )}

      {/* Ícone ⋮ — aparece no hover */}
      {!isOverlay && (
        <button
          type="button"
          aria-label={t("inbox.contactOptions")}
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            const detail: CardMenuRequestDetail = {
              contact,
              anchor: { top: r.bottom + 4, left: r.right - 180 },
            };
            window.dispatchEvent(new CustomEvent("zf:card-menu", { detail }));
          }}
          className="zf-card-more"
          style={{
            position: "absolute",
            top: showBadge ? 30 : 6,
            right: 6,
            width: 22,
            height: 22,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            background: "var(--bg-surface)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius-control)",
            color: "var(--text-muted)",
            opacity: 0,
            transition: "opacity 100ms",
            cursor: "pointer",
            zIndex: 2,
          }}
        >
          <MoreVertical size={14} />
        </button>
      )}

      {/* Linha 1: avatar + nome */}
      <div className="flex items-center" style={{ gap: 8 }}>
        <ContactAvatar name={contact.name} avatarUrl={contact.avatar} size={32} channel={contact.channel} />
        <div
          className="flex-1 min-w-0 truncate"
          style={{
            fontSize: 14,
            fontWeight: 600,
            letterSpacing: "-0.01em",
            color: "var(--text-primary)",
          }}
        >
          {contact.name}
        </div>
        {isBlocked && (
          <Lock
            size={12}
            aria-label={t("inbox.contactBlocked")}
            style={{ color: "var(--danger, #EF4444)", flexShrink: 0 }}
          />
        )}
        {!showBadge && contact.priority === "urgent" && (
          <AlertTriangle size={13} style={{ color: "var(--danger)", flexShrink: 0 }} />
        )}
      </div>

      {/* Linha 2: telefone formatado */}
      <div
        className="font-mono"
        style={{ marginTop: 6, fontSize: 12, fontWeight: 400, color: "var(--text-muted)", opacity: 0.65 }}
      >
        {formatPhone(contact.phone, country)}
      </div>

      {/* Linha 3: preview da última mensagem */}
      <div
        className="truncate flex items-center"
        style={{
          marginTop: 8,
          gap: 4,
          fontSize: 13,
          fontWeight: 400,
          color: "var(--text-muted)",
          opacity: 0.8,
          lineHeight: 1.45,
        }}
      >
        {(() => {
          const preview = formatMessagePreview(contact.lastMessage, contact.lastDirection ?? null, locale);
          const Icon = preview.icon;
          return (
            <>
              {Icon && <Icon size={12} style={{ flexShrink: 0 }} />}
              <span className="truncate">{preview.label}</span>
            </>
          );
        })()}
      </div>

      {/* Linha 4: tempo relativo + tags */}
      <div
        className="flex items-center justify-between"
        style={{ marginTop: 10, gap: 6 }}
      >
        <div className="flex items-center min-w-0" style={{ gap: 4 }}>
          <LeadStatusChip contact={contact} />
          {contact.tags.slice(0, 2).map((tag) => (
            <span
              key={tag}
              className="truncate"
              style={{
                fontSize: 10,
                fontWeight: 500,
                padding: "2px 6px",
                borderRadius: "var(--radius-sm)",
                background: "var(--bg-overlay)",
                color: "var(--text-muted)",
                border: "1px solid var(--border)",
              }}
            >
              {tag}
            </span>
          ))}
        </div>
        <div
          style={{ fontSize: 11, fontWeight: 400, color: "var(--text-muted)", opacity: 0.5, flexShrink: 0 }}
        >
          {formatRelative(contact.lastMessageAt, locale)}
        </div>
      </div>

      {/* Badge de resgate de lead ativo */}
      {!isOverlay && attendance && (
        <CardAttendanceButtons contactId={contact.id} attendance={attendance} />
      )}

      {followup && (
        <div
          aria-label={t("inbox.followupAria", { attempt: followup.attempt, max: followup.max })}
          style={{
            marginTop: 8,
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            fontSize: 10,
            fontWeight: 600,
            padding: "2px 8px",
            borderRadius: "var(--radius-pill)",
            background: "color-mix(in oklab, var(--danger, #EF4444) 14%, transparent)",
            color: "var(--danger, #EF4444)",
            border: "1px solid color-mix(in oklab, var(--danger, #EF4444) 30%, transparent)",
          }}
        >
          <AlertTriangle size={11} />
          {t("inbox.followupBadge", { attempt: followup.attempt, max: followup.max })}
        </div>
      )}
    </div>
  );
}
