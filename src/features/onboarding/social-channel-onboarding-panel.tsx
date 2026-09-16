import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getZernioConnectUrl, listZernioAccounts } from "@/lib/zernio.functions";
import { markOnboardingOAuthReturn } from "@/features/onboarding/onboarding-steps";
import { buttonPrimary } from "@/features/onboarding/onboarding-styles";
import { useLocale } from "@/i18n/locale-provider";

type SocialInboxPlatform = "instagram" | "facebook";

export function SocialChannelOnboardingPanel({ platform }: { platform: SocialInboxPlatform }) {
  const { t } = useLocale();
  const fetchZernio = useServerFn(listZernioAccounts);
  const doZernioConnect = useServerFn(getZernioConnectUrl);
  const copy =
    platform === "instagram"
      ? {
          title: t("onboarding.instagram"),
          blurb: t("onboarding.igDirectBlurb"),
          connect: t("onboarding.connectIg"),
          connectedLabel: t("connections.username"),
        }
      : {
          title: t("onboarding.messenger"),
          blurb: t("onboarding.messengerBlurb"),
          connect: t("onboarding.connectMessenger"),
          connectedLabel: t("connections.page"),
        };

  const zernioQ = useQuery({
    queryKey: ["zernio-accounts"],
    queryFn: () => fetchZernio({ data: undefined as never }),
    refetchOnWindowFocus: false,
  });

  const account = (zernioQ.data?.accounts ?? []).find(
    (a: { platform?: string }) => a.platform === platform,
  );
  const connected = account?.status === "connected";

  const connect = useMutation({
    mutationFn: () => {
      markOnboardingOAuthReturn();
      return doZernioConnect({ data: { platform } });
    },
    onSuccess: (r: { authUrl?: string }) => {
      if (r?.authUrl) window.location.href = r.authUrl;
      else toast.error(t("connections.cannotStart"));
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : t("onboarding.connectFail")),
  });

  return (
    <Card style={{ padding: 16 }}>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div style={{ fontSize: 14, fontWeight: 600 }}>{copy.title}</div>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>{copy.blurb}</div>
        </div>
        <Badge variant={connected ? "success" : "neutral"} withDot>
          {connected ? t("common.connected") : t("common.notConnected")}
        </Badge>
      </div>
      {connected ? (
        <div style={{ fontSize: 13, marginTop: 12 }}>
          {copy.connectedLabel}: <strong>{account?.username ?? t("onboarding.pageConnected")}</strong>
        </div>
      ) : (
        <button
          type="button"
          style={{ ...buttonPrimary, marginTop: 14 }}
          disabled={connect.isPending}
          onClick={() => connect.mutate()}
        >
          {connect.isPending ? <Loader2 size={14} className="animate-spin" /> : null}
          {copy.connect}
        </button>
      )}
    </Card>
  );
}
