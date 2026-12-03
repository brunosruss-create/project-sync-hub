import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ManagerOnly } from "@/components/manager-only";
import { ToggleRow } from "@/components/toggle-row";
import {
  Field,
  FieldGroup,
  SettingsLayout,
  card,
  inputStyle,
  textareaStyle,
} from "@/features/settings/settings-layout";
import { useLocale } from "@/i18n/locale-provider";
import type { MessageKey } from "@/i18n";
import {
  deletePaymentMethod,
  listPaymentMethods,
  savePaymentMethod,
  updateSalesSettings,
  type PaymentMethod,
} from "@/lib/sales.functions";
import { PAYMENT_METHOD_KINDS, type PaymentMethodKind } from "@/lib/sales-policy";
import { errorText, methodKindLabel, useSalesSettings } from "@/features/sales/sale-ui";

export const Route = createFileRoute("/_authenticated/settings/sales")({
  component: () => (
    <ManagerOnly>
      <SalesSettingsPage />
    </ManagerOnly>
  ),
});

type Draft = Omit<PaymentMethod, "id"> & { id?: string };

const EMPTY_DRAFT: Draft = {
  kind: "pix",
  name: "",
  is_active: true,
  show_to_customer: false,
  requires_proof: false,
  max_installments: 1,
  fee_percent: 0,
  pix_key: "",
  pix_key_type: "",
  pix_receiver_name: "",
  sort_order: 0,
};

const PIX_KEY_TYPES = ["cpf", "cnpj", "email", "phone", "random"] as const;

function SalesSettingsPage() {
  const { t } = useLocale();
  const qc = useQueryClient();
  const settings = useSalesSettings();
  const updateFn = useServerFn(updateSalesSettings);
  const listFn = useServerFn(listPaymentMethods);
  const saveFn = useServerFn(savePaymentMethod);
  const deleteFn = useServerFn(deletePaymentMethod);
  const methods = useQuery({ queryKey: ["payment-methods"], queryFn: () => listFn() });

  const [enabled, setEnabled] = React.useState(false);
  const [depositPct, setDepositPct] = React.useState(0);
  const [discountPct, setDiscountPct] = React.useState(0);
  const [pixManager, setPixManager] = React.useState(false);
  const [footer, setFooter] = React.useState("");
  const [validityDays, setValidityDays] = React.useState(7);
  const [afterPayment, setAfterPayment] = React.useState(false);
  const [editing, setEditing] = React.useState<Draft | null>(null);
  const [removing, setRemoving] = React.useState<PaymentMethod | null>(null);

  React.useEffect(() => {
    if (!settings.data) return;
    setEnabled(settings.data.enabled);
    setDepositPct(settings.data.defaultDepositPercent);
    setDiscountPct(settings.data.agentMaxDiscountPercent);
    setPixManager(settings.data.pixRequiresManager);
    setFooter(settings.data.receiptFooter);
    setValidityDays(settings.data.quoteValidityDays);
    setAfterPayment(settings.data.scheduleMode === "after_payment");
  }, [settings.data]);

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["sales-settings"] });
    void qc.invalidateQueries({ queryKey: ["payment-methods"] });
  };

  const saveSettings = useMutation({
    mutationFn: () =>
      updateFn({
        data: {
          enabled,
          defaultDepositPercent: depositPct,
          agentMaxDiscountPercent: discountPct,
          pixRequiresManager: pixManager,
          receiptFooter: footer,
          quoteValidityDays: validityDays,
          scheduleMode: afterPayment ? "after_payment" : "normal",
        },
      }),
    onSuccess: () => {
      invalidate();
      toast.success(t("salesSettings.saved"));
    },
    onError: (e) => toast.error(errorText(e, t("common.loadError"))),
  });

  const saveMethod = useMutation({
    mutationFn: (d: Draft) => saveFn({ data: d }),
    onSuccess: () => {
      invalidate();
      setEditing(null);
      toast.success(t("salesSettings.methodSaved"));
    },
    onError: (e) => toast.error(errorText(e, t("common.loadError"))),
  });

  const removeMethod = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: (r) => {
      invalidate();
      setRemoving(null);
      toast.success(
        r.deactivated ? t("salesSettings.methodDeactivated") : t("salesSettings.methodDeleted"),
      );
    },
    onError: (e) => toast.error(errorText(e, t("common.loadError"))),
  });

  /** Atalho para quem começa do zero: PIX, dinheiro, débito e crédito. */
  const seedDefaults = async () => {
    const defaults: Draft[] = [
      { ...EMPTY_DRAFT, kind: "cash", name: t("sales.methodKind.cash"), sort_order: 1 },
      { ...EMPTY_DRAFT, kind: "debit_card", name: t("sales.methodKind.debit_card"), sort_order: 2 },
      {
        ...EMPTY_DRAFT,
        kind: "credit_card",
        name: t("sales.methodKind.credit_card"),
        max_installments: 12,
        sort_order: 3,
      },
    ];
    try {
      for (const d of defaults) await saveFn({ data: d });
      invalidate();
      toast.success(t("salesSettings.defaultsAdded"));
      setEditing({
        ...EMPTY_DRAFT,
        kind: "pix",
        name: "PIX",
        show_to_customer: true,
        requires_proof: true,
      });
    } catch (e) {
      toast.error(errorText(e, t("common.loadError")));
    }
  };

  const list = methods.data ?? [];

  return (
    <SettingsLayout
      title={t("salesSettings.title")}
      description={t("salesSettings.subtitle")}
      footer={
        <Button
          disabled={saveSettings.isPending || !settings.data}
          onClick={() => saveSettings.mutate()}
        >
          {saveSettings.isPending ? t("common.saving") : t("common.save")}
        </Button>
      }
    >
      <FieldGroup label={t("salesSettings.module")}>
        <div style={card}>
          <ToggleRow
            label={t("salesSettings.enabled")}
            hint={t("salesSettings.enabledHint")}
            value={enabled}
            onChange={setEnabled}
          />
        </div>
      </FieldGroup>

      <FieldGroup label={t("salesSettings.rules")}>
        <div style={{ ...card, display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field
              label={t("salesSettings.depositPercent")}
              hint={t("salesSettings.depositPercentHint")}
            >
              <PercentInput value={depositPct} onChange={setDepositPct} />
            </Field>
            <Field
              label={t("salesSettings.discountPercent")}
              hint={t("salesSettings.discountPercentHint")}
            >
              <PercentInput value={discountPct} onChange={setDiscountPct} />
            </Field>
          </div>
          <Field
            label={t("salesSettings.quoteValidity")}
            hint={t("salesSettings.quoteValidityHint")}
          >
            <input
              type="number"
              min={1}
              max={365}
              style={{ ...inputStyle, maxWidth: 160 }}
              value={validityDays}
              onChange={(e) =>
                setValidityDays(Math.min(365, Math.max(1, Number(e.target.value) || 1)))
              }
            />
          </Field>
          <ToggleRow
            label={t("salesSettings.afterPayment")}
            hint={t("salesSettings.afterPaymentHint")}
            value={afterPayment}
            onChange={setAfterPayment}
          />
          <ToggleRow
            label={t("salesSettings.pixManager")}
            hint={t("salesSettings.pixManagerHint")}
            value={pixManager}
            onChange={setPixManager}
          />
          <Field
            label={t("salesSettings.receiptFooter")}
            hint={t("salesSettings.receiptFooterHint")}
          >
            <textarea
              style={{ ...textareaStyle, minHeight: 70 }}
              value={footer}
              maxLength={1000}
              onChange={(e) => setFooter(e.target.value)}
            />
          </Field>
        </div>
      </FieldGroup>

      <FieldGroup label={t("salesSettings.methods")}>
        <div className="flex items-center justify-between" style={{ marginBottom: 10, gap: 8 }}>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {t("salesSettings.methodsHint")}
          </div>
          <div className="flex" style={{ gap: 8 }}>
            {list.length === 0 && (
              <Button variant="outline" onClick={() => void seedDefaults()}>
                {t("salesSettings.addDefaults")}
              </Button>
            )}
            <Button onClick={() => setEditing({ ...EMPTY_DRAFT, sort_order: list.length })}>
              <Plus size={14} /> {t("salesSettings.newMethod")}
            </Button>
          </div>
        </div>
        {list.length === 0 ? (
          <div
            style={{
              ...card,
              fontSize: 13,
              color: "var(--text-muted)",
              display: "flex",
              gap: 10,
              alignItems: "center",
            }}
          >
            <Wallet size={18} /> {t("salesSettings.noMethods")}
          </div>
        ) : (
          <div style={card}>
            {list.map((m, idx) => (
              <div
                key={m.id}
                className="flex items-center justify-between"
                style={{
                  gap: 12,
                  padding: "10px 0",
                  borderTop: idx === 0 ? 0 : "1px solid var(--border)",
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div
                    className="flex flex-wrap items-center"
                    style={{ gap: 6, fontSize: 13, fontWeight: 600 }}
                  >
                    {m.name}
                    {!m.is_active && <Badge variant="neutral">{t("salesSettings.inactive")}</Badge>}
                    {m.show_to_customer && (
                      <Badge variant="info">{t("salesSettings.visibleToCustomer")}</Badge>
                    )}
                    {m.requires_proof && (
                      <Badge variant="warning">{t("salesSettings.proofRequired")}</Badge>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                    {methodKindLabel(t, m.kind)}
                    {m.kind === "credit_card" && m.max_installments > 1
                      ? ` · ${t("salesSettings.upToInstallments", { n: m.max_installments })}`
                      : ""}
                    {m.fee_percent > 0
                      ? ` · ${t("salesSettings.feeShort", { pct: m.fee_percent })}`
                      : ""}
                    {m.kind === "pix" && m.pix_key ? ` · ${m.pix_key}` : ""}
                  </div>
                </div>
                <div className="flex items-center" style={{ gap: 4 }}>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t("common.edit")}
                    onClick={() => setEditing({ ...m })}
                  >
                    <Pencil size={14} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t("salesSettings.removeMethod")}
                    onClick={() => setRemoving(m)}
                  >
                    <Trash2 size={14} />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </FieldGroup>

      {editing && (
        <MethodModal
          draft={editing}
          saving={saveMethod.isPending}
          onClose={() => setEditing(null)}
          onSave={(d) => saveMethod.mutate(d)}
        />
      )}
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) removeMethod.mutate(removing.id);
        }}
        title={t("salesSettings.removeTitle", { name: removing?.name ?? "" })}
        description={t("salesSettings.removeBody")}
        confirmLabel={t("salesSettings.removeMethod")}
        destructive
      />
    </SettingsLayout>
  );
}

function PercentInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center" style={{ ...inputStyle, padding: 0 }}>
      <input
        type="number"
        min={0}
        max={100}
        step="any"
        value={value}
        onChange={(e) => onChange(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
        style={{
          flex: 1,
          border: 0,
          outline: "none",
          background: "transparent",
          color: "inherit",
          padding: "8px 10px",
          fontSize: 13,
        }}
      />
      <span style={{ padding: "0 10px", color: "var(--text-muted)", fontSize: 13 }}>%</span>
    </div>
  );
}

function MethodModal({
  draft,
  saving,
  onClose,
  onSave,
}: {
  draft: Draft;
  saving: boolean;
  onClose: () => void;
  onSave: (d: Draft) => void;
}) {
  const { t } = useLocale();
  const [d, setD] = React.useState<Draft>(draft);
  const set = (patch: Partial<Draft>) => setD((prev) => ({ ...prev, ...patch }));
  const isPix = d.kind === "pix";
  const canSave =
    d.name.trim().length > 0 && (!isPix || !d.is_active || d.pix_key.trim().length > 0) && !saving;

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      size="md"
      title={d.id ? t("salesSettings.editMethod") : t("salesSettings.newMethod")}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button disabled={!canSave} onClick={() => onSave({ ...d, name: d.name.trim() })}>
            {saving ? t("common.saving") : t("common.save")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col" style={{ gap: 12 }}>
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Field label={t("salesSettings.kind")}>
            <select
              style={inputStyle}
              value={d.kind}
              onChange={(e) => {
                const kind = e.target.value as PaymentMethodKind;
                set({
                  kind,
                  name: d.name || t(`sales.methodKind.${kind}` as MessageKey),
                  max_installments: kind === "credit_card" ? Math.max(d.max_installments, 1) : 1,
                });
              }}
            >
              {PAYMENT_METHOD_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`sales.methodKind.${k}` as MessageKey)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("salesSettings.name")}>
            <input
              style={inputStyle}
              value={d.name}
              maxLength={60}
              onChange={(e) => set({ name: e.target.value })}
            />
          </Field>
        </div>

        {isPix && (
          <div className="grid" style={{ gridTemplateColumns: "140px 1fr", gap: 12 }}>
            <Field label={t("salesSettings.pixKeyType")}>
              <select
                style={inputStyle}
                value={d.pix_key_type}
                onChange={(e) => set({ pix_key_type: e.target.value })}
              >
                <option value="">—</option>
                {PIX_KEY_TYPES.map((k) => (
                  <option key={k} value={k}>
                    {t(`salesSettings.pixKeyTypes.${k}` as MessageKey)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("salesSettings.pixKey")}>
              <input
                style={inputStyle}
                value={d.pix_key}
                maxLength={140}
                onChange={(e) => set({ pix_key: e.target.value })}
              />
            </Field>
            <div style={{ gridColumn: "1 / -1" }}>
              <Field
                label={t("salesSettings.pixReceiver")}
                hint={t("salesSettings.pixReceiverHint")}
              >
                <input
                  style={inputStyle}
                  value={d.pix_receiver_name}
                  maxLength={120}
                  onChange={(e) => set({ pix_receiver_name: e.target.value })}
                />
              </Field>
            </div>
          </div>
        )}

        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          {d.kind === "credit_card" && (
            <Field label={t("salesSettings.maxInstallments")}>
              <input
                style={inputStyle}
                type="number"
                min={1}
                max={36}
                value={d.max_installments}
                onChange={(e) =>
                  set({ max_installments: Math.min(36, Math.max(1, Number(e.target.value) || 1)) })
                }
              />
            </Field>
          )}
          <Field label={t("salesSettings.fee")} hint={t("salesSettings.feeHint")}>
            <PercentInput value={d.fee_percent} onChange={(v) => set({ fee_percent: v })} />
          </Field>
        </div>

        <ToggleRow
          label={t("salesSettings.active")}
          value={d.is_active}
          onChange={(v) => set({ is_active: v })}
        />
        <ToggleRow
          label={t("salesSettings.showToCustomer")}
          hint={t("salesSettings.showToCustomerHint")}
          value={d.show_to_customer}
          onChange={(v) => set({ show_to_customer: v })}
        />
        <ToggleRow
          label={t("salesSettings.requiresProof")}
          hint={t("salesSettings.requiresProofHint")}
          value={d.requires_proof}
          onChange={(v) => set({ requires_proof: v })}
        />
      </div>
    </Modal>
  );
}
