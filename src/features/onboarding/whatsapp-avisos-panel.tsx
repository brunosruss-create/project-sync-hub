import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { HintCallout } from "@/components/field-hint";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { notify } from "@/lib/notify";
import { MESSAGE_DEFAULTS } from "@/lib/message-defaults";
import { NATIVE_META_REQUIRED_KEYS, nativeMetaRequiredApproved, nativeMetaRequiredNeedsSubmit } from "@/lib/meta-automation-template";
import {
  getNativeMetaTemplateStatus,
  submitNativeMetaTemplates,
} from "@/lib/meta-native-templates.functions";
import { renderTemplate } from "@/lib/message-templates";
import { useProfile } from "@/hooks/use-profile";
import { buttonPrimary } from "@/features/onboarding/onboarding-styles";

const STATUS_LABEL: Record<string, string> = {
  not_sent: "Ainda não enviado",
  pending: "Em análise",
  approved: "Aprovado",
  rejected: "Recusado",
  paused: "Pausado",
};

export function WhatsAppAvisosPanel() {
  const qc = useQueryClient();
  const statusFn = useServerFn(getNativeMetaTemplateStatus);
  const submitFn = useServerFn(submitNativeMetaTemplates);
  const { data: profile } = useProfile();
  const businessName =
    (profile as { business_name?: string | null } | null | undefined)?.business_name?.trim() ||
    "Sua Empresa";

  const q = useQuery({
    queryKey: ["native-meta-templates"],
    queryFn: () => statusFn(),
  });
  const [busy, setBusy] = React.useState(false);

  const templates = q.data?.templates ?? [];
  const needsSubmit = nativeMetaRequiredNeedsSubmit(templates);
  const allApproved = nativeMetaRequiredApproved(templates);

  const submit = async () => {
    setBusy(true);
    try {
      const r = await submitFn({ data: {} });
      const failed = (r.results ?? []).filter((x) => !x.ok);
      await qc.invalidateQueries({ queryKey: ["native-meta-templates"] });
      if (failed.length) notify.error(failed[0]?.error ?? "A Meta recusou um dos textos.");
      else notify.success("Pedido enviado. A análise costuma levar algumas horas.");
    } catch (e) {
      notify.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col" style={{ gap: 12 }}>
      <HintCallout>
        {allApproved
          ? "A Meta já aprovou o lembrete. Ele sai mesmo quando o cliente não falou recentemente."
          : "O lembrete (horas antes do horário) só sai fora do chat depois da Meta aprovar. Confirmação na conversa da IA não precisa disso. Você pode pular e pedir depois em Integrações → Gerenciar."}
      </HintCallout>
      {NATIVE_META_REQUIRED_KEYS.map((key) => {
        const meta = MESSAGE_DEFAULTS[key];
        const row = templates.find((t) => t.key === key);
        const text = row?.currentText?.trim() || meta.default;
        const preview = renderTemplate(text, { ...meta.preview, negocio: businessName });
        const status = row?.status ?? "not_sent";
        return (
          <Card key={key} style={{ padding: 14 }}>
            <div className="flex items-center justify-between" style={{ gap: 8 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{meta.label}</div>
              <Badge variant={status === "approved" ? "success" : status === "pending" ? "warning" : "neutral"}>
                {STATUS_LABEL[status] ?? status}
              </Badge>
            </div>
            <p
              style={{
                fontSize: 13,
                color: "var(--text-muted)",
                marginTop: 8,
                whiteSpace: "pre-wrap",
              }}
            >
              {preview.length > 180 ? `${preview.slice(0, 180)}…` : preview}
            </p>
          </Card>
        );
      })}
      {needsSubmit && (
        <button type="button" style={buttonPrimary} disabled={busy} onClick={() => void submit()}>
          {busy ? "Enviando…" : "Pedir análise do lembrete"}
        </button>
      )}
    </div>
  );
}
