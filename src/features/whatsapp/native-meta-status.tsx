import { Badge } from "@/components/ui/badge";
import type { NativeMetaTemplateUi } from "@/lib/meta-native-templates.functions";

/**
 * Status de um aviso automático na Meta + ação de pedir análise.
 * Compartilhado entre Configurações → Mensagens e a aba Modelos do
 * gerenciador do WhatsApp Oficial, para as duas telas nunca divergirem.
 */
export function NativeMetaStatus({
  cloud,
  busy,
  onSubmit,
}: {
  cloud: NativeMetaTemplateUi;
  busy: boolean;
  onSubmit: () => void;
}) {
  const needsResend = cloud.sourceChanged && cloud.status !== "not_sent";
  const label =
    cloud.status === "pending" && !needsResend
      ? "Em análise"
      : cloud.status === "approved" && !needsResend
        ? "Aprovado — já envia"
        : cloud.status === "rejected"
          ? "Recusado"
          : cloud.status === "paused"
            ? "Pausado"
            : cloud.status === "not_sent"
              ? null
              : "Texto novo";
  const action =
    cloud.status === "pending" && !needsResend
      ? null
      : cloud.status === "approved" && !needsResend
        ? null
        : needsResend
          ? "Pedir de novo"
          : cloud.status === "rejected" || cloud.status === "paused"
            ? "Pedir de novo"
            : "Pedir análise";
  const badgeVariant =
    cloud.status === "approved" && !needsResend
      ? "success"
      : cloud.status === "pending" && !needsResend
        ? "warning"
        : cloud.status === "rejected"
          ? "danger"
          : "neutral";

  return (
    <div className="flex flex-col" style={{ gap: 6, marginBottom: 12 }}>
      <div className="flex flex-wrap items-center" style={{ gap: 8 }}>
        {label && (
          <Badge variant={badgeVariant as "success" | "warning" | "danger" | "neutral"}>
            {label}
          </Badge>
        )}
        {action && (
          <button
            type="button"
            disabled={busy}
            onClick={onSubmit}
            style={{
              height: 28,
              padding: "0 10px",
              borderRadius: "var(--radius-pill)",
              border: "1px solid var(--border-strong)",
              background: "var(--bg-surface)",
              color: "var(--text-primary)",
              fontSize: 12,
              fontWeight: 500,
              cursor: busy ? "not-allowed" : "pointer",
            }}
          >
            {busy ? "Enviando…" : action}
          </button>
        )}
      </div>
      {cloud.status === "rejected" && cloud.rejectionReason && (
        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{cloud.rejectionReason}</div>
      )}
    </div>
  );
}
