import * as React from "react";
import { Badge } from "@/components/ui/badge";
import type { SupportTicketMessageRow } from "@/features/support/support-ticket-row";
import type { SupportTicketAuthorType } from "@/lib/support-ticket-transitions";
import { useLocale } from "@/i18n/locale-provider";
import type { MessageKey } from "@/i18n";

const BUBBLE: Record<SupportTicketAuthorType, React.CSSProperties> = {
  usuario: {
    alignSelf: "flex-end",
    background: "color-mix(in oklab, var(--brand-400) 16%, var(--bg-surface))",
    border: "1px solid color-mix(in oklab, var(--brand-400) 30%, var(--border))",
  },
  ia: {
    alignSelf: "flex-start",
    background: "var(--bg-overlay)",
    border: "1px solid var(--border)",
  },
  agente: {
    alignSelf: "flex-start",
    background: "color-mix(in oklab, var(--info) 10%, var(--bg-surface))",
    border: "1px solid color-mix(in oklab, var(--info) 28%, var(--border))",
  },
  sistema: {
    alignSelf: "center",
    background: "transparent",
    border: "0",
  },
};

const AUTHOR_KEY: Record<SupportTicketAuthorType, MessageKey> = {
  usuario: "support.author.you",
  ia: "support.author.assistant",
  agente: "support.author.agent",
  sistema: "support.author.system",
};

export function TicketThread({
  messages,
  viewer,
}: {
  messages: SupportTicketMessageRow[];
  viewer: "user" | "admin";
}) {
  const { t, formatDate } = useLocale();
  if (!messages.length) {
    return (
      <p style={{ fontSize: 13, color: "var(--text-muted)", textAlign: "center", padding: 24 }}>
        {t("support.emptyThread")}
      </p>
    );
  }
  return (
    <div className="flex flex-col" style={{ gap: 10 }}>
      {messages.map((m) => {
        const isSystem = m.author_type === "sistema";
        const who =
          m.author_type === "usuario" && viewer === "admin"
            ? t("support.author.client")
            : t(AUTHOR_KEY[m.author_type]);
        return (
          <div
            key={m.id}
            style={{
              maxWidth: isSystem ? "100%" : "85%",
              padding: isSystem ? "4px 0" : "8px 12px",
              borderRadius: 12,
              ...BUBBLE[m.author_type],
            }}
          >
            {!isSystem && (
              <div className="flex items-center" style={{ gap: 6, marginBottom: 4 }}>
                <Badge variant={m.internal ? "warning" : "neutral"}>
                  {m.internal ? t("support.internalNote") : who}
                </Badge>
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  {formatDate(new Date(m.created_at))}
                </span>
              </div>
            )}
            <p
              style={{
                fontSize: isSystem ? 12 : 13,
                color: isSystem ? "var(--text-muted)" : "var(--text-primary)",
                whiteSpace: "pre-wrap",
                textAlign: isSystem ? "center" : "left",
                margin: 0,
              }}
            >
              {m.content}
            </p>
            {isSystem && (
              <p style={{ fontSize: 11, color: "var(--text-muted)", textAlign: "center", margin: "2px 0 0" }}>
                {formatDate(new Date(m.created_at))}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
