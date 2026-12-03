import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Download } from "lucide-react";
import { localeToBcp47, parseUiLocale, t as translate, type MessageKey } from "@/i18n";
import { formatServiceMoney, parseServiceCurrency } from "@/lib/service-currency";
import { getPublicQuote, markPublicQuoteViewed } from "@/lib/quotes.functions";

/**
 * Página pública do orçamento (link enviado ao cliente). Sem login: tudo vem
 * pelo token. Só mostra o que o cliente pode ver (primeiro nome, itens,
 * valores, formas de pagamento liberadas). "Visto" é marcado pelo navegador,
 * não pela prévia do link no WhatsApp.
 */
export const Route = createFileRoute("/o/$token")({
  head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }] }),
  component: PublicQuotePage,
});

function PublicQuotePage() {
  const { token } = Route.useParams();
  const getFn = useServerFn(getPublicQuote);
  const viewFn = useServerFn(markPublicQuoteViewed);
  const q = useQuery({
    queryKey: ["public-quote", token],
    queryFn: () => getFn({ data: { token } }),
  });
  const [copied, setCopied] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (q.data?.found) void viewFn({ data: { token } }).catch(() => undefined);
  }, [q.data?.found, token, viewFn]);

  const locale = parseUiLocale(q.data && q.data.found ? q.data.locale : "pt");
  const t = (key: MessageKey, vars?: Record<string, string | number>) =>
    translate(locale, key, vars);
  const bcp = localeToBcp47(locale);

  const shell = (children: React.ReactNode) => (
    <div
      style={{
        minHeight: "100vh",
        background: "#F4F5F7",
        color: "#1F2023",
        padding: "24px 12px",
        fontFamily: "Inter, system-ui, sans-serif",
      }}
    >
      <div style={{ maxWidth: 640, margin: "0 auto" }}>{children}</div>
    </div>
  );

  if (q.isLoading) return shell(<p style={{ fontSize: 14, color: "#6B7076" }}>…</p>);
  if (!q.data || !q.data.found) {
    return shell(
      <div style={card}>
        <h1 style={{ fontSize: 18, fontWeight: 600 }}>{t("publicQuote.notFoundTitle")}</h1>
        <p style={{ fontSize: 14, color: "#6B7076", marginTop: 6 }}>
          {t("publicQuote.notFoundBody")}
        </p>
      </div>,
    );
  }

  const d = q.data;
  const currency = parseServiceCurrency(d.currency);
  const money = (cents: number) => formatServiceMoney(cents, currency, locale);
  const day = (iso: string) =>
    new Intl.DateTimeFormat(bcp, {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${iso}T12:00:00Z`));
  const notice = d.quote.replaced
    ? t("publicQuote.replaced")
    : d.quote.cancelled
      ? t("publicQuote.cancelled")
      : d.quote.converted
        ? t("publicQuote.converted")
        : d.quote.expired
          ? t("publicQuote.expired", { date: day(d.quote.valid_until) })
          : null;

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(value);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // Sem permissão de área de transferência: o texto continua visível para copiar à mão.
    }
  };

  return shell(
    <div className="flex flex-col" style={{ gap: 14 }}>
      <div className="flex items-center" style={{ gap: 12 }}>
        {d.business.logo_url && (
          <img
            src={d.business.logo_url}
            alt=""
            style={{ height: 44, width: "auto", borderRadius: 8, objectFit: "contain" }}
          />
        )}
        <div>
          <div style={{ fontSize: 17, fontWeight: 700 }}>{d.business.name}</div>
          <div style={{ fontSize: 12, color: "#6B7076" }}>
            {[d.business.city, d.business.phone].filter(Boolean).join(" · ")}
          </div>
        </div>
      </div>

      {notice && (
        <div
          style={{
            ...card,
            borderColor: "#E5484D",
            color: "#B42318",
            fontSize: 14,
            fontWeight: 500,
          }}
        >
          {notice}
        </div>
      )}

      <div style={card}>
        <div className="flex flex-wrap items-baseline justify-between" style={{ gap: 8 }}>
          <h1 style={{ fontSize: 18, fontWeight: 700 }}>
            {t("publicQuote.title", { number: d.quote.number })}
            {d.quote.revision > 1 ? ` (${t("publicQuote.revision", { n: d.quote.revision })})` : ""}
          </h1>
          <span style={{ fontSize: 13, color: d.quote.expired ? "#B42318" : "#6B7076" }}>
            {t("publicQuote.validUntil", { date: day(d.quote.valid_until) })}
          </span>
        </div>
        {d.quote.customer_first_name && (
          <p style={{ fontSize: 14, marginTop: 4 }}>
            {t("publicQuote.greeting", { name: d.quote.customer_first_name })}
          </p>
        )}

        <div style={{ marginTop: 14 }}>
          {d.items.map((i, idx) => (
            <div
              key={idx}
              className="flex items-start justify-between"
              style={{ gap: 12, padding: "10px 0", borderTop: "1px solid #E6E8EB" }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 500 }}>{i.name}</div>
                {i.description && (
                  <div style={{ fontSize: 12, color: "#6B7076" }}>{i.description}</div>
                )}
                {i.quantity !== 1 && (
                  <div style={{ fontSize: 12, color: "#6B7076" }}>
                    {i.quantity} × {money(i.unit_price_cents)}
                  </div>
                )}
              </div>
              <div style={{ fontSize: 14, fontWeight: 600, whiteSpace: "nowrap" }}>
                {money(i.total_cents)}
              </div>
            </div>
          ))}
        </div>

        <div style={{ borderTop: "1px solid #E6E8EB", paddingTop: 10, marginTop: 4 }}>
          {d.quote.discount_cents > 0 && (
            <>
              <Row label={t("publicQuote.subtotal")} value={money(d.quote.subtotal_cents)} />
              <Row label={t("publicQuote.discount")} value={`- ${money(d.quote.discount_cents)}`} />
            </>
          )}
          <Row label={t("publicQuote.total")} value={money(d.quote.total_cents)} strong />
          {d.quote.deposit_cents > 0 && (
            <Row
              label={t("publicQuote.deposit")}
              value={money(d.quote.deposit_cents)}
              strong
              accent
            />
          )}
        </div>
      </div>

      {d.methods.length > 0 && (
        <div style={card}>
          <h2 style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>
            {t("publicQuote.howToPay")}
          </h2>
          {d.methods.map((m, idx) => (
            <div key={idx} style={{ padding: "8px 0", borderTop: idx ? "1px solid #E6E8EB" : 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>
                {m.name}
                {m.max_installments > 1 && (
                  <span style={{ fontWeight: 400, color: "#6B7076" }}>
                    {" "}
                    · {t("publicQuote.upTo", { n: m.max_installments })}
                  </span>
                )}
              </div>
              {m.kind === "pix" && m.pix_key && (
                <div className="flex flex-wrap items-center" style={{ gap: 8, marginTop: 6 }}>
                  <code
                    style={{
                      fontSize: 13,
                      background: "#F4F5F7",
                      padding: "6px 10px",
                      borderRadius: 8,
                      wordBreak: "break-all",
                    }}
                  >
                    {m.pix_key}
                  </code>
                  <button type="button" onClick={() => void copy(m.pix_key)} style={smallButton}>
                    <Copy size={13} />{" "}
                    {copied === m.pix_key ? t("publicQuote.copied") : t("publicQuote.copyPix")}
                  </button>
                  {m.pix_receiver_name && (
                    <div style={{ width: "100%", fontSize: 12, color: "#6B7076" }}>
                      {t("publicQuote.receiver", { name: m.pix_receiver_name })}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
          <p style={{ fontSize: 12, color: "#6B7076", marginTop: 8 }}>
            {t("publicQuote.sendProof")}
          </p>
        </div>
      )}

      {(d.quote.payment_terms || d.quote.notes) && (
        <div style={card}>
          {d.quote.payment_terms && (
            <>
              <h2 style={{ fontSize: 14, fontWeight: 700 }}>{t("publicQuote.terms")}</h2>
              <p style={{ fontSize: 13, marginTop: 4, whiteSpace: "pre-wrap" }}>
                {d.quote.payment_terms}
              </p>
            </>
          )}
          {d.quote.notes && (
            <>
              <h2
                style={{ fontSize: 14, fontWeight: 700, marginTop: d.quote.payment_terms ? 12 : 0 }}
              >
                {t("publicQuote.notes")}
              </h2>
              <p style={{ fontSize: 13, marginTop: 4, whiteSpace: "pre-wrap" }}>{d.quote.notes}</p>
            </>
          )}
        </div>
      )}

      <a
        href={`/api/public/quote-pdf/${token}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center justify-center"
        style={{
          gap: 8,
          height: 44,
          borderRadius: 999,
          background: "#1F2023",
          color: "#fff",
          fontSize: 14,
          fontWeight: 600,
          textDecoration: "none",
        }}
      >
        <Download size={16} /> {t("publicQuote.downloadPdf")}
      </a>
      <p style={{ fontSize: 11, color: "#8A8F95", textAlign: "center" }}>
        {t("publicQuote.notFiscal")}
      </p>
    </div>,
  );
}

const card: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #E6E8EB",
  borderRadius: 14,
  padding: 16,
};

const smallButton: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  fontSize: 12,
  fontWeight: 600,
  padding: "6px 10px",
  borderRadius: 999,
  border: "1px solid #D5D8DC",
  background: "#fff",
  cursor: "pointer",
  color: "#1F2023",
};

function Row({
  label,
  value,
  strong,
  accent,
}: {
  label: string;
  value: string;
  strong?: boolean;
  accent?: boolean;
}) {
  return (
    <div
      className="flex items-center justify-between"
      style={{ padding: "3px 0", fontSize: strong ? 15 : 13 }}
    >
      <span style={{ color: strong ? "#1F2023" : "#6B7076", fontWeight: strong ? 600 : 400 }}>
        {label}
      </span>
      <span style={{ fontWeight: strong ? 700 : 500, color: accent ? "#0B7A4B" : "#1F2023" }}>
        {value}
      </span>
    </div>
  );
}
