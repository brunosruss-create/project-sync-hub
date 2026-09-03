import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { HintCallout } from "@/components/field-hint";
import { useProfile } from "@/hooks/use-profile";
import { parseWorkspaceCapabilities } from "@/lib/workspace-capabilities";
import {
  connectInstance,
  getInstance,
  refreshInstanceStatus,
} from "@/lib/evolution.functions";
import { getZernioConnectUrl, listZernioAccounts } from "@/lib/zernio.functions";
import { markOnboardingOAuthReturn } from "@/features/onboarding/onboarding-steps";
import { buttonPrimary, buttonSecondary } from "@/features/onboarding/onboarding-styles";

export function WhatsAppOnboardingPanel() {
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const caps = parseWorkspaceCapabilities((profile as { capabilities?: unknown } | undefined)?.capabilities);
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
  const ig = (zernioQ.data?.accounts ?? []).find((a: { platform?: string }) => a.platform === "instagram");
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
      toast.success("Escaneie o QR Code no WhatsApp do celular");
      qc.invalidateQueries({ queryKey: ["whatsapp-instance"] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha ao gerar QR"),
  });

  const refreshQr = useMutation({
    mutationFn: () => doRefresh({ data: { forceQrRefresh: true } }),
    onSuccess: () => {
      toast.success("Novo QR gerado");
      qc.invalidateQueries({ queryKey: ["whatsapp-instance"] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha ao renovar QR"),
  });

  const connectCloud = useMutation({
    mutationFn: (platform: "whatsapp" | "instagram") => {
      markOnboardingOAuthReturn();
      return doZernioConnect({ data: { platform } });
    },
    onSuccess: (r: { authUrl?: string }) => {
      if (r?.authUrl) window.location.href = r.authUrl;
      else toast.error("Não foi possível iniciar a conexão oficial.");
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha ao conectar"),
  });

  return (
    <div className="flex flex-col" style={{ gap: 12 }}>
      <HintCallout variant="warning">
        <strong>Dois jeitos, um número.</strong> Oficial (Cloud) é a API da Meta — estável, sem
        banimento por “aparelho conectado”. QR liga o WhatsApp do celular como se fosse o
        WhatsApp Web: serve para testar, mas o chatzen não se responsabiliza por bloqueios.
        Instagram (Direct) é outro canal oficial, opcional neste passo.
      </HintCallout>

      <Card style={{ padding: 16 }}>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>WhatsApp Oficial (Cloud)</div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
              Recomendado para produção. Você autoriza o número na Meta e volta para cá.
            </div>
          </div>
          <Badge variant={cloudConnected ? "success" : "neutral"} withDot>
            {cloudConnected ? "Conectado" : "Não conectado"}
          </Badge>
        </div>
        {cloudConnected ? (
          <div style={{ fontSize: 13, marginTop: 12 }}>
            Número: <strong>{waCloud?.username ?? "conectado"}</strong>
          </div>
        ) : caps.chat_whatsapp_cloud ? (
          <button
            type="button"
            style={{ ...buttonPrimary, marginTop: 14 }}
            disabled={connectCloud.isPending}
            onClick={() => connectCloud.mutate("whatsapp")}
          >
            {connectCloud.isPending ? <Loader2 size={14} className="animate-spin" /> : null}
            Conectar WhatsApp Oficial
          </button>
        ) : (
          <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 12 }}>
            Este plano ainda não libera a Cloud. Use o QR abaixo para começar, ou fale com o
            suporte do chatzen sobre o número oficial.
          </p>
        )}
      </Card>

      <Card style={{ padding: 16 }}>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>WhatsApp via QR</div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
              No celular: WhatsApp → Aparelhos conectados → Conectar aparelho.
            </div>
          </div>
          <Badge
            variant={qrConnected ? "success" : status === "pending" ? "warning" : "neutral"}
            withDot
          >
            {qrConnected ? "Conectado" : status === "pending" ? "Aguardando QR" : "Não conectado"}
          </Badge>
        </div>

        {isLoading ? (
          <div style={{ padding: 24, color: "var(--text-muted)", fontSize: 13 }}>Carregando…</div>
        ) : qrConnected ? (
          <div style={{ fontSize: 13, marginTop: 12 }}>
            {instance?.phone_number ?? instance?.profile_name ?? "Número conectado"}
          </div>
        ) : status === "pending" && instance?.qr_code ? (
          <div className="flex flex-col items-center" style={{ gap: 10, marginTop: 16 }}>
            <img
              src={instance.qr_code}
              alt="QR Code WhatsApp"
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
                ? `Expira em ${secondsLeft}s — renovamos sozinhos.`
                : "Renovando QR…"}
            </p>
            <button
              type="button"
              style={buttonSecondary}
              disabled={refreshQr.isPending}
              onClick={() => refreshQr.mutate()}
            >
              {refreshQr.isPending ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              Gerar novo QR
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
            Gerar QR Code
          </button>
        )}
      </Card>

      <Card style={{ padding: 16 }}>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>Instagram (Direct) — opcional</div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
              A mesma caixa de Conversas recebe DM do Instagram. Publicar posts é outra tela (Redes).
            </div>
          </div>
          <Badge variant={ig?.status === "connected" ? "success" : "neutral"} withDot>
            {ig?.status === "connected" ? "Conectado" : "Não conectado"}
          </Badge>
        </div>
        {ig?.status === "connected" ? (
          <div style={{ fontSize: 13, marginTop: 12 }}>@{ig?.username ?? "instagram"}</div>
        ) : caps.chat_instagram ? (
          <button
            type="button"
            style={{ ...buttonSecondary, marginTop: 14 }}
            disabled={connectCloud.isPending}
            onClick={() => connectCloud.mutate("instagram")}
          >
            Conectar Instagram
          </button>
        ) : (
          <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 12 }}>
            Disponível conforme o plano. Você pode ligar depois em Integrações.
          </p>
        )}
      </Card>
    </div>
  );
}
