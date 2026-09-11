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
  CATEGORY_LABEL,
  PRIORITY_LABEL,
  PRIORITY_VARIANT,
  STATUS_LABEL,
  STATUS_VARIANT,
} from "@/features/support/support-labels";
import { createTicket, listTickets } from "@/lib/support-tickets.functions";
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
      toast.success("Ticket aberto");
      navigate({ to: "/settings/suporte/$ticketId", params: { ticketId: res.ticket.id } });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha ao abrir ticket"),
  });

  const tickets = q.data ?? [];

  return (
    <SettingsLayout
      title="Suporte"
      description="Fale com o time ChatZen. A assistente lê e responde neste ticket. Se precisar de uma pessoa, é só escrever."
      footer={
        <Button type="button" onClick={() => setOpen(true)}>
          <Plus size={14} />
          Novo ticket
        </Button>
      }
    >
      {q.isLoading ? (
        <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Carregando…</p>
      ) : q.error ? (
        <p style={{ fontSize: 13, color: "var(--danger)" }}>
          {(q.error as Error).message || "Não foi possível carregar os tickets."}
        </p>
      ) : tickets.length === 0 ? (
        <EmptyState
          icon={<LifeBuoy size={28} />}
          title="Nenhum ticket ainda"
          description="Abra um ticket descrevendo a dúvida ou o problema. A assistente do ChatZen responde aqui. Se precisar de uma pessoa, é só escrever."
          action={{ label: "Abrir ticket", onClick: () => setOpen(true) }}
        />
      ) : (
        <div className="flex flex-col" style={{ gap: 8 }}>
          {tickets.map((t) => (
            <Link
              key={t.id}
              to="/settings/suporte/$ticketId"
              params={{ ticketId: t.id }}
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
                  <p style={{ fontSize: 14, fontWeight: 600, margin: 0 }}>{t.subject}</p>
                  <Badge variant={STATUS_VARIANT[t.status]}>{STATUS_LABEL[t.status]}</Badge>
                </div>
                <div className="flex items-center" style={{ gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                  <Badge variant={PRIORITY_VARIANT[t.priority]}>{PRIORITY_LABEL[t.priority]}</Badge>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {CATEGORY_LABEL[t.category]}
                  </span>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {new Date(t.updated_at).toLocaleString("pt-BR", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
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
        title="Novo ticket"
        description="Descreva o que você precisa. Um atendente do ChatZen vê o ticket na fila."
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={createM.isPending || subject.trim().length < 3 || content.trim().length < 1}
              onClick={() => createM.mutate()}
            >
              {createM.isPending ? "Abrindo…" : "Abrir ticket"}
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
                    {CATEGORY_LABEL[c]}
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
                    {PRIORITY_LABEL[p]}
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
