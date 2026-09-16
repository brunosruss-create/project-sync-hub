import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { HintCallout } from "@/components/field-hint";
import {
  connectInstance,
  getInstance,
  refreshInstanceStatus,
} from "@/lib/evolution.functions";
import { getZernioConnectUrl, listZernioAccounts } from "@/lib/zernio.functions";
import { markOnboardingOAuthReturn } from "@/features/onboarding/onboarding-steps";
import { buttonPrimary, buttonSecondary } from "@/features/onboarding/onboarding-styles";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import { useLocale } from "@/i18n/locale-provider";

export function WhatsAppOnboardingPanel() {
  const { t } = useLocale();
  const qc = useQueryClient();
  const { caps, isLoading: planLoading } = useWorkspacePlan();
  const showQr = !planLoading && caps.chat_whatsapp_qr;
  const fetchInstance = useServerFn(getInstance);
  const doConnect = useServerFn(connectInstance);
  const doRefresh = useServerFn(refreshInstanceStatus);
  const fetchZernio = useServerFn(listZernioAccounts);
  const doZernioConnect = useServerFn(getZernioConnectUrl);

  const { data, isLoading } = useQuery({
    queryKey: ["whatsapp-instance"],
    queryFn: () => fetchInstance({ data: undefined as never }),
    refetchOnWindowFocus: false,
  });
  const zernioQ = useQuery({
    queryKey: ["zernio-accounts"],
    queryFn: () => fetchZernio({ data: undefined as never }),
    refetchOnWindowFocus: false,
  });

  const instance = data?.instance ?? null;
  const status = (instance?.status as string) ?? "disconnected";
  const waCloud = (zernioQ.data?.accounts ?? []).find((a: { platform?: string }) => a.platform === "whatsapp");
  const cloudConnected = waCloud?.status === "connected";
  const qrConnected = status === "connected";

  const [now, setNow] = React.useState(Date.now());
  const [clockOffset, setClockOffset] = React.useState(0);
  const expiresAt = instance?.qr_expires_at ? new Date(instance.qr_expires_at).getTime() : 0;
  const secondsLeft =
    status === "pending" && expiresAt
      ? Math.max(0, Math.ceil((expiresAt - (now + clockOffset)) / 1000))
      : null;

  React.useEffect(() => {
    if (typeof data?.serverTime === "number") setClockOffset(data.serverTime - Date.now());
  }, [data?.serverTime]);

  React.useEffect(() => {
    if (status !== "pending") return;
    const id = setInterval(async () => {
      try {
        await doRefresh({ data: undefined as never });
        qc.invalidateQueries({ queryKey: ["whatsapp-instance"] });
      } catch {
        /* polling */
      }
    }, 3000);
    return () => clearInterval(id);
  }, [status, doRefresh, qc]);

  React.useEffect(() => {
    if (status !== "pending") return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [status]);

  const connectQr = useMutation({
    mutationFn: () => doConnect({ data: undefined as never }),
    onSuccess: (result) => {
      if (typeof result?.serverTime === "number") setClockOffset(result.serverTime - Date.now());
      toast.success(t("onboarding.waScanToast"));
      qc.invalidateQueries({ queryKey: ["whatsapp-instance"] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : t("onboarding.waQrFail")),
  });

  const refreshQr = useMutation({
    mutationFn: () => doRefresh({ data: { forceQrRefresh: true } }),
    onSuccess: () => {
      toast.success(t("connections.newQr"));
      qc.invalidateQueries({ queryKey: ["whatsapp-instance"] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : t("connections.newQrFail")),
  });

  const connectCloud = useMutation({
    mutationFn: () => {
      markOnboardingOAuthReturn();
      return doZernioConnect({ data: { platform: "whatsapp" as const } });
    },
    onSuccess: (r: { authUrl?: string }) => {
      if (r?.authUrl) window.location.href = r.authUrl;
      else toast.error(t("onboarding.waOfficialStartFail"));
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : t("onboarding.connectFail")),
  });

  return (
    <div className="flex flex-col" style={{ gap: 12 }}>
      <HintCallout variant="warning">
        <strong>{t("onboarding.waOneNumberLead")}</strong> {t("onboarding.waOneNumberOfficial")}
        {showQr ? t("onboarding.waOneNumberQr") : null}
      </HintCallout>

      <div className={`grid gap-3 ${showQr ? "md:grid-cols-2" : ""}`}>
      <Card style={{ padding: 16 }}>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>{t("onboarding.waOfficialTitle")}</div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
              {t("onboarding.waOfficialBlurb")}
            </div>
          </div>
          <Badge variant={cloudConnected ? "success" : "neutral"} withDot>
            {cloudConnected ? t("common.connected") : t("common.notConnected")}
          </Badge>
        </div>
        {cloudConnected ? (
          <div style={{ fontSize: 13, marginTop: 12, lineHeight: 1.5 }}>
            {t("connections.number")}: <strong>{waCloud?.username ?? t("onboarding.pageConnected")}</strong>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 6 }}>
              {t("onboarding.waCloudHistory")}
            </div>
          </div>
        ) : (
          <button
            type="button"
            style={{ ...buttonPrimary, marginTop: 14 }}
            disabled={connectCloud.isPending}
            onClick={() => connectCloud.mutate()}
          >
            {connectCloud.isPending ? <Loader2 size={14} className="animate-spin" /> : null}
            {t("onboarding.waConnectOfficial")}
          </button>
        )}
      </Card>

      {showQr ? (
      <Card style={{ padding: 16 }}>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>{t("onboarding.waQrTitle")}</div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
              {t("onboarding.waQrBlurb")}
            </div>
          </div>
          <Badge
            variant={qrConnected ? "success" : status === "pending" ? "warning" : "neutral"}
            withDot
          >
            {qrConnected
              ? t("common.connected")
              : status === "pending"
                ? t("connections.waitingQr")
                : t("common.notConnected")}
          </Badge>
        </div>

        {isLoading ? (
          <div style={{ padding: 24, color: "var(--text-muted)", fontSize: 13 }}>{t("common.loading")}</div>
        ) : qrConnected ? (
          <div style={{ fontSize: 13, marginTop: 12, lineHeight: 1.5 }}>
            {instance?.phone_number ?? instance?.profile_name ?? t("connections.waConnected")}
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 6 }}>
              {t("onboarding.waQrConnectedHint")}
            </div>
          </div>
        ) : status === "pending" && instance?.qr_code ? (
          <div className="flex flex-col items-center" style={{ gap: 10, marginTop: 16 }}>
            <img
              src={instance.qr_code}
              alt={t("connections.qrAlt")}
              width={200}
              height={200}
              style={{
                borderRadius: "var(--radius-modal)",
                background: "#fff",
                padding: 8,
              }}
            />
            <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {secondsLeft !== null && secondsLeft > 0
                ? t("onboarding.waQrExpires", { n: secondsLeft })
                : t("connections.renewingQr")}
            </p>
            <button
              type="button"
              style={buttonSecondary}
              disabled={refreshQr.isPending}
              onClick={() => refreshQr.mutate()}
            >
              {refreshQr.isPending ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              {t("onboarding.waNewQr")}
            </button>
          </div>
        ) : (
          <button
            type="button"
            style={{ ...buttonSecondary, marginTop: 14 }}
            disabled={connectQr.isPending}
            onClick={() => connectQr.mutate()}
          >
            {connectQr.isPending ? <Loader2 size={14} className="animate-spin" /> : null}
            {t("onboarding.waGenerateQr")}
          </button>
        )}
      </Card>
      ) : null}
      </div>
    </div>
  );
}
