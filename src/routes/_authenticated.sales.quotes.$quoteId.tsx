import * as React from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowLeft, Ban, Copy, Download, ExternalLink, Pencil, Receipt, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Field, inputStyle } from "@/features/settings/settings-layout";
import { useLocale } from "@/i18n/locale-provider";
import { localeToBcp47 } from "@/i18n/locales";
import type { MessageKey } from "@/i18n";
import { cancelQuote, getQuote, getQuotePdf } from "@/lib/quotes.functions";
import { QuoteModal } from "@/features/sales/quote-modal";
import { ConvertQuoteModal, SendQuoteModal, formatIsoDay } from "@/features/sales/quote-actions";
import {
  QuoteStatusBadge,
  SummaryRow,
  downloadBase64Pdf,
  errorText,
  sectionCard,
  sectionTitle,
  useSalesSettings,
} from "@/features/sales/sale-ui";

export const Route = createFileRoute("/_authenticated/sales/quotes/$quoteId")({
  component: QuoteDetailPage,
});

function QuoteDetailPage() {
  const { quoteId } = Route.useParams();
  const { t, formatMoney, locale } = useLocale();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const settings = useSalesSettings();
  const getFn = useServerFn(getQuote);
  const pdfFn = useServerFn(getQuotePdf);
  const q = useQuery({
    queryKey: ["quote", quoteId],
    queryFn: () => getFn({ data: { id: quoteId } }),
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["quote", quoteId] });
    void qc.invalidateQueries({ queryKey: ["quotes"] });
  };
  const bcp = localeToBcp47(locale);

  const [editOpen, setEditOpen] = React.useState(false);
  const [sendOpen, setSendOpen] = React.useState(false);
  const [convertOpen, setConvertOpen] = React.useState(false);
  const [cancelOpen, setCancelOpen] = React.useState(false);

  const pdf = useMutation({
    mutationFn: () => pdfFn({ data: { id: quoteId } }),
    onSuccess: (r) => downloadBase64Pdf(r.fileName, r.base64),
    onError: (e) => toast.error(errorText(e, t("sales.detail.receiptFail"))),
  });

  if (q.isLoading)
    return <div style={{ color: "var(--text-muted)", fontSize: 13 }}>{t("common.loading")}</div>;
  if (q.error || !q.data) {
    return (
      <div className="flex flex-col" style={{ gap: 12 }}>
        <BackLink />
        <div style={{ color: "var(--danger)", fontSize: 13 }}>
          {(q.error as Error)?.message ?? t("common.loadError")}
        </div>
      </div>
    );
  }
  const d = q.data;
  const s = d.quote;
  const perms = d.permissions;
  const name = (id: string | null | undefined) => (id ? (d.names[id] ?? "—") : "—");

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(d.link);
      toast.success(t("sales.quote.linkCopied"));
    } catch {
      toast.error(t("sales.quote.copyFail"));
    }
  };

  return (
    <div className="flex flex-col" style={{ gap: 16, maxWidth: 1100 }}>
      <BackLink />

      <div className="flex flex-wrap items-start justify-between" style={{ gap: 12 }}>
        <div>
          <div className="flex flex-wrap items-center" style={{ gap: 8 }}>
            <h1 style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.015em" }}>
              {s.number}
              {s.revision > 1 && (
                <span style={{ fontSize: 14, color: "var(--text-muted)", fontWeight: 500 }}>
                  {" "}
                  {t("sales.quote.revisionShort", { n: s.revision })}
                </span>
              )}
            </h1>
            <QuoteStatusBadge status={s.status} expired={d.expired} />
          </div>
          <p style={{ marginTop: 4, fontSize: 13 }}>
            <strong>{s.customer_name || "—"}</strong>
            <span style={{ color: "var(--text-muted)" }}> · {s.customer_phone}</span>
          </p>
          <p style={{ marginTop: 2, fontSize: 12, color: "var(--text-muted)" }}>
            {t("sales.detail.sellerLine", { name: name(s.seller_user_id) })} ·{" "}
            {t("sales.quote.validUntilLine", { date: formatIsoDay(s.valid_until, bcp) })}
          </p>
        </div>
        <div className="flex flex-wrap items-center" style={{ gap: 8 }}>
          <Button variant="outline" disabled={pdf.isPending} onClick={() => pdf.mutate()}>
            <Download size={14} /> {pdf.isPending ? t("common.loading") : t("sales.quote.pdf")}
          </Button>
          {perms.canEdit && (
            <Button variant="outline" onClick={() => setEditOpen(true)}>
              <Pencil size={14} /> {t("common.edit")}
            </Button>
          )}
          {perms.canSend && (
            <Button variant="secondary" onClick={() => setSendOpen(true)}>
              <Send size={14} /> {t("sales.quote.send")}
            </Button>
          )}
          {perms.canConvert && (
            <Button onClick={() => setConvertOpen(true)}>
              <Receipt size={14} /> {t("sales.quote.convert")}
            </Button>
          )}
        </div>
      </div>

      {d.sale && (
        <div style={{ ...sectionCard, fontSize: 13 }}>
          {t("sales.quote.convertedBanner")}{" "}
          <Link
            to="/sales/$saleId"
            params={{ saleId: d.sale.id }}
            style={{ color: "var(--brand-400)", fontWeight: 600 }}
          >
            {d.sale.number}
          </Link>
        </div>
      )}
      {s.status === "superseded" && (
        <div style={{ ...sectionCard, fontSize: 13 }}>{t("sales.quote.supersededBanner")}</div>
      )}
      {s.status === "cancelled" && (
        <div style={{ ...sectionCard, borderColor: "var(--danger)", fontSize: 13 }}>
          <strong>{t("sales.quote.cancelledBanner")}</strong>
          {s.cancel_reason ? ` — ${s.cancel_reason}` : ""}
        </div>
      )}
      {d.expired && (
        <div style={{ ...sectionCard, borderColor: "var(--danger)", fontSize: 13 }}>
          {t("sales.quote.expiredBanner")}
        </div>
      )}

      <div className="flex flex-wrap items-start" style={{ gap: 16 }}>
        <div className="flex flex-col" style={{ gap: 16, minWidth: 0, flex: "999 1 520px" }}>
          <section style={sectionCard}>
            <div style={sectionTitle}>{t("sales.new.items")}</div>
            {d.items.map((i) => (
              <div
                key={i.id}
                className="flex items-start justify-between"
                style={{ gap: 12, padding: "8px 0", borderBottom: "1px solid var(--border)" }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 500 }}>{i.name}</div>
                  {i.description && (
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{i.description}</div>
                  )}
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {i.quantity} × {formatMoney(i.unit_price_cents)}
                  </div>
                </div>
                <div style={{ fontSize: 13, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                  {formatMoney(i.total_cents)}
                </div>
              </div>
            ))}
            {(s.payment_terms || s.notes) && (
              <div className="flex flex-col" style={{ gap: 8, marginTop: 12 }}>
                {s.payment_terms && (
                  <div style={{ fontSize: 12 }}>
                    <span style={{ color: "var(--text-muted)" }}>{t("sales.new.terms")}: </span>
                    {s.payment_terms}
                  </div>
                )}
                {s.notes && (
                  <div style={{ fontSize: 12 }}>
                    <span style={{ color: "var(--text-muted)" }}>{t("sales.new.notes")}: </span>
                    {s.notes}
                  </div>
                )}
              </div>
            )}
          </section>

          <section style={sectionCard}>
            <div style={sectionTitle}>{t("sales.detail.history")}</div>
            {d.events.map((e) => (
              <div
                key={e.id}
                style={{ fontSize: 12, padding: "5px 0", borderBottom: "1px solid var(--border)" }}
              >
                <span style={{ color: "var(--text-muted)" }}>
                  {new Date(e.created_at).toLocaleString(bcp)} ·{" "}
                  {e.actor_user_id ? name(e.actor_user_id) : t("sales.quote.customerActor")} ·{" "}
                </span>
                {t(`sales.quote.events.${e.kind}` as MessageKey)}
                {typeof e.data.sale_number === "string" ? ` — ${e.data.sale_number}` : ""}
                {typeof e.data.reason === "string" && e.data.reason ? ` — ${e.data.reason}` : ""}
              </div>
            ))}
          </section>
        </div>

        <div className="flex flex-col" style={{ gap: 16, flex: "1 1 280px", minWidth: 0 }}>
          <section style={sectionCard}>
            <div style={sectionTitle}>{t("sales.detail.summary")}</div>
            <SummaryRow label={t("sales.summary.subtotal")} value={formatMoney(s.subtotal_cents)} />
            {s.discount_cents > 0 && (
              <SummaryRow
                label={t("sales.summary.discount")}
                value={`- ${formatMoney(s.discount_cents)}`}
              />
            )}
            <SummaryRow
              label={t("sales.summary.total")}
              value={formatMoney(s.total_cents)}
              strong
            />
            {s.deposit_cents > 0 && (
              <SummaryRow
                label={t("sales.quote.depositToBook")}
                value={formatMoney(s.deposit_cents)}
                tone="muted"
              />
            )}
          </section>

          <section style={sectionCard}>
            <div style={sectionTitle}>{t("sales.quote.link")}</div>
            <div
              style={{
                fontSize: 12,
                color: "var(--text-muted)",
                wordBreak: "break-all",
                marginBottom: 8,
              }}
            >
              {d.link}
            </div>
            <div className="flex flex-wrap" style={{ gap: 8 }}>
              <Button variant="outline" size="sm" onClick={() => void copyLink()}>
                <Copy size={13} /> {t("sales.quote.copyLink")}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => window.open(d.link, "_blank", "noopener,noreferrer")}
              >
                <ExternalLink size={13} /> {t("sales.quote.openLink")}
              </Button>
            </div>
            <div style={{ fontSize: 12, marginTop: 10 }}>
              <div style={{ color: "var(--text-muted)" }}>
                {t("sales.quote.sentAt")}:{" "}
                {s.sent_at ? new Date(s.sent_at).toLocaleString(bcp) : "—"}
              </div>
              <div style={{ color: "var(--text-muted)" }}>
                {t("sales.quote.viewedAt")}:{" "}
                {s.viewed_at ? new Date(s.viewed_at).toLocaleString(bcp) : "—"}
              </div>
            </div>
          </section>

          {perms.canCancel && (
            <Button
              variant="outline"
              onClick={() => setCancelOpen(true)}
              style={{ color: "var(--danger)" }}
            >
              <Ban size={14} /> {t("sales.quote.cancel")}
            </Button>
          )}
        </div>
      </div>

      {settings.data && editOpen && (
        <QuoteModal
          open={editOpen}
          onOpenChange={setEditOpen}
          settings={settings.data}
          editing={d}
          onSaved={(res) => {
            setEditOpen(false);
            refresh();
            if (res.id !== quoteId) {
              void navigate({ to: "/sales/quotes/$quoteId", params: { quoteId: res.id } });
            }
            if (res.send) setTimeout(() => setSendOpen(true), 300);
          }}
        />
      )}
      <SendQuoteModal
        open={sendOpen}
        onOpenChange={setSendOpen}
        detail={d}
        onSent={() => {
          setSendOpen(false);
          refresh();
        }}
      />
      <ConvertQuoteModal
        open={convertOpen}
        onOpenChange={setConvertOpen}
        detail={d}
        onConverted={(r) => {
          setConvertOpen(false);
          void qc.invalidateQueries({ queryKey: ["sales"] });
          void navigate({ to: "/sales/$saleId", params: { saleId: r.saleId } });
        }}
      />
      {cancelOpen && (
        <CancelQuoteModal quoteId={quoteId} onClose={() => setCancelOpen(false)} onDone={refresh} />
      )}
    </div>
  );
}

function BackLink() {
  const { t } = useLocale();
  return (
    <Link
      to="/sales/quotes"
      className="inline-flex items-center"
      style={{ gap: 6, fontSize: 12, color: "var(--text-muted)" }}
    >
      <ArrowLeft size={14} /> {t("sales.tabs.quotes")}
    </Link>
  );
}

function CancelQuoteModal({
  quoteId,
  onClose,
  onDone,
}: {
  quoteId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useLocale();
  const cancelFn = useServerFn(cancelQuote);
  const [reason, setReason] = React.useState("");
  const cancel = useMutation({
    mutationFn: () => cancelFn({ data: { id: quoteId, reason } }),
    onSuccess: () => {
      toast.success(t("sales.quote.cancelDone"));
      onClose();
      onDone();
    },
    onError: (e) => toast.error(errorText(e, t("common.loadError"))),
  });
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      size="sm"
      title={t("sales.quote.cancel")}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {t("common.back")}
          </Button>
          <Button
            variant="destructive"
            disabled={reason.trim().length < 3 || cancel.isPending}
            onClick={() => cancel.mutate()}
          >
            {t("sales.quote.cancel")}
          </Button>
        </>
      }
    >
      <Field label={t("sales.detail.reason")}>
        <input
          style={inputStyle}
          value={reason}
          autoFocus
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
    </Modal>
  );
}
