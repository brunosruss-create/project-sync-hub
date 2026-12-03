import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { localeToBcp47, parseUiLocale, type UiLocale } from "@/i18n/locales";
import { DEFAULT_BUSINESS_TIMEZONE } from "@/i18n/timezones";
import { formatServiceMoney, parseServiceCurrency } from "@/lib/service-currency";
import type { SalesActor } from "@/lib/sales.server";
import type { SaleDetail } from "@/lib/sales.functions";

/**
 * PDFs comerciais (A4): recibo/pedido da venda e orçamento. Fontes padrão do
 * PDF (Helvetica, WinAnsi): cobrem acentos de PT/ES, mas não emoji — o texto
 * passa por `safe()` antes de ir para a página. Não é documento fiscal, e o
 * rodapé diz.
 */

const LABELS: Record<UiLocale, Record<string, string>> = {
  pt: {
    titleReceipt: "Pedido / Recibo",
    titleQuote: "Orçamento",
    revision: "revisão",
    date: "Data",
    validUntil: "Válido até",
    expired: "ORÇAMENTO VENCIDO",
    customer: "Cliente",
    phone: "Telefone",
    seller: "Vendedor",
    item: "Descrição",
    qty: "Qtd.",
    unit: "Unitário",
    total: "Total",
    subtotal: "Subtotal",
    discount: "Desconto",
    grandTotal: "Total",
    deposit: "Entrada combinada",
    depositQuote: "Entrada para agendar",
    paid: "Pago",
    pending: "Aguardando conferência",
    balance: "Saldo a pagar",
    payments: "Pagamentos",
    refund: "Estorno",
    howToPay: "Formas de pagamento",
    pixKey: "Chave PIX",
    receiver: "Recebedor",
    upTo: "até {n}x",
    terms: "Condições de pagamento",
    notes: "Observações",
    cancelled: "CANCELADO",
    notFiscal: "Documento sem valor fiscal.",
    page: "Página",
  },
  en: {
    titleReceipt: "Order / Receipt",
    titleQuote: "Quote",
    revision: "revision",
    date: "Date",
    validUntil: "Valid until",
    expired: "EXPIRED QUOTE",
    customer: "Customer",
    phone: "Phone",
    seller: "Salesperson",
    item: "Description",
    qty: "Qty",
    unit: "Unit price",
    total: "Total",
    subtotal: "Subtotal",
    discount: "Discount",
    grandTotal: "Total",
    deposit: "Agreed down payment",
    depositQuote: "Down payment to book",
    paid: "Paid",
    pending: "Awaiting confirmation",
    balance: "Balance due",
    payments: "Payments",
    refund: "Refund",
    howToPay: "Payment methods",
    pixKey: "PIX key",
    receiver: "Receiver",
    upTo: "up to {n}x",
    terms: "Payment terms",
    notes: "Notes",
    cancelled: "CANCELLED",
    notFiscal: "This is not a tax invoice.",
    page: "Page",
  },
  es: {
    titleReceipt: "Pedido / Recibo",
    titleQuote: "Presupuesto",
    revision: "revisión",
    date: "Fecha",
    validUntil: "Válido hasta",
    expired: "PRESUPUESTO VENCIDO",
    customer: "Cliente",
    phone: "Teléfono",
    seller: "Vendedor",
    item: "Descripción",
    qty: "Cant.",
    unit: "Unitario",
    total: "Total",
    subtotal: "Subtotal",
    discount: "Descuento",
    grandTotal: "Total",
    deposit: "Anticipo acordado",
    depositQuote: "Anticipo para agendar",
    paid: "Pagado",
    pending: "Esperando verificación",
    balance: "Saldo a pagar",
    payments: "Pagos",
    refund: "Reembolso",
    howToPay: "Medios de pago",
    pixKey: "Clave PIX",
    receiver: "Receptor",
    upTo: "hasta {n} cuotas",
    terms: "Condiciones de pago",
    notes: "Observaciones",
    cancelled: "CANCELADO",
    notFiscal: "Documento sin valor fiscal.",
    page: "Página",
  },
};

/** Remove o que a fonte WinAnsi não desenha (emoji etc.). */
function safe(text: string | null | undefined): string {
  return (text ?? "")
    .normalize("NFC")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x09\x0A\x0D\x20-\x7E -ÿ–—•€]/g, "");
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const out: string[] = [];
  for (const para of safe(text).split(/\r?\n/)) {
    const words = para.split(/\s+/);
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(next, size) <= maxWidth) {
        line = next;
        continue;
      }
      if (line) out.push(line);
      // Palavra maior que a linha: quebra no meio.
      let rest = w;
      while (font.widthOfTextAtSize(rest, size) > maxWidth && rest.length > 1) {
        let cut = rest.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > maxWidth) cut--;
        out.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    out.push(line);
  }
  return out;
}

/**
 * Só busca logo hospedada no Storage do próprio Supabase: a URL vem do perfil
 * e o servidor não deve sair buscando endereço arbitrário (SSRF).
 */
function isAllowedLogoUrl(url: string): boolean {
  try {
    const u = new URL(url);
    const base = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
    if (!base) return false;
    return u.protocol === "https:" && u.host === new URL(base).host;
  } catch {
    return false;
  }
}

async function fetchLogo(doc: PDFDocument, url: string | null | undefined) {
  if (!url || !isAllowedLogoUrl(url)) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000), redirect: "error" });
    if (!res.ok) return null;
    const type = res.headers.get("content-type") ?? "";
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > 3 * 1024 * 1024) return null;
    if (type.includes("png") || url.toLowerCase().endsWith(".png"))
      return await doc.embedPng(bytes);
    if (type.includes("jpeg") || type.includes("jpg") || /\.jpe?g$/i.test(url)) {
      return await doc.embedJpg(bytes);
    }
  } catch {
    // Logo é enfeite: sem ele o documento sai igual.
  }
  return null;
}

export type CommercialDocItem = {
  name: string;
  description?: string | null;
  quantity: number;
  unit_price_cents: number;
  total_cents: number;
};

export type CommercialDocInput = {
  kind: "receipt" | "quote";
  number: string;
  revision?: number;
  createdAt: string;
  validUntil?: string | null;
  expired?: boolean;
  cancelled?: boolean;
  currency: string;
  customerName: string;
  customerPhone: string;
  sellerName?: string | null;
  items: CommercialDocItem[];
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  depositCents: number;
  paidCents?: number;
  pendingCents?: number;
  balanceCents?: number;
  payments?: {
    type: string;
    status: string;
    method_name: string;
    installments: number;
    amount_cents: number;
    paid_at: string;
  }[];
  methods?: {
    kind: string;
    name: string;
    max_installments: number;
    pix_key: string;
    pix_receiver_name: string;
  }[];
  paymentTerms?: string | null;
  notes?: string | null;
};

type Db = SalesActor["db"];

export async function renderCommercialPdf(
  db: Db,
  ownerId: string,
  input: CommercialDocInput,
): Promise<Uint8Array> {
  const { data: profile } = await db
    .from("profiles")
    .select(
      "business_name,business_legal_name,business_document_number,business_phone,business_address,business_street,business_address_number,business_neighborhood,business_city,business_state,business_logo_url,business_timezone,chat_locale,ui_locale,sales_receipt_footer,service_currency",
    )
    .eq("id", ownerId)
    .maybeSingle();
  const p = (profile ?? {}) as Record<string, any>;
  const locale = parseUiLocale(p.chat_locale ?? p.ui_locale);
  const L = LABELS[locale];
  const currency = parseServiceCurrency(input.currency || p.service_currency);
  const money = (cents: number) => safe(formatServiceMoney(cents, currency, locale));
  const timeZone = (() => {
    const tz = typeof p.business_timezone === "string" ? p.business_timezone : "";
    try {
      if (tz) new Intl.DateTimeFormat("en", { timeZone: tz });
      return tz || DEFAULT_BUSINESS_TIMEZONE;
    } catch {
      return DEFAULT_BUSINESS_TIMEZONE;
    }
  })();
  const bcp = localeToBcp47(locale);
  const dateFmt = new Intl.DateTimeFormat(bcp, {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const dayFmt = new Intl.DateTimeFormat(bcp, {
    timeZone: "UTC",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  const doc = await PDFDocument.create();
  doc.setTitle(safe(input.number));
  doc.setProducer("chatzen");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const logo = await fetchLogo(doc, p.business_logo_url);

  const W = 595.28;
  const H = 841.89;
  const M = 42;
  const ink = rgb(0.12, 0.12, 0.14);
  const muted = rgb(0.42, 0.44, 0.48);
  const line = rgb(0.85, 0.86, 0.88);
  const red = rgb(0.8, 0.15, 0.15);

  const pages: PDFPage[] = [];
  let page = doc.addPage([W, H]);
  pages.push(page);
  let y = H - M;

  const ensure = (needed: number) => {
    if (y - needed < M + 30) {
      page = doc.addPage([W, H]);
      pages.push(page);
      y = H - M;
    }
  };
  const text = (s: string, x: number, size = 10, f: PDFFont = font, color = ink) => {
    page.drawText(safe(s), { x, y, size, font: f, color });
  };
  const right = (s: string, xRight: number, size = 10, f: PDFFont = font, color = ink) => {
    const t = safe(s);
    page.drawText(t, { x: xRight - f.widthOfTextAtSize(t, size), y, size, font: f, color });
  };
  const hr = () => {
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: line });
  };

  // ── Cabeçalho do negócio ──
  let textX = M;
  if (logo) {
    const h = 48;
    const w = Math.min((logo.width / logo.height) * h, 140);
    page.drawImage(logo, { x: M, y: y - h + 10, width: w, height: h });
    textX = M + w + 14;
  }
  text(p.business_name || "", textX, 15, bold);
  y -= 16;
  const bizLines = [
    p.business_legal_name,
    p.business_document_number,
    p.business_street
      ? [
          p.business_street,
          p.business_address_number,
          p.business_neighborhood,
          [p.business_city, p.business_state].filter(Boolean).join("/"),
        ]
          .filter(Boolean)
          .join(", ")
      : p.business_address,
    p.business_phone,
  ].filter((s) => typeof s === "string" && s.trim());
  for (const l of bizLines) {
    text(l, textX, 9, font, muted);
    y -= 12;
  }
  y = Math.min(y, H - M - 52);
  y -= 10;
  hr();
  y -= 22;

  // ── Título ──
  const isQuote = input.kind === "quote";
  const rev = isQuote && (input.revision ?? 1) > 1 ? ` (${L.revision} ${input.revision})` : "";
  text(`${isQuote ? L.titleQuote : L.titleReceipt} ${input.number}${rev}`, M, 14, bold);
  right(`${L.date}: ${dateFmt.format(new Date(input.createdAt))}`, W - M, 9, font, muted);
  y -= 14;
  if (isQuote && input.validUntil) {
    right(
      `${L.validUntil}: ${dayFmt.format(new Date(`${input.validUntil}T00:00:00Z`))}`,
      W - M,
      9,
      bold,
      input.expired ? red : ink,
    );
  }
  y -= 4;
  if (input.cancelled) {
    text(L.cancelled, M, 11, bold, red);
    y -= 14;
  } else if (input.expired) {
    text(L.expired, M, 11, bold, red);
    y -= 14;
  }
  y -= 4;
  text(`${L.customer}: `, M, 10, bold);
  text(input.customerName || "—", M + bold.widthOfTextAtSize(`${L.customer}: `, 10), 10);
  y -= 13;
  if (input.customerPhone) {
    text(`${L.phone}: ${input.customerPhone}`, M, 9, font, muted);
    y -= 12;
  }
  if (input.sellerName) {
    text(`${L.seller}: ${input.sellerName}`, M, 9, font, muted);
    y -= 12;
  }
  y -= 10;

  // ── Itens ──
  const colQty = W - M - 230;
  const colUnit = W - M - 110;
  const colTotal = W - M;
  const descWidth = colQty - M - 50;
  const tableHeader = () => {
    page.drawRectangle({
      x: M,
      y: y - 5,
      width: W - 2 * M,
      height: 18,
      color: rgb(0.95, 0.96, 0.97),
    });
    text(L.item, M + 6, 9, bold);
    right(L.qty, colQty, 9, bold);
    right(L.unit, colUnit, 9, bold);
    right(L.total, colTotal - 6, 9, bold);
    y -= 20;
  };
  tableHeader();
  for (const item of input.items) {
    const lines = wrap(item.name, font, 10, descWidth);
    const descLines = item.description ? wrap(item.description, font, 8, descWidth) : [];
    ensure(lines.length * 12 + descLines.length * 10 + 8);
    if (y === H - M) tableHeader();
    text(lines[0] ?? "", M + 6, 10);
    const qty = Number.isInteger(item.quantity)
      ? String(item.quantity)
      : item.quantity.toLocaleString(bcp);
    right(qty, colQty, 10);
    right(money(item.unit_price_cents), colUnit, 10);
    right(money(item.total_cents), colTotal - 6, 10);
    y -= 12;
    for (const l of lines.slice(1)) {
      text(l, M + 6, 10);
      y -= 12;
    }
    for (const l of descLines) {
      text(l, M + 6, 8, font, muted);
      y -= 10;
    }
    y -= 4;
    hr();
    y -= 12;
  }

  // ── Totais ──
  const rows: [string, string, boolean][] = [[L.subtotal, money(input.subtotalCents), false]];
  if (input.discountCents > 0) rows.push([L.discount, `- ${money(input.discountCents)}`, false]);
  rows.push([L.grandTotal, money(input.totalCents), true]);
  if (input.depositCents > 0) {
    rows.push([isQuote ? L.depositQuote : L.deposit, money(input.depositCents), isQuote]);
  }
  if (!isQuote) {
    rows.push([L.paid, money(input.paidCents ?? 0), false]);
    if ((input.pendingCents ?? 0) > 0)
      rows.push([L.pending, money(input.pendingCents ?? 0), false]);
    if (!input.cancelled) rows.push([L.balance, money(Math.max(0, input.balanceCents ?? 0)), true]);
  }
  ensure(rows.length * 15 + 10);
  for (const [label, value, strong] of rows) {
    right(label, colUnit, 10, strong ? bold : font, strong ? ink : muted);
    right(value, colTotal - 6, 10, strong ? bold : font);
    y -= 15;
  }
  y -= 8;

  // ── Pagamentos (recibo) ──
  const pays = (input.payments ?? []).filter((x) => x.status !== "rejected");
  if (!isQuote && pays.length > 0) {
    ensure(30);
    text(L.payments, M, 11, bold);
    y -= 15;
    for (const pay of pays) {
      ensure(14);
      const kind = pay.type === "refund" ? `${L.refund} - ` : "";
      const inst = pay.installments > 1 ? ` (${pay.installments}x)` : "";
      const pend = pay.status === "pending" ? ` - ${L.pending}` : "";
      text(
        `${dateFmt.format(new Date(pay.paid_at))}  ${kind}${pay.method_name}${inst}${pend}`,
        M + 6,
        9,
        font,
        pay.status === "pending" ? muted : ink,
      );
      right(`${pay.type === "refund" ? "- " : ""}${money(pay.amount_cents)}`, colTotal - 6, 9);
      y -= 13;
    }
    y -= 8;
  }

  // ── Formas de pagamento (orçamento) ──
  const methods = isQuote ? (input.methods ?? []) : [];
  if (methods.length > 0 && !input.cancelled) {
    ensure(30);
    text(L.howToPay, M, 11, bold);
    y -= 15;
    for (const m of methods) {
      ensure(28);
      const inst =
        m.max_installments > 1 ? ` (${L.upTo.replace("{n}", String(m.max_installments))})` : "";
      text(`• ${m.name}${inst}`, M + 6, 10);
      y -= 13;
      if (m.kind === "pix" && m.pix_key) {
        text(`${L.pixKey}: `, M + 18, 9, bold);
        text(m.pix_key, M + 18 + bold.widthOfTextAtSize(`${L.pixKey}: `, 9), 9);
        y -= 12;
        if (m.pix_receiver_name) {
          text(`${L.receiver}: ${m.pix_receiver_name}`, M + 18, 9, font, muted);
          y -= 12;
        }
      }
    }
    y -= 8;
  }

  // ── Condições e observações ──
  const blocks: [string, string][] = [];
  if (input.paymentTerms?.trim()) blocks.push([L.terms, input.paymentTerms]);
  if (input.notes?.trim()) blocks.push([L.notes, input.notes]);
  for (const [title, body] of blocks) {
    const lines = wrap(body, font, 9, W - 2 * M);
    ensure(16 + lines.length * 12);
    text(title, M, 10, bold);
    y -= 13;
    for (const l of lines) {
      ensure(12);
      text(l, M, 9);
      y -= 12;
    }
    y -= 6;
  }

  // ── Rodapé em todas as páginas ──
  const footer = [p.sales_receipt_footer, L.notFiscal].filter(
    (x) => typeof x === "string" && x.trim(),
  ) as string[];
  pages.forEach((pg, idx) => {
    let fy = M - 4;
    const footerLines = footer.flatMap((f) => wrap(f, font, 8, W - 2 * M - 60)).slice(0, 4);
    for (const l of footerLines.reverse()) {
      pg.drawText(l, { x: M, y: fy, size: 8, font, color: muted });
      fy += 10;
    }
    const label = `${L.page} ${idx + 1}/${pages.length}`;
    pg.drawText(label, {
      x: W - M - font.widthOfTextAtSize(label, 8),
      y: M - 4,
      size: 8,
      font,
      color: muted,
    });
  });

  return doc.save();
}

export async function buildSaleReceiptPdf(
  actor: SalesActor,
  detail: SaleDetail,
): Promise<Uint8Array> {
  const s = detail.sale;
  return renderCommercialPdf(actor.db, actor.ownerId, {
    kind: "receipt",
    number: s.number,
    createdAt: s.created_at,
    cancelled: s.status === "cancelled",
    currency: s.currency,
    customerName: s.customer_name,
    customerPhone: s.customer_phone,
    sellerName: s.seller_user_id ? (detail.names[s.seller_user_id] ?? null) : null,
    items: detail.items,
    subtotalCents: s.subtotal_cents,
    discountCents: s.discount_cents,
    totalCents: s.total_cents,
    depositCents: s.deposit_cents,
    paidCents: s.paid_cents,
    pendingCents: s.pending_cents,
    balanceCents: s.balance_cents,
    payments: detail.payments,
    paymentTerms: s.payment_terms,
    notes: s.notes,
  });
}
