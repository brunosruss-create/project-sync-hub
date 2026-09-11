import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Camera, Loader2, RefreshCw } from "lucide-react";
import {
  getInstance,
  connectInstance,
  refreshInstanceStatus,
  syncMyWhatsAppAvatar,
  updateMyWhatsAppAvatar,
} from "@/lib/evolution.functions";
import { supabase } from "@/integrations/supabase/client";
import { useProfile } from "@/hooks/use-profile";
import { buttonPrimary, buttonSecondary } from "@/features/settings/settings-layout";

type Status = "connected" | "disconnected" | "pending" | "error";

/** Foto do QR + reconectar. Usado no Configurar do card WhatsApp (QR). */
export function EvolutionQrConfigureBody() {
  const qc = useQueryClient();
  const doConnect = useServerFn(connectInstance);
  const doSyncAvatar = useServerFn(syncMyWhatsAppAvatar);
  const doUpdateAvatar = useServerFn(updateMyWhatsAppAvatar);
  const profileQ = useProfile();
  const fileRef = React.useRef<HTMLInputElement | null>(null);

  const fetchInstance = useServerFn(getInstance);
  const { data } = useQuery({
    queryKey: ["whatsapp-instance"],
    queryFn: () => fetchInstance({ data: undefined as never }),
  });
  const instance = data?.instance ?? null;

  const syncAvatar = useMutation({
    mutationFn: () => doSyncAvatar({ data: undefined as never }),
    onSuccess: (r: any) => {
      if (r?.changed) {
        toast.success("Foto do WhatsApp sincronizada");
        qc.invalidateQueries({ queryKey: ["profile"] });
      } else if (r?.reason === "no_phone") {
        toast.error("Conecte o WhatsApp primeiro");
      } else {
        toast.message("Nenhuma foto encontrada no WhatsApp");
      }
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao sincronizar"),
  });

  const changeAvatar = useMutation({
    mutationFn: async (file: File) => {
      if (!profileQ.data?.id) throw new Error("Perfil não carregado");
      if (file.size > 2 * 1024 * 1024) throw new Error("Imagem deve ter até 2 MB");
      if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) throw new Error("Use JPG, PNG ou WEBP");
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
      const path = `avatars/${profileQ.data.id}-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("chat-media")
        .upload(path, file, { contentType: file.type, upsert: true });
      if (upErr) throw new Error(upErr.message);
      const { data: pub } = supabase.storage.from("chat-media").getPublicUrl(path);
      return doUpdateAvatar({ data: { url: pub.publicUrl } });
    },
    onSuccess: () => {
      toast.success("Foto atualizada no WhatsApp");
      qc.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao trocar foto"),
  });

  const reconnect = useMutation({
    mutationFn: () => doConnect({ data: undefined as never }),
    onSuccess: () => {
      toast.success("Escaneie o QR Code");
      qc.invalidateQueries({ queryKey: ["whatsapp-instance"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao reconectar"),
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <div
          style={{
            position: "relative",
            width: 96,
            height: 96,
            borderRadius: "50%",
            background: "var(--bg-overlay)",
            border: "1px solid var(--border)",
            overflow: "hidden",
            flexShrink: 0,
          }}
        >
          {profileQ.data?.avatar_url ? (
            <img
              src={profileQ.data.avatar_url}
              alt="Foto de perfil"
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : (
            <div
              style={{
                width: "100%",
                height: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--text-muted)",
                fontSize: 28,
                fontWeight: 600,
              }}
            >
              {(profileQ.data?.full_name ?? "?").slice(0, 1).toUpperCase()}
            </div>
          )}
          {changeAvatar.isPending && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: "rgba(0,0,0,0.5)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Loader2 size={20} className="animate-spin" color="#fff" />
            </div>
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 14, fontWeight: 500 }}>Foto do perfil</div>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            Trocar aqui atualiza também na sua conta real do WhatsApp.
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              style={{ display: "none" }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) changeAvatar.mutate(f);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              style={buttonSecondary}
              className="flex items-center gap-2"
              disabled={changeAvatar.isPending}
              onClick={() => fileRef.current?.click()}
            >
              <Camera size={14} /> Trocar foto
            </button>
            <button
              type="button"
              style={buttonSecondary}
              disabled={syncAvatar.isPending}
              onClick={() => syncAvatar.mutate()}
            >
              {syncAvatar.isPending ? "Atualizando…" : "Atualizar do WhatsApp"}
            </button>
          </div>
        </div>
      </div>
      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
        Número: {instance?.phone_number ?? "—"} · Perfil: {instance?.profile_name ?? "—"}
      </div>
      <button
        type="button"
        style={buttonSecondary}
        className="flex items-center gap-2"
        disabled={reconnect.isPending}
        onClick={() => reconnect.mutate()}
      >
        {reconnect.isPending ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
        Reconectar
      </button>
    </div>
  );
}

/** QR enquanto a conexão Evolution está pendente (Integrações). */
export function EvolutionPendingQr() {
  const qc = useQueryClient();
  const fetchInstance = useServerFn(getInstance);
  const doRefresh = useServerFn(refreshInstanceStatus);
  const doConnect = useServerFn(connectInstance);
  const [now, setNow] = React.useState(Date.now());
  const [clockOffset, setClockOffset] = React.useState(0);

  const { data, isLoading } = useQuery({
    queryKey: ["whatsapp-instance"],
    queryFn: () => fetchInstance({ data: undefined as never }),
    refetchOnWindowFocus: false,
  });

  const instance = data?.instance ?? null;
  const status: Status = (instance?.status as Status) ?? "disconnected";
  const expiresAt = instance?.qr_expires_at ? new Date(instance.qr_expires_at).getTime() : 0;
  const syncedNow = now + clockOffset;
  const secondsLeft =
    status === "pending" && expiresAt ? Math.max(0, Math.ceil((expiresAt - syncedNow) / 1000)) : null;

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
        /* ignore */
      }
    }, 3000);
    return () => clearInterval(id);
  }, [status, doRefresh, qc]);

  React.useEffect(() => {
    if (status !== "pending") return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [status]);

  React.useEffect(() => {
    if (status !== "pending" || !expiresAt || secondsLeft !== 0) return;
    void doRefresh({ data: { forceQrRefresh: true } }).then(() => {
      qc.invalidateQueries({ queryKey: ["whatsapp-instance"] });
    });
  }, [status, expiresAt, secondsLeft, doRefresh, qc]);

  const refreshQr = useMutation({
    mutationFn: () => doRefresh({ data: { forceQrRefresh: true } }),
    onSuccess: (result) => {
      if (typeof result?.serverTime === "number") setClockOffset(result.serverTime - Date.now());
      if (result?.instance) qc.setQueryData(["whatsapp-instance"], { instance: result.instance });
      setNow(Date.now());
      toast.success("Novo QR Code gerado");
      qc.invalidateQueries({ queryKey: ["whatsapp-instance"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao gerar novo QR"),
  });

  const connect = useMutation({
    mutationFn: () => doConnect({ data: undefined as never }),
    onSuccess: () => {
      toast.success("Escaneie o QR Code");
      qc.invalidateQueries({ queryKey: ["whatsapp-instance"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha"),
  });

  if (isLoading) {
    return (
      <div className="flex justify-center" style={{ padding: 24 }}>
        <Loader2 className="animate-spin" />
      </div>
    );
  }

  if (status === "pending" && instance?.qr_code) {
    return (
      <div className="flex flex-col items-center" style={{ gap: 12 }}>
        <img
          src={instance.qr_code}
          alt="QR Code WhatsApp"
          width={240}
          height={240}
          style={{
            borderRadius: "var(--radius-modal)",
            background: "#fff",
            padding: 8,
            boxShadow: "0 0 0 1px var(--border)",
          }}
        />
        <p style={{ fontSize: 14, fontWeight: 500, textAlign: "center" }}>
          Abra o WhatsApp e escaneie o QR Code
        </p>
        <p style={{ fontSize: 12, color: "var(--text-muted)", textAlign: "center" }}>
          WhatsApp → Configurações → Aparelhos conectados → Conectar aparelho
        </p>
        <p style={{ fontSize: 11, color: "var(--text-muted)" }}>
          {secondsLeft !== null && secondsLeft > 0
            ? `Esse QR expira em ${secondsLeft}s e será renovado automaticamente.`
            : "Renovando QR Code…"}
        </p>
        <button
          type="button"
          style={buttonSecondary}
          className="flex items-center gap-2"
          disabled={refreshQr.isPending}
          onClick={() => refreshQr.mutate()}
        >
          {refreshQr.isPending ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          Gerar novo QR
        </button>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="flex flex-col items-center text-center" style={{ gap: 12, padding: 16 }}>
        <p style={{ fontSize: 14 }}>Não foi possível gerar o QR. Tente de novo.</p>
        <button type="button" style={buttonPrimary} disabled={connect.isPending} onClick={() => connect.mutate()}>
          {connect.isPending ? "Reconectando…" : "Reconectar"}
        </button>
      </div>
    );
  }

  return (
    <p style={{ fontSize: 13, color: "var(--text-muted)", textAlign: "center" }}>
      {status === "connected" ? "WhatsApp conectado." : "Aguardando QR…"}
    </p>
  );
}
