import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { adminBtn, adminBtnGhost, adminCard, adminInput } from "./_authenticated.super-admin";
import {
  bindAdminAttribution,
  createAdminAffiliate,
  listAdminAffiliates,
  listAdminPayable,
  markAdminPaid,
  resendAdminAffiliateInvite,
  setAdminAffiliateStatus,
  setAdminPayoutDay,
  updateAdminAffiliateRates,
} from "@/lib/affiliates.functions";
import type { AffiliateRow } from "@/features/affiliates/affiliate-row";
import {
  affiliatePublicLink,
  canShowSalesLink,
  COMMISSION_KIND_LABEL,
} from "@/lib/affiliate-commission";

export const Route = createFileRoute("/_authenticated/super-admin/afiliados")({
  component: SuperAdminAffiliatesPage,
});

function brl(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function SuperAdminAffiliatesPage() {
  const qc = useQueryClient();
  const listFn = useServerFn(listAdminAffiliates);
  const createFn = useServerFn(createAdminAffiliate);
  const resendFn = useServerFn(resendAdminAffiliateInvite);
  const ratesFn = useServerFn(updateAdminAffiliateRates);
  const statusFn = useServerFn(setAdminAffiliateStatus);
  const dayFn = useServerFn(setAdminPayoutDay);
  const bindFn = useServerFn(bindAdminAttribution);
  const payableFn = useServerFn(listAdminPayable);
  const payFn = useServerFn(markAdminPaid);

  const listQ = useQuery({ queryKey: ["admin", "affiliates"], queryFn: () => listFn() });
  const payQ = useQuery({ queryKey: ["admin", "affiliate-payable"], queryFn: () => payableFn() });

  const [email, setEmail] = React.useState("");
  const [firstBps, setFirstBps] = React.useState("");
  const [recBps, setRecBps] = React.useState("");
  const [payoutDay, setPayoutDay] = React.useState(10);
  const [bindEmail, setBindEmail] = React.useState("");
  const [bindAff, setBindAff] = React.useState("");
  const [paidRef, setPaidRef] = React.useState("");
  const [selected, setSelected] = React.useState<string[]>([]);

  const affiliates = listQ.data?.affiliates ?? [];
  const globalDay = listQ.data?.payoutDay ?? 10;
  const payable = payQ.data?.payable ?? [];
  const paidHistory = payQ.data?.paid ?? [];

  React.useEffect(() => {
    if (listQ.data?.payoutDay) setPayoutDay(listQ.data.payoutDay);
  }, [listQ.data?.payoutDay]);
  const payableTotal = payable.reduce(
    (s, r) => s + (r.kind === "void_adjust" ? -r.commission_cents : r.commission_cents),
    0,
  );

  const createM = useMutation({
    mutationFn: () => {
      if (firstBps.trim() === "" || recBps.trim() === "") {
        throw new Error("Informe as duas taxas em bps.");
      }
      return createFn({
        data: {
          email,
          firstMonthBps: Number(firstBps),
          recurringBps: Number(recBps),
        },
      });
    },
    onSuccess: () => {
      toast.success("Convite enviado");
      setEmail("");
      setFirstBps("");
      setRecBps("");
      void qc.invalidateQueries({ queryKey: ["admin", "affiliates"] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha"),
  });

  const resendM = useMutation({
    mutationFn: (id: string) => resendFn({ data: { id } }),
    onSuccess: () => toast.success("Convite reenviado"),
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha"),
  });

  const dayM = useMutation({
    mutationFn: () => dayFn({ data: { payoutDay } }),
    onSuccess: () => {
      toast.success("Dia de repasse salvo");
      void qc.invalidateQueries({ queryKey: ["admin", "affiliates"] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha"),
  });

  const bindM = useMutation({
    mutationFn: () => bindFn({ data: { email: bindEmail, affiliateId: bindAff } }),
    onSuccess: () => {
      toast.success("Vínculo X1 gravado");
      setBindEmail("");
      void qc.invalidateQueries({ queryKey: ["admin", "affiliates"] });
    },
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
      void qc.invalidateQueries({ queryKey: ["admin", "affiliates"] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha"),
  });

  return (
    <div className="flex flex-col" style={{ gap: 16, maxWidth: 880 }}>
      <div>
        <h2 style={{ fontSize: 20, fontWeight: 600 }}>Afiliados</h2>
        <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
          Convite só com e-mail e taxas (bps: 1000 = 10%). O afiliado define senha, PF/PJ e PIX.
          O link /r/ só libera depois do cadastro.
        </p>
      </div>

      <div style={adminCard}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
          <label style={{ fontSize: 12 }}>
            Dia do repasse (1–28)
            <input
              style={{ ...adminInput, display: "block", marginTop: 4, width: 80 }}
              type="number"
              min={1}
              max={28}
              value={payoutDay}
              onChange={(e) => setPayoutDay(Number(e.target.value))}
            />
          </label>
          <button type="button" style={adminBtn} disabled={dayM.isPending} onClick={() => dayM.mutate()}>
            Salvar dia
          </button>
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Atual: dia {globalDay}</span>
        </div>
      </div>

      <div style={adminCard}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>Convidar</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
          <input
            style={adminInput}
            type="email"
            placeholder="E-mail"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <input
            style={adminInput}
            type="number"
            placeholder="bps 1ª (obrigatório)"
            value={firstBps}
            onChange={(e) => setFirstBps(e.target.value)}
          />
          <input
            style={adminInput}
            type="number"
            placeholder="bps recorrência (obrigatório)"
            value={recBps}
            onChange={(e) => setRecBps(e.target.value)}
          />
        </div>
        <button
          type="button"
          style={{ ...adminBtn, marginTop: 10 }}
          disabled={createM.isPending}
          onClick={() => createM.mutate()}
        >
          Enviar convite
        </button>
      </div>

      <div style={adminCard}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>
          Vínculo X1 (e-mail ainda sem pagamento)
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            style={{ ...adminInput, minWidth: 220 }}
            placeholder="E-mail do cliente"
            value={bindEmail}
            onChange={(e) => setBindEmail(e.target.value)}
          />
          <select style={adminInput} value={bindAff} onChange={(e) => setBindAff(e.target.value)}>
            <option value="">Afiliado…</option>
            {affiliates
              .filter((a) => a.status === "active")
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.legal_name || a.name}
                  {a.code ? ` (${a.code})` : ""}
                </option>
              ))}
          </select>
          <button type="button" style={adminBtn} disabled={bindM.isPending || !bindAff} onClick={() => bindM.mutate()}>
            Vincular
          </button>
        </div>
      </div>

      <div style={adminCard}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
          Lote a pagar agora {brl(payableTotal)}
        </div>
        {payable.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
            Nada liberado neste ciclo (hold ou ainda não chegou o dia).
          </p>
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
                    setSelected((prev) => (e.target.checked ? [...prev, r.id] : prev.filter((id) => id !== r.id)))
                  }
                />
                <span>
                  {r.affiliate_name} · {COMMISSION_KIND_LABEL[r.kind]} ·{" "}
                  {brl(r.kind === "void_adjust" ? -r.commission_cents : r.commission_cents)}
                  {r.pix_key ? ` · PIX ${r.pix_key}` : " · sem PIX"}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            style={{ ...adminInput, minWidth: 240 }}
            placeholder="Comprovante PIX (obrigatório)"
            value={paidRef}
            onChange={(e) => setPaidRef(e.target.value)}
          />
          <button type="button" style={adminBtn} disabled={payM.isPending || !payable.length} onClick={() => payM.mutate()}>
            Marcar pago
          </button>
        </div>
      </div>

      <div style={adminCard}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Histórico pago</div>
        {paidHistory.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Nenhum PIX marcado ainda.</p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, margin: 0, fontSize: 13 }}>
            {paidHistory.map((r) => (
              <li key={r.id} style={{ padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
                {r.affiliate_name} · {COMMISSION_KIND_LABEL[r.kind]} ·{" "}
                {brl(r.kind === "void_adjust" ? -r.commission_cents : r.commission_cents)}
                {r.paid_ref ? ` · ${r.paid_ref}` : ""}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div style={adminCard}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>Cadastro</div>
        {listQ.isLoading ? (
          <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Carregando…</p>
        ) : (
          affiliates.map((a) => (
            <AffiliateAdminRow
              key={a.id}
              affiliate={a}
              resending={resendM.isPending}
              onResend={() => resendM.mutate(a.id)}
              onRates={(p) =>
                ratesFn({ data: p }).then(() => {
                  toast.success("Taxas atualizadas");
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
    </div>
  );
}

const STATUS_LABEL: Record<AffiliateRow["status"], string> = {
  invited: "convidado",
  active: "ativo",
  blocked: "bloqueado",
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
  const [first, setFirst] = React.useState(a.first_month_bps);
  const [rec, setRec] = React.useState(a.recurring_bps);
  const showLink = canShowSalesLink(a.status, a.code);
  const link = a.code ? affiliatePublicLink(a.code) : "";
  const personLabel = a.person_type === "pj" ? "PJ" : a.person_type === "pf" ? "PF" : null;
  return (
    <div style={{ borderTop: "1px solid var(--border)", padding: "10px 0" }}>
      <div className="flex items-center" style={{ gap: 8, flexWrap: "wrap" }}>
        <strong style={{ fontSize: 14 }}>{a.legal_name || a.name}</strong>
        <Badge variant={a.status === "blocked" ? "danger" : a.status === "active" ? "success" : "neutral"}>
          {STATUS_LABEL[a.status]}
        </Badge>
        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{a.email}</span>
      </div>
      <p style={{ fontSize: 12, margin: "6px 0", color: "var(--text-muted)" }}>
        {a.onboarded_at ? (
          <>
            Recebedor: {personLabel ?? "—"}
            {a.legal_name ? ` · ${a.legal_name}` : ""}
            {a.tax_id ? ` · ${a.tax_id}` : ""}
            {a.phone ? ` · ${a.phone}` : ""}
            {a.pix_key ? ` · PIX ${a.pix_key}` : " · sem PIX"}
          </>
        ) : (
          "Aguardando cadastro do recebedor"
        )}
      </p>
      <p style={{ fontSize: 12, margin: "0 0 8px" }}>
        {showLink ? (
          <>
            Link: {link}{" "}
            <Badge variant="success">liberado</Badge>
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
          </>
        ) : (
          <span style={{ color: "var(--text-muted)" }}>Link de venda ainda não liberado</span>
        )}
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <input
          style={{ ...adminInput, width: 90 }}
          type="number"
          value={first}
          onChange={(e) => setFirst(Number(e.target.value))}
        />
        <input
          style={{ ...adminInput, width: 90 }}
          type="number"
          value={rec}
          onChange={(e) => setRec(Number(e.target.value))}
        />
        <button
          type="button"
          style={adminBtnGhost}
          onClick={() =>
            void onRates({ id: a.id, firstMonthBps: first, recurringBps: rec, payoutDay: a.payout_day }).catch((e) =>
              toast.error(e instanceof Error ? e.message : "Falha"),
            )
          }
        >
          Salvar taxas
        </button>
        {a.status !== "blocked" ? (
          <button
            type="button"
            style={adminBtnGhost}
            disabled={resending}
            onClick={onResend}
          >
            Reenviar convite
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
