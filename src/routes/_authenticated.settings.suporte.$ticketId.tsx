import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Field,
  SettingsLayout,
  textareaStyle,
} from "@/features/settings/settings-layout";
import {
  CATEGORY_LABEL,
  PRIORITY_LABEL,
  PRIORITY_VARIANT,
  STATUS_LABEL,
  STATUS_VARIANT,
} from "@/features/support/support-labels";
import { TicketThread } from "@/features/support/ticket-thread";
import {
  getTicket,
  sendMessage,
  submitCsat,
  updateTicketStatus,
} from "@/lib/support-tickets.functions";
import { canUserTransition } from "@/lib/support-ticket-transitions";

export const Route = createFileRoute("/_authenticated/settings/suporte/$ticketId")({
  component: SupportTicketDetailPage,
});

function SupportTicketDetailPage() {
  const { ticketId } = Route.useParams();
  const qc = useQueryClient();
  const getFn = useServerFn(getTicket);
  const sendFn = useServerFn(sendMessage);
  const statusFn = useServerFn(updateTicketStatus);
  const csatFn = useServerFn(submitCsat);
  const [draft, setDraft] = React.useState("");

  const q = useQuery({
    queryKey: ["support-ticket", ticketId],
    queryFn: () => getFn({ data: { ticketId } }),
    refetchInterval: (query) => {
      if (query.state.error) return false;
      const status = query.state.data?.ticket.status;
      if (status === "resolvido" || status === "fechado") return false;
      return 4000;
    },
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["support-ticket", ticketId] });
    qc.invalidateQueries({ queryKey: ["support-tickets"] });
  };

  const sendM = useMutation({
    mutationFn: () => sendFn({ data: { ticketId, content: draft.trim() } }),
    onSuccess: () => {
      setDraft("");
      invalidate();
      toast.success("Mensagem enviada");
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha ao enviar"),
  });

  const resolveM = useMutation({
    mutationFn: () => statusFn({ data: { ticketId, status: "resolvido" } }),
    onSuccess: () => {
      invalidate();
      toast.success("Ticket marcado como resolvido");
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Não foi possível resolver"),
  });

  const csatM = useMutation({
    mutationFn: (score: number) => csatFn({ data: { ticketId, score } }),
    onSuccess: () => {
      invalidate();
      toast.success("Obrigado pela avaliação");
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha ao avaliar"),
  });

  if (q.isLoading) {
    return (
      <SettingsLayout title="Ticket">
        <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Carregando…</p>
      </SettingsLayout>
    );
  }
  if (q.error || !q.data) {
    return (
      <SettingsLayout title="Ticket">
        <p style={{ fontSize: 14, color: "var(--text-muted)" }}>
          Ticket não encontrado.{" "}
          <Link to="/settings/suporte" style={{ color: "var(--brand-400)" }}>
            Voltar
          </Link>
        </p>
      </SettingsLayout>
    );
  }

  const { ticket, messages } = q.data;
  const canResolve = canUserTransition(ticket.status, "resolvido");
  const canReply =
    ticket.status !== "fechado" || canUserTransition(ticket.status, "reaberto");
  const showCsat = (ticket.status === "resolvido" || ticket.status === "fechado") && ticket.csat == null;

  return (
    <SettingsLayout
      title={ticket.subject}
      description={`${CATEGORY_LABEL[ticket.category]} · atualizado em ${new Date(ticket.updated_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`}
      footer={
        canReply ? (
          <div className="flex flex-col" style={{ gap: 8, width: "100%" }}>
            <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0, lineHeight: 1.45 }}>
              A assistente do ChatZen lê e responde neste ticket. Se precisar de uma pessoa, é só
              escrever.
            </p>
            <Field>
              <textarea
                style={{ ...textareaStyle, minHeight: 112, width: "100%", boxSizing: "border-box" }}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={
                  ticket.status === "resolvido" || ticket.status === "fechado"
                    ? "Escreva para reabrir o ticket…"
                    : "Escreva sua dúvida…"
                }
                rows={4}
              />
            </Field>
            <div className="flex justify-end">
              <Button
                type="button"
                disabled={sendM.isPending || draft.trim().length < 1}
                onClick={() => sendM.mutate()}
              >
                Enviar
              </Button>
            </div>
          </div>
        ) : undefined
      }
    >
      <Link to="/settings/suporte" style={{ fontSize: 13, color: "var(--brand-400)" }}>
        ← Tickets
      </Link>
      <div className="flex items-center" style={{ gap: 8, margin: "12px 0 16px", flexWrap: "wrap" }}>
        <Badge variant={STATUS_VARIANT[ticket.status]}>{STATUS_LABEL[ticket.status]}</Badge>
        <Badge variant={PRIORITY_VARIANT[ticket.priority]}>{PRIORITY_LABEL[ticket.priority]}</Badge>
        {canResolve && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={resolveM.isPending}
            onClick={() => resolveM.mutate()}
          >
            Isso resolveu
          </Button>
        )}
      </div>

      {showCsat && (
        <div
          style={{
            border: "1px solid var(--border)",
            borderRadius: "var(--radius-card)",
            padding: 12,
            marginBottom: 16,
          }}
        >
          <p style={{ fontSize: 13, fontWeight: 500, margin: "0 0 8px" }}>
            Como foi o atendimento?
          </p>
          <div className="flex" style={{ gap: 6 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Button
                key={n}
                type="button"
                variant="outline"
                size="sm"
                disabled={csatM.isPending}
                onClick={() => csatM.mutate(n)}
              >
                {n}
              </Button>
            ))}
          </div>
        </div>
      )}
      {ticket.csat != null && (
        <p style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 12 }}>
          Sua avaliação: {ticket.csat}/5
        </p>
      )}

      <TicketThread messages={messages} viewer="user" />
    </SettingsLayout>
  );
}
