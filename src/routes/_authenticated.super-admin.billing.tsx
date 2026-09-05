import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  ensureStripeCatalogAdmin,
  getStripeAdminSettings,
  saveStripeAdminSettings,
} from "@/lib/stripe-admin.functions";
import { adminBtn, adminCard, adminInput } from "./_authenticated.super-admin";

export const Route = createFileRoute("/_authenticated/super-admin/billing")({
  component: BillingAdmin,
});

function BillingAdmin() {
  const qc = useQueryClient();
  const loadFn = useServerFn(getStripeAdminSettings);
  const saveFn = useServerFn(saveStripeAdminSettings);
  const catalogFn = useServerFn(ensureStripeCatalogAdmin);
  const q = useQuery({ queryKey: ["stripe-admin"], queryFn: () => loadFn() });
  const [secretKey, setSecretKey] = React.useState("");
  const [webhookSecret, setWebhookSecret] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [creating, setCreating] = React.useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await saveFn({
        data: {
          ...(secretKey.trim() ? { secretKey: secretKey.trim() } : {}),
          ...(webhookSecret.trim() ? { webhookSecret: webhookSecret.trim() } : {}),
        },
      });
      setSecretKey("");
      setWebhookSecret("");
      toast.success("Chaves salvas. Elas não ficam visíveis de novo.");
      await qc.invalidateQueries({ queryKey: ["stripe-admin"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  };

  const createCatalog = async () => {
    setCreating(true);
    try {
      const result = await catalogFn();
      toast.success("Planos criados no Stripe.");
      await qc.invalidateQueries({ queryKey: ["stripe-admin"] });
      return result;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível criar os planos.");
    } finally {
      setCreating(false);
    }
  };

  if (q.isLoading) {
    return <p style={{ fontSize: 13, opacity: 0.6 }}>Carregando…</p>;
  }

  const data = q.data;

  return (
    <div className="flex flex-col" style={{ gap: 16, maxWidth: 640 }}>
      <div>
        <h2 style={{ fontSize: 20, fontWeight: 600 }}>Cobrança Stripe</h2>
        <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
          Cole as chaves do Sandbox aqui. Não precisa de PowerShell: o app cria os 3 planos.
        </p>
      </div>

      <div style={adminCard}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Status</div>
            <div style={{ marginTop: 6 }}>
              {data?.ready ? (
                <Badge variant="success">
                  <CheckCircle2 size={11} aria-hidden />
                  Pronto para receber assinatura
                </Badge>
              ) : (
                <Badge variant="warning">
                  <AlertTriangle size={11} aria-hidden />
                  Falta chave, webhook ou criar os planos
                </Badge>
              )}
            </div>
          </div>
        </div>
      </div>

      <div style={adminCard}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>1. Colar as chaves</div>
        <Field label="Secret key (Developers → API keys)">
          <input
            type="password"
            style={adminInput}
            value={secretKey}
            onChange={(e) => setSecretKey(e.target.value)}
            placeholder={data?.secretKey ? `Salva (${data.secretKey})` : "sk_test_…"}
            autoComplete="off"
          />
        </Field>
        <Field label="Signing secret do webhook (destination chatzen)">
          <input
            type="password"
            style={adminInput}
            value={webhookSecret}
            onChange={(e) => setWebhookSecret(e.target.value)}
            placeholder={data?.webhookSecret ? `Salvo (${data.webhookSecret})` : "whsec_…"}
            autoComplete="off"
          />
        </Field>
        <button style={adminBtn} onClick={() => void save()} disabled={saving}>
          {saving ? "Salvando…" : "Salvar chaves"}
        </button>
      </div>

      <div style={adminCard}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>2. Criar os planos</div>
        <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "0 0 12px" }}>
          Cria Começar (R$ 197), Recepção (R$ 297) e Operação (R$ 497) no Stripe e guarda os IDs.
        </p>
        <button
          style={adminBtn}
          onClick={() => void createCatalog()}
          disabled={creating || !data?.secretKey}
        >
          {creating ? "Criando…" : data?.catalogReady ? "Atualizar planos" : "Criar planos no Stripe"}
        </button>
        <ul style={{ margin: "12px 0 0", paddingLeft: 18, fontSize: 12, color: "var(--text-muted)" }}>
          <li>Chave secreta: {data?.secretKey ? "ok" : "falta"}</li>
          <li>Webhook: {data?.webhookReady ? "ok" : "falta colar o whsec_"}</li>
          <li>Planos: {data?.catalogReady ? "ok" : "ainda não criados"}</li>
          <li>Retorno do Checkout: {data?.appUrl ?? "—"}</li>
          {data?.prices.comecar ? <li>Começar: {data.prices.comecar}</li> : null}
          {data?.prices.recepcao ? <li>Recepção: {data.prices.recepcao}</li> : null}
          {data?.prices.operacao ? <li>Operação: {data.prices.operacao}</li> : null}
        </ul>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col" style={{ gap: 4, marginBottom: 12 }}>
      <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{label}</span>
      {children}
    </label>
  );
}
