import * as React from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { completeMyAffiliateOnboarding, getAffiliatePanel } from "@/lib/affiliates.functions";
import type { AffiliatePersonType } from "@/lib/affiliate-commission";

export const Route = createFileRoute("/_authenticated/afiliado/onboarding")({
  component: AffiliateOnboardingPage,
});

function AffiliateOnboardingPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const panelFn = useServerFn(getAffiliatePanel);
  const completeFn = useServerFn(completeMyAffiliateOnboarding);
  const q = useQuery({ queryKey: ["affiliate", "panel"], queryFn: () => panelFn() });

  const [personType, setPersonType] = React.useState<AffiliatePersonType>("pf");
  const [legalName, setLegalName] = React.useState("");
  const [taxId, setTaxId] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [pixType, setPixType] = React.useState("aleatoria");
  const [pixKey, setPixKey] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [password2, setPassword2] = React.useState("");

  React.useEffect(() => {
    const a = q.data?.affiliate;
    if (!a) return;
    if (a.person_type) setPersonType(a.person_type);
    if (a.legal_name) setLegalName(a.legal_name);
    if (a.tax_id) setTaxId(a.tax_id);
    if (a.phone) setPhone(a.phone);
    if (a.pix_key) setPixKey(a.pix_key);
    if (a.pix_key_type) setPixType(a.pix_key_type);
  }, [q.data]);

  React.useEffect(() => {
    if (q.data?.affiliate && !q.data.needsOnboarding) {
      void navigate({ to: "/afiliado" });
    }
  }, [q.data, navigate]);

  const m = useMutation({
    mutationFn: () => {
      if (password && password !== password2) {
        throw new Error("As senhas não coincidem.");
      }
      return completeFn({
        data: {
          personType,
          legalName,
          taxId,
          phone,
          pixKey,
          pixKeyType: pixType,
          password: password || undefined,
        },
      });
    },
    onSuccess: () => {
      toast.success("Cadastro concluído. Seu link de venda está liberado.");
      void qc.invalidateQueries({ queryKey: ["affiliate"] });
      void navigate({ to: "/afiliado" });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha"),
  });

  if (q.isLoading) {
    return <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Carregando…</p>;
  }
  if (q.error || !q.data?.affiliate) {
    return (
      <p style={{ fontSize: 14, color: "var(--danger)" }}>
        {(q.error as Error | undefined)?.message || "Este convite não é válido."}
      </p>
    );
  }

  return (
    <div className="flex flex-col" style={{ gap: 16, maxWidth: 520 }}>
      <div>
        <h1 style={{ fontSize: 22, fontWeight: 600 }}>Complete seu cadastro</h1>
        <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
          Dados de quem recebe o PIX. O link de venda só libera depois disto.
        </p>
      </div>

      <label style={label}>
        Tipo
        <select
          style={input}
          value={personType}
          onChange={(e) => setPersonType(e.target.value as AffiliatePersonType)}
        >
          <option value="pf">Pessoa física</option>
          <option value="pj">Pessoa jurídica</option>
        </select>
      </label>
      <label style={label}>
        {personType === "pj" ? "Razão social" : "Nome completo"}
        <input style={input} value={legalName} onChange={(e) => setLegalName(e.target.value)} />
      </label>
      <label style={label}>
        {personType === "pj" ? "CNPJ" : "CPF"}
        <input style={input} value={taxId} onChange={(e) => setTaxId(e.target.value)} />
      </label>
      <label style={label}>
        Telefone
        <input style={input} value={phone} onChange={(e) => setPhone(e.target.value)} />
      </label>
      <label style={label}>
        Tipo da chave PIX
        <select style={input} value={pixType} onChange={(e) => setPixType(e.target.value)}>
          <option value="cpf">CPF</option>
          <option value="cnpj">CNPJ</option>
          <option value="email">E-mail</option>
          <option value="phone">Celular</option>
          <option value="aleatoria">Aleatória</option>
        </select>
      </label>
      <label style={label}>
        Chave PIX
        <input style={input} value={pixKey} onChange={(e) => setPixKey(e.target.value)} />
      </label>
      <label style={label}>
        Senha de acesso (mín. 8)
        <input
          style={input}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <label style={label}>
        Confirmar senha
        <input
          style={input}
          type="password"
          value={password2}
          onChange={(e) => setPassword2(e.target.value)}
        />
      </label>
      <button type="button" style={btn} disabled={m.isPending} onClick={() => m.mutate()}>
        {m.isPending ? "Salvando…" : "Concluir e liberar meu link"}
      </button>
    </div>
  );
}

const label: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 4, fontSize: 12 };
const input: React.CSSProperties = {
  height: 36,
  padding: "0 10px",
  borderRadius: "var(--radius-control)",
  border: "1px solid var(--border)",
  background: "var(--bg-surface)",
  color: "var(--text-primary)",
  fontSize: 13,
};
const btn: React.CSSProperties = {
  height: 38,
  border: 0,
  borderRadius: "var(--radius-control)",
  background: "var(--brand-400)",
  color: "#fff",
  fontWeight: 600,
  cursor: "pointer",
};
