import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileText, Search } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { inputStyle } from "@/features/settings/settings-layout";
import { useLocale } from "@/i18n/locale-provider";
import { localeToBcp47 } from "@/i18n/locales";
import type { MessageKey } from "@/i18n";
import { listQuotes } from "@/lib/quotes.functions";
import { QuoteStatusBadge, SalesTabs, useSalesSettings } from "@/features/sales/sale-ui";
import { formatIsoDay } from "@/features/sales/quote-actions";

export const Route = createFileRoute("/_authenticated/sales/quotes/")({
  component: QuotesPage,
});

type Filter = "open" | "converted" | "closed" | "all";
const FILTERS: Filter[] = ["open", "converted", "closed", "all"];

function QuotesPage() {
  const { t, formatMoney, formatDate, locale } = useLocale();
  const settings = useSalesSettings();
  const listFn = useServerFn(listQuotes);
  const [filter, setFilter] = React.useState<Filter>("open");
  const [search, setSearch] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  React.useEffect(() => {
    const id = window.setTimeout(() => setDebounced(search), 300);
    return () => window.clearTimeout(id);
  }, [search]);

  const quotes = useQuery({
    queryKey: ["quotes", filter, debounced],
    queryFn: () => listFn({ data: { status: filter, search: debounced, limit: 100 } }),
    enabled: !!settings.data?.enabled,
  });
  const bcp = localeToBcp47(locale);

  if (settings.isLoading) return null;
  if (!settings.data?.enabled) {
    return (
      <EmptyState
        icon={<FileText size={40} style={{ color: "var(--brand-400)" }} aria-hidden />}
        title={t("sales.disabled.title")}
        description={
          settings.data?.isManager ? t("sales.disabled.bodyManager") : t("sales.disabled.bodyAgent")
        }
      />
    );
  }
  const rows = quotes.data ?? [];

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div>
        <h1 style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.015em" }}>
          {t("sales.title")}
        </h1>
        <p style={{ marginTop: 2, fontSize: 12, color: "var(--text-muted)" }}>
          {t("sales.quote.listSubtitle")}
        </p>
      </div>
      <SalesTabs current="quotes" />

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
              {t(`sales.quote.filters.${f}` as MessageKey)}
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
            placeholder={t("sales.quote.searchPlaceholder")}
            aria-label={t("sales.quote.searchPlaceholder")}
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

      {quotes.error ? (
        <div style={{ color: "var(--danger)", fontSize: 13 }}>
          {(quotes.error as Error).message}
        </div>
      ) : quotes.isLoading ? (
        <div style={{ color: "var(--text-muted)", fontSize: 13 }}>{t("common.loading")}</div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<FileText size={40} style={{ color: "var(--brand-400)" }} aria-hidden />}
          title={t("sales.quote.emptyTitle")}
          description={t("sales.quote.emptyBody")}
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
          <div style={{ minWidth: 760 }}>
            <div
              className="grid"
              style={{
                gridTemplateColumns: "120px 1.4fr 1fr 110px 110px 130px",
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
              <span>{t("sales.quote.validUntil")}</span>
              <span>{t("sales.cols.status")}</span>
            </div>
            {rows.map((r) => (
              <Link
                key={r.id}
                to="/sales/quotes/$quoteId"
                params={{ quoteId: r.id }}
                className="grid items-center"
                style={{
                  gridTemplateColumns: "120px 1.4fr 1fr 110px 110px 130px",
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
                  {r.revision > 1 && (
                    <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 500 }}>
                      {" "}
                      r{r.revision}
                    </span>
                  )}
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
                <span style={{ color: r.expired ? "var(--danger)" : "var(--text-muted)" }}>
                  {formatIsoDay(r.valid_until, bcp)}
                </span>
                <span>
                  <QuoteStatusBadge status={r.status} expired={r.expired} />
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
