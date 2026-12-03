import * as React from "react";
import { ManagerOnly } from "@/components/manager-only";
import { PaintMode } from "@/features/seat-lab/paint-mode";
import { AiStitchLab } from "@/features/seat-lab/seat-lab-page";

/** Laboratório do simulador (tela de TESTE): pintar partes (padrão) ou costura por IA. */
export function SeatLabPage() {
  const [mode, setMode] = React.useState<"paint" | "ai">("paint");
  const tab = (on: boolean): React.CSSProperties => ({
    font: "inherit",
    fontSize: 13,
    fontWeight: 600,
    padding: "8px 14px",
    cursor: "pointer",
    background: "transparent",
    color: on ? "var(--text-primary)" : "var(--text-muted)",
    border: "none",
    borderBottom: `2px solid ${on ? "var(--brand-400)" : "transparent"}`,
  });
  return (
    <ManagerOnly>
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 600, margin: 0 }}>
          Laboratório: prévia do interior
        </h1>
        <div
          className="flex"
          style={{ gap: 4, margin: "10px 0 14px", borderBottom: "1px solid var(--border)" }}
        >
          <button type="button" style={tab(mode === "paint")} onClick={() => setMode("paint")}>
            Pintar partes (desenho original)
          </button>
          <button type="button" style={tab(mode === "ai")} onClick={() => setMode("ai")}>
            Costura programada (IA)
          </button>
        </div>
        {/* os dois modos ficam montados para não perder o trabalho ao trocar de aba */}
        <div style={{ display: mode === "paint" ? "block" : "none" }}>
          <PaintMode />
        </div>
        <div style={{ display: mode === "ai" ? "block" : "none" }}>
          <AiStitchLab />
        </div>
      </div>
    </ManagerOnly>
  );
}
