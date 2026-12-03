import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Download,
  FileText,
  Hammer,
  PackageCheck,
  Pencil,
  Plus,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field, inputStyle, textareaStyle } from "@/features/settings/settings-layout";
import { useLocale } from "@/i18n/locale-provider";
import type { MessageKey } from "@/i18n";
import {
  cancelSale,
  confirmSalePayment,
  getProofUrl,
  getSale,
  getSaleReceiptPdf,
  listPaymentMethods,
  listSaleOptions,
  markSaleDelivered,
  markSaleReady,
  registerSaleRefund,
  rejectSalePayment,
  updateSale,
  type SaleDetail,
} from "@/lib/sales.functions";
import { itemsSubtotalCents } from "@/lib/sales-policy";
import {
  ItemsEditor,
  draftsToInput,
  newDraftItem,
  type DraftItem,
} from "@/features/sales/items-editor";
import { PaymentModal } from "@/features/sales/payment-modal";
import {
  MoneyInput,
  PaymentStatusBadge,
  SaleStatusBadge,
  SummaryRow,
  downloadBase64Pdf,
  errorText,
  sectionCard,
  sectionTitle,
} from "@/features/sales/sale-ui";

export const Route = createFileRoute("/_authenticated/sales/$saleId")({
  component: SaleDetailPage,
});

function SaleDetailPage() {
  const { saleId } = Route.useParams();
  const { t, formatMoney } = useLocale();
  const qc = useQueryClient();
  const getFn = useServerFn(getSale);
  const readyFn = useServerFn(markSaleReady);
  const deliveredFn = useServerFn(markSaleDelivered);
  const receiptFn = useServerFn(getSaleReceiptPdf);

  const q = useQuery({
    queryKey: ["sale", saleId],
    queryFn: () => getFn({ data: { id: saleId } }),
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["sale", saleId] });
    void qc.invalidateQueries({ queryKey: ["sales"] });
  };

  const [payOpen, setPayOpen] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const [refundOpen, setRefundOpen] = React.useState(false);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [confirmReady, setConfirmReady] = React.useState(false);
  const [confirmDelivered, setConfirmDelivered] = React.useState(false);

  const ready = useMutation({
    mutationFn: () => readyFn({ data: { id: saleId } }),
    onSuccess: () => {
      toast.success(t("sales.detail.readyDone"));
      setConfirmReady(false);
      refresh();
    },
    onError: (e) => toast.error(errorText(e, t("common.loadError"))),
  });
  const delivered = useMutation({
    mutationFn: () => deliveredFn({ data: { id: saleId } }),
    onSuccess: () => {
      toast.success(t("sales.detail.deliveredDone"));
      setConfirmDelivered(false);
      refresh();
    },
    onError: (e) => toast.error(errorText(e, t("common.loadError"))),
  });
  const receipt = useMutation({
    mutationFn: () => receiptFn({ data: { id: saleId } }),
    onSuccess: (r) => downloadBase64Pdf(r.fileName, r.base64),
    onError: (e) => toast.error(errorText(e, t("sales.detail.receiptFail"))),
  });

  if (q.isLoading)
    return <div style={{ color: "var(--text-muted)", fontSize: 13 }}>{t("common.loading")}</div>;
  if (q.error || !q.data) {
    return (
      <div className="flex flex-col" style={{ gap: 12 }}>
        <BackLink />
        <div style={{ color: "var(--danger)", fontSize: 13 }}>
          {(q.error as Error)?.message ?? t("common.loadError")}
        </div>
      </div>
    );
  }

  const d = q.data;
  const s = d.sale;
  const perms = d.permissions;
  const openCents = Math.max(0, s.total_cents - s.paid_cents - s.pending_cents);
  const depositRemaining = Math.max(0, s.deposit_cents - s.paid_cents - s.pending_cents);
  const name = (id: string | null | undefined) => (id ? (d.names[id] ?? "—") : "—");

  return (
    <div className="flex flex-col" style={{ gap: 16, maxWidth: 1100 }}>
      <BackLink />

      {/* Cabeçalho */}
      <div className="flex flex-wrap items-start justify-between" style={{ gap: 12 }}>
        <div>
          <div className="flex flex-wrap items-center" style={{ gap: 8 }}>
            <h1 style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.015em" }}>{s.number}</h1>
            <SaleStatusBadge status={s.status} />
            {s.status !== "cancelled" && <PaymentStatusBadge status={s.payment_status} />}
          </div>
          <p style={{ marginTop: 4, fontSize: 13 }}>
            <strong>{s.customer_name || "—"}</strong>
            <span style={{ color: "var(--text-muted)" }}> · {s.customer_phone}</span>
          </p>
          <p style={{ marginTop: 2, fontSize: 12, color: "var(--text-muted)" }}>
            {t("sales.detail.sellerLine", { name: name(s.seller_user_id) })}
            {d.professional
              ? ` · ${t("sales.detail.professionalLine", { name: d.professional.name })}`
              : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center" style={{ gap: 8 }}>
          <Button variant="outline" disabled={receipt.isPending} onClick={() => receipt.mutate()}>
            <Download size={14} />{" "}
            {receipt.isPending ? t("common.loading") : t("sales.detail.receipt")}
          </Button>
          {perms.canAddPayment && openCents > 0 && (
            <Button onClick={() => setPayOpen(true)}>
              <Plus size={14} /> {t("sales.detail.addPayment")}
            </Button>
          )}
          {perms.canMarkReady && (
            <Button variant="secondary" onClick={() => setConfirmReady(true)}>
              <Hammer size={14} /> {t("sales.detail.markReady")}
            </Button>
          )}
          {perms.canMarkDelivered && (
            <Button variant="secondary" onClick={() => setConfirmDelivered(true)}>
              <PackageCheck size={14} /> {t("sales.detail.markDelivered")}
            </Button>
          )}
        </div>
      </div>

      {s.status === "cancelled" && (
        <div style={{ ...sectionCard, borderColor: "var(--danger)", fontSize: 13 }}>
          <strong>{t("sales.detail.cancelledBanner")}</strong>
          {s.cancel_reason ? ` — ${s.cancel_reason}` : ""}
        </div>
      )}
      {(s.status === "open" || s.status === "in_progress") && !perms.canMarkReady && (
        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("sales.detail.readyWho")}</div>
      )}

      <div className="flex flex-wrap items-start" style={{ gap: 16 }}>
        <div className="flex flex-col" style={{ gap: 16, minWidth: 0, flex: "999 1 520px" }}>
          {/* Itens */}
          <section style={sectionCard}>
            <div className="flex items-center justify-between" style={{ marginBottom: 6 }}>
              <div style={{ ...sectionTitle, marginBottom: 0 }}>{t("sales.new.items")}</div>
              {perms.canEdit && (
                <Button variant="ghost" size="sm" onClick={() => setEditOpen(true)}>
                  <Pencil size={13} /> {t("common.edit")}
                </Button>
              )}
            </div>
            {d.items.map((i) => (
              <div
                key={i.id}
                className="flex items-start justify-between"
                style={{ gap: 12, padding: "8px 0", borderBottom: "1px solid var(--border)" }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 500 }}>{i.name}</div>
                  {i.description && (
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{i.description}</div>
                  )}
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {i.quantity} × {formatMoney(i.unit_price_cents)}
                  </div>
                </div>
                <div style={{ fontSize: 13, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                  {formatMoney(i.total_cents)}
                </div>
              </div>
            ))}
            {(s.payment_terms || s.notes) && (
              <div className="flex flex-col" style={{ gap: 8, marginTop: 12 }}>
                {s.payment_terms && (
                  <div style={{ fontSize: 12 }}>
                    <span style={{ color: "var(--text-muted)" }}>{t("sales.new.terms")}: </span>
                    {s.payment_terms}
                  </div>
                )}
                {s.notes && (
                  <div style={{ fontSize: 12 }}>
                    <span style={{ color: "var(--text-muted)" }}>{t("sales.new.notes")}: </span>
                    {s.notes}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Pagamentos */}
          <PaymentsSection detail={d} onChanged={refresh} />

          {/* Histórico */}
          <section style={sectionCard}>
            <div style={sectionTitle}>{t("sales.detail.history")}</div>
            {d.events.length === 0 ? (
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>—</div>
            ) : (
              d.events.map((e) => (
                <div
                  key={e.id}
                  style={{
                    fontSize: 12,
                    padding: "5px 0",
                    borderBottom: "1px solid var(--border)",
                  }}
                >
                  <span style={{ color: "var(--text-muted)" }}>
                    {new Date(e.created_at).toLocaleString()} · {name(e.actor_user_id)} ·{" "}
                  </span>
                  {t(`sales.events.${e.kind}` as MessageKey)}
                  {typeof e.data?.amount_cents === "number"
                    ? ` — ${formatMoney(e.data.amount_cents)}`
                    : ""}
                  {typeof e.data.reason === "string" && e.data.reason ? ` — ${e.data.reason}` : ""}
                </div>
              ))
            )}
          </section>
        </div>

        {/* Resumo */}
        <div className="flex flex-col" style={{ gap: 16, flex: "1 1 280px", minWidth: 0 }}>
          <section style={sectionCard}>
            <div style={sectionTitle}>{t("sales.detail.summary")}</div>
            <SummaryRow label={t("sales.summary.subtotal")} value={formatMoney(s.subtotal_cents)} />
            {s.discount_cents > 0 && (
              <SummaryRow
                label={t("sales.summary.discount")}
                value={`- ${formatMoney(s.discount_cents)}`}
              />
            )}
            <SummaryRow
              label={t("sales.summary.total")}
              value={formatMoney(s.total_cents)}
              strong
            />
            {s.deposit_cents > 0 && (
              <SummaryRow
                label={t("sales.summary.deposit")}
                value={formatMoney(s.deposit_cents)}
                tone="muted"
              />
            )}
            <div style={{ height: 8 }} />
            <SummaryRow
              label={t("sales.summary.paid")}
              value={formatMoney(s.paid_cents)}
              tone="success"
            />
            {s.pending_cents > 0 && (
              <SummaryRow
                label={t("sales.summary.pending")}
                value={formatMoney(s.pending_cents)}
                tone="muted"
              />
            )}
            {s.status !== "cancelled" && (
              <SummaryRow
                label={t("sales.summary.balance")}
                value={formatMoney(Math.max(0, s.balance_cents))}
                strong
                tone={s.balance_cents > 0 ? "danger" : "success"}
              />
            )}
          </section>

          <section style={sectionCard}>
            <div style={sectionTitle}>{t("sales.detail.timeline")}</div>
            <TimelineRow
              label={t("sales.detail.created")}
              at={s.created_at}
              by={name(s.created_by)}
            />
            <TimelineRow
              label={t("sales.status.ready")}
              at={s.ready_at}
              by={s.ready_by ? name(s.ready_by) : null}
            />
            <TimelineRow
              label={t("sales.status.delivered")}
              at={s.delivered_at}
              by={s.delivered_by ? name(s.delivered_by) : null}
            />
            {s.cancelled_at && (
              <TimelineRow
                label={t("sales.status.cancelled")}
                at={s.cancelled_at}
                by={name(s.cancelled_by)}
              />
            )}
          </section>

          {(perms.canRefund || perms.canCancel) && (
            <section style={sectionCard}>
              <div style={sectionTitle}>{t("sales.detail.managerActions")}</div>
              <div className="flex flex-col" style={{ gap: 8 }}>
                {perms.canRefund && (
                  <Button variant="outline" onClick={() => setRefundOpen(true)}>
                    <RotateCcw size={14} /> {t("sales.detail.refund")}
                  </Button>
                )}
                {perms.canCancel && (
                  <Button
                    variant="outline"
                    onClick={() => setCancelOpen(true)}
                    style={{ color: "var(--danger)" }}
                  >
                    <Ban size={14} /> {t("sales.detail.cancel")}
                  </Button>
                )}
              </div>
            </section>
          )}
        </div>
      </div>

      <PaymentModal
        open={payOpen}
        onOpenChange={setPayOpen}
        saleId={s.id}
        openCents={openCents}
        depositRemainingCents={depositRemaining}
        isManager={perms.isManager}
        pixRequiresManager={perms.pixRequiresManager}
        onSaved={() => {
          setPayOpen(false);
          refresh();
        }}
      />
      {editOpen && (
        <EditSaleModal
          detail={d}
          onClose={() => setEditOpen(false)}
          onSaved={() => {
            setEditOpen(false);
            refresh();
          }}
        />
      )}
      {refundOpen && (
        <RefundModal
          saleId={s.id}
          paidCents={s.paid_cents}
          onClose={() => setRefundOpen(false)}
          onSaved={() => {
            setRefundOpen(false);
            refresh();
          }}
        />
      )}
      {cancelOpen && (
        <CancelModal
          saleId={s.id}
          paidCents={s.paid_cents}
          onClose={() => setCancelOpen(false)}
          onSaved={() => {
            setCancelOpen(false);
            refresh();
          }}
        />
      )}
      <ConfirmDialog
        open={confirmReady}
        onClose={() => setConfirmReady(false)}
        onConfirm={() => ready.mutate()}
        title={t("sales.detail.readyConfirmTitle")}
        description={t("sales.detail.readyConfirmBody")}
        confirmLabel={t("sales.detail.markReady")}
      />
      <ConfirmDialog
        open={confirmDelivered}
        onClose={() => setConfirmDelivered(false)}
        onConfirm={() => delivered.mutate()}
        title={t("sales.detail.deliveredConfirmTitle")}
        description={
          s.balance_cents > 0
            ? t("sales.detail.deliveredWithBalance", { amount: formatMoney(s.balance_cents) })
            : t("sales.detail.deliveredConfirmBody")
        }
        confirmLabel={t("sales.detail.markDelivered")}
      />
    </div>
  );
}

function BackLink() {
  const { t } = useLocale();
  return (
    <Link
      to="/sales"
      className="inline-flex items-center"
      style={{ gap: 6, fontSize: 12, color: "var(--text-muted)" }}
    >
      <ArrowLeft size={14} /> {t("sales.title")}
    </Link>
  );
}

function TimelineRow({ label, at, by }: { label: string; at: string | null; by: string | null }) {
  return (
    <div
      className="flex items-start justify-between"
      style={{ fontSize: 12, padding: "4px 0", gap: 8 }}
    >
      <span style={{ color: at ? "var(--text-primary)" : "var(--text-muted)" }}>{label}</span>
      <span style={{ color: "var(--text-muted)", textAlign: "right" }}>
        {at ? new Date(at).toLocaleString() : "—"}
        {at && by ? <span style={{ display: "block" }}>{by}</span> : null}
      </span>
    </div>
  );
}

function PaymentsSection({ detail, onChanged }: { detail: SaleDetail; onChanged: () => void }) {
  const { t, formatMoney } = useLocale();
  const confirmFn = useServerFn(confirmSalePayment);
  const rejectFn = useServerFn(rejectSalePayment);
  const proofFn = useServerFn(getProofUrl);
  const [rejecting, setRejecting] = React.useState<string | null>(null);
  const [reason, setReason] = React.useState("");
  const name = (id: string | null | undefined) => (id ? (detail.names[id] ?? "—") : "—");

  const confirm = useMutation({
    mutationFn: (id: string) => confirmFn({ data: { id } }),
    onSuccess: () => {
      toast.success(t("sales.payment.confirmed"));
      onChanged();
    },
    onError: (e) => toast.error(errorText(e, t("common.loadError"))),
  });
  const reject = useMutation({
    mutationFn: () => rejectFn({ data: { id: rejecting!, reason } }),
    onSuccess: () => {
      toast.success(t("sales.payment.rejected"));
      setRejecting(null);
      setReason("");
      onChanged();
    },
    onError: (e) => toast.error(errorText(e, t("common.loadError"))),
  });
  const openProof = async (paymentId: string) => {
    try {
      const { url } = await proofFn({ data: { payment_id: paymentId } });
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      toast.error(errorText(e, t("common.loadError")));
    }
  };

  return (
    <section style={sectionCard}>
      <div style={sectionTitle}>{t("sales.detail.payments")}</div>
      {detail.payments.length === 0 ? (
        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
          {t("sales.detail.noPayments")}
        </div>
      ) : (
        detail.payments.map((p) => (
          <div key={p.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
            <div className="flex flex-wrap items-center justify-between" style={{ gap: 8 }}>
              <div className="flex flex-wrap items-center" style={{ gap: 8, fontSize: 13 }}>
                <strong style={{ fontVariantNumeric: "tabular-nums" }}>
                  {p.type === "refund" ? "- " : ""}
                  {formatMoney(p.amount_cents)}
                </strong>
                <span>
                  {p.type === "refund" ? `${t("sales.payment.refundLabel")} · ` : ""}
                  {p.method_name}
                  {p.installments > 1 ? ` (${p.installments}x)` : ""}
                </span>
                {p.status === "pending" && (
                  <Badge variant="warning">{t("sales.payment.statusPending")}</Badge>
                )}
                {p.status === "rejected" && (
                  <Badge variant="danger">{t("sales.payment.statusRejected")}</Badge>
                )}
              </div>
              <div className="flex items-center" style={{ gap: 6 }}>
                {p.has_proof && (
                  <Button variant="ghost" size="sm" onClick={() => void openProof(p.id)}>
                    <FileText size={13} /> {t("sales.payment.viewProof")}
                  </Button>
                )}
                {p.status === "pending" && detail.permissions.canConfirmPayments && (
                  <>
                    <Button
                      size="sm"
                      onClick={() => confirm.mutate(p.id)}
                      disabled={confirm.isPending}
                    >
                      <CheckCircle2 size={13} /> {t("sales.payment.confirm")}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setRejecting(p.id)}>
                      <XCircle size={13} /> {t("sales.payment.reject")}
                    </Button>
                  </>
                )}
              </div>
            </div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 3 }}>
              {t("sales.payment.recordedBy", {
                name: name(p.recorded_by),
                date: new Date(p.recorded_at).toLocaleString(),
              })}
              {p.confirmed_by && p.status === "confirmed"
                ? ` · ${t("sales.payment.confirmedBy", { name: name(p.confirmed_by) })}`
                : ""}
              {p.status === "rejected" && p.reject_reason ? ` · ${p.reject_reason}` : ""}
              {p.notes ? ` · ${p.notes}` : ""}
            </div>
          </div>
        ))
      )}
      <Modal
        open={!!rejecting}
        onOpenChange={(o) => !o && setRejecting(null)}
        size="sm"
        title={t("sales.payment.rejectTitle")}
        footer={
          <>
            <Button variant="outline" onClick={() => setRejecting(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={reason.trim().length < 3 || reject.isPending}
              onClick={() => reject.mutate()}
            >
              {t("sales.payment.reject")}
            </Button>
          </>
        }
      >
        <Field label={t("sales.payment.rejectReason")}>
          <input
            style={inputStyle}
            value={reason}
            autoFocus
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
      </Modal>
    </section>
  );
}

function EditSaleModal({
  detail,
  onClose,
  onSaved,
}: {
  detail: SaleDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t, formatMoney } = useLocale();
  const optionsFn = useServerFn(listSaleOptions);
  const updateFn = useServerFn(updateSale);
  const options = useQuery({ queryKey: ["sale-options"], queryFn: () => optionsFn() });
  const s = detail.sale;
  const perms = detail.permissions;

  const [items, setItems] = React.useState<DraftItem[]>(() =>
    detail.items.map((i) =>
      newDraftItem({
        service_id: i.service_id,
        name: i.name,
        description: i.description ?? "",
        quantity: i.quantity,
        unit_price_cents: i.unit_price_cents,
      }),
    ),
  );
  const [discount, setDiscount] = React.useState(s.discount_cents);
  const [deposit, setDeposit] = React.useState(s.deposit_cents);
  const [sellerId, setSellerId] = React.useState(s.seller_user_id ?? "");
  const [professionalId, setProfessionalId] = React.useState(s.professional_id ?? "");
  const [notes, setNotes] = React.useState(s.notes ?? "");
  const [terms, setTerms] = React.useState(s.payment_terms ?? "");

  const subtotal = itemsSubtotalCents(draftsToInput(items));
  const maxDiscount = perms.isManager
    ? subtotal
    : Math.floor((subtotal * perms.agentMaxDiscountPercent) / 100);
  const total = Math.max(0, subtotal - Math.min(discount, subtotal));

  const save = useMutation({
    mutationFn: () =>
      updateFn({
        data: {
          id: s.id,
          items: draftsToInput(items),
          discount_cents: discount,
          deposit_cents: Math.min(deposit, total),
          notes,
          payment_terms: terms,
          professional_id: professionalId || null,
          ...(perms.canChangeSeller && sellerId ? { seller_user_id: sellerId } : {}),
        },
      }),
    onSuccess: () => {
      toast.success(t("sales.detail.updated"));
      onSaved();
    },
    onError: (e) => toast.error(errorText(e, t("common.loadError"))),
  });

  const canSave = draftsToInput(items).length > 0 && discount <= maxDiscount && !save.isPending;

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      size="xl"
      title={t("sales.detail.editTitle", { number: s.number })}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button disabled={!canSave} onClick={() => save.mutate()}>
            {save.isPending ? t("common.saving") : t("common.save")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col" style={{ gap: 16 }}>
        <ItemsEditor items={items} onChange={setItems} services={options.data?.services ?? []} />
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
          <Field
            label={t("sales.new.discount")}
            hint={
              perms.isManager
                ? undefined
                : t("sales.new.discountLimit", {
                    percent: perms.agentMaxDiscountPercent,
                    max: formatMoney(maxDiscount),
                  })
            }
          >
            <MoneyInput
              value={discount}
              onChange={setDiscount}
              ariaLabel={t("sales.new.discount")}
            />
          </Field>
          <Field label={t("sales.new.deposit")}>
            <MoneyInput value={deposit} onChange={setDeposit} ariaLabel={t("sales.new.deposit")} />
          </Field>
          <div style={{ alignSelf: "end" }}>
            <SummaryRow label={t("sales.summary.total")} value={formatMoney(total)} strong />
          </div>
        </div>
        {discount > maxDiscount && (
          <div style={{ fontSize: 12, color: "var(--danger)" }}>
            {t("sales.new.discountTooHigh")}
          </div>
        )}
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Field label={t("sales.new.seller")}>
            <select
              style={inputStyle}
              value={sellerId}
              disabled={!perms.canChangeSeller}
              onChange={(e) => setSellerId(e.target.value)}
            >
              {(options.data?.sellers ?? []).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("sales.new.professional")}>
            <select
              style={inputStyle}
              value={professionalId}
              onChange={(e) => setProfessionalId(e.target.value)}
            >
              <option value="">{t("sales.new.noProfessional")}</option>
              {(options.data?.professionals ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("sales.new.terms")}>
            <textarea
              style={{ ...textareaStyle, minHeight: 60 }}
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
            />
          </Field>
          <Field label={t("sales.new.notes")}>
            <textarea
              style={{ ...textareaStyle, minHeight: 60 }}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>
        </div>
      </div>
    </Modal>
  );
}

function MethodSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useLocale();
  const methodsFn = useServerFn(listPaymentMethods);
  const methods = useQuery({ queryKey: ["payment-methods"], queryFn: () => methodsFn() });
  return (
    <select style={inputStyle} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t("sales.payment.chooseMethod")}</option>
      {(methods.data ?? []).map((m) => (
        <option key={m.id} value={m.id}>
          {m.name}
        </option>
      ))}
    </select>
  );
}

function RefundModal({
  saleId,
  paidCents,
  onClose,
  onSaved,
}: {
  saleId: string;
  paidCents: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t, formatMoney } = useLocale();
  const refundFn = useServerFn(registerSaleRefund);
  const [methodId, setMethodId] = React.useState("");
  const [amount, setAmount] = React.useState(paidCents);
  const [reason, setReason] = React.useState("");
  const save = useMutation({
    mutationFn: () =>
      refundFn({
        data: { sale_id: saleId, payment_method_id: methodId, amount_cents: amount, reason },
      }),
    onSuccess: () => {
      toast.success(t("sales.detail.refundDone"));
      onSaved();
    },
    onError: (e) => toast.error(errorText(e, t("common.loadError"))),
  });
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      size="md"
      title={t("sales.detail.refund")}
      description={t("sales.detail.refundHint", { amount: formatMoney(paidCents) })}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            disabled={
              !methodId ||
              amount <= 0 ||
              amount > paidCents ||
              reason.trim().length < 3 ||
              save.isPending
            }
            onClick={() => save.mutate()}
          >
            {t("sales.detail.refund")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col" style={{ gap: 12 }}>
        <Field label={t("sales.payment.method")}>
          <MethodSelect value={methodId} onChange={setMethodId} />
        </Field>
        <Field label={t("sales.payment.amount")}>
          <MoneyInput value={amount} onChange={setAmount} ariaLabel={t("sales.payment.amount")} />
        </Field>
        <Field label={t("sales.detail.reason")}>
          <input style={inputStyle} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function CancelModal({
  saleId,
  paidCents,
  onClose,
  onSaved,
}: {
  saleId: string;
  paidCents: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t, formatMoney } = useLocale();
  const cancelFn = useServerFn(cancelSale);
  const [reason, setReason] = React.useState("");
  const [handling, setHandling] = React.useState<"refund" | "credit">("refund");
  const [methodId, setMethodId] = React.useState("");
  const save = useMutation({
    mutationFn: () =>
      cancelFn({
        data: {
          id: saleId,
          reason,
          ...(paidCents > 0
            ? {
                paid_handling: handling,
                ...(handling === "refund" ? { refund_method_id: methodId } : {}),
              }
            : {}),
        },
      }),
    onSuccess: () => {
      toast.success(t("sales.detail.cancelDone"));
      onSaved();
    },
    onError: (e) => toast.error(errorText(e, t("common.loadError"))),
  });
  const canSave =
    reason.trim().length >= 3 &&
    (paidCents === 0 || handling === "credit" || !!methodId) &&
    !save.isPending;
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      size="md"
      title={t("sales.detail.cancel")}
      description={t("sales.detail.cancelHint")}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {t("common.back")}
          </Button>
          <Button variant="destructive" disabled={!canSave} onClick={() => save.mutate()}>
            {t("sales.detail.cancel")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col" style={{ gap: 12 }}>
        <Field label={t("sales.detail.reason")}>
          <input
            style={inputStyle}
            value={reason}
            autoFocus
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
        {paidCents > 0 && (
          <div className="flex flex-col" style={{ gap: 8 }}>
            <div style={{ fontSize: 13 }}>
              {t("sales.detail.cancelPaid", { amount: formatMoney(paidCents) })}
            </div>
            <label className="flex items-center" style={{ gap: 8, fontSize: 13 }}>
              <input
                type="radio"
                checked={handling === "refund"}
                onChange={() => setHandling("refund")}
              />
              {t("sales.detail.cancelRefund")}
            </label>
            {handling === "refund" && <MethodSelect value={methodId} onChange={setMethodId} />}
            <label className="flex items-center" style={{ gap: 8, fontSize: 13 }}>
              <input
                type="radio"
                checked={handling === "credit"}
                onChange={() => setHandling("credit")}
              />
              {t("sales.detail.cancelCredit")}
            </label>
          </div>
        )}
      </div>
    </Modal>
  );
}
