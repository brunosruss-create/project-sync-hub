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
  PRIORITY_VARIANT,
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
import { useLocale } from "@/i18n/locale-provider";
import type { MessageKey } from "@/i18n";

export const Route = createFileRoute("/_authenticated/settings/suporte/$ticketId")({
  component: SupportTicketDetailPage,
});

function SupportTicketDetailPage() {
  const { t, formatDate } = useLocale();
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
      toast.success(t("support.sent"));
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : t("support.sendFail")),
  });

  const resolveM = useMutation({
    mutationFn: () => statusFn({ data: { ticketId, status: "resolvido" } }),
    onSuccess: () => {
      invalidate();
      toast.success(t("support.markedResolved"));
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : t("support.resolveFail")),
  });

  const csatM = useMutation({
    mutationFn: (score: number) => csatFn({ data: { ticketId, score } }),
    onSuccess: () => {
      invalidate();
      toast.success(t("support.thanksCsat"));
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : t("support.csatFail")),
  });

  if (q.isLoading) {
    return (
      <SettingsLayout title={t("support.ticket")}>
        <p style={{ fontSize: 13, color: "var(--text-muted)" }}>{t("common.loading")}</p>
      </SettingsLayout>
    );
  }
  if (q.error || !q.data) {
    return (
      <SettingsLayout title={t("support.ticket")}>
        <p style={{ fontSize: 14, color: "var(--text-muted)" }}>
          {t("support.notFound")}{" "}
          <Link to="/settings/suporte" style={{ color: "var(--brand-400)" }}>
            {t("common.back")}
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
      description={`${t(`support.category.${ticket.category}` as MessageKey)} · ${formatDate(new Date(ticket.updated_at))}`}
      footer={
        canReply ? (
          <div className="flex flex-col" style={{ gap: 8, width: "100%" }}>
            <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0, lineHeight: 1.45 }}>
              {t("support.composerHint")}
            </p>
            <Field>
              <textarea
                style={{ ...textareaStyle, minHeight: 112, width: "100%", boxSizing: "border-box" }}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={
                  ticket.status === "resolvido" || ticket.status === "fechado"
                    ? t("support.placeholderReopen")
                    : t("support.placeholderAsk")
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
                {t("support.send")}
              </Button>
            </div>
          </div>
        ) : undefined
      }
    >
      <Link to="/settings/suporte" style={{ fontSize: 13, color: "var(--brand-400)" }}>
        {t("support.backToList")}
      </Link>
      <div className="flex items-center" style={{ gap: 8, margin: "12px 0 16px", flexWrap: "wrap" }}>
        <Badge variant={STATUS_VARIANT[ticket.status]}>{t(`support.status.${ticket.status}` as MessageKey)}</Badge>
        <Badge variant={PRIORITY_VARIANT[ticket.priority]}>{t(`support.priority.${ticket.priority}` as MessageKey)}</Badge>
        {canResolve && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={resolveM.isPending}
            onClick={() => resolveM.mutate()}
          >
            {t("support.resolvedThis")}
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
            {t("support.csatAsk")}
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
          {t("support.yourScore", { n: ticket.csat })}
        </p>
      )}

      <TicketThread messages={messages} viewer="user" />
    </SettingsLayout>
  );
}
