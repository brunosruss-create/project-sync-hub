import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

export type SupportRequest = {
  id: string;
  workspace_owner_id: string;
  requester_user_id: string;
  requester_email: string | null;
  reason: string;
  status: string;
  expires_at: string | null;
  created_at: string;
};

function rpcError(e: { message?: string } | null): string {
  return e?.message ?? "Falha no pedido de suporte.";
}

export function SupportAccessCard({
  ownerId,
  ownerEmail,
}: {
  ownerId: string;
  ownerEmail: string | null;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [reason, setReason] = React.useState("Suporte ao cliente");

  const q = useQuery({
    queryKey: ["support-access", ownerId],
    queryFn: async (): Promise<SupportRequest[]> => {
      const { data, error } = await supabase
        .from("support_access_requests")
        .select(
          "id, workspace_owner_id, requester_user_id, requester_email, reason, status, expires_at, created_at",
        )
        .eq("workspace_owner_id", ownerId)
        .order("created_at", { ascending: false })
        .limit(8);
      if (error) throw error;
      return (data ?? []) as SupportRequest[];
    },
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["support-access"] });
    qc.invalidateQueries({ queryKey: ["support-session"] });
    qc.invalidateQueries({ queryKey: ["workspace-owner"] });
  };

  const requestMut = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("request_support_access", {
        p_owner_id: ownerId,
        p_reason: reason,
      });
      if (error) throw new Error(error.message);
      return data as string;
    },
    onSuccess: () => {
      toast.success("Pedido enviado. O dono precisa aprovar no app.");
      invalidate();
    },
    onError: (e: Error) => toast.error(rpcError(e)),
  });

  const enterMut = useMutation({
    mutationFn: async (requestId: string) => {
      const { error } = await supabase.rpc("enter_support_session", {
        p_request_id: requestId,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      invalidate();
      toast.success("Você está no workspace do cliente.");
      navigate({ to: "/conversations-chat" });
    },
    onError: (e: Error) => toast.error(rpcError(e)),
  });

  const mine = (q.data ?? []).filter((r) => r.requester_user_id === user?.id);
  const latest = mine[0] ?? null;
  const canEnter =
    latest?.status === "approved" &&
    latest.expires_at &&
    new Date(latest.expires_at).getTime() > Date.now();

  return (
    <div
      style={{
        background: "#0F0F13",
        border: "1px solid #1F1F23",
        borderRadius: "var(--radius-card)",
        padding: 14,
      }}
    >
      <div style={{ fontSize: 12, color: "rgba(255,255,255,0.55)", marginBottom: 10 }}>
        Acesso de suporte
      </div>
      <p style={{ fontSize: 12, color: "rgba(255,255,255,0.7)", margin: "0 0 10px" }}>
        O dono {ownerEmail ?? ""} precisa aprovar. Depois você entra no app dele por até 8 horas.
      </p>
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={2}
        style={{
          width: "100%",
          padding: 8,
          borderRadius: "var(--radius-control)",
          border: "1px solid #1F1F23",
          background: "#0A0A0A",
          color: "#fff",
          fontSize: 13,
          resize: "vertical",
        }}
      />
      <div className="flex" style={{ gap: 8, marginTop: 10 }}>
        <button
          type="button"
          disabled={requestMut.isPending || latest?.status === "pending"}
          onClick={() => requestMut.mutate()}
          style={{ ...btn, opacity: latest?.status === "pending" ? 0.7 : 1 }}
        >
          {latest?.status === "pending" ? "Aguardando o dono" : "Pedir acesso"}
        </button>
        {canEnter && latest && (
          <button
            type="button"
            disabled={enterMut.isPending}
            onClick={() => enterMut.mutate(latest.id)}
            style={{ ...btn, background: "#10B981" }}
          >
            Entrar no app
          </button>
        )}
      </div>
      {latest && (
        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", marginTop: 8 }}>
          Status: {statusLabel(latest.status)}
          {latest.expires_at && latest.status === "approved"
            ? ` · até ${new Date(latest.expires_at).toLocaleString("pt-BR")}`
            : ""}
        </div>
      )}
      {requestMut.error && (
        <div style={{ fontSize: 12, color: "#F87171", marginTop: 8 }}>
          {requestMut.error.message}
        </div>
      )}
    </div>
  );
}

function statusLabel(s: string) {
  switch (s) {
    case "pending":
      return "aguardando o dono";
    case "approved":
      return "aprovado";
    case "denied":
      return "recusado";
    case "revoked":
      return "encerrado";
    case "expired":
      return "expirou";
    default:
      return s;
  }
}

const btn: React.CSSProperties = {
  height: 34,
  padding: "0 14px",
  borderRadius: "var(--radius-control)",
  background: "var(--brand-400)",
  border: 0,
  color: "#fff",
  fontSize: 12,
  fontWeight: 500,
  cursor: "pointer",
};
