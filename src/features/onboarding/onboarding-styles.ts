import type * as React from "react";

export const inputStyle: React.CSSProperties = {
  height: 36,
  padding: "0 10px",
  borderRadius: "var(--radius-control)",
  border: "1px solid var(--border)",
  background: "var(--bg-surface)",
  color: "var(--text-primary)",
  fontSize: 13,
  outline: "none",
  width: "100%",
};

export const textareaStyle: React.CSSProperties = {
  ...inputStyle,
  height: "auto",
  minHeight: 80,
  padding: "8px 10px",
  resize: "vertical",
  fontFamily: "inherit",
};

const buttonBase: React.CSSProperties = {
  minHeight: 36,
  padding: "8px 14px",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
  lineHeight: 1.2,
  borderRadius: "var(--radius-pill)",
  fontSize: 13,
  fontWeight: 500,
  cursor: "pointer",
};

export const buttonPrimary: React.CSSProperties = {
  ...buttonBase,
  background: "var(--brand-400)",
  color: "#fff",
  border: 0,
};

export const buttonSecondary: React.CSSProperties = {
  ...buttonBase,
  background: "transparent",
  color: "var(--text-primary)",
  border: "1px solid var(--border)",
};

export const buttonGhost: React.CSSProperties = {
  ...buttonBase,
  background: "transparent",
  color: "var(--text-muted)",
  border: 0,
};
