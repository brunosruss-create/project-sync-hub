import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useIsSuperAdmin } from "@/hooks/use-is-super-admin";
import { useWorkspaceOwnerId } from "@/hooks/use-workspace-owner";
import type { SupportRequest } from "@/features/super-admin/support-access-card";

export function SupportAccessBanner() {
  const { user } = useAuth();
  const { isSuperAdmin } = useIsSuperAdmin();
  const { workspaceOwnerId } = useWorkspaceOwnerId();
  const qc = useQueryClient();

  const sessionQ = useQuery({
    queryKey: ["support-session", user?.id],
    enabled: !!user,
    refetchInterval: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("support_sessions")
        .select("request_id, workspace_owner_id, started_at")
        .eq("supporter_user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return data as {
        request_id: string;
        workspace_owner_id: string;
        started_at: string;
      } | null;
    },
  });

  const ownerPendingQ = useQuery({
    queryKey: ["support-access", "owner", user?.id],
    enabled: !!user && user.id === workspaceOwnerId && !sessionQ.data,
    refetchInterval: 15_000,
    queryFn: async (): Promise<SupportRequest[]> => {
      const { data, error } = await supabase
        .from("support_access_requests")
        .select(
          "id, workspace_owner_id, requester_user_id, requester_email, reason, status, expires_at, created_at",
        )
        .eq("workspace_owner_id", user!.id)
        .in("status", ["pending", "approved"])
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as SupportRequest[];
    },
  });

  const ownerSessionQ = useQuery({
    queryKey: ["support-session", "on-me", user?.id],
    enabled: !!user && user.id === workspaceOwnerId,
    refetchInterval: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("support_sessions")
        .select("supporter_user_id, request_id")
        .eq("workspace_owner_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return data as { supporter_user_id: string; request_id: string } | null;
    },
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["support-access"] });
    qc.invalidateQueries({ queryKey: ["support-session"] });
    qc.invalidateQueries({ queryKey: ["workspace-owner"] });
  };

  const leaveMut = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("leave_support_session");
      if (error) throw error;
    },
    onSuccess: () => {
      invalidate();
      toast.success("Você saiu do workspace do cliente.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const decideMut = useMutation({
    mutationFn: async (p: { id: string; approve: boolean }) => {
      const { error } = await supabase.rpc("decide_support_access", {
        p_request_id: p.id,
        p_approve: p.approve,
      });
      if (error) throw error;
    },
    onSuccess: (_d, p) => {
      invalidate();
      toast.success(p.approve ? "Acesso liberado por 8 horas." : "Pedido recusado.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const revokeMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("revoke_support_access", { p_request_id: id });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidate();
      toast.success("Acesso de suporte encerrado.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (sessionQ.data && isSuperAdmin) {
    return (
      <div style={bar("var(--brand-400)")}>
        <span>
          Você está no workspace do cliente (suporte). As ações valem nessa empresa.
        </span>
        <button
          type="button"
          disabled={leaveMut.isPending}
          onClick={() => leaveMut.mutate()}
          style={barBtn}
        >
          Sair
        </button>
      </div>
    );
  }

  if (user && user.id === workspaceOwnerId) {
    const pending = (ownerPendingQ.data ?? []).filter((r) => r.status === "pending");
    const approved = (ownerPendingQ.data ?? []).find((r) => r.status === "approved");
    if (pending[0]) {
      const r = pending[0];
      return (
        <div style={bar("#F59E0B")}>
          <span>
            Suporte ({r.requester_email ?? "equipe chatzen"}) pediu acesso
            {r.reason ? `: ${r.reason}` : "."}
          </span>
          <span className="inline-flex" style={{ gap: 8 }}>
            <button
              type="button"
              disabled={decideMut.isPending}
              onClick={() => decideMut.mutate({ id: r.id, approve: true })}
              style={barBtn}
            >
              Aprovar
            </button>
            <button
              type="button"
              disabled={decideMut.isPending}
              onClick={() => decideMut.mutate({ id: r.id, approve: false })}
              style={{ ...barBtn, background: "transparent", border: "1px solid currentColor" }}
            >
              Recusar
            </button>
          </span>
        </div>
      );
    }
    if (approved && ownerSessionQ.data) {
      return (
        <div style={bar("var(--brand-400)")}>
          <span>Suporte está neste workspace agora.</span>
          <button
            type="button"
            disabled={revokeMut.isPending}
            onClick={() => revokeMut.mutate(approved.id)}
            style={barBtn}
          >
            Encerrar
          </button>
        </div>
      );
    }
    if (approved) {
      return (
        <div style={bar("#10B981")}>
          <span>
            Acesso de suporte aprovado até{" "}
            {approved.expires_at
              ? new Date(approved.expires_at).toLocaleString("pt-BR")
              : "expirar"}
            .
          </span>
          <button
            type="button"
            disabled={revokeMut.isPending}
            onClick={() => revokeMut.mutate(approved.id)}
            style={barBtn}
          >
            Encerrar
          </button>
        </div>
      );
    }
  }

  return null;
}

function bar(accent: string): React.CSSProperties {
  return {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    flexWrap: "wrap",
    padding: "10px 16px",
    fontSize: 13,
    color: "#fff",
    background: `color-mix(in oklab, ${accent} 85%, #111)`,
  };
}

const barBtn: React.CSSProperties = {
  height: 28,
  padding: "0 12px",
  borderRadius: "var(--radius-control)",
  border: 0,
  background: "rgba(0,0,0,0.28)",
  color: "#fff",
  fontSize: 12,
  fontWeight: 500,
  cursor: "pointer",
};
