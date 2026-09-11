import * as React from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { Bell } from "lucide-react";
import { useSupportNotifier } from "@/hooks/use-support-notifier";

export function SupportNotifyBell() {
  const { unread, markRead, markAllRead } = useSupportNotifier();
  const [open, setOpen] = React.useState(false);
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const isAdmin = path.startsWith("/super-admin");
  const count = unread.length;

  return (
    <div style={{ position: "relative" }}>
      <button
        type="button"
        aria-label={count ? `${count} avisos de suporte` : "Avisos de suporte"}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center justify-center transition-colors"
        style={{
          width: 32,
          height: 32,
          borderRadius: "var(--radius-pill)",
          color: "var(--text-muted)",
          background: open ? "var(--bg-overlay)" : "transparent",
          position: "relative",
        }}
      >
        <Bell size={16} />
        {count > 0 && (
          <span
            style={{
              position: "absolute",
              top: 2,
              right: 2,
              minWidth: 14,
              height: 14,
              padding: count > 9 ? "0 3px" : 0,
              borderRadius: 999,
              background: "var(--brand-400)",
              color: "#fff",
              fontSize: 9,
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>
      {open && (
        <div
          style={{
            position: "absolute",
            right: 0,
            top: 36,
            width: 320,
            maxHeight: 360,
            overflowY: "auto",
            background: "var(--bg-surface)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius-card)",
            boxShadow: "0 8px 24px rgba(0,0,0,.12)",
            zIndex: 40,
            padding: 8,
          }}
        >
          <div className="flex items-center justify-between" style={{ padding: "4px 6px 8px" }}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>Suporte</span>
            {count > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                style={{
                  fontSize: 11,
                  color: "var(--brand-400)",
                  background: "none",
                  border: 0,
                  cursor: "pointer",
                }}
              >
                Marcar lidos
              </button>
            )}
          </div>
          {unread.length === 0 ? (
            <p style={{ fontSize: 12, color: "var(--text-muted)", padding: 8, margin: 0 }}>
              Nenhum aviso novo.
            </p>
          ) : (
            unread.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  void markRead(n.id);
                  setOpen(false);
                  if (!n.ticket_id) return;
                  if (isAdmin) {
                    navigate({
                      to: "/super-admin/suporte/$ticketId",
                      params: { ticketId: n.ticket_id },
                    });
                  } else {
                    navigate({
                      to: "/settings/suporte/$ticketId",
                      params: { ticketId: n.ticket_id },
                    });
                  }
                }}
                style={{
                  display: "block",
                  width: "100%",
                  textAlign: "left",
                  padding: "8px 6px",
                  border: 0,
                  borderRadius: 8,
                  background: "transparent",
                  cursor: "pointer",
                  color: "var(--text-primary)",
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 600 }}>{n.title}</div>
                {n.body && (
                  <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                    {n.body}
                  </div>
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
