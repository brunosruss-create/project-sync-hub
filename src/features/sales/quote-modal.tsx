import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Field, inputStyle, textareaStyle } from "@/features/settings/settings-layout";
import { useLocale } from "@/i18n/locale-provider";
import { createQuote, updateQuote, type QuoteDetail } from "@/lib/quotes.functions";
import { listSaleOptions, type SalesSettings } from "@/lib/sales.functions";
import {
  addDaysIso,
  itemsSubtotalCents,
  maxDiscountCents,
  suggestedDepositCents,
  todayInTimezone,
} from "@/lib/sales-policy";
import { ItemsEditor, draftsToInput, newDraftItem, type DraftItem } from "./items-editor";
import { MoneyInput, SummaryRow, errorText, sectionTitle } from "./sale-ui";

export type PresetContact = { id: string; name: string; phone: string };
export type PresetItem = { service_id: string | null; name: string; unit_price_cents: number };

/**
 * Criar ou editar orçamento. Editar um orçamento que já está com o cliente
 * gera revisão nova (o servidor decide); aqui só avisamos.
 */
export function QuoteModal({
  open,
  onOpenChange,
  settings,
  presetContact,
  presetItems,
  editing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: SalesSettings;
  /** Criar: cliente da conversa. */
  presetContact?: PresetContact | null;
  /** Criar: serviços marcados na aba Serviços. */
  presetItems?: PresetItem[];
  /** Editar: orçamento atual. */
  editing?: QuoteDetail | null;
  onSaved: (res: { id: string; number?: string; send: boolean; revisionCreated?: boolean }) => void;
}) {
  const { t, formatMoney, timezone } = useLocale();
  const optionsFn = useServerFn(listSaleOptions);
  const createFn = useServerFn(createQuote);
  const updateFn = useServerFn(updateQuote);
  const options = useQuery({
    queryKey: ["sale-options"],
    queryFn: () => optionsFn(),
    enabled: open,
  });

  const [items, setItems] = React.useState<DraftItem[]>([]);
  const [discount, setDiscount] = React.useState(0);
  const [deposit, setDeposit] = React.useState(0);
  const [depositTouched, setDepositTouched] = React.useState(false);
  const [validUntil, setValidUntil] = React.useState("");
  const [terms, setTerms] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [sellerId, setSellerId] = React.useState(settings.userId);

  React.useEffect(() => {
    if (!open) return;
    if (editing) {
      const q = editing.quote;
      setItems(
        editing.items.map((i) =>
          newDraftItem({
            service_id: i.service_id,
            name: i.name,
            description: i.description,
            quantity: i.quantity,
            unit_price_cents: i.unit_price_cents,
          }),
        ),
      );
      setDiscount(q.discount_cents);
      setDeposit(q.deposit_cents);
      setDepositTouched(true);
      setValidUntil(q.valid_until);
      setTerms(q.payment_terms);
      setNotes(q.notes);
      setSellerId(q.seller_user_id ?? settings.userId);
    } else {
      const preset = (presetItems ?? []).map((p) =>
        newDraftItem({
          service_id: p.service_id,
          name: p.name,
          unit_price_cents: p.unit_price_cents,
        }),
      );
      setItems(preset.length ? preset : [newDraftItem()]);
      setDiscount(0);
      setDeposit(0);
      setDepositTouched(false);
      setValidUntil(addDaysIso(todayInTimezone(timezone), settings.quoteValidityDays));
      setTerms("");
      setNotes("");
      setSellerId(settings.userId);
    }
  }, [open, editing, presetItems, settings.userId, settings.quoteValidityDays, timezone]);

  const subtotal = itemsSubtotalCents(draftsToInput(items));
  const maxDiscount = maxDiscountCents(
    subtotal,
    settings.isManager,
    settings.agentMaxDiscountPercent,
  );
  const total = Math.max(0, subtotal - Math.min(discount, subtotal));
  const effectiveDeposit = depositTouched
    ? Math.min(deposit, total)
    : suggestedDepositCents(total, settings.defaultDepositPercent);
  const today = todayInTimezone(timezone);

  const save = useMutation({
    mutationFn: async (send: boolean) => {
      const payload = {
        items: draftsToInput(items),
        discount_cents: discount,
        deposit_cents: effectiveDeposit,
        valid_until: validUntil,
        payment_terms: terms,
        notes,
        seller_user_id: settings.isManager ? sellerId : null,
      };
      if (editing) {
        const r = await updateFn({ data: { id: editing.quote.id, ...payload } });
        return { id: r.id, send, revisionCreated: r.revisionCreated };
      }
      if (!presetContact) throw new Error(t("sales.quote.noCustomer"));
      const r = await createFn({ data: { contact: { id: presetContact.id }, ...payload } });
      return { id: r.id, number: r.number, send };
    },
    onSuccess: (res) => {
      if (res.revisionCreated) toast.success(t("sales.quote.revisionCreated"));
      else
        toast.success(
          editing
            ? t("sales.quote.updated")
            : t("sales.quote.created", { number: res.number ?? "" }),
        );
      onSaved(res);
    },
    onError: (e) => toast.error(errorText(e, t("sales.quote.saveFail"))),
  });

  const canSave =
    draftsToInput(items).length > 0 &&
    discount <= maxDiscount &&
    !!validUntil &&
    validUntil >= today &&
    !save.isPending &&
    (!!editing || !!presetContact);

  const customer = editing
    ? { name: editing.quote.customer_name, phone: editing.quote.customer_phone }
    : presetContact;

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size="xl"
      title={
        editing
          ? t("sales.quote.editTitle", { number: editing.quote.number })
          : t("sales.quote.newTitle")
      }
      description={
        editing?.permissions.editCreatesRevision
          ? t("sales.quote.revisionWarning")
          : t("sales.quote.newSubtitle")
      }
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button variant="secondary" disabled={!canSave} onClick={() => save.mutate(false)}>
            {save.isPending ? t("common.saving") : t("sales.quote.saveDraft")}
          </Button>
          <Button disabled={!canSave} onClick={() => save.mutate(true)}>
            {t("sales.quote.saveAndSend")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col" style={{ gap: 18 }}>
        <section>
          <div style={sectionTitle}>{t("sales.new.customer")}</div>
          <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "8px 12px" }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{customer?.name || "—"}</div>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{customer?.phone}</div>
          </div>
        </section>

        <section>
          <div style={sectionTitle}>{t("sales.new.items")}</div>
          <ItemsEditor items={items} onChange={setItems} services={options.data?.services ?? []} />
        </section>

        <section className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 16 }}>
          <div className="flex flex-col" style={{ gap: 12 }}>
            <Field
              label={t("sales.new.discount")}
              hint={
                settings.isManager
                  ? undefined
                  : t("sales.new.discountLimit", {
                      percent: settings.agentMaxDiscountPercent,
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
            {discount > maxDiscount && (
              <div style={{ fontSize: 12, color: "var(--danger)" }}>
                {t("sales.new.discountTooHigh")}
              </div>
            )}
            <Field label={t("sales.quote.depositToBook")} hint={t("sales.new.depositHint")}>
              <MoneyInput
                value={effectiveDeposit}
                onChange={(v) => {
                  setDepositTouched(true);
                  setDeposit(v);
                }}
                ariaLabel={t("sales.quote.depositToBook")}
              />
            </Field>
            <Field label={t("sales.quote.validUntil")}>
              <input
                type="date"
                style={inputStyle}
                min={today}
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
              />
            </Field>
          </div>
          <div
            style={{
              border: "1px solid var(--border)",
              borderRadius: 10,
              padding: 12,
              alignSelf: "start",
            }}
          >
            <SummaryRow label={t("sales.summary.subtotal")} value={formatMoney(subtotal)} />
            {discount > 0 && (
              <SummaryRow
                label={t("sales.summary.discount")}
                value={`- ${formatMoney(Math.min(discount, subtotal))}`}
              />
            )}
            <SummaryRow label={t("sales.summary.total")} value={formatMoney(total)} strong />
            {effectiveDeposit > 0 && (
              <SummaryRow
                label={t("sales.quote.depositToBook")}
                value={formatMoney(effectiveDeposit)}
                tone="muted"
              />
            )}
          </div>
        </section>

        <section className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Field label={t("sales.new.terms")}>
            <textarea
              style={{ ...textareaStyle, minHeight: 64 }}
              value={terms}
              placeholder={t("sales.new.termsPlaceholder")}
              onChange={(e) => setTerms(e.target.value)}
            />
          </Field>
          <Field label={t("sales.new.notes")}>
            <textarea
              style={{ ...textareaStyle, minHeight: 64 }}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>
          {settings.isManager && (
            <Field label={t("sales.new.seller")}>
              <select
                style={inputStyle}
                value={sellerId}
                onChange={(e) => setSellerId(e.target.value)}
              >
                {(options.data?.sellers ?? [{ id: settings.userId, name: "—" }]).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </section>
      </div>
    </Modal>
  );
}
