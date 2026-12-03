import * as React from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Receipt, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { inputStyle } from "@/features/settings/settings-layout";
import { useLocale } from "@/i18n/locale-provider";
import type { MessageKey } from "@/i18n";
import { listSales } from "@/lib/sales.functions";
import { NewSaleModal } from "@/features/sales/new-sale-modal";
import {
  PaymentStatusBadge,
  SaleStatusBadge,
  SalesTabs,
  useSalesSettings,
} from "@/features/sales/sale-ui";

export const Route = createFileRoute("/_authenticated/sales/")({
  component: SalesPage,
});

type Filter = "active" | "ready" | "delivered" | "cancelled" | "all";
const FILTERS: Filter[] = ["active", "ready", "delivered", "cancelled", "all"];

function SalesPage() {
  const { t, formatMoney, formatDate } = useLocale();
  const navigate = useNavigate();
  const settings = useSalesSettings();
  const listFn = useServerFn(listSales);
  const [filter, setFilter] = React.useState<Filter>("active");
  const [search, setSearch] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  const [newOpen, setNewOpen] = React.useState(false);

  React.useEffect(() => {
    const id = window.setTimeout(() => setDebounced(search), 300);
    return () => window.clearTimeout(id);
  }, [search]);

  const sales = useQuery({
    queryKey: ["sales", filter, debounced],
    queryFn: () => listFn({ data: { status: filter, search: debounced, limit: 100 } }),
    enabled: !!settings.data?.enabled,
  });

  if (settings.isLoading) return null;

  if (!settings.data?.enabled) {
    return (
      <EmptyState
        icon={<Receipt size={40} style={{ color: "var(--brand-400)" }} aria-hidden />}
        title={t("sales.disabled.title")}
        description={
          settings.data?.isManager ? t("sales.disabled.bodyManager") : t("sales.disabled.bodyAgent")
        }
        action={
          settings.data?.isManager
            ? {
                label: t("sales.disabled.cta"),
                onClick: () => void navigate({ to: "/settings/sales" }),
              }
            : undefined
        }
      />
    );
  }

  const rows = sales.data ?? [];

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div className="flex flex-wrap items-center justify-between" style={{ gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.015em" }}>
            {t("sales.title")}
          </h1>
          <p style={{ marginTop: 2, fontSize: 12, color: "var(--text-muted)" }}>
            {t("sales.subtitle")}
          </p>
        </div>
        <Button onClick={() => setNewOpen(true)}>
          <Plus size={14} /> {t("sales.newSale")}
        </Button>
      </div>

      <SalesTabs current="sales" />

      <div className="flex flex-wrap items-center" style={{ gap: 8 }}>
        <div
          className="flex items-center"
          style={{
            gap: 2,
            padding: 2,
            background: "var(--bg-overlay)",
            borderRadius: "var(--radius-pill)",
          }}
        >
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              style={{
                fontSize: 12,
                fontWeight: 500,
                padding: "5px 12px",
                borderRadius: "var(--radius-pill)",
                border: 0,
                cursor: "pointer",
                background: filter === f ? "var(--bg-surface)" : "transparent",
                color: filter === f ? "var(--text-primary)" : "var(--text-muted)",
              }}
            >
              {t(`sales.filters.${f}` as MessageKey)}
            </button>
          ))}
        </div>
        <div
          className="flex items-center"
          style={{
            ...inputStyle,
            flex: 1,
            minWidth: 200,
            maxWidth: 360,
            gap: 6,
            padding: "0 10px",
          }}
        >
          <Search size={14} style={{ color: "var(--text-muted)" }} />
          <input
            value={search}
            placeholder={t("sales.searchPlaceholder")}
            aria-label={t("sales.searchPlaceholder")}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              flex: 1,
              border: 0,
              outline: "none",
              background: "transparent",
              color: "inherit",
              padding: "7px 0",
              fontSize: 13,
            }}
          />
        </div>
      </div>

      {sales.error ? (
        <div style={{ color: "var(--danger)", fontSize: 13 }}>{(sales.error as Error).message}</div>
      ) : sales.isLoading ? (
        <div style={{ color: "var(--text-muted)", fontSize: 13 }}>{t("common.loading")}</div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Receipt size={40} style={{ color: "var(--brand-400)" }} aria-hidden />}
          title={t("sales.empty.title")}
          description={t("sales.empty.body")}
          action={{ label: t("sales.newSale"), onClick: () => setNewOpen(true) }}
        />
      ) : (
        <div
          style={{
            border: "1px solid var(--border)",
            borderRadius: 12,
            overflowX: "auto",
            background: "var(--bg-surface)",
          }}
        >
          <div style={{ minWidth: 820 }}>
            <div
              className="grid"
              style={{
                gridTemplateColumns: "110px 1.4fr 1fr 110px 110px 120px 120px",
                gap: 12,
                padding: "10px 14px",
                fontSize: 11,
                fontWeight: 600,
                color: "var(--text-muted)",
                textTransform: "uppercase",
                letterSpacing: "0.04em",
                borderBottom: "1px solid var(--border)",
              }}
            >
              <span>{t("sales.cols.number")}</span>
              <span>{t("sales.cols.customer")}</span>
              <span>{t("sales.cols.seller")}</span>
              <span style={{ textAlign: "right" }}>{t("sales.cols.total")}</span>
              <span style={{ textAlign: "right" }}>{t("sales.cols.balance")}</span>
              <span>{t("sales.cols.payment")}</span>
              <span>{t("sales.cols.status")}</span>
            </div>
            {rows.map((r) => (
              <Link
                key={r.id}
                to="/sales/$saleId"
                params={{ saleId: r.id }}
                className="grid items-center"
                style={{
                  gridTemplateColumns: "110px 1.4fr 1fr 110px 110px 120px 120px",
                  gap: 12,
                  padding: "10px 14px",
                  fontSize: 13,
                  borderBottom: "1px solid var(--border)",
                  color: "inherit",
                  textDecoration: "none",
                }}
              >
                <span style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                  {r.number}
                </span>
                <span style={{ minWidth: 0 }}>
                  <span
                    style={{
                      display: "block",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {r.customer_name || "—"}
                  </span>
                  <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                    {formatDate(new Date(r.created_at))}
                  </span>
                </span>
                <span
                  style={{
                    color: "var(--text-muted)",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {r.seller_name ?? "—"}
                </span>
                <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                  {formatMoney(r.total_cents)}
                </span>
                <span
                  style={{
                    textAlign: "right",
                    fontVariantNumeric: "tabular-nums",
                    color:
                      r.balance_cents > 0 && r.status !== "cancelled"
                        ? "var(--danger)"
                        : "var(--text-muted)",
                  }}
                >
                  {r.status === "cancelled" ? "—" : formatMoney(Math.max(0, r.balance_cents))}
                </span>
                <span>
                  <PaymentStatusBadge status={r.payment_status} />
                  {r.pending_cents > 0 && (
                    <span
                      style={{
                        display: "block",
                        fontSize: 11,
                        color: "var(--warning)",
                        marginTop: 2,
                      }}
                    >
                      {t("sales.pendingShort")}
                    </span>
                  )}
                </span>
                <span>
                  <SaleStatusBadge status={r.status} />
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {settings.data && (
        <NewSaleModal
          open={newOpen}
          onOpenChange={setNewOpen}
          settings={settings.data}
          onCreated={(sale) => {
            setNewOpen(false);
            void navigate({ to: "/sales/$saleId", params: { saleId: sale.id } });
          }}
        />
      )}
    </div>
  );
}
