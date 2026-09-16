import * as React from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus, Loader2, AlertTriangle, Instagram, Facebook, Youtube, Music2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ManagerOnly } from "@/components/manager-only";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import { useIsSuperAdmin } from "@/hooks/use-is-super-admin";
import {
  getInstance,
  connectInstance,
  disconnectInstance,
} from "@/lib/evolution.functions";
import {
  getZernioConnectUrl,
  listZernioAccounts,
  disconnectZernioAccount,
} from "@/lib/zernio.functions";
import {
  listSocialAccounts,
  getSocialConnectUrl,
  disconnectSocialAccount,
} from "@/lib/social-publishing.functions";
import { type SocialPlatform } from "@/lib/social-post-validation";
import { Modal } from "@/components/ui/modal";
import { WhatsAppCloudPanel } from "@/features/whatsapp/whatsapp-cloud-panel";
import {
  EvolutionPendingQr,
  EvolutionQrConfigureBody,
} from "@/features/whatsapp/evolution-qr-configure";
import { getNativeMetaTemplateStatus } from "@/lib/meta-native-templates.functions";
import { nativeMetaRequiredNeedsSubmit } from "@/lib/meta-automation-template";
import { useLocale } from "@/i18n/locale-provider";
import { localeToBcp47, parseUiLocale } from "@/i18n";

export const Route = createFileRoute("/_authenticated/connections")({
  component: () => (
    <ManagerOnly>
      <ConnectionsPage />
    </ManagerOnly>
  ),
});

type ChannelDef = {
  id: string;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  badge?: "official" | "qr";
  status: string;
  meta?: Array<{ label: string; value: string }>;
  onConnect: () => void;
  onDisconnect: () => void;
  loading: boolean;
  gated?: boolean;
  gateHint?: string;
  shortcuts?: Array<{ label: string; to: string; search?: Record<string, string> }>;
  onConfigure?: () => void;
  configureLabel?: string;
  hint?: string;
};

function ChannelCard({ ch }: { ch: ChannelDef }) {
  const { t } = useLocale();
  const isConnected = ch.status === "connected";
  return (
    <Card style={{ padding: 20, display: "flex", flexDirection: "column", minWidth: 0, overflow: "hidden" }}>
      <div className="flex items-center min-w-0" style={{ gap: 12, marginBottom: 14 }}>
        <div
          className="flex items-center justify-center"
          style={{
            width: 40,
            height: 40,
            flexShrink: 0,
            borderRadius: "var(--radius-pill)",
            background: "var(--bg-overlay)",
          }}
        >
          {ch.icon}
        </div>
        <div className="min-w-0">
          <div className="flex items-center min-w-0" style={{ gap: 6 }}>
            <span className="truncate" style={{ fontSize: 14, fontWeight: 600 }}>{ch.title}</span>
            {ch.badge === "official" && (
              <span style={{ fontSize: 9, fontWeight: 700, padding: "1px 5px", borderRadius: "var(--radius-pill)", background: "color-mix(in oklab, var(--success) 14%, transparent)", color: "var(--success)", flexShrink: 0 }}>
                {t("common.official")}
              </span>
            )}
            {ch.badge === "qr" && (
              <span style={{ fontSize: 9, fontWeight: 700, padding: "1px 5px", borderRadius: "var(--radius-pill)", background: "color-mix(in oklab, var(--warning) 14%, transparent)", color: "#B45309", flexShrink: 0 }}>
                {t("common.qr")}
              </span>
            )}
          </div>
          <div className="truncate" style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 1 }}>
            {ch.subtitle}
          </div>
        </div>
      </div>
      {ch.hint && (
        <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 10, lineHeight: 1.4 }}>
          {ch.hint}
        </div>
      )}

      {isConnected && ch.meta && (
        <div className="flex flex-wrap" style={{ gap: 12, marginBottom: 12 }}>
          {ch.meta.map((m) => (
            <div key={m.label}>
              <div style={{ fontSize: 10, color: "var(--text-muted)" }}>{m.label}</div>
              <div style={{ fontSize: 12, fontWeight: 500 }}>{m.value}</div>
            </div>
          ))}
        </div>
      )}

      {isConnected && ch.shortcuts && ch.shortcuts.length > 0 && (
        <div className="flex flex-wrap" style={{ gap: 6, marginBottom: 10 }}>
          {ch.shortcuts.map((s) => (
            <Link
              key={`${s.label}-${s.to}`}
              to={s.to as any}
              search={s.search as any}
              style={{
                fontSize: 12,
                color: "var(--brand-400)",
                textDecoration: "none",
              }}
            >
              {s.label}
            </Link>
          ))}
        </div>
      )}

      {isConnected ? (
        <div className="flex flex-wrap items-center justify-between min-w-0" style={{ marginTop: "auto", paddingTop: 8, gap: 8 }}>
          <Badge variant="success" withDot>{t("common.connected")}</Badge>
          <div className="flex flex-wrap items-center" style={{ gap: 8 }}>
            {ch.onConfigure && (
              <button
                type="button"
                onClick={ch.onConfigure}
                style={{
                  height: 28,
                  padding: "0 10px",
                  borderRadius: "var(--radius-pill)",
                  border: "1px solid var(--border-strong)",
                  background: "var(--bg-surface)",
                  color: "var(--text-primary)",
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {ch.configureLabel ?? t("common.configure")}
              </button>
            )}
            <button
              type="button"
              onClick={ch.onDisconnect}
              style={{
                height: 28,
                padding: "0 10px",
                borderRadius: "var(--radius-pill)",
                border: "1px solid color-mix(in oklab, #EF4444 40%, var(--border))",
                background: "transparent",
                color: "#EF4444",
                fontSize: 12,
                fontWeight: 500,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {t("common.disconnect")}
            </button>
          </div>
        </div>
      ) : ch.gated ? (
        <div
          style={{
            marginTop: "auto",
            paddingTop: 8,
            fontSize: 12,
            color: "var(--text-muted)",
          }}
        >
          {ch.gateHint ?? t("connections.planUnavailable")}
        </div>
      ) : (
        <button
          type="button"
          onClick={ch.onConnect}
          disabled={ch.loading}
          className="inline-flex items-center"
          style={{
            gap: 6,
            width: "100%",
            height: 36,
            justifyContent: "center",
            borderRadius: "var(--radius-pill)",
            border: "1px solid var(--border-strong)",
            background: "var(--bg-surface)",
            color: "var(--text-primary)",
            fontSize: 13,
            fontWeight: 500,
            cursor: "pointer",
            marginTop: "auto",
            paddingTop: 0,
          }}
        >
          {ch.loading ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
          {t("common.connect")}
        </button>
      )}

      {ch.badge === "qr" && isConnected && (
        <div
          className="flex items-start min-w-0"
          style={{
            gap: 8,
            marginTop: 12,
            padding: "8px 10px",
            borderRadius: "var(--radius-control)",
            background: "color-mix(in oklab, var(--warning) 8%, transparent)",
            border: "1px solid color-mix(in oklab, var(--warning) 25%, transparent)",
          }}
        >
          <AlertTriangle size={13} style={{ color: "#B45309", flexShrink: 0, marginTop: 1 }} />
          <div className="min-w-0" style={{ fontSize: 11, color: "#92400E", lineHeight: 1.4, overflowWrap: "anywhere" }}>
            {t("connections.qrDisclaimerLead")}
            <strong>{t("connections.qrDisclaimerStrong")}</strong>
            {t("connections.qrDisclaimerTail")}
          </div>
        </div>
      )}
    </Card>
  );
}

function ChannelGrid({ channels }: { channels: ChannelDef[] }) {
  return (
    <div
      className="grid"
      style={{
        gridTemplateColumns: "repeat(auto-fill, minmax(min(300px, 100%), 1fr))",
        gap: 12,
        alignItems: "stretch",
      }}
    >
      {channels.map((ch) => (
        <ChannelCard key={ch.id} ch={ch} />
      ))}
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
      {children}
    </div>
  );
}

function ConnectionsPage() {
  const { t, locale } = useLocale();
  const dateLoc = localeToBcp47(parseUiLocale(locale));
  const dash = t("common.emptyDash");
  const fmtAt = (iso?: string | null) =>
    iso ? new Date(iso).toLocaleString(dateLoc) : dash;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { caps, data: planData } = useWorkspacePlan();
  const { isSuperAdmin } = useIsSuperAdmin();
  const goUpgrade = (need: "chat_instagram" | "chat_messenger" | "publish_social") => {
    if (isSuperAdmin) return;
    void navigate({ to: "/settings/plano", search: { need } });
  };
  const fetchInstance = useServerFn(getInstance);
  const doConnect = useServerFn(connectInstance);
  const doDisconnect = useServerFn(disconnectInstance);
  const fetchZernioAccounts = useServerFn(listZernioAccounts);
  const doZernioConnect = useServerFn(getZernioConnectUrl);
  const doZernioDisconnect = useServerFn(disconnectZernioAccount);
  const fetchSocial = useServerFn(listSocialAccounts);
  const doSocialConnect = useServerFn(getSocialConnectUrl);
  const doSocialDisconnect = useServerFn(disconnectSocialAccount);

  const { data: evoData } = useQuery({
    queryKey: ["whatsapp-instance"],
    queryFn: () => fetchInstance({ data: undefined as never }),
    refetchOnWindowFocus: false,
  });

  const { data: zernioData } = useQuery({
    queryKey: ["zernio-accounts"],
    queryFn: () => fetchZernioAccounts({ data: undefined as never }),
    refetchOnWindowFocus: false,
  });

  const { data: socialData } = useQuery({
    queryKey: ["social-accounts"],
    queryFn: () => fetchSocial(),
    refetchOnWindowFocus: false,
  });

  const instance = evoData?.instance ?? null;
  const evoStatus = (instance?.status as string) ?? "disconnected";
  const zernioAccounts: any[] = zernioData?.accounts ?? [];
  const socialAccounts: any[] = socialData?.accounts ?? [];
  const waCloud = zernioAccounts.find((a) => a.platform === "whatsapp");
  const metaStatusFn = useServerFn(getNativeMetaTemplateStatus);
  const { data: nativeMeta } = useQuery({
    queryKey: ["native-meta-templates"],
    queryFn: () => metaStatusFn(),
    enabled: waCloud?.status === "connected",
    refetchOnWindowFocus: false,
  });
  const metaNeedsSubmit = nativeMetaRequiredNeedsSubmit(nativeMeta?.templates ?? []);
  const igDm = zernioAccounts.find((a) => a.platform === "instagram");
  const fbMs = zernioAccounts.find((a) => a.platform === "facebook");
  const socialOf = (platform: SocialPlatform) =>
    socialAccounts.find((a) => a.platform === platform && a.status === "connected");
  const igSocial = socialOf("instagram");
  const fbSocial = socialOf("facebook");
  const ttAcc = socialOf("tiktok");
  const ytAcc = socialOf("youtube");
  const igConnected = igDm?.status === "connected" || !!igSocial;
  const fbConnected = fbMs?.status === "connected" || !!fbSocial;

  const [configureQr, setConfigureQr] = React.useState(false);
  const [configureCloud, setConfigureCloud] = React.useState(false);
  const [showPendingQr, setShowPendingQr] = React.useState(false);
  const [confirmDcZernio, setConfirmDcZernio] = React.useState<"whatsapp" | "instagram" | "facebook" | null>(null);
  const [confirmDcSocial, setConfirmDcSocial] = React.useState<string | null>(null);
  const [loadingZernio, setLoadingZernio] = React.useState<string | null>(null);
  const [loadingSocial, setLoadingSocial] = React.useState<string | null>(null);

  // Reset do loading quando a página volta ao foco. Cobre o caso do usuário
  // clicar Conectar (que dispara redirect via window.location) e cancelar o
  // OAuth — o browser restaura a página do bfcache mantendo o estado antigo,
  // deixando o botão eternamente em spinner. pageshow dispara tanto no load
  // normal quanto na restauração do cache.
  React.useEffect(() => {
    const reset = () => {
      setLoadingZernio(null);
      setLoadingSocial(null);
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  const invalidateChannels = () => {
    qc.invalidateQueries({ queryKey: ["zernio-accounts"] });
    qc.invalidateQueries({ queryKey: ["social-accounts"] });
  };

  React.useEffect(() => {
    if (evoStatus === "pending") setShowPendingQr(true);
    if (evoStatus === "connected") setShowPendingQr(false);
  }, [evoStatus]);

  const [confirmDcEvo, setConfirmDcEvo] = React.useState(false);

  const connectEvo = useMutation({
    mutationFn: () => doConnect({ data: undefined as never }),
    onSuccess: () => {
      toast.success(t("connections.scanQr"));
      qc.invalidateQueries({ queryKey: ["whatsapp-instance"] });
    },
    onError: (e: any) => toast.error(e?.message ?? t("common.fail")),
  });

  const disconnectEvo = useMutation({
    mutationFn: () => doDisconnect({ data: undefined as never }),
    onSuccess: () => {
      toast.success(t("connections.qrDisconnected"));
      setConfirmDcEvo(false);
      qc.invalidateQueries({ queryKey: ["whatsapp-instance"] });
    },
    onError: (e: any) => toast.error(e?.message ?? t("common.fail")),
  });

  const connectZernio = useMutation({
    mutationFn: (platform: "whatsapp" | "instagram" | "facebook") => {
      setLoadingZernio(platform);
      return doZernioConnect({ data: { platform } });
    },
    onSuccess: (r: any) => {
      if (r?.authUrl) window.location.href = r.authUrl;
      else { toast.error(t("connections.cannotStart")); setLoadingZernio(null); }
    },
    onError: (e: any) => { toast.error(e?.message ?? t("common.fail")); setLoadingZernio(null); },
  });

  const disconnectZernio = useMutation({
    mutationFn: async (platform: "whatsapp" | "instagram" | "facebook") => {
      await doZernioDisconnect({ data: { platform } });
      if (platform === "instagram" || platform === "facebook") {
        const paired = socialAccounts.find(
          (a) => a.platform === platform && a.status === "connected",
        );
        if (paired?.id) {
          await doSocialDisconnect({ data: { connectionId: paired.id } });
        }
      }
    },
    onSuccess: () => {
      toast.success(t("connections.channelDisconnected"));
      setConfirmDcZernio(null);
      invalidateChannels();
    },
    onError: (e: any) => toast.error(e?.message ?? t("common.fail")),
  });

  const connectSocial = useMutation({
    mutationFn: (platform: "tiktok" | "youtube") => {
      setLoadingSocial(platform);
      return doSocialConnect({ data: { platform } });
    },
    onSuccess: (r: any) => {
      if (r?.authUrl) window.location.href = r.authUrl;
      else { toast.error(t("connections.cannotStart")); setLoadingSocial(null); }
    },
    onError: (e: any) => { toast.error(e?.message ?? t("common.fail")); setLoadingSocial(null); },
  });

  const disconnectSocial = useMutation({
    mutationFn: (id: string) => doSocialDisconnect({ data: { connectionId: id } }),
    onSuccess: () => {
      toast.success(t("connections.accountDisconnected"));
      setConfirmDcSocial(null);
      invalidateChannels();
    },
    onError: (e: any) => toast.error(e?.message ?? t("common.fail")),
  });

  const igName = igDm?.username ?? igSocial?.account_name ?? "Instagram";
  const fbName = fbMs?.username ?? fbMs?.display_name ?? fbSocial?.account_name ?? t("connections.pageFallback");
  const igConnectedAt = igDm?.connected_at ?? igSocial?.connected_at;
  const fbConnectedAt = fbMs?.connected_at ?? fbSocial?.connected_at;
  const inboxPublish = caps.publish_social ? t("connections.inboxAndPublish") : t("connections.inboxOnly");

  const atendimento: ChannelDef[] = [
    {
      id: "evo",
      icon: <WhatsAppIcon />,
      title: t("channels.whatsappQr"),
      subtitle: t("connections.qrSubtitle"),
      badge: "qr",
      status: evoStatus,
      hint:
        evoStatus === "connected"
          ? t("connections.assistantOnThis")
          : waCloud?.status === "connected"
            ? t("connections.disconnectedAiOff")
            : undefined,
      meta: evoStatus === "connected" ? [
        { label: t("connections.number"), value: instance?.phone_number ?? dash },
        { label: t("connections.profile"), value: instance?.profile_name ?? dash },
        { label: t("connections.connectedAt"), value: fmtAt(instance?.last_connected_at) },
      ] : undefined,
      onConnect: () => connectEvo.mutate(),
      onDisconnect: () => setConfirmDcEvo(true),
      loading: connectEvo.isPending,
      gated: (!caps.chat_whatsapp_qr && !isSuperAdmin) || waCloud?.status === "connected",
      gateHint:
        waCloud?.status === "connected"
          ? t("connections.officialExists")
          : t("connections.upsellQr"),
      shortcuts: evoStatus === "connected" ? [{ label: t("connections.inbox"), to: "/conversations-chat" }] : undefined,
      onConfigure: evoStatus === "connected" ? () => setConfigureQr(true) : undefined,
      configureLabel: t("common.configure"),
    },
    {
      id: "wa-cloud",
      icon: <WhatsAppIcon />,
      title: t("channels.whatsappOfficial"),
      subtitle: waCloud?.username ?? t("connections.officialSubtitle"),
      badge: "official",
      status: waCloud?.status === "connected" ? "connected" : "disconnected",
      hint:
        waCloud?.status === "connected"
          ? metaNeedsSubmit
            ? t("connections.needMetaReview")
            : t("connections.assistantOnThis")
          : evoStatus === "connected"
            ? t("connections.disconnectedAiOff")
            : undefined,
      meta: waCloud?.status === "connected" ? [
        { label: t("connections.number"), value: waCloud?.username ?? dash },
        { label: t("connections.connectedAt"), value: fmtAt(waCloud?.connected_at) },
      ] : undefined,
      onConnect: () => connectZernio.mutate("whatsapp"),
      onDisconnect: () => setConfirmDcZernio("whatsapp"),
      loading: loadingZernio === "whatsapp",
      gated: (!caps.chat_whatsapp_cloud && !isSuperAdmin) || evoStatus === "connected",
      gateHint:
        evoStatus === "connected"
          ? t("connections.qrExists")
          : t("connections.upsellOfficial"),
      shortcuts:
        waCloud?.status === "connected"
          ? [
              { label: t("connections.inbox"), to: "/conversations-chat" },
              { label: t("connections.messages"), to: "/settings/messages" },
            ]
          : undefined,
      onConfigure:
        waCloud?.status === "connected" ? () => setConfigureCloud(true) : undefined,
      configureLabel: t("common.manage"),
    },
    {
      id: "ig",
      icon: <Instagram size={20} style={{ color: "#E1306C" }} />,
      title: "Instagram",
      subtitle: igConnected
        ? `${igName} · ${inboxPublish}`
        : caps.publish_social
          ? t("connections.inboxAndPublishTitle")
          : t("connections.igDirectInbox"),
      badge: "official",
      status: igConnected ? "connected" : "disconnected",
      meta: igConnected ? [
        { label: t("connections.username"), value: igName },
        { label: t("connections.connectedAt"), value: fmtAt(igConnectedAt) },
      ] : undefined,
      onConnect: () =>
        caps.chat_instagram || isSuperAdmin
          ? connectZernio.mutate("instagram")
          : void goUpgrade("chat_instagram"),
      onDisconnect: () => setConfirmDcZernio("instagram"),
      loading: loadingZernio === "instagram",
      gated: false,
      shortcuts: igConnected
        ? [
            { label: t("connections.inbox"), to: "/conversations-chat" },
            { label: t("connections.publish"), to: "/social/compose", search: { channel: "instagram" } },
            { label: t("connections.comments"), to: "/social/comments", search: { channel: "instagram" } },
            { label: t("connections.automations"), to: "/social/automations", search: { channel: "instagram" } },
          ]
        : undefined,
    },
    {
      id: "fb",
      icon: <Facebook size={20} style={{ color: "#1877F2" }} />,
      title: t("connections.facebookMessenger"),
      subtitle: fbConnected
        ? `${fbName} · ${inboxPublish}`
        : caps.publish_social
          ? t("connections.inboxAndPublishTitle")
          : t("connections.messengerInbox"),
      badge: "official",
      status: fbConnected ? "connected" : "disconnected",
      meta: fbConnected ? [
        { label: t("connections.page"), value: fbName },
        { label: t("connections.connectedAt"), value: fmtAt(fbConnectedAt) },
      ] : undefined,
      onConnect: () =>
        caps.chat_messenger || isSuperAdmin
          ? connectZernio.mutate("facebook")
          : void goUpgrade("chat_messenger"),
      onDisconnect: () => setConfirmDcZernio("facebook"),
      loading: loadingZernio === "facebook",
      gated: false,
      shortcuts: fbConnected
        ? [
            { label: t("connections.inbox"), to: "/conversations-chat" },
            { label: t("connections.publish"), to: "/social/compose", search: { channel: "facebook" } },
            { label: t("connections.comments"), to: "/social/comments", search: { channel: "facebook" } },
            { label: t("connections.automations"), to: "/social/automations", search: { channel: "facebook" } },
          ]
        : undefined,
    },
  ];

  const publicar: ChannelDef[] = [
    {
      id: "tiktok",
      icon: <Music2 size={20} />,
      title: "TikTok",
      subtitle: ttAcc?.account_name ?? t("connections.publishOnly"),
      status: ttAcc ? "connected" : "disconnected",
      meta: ttAcc ? [
        { label: t("connections.account"), value: ttAcc.account_name ?? dash },
        { label: t("connections.connectedAt"), value: fmtAt(ttAcc.connected_at) },
      ] : undefined,
      onConnect: () =>
        caps.publish_social || isSuperAdmin
          ? connectSocial.mutate("tiktok")
          : void goUpgrade("publish_social"),
      onDisconnect: () => { if (ttAcc?.id) setConfirmDcSocial(ttAcc.id); },
      loading: loadingSocial === "tiktok",
      shortcuts: ttAcc
        ? [{ label: t("connections.publish"), to: "/social/compose", search: { channel: "tiktok" } }]
        : undefined,
    },
    {
      id: "youtube",
      icon: <Youtube size={20} style={{ color: "#FF0000" }} />,
      title: "YouTube",
      subtitle: ytAcc?.account_name ?? t("connections.publishOnly"),
      status: ytAcc ? "connected" : "disconnected",
      meta: ytAcc ? [
        { label: t("connections.channel"), value: ytAcc.account_name ?? dash },
        { label: t("connections.connectedAt"), value: fmtAt(ytAcc.connected_at) },
      ] : undefined,
      onConnect: () =>
        caps.publish_social || isSuperAdmin
          ? connectSocial.mutate("youtube")
          : void goUpgrade("publish_social"),
      onDisconnect: () => { if (ytAcc?.id) setConfirmDcSocial(ytAcc.id); },
      loading: loadingSocial === "youtube",
      shortcuts: ytAcc
        ? [
            { label: t("connections.publish"), to: "/social/compose", search: { channel: "youtube" } },
            { label: t("connections.comments"), to: "/social/comments", search: { channel: "youtube" } },
          ]
        : undefined,
    },
  ];

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div>
        <h1 style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.015em" }}>
          {t("connections.title")}
        </h1>
        <p style={{ marginTop: 2, fontSize: 12, color: "var(--text-muted)" }}>
          {t("connections.description")}
        </p>
      </div>

      {planData?.paid && zernioAccounts.some((a) => a.status === "disconnected") ? (
        <div
          className="flex items-start"
          style={{
            gap: 10,
            padding: "10px 12px",
            borderRadius: 10,
            border: "1px solid #F59E0B",
            background: "color-mix(in oklab, #F59E0B 12%, transparent)",
          }}
        >
          <AlertTriangle size={16} style={{ color: "#B45309", flexShrink: 0, marginTop: 1 }} />
          <div style={{ fontSize: 12, color: "#92400E", lineHeight: 1.4 }}>
            {t("connections.paidButOffLead")}{" "}
            <strong>{t("common.connect")}</strong>{" "}
            {t("connections.paidButOffTail")}
          </div>
        </div>
      ) : null}

      <div className="flex flex-col" style={{ gap: 10 }}>
        <SectionLabel>{t("connections.sectionInbox")}</SectionLabel>
        <ChannelGrid channels={atendimento} />
      </div>

      <div className="flex flex-col" style={{ gap: 10 }}>
        <SectionLabel>{t("connections.sectionPublish")}</SectionLabel>
        <ChannelGrid channels={publicar} />
      </div>

      <Modal
        open={configureQr}
        onOpenChange={setConfigureQr}
        title={t("channels.whatsappQr")}
        description={t("connections.qrPhotoDesc")}
        size="lg"
      >
        <EvolutionQrConfigureBody />
      </Modal>
      <Modal
        open={showPendingQr}
        onOpenChange={setShowPendingQr}
        title={t("connections.connectQrTitle")}
        description={t("connections.scanPhone")}
        size="md"
      >
        <EvolutionPendingQr />
      </Modal>
      <Modal
        open={configureCloud}
        onOpenChange={setConfigureCloud}
        title={t("channels.whatsappOfficial")}
        description={t("connections.cloudDesc")}
        size="xl"
      >
        <WhatsAppCloudPanel />
      </Modal>

      <ConfirmDialog
        open={confirmDcEvo}
        onClose={() => setConfirmDcEvo(false)}
        onConfirm={() => disconnectEvo.mutate()}
        title={t("connections.dcQrTitle")}
        description={t("connections.dcQrBody")}
        confirmLabel={t("common.disconnect")}
        destructive
      />
      <ConfirmDialog
        open={!!confirmDcZernio}
        onClose={() => setConfirmDcZernio(null)}
        onConfirm={() => {
          if (confirmDcZernio) disconnectZernio.mutate(confirmDcZernio);
        }}
        title={t("connections.dcChannelTitle")}
        description={
          confirmDcZernio === "whatsapp"
            ? t("connections.dcOfficialBody")
            : t("connections.dcNetworkBody")
        }
        confirmLabel={t("common.disconnect")}
        destructive
      />
      <ConfirmDialog
        open={!!confirmDcSocial}
        onClose={() => setConfirmDcSocial(null)}
        onConfirm={() => {
          if (confirmDcSocial) disconnectSocial.mutate(confirmDcSocial);
        }}
        title={t("connections.dcAccountTitle")}
        description={t("connections.dcAccountBody")}
        confirmLabel={t("common.disconnect")}
        destructive
      />
    </div>
  );
}

function WhatsAppIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="#25D366">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
    </svg>
  );
}
