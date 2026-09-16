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
import { useLocale } from "@/i18n/locale-provider";

export function WhatsAppAvisosPanel() {
  const { t } = useLocale();
  const qc = useQueryClient();
  const statusFn = useServerFn(getNativeMetaTemplateStatus);
  const submitFn = useServerFn(submitNativeMetaTemplates);
  const { data: profile } = useProfile();
  const businessName =
    (profile as { business_name?: string | null } | null | undefined)?.business_name?.trim() ||
    t("onboarding.yourCompany");

  const statusLabel = (status: string) => {
    if (status === "not_sent") return t("onboarding.statusNotSent");
    if (status === "pending") return t("connections.reviewing");
    if (status === "approved") return t("connections.metaApproved");
    if (status === "rejected") return t("connections.metaRejected");
    if (status === "paused") return t("connections.metaPaused");
    return status;
  };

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
      if (failed.length) notify.error(failed[0]?.error ?? t("connections.metaRefused"));
      else notify.success(t("connections.reviewSent"));
    } catch (e) {
      notify.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col" style={{ gap: 12 }}>
      <HintCallout>
        {allApproved ? t("onboarding.avisosApproved") : t("onboarding.avisosPending")}
      </HintCallout>
      {NATIVE_META_REQUIRED_KEYS.map((key) => {
        const meta = MESSAGE_DEFAULTS[key];
        const row = templates.find((tpl) => tpl.key === key);
        const text = row?.currentText?.trim() || meta.default;
        const preview = renderTemplate(text, { ...meta.preview, negocio: businessName });
        const status = row?.status ?? "not_sent";
        return (
          <Card key={key} style={{ padding: 14 }}>
            <div className="flex items-center justify-between" style={{ gap: 8 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{t("onboarding.reminderLabel")}</div>
              <Badge variant={status === "approved" ? "success" : status === "pending" ? "warning" : "neutral"}>
                {statusLabel(status)}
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
          {busy ? t("common.sending") : t("connections.askReminderReview")}
        </button>
      )}
    </div>
  );
}
