import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Copy, Send } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Field, inputStyle, textareaStyle } from "@/features/settings/settings-layout";
import { useLocale } from "@/i18n/locale-provider";
import { localeToBcp47 } from "@/i18n/locales";
import {
  convertQuoteToSale,
  markQuoteSent,
  sendQuote,
  type QuoteDetail,
} from "@/lib/quotes.functions";
import { listPaymentMethods } from "@/lib/sales.functions";
import { MoneyInput, SummaryRow, errorText } from "./sale-ui";

/** Data AAAA-MM-DD → texto curto no idioma da tela. */
export function formatIsoDay(iso: string, bcpLocale: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return new Intl.DateTimeFormat(bcpLocale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

/**
 * Enviar orçamento na conversa. Mensagem editável, com o link; no WhatsApp do
 * QR o PDF vai anexado. "Copiar link" serve para mandar por outro meio.
 */
export function SendQuoteModal({
  open,
  onOpenChange,
  detail,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  detail: QuoteDetail;
  onSent: () => void;
}) {
  const { t, formatMoney, locale } = useLocale();
  const sendFn = useServerFn(sendQuote);
  const markFn = useServerFn(markQuoteSent);
  const q = detail.quote;
  const bcp = localeToBcp47(locale);

  const defaultMessage = React.useMemo(() => {
    const first = (q.customer_name || "").trim().split(/\s+/)[0] ?? "";
    return t("sales.quote.defaultMessage", {
      cliente: first,
      numero: q.number,
      negocio: detail.businessName,
      total: formatMoney(q.total_cents),
      entrada:
        q.deposit_cents > 0
          ? t("sales.quote.defaultMessageDeposit", { valor: formatMoney(q.deposit_cents) })
          : "",
      validade: formatIsoDay(q.valid_until, bcp),
    });
  }, [q, detail.businessName, t, formatMoney, bcp]);

  const [message, setMessage] = React.useState(defaultMessage);
  React.useEffect(() => {
    if (open) setMessage(defaultMessage);
  }, [open, defaultMessage]);

  const send = useMutation({
    mutationFn: () => sendFn({ data: { id: q.id, message } }),
    onSuccess: (r) => {
      toast.success(r.via === "pdf" ? t("sales.quote.sentPdf") : t("sales.quote.sentLink"));
      onSent();
    },
    onError: (e) => toast.error(errorText(e, t("sales.quote.sendFail"))),
  });

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(detail.link);
      toast.success(t("sales.quote.linkCopied"));
      if (q.status === "draft") {
        await markFn({ data: { id: q.id } });
        onSent();
      }
    } catch {
      toast.error(t("sales.quote.copyFail"));
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      title={t("sales.quote.sendTitle", { number: q.number })}
      description={t("sales.quote.sendHint")}
      footer={
        <>
          <Button variant="outline" onClick={() => void copyLink()}>
            <Copy size={14} /> {t("sales.quote.copyLink")}
          </Button>
          <Button
            disabled={!message.trim() || send.isPending || !detail.permissions.canSend}
            onClick={() => send.mutate()}
          >
            <Send size={14} />{" "}
            {send.isPending ? t("common.loading") : t("sales.quote.sendWhatsApp")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col" style={{ gap: 10 }}>
        <Field label={t("sales.quote.message")} hint={t("sales.quote.messageHint")}>
          <textarea
            style={{ ...textareaStyle, minHeight: 180 }}
            value={message}
            maxLength={3000}
            onChange={(e) => setMessage(e.target.value)}
          />
        </Field>
        <div style={{ fontSize: 12, color: "var(--text-muted)", wordBreak: "break-all" }}>
          {detail.link}
        </div>
      </div>
    </Modal>
  );
}

/**
 * Orçamento → venda com os mesmos dados. Normalmente acontece quando a entrada
 * chega, então o pagamento já pode ser registrado aqui.
 */
export function ConvertQuoteModal({
  open,
  onOpenChange,
  detail,
  onConverted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  detail: QuoteDetail;
  onConverted: (sale: { saleId: string; saleNumber: string }) => void;
}) {
  const { t, formatMoney } = useLocale();
  const convertFn = useServerFn(convertQuoteToSale);
  const methodsFn = useServerFn(listPaymentMethods);
  const methods = useQuery({
    queryKey: ["payment-methods"],
    queryFn: () => methodsFn(),
    enabled: open,
  });
  const active = (methods.data ?? []).filter((m) => m.is_active);
  const q = detail.quote;

  const [withPayment, setWithPayment] = React.useState(true);
  const [methodId, setMethodId] = React.useState("");
  const [amount, setAmount] = React.useState(0);
  const [installments, setInstallments] = React.useState(1);
  React.useEffect(() => {
    if (!open) return;
    setWithPayment(true);
    setMethodId("");
    setAmount(q.deposit_cents > 0 ? q.deposit_cents : q.total_cents);
    setInstallments(1);
  }, [open, q.deposit_cents, q.total_cents]);
  const method = active.find((m) => m.id === methodId) ?? null;

  const convert = useMutation({
    mutationFn: () =>
      convertFn({
        data: {
          id: q.id,
          payment:
            withPayment && method && amount > 0
              ? { payment_method_id: method.id, amount_cents: amount, installments, notes: "" }
              : null,
        },
      }),
    onSuccess: (r) => {
      toast.success(t("sales.quote.converted", { number: r.saleNumber }));
      onConverted(r);
    },
    onError: (e) => toast.error(errorText(e, t("sales.quote.convertFail"))),
  });

  const paymentOk =
    !withPayment || (!!method && amount > 0 && amount <= q.total_cents && !method.requires_proof);
  const needsProofLater = withPayment && !!method?.requires_proof;

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      title={t("sales.quote.convertTitle", { number: q.number })}
      description={t("sales.quote.convertHint")}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button disabled={!paymentOk || convert.isPending} onClick={() => convert.mutate()}>
            {convert.isPending ? t("common.saving") : t("sales.quote.convert")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col" style={{ gap: 12 }}>
        <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 10 }}>
          <SummaryRow label={t("sales.summary.total")} value={formatMoney(q.total_cents)} strong />
          {q.deposit_cents > 0 && (
            <SummaryRow
              label={t("sales.quote.depositToBook")}
              value={formatMoney(q.deposit_cents)}
              tone="muted"
            />
          )}
        </div>
        <label
          className="flex items-center"
          style={{ gap: 8, fontSize: 13, fontWeight: 500, cursor: "pointer" }}
        >
          <input
            type="checkbox"
            checked={withPayment}
            onChange={(e) => setWithPayment(e.target.checked)}
          />
          {t("sales.quote.convertWithPayment")}
        </label>
        {withPayment && (
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr 90px", gap: 10 }}>
            <Field label={t("sales.payment.method")}>
              <select
                style={inputStyle}
                value={methodId}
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
        )}
        {needsProofLater && (
          <div style={{ fontSize: 12, color: "var(--warning)" }}>
            {t("sales.quote.proofAfterConvert")}
          </div>
        )}
      </div>
    </Modal>
  );
}
