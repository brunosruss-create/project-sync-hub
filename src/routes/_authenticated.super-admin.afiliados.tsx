import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { adminBtn, adminBtnGhost, adminCard, adminInput } from "./_authenticated.super-admin";
import {
  createAdminAffiliate,
  listAdminAffiliates,
  listAdminPayable,
  markAdminPaid,
  resendAdminAffiliateInvite,
  setAdminAffiliateStatus,
  updateAdminAffiliateRates,
} from "@/lib/affiliates.functions";
import type { AffiliateRow } from "@/features/affiliates/affiliate-row";
import {
  affiliatePublicLink,
  bpsToPercent,
  canShowSalesLink,
  COMMISSION_KIND_LABEL,
  percentToBps,
} from "@/lib/affiliate-commission";

export const Route = createFileRoute("/_authenticated/super-admin/afiliados")({
  component: SuperAdminAffiliatesPage,
});

function brl(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

const hint: React.CSSProperties = {
  fontSize: 13,
  color: "var(--text-muted)",
  margin: "0 0 10px",
  lineHeight: 1.5,
};

const fieldLabel: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 4,
  fontSize: 12,
  color: "var(--text-muted)",
};

function SuperAdminAffiliatesPage() {
  const qc = useQueryClient();
  const listFn = useServerFn(listAdminAffiliates);
  const createFn = useServerFn(createAdminAffiliate);
  const resendFn = useServerFn(resendAdminAffiliateInvite);
  const ratesFn = useServerFn(updateAdminAffiliateRates);
  const statusFn = useServerFn(setAdminAffiliateStatus);
  const payableFn = useServerFn(listAdminPayable);
  const payFn = useServerFn(markAdminPaid);

  const listQ = useQuery({ queryKey: ["admin", "affiliates"], queryFn: () => listFn() });
  const payQ = useQuery({ queryKey: ["admin", "affiliate-payable"], queryFn: () => payableFn() });

  const [email, setEmail] = React.useState("");
  const [firstPct, setFirstPct] = React.useState("");
  const [recPct, setRecPct] = React.useState("");
  const [paidRef, setPaidRef] = React.useState("");
  const [selected, setSelected] = React.useState<string[]>([]);

  const affiliates = listQ.data?.affiliates ?? [];
  const payable = payQ.data?.payable ?? [];
  const paidHistory = payQ.data?.paid ?? [];
  const payableTotal = payable.reduce(
    (s, r) => s + (r.kind === "void_adjust" ? -r.commission_cents : r.commission_cents),
    0,
  );
  const showPayout = payable.length > 0 || paidHistory.length > 0;

  const createM = useMutation({
    mutationFn: () => {
      if (firstPct.trim() === "" || recPct.trim() === "") {
        throw new Error("Informe as duas porcentagens.");
      }
      return createFn({
        data: {
          email,
          firstMonthBps: percentToBps(firstPct),
          recurringBps: percentToBps(recPct),
        },
      });
    },
    onSuccess: () => {
      toast.success("Convite enviado. Peça para a pessoa olhar o e-mail.");
      setEmail("");
      setFirstPct("");
      setRecPct("");
      void qc.invalidateQueries({ queryKey: ["admin", "affiliates"] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha"),
  });

  const resendM = useMutation({
    mutationFn: (id: string) => resendFn({ data: { id } }),
    onSuccess: () => toast.success("Convite reenviado"),
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha"),
  });

  const payM = useMutation({
    mutationFn: () =>
      payFn({ data: { ids: selected.length ? selected : payable.map((p) => p.id), paidRef } }),
    onSuccess: (res) => {
      toast.success(`${res.count} comissão(ões) marcadas como pagas`);
      setPaidRef("");
      setSelected([]);
      void qc.invalidateQueries({ queryKey: ["admin", "affiliate-payable"] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha"),
  });

  return (
    <div className="flex flex-col" style={{ gap: 16, maxWidth: 720 }}>
      <div>
        <h2 style={{ fontSize: 20, fontWeight: 600 }}>Afiliados</h2>
        <p style={{ ...hint, marginTop: 6, marginBottom: 0 }}>
          Aqui você só convida: e-mail e as duas porcentagens. CPF, telefone e chave PIX a pessoa
          preenche sozinha depois de abrir o e-mail. O link de venda só nasce nesse momento.
        </p>
      </div>

      <div style={adminCard}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Convidar</div>
        <p style={hint}>Exemplo: 30 na 1ª mensalidade do cliente e 10 nas seguintes.</p>
        <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr", gap: 8 }}>
          <label style={fieldLabel}>
            E-mail
            <input
              style={adminInput}
              type="email"
              placeholder="nome@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label style={fieldLabel}>
            % na 1ª mensalidade
            <input
              style={adminInput}
              type="number"
              min={0}
              max={100}
              step="0.01"
              placeholder="30"
              value={firstPct}
              onChange={(e) => setFirstPct(e.target.value)}
            />
          </label>
          <label style={fieldLabel}>
            % nas seguintes
            <input
              style={adminInput}
              type="number"
              min={0}
              max={100}
              step="0.01"
              placeholder="10"
              value={recPct}
              onChange={(e) => setRecPct(e.target.value)}
            />
          </label>
        </div>
        <button
          type="button"
          style={{ ...adminBtn, marginTop: 12 }}
          disabled={createM.isPending}
          onClick={() => createM.mutate()}
        >
          Enviar convite
        </button>
      </div>

      <div style={adminCard}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Convites</div>
        {listQ.isLoading ? (
          <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Carregando…</p>
        ) : affiliates.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Nenhum convite ainda.</p>
        ) : (
          affiliates.map((a) => (
            <AffiliateAdminRow
              key={a.id}
              affiliate={a}
              resending={resendM.isPending}
              onResend={() => resendM.mutate(a.id)}
              onRates={(p) =>
                ratesFn({ data: p }).then(() => {
                  toast.success("Porcentagens atualizadas");
                  void qc.invalidateQueries({ queryKey: ["admin", "affiliates"] });
                })
              }
              onStatus={(status) =>
                statusFn({ data: { id: a.id, status } }).then(() => {
                  toast.success("Status atualizado");
                  void qc.invalidateQueries({ queryKey: ["admin", "affiliates"] });
                })
              }
            />
          ))
        )}
      </div>

      {showPayout ? (
        <div style={adminCard}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
            Comissões para você pagar {brl(payableTotal)}
          </div>
          <p style={hint}>
            Isso não é o cadastro do afiliado. É o PIX que você manda para a pessoa depois que o
            cliente dela assinou.
          </p>
          {payable.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Nada pendente agora.</p>
          ) : (
            <ul style={{ listStyle: "none", padding: 0, margin: "0 0 12px", fontSize: 13 }}>
              {payable.map((r) => (
                <li
                  key={r.id}
                  style={{ display: "flex", gap: 8, padding: "6px 0", borderBottom: "1px solid var(--border)" }}
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(r.id)}
                    onChange={(e) =>
                      setSelected((prev) =>
                        e.target.checked ? [...prev, r.id] : prev.filter((id) => id !== r.id),
                      )
                    }
                  />
                  <span>
                    {r.affiliate_name} · {COMMISSION_KIND_LABEL[r.kind]} ·{" "}
                    {brl(r.kind === "void_adjust" ? -r.commission_cents : r.commission_cents)}
                    {r.pix_key ? ` · chave ${r.pix_key}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {payable.length > 0 ? (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input
                style={{ ...adminInput, minWidth: 240 }}
                placeholder="Comprovante do PIX que você enviou"
                value={paidRef}
                onChange={(e) => setPaidRef(e.target.value)}
              />
              <button
                type="button"
                style={adminBtn}
                disabled={payM.isPending}
                onClick={() => payM.mutate()}
              >
                Marquei como pago
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const STATUS_LABEL: Record<AffiliateRow["status"], string> = {
  invited: "Aguardando a pessoa se cadastrar",
  active: "Cadastro feito",
  blocked: "Bloqueado",
};

function AffiliateAdminRow({
  affiliate: a,
  resending,
  onResend,
  onRates,
  onStatus,
}: {
  affiliate: AffiliateRow;
  resending: boolean;
  onResend: () => void;
  onRates: (p: {
    id: string;
    firstMonthBps: number;
    recurringBps: number;
    payoutDay: number | null;
  }) => Promise<unknown>;
  onStatus: (status: "active" | "blocked") => Promise<unknown>;
}) {
  const [firstPct, setFirstPct] = React.useState(String(bpsToPercent(a.first_month_bps)));
  const [recPct, setRecPct] = React.useState(String(bpsToPercent(a.recurring_bps)));
  const showLink = canShowSalesLink(a.status, a.code);
  const link = a.code ? affiliatePublicLink(a.code) : "";
  const personLabel = a.person_type === "pj" ? "PJ" : a.person_type === "pf" ? "PF" : null;
  return (
    <div style={{ borderTop: "1px solid var(--border)", padding: "12px 0" }}>
      <div className="flex items-center" style={{ gap: 8, flexWrap: "wrap" }}>
        <strong style={{ fontSize: 14 }}>{a.legal_name || a.email}</strong>
        <Badge variant={a.status === "blocked" ? "danger" : a.status === "active" ? "success" : "neutral"}>
          {STATUS_LABEL[a.status]}
        </Badge>
        {a.legal_name ? (
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{a.email}</span>
        ) : null}
      </div>

      {a.onboarded_at ? (
        <p style={{ fontSize: 12, margin: "8px 0 0", color: "var(--text-muted)" }}>
          Dados que a pessoa preencheu: {personLabel ?? "—"}
          {a.legal_name ? ` · ${a.legal_name}` : ""}
          {a.tax_id ? ` · ${a.tax_id}` : ""}
          {a.phone ? ` · ${a.phone}` : ""}
          {a.pix_key ? ` · PIX ${a.pix_key}` : ""}
        </p>
      ) : (
        <p style={{ fontSize: 12, margin: "8px 0 0", color: "var(--text-muted)" }}>
          Esperando ela abrir o e-mail e preencher o cadastro.
        </p>
      )}

      {showLink ? (
        <p style={{ fontSize: 12, margin: "8px 0 0" }}>
          Link de venda: {link}{" "}
          <button
            type="button"
            style={{ ...adminBtnGhost, marginLeft: 8, height: 26, padding: "0 8px" }}
            onClick={() => {
              void navigator.clipboard.writeText(link);
              toast.success("Link copiado");
            }}
          >
            Copiar
          </button>
        </p>
      ) : null}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end", marginTop: 10 }}>
        <label style={fieldLabel}>
          % 1ª
          <input
            style={{ ...adminInput, width: 80 }}
            type="number"
            min={0}
            max={100}
            step="0.01"
            value={firstPct}
            onChange={(e) => setFirstPct(e.target.value)}
          />
        </label>
        <label style={fieldLabel}>
          % seguintes
          <input
            style={{ ...adminInput, width: 80 }}
            type="number"
            min={0}
            max={100}
            step="0.01"
            value={recPct}
            onChange={(e) => setRecPct(e.target.value)}
          />
        </label>
        <button
          type="button"
          style={adminBtnGhost}
          onClick={() =>
            void onRates({
              id: a.id,
              firstMonthBps: percentToBps(firstPct),
              recurringBps: percentToBps(recPct),
              payoutDay: a.payout_day,
            }).catch((e) => toast.error(e instanceof Error ? e.message : "Falha"))
          }
        >
          Salvar %
        </button>
        {a.status !== "blocked" ? (
          <button type="button" style={adminBtnGhost} disabled={resending} onClick={onResend}>
            Reenviar e-mail
          </button>
        ) : null}
        {a.status !== "blocked" ? (
          <button type="button" style={adminBtnGhost} onClick={() => void onStatus("blocked")}>
            Bloquear
          </button>
        ) : (
          <button type="button" style={adminBtnGhost} onClick={() => void onStatus("active")}>
            Reativar
          </button>
        )}
      </div>
    </div>
  );
}
