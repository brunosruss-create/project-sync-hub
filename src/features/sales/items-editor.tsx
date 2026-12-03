import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inputStyle } from "@/features/settings/settings-layout";
import { useLocale } from "@/i18n/locale-provider";
import { itemTotalCents } from "@/lib/sales-policy";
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
  const [pick, setPick] = React.useState("");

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
    setPick("");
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
        <select
          style={{ ...inputStyle, flex: 1, minWidth: 200 }}
          value={pick}
          aria-label={t("sales.items.addFromCatalog")}
          onChange={(e) => addFromCatalog(e.target.value)}
        >
          <option value="">{t("sales.items.addFromCatalog")}</option>
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} — {formatMoney(s.price_cents)}
            </option>
          ))}
        </select>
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
