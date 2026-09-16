import type { CSSProperties } from "react";
import "@/features/marketing/conversation-hint.css";
import { useLocale } from "@/i18n/locale-provider";

const popStyle: CSSProperties = {
  position: "absolute",
  left: 0,
  top: "calc(100% + 8px)",
  zIndex: 40,
  width: "min(320px, calc(100vw - 32px))",
  padding: "10px 12px",
  borderRadius: 10,
  border: "1px solid var(--border, rgba(255,255,255,0.12))",
  background: "var(--bg-surface, #121827)",
  color: "var(--text-primary, #f7f8fb)",
  boxShadow: "0 10px 28px rgba(0,0,0,0.28)",
  fontSize: 13,
  fontWeight: 400,
  lineHeight: 1.5,
  textAlign: "left",
  textTransform: "none",
  letterSpacing: 0,
};

export function ConversationHint({ text }: { text: string }) {
  const { t } = useLocale();
  return (
    <details
      className="mkt-conversation-hint"
      style={{
        position: "relative",
        display: "inline-block",
        marginLeft: 6,
        verticalAlign: "middle",
      }}
    >
      <summary
        aria-label={t("marketing.whatIsConversation")}
        style={{
          width: 16,
          height: 16,
          padding: 0,
          borderRadius: 99,
          border: "1px solid currentColor",
          background: "transparent",
          color: "inherit",
          opacity: 0.7,
          fontSize: 11,
          fontWeight: 700,
          lineHeight: "14px",
          textAlign: "center",
          listStyle: "none",
          cursor: "help",
        }}
      >
        ?
      </summary>
      <p role="tooltip" style={popStyle}>
        {text}
      </p>
    </details>
  );
}
