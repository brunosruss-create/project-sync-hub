import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Search, UserPlus } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Field, inputStyle, textareaStyle } from "@/features/settings/settings-layout";
import { useLocale } from "@/i18n/locale-provider";
import {
  createSale,
  listPaymentMethods,
  listSaleOptions,
  searchSaleContacts,
  type SalesSettings,
} from "@/lib/sales.functions";
import { itemsSubtotalCents, maxDiscountCents, suggestedDepositCents } from "@/lib/sales-policy";
import { ItemsEditor, draftsToInput, newDraftItem, type DraftItem } from "./items-editor";
import { MoneyInput, SummaryRow, errorText, sectionTitle } from "./sale-ui";

type ContactChoice = { id: string; name: string; phone: string } | null;

/**
 * Venda direta (balcão) ou a partir de uma conversa do WhatsApp. Cliente
 * existente ou criado na hora; itens do catálogo ou avulsos; entrada livre
 * (a % padrão só sugere); pagamento opcional já no fechamento.
 */
export function NewSaleModal({
  open,
  onOpenChange,
  settings,
  onCreated,
  presetContact,
  presetItems,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: SalesSettings;
  onCreated: (sale: { id: string; number: string }) => void;
  presetContact?: ContactChoice;
  /** Serviços marcados na conversa. */
  presetItems?: { service_id: string | null; name: string; unit_price_cents: number }[];
}) {
  const { t, formatMoney } = useLocale();
  const optionsFn = useServerFn(listSaleOptions);
  const methodsFn = useServerFn(listPaymentMethods);
  const searchFn = useServerFn(searchSaleContacts);
  const createFn = useServerFn(createSale);

  const options = useQuery({
    queryKey: ["sale-options"],
    queryFn: () => optionsFn(),
    enabled: open,
  });
  const methods = useQuery({
    queryKey: ["payment-methods"],
    queryFn: () => methodsFn(),
    enabled: open,
  });

  const [contactMode, setContactMode] = React.useState<"search" | "new">("search");
  const [contact, setContact] = React.useState<ContactChoice>(presetContact ?? null);
  const [query, setQuery] = React.useState("");
  const [newName, setNewName] = React.useState("");
  const [newPhone, setNewPhone] = React.useState("");
  const [items, setItems] = React.useState<DraftItem[]>([]);
  const [discount, setDiscount] = React.useState(0);
  const [deposit, setDeposit] = React.useState(0);
  const [depositTouched, setDepositTouched] = React.useState(false);
  const [sellerId, setSellerId] = React.useState(settings.userId);
  const [professionalId, setProfessionalId] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [terms, setTerms] = React.useState("");
  const [payNow, setPayNow] = React.useState(false);
  const [payMethod, setPayMethod] = React.useState("");
  const [payAmount, setPayAmount] = React.useState(0);
  const [payInstallments, setPayInstallments] = React.useState(1);

  React.useEffect(() => {
    if (!open) return;
    setContactMode("search");
    setContact(presetContact ?? null);
    setQuery("");
    setNewName("");
    setNewPhone("");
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
    setSellerId(settings.userId);
    setProfessionalId("");
    setNotes("");
    setTerms("");
    setPayNow(false);
    setPayMethod("");
    setPayAmount(0);
    setPayInstallments(1);
  }, [open, presetContact, presetItems, settings.userId]);

  const results = useQuery({
    queryKey: ["sale-contact-search", query],
    queryFn: () => searchFn({ data: { query } }),
    enabled: open && contactMode === "search" && !contact,
    staleTime: 10_000,
  });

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
  const discountTooHigh = discount > maxDiscount;
  const activeMethods = (methods.data ?? []).filter((m) => m.is_active);
  const selectedMethod = activeMethods.find((m) => m.id === payMethod) ?? null;

  const create = useMutation({
    mutationFn: () =>
      createFn({
        data: {
          contact: contact ? { id: contact.id } : { name: newName.trim(), phone: newPhone.trim() },
          origin: presetContact ? "whatsapp" : "counter",
          seller_user_id: settings.isManager ? sellerId : null,
          professional_id: professionalId || null,
          items: draftsToInput(items),
          discount_cents: discount,
          deposit_cents: effectiveDeposit,
          notes,
          payment_terms: terms,
          payment:
            payNow && selectedMethod && payAmount > 0
              ? {
                  payment_method_id: selectedMethod.id,
                  amount_cents: payAmount,
                  installments: payInstallments,
                  notes: "",
                }
              : null,
        },
      }),
    onSuccess: (sale) => {
      toast.success(t("sales.new.created", { number: sale.number }));
      onCreated(sale);
    },
    onError: (e) => toast.error(errorText(e, t("sales.new.createFail"))),
  });

  const hasCustomer = contact
    ? true
    : contactMode === "new" && newName.trim().length > 0 && newPhone.replace(/\D/g, "").length >= 8;
  const canSave =
    hasCustomer &&
    draftsToInput(items).length > 0 &&
    !discountTooHigh &&
    (!payNow || (!!selectedMethod && payAmount > 0 && payAmount <= total)) &&
    !create.isPending;

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size="xl"
      title={t("sales.new.title")}
      description={t("sales.new.subtitle")}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button disabled={!canSave} onClick={() => create.mutate()}>
            {create.isPending ? t("common.saving") : t("sales.new.save")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col" style={{ gap: 20 }}>
        {/* Cliente */}
        <section>
          <div style={sectionTitle}>{t("sales.new.customer")}</div>
          {contact ? (
            <div
              className="flex items-center justify-between"
              style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "8px 12px" }}
            >
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{contact.name || "—"}</div>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{contact.phone}</div>
              </div>
              {!presetContact && (
                <Button variant="ghost" size="sm" onClick={() => setContact(null)}>
                  {t("sales.new.changeCustomer")}
                </Button>
              )}
            </div>
          ) : contactMode === "search" ? (
            <div className="flex flex-col" style={{ gap: 8 }}>
              <div className="flex items-center" style={{ gap: 8 }}>
                <div
                  className="flex items-center"
                  style={{ ...inputStyle, flex: 1, gap: 6, padding: "0 10px" }}
                >
                  <Search size={14} style={{ color: "var(--text-muted)" }} />
                  <input
                    autoFocus
                    value={query}
                    placeholder={t("sales.new.searchCustomer")}
                    aria-label={t("sales.new.searchCustomer")}
                    onChange={(e) => setQuery(e.target.value)}
                    style={{
                      flex: 1,
                      border: 0,
                      outline: "none",
                      background: "transparent",
                      color: "inherit",
                      padding: "8px 0",
                      fontSize: 13,
                    }}
                  />
                </div>
                <Button variant="outline" onClick={() => setContactMode("new")}>
                  <UserPlus size={14} /> {t("sales.new.newCustomer")}
                </Button>
              </div>
              <div
                style={{
                  maxHeight: 160,
                  overflowY: "auto",
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                }}
              >
                {(results.data ?? []).length === 0 ? (
                  <div style={{ fontSize: 12, color: "var(--text-muted)", padding: 10 }}>
                    {results.isLoading ? t("common.loading") : t("sales.new.noCustomers")}
                  </div>
                ) : (
                  (results.data ?? []).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setContact(c)}
                      className="flex w-full items-center justify-between"
                      style={{
                        padding: "8px 12px",
                        fontSize: 13,
                        background: "transparent",
                        border: 0,
                        borderBottom: "1px solid var(--border)",
                        cursor: "pointer",
                        color: "inherit",
                        textAlign: "left",
                      }}
                    >
                      <span style={{ fontWeight: 500 }}>{c.name || "—"}</span>
                      <span style={{ color: "var(--text-muted)", fontSize: 12 }}>{c.phone}</span>
                    </button>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <Field label={t("sales.new.customerName")}>
                <input
                  autoFocus
                  style={inputStyle}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
              </Field>
              <Field label={t("sales.new.customerPhone")}>
                <input
                  type="tel"
                  style={inputStyle}
                  value={newPhone}
                  placeholder={t("sales.new.customerPhonePlaceholder")}
                  onChange={(e) => setNewPhone(e.target.value)}
                />
              </Field>
              <div style={{ gridColumn: "1 / -1" }}>
                <Button variant="ghost" size="sm" onClick={() => setContactMode("search")}>
                  {t("sales.new.searchExisting")}
                </Button>
              </div>
            </div>
          )}
        </section>

        {/* Itens */}
        <section>
          <div style={sectionTitle}>{t("sales.new.items")}</div>
          <ItemsEditor items={items} onChange={setItems} services={options.data?.services ?? []} />
        </section>

        {/* Valores */}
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
            {discountTooHigh && (
              <div style={{ fontSize: 12, color: "var(--danger)" }}>
                {t("sales.new.discountTooHigh")}
              </div>
            )}
            <Field label={t("sales.new.deposit")} hint={t("sales.new.depositHint")}>
              <MoneyInput
                value={effectiveDeposit}
                onChange={(v) => {
                  setDepositTouched(true);
                  setDeposit(v);
                }}
                ariaLabel={t("sales.new.deposit")}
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
                label={t("sales.summary.deposit")}
                value={formatMoney(effectiveDeposit)}
                tone="muted"
              />
            )}
          </div>
        </section>

        {/* Responsáveis */}
        <section className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Field
            label={t("sales.new.seller")}
            hint={settings.isManager ? undefined : t("sales.new.sellerSelf")}
          >
            <select
              style={inputStyle}
              value={sellerId}
              disabled={!settings.isManager}
              onChange={(e) => setSellerId(e.target.value)}
            >
              {(options.data?.sellers ?? [{ id: settings.userId, name: "—" }]).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("sales.new.professional")} hint={t("sales.new.professionalHint")}>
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
        </section>

        {/* Pagamento no fechamento */}
        <section style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 12 }}>
          <label
            className="flex items-center"
            style={{ gap: 8, fontSize: 13, fontWeight: 500, cursor: "pointer" }}
          >
            <input
              type="checkbox"
              checked={payNow}
              onChange={(e) => {
                setPayNow(e.target.checked);
                if (e.target.checked && payAmount === 0)
                  setPayAmount(effectiveDeposit > 0 ? effectiveDeposit : total);
              }}
            />
            {t("sales.new.payNow")}
          </label>
          {payNow &&
            (activeMethods.length === 0 ? (
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>
                {t("sales.payment.noMethods")}
              </div>
            ) : (
              <div
                className="grid"
                style={{ gridTemplateColumns: "1fr 1fr 110px", gap: 12, marginTop: 10 }}
              >
                <Field label={t("sales.payment.method")}>
                  <select
                    style={inputStyle}
                    value={payMethod}
                    onChange={(e) => {
                      setPayMethod(e.target.value);
                      setPayInstallments(1);
                    }}
                  >
                    <option value="">{t("sales.payment.chooseMethod")}</option>
                    {activeMethods.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("sales.payment.amount")}>
                  <MoneyInput
                    value={payAmount}
                    onChange={setPayAmount}
                    ariaLabel={t("sales.payment.amount")}
                  />
                </Field>
                <Field label={t("sales.payment.installments")}>
                  <select
                    style={inputStyle}
                    value={payInstallments}
                    disabled={!selectedMethod || selectedMethod.max_installments <= 1}
                    onChange={(e) => setPayInstallments(Number(e.target.value))}
                  >
                    {Array.from(
                      { length: Math.max(1, selectedMethod?.max_installments ?? 1) },
                      (_, i) => i + 1,
                    ).map((n) => (
                      <option key={n} value={n}>
                        {n}x
                      </option>
                    ))}
                  </select>
                </Field>
                {payAmount > total && (
                  <div style={{ gridColumn: "1 / -1", fontSize: 12, color: "var(--danger)" }}>
                    {t("sales.payment.overBalance")}
                  </div>
                )}
              </div>
            ))}
        </section>
      </div>
    </Modal>
  );
}
