import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Paperclip, X } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Field, inputStyle } from "@/features/settings/settings-layout";
import { supabase } from "@/integrations/supabase/client";
import { useLocale } from "@/i18n/locale-provider";
import { addSalePayment, createProofUpload, listPaymentMethods } from "@/lib/sales.functions";
import { initialPaymentStatus } from "@/lib/sales-policy";
import { MoneyInput, SummaryRow, errorText } from "./sale-ui";

const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

/**
 * Registrar pagamento numa venda. O valor sugerido é o que falta da entrada
 * combinada (ou o saldo, se a entrada já foi paga); qualquer valor até o
 * saldo em aberto é aceito — entrada não é travada.
 */
export function PaymentModal({
  open,
  onOpenChange,
  saleId,
  openCents,
  depositRemainingCents,
  isManager,
  pixRequiresManager,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  saleId: string;
  /** Total menos pago menos aguardando conferência. */
  openCents: number;
  depositRemainingCents: number;
  isManager: boolean;
  pixRequiresManager: boolean;
  onSaved: () => void;
}) {
  const { t, formatMoney } = useLocale();
  const methodsFn = useServerFn(listPaymentMethods);
  const uploadFn = useServerFn(createProofUpload);
  const addFn = useServerFn(addSalePayment);
  const methods = useQuery({
    queryKey: ["payment-methods"],
    queryFn: () => methodsFn(),
    enabled: open,
  });
  const active = (methods.data ?? []).filter((m) => m.is_active);

  const [methodId, setMethodId] = React.useState("");
  const [amount, setAmount] = React.useState(0);
  const [installments, setInstallments] = React.useState(1);
  const [notes, setNotes] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!open) return;
    setMethodId("");
    setAmount(depositRemainingCents > 0 ? Math.min(depositRemainingCents, openCents) : openCents);
    setInstallments(1);
    setNotes("");
    setFile(null);
  }, [open, depositRemainingCents, openCents]);

  const method = active.find((m) => m.id === methodId) ?? null;
  const needsProof = !!method?.requires_proof;
  const willBePending =
    !!method &&
    initialPaymentStatus({ methodKind: method.kind, pixRequiresManager, isManager }) === "pending";

  const save = useMutation({
    mutationFn: async () => {
      let proofPath: string | null = null;
      if (file) {
        const up = await uploadFn({
          data: { sale_id: saleId, content_type: file.type, size: file.size },
        });
        const { error } = await supabase.storage
          .from("payment-proofs")
          .uploadToSignedUrl(up.path, up.token, file, { contentType: file.type });
        if (error) throw new Error(error.message);
        proofPath = up.path;
      }
      return addFn({
        data: {
          sale_id: saleId,
          payment_method_id: methodId,
          amount_cents: amount,
          installments,
          notes,
          proof_path: proofPath,
        },
      });
    },
    onSuccess: (res) => {
      toast.success(
        res.status === "pending" ? t("sales.payment.savedPending") : t("sales.payment.saved"),
      );
      onSaved();
    },
    onError: (e) => toast.error(errorText(e, t("sales.payment.saveFail"))),
  });

  const canSave =
    !!method && amount > 0 && amount <= openCents && (!needsProof || !!file) && !save.isPending;

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      title={t("sales.payment.title")}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button disabled={!canSave} onClick={() => save.mutate()}>
            {save.isPending ? t("common.saving") : t("sales.payment.save")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col" style={{ gap: 14 }}>
        <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 10 }}>
          <SummaryRow label={t("sales.summary.open")} value={formatMoney(openCents)} strong />
          {depositRemainingCents > 0 && (
            <SummaryRow
              label={t("sales.summary.depositRemaining")}
              value={formatMoney(depositRemainingCents)}
              tone="muted"
            />
          )}
        </div>
        {active.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
            {t("sales.payment.noMethods")}
          </div>
        ) : (
          <>
            <Field label={t("sales.payment.method")}>
              <select
                style={inputStyle}
                value={methodId}
                autoFocus
                onChange={(e) => {
                  setMethodId(e.target.value);
                  setInstallments(1);
                }}
              >
                <option value="">{t("sales.payment.chooseMethod")}</option>
                {active.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid" style={{ gridTemplateColumns: "1fr 110px", gap: 12 }}>
              <Field label={t("sales.payment.amount")}>
                <MoneyInput
                  value={amount}
                  onChange={setAmount}
                  ariaLabel={t("sales.payment.amount")}
                />
              </Field>
              <Field label={t("sales.payment.installments")}>
                <select
                  style={inputStyle}
                  value={installments}
                  disabled={!method || method.max_installments <= 1}
                  onChange={(e) => setInstallments(Number(e.target.value))}
                >
                  {Array.from(
                    { length: Math.max(1, method?.max_installments ?? 1) },
                    (_, i) => i + 1,
                  ).map((n) => (
                    <option key={n} value={n}>
                      {n}x
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {amount > openCents && (
              <div style={{ fontSize: 12, color: "var(--danger)" }}>
                {t("sales.payment.overBalance")}
              </div>
            )}
            <Field label={t("sales.payment.notes")}>
              <input style={inputStyle} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <div>
              <input
                ref={fileRef}
                type="file"
                accept={ACCEPT}
                hidden
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
              {file ? (
                <div className="flex items-center" style={{ gap: 8, fontSize: 13 }}>
                  <Paperclip size={14} />
                  <span
                    style={{
                      flex: 1,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {file.name}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t("sales.payment.removeProof")}
                    onClick={() => setFile(null)}
                  >
                    <X size={14} />
                  </Button>
                </div>
              ) : (
                <Button variant="outline" onClick={() => fileRef.current?.click()}>
                  <Paperclip size={14} /> {t("sales.payment.attachProof")}
                </Button>
              )}
              {needsProof && !file && (
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 6 }}>
                  {t("sales.payment.proofRequired")}
                </div>
              )}
            </div>
            {willBePending && (
              <div style={{ fontSize: 12, color: "var(--warning)" }}>
                {t("sales.payment.willBePending")}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
