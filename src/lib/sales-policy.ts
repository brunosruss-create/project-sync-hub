// Regras puras (sem I/O) do módulo de vendas. Servidor e telas usam o mesmo
// critério; os testes ficam em src/lib/__tests__/sales-policy.test.ts.
//
// O banco calcula totais e saldo (triggers em 20261203013000_sales_module.sql).
// Aqui ficam só as decisões de papel e de limite, para o servidor recusar
// antes de gravar e a tela esconder o que não pode.

export const PAYMENT_METHOD_KINDS = [
  "pix",
  "cash",
  "debit_card",
  "credit_card",
  "bank_transfer",
  "boleto",
  "other",
] as const;
export type PaymentMethodKind = (typeof PAYMENT_METHOD_KINDS)[number];

export const SALE_STATUSES = ["open", "in_progress", "ready", "delivered", "cancelled"] as const;
export type SaleStatus = (typeof SALE_STATUSES)[number];

export const SALE_PAYMENT_STATUSES = ["unpaid", "deposit_paid", "partial", "paid"] as const;
export type SalePaymentStatus = (typeof SALE_PAYMENT_STATUSES)[number];

export type SaleOrigin = "counter" | "whatsapp" | "quote";

/** Venda ainda aceita mudança de itens, desconto e entrada. */
export function isSaleEditable(status: SaleStatus): boolean {
  return status === "open" || status === "in_progress" || status === "ready";
}

/** Venda ainda aceita pagamento novo. Entregue aceita: saldo pago depois da retirada. */
export function acceptsPayments(status: SaleStatus): boolean {
  return status !== "cancelled";
}

/**
 * Maior desconto permitido, em centavos. Gestor não tem teto; atendente
 * fica no % configurado sobre o subtotal.
 */
export function maxDiscountCents(
  subtotalCents: number,
  isManager: boolean,
  agentMaxPercent: number,
): number {
  if (isManager) return Math.max(0, subtotalCents);
  const pct = Math.min(100, Math.max(0, agentMaxPercent || 0));
  return Math.floor((Math.max(0, subtotalCents) * pct) / 100);
}

/** Entrada sugerida a partir do % padrão. O atendente pode mudar livremente. */
export function suggestedDepositCents(totalCents: number, percent: number): number {
  const pct = Math.min(100, Math.max(0, percent || 0));
  return Math.round((Math.max(0, totalCents) * pct) / 100);
}

/**
 * Pagamento registrado nasce confirmado, exceto PIX quando o workspace exige
 * conferência do gestor e quem registra não é gestor.
 */
export function initialPaymentStatus(args: {
  methodKind: PaymentMethodKind;
  pixRequiresManager: boolean;
  isManager: boolean;
}): "pending" | "confirmed" {
  if (args.methodKind === "pix" && args.pixRequiresManager && !args.isManager) return "pending";
  return "confirmed";
}

/**
 * Quem pode marcar "Pronto": o gestor, ou o profissional que executa (login
 * vinculado ao cadastro de profissional). O vendedor nunca marca o Pronto da
 * própria venda, a não ser que seja o gestor — é o que impede serviço
 * fantasma gerando comissão.
 */
export function canMarkReady(args: {
  userId: string;
  isManager: boolean;
  sellerUserId: string | null;
  professionalLinkedUserId: string | null;
}): boolean {
  if (args.isManager) return true;
  if (!args.professionalLinkedUserId || args.professionalLinkedUserId !== args.userId) return false;
  return args.sellerUserId !== args.userId;
}

/** Número de documento com 5 dígitos aleatórios: o cliente não deduz o volume. */
export function randomDocNumber(prefix: "VEN" | "ORC", random: () => number = Math.random): string {
  const n = 10000 + Math.floor(random() * 90000);
  return `${prefix}-${Math.min(99999, n)}`;
}

/** Valor de um item: quantidade x preço unitário, arredondado como o banco faz. */
export function itemTotalCents(quantity: number, unitPriceCents: number): number {
  return Math.round(quantity * unitPriceCents);
}

export function itemsSubtotalCents(
  items: { quantity: number; unit_price_cents: number }[],
): number {
  return items.reduce((acc, i) => acc + itemTotalCents(i.quantity, i.unit_price_cents), 0);
}

// ───────────────────────── Orçamentos ─────────────────────────

export const QUOTE_STATUSES = [
  "draft",
  "sent",
  "viewed",
  "converted",
  "cancelled",
  "superseded",
] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

/** Orçamento que ainda vale como proposta (não convertido, cancelado nem substituído). */
export function isQuoteOpen(status: QuoteStatus): boolean {
  return status === "draft" || status === "sent" || status === "viewed";
}

/** Vencido = data de validade já passou (compara só a data, AAAA-MM-DD). */
export function isQuoteExpired(validUntil: string, todayIso: string): boolean {
  return validUntil < todayIso;
}

/**
 * Editar orçamento já enviado gera nova revisão: o cliente nunca vê dois
 * valores diferentes no mesmo link.
 */
export function editCreatesRevision(status: QuoteStatus): boolean {
  return status === "sent" || status === "viewed";
}

/** Data de hoje (AAAA-MM-DD) num fuso. */
export function todayInTimezone(timeZone: string, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/** Soma dias a uma data AAAA-MM-DD. */
export function addDaysIso(dateIso: string, days: number): string {
  const d = new Date(`${dateIso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
