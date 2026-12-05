import * as React from "react";
import { Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inputStyle } from "@/features/settings/settings-layout";
import { useLocale } from "@/i18n/locale-provider";
import { itemTotalCents } from "@/lib/sales-policy";
import { searchServices } from "@/lib/service-match";
import type { SaleOptions } from "@/lib/sales.functions";
import { MoneyInput } from "./sale-ui";

export type DraftItem = {
  key: string;
  service_id: string | null;
  name: string;
  description: string;
  quantity: number;
  unit_price_cents: number;
};

let seq = 0;
export function newDraftItem(partial: Partial<DraftItem> = {}): DraftItem {
  seq += 1;
  return {
    key: `i${Date.now()}-${seq}`,
    service_id: null,
    name: "",
    description: "",
    quantity: 1,
    unit_price_cents: 0,
    ...partial,
  };
}

/**
 * Itens da venda: do catálogo (preço vem preenchido e pode ser ajustado) ou
 * avulsos. O total de cada linha é só exibição — quem calcula de verdade é o banco.
 */
export function ItemsEditor({
  items,
  onChange,
  services,
}: {
  items: DraftItem[];
  onChange: (items: DraftItem[]) => void;
  services: SaleOptions["services"];
}) {
  const { t, formatMoney } = useLocale();

  const update = (key: string, patch: Partial<DraftItem>) =>
    onChange(items.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  const addFromCatalog = (serviceId: string) => {
    const s = services.find((x) => x.id === serviceId);
    if (!s) return;
    onChange([
      ...items,
      newDraftItem({
        service_id: s.id,
        name: s.name,
        description: "",
        unit_price_cents: s.price_cents,
      }),
    ]);
  };

  return (
    <div className="flex flex-col" style={{ gap: 8 }}>
      {items.length === 0 && (
        <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "6px 0" }}>
          {t("sales.items.empty")}
        </div>
      )}
      {items.map((item) => (
        <div
          key={item.key}
          style={{
            border: "1px solid var(--border)",
            borderRadius: 10,
            padding: 10,
            display: "grid",
            gridTemplateColumns: "1fr 72px 140px 32px",
            gap: 8,
            alignItems: "start",
          }}
        >
          <div className="flex flex-col" style={{ gap: 6 }}>
            <input
              style={inputStyle}
              value={item.name}
              placeholder={t("sales.items.namePlaceholder")}
              aria-label={t("sales.items.name")}
              onChange={(e) => update(item.key, { name: e.target.value })}
            />
            <input
              style={{ ...inputStyle, fontSize: 12 }}
              value={item.description}
              placeholder={t("sales.items.descriptionPlaceholder")}
              aria-label={t("sales.items.description")}
              onChange={(e) => update(item.key, { description: e.target.value })}
            />
          </div>
          <input
            style={inputStyle}
            type="number"
            min={0.01}
            step="any"
            aria-label={t("sales.items.qty")}
            value={item.quantity}
            onChange={(e) =>
              update(item.key, { quantity: Math.max(0, Number(e.target.value) || 0) })
            }
          />
          <div className="flex flex-col" style={{ gap: 4 }}>
            <MoneyInput
              ariaLabel={t("sales.items.unitPrice")}
              value={item.unit_price_cents}
              onChange={(v) => update(item.key, { unit_price_cents: v })}
            />
            <div style={{ fontSize: 11, color: "var(--text-muted)", textAlign: "right" }}>
              {formatMoney(itemTotalCents(item.quantity, item.unit_price_cents))}
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("sales.items.remove")}
            onClick={() => onChange(items.filter((i) => i.key !== item.key))}
          >
            <Trash2 size={14} />
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap items-center" style={{ gap: 8 }}>
        <ServicePicker
          services={services}
          onPick={addFromCatalog}
          onCustom={(name) => onChange([...items, newDraftItem({ name })])}
        />
        <Button variant="outline" onClick={() => onChange([...items, newDraftItem()])}>
          <Plus size={14} /> {t("sales.items.addCustom")}
        </Button>
      </div>
    </div>
  );
}

export function draftsToInput(items: DraftItem[]) {
  return items
    .filter((i) => i.name.trim() && i.quantity > 0)
    .map((i) => ({
      service_id: i.service_id,
      name: i.name.trim(),
      description: i.description.trim(),
      quantity: i.quantity,
      unit_price_cents: i.unit_price_cents,
    }));
}

/**
 * Busca de serviço para o orçamento/venda. Substitui o <select> com a lista
 * inteira: digita parte do nome (ou da categoria), em qualquer ordem e sem
 * acento, e escolhe com clique ou setas + Enter. Sem resultado, oferece
 * adicionar o texto como item avulso.
 */
function ServicePicker({
  services,
  onPick,
  onCustom,
}: {
  services: SaleOptions["services"];
  onPick: (serviceId: string) => void;
  onCustom: (name: string) => void;
}) {
  const { t, formatMoney } = useLocale();
  const [q, setQ] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(0);
  const listId = React.useId();

  const results = React.useMemo(
    () => searchServices(services, q, (s) => [s.category_name]).slice(0, 50),
    [services, q],
  );
  const customOption = q.trim().length > 0;
  const optionCount = results.length + (customOption ? 1 : 0);

  React.useEffect(() => setActive(0), [q]);

  const choose = (index: number) => {
    if (index < results.length) onPick(results[index].id);
    else if (customOption) onCustom(q.trim());
    setQ("");
    setActive(0);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(optionCount - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      if (open && optionCount > 0) {
        e.preventDefault();
        choose(active);
      }
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const optionStyle = (on: boolean): React.CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: 8,
    width: "100%",
    padding: "8px 10px",
    border: "none",
    borderRadius: 8,
    textAlign: "left",
    cursor: "pointer",
    background: on ? "var(--bg-overlay)" : "transparent",
    color: "var(--text-primary)",
  });

  return (
    <div style={{ position: "relative", flex: 1, minWidth: 200 }}>
      <Search
        size={14}
        style={{
          position: "absolute",
          left: 10,
          top: "50%",
          transform: "translateY(-50%)",
          color: "var(--text-muted)",
          pointerEvents: "none",
        }}
      />
      <input
        style={{ ...inputStyle, width: "100%", paddingLeft: 30 }}
        value={q}
        placeholder={t("sales.items.searchCatalog")}
        aria-label={t("sales.items.searchCatalog")}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      {open && (
        <div
          id={listId}
          role="listbox"
          style={{
            position: "absolute",
            zIndex: 50,
            left: 0,
            right: 0,
            top: "calc(100% + 4px)",
            maxHeight: 280,
            overflowY: "auto",
            padding: 4,
            background: "var(--bg-surface)",
            border: "1px solid var(--border)",
            borderRadius: 10,
            boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
          }}
        >
          {results.map((s, i) => (
            <button
              key={s.id}
              type="button"
              role="option"
              aria-selected={i === active}
              style={optionStyle(i === active)}
              // mousedown: escolhe antes do blur do input fechar a lista.
              onMouseDown={(e) => {
                e.preventDefault();
                choose(i);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <span className="flex-1 min-w-0">
                <span style={{ display: "block", fontSize: 13 }}>{s.name}</span>
                {s.category_name && (
                  <span style={{ display: "block", fontSize: 11, color: "var(--text-muted)" }}>
                    {s.category_name}
                  </span>
                )}
              </span>
              <span className="font-mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>
                {formatMoney(s.price_cents)}
              </span>
            </button>
          ))}
          {results.length === 0 && (
            <div style={{ padding: "8px 10px", fontSize: 12, color: "var(--text-muted)" }}>
              {services.length === 0 ? t("sales.items.catalogEmpty") : t("sales.items.noMatch")}
            </div>
          )}
          {customOption && (
            <button
              type="button"
              role="option"
              aria-selected={active === results.length}
              style={{
                ...optionStyle(active === results.length),
                borderTop: results.length > 0 ? "1px solid var(--border)" : "none",
                borderRadius: 0,
                fontSize: 12,
              }}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(results.length);
              }}
              onMouseEnter={() => setActive(results.length)}
            >
              <Plus size={13} /> {t("sales.items.addAsCustom", { name: q.trim() })}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
