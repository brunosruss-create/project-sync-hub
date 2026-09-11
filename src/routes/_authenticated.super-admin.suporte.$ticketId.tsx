import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  adminBtn,
  adminCard,
  adminInput,
} from "./_authenticated.super-admin";
import {
  CATEGORY_LABEL,
  PRIORITY_LABEL,
  PRIORITY_VARIANT,
  formatSla,
  slaTone,
  statusLabel,
  STATUS_VARIANT,
} from "@/features/support/support-labels";
import { TicketThread } from "@/features/support/ticket-thread";
import {
  adminUpdateTicketStatusFn,
  assignTicket,
  getAdminTicket,
  sendAdminMessage,
} from "@/lib/support-tickets.functions";
import {
  SUPPORT_TICKET_TRANSITIONS,
  type SupportTicketStatus,
} from "@/lib/support-ticket-transitions";

export const Route = createFileRoute("/_authenticated/super-admin/suporte/$ticketId")({
  component: SuperAdminSupportTicketPage,
});

function SuperAdminSupportTicketPage() {
  const { ticketId } = Route.useParams();
  const qc = useQueryClient();
  const getFn = useServerFn(getAdminTicket);
  const assignFn = useServerFn(assignTicket);
  const statusFn = useServerFn(adminUpdateTicketStatusFn);
  const sendFn = useServerFn(sendAdminMessage);
  const [reply, setReply] = React.useState("");
  const [note, setNote] = React.useState("");

  const q = useQuery({
    queryKey: ["admin", "support-ticket", ticketId],
    queryFn: () => getFn({ data: { ticketId } }),
    refetchInterval: (query) => {
      if (query.state.error) return false;
      const status = query.state.data?.ticket.status;
      if (status === "resolvido" || status === "fechado") return false;
      return 4000;
    },
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["admin", "support-ticket", ticketId] });
    qc.invalidateQueries({ queryKey: ["admin", "support-tickets"] });
  };

  const assignM = useMutation({
    mutationFn: () => assignFn({ data: { ticketId } }),
    onSuccess: () => {
      invalidate();
      toast.success("Você assumiu o ticket");
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha ao assumir"),
  });

  const statusM = useMutation({
    mutationFn: (status: SupportTicketStatus) => statusFn({ data: { ticketId, status } }),
    onSuccess: () => {
      invalidate();
      toast.success("Status atualizado");
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Transição inválida"),
  });

  const sendM = useMutation({
    mutationFn: (input: { content: string; internal: boolean }) =>
      sendFn({ data: { ticketId, ...input } }),
    onSuccess: (_res, vars) => {
      if (vars.internal) setNote("");
      else setReply("");
      invalidate();
      toast.success(vars.internal ? "Nota interna gravada" : "Resposta enviada");
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha ao enviar"),
  });

  if (q.isLoading) {
    return <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Carregando…</p>;
  }
  if (q.error || !q.data) {
    return (
      <p style={{ fontSize: 14, color: "var(--text-muted)" }}>
        Ticket não encontrado.{" "}
        <Link to="/super-admin/suporte" style={{ color: "var(--brand-400)" }}>
          Voltar à fila
        </Link>
      </p>
    );
  }

  const { ticket, messages } = q.data;
  const nextStatuses = SUPPORT_TICKET_TRANSITIONS[ticket.status];
  const tone = slaTone(ticket.sla_deadline);
  const slaColor =
    tone === "late" ? "var(--danger)" : tone === "warn" ? "var(--warning)" : "var(--text-muted)";

  return (
    <div className="flex flex-col" style={{ gap: 16, maxWidth: 720 }}>
      <Link to="/super-admin/suporte" style={{ fontSize: 13, color: "var(--brand-400)" }}>
        ← Fila de suporte
      </Link>

      <div>
        <h2 style={{ fontSize: 20, fontWeight: 600 }}>{ticket.subject}</h2>
        <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
          {ticket.owner_name || "Workspace"} · {ticket.owner_email || "—"}
        </p>
      </div>

      <div className="flex items-center" style={{ gap: 8, flexWrap: "wrap" }}>
        <Badge variant={STATUS_VARIANT[ticket.status]}>{statusLabel(ticket.status, "admin")}</Badge>
        <Badge variant={PRIORITY_VARIANT[ticket.priority]}>{PRIORITY_LABEL[ticket.priority]}</Badge>
        <Badge variant="neutral">{CATEGORY_LABEL[ticket.category]}</Badge>
        <span style={{ fontSize: 12, color: slaColor, fontWeight: 600 }}>
          SLA {formatSla(ticket.sla_deadline)}
        </span>
        {ticket.assigned_email && (
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{ticket.assigned_email}</span>
        )}
      </div>

      {ticket.ai_summary && (
        <div style={{ ...adminCard, fontSize: 13 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-muted)", marginBottom: 6 }}>
            Resumo da IA
          </div>
          {ticket.ai_summary}
        </div>
      )}

      <div className="flex items-center" style={{ gap: 8, flexWrap: "wrap" }}>
        <Button
          type="button"
          size="sm"
          disabled={assignM.isPending}
          onClick={() => assignM.mutate()}
        >
          Assumir
        </Button>
        {nextStatuses.length > 0 && (
          <select
            style={adminInput}
            defaultValue=""
            onChange={(e) => {
              const v = e.target.value as SupportTicketStatus;
              if (!v) return;
              statusM.mutate(v);
              e.currentTarget.value = "";
            }}
          >
            <option value="" disabled>
              Mudar status…
            </option>
            {nextStatuses.map((s) => (
              <option key={s} value={s}>
                {statusLabel(s, "admin")}
              </option>
            ))}
          </select>
        )}
      </div>

      <div style={adminCard}>
        <TicketThread messages={messages} viewer="admin" />
      </div>

      <div style={{ ...adminCard, display: "flex", flexDirection: "column", gap: 8 }}>
        <label style={{ fontSize: 12, fontWeight: 500 }}>Resposta ao cliente</label>
        <textarea
          style={{ ...adminInput, height: "auto", minHeight: 80, padding: 10 }}
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          placeholder="Mensagem visível para o cliente"
        />
        <button
          type="button"
          style={{ ...adminBtn, alignSelf: "flex-end" }}
          disabled={sendM.isPending || reply.trim().length < 1}
          onClick={() => sendM.mutate({ content: reply.trim(), internal: false })}
        >
          Enviar ao cliente
        </button>
      </div>

      <div style={{ ...adminCard, display: "flex", flexDirection: "column", gap: 8 }}>
        <label style={{ fontSize: 12, fontWeight: 500 }}>Nota interna</label>
        <textarea
          style={{ ...adminInput, height: "auto", minHeight: 64, padding: 10 }}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Só o time ChatZen vê"
        />
        <button
          type="button"
          style={{ ...adminBtn, alignSelf: "flex-end", background: "transparent", border: "1px solid var(--border)", color: "var(--text-primary)" }}
          disabled={sendM.isPending || note.trim().length < 1}
          onClick={() => sendM.mutate({ content: note.trim(), internal: true })}
        >
          Gravar nota
        </button>
      </div>
    </div>
  );
}
