import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { LifeBuoy } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/empty-state";
import { adminBtn, adminBtnGhost, adminCard, adminInput } from "./_authenticated.super-admin";
import {
  CATEGORY_LABEL,
  PRIORITY_LABEL,
  PRIORITY_VARIANT,
  formatSla,
  slaTone,
  statusLabel,
  STATUS_VARIANT,
} from "@/features/support/support-labels";
import {
  createAdminKb,
  getAdminMetrics,
  listAdminKb,
  listAdminTickets,
  setAdminKbActive,
} from "@/lib/support-tickets.functions";
import {
  SUPPORT_TICKET_CATEGORIES,
  SUPPORT_TICKET_PRIORITIES,
  SUPPORT_TICKET_STATUSES,
  type SupportTicketCategory,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from "@/lib/support-ticket-transitions";

export const Route = createFileRoute("/_authenticated/super-admin/suporte/")({
  component: SuperAdminSupportQueue,
});

const SLA_COLOR = {
  ok: "var(--success)",
  warn: "var(--warning)",
  late: "var(--danger)",
  none: "var(--text-muted)",
} as const;

function SuperAdminSupportQueue() {
  const qc = useQueryClient();
  const listFn = useServerFn(listAdminTickets);
  const metricsFn = useServerFn(getAdminMetrics);
  const kbListFn = useServerFn(listAdminKb);
  const kbCreateFn = useServerFn(createAdminKb);
  const kbActiveFn = useServerFn(setAdminKbActive);
  const [status, setStatus] = React.useState<"" | SupportTicketStatus>("");
  const [priority, setPriority] = React.useState<"" | SupportTicketPriority>("");
  const [category, setCategory] = React.useState<"" | SupportTicketCategory>("");
  const [assigned, setAssigned] = React.useState<"all" | "me" | "unassigned">("all");
  const [kbTitle, setKbTitle] = React.useState("");
  const [kbBody, setKbBody] = React.useState("");
  const [kbCat, setKbCat] = React.useState<SupportTicketCategory>("duvida_uso");

  const q = useQuery({
    queryKey: ["admin", "support-tickets", status, priority, category, assigned],
    queryFn: () =>
      listFn({
        data: {
          ...(status ? { status } : {}),
          ...(priority ? { priority } : {}),
          ...(category ? { category } : {}),
          assigned,
        },
      }),
  });
  const metricsQ = useQuery({
    queryKey: ["admin", "support-metrics"],
    queryFn: () => metricsFn(),
  });
  const kbQ = useQuery({
    queryKey: ["admin", "support-kb"],
    queryFn: () => kbListFn(),
  });

  const createKb = useMutation({
    mutationFn: () =>
      kbCreateFn({ data: { title: kbTitle.trim(), content: kbBody.trim(), category: kbCat } }),
    onSuccess: () => {
      setKbTitle("");
      setKbBody("");
      toast.success("Artigo publicado");
      void qc.invalidateQueries({ queryKey: ["admin", "support-kb"] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha ao criar"),
  });
  const toggleKb = useMutation({
    mutationFn: (input: { id: string; isActive: boolean }) => kbActiveFn({ data: input }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin", "support-kb"] }),
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha ao atualizar"),
  });

  const items = q.data ?? [];
  const m = metricsQ.data;

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div>
        <h2 style={{ fontSize: 20, fontWeight: 600 }}>Fila de suporte</h2>
        <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
          Tickets dos workspaces. Humanos da fila são Super Admin — a IA atende primeiro.
        </p>
      </div>

      {m && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(160px, 100%), 1fr))",
            gap: 12,
          }}
        >
          <MetricCard
            label="Resolvidos só pela IA"
            value={pct(m.pctResolvedWithoutHuman)}
            hint={`${m.resolvedIaOnly} de ${m.resolvedTotal}`}
          />
          <MetricCard label="Tempo médio (IA)" value={hours(m.avgResolveMsIa)} />
          <MetricCard label="Tempo médio (humano)" value={hours(m.avgResolveMsHuman)} />
          <MetricCard label="CSAT IA" value={score(m.csatAvgIa)} />
          <MetricCard label="CSAT humano" value={score(m.csatAvgHuman)} />
          <MetricCard label="Reabertura" value={pct(m.reopenRate)} />
        </div>
      )}
      {m && m.byCategory.length > 0 && (
        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
          Por categoria:{" "}
          {m.byCategory
            .map((c) => `${CATEGORY_LABEL[c.category] ?? c.category} (${c.count})`)
            .join(" · ")}
        </div>
      )}

      <div className="flex flex-wrap" style={{ gap: 8 }}>
        <select
          style={adminInput}
          value={status}
          onChange={(e) => setStatus(e.target.value as "" | SupportTicketStatus)}
        >
          <option value="">Todos os status</option>
          {SUPPORT_TICKET_STATUSES.map((s) => (
            <option key={s} value={s}>
              {statusLabel(s, "admin")}
            </option>
          ))}
        </select>
        <select
          style={adminInput}
          value={priority}
          onChange={(e) => setPriority(e.target.value as "" | SupportTicketPriority)}
        >
          <option value="">Todas as prioridades</option>
          {SUPPORT_TICKET_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABEL[p]}
            </option>
          ))}
        </select>
        <select
          style={adminInput}
          value={category}
          onChange={(e) => setCategory(e.target.value as "" | SupportTicketCategory)}
        >
          <option value="">Todas as categorias</option>
          {SUPPORT_TICKET_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
        <select
          style={adminInput}
          value={assigned}
          onChange={(e) => setAssigned(e.target.value as "all" | "me" | "unassigned")}
        >
          <option value="all">Todos os agentes</option>
          <option value="me">Atribuídos a mim</option>
          <option value="unassigned">Não atribuídos</option>
        </select>
      </div>

      {q.error ? (
        <div style={{ ...adminCard, color: "#F87171" }}>
          {(q.error as Error).message || "Falha ao carregar a fila."}
        </div>
      ) : q.isLoading ? (
        <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Carregando…</p>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<LifeBuoy size={28} />}
          title="Fila vazia"
          description="Nenhum ticket com esses filtros."
        />
      ) : (
        <div style={{ ...adminCard, padding: 0, overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr
                style={{
                  background: "var(--bg-overlay)",
                  color: "var(--text-muted)",
                  fontSize: 11,
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                }}
              >
                <th style={{ textAlign: "left", padding: "10px 12px" }}>Assunto</th>
                <th style={{ textAlign: "left", padding: "10px 12px" }}>Workspace</th>
                <th style={{ textAlign: "left", padding: "10px 12px" }}>Status</th>
                <th style={{ textAlign: "left", padding: "10px 12px" }}>Prioridade</th>
                <th style={{ textAlign: "left", padding: "10px 12px" }}>SLA</th>
                <th style={{ textAlign: "left", padding: "10px 12px" }}>Atribuído</th>
              </tr>
            </thead>
            <tbody>
              {items.map((t) => {
                const tone = slaTone(t.sla_deadline);
                return (
                  <tr key={t.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td style={{ padding: "10px 12px" }}>
                      <Link
                        to="/super-admin/suporte/$ticketId"
                        params={{ ticketId: t.id }}
                        style={{ color: "var(--brand-400)", fontWeight: 500 }}
                      >
                        {t.subject}
                      </Link>
                      <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                        {CATEGORY_LABEL[t.category]}
                      </div>
                    </td>
                    <td style={{ padding: "10px 12px" }}>
                      <div>{t.owner_name || "—"}</div>
                      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t.owner_email}</div>
                    </td>
                    <td style={{ padding: "10px 12px" }}>
                      <Badge variant={STATUS_VARIANT[t.status]}>{statusLabel(t.status, "admin")}</Badge>
                    </td>
                    <td style={{ padding: "10px 12px" }}>
                      <Badge variant={PRIORITY_VARIANT[t.priority]}>{PRIORITY_LABEL[t.priority]}</Badge>
                    </td>
                    <td style={{ padding: "10px 12px", color: SLA_COLOR[tone], fontWeight: 500 }}>
                      {formatSla(t.sla_deadline)}
                    </td>
                    <td style={{ padding: "10px 12px", color: "var(--text-muted)" }}>
                      {t.assigned_email ?? "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <KbAdmin
        articles={kbQ.data ?? []}
        title={kbTitle}
        body={kbBody}
        category={kbCat}
        onTitle={setKbTitle}
        onBody={setKbBody}
        onCategory={setKbCat}
        creating={createKb.isPending}
        onCreate={() => createKb.mutate()}
        onToggle={(id, isActive) => toggleKb.mutate({ id, isActive })}
      />
    </div>
  );
}

function pct(n: number | null): string {
  if (n == null) return "—";
  return `${Math.round(n * 100)}%`;
}
function hours(ms: number | null): string {
  if (ms == null) return "—";
  const h = ms / 3_600_000;
  return h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : `${h.toFixed(1)} h`;
}
function score(n: number | null): string {
  if (n == null) return "—";
  return n.toFixed(1);
}

function MetricCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div style={adminCard}>
      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 600, marginTop: 6 }}>{value}</div>
      {hint && <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>{hint}</div>}
    </div>
  );
}

function KbAdmin({
  articles,
  title,
  body,
  category,
  onTitle,
  onBody,
  onCategory,
  creating,
  onCreate,
  onToggle,
}: {
  articles: Array<{ id: string; title: string; is_active: boolean; category: SupportTicketCategory | null }>;
  title: string;
  body: string;
  category: SupportTicketCategory;
  onTitle: (v: string) => void;
  onBody: (v: string) => void;
  onCategory: (v: SupportTicketCategory) => void;
  creating: boolean;
  onCreate: () => void;
  onToggle: (id: string, isActive: boolean) => void;
}) {
  return (
    <div style={{ ...adminCard, display: "flex", flexDirection: "column", gap: 12 }}>
      <h3 style={{ fontSize: 14, fontWeight: 600, margin: 0 }}>Base de conhecimento</h3>
      <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>
        A IA busca estes artigos. Desative o que estiver desatualizado.
      </p>
      <input
        style={adminInput}
        value={title}
        onChange={(e) => onTitle(e.target.value)}
        placeholder="Título"
      />
      <select
        style={adminInput}
        value={category}
        onChange={(e) => onCategory(e.target.value as SupportTicketCategory)}
      >
        {SUPPORT_TICKET_CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {CATEGORY_LABEL[c]}
          </option>
        ))}
      </select>
      <textarea
        style={{ ...adminInput, height: "auto", minHeight: 80, padding: 10 }}
        value={body}
        onChange={(e) => onBody(e.target.value)}
        placeholder="Conteúdo"
      />
      <button
        type="button"
        style={{ ...adminBtn, alignSelf: "flex-start" }}
        disabled={creating || title.trim().length < 3 || body.trim().length < 1}
        onClick={onCreate}
      >
        Publicar artigo
      </button>
      <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 6 }}>
        {articles.map((a) => (
          <li
            key={a.id}
            className="flex items-center justify-between"
            style={{ gap: 8, fontSize: 13 }}
          >
            <span style={{ opacity: a.is_active ? 1 : 0.5 }}>
              {a.title}
              {a.category && (
                <span style={{ color: "var(--text-muted)", marginLeft: 8 }}>
                  {CATEGORY_LABEL[a.category]}
                </span>
              )}
            </span>
            <button
              type="button"
              style={adminBtnGhost}
              onClick={() => onToggle(a.id, !a.is_active)}
            >
              {a.is_active ? "Desativar" : "Ativar"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
