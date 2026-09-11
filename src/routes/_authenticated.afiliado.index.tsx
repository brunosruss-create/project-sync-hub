import * as React from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { bindMyClient, getAffiliatePanel, saveMyAffiliatePix } from "@/lib/affiliates.functions";
import {
  affiliatePublicLink,
  canShowSalesLink,
  COMMISSION_KIND_LABEL,
  COMMISSION_STATUS_LABEL,
} from "@/lib/affiliate-commission";
import { PRODUCT_PLAN_LABELS, type ProductPlanId } from "@/lib/workspace-plan";

export const Route = createFileRoute("/_authenticated/afiliado/")({
  component: AffiliateHomePage,
});

function brl(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function planLabel(plan: string | null) {
  if (plan === "comecar" || plan === "recepcao" || plan === "operacao") {
    return PRODUCT_PLAN_LABELS[plan as ProductPlanId];
  }
  return plan || "—";
}

function AffiliateHomePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const panelFn = useServerFn(getAffiliatePanel);
  const pixFn = useServerFn(saveMyAffiliatePix);
  const bindFn = useServerFn(bindMyClient);
  const q = useQuery({ queryKey: ["affiliate", "panel"], queryFn: () => panelFn() });
  const [pixKey, setPixKey] = React.useState("");
  const [pixType, setPixType] = React.useState("aleatoria");
  const [clientEmail, setClientEmail] = React.useState("");

  React.useEffect(() => {
    if (q.data?.needsOnboarding) {
      void navigate({ to: "/afiliado/onboarding" });
    }
  }, [q.data?.needsOnboarding, navigate]);

  React.useEffect(() => {
    if (q.data?.affiliate?.pix_key) setPixKey(q.data.affiliate.pix_key);
    if (q.data?.affiliate?.pix_key_type) setPixType(q.data.affiliate.pix_key_type);
  }, [q.data]);

  const pixM = useMutation({
    mutationFn: () => pixFn({ data: { pixKey, pixKeyType: pixType } }),
    onSuccess: () => {
      toast.success("Chave PIX salva");
      void qc.invalidateQueries({ queryKey: ["affiliate", "panel"] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha"),
  });

  const bindM = useMutation({
    mutationFn: () => bindFn({ data: { email: clientEmail } }),
    onSuccess: () => {
      toast.success("Cliente vinculado");
      setClientEmail("");
      void qc.invalidateQueries({ queryKey: ["affiliate", "panel"] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha"),
  });

  if (q.isLoading || q.data?.needsOnboarding) {
    return <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Carregando…</p>;
  }
  if (q.error || !q.data?.affiliate) {
    return (
      <p style={{ fontSize: 14, color: "var(--danger)" }}>
        {(q.error as Error | undefined)?.message || "Este login não é de afiliado."}
      </p>
    );
  }

  const { affiliate, nextPayout, clients, totals, commissions } = q.data;
  const showLink = canShowSalesLink(affiliate.status, affiliate.code);
  const link = affiliate.code ? affiliatePublicLink(affiliate.code) : "";
  const nextLabel = new Date(nextPayout).toLocaleDateString("pt-BR", { timeZone: "UTC" });

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div>
        <h1 style={{ fontSize: 22, fontWeight: 600 }}>{affiliate.legal_name || affiliate.name}</h1>
        <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
          Próximo repasse: <strong>{nextLabel}</strong> · 1ª {affiliate.first_month_bps / 100}% ·
          recorrência {affiliate.recurring_bps / 100}%
        </p>
      </div>

      <section style={card}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Seu link</div>
        {showLink ? (
          <>
            <p style={{ fontSize: 14, wordBreak: "break-all" }}>{link}</p>
            <button
              type="button"
              style={ghostBtn}
              onClick={() => {
                void navigator.clipboard.writeText(link);
                toast.success("Link copiado");
              }}
            >
              Copiar
            </button>
          </>
        ) : (
          <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
            O link de venda libera quando o cadastro de recebedor estiver completo.
          </p>
        )}
      </section>

      <section style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 8 }}>
        <Stat label="Em garantia (hold)" value={brl(totals.holdCents)} />
        <Stat label="Neste lote" value={brl(totals.batchCents)} />
        <Stat label="Já pago" value={brl(totals.paidCents)} />
      </section>

      <section style={card}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Chave PIX</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <select style={input} value={pixType} onChange={(e) => setPixType(e.target.value)}>
            <option value="cpf">CPF</option>
            <option value="cnpj">CNPJ</option>
            <option value="email">E-mail</option>
            <option value="phone">Celular</option>
            <option value="aleatoria">Aleatória</option>
          </select>
          <input style={{ ...input, minWidth: 220 }} value={pixKey} onChange={(e) => setPixKey(e.target.value)} />
          <button type="button" style={btn} disabled={pixM.isPending} onClick={() => pixM.mutate()}>
            Salvar
          </button>
        </div>
      </section>

      {affiliate.status === "active" ? (
        <section style={card}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
            Venda X1 (cliente ainda sem pagar)
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input
              style={{ ...input, minWidth: 240 }}
              placeholder="E-mail do cliente"
              value={clientEmail}
              onChange={(e) => setClientEmail(e.target.value)}
            />
            <button type="button" style={btn} disabled={bindM.isPending} onClick={() => bindM.mutate()}>
              Vincular
            </button>
          </div>
        </section>
      ) : null}

      <section style={card}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Clientes</div>
        {clients.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Nenhum cliente atribuído ainda.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {clients.map((c) => (
              <div key={c.workspaceOwnerId} style={{ borderTop: "1px solid var(--border)", paddingTop: 8 }}>
                <div className="flex items-center" style={{ gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 14 }}>{c.name || c.email || "Cliente"}</strong>
                  <Badge variant="neutral">{c.subscriptionStatus || "—"}</Badge>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{planLabel(c.plan)}</span>
                </div>
                <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "4px 0 0" }}>
                  {c.email || "—"}
                  {c.phone ? ` · ${c.phone}` : ""}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section style={card}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Comissões</div>
        {commissions.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Nenhuma fatura ainda.</p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, margin: 0, fontSize: 13 }}>
            {commissions.map((c) => (
              <li
                key={c.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "6px 0",
                  borderTop: "1px solid var(--border)",
                }}
              >
                <span>
                  {COMMISSION_KIND_LABEL[c.kind]} · {COMMISSION_STATUS_LABEL[c.status]}
                </span>
                <span>{brl(c.kind === "void_adjust" ? -c.commission_cents : c.commission_cents)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div style={card}>
      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{label}</div>
      <div style={{ fontSize: 16, fontWeight: 600, marginTop: 4 }}>{value}</div>
    </div>
  );
}

const card: React.CSSProperties = {
  background: "var(--bg-surface)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius-card)",
  padding: 14,
};

const input: React.CSSProperties = {
  height: 34,
  padding: "0 10px",
  borderRadius: "var(--radius-control)",
  border: "1px solid var(--border)",
  background: "var(--bg-surface)",
  color: "var(--text-primary)",
  fontSize: 13,
};

const btn: React.CSSProperties = {
  height: 34,
  padding: "0 12px",
  borderRadius: "var(--radius-control)",
  background: "var(--brand-400)",
  color: "#fff",
  fontSize: 12,
  fontWeight: 500,
  border: 0,
  cursor: "pointer",
};

const ghostBtn: React.CSSProperties = {
  ...btn,
  background: "transparent",
  border: "1px solid var(--border)",
  color: "var(--text-primary)",
  marginTop: 8,
};
