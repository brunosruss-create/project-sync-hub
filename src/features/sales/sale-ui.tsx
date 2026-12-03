import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { inputStyle } from "@/features/settings/settings-layout";
import { useServicePrice } from "@/features/services/use-service-price";
import { useLocale } from "@/i18n/locale-provider";
import type { MessageKey } from "@/i18n";
import { serviceMoneyToMinor } from "@/lib/service-currency";
import { getSalesSettings } from "@/lib/sales.functions";
import type { PaymentMethodKind, SaleStatus } from "@/lib/sales-policy";

/** Configuração de vendas do workspace — o rail, a lista e o detalhe leem daqui. */
export function useSalesSettings() {
  const fn = useServerFn(getSalesSettings);
  return useQuery({
    queryKey: ["sales-settings"],
    queryFn: () => fn(),
    staleTime: 60_000,
  });
}

const STATUS_VARIANT: Record<SaleStatus, BadgeVariant> = {
  open: "info",
  in_progress: "info",
  ready: "brand",
  delivered: "success",
  cancelled: "neutral",
};

export function SaleStatusBadge({ status }: { status: SaleStatus }) {
  const { t } = useLocale();
  return (
    <Badge variant={STATUS_VARIANT[status]}>{t(`sales.status.${status}` as MessageKey)}</Badge>
  );
}

const PAYMENT_VARIANT: Record<string, BadgeVariant> = {
  unpaid: "danger",
  deposit_paid: "warning",
  partial: "warning",
  paid: "success",
};

export function PaymentStatusBadge({ status }: { status: string }) {
  const { t } = useLocale();
  return (
    <Badge variant={PAYMENT_VARIANT[status] ?? "neutral"}>
      {t(`sales.paymentStatus.${status}` as MessageKey)}
    </Badge>
  );
}

export function methodKindLabel(
  t: (k: MessageKey) => string,
  kind: PaymentMethodKind | string,
): string {
  return t(`sales.methodKind.${kind}` as MessageKey);
}

/**
 * Campo de dinheiro em menor unidade (centavos). Digita-se só número: "15000"
 * vira R$ 150,00 — mesmo comportamento do campo de preço dos serviços.
 */
export function MoneyInput({
  value,
  onChange,
  disabled,
  autoFocus,
  ariaLabel,
}: {
  value: number;
  onChange: (minor: number) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  ariaLabel?: string;
}) {
  const { symbol, toInput } = useServicePrice();
  return (
    <div className="flex items-center" style={{ ...inputStyle, padding: 0, gap: 0 }}>
      <span style={{ padding: "0 8px 0 10px", fontSize: 13, color: "var(--text-muted)" }}>
        {symbol}
      </span>
      <input
        inputMode="numeric"
        aria-label={ariaLabel}
        autoFocus={autoFocus}
        disabled={disabled}
        value={toInput(value)}
        onChange={(e) => onChange(serviceMoneyToMinor(e.target.value))}
        style={{
          flex: 1,
          minWidth: 0,
          border: 0,
          outline: "none",
          background: "transparent",
          color: "inherit",
          fontSize: 13,
          padding: "8px 10px 8px 0",
        }}
      />
    </div>
  );
}

/** Linha "rótulo .... valor" dos resumos de total. */
export function SummaryRow({
  label,
  value,
  strong,
  tone,
}: {
  label: string;
  value: string;
  strong?: boolean;
  tone?: "danger" | "success" | "muted";
}) {
  const color =
    tone === "danger"
      ? "var(--danger)"
      : tone === "success"
        ? "var(--success)"
        : tone === "muted"
          ? "var(--text-muted)"
          : "var(--text-primary)";
  return (
    <div
      className="flex items-center justify-between"
      style={{ fontSize: strong ? 14 : 13, padding: "3px 0" }}
    >
      <span
        style={{
          color: strong ? "var(--text-primary)" : "var(--text-muted)",
          fontWeight: strong ? 600 : 400,
        }}
      >
        {label}
      </span>
      <span style={{ color, fontWeight: strong ? 700 : 500, fontVariantNumeric: "tabular-nums" }}>
        {value}
      </span>
    </div>
  );
}

/** Mensagem de erro de server fn (Error) ou texto padrão. */
export function errorText(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

/** Baixa um PDF que o servidor devolveu em base64. */
export function downloadBase64Pdf(fileName: string, base64: string) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const sectionCard: React.CSSProperties = {
  background: "var(--bg-surface)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius-lg, 12px)",
  padding: 16,
};

export const sectionTitle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  textTransform: "uppercase",
  letterSpacing: "0.05em",
  color: "var(--text-muted)",
  marginBottom: 10,
};

/** Abas do módulo: Vendas | Orçamentos. */
export function SalesTabs({ current }: { current: "sales" | "quotes" }) {
  const { t } = useLocale();
  const tab = (active: boolean): React.CSSProperties => ({
    fontSize: 13,
    fontWeight: 600,
    padding: "6px 2px",
    marginRight: 18,
    borderBottom: active ? "2px solid var(--brand-400)" : "2px solid transparent",
    color: active ? "var(--text-primary)" : "var(--text-muted)",
    textDecoration: "none",
  });
  return (
    <div className="flex items-center" style={{ borderBottom: "1px solid var(--border)" }}>
      <Link to="/sales" style={tab(current === "sales")}>
        {t("sales.tabs.sales")}
      </Link>
      <Link to="/sales/quotes" style={tab(current === "quotes")}>
        {t("sales.tabs.quotes")}
      </Link>
    </div>
  );
}

const QUOTE_VARIANT: Record<string, BadgeVariant> = {
  draft: "neutral",
  sent: "info",
  viewed: "brand",
  converted: "success",
  cancelled: "neutral",
  superseded: "neutral",
};

export function QuoteStatusBadge({ status, expired }: { status: string; expired?: boolean }) {
  const { t } = useLocale();
  if (expired) return <Badge variant="danger">{t("sales.quote.status.expired")}</Badge>;
  return (
    <Badge variant={QUOTE_VARIANT[status] ?? "neutral"}>
      {t(`sales.quote.status.${status}` as MessageKey)}
    </Badge>
  );
}
