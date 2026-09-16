// Widget "Saúde dos Canais" no dashboard. Um card, uma leitura visual:
// quem tá conectado, quem tá desconectado, quem ainda não ligou.
//
// Mostra os canais mesmo quando `not_configured` — é convite discreto pra
// ligar, não motivo pra esconder. Mesma lógica das colunas do Kanban vazias.

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { WifiOff, Wifi, AlertTriangle, Clock, Plug } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import {
  getChannelHealth,
  type ChannelKey,
  type ChannelStatus,
} from "@/lib/channel-health.functions";
import type { MessageKey } from "@/i18n";
import { useLocale } from "@/i18n/locale-provider";

const STATUS_VARIANT: Record<ChannelStatus, BadgeVariant> = {
  connected: "success",
  disconnected: "danger",
  pending: "warning",
  error: "danger",
  not_configured: "neutral",
};

const STATUS_KEY: Record<ChannelStatus, MessageKey> = {
  connected: "channels.status.connected",
  disconnected: "channels.status.disconnected",
  pending: "channels.status.pending",
  error: "channels.status.error",
  not_configured: "channels.status.not_configured",
};

const CHANNEL_NAME_KEY: Record<ChannelKey, MessageKey> = {
  whatsapp_evolution: "channels.whatsappQr",
  whatsapp_cloud: "channels.whatsappOfficial",
  instagram: "channels.instagram",
  facebook: "channels.messenger",
};

function StatusIcon({ status }: { status: ChannelStatus }) {
  const size = 14;
  if (status === "connected") return <Wifi size={size} style={{ color: "#25C880" }} />;
  if (status === "pending") return <Clock size={size} style={{ color: "#F59E0B" }} />;
  if (status === "error") return <AlertTriangle size={size} style={{ color: "#EF4444" }} />;
  if (status === "not_configured") return <Plug size={size} style={{ color: "var(--text-muted)" }} />;
  return <WifiOff size={size} style={{ color: "#EF4444" }} />;
}

export function ChannelHealthCard() {
  const { t, formatRelative } = useLocale();
  const fetchFn = useServerFn(getChannelHealth);
  const q = useQuery({
    queryKey: ["channel-health"],
    queryFn: () => fetchFn(),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });

  const channels = q.data?.channels ?? [];
  const anyIssue = channels.some(
    (c) => c.status === "disconnected" || c.status === "error" || c.status === "pending",
  );

  return (
    <Card style={{ padding: 16 }}>
      <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
        <div className="flex items-center" style={{ gap: 8 }}>
          <span style={{ fontSize: 14, fontWeight: 600, letterSpacing: "-0.01em" }}>
            {t("channels.title")}
          </span>
          {anyIssue && <Badge variant="warning">{t("channels.attention")}</Badge>}
        </div>
        <Link
          to="/connections"
          style={{
            fontSize: 12,
            color: "var(--brand-400)",
            textDecoration: "none",
            fontWeight: 500,
          }}
        >
          {t("channels.manage")}
        </Link>
      </div>

      {q.isLoading ? (
        <div style={{ padding: 20, textAlign: "center", fontSize: 12, color: "var(--text-muted)" }}>
          {t("channels.loading")}
        </div>
      ) : q.isError ? (
        <div style={{ padding: 20, textAlign: "center", fontSize: 12, color: "var(--text-muted)" }}>
          {t("channels.loadError")}
        </div>
      ) : (
        <div className="flex flex-col" style={{ gap: 8 }}>
          {channels.map((c) => (
              <div
                key={c.channel}
                className="flex items-center"
                style={{
                  gap: 10,
                  padding: "8px 10px",
                  borderRadius: "var(--radius-control)",
                  background: "var(--bg-base)",
                  border: "1px solid var(--border)",
                }}
              >
                <StatusIcon status={c.status} />
                <div className="flex-1 min-w-0">
                  <div
                    className="flex items-center"
                    style={{ gap: 6, fontSize: 13, fontWeight: 500 }}
                  >
                    <span className="truncate">{t(CHANNEL_NAME_KEY[c.channel])}</span>
                    <Badge variant={STATUS_VARIANT[c.status]}>
                      {t(STATUS_KEY[c.status])}
                    </Badge>
                  </div>
                  <div
                    style={{
                      marginTop: 2,
                      fontSize: 11,
                      color: "var(--text-muted)",
                      display: "flex",
                      gap: 10,
                      flexWrap: "wrap",
                    }}
                  >
                    <span>
                      {t("channels.lastMsg")}: <strong>{formatRelative(c.lastInboundAt)}</strong>
                    </span>
                    <span>
                      {t("channels.last24h")}: <strong>{c.count24h}</strong>
                    </span>
                    {c.hint && <span title={c.hint}>· {c.hint}</span>}
                  </div>
                </div>
              </div>
          ))}
        </div>
      )}
    </Card>
  );
}
