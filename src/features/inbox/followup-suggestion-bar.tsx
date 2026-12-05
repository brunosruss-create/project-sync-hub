import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { dismissFollowupSuggestionFn } from "@/lib/lead-followup.functions";
import { notify } from "@/lib/notify";
import { useLocale } from "@/i18n/locale-provider";

type Props = {
  contactId: string;
  contactName: string;
  /** Coloca o texto na caixa de mensagem para o atendente revisar e enviar. */
  onUse: (text: string) => void;
};

/**
 * Follow-up assistido: com atendente responsável, a IA não fala com o cliente
 * — ela deixa uma mensagem sugerida aqui. "Usar" joga na caixa de mensagem
 * (o atendente revisa e envia; o envio conta a tentativa no servidor).
 * "Descartar" encerra o follow-up. Some quando não há sugestão pendente ou
 * quando as colunas ainda não existem no banco.
 */
export function FollowupSuggestionBar({ contactId, contactName, onUse }: Props) {
  const { t } = useLocale();
  const qc = useQueryClient();
  const dismissFn = useServerFn(dismissFollowupSuggestionFn);
  const [busy, setBusy] = React.useState(false);
  const key = ["followup-suggestion", contactId];

  const q = useQuery({
    queryKey: key,
    enabled: !!contactId,
    staleTime: 15_000,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lead_followup_sequences")
        .select("id,suggestion_text,suggestion_status")
        .eq("contact_id", contactId)
        .eq("status", "active")
        .maybeSingle();
      // Coluna ausente (migration não aplicada) ou sem sequência: nada a mostrar.
      if (error || !data) return null;
      const row = data as { suggestion_text: string | null; suggestion_status: string | null };
      if (row.suggestion_status !== "pending" || !row.suggestion_text) return null;
      return row.suggestion_text;
    },
  });

  const text = q.data;
  if (!text) return null;

  const dismiss = async () => {
    setBusy(true);
    try {
      await dismissFn({ data: { contactId } });
      qc.setQueryData(key, null);
    } catch {
      notify.error(t("inbox.followupDismissFail"));
    } finally {
      setBusy(false);
    }
  };

  const pill: React.CSSProperties = {
    height: 26,
    padding: "0 10px",
    borderRadius: "var(--radius-pill)",
    fontSize: 11,
    fontWeight: 600,
    cursor: busy ? "wait" : "pointer",
  };

  return (
    <div
      style={{
        margin: "0 12px 8px",
        padding: "10px 12px",
        borderRadius: "var(--radius-card)",
        border: "1px solid color-mix(in oklab, var(--brand-400) 35%, var(--border))",
        background: "color-mix(in oklab, var(--brand-400) 7%, var(--bg-surface))",
        flexShrink: 0,
      }}
    >
      <div className="flex items-center" style={{ gap: 6, marginBottom: 4 }}>
        <Sparkles size={13} style={{ color: "var(--brand-400)", flexShrink: 0 }} />
        <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary)" }}>
          {t("inbox.followupSuggestionTitle")}
        </span>
        <span className="truncate" style={{ fontSize: 11, color: "var(--text-muted)" }}>
          · {t("inbox.followupSuggestionHint", { name: contactName })}
        </span>
      </div>
      <p
        style={{
          fontSize: 12,
          color: "var(--text-secondary)",
          whiteSpace: "pre-wrap",
          maxHeight: 72,
          overflowY: "auto",
          margin: "0 0 8px",
        }}
      >
        {text}
      </p>
      <div className="flex items-center justify-end" style={{ gap: 6 }}>
        <button
          type="button"
          disabled={busy}
          onClick={() => void dismiss()}
          style={{
            ...pill,
            border: "1px solid var(--border)",
            background: "transparent",
            color: "var(--text-secondary)",
          }}
        >
          {t("inbox.followupDismiss")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onUse(text)}
          style={{
            ...pill,
            border: "1px solid var(--brand-400)",
            background: "var(--brand-400)",
            color: "#fff",
          }}
        >
          {t("inbox.followupUse")}
        </button>
      </div>
    </div>
  );
}
