import * as React from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { LifeBuoy, Plus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { Modal } from "@/components/ui/modal";
import {
  Field,
  SettingsLayout,
  inputStyle,
  textareaStyle,
} from "@/features/settings/settings-layout";
import {
  PRIORITY_VARIANT,
  STATUS_VARIANT,
} from "@/features/support/support-labels";
import { createTicket, listTickets } from "@/lib/support-tickets.functions";
import { useLocale } from "@/i18n/locale-provider";
import type { MessageKey } from "@/i18n";
import {
  SUPPORT_TICKET_CATEGORIES,
  SUPPORT_TICKET_PRIORITIES,
  type SupportTicketCategory,
  type SupportTicketPriority,
} from "@/lib/support-ticket-transitions";

export const Route = createFileRoute("/_authenticated/settings/suporte/")({
  component: SupportTicketsPage,
});

function SupportTicketsPage() {
  const { t, formatDate } = useLocale();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const listFn = useServerFn(listTickets);
  const createFn = useServerFn(createTicket);
  const [open, setOpen] = React.useState(false);
  const [subject, setSubject] = React.useState("");
  const [content, setContent] = React.useState("");
  const [category, setCategory] = React.useState<SupportTicketCategory>("outro");
  const [priority, setPriority] = React.useState<SupportTicketPriority>("media");

  const q = useQuery({
    queryKey: ["support-tickets"],
    queryFn: () => listFn(),
  });

  const createM = useMutation({
    mutationFn: () =>
      createFn({
        data: { subject, content, category, priority },
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["support-tickets"] });
      setOpen(false);
      setSubject("");
      setContent("");
      setCategory("outro");
      setPriority("media");
      toast.success(t("support.opened"));
      navigate({ to: "/settings/suporte/$ticketId", params: { ticketId: res.ticket.id } });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : t("support.openFail")),
  });

  const tickets = q.data ?? [];

  return (
    <SettingsLayout
      title={t("support.title")}
      description={t("support.description")}
      footer={
        <Button type="button" onClick={() => setOpen(true)}>
          <Plus size={14} />
          {t("support.newTicket")}
        </Button>
      }
    >
      {q.isLoading ? (
        <p style={{ fontSize: 13, color: "var(--text-muted)" }}>{t("common.loading")}</p>
      ) : q.error ? (
        <p style={{ fontSize: 13, color: "var(--danger)" }}>
          {(q.error as Error).message || t("support.loadError")}
        </p>
      ) : tickets.length === 0 ? (
        <EmptyState
          icon={<LifeBuoy size={28} />}
          title={t("support.emptyTitle")}
          description={t("support.emptyBody")}
          action={{ label: t("support.openTicket"), onClick: () => setOpen(true) }}
        />
      ) : (
        <div className="flex flex-col" style={{ gap: 8 }}>
          {tickets.map((ticket) => (
            <Link
              key={ticket.id}
              to="/settings/suporte/$ticketId"
              params={{ ticketId: ticket.id }}
              style={{ textDecoration: "none", color: "inherit" }}
            >
              <div
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius-card)",
                  background: "var(--bg-surface)",
                  padding: "12px 14px",
                }}
              >
                <div className="flex items-start justify-between" style={{ gap: 8 }}>
                  <p style={{ fontSize: 14, fontWeight: 600, margin: 0 }}>{ticket.subject}</p>
                  <Badge variant={STATUS_VARIANT[ticket.status]}>
                    {t(`support.status.${ticket.status}` as MessageKey)}
                  </Badge>
                </div>
                <div className="flex items-center" style={{ gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                  <Badge variant={PRIORITY_VARIANT[ticket.priority]}>
                    {t(`support.priority.${ticket.priority}` as MessageKey)}
                  </Badge>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {t(`support.category.${ticket.category}` as MessageKey)}
                  </span>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {formatDate(new Date(ticket.updated_at))}
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      <Modal
        open={open}
        onOpenChange={setOpen}
        title={t("support.modalTitle")}
        description={t("support.modalBody")}
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              disabled={createM.isPending || subject.trim().length < 3 || content.trim().length < 1}
              onClick={() => createM.mutate()}
            >
              {createM.isPending ? t("support.opening") : t("support.openTicket")}
            </Button>
          </>
        }
      >
        <div className="flex flex-col" style={{ gap: 12 }}>
          <Field label="Assunto">
            <input
              style={inputStyle}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              maxLength={160}
              placeholder="Ex.: WhatsApp não conecta"
            />
          </Field>
          <div className="flex gap-3">
            <Field label="Categoria">
              <select
                style={inputStyle}
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
              >
                {SUPPORT_TICKET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {t(`support.category.${c}` as MessageKey)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Prioridade">
              <select
                style={inputStyle}
                value={priority}
                onChange={(e) => setPriority(e.target.value as SupportTicketPriority)}
              >
                {SUPPORT_TICKET_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {t(`support.priority.${p}` as MessageKey)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Mensagem">
            <textarea
              style={textareaStyle}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={5}
              placeholder="Conte o que aconteceu, o que você já tentou e o que espera."
            />
          </Field>
        </div>
      </Modal>
    </SettingsLayout>
  );
}
