import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { randomDocNumber, type QuoteStatus } from "@/lib/sales-policy";
import type { CommercialDocInput } from "@/lib/sale-receipt.server";
import type { SalesActor } from "@/lib/sales.server";

/**
 * Peças server-only dos orçamentos. Service role: toda consulta filtra por
 * `owner_user_id`, e a visibilidade do atendente repete `public.is_quote_visible`
 * (migration 20261203030000_quotes.sql).
 */

export type QuoteRow = {
  id: string;
  number: string;
  revision: number;
  parent_quote_id: string | null;
  contact_id: string | null;
  customer_name: string;
  customer_phone: string;
  seller_user_id: string | null;
  status: QuoteStatus;
  currency: string;
  subtotal_cents: number | string;
  discount_cents: number | string;
  total_cents: number | string;
  deposit_cents: number | string;
  valid_until: string;
  payment_terms: string;
  notes: string;
  public_token: string;
  sent_at: string | null;
  viewed_at: string | null;
  converted_sale_id: string | null;
  converted_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export const QUOTE_COLS =
  "id,number,revision,parent_quote_id,contact_id,customer_name,customer_phone,seller_user_id,status,currency,subtotal_cents,discount_cents,total_cents,deposit_cents,valid_until,payment_terms,notes,public_token,sent_at,viewed_at,converted_sale_id,converted_at,cancelled_at,cancel_reason,created_by,created_at,updated_at";

export const QUOTE_ITEM_COLS =
  "id,service_id,name,description,quantity,unit_price_cents,total_cents,sort_order";

/** Token do link público: 24 bytes aleatórios (base64url, 32 caracteres). */
export function newPublicToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Buffer.from(bytes).toString("base64url");
}

export function isValidPublicToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{24,64}$/.test(token);
}

export function publicAppUrl(): string {
  const raw =
    process.env.PUBLIC_APP_URL ||
    process.env.APP_PUBLIC_URL ||
    process.env.VITE_PUBLIC_APP_URL ||
    "https://www.chatzen.online";
  return raw.replace(/\/$/, "");
}

export function publicQuoteUrl(token: string): string {
  return `${publicAppUrl()}/o/${token}`;
}

export function publicQuotePdfUrl(token: string): string {
  return `${publicAppUrl()}/api/public/quote-pdf/${token}`;
}

export async function loadVisibleQuote(actor: SalesActor, quoteId: string): Promise<QuoteRow> {
  const { data, error } = await actor.db
    .from("quotes")
    .select(QUOTE_COLS)
    .eq("id", quoteId)
    .eq("owner_user_id", actor.ownerId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Orçamento não encontrado.");
  const q = data as unknown as QuoteRow;
  if (actor.isManager || q.seller_user_id === actor.userId) return q;
  if (q.contact_id) {
    const { data: c } = await actor.db
      .from("contacts")
      .select("id")
      .eq("id", q.contact_id)
      .eq("owner_user_id", actor.ownerId)
      .eq("assigned_agent_id", actor.userId)
      .maybeSingle();
    if (c) return q;
  }
  throw new Error("Orçamento não encontrado.");
}

/**
 * Insere orçamento. Sem `number` sorteia um ORC-xxxxx novo (tenta de novo se
 * colidir); com `number` é uma revisão do mesmo orçamento.
 */
export async function insertQuote(
  actor: SalesActor,
  fields: Record<string, unknown>,
  revisionOf?: { number: string; revision: number; parentId: string },
): Promise<{ id: string; number: string; revision: number; public_token: string }> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const number = revisionOf?.number ?? randomDocNumber("ORC");
    const { data, error } = await actor.db
      .from("quotes")
      .insert({
        ...fields,
        owner_user_id: actor.ownerId,
        number,
        revision: revisionOf ? revisionOf.revision + 1 : 1,
        parent_quote_id: revisionOf?.parentId ?? null,
        public_token: newPublicToken(),
      })
      .select("id,number,revision,public_token")
      .single();
    if (!error && data)
      return data as { id: string; number: string; revision: number; public_token: string };
    if (error && (error as { code?: string }).code !== "23505") throw new Error(error.message);
  }
  throw new Error("Não foi possível gerar o número do orçamento. Tente de novo.");
}

export async function replaceQuoteItems(
  actor: SalesActor,
  quoteId: string,
  items: {
    service_id?: string | null;
    name: string;
    description: string;
    quantity: number;
    unit_price_cents: number;
  }[],
) {
  const { error: delErr } = await actor.db
    .from("quote_items")
    .delete()
    .eq("quote_id", quoteId)
    .eq("owner_user_id", actor.ownerId);
  if (delErr) throw new Error(delErr.message);
  const { error } = await actor.db.from("quote_items").insert(
    items.map((i, idx) => ({
      quote_id: quoteId,
      owner_user_id: actor.ownerId,
      service_id: i.service_id ?? null,
      name: i.name,
      description: i.description,
      quantity: i.quantity,
      unit_price_cents: i.unit_price_cents,
      sort_order: idx,
    })),
  );
  if (error) throw new Error(error.message);
}

export async function logQuoteEvent(
  db: typeof supabaseAdmin,
  ownerId: string,
  quoteId: string,
  actorUserId: string | null,
  kind: string,
  data: Record<string, unknown>,
): Promise<void> {
  const { error } = await db.from("quote_events").insert({
    quote_id: quoteId,
    owner_user_id: ownerId,
    actor_user_id: actorUserId,
    kind,
    data,
  });
  if (error) console.warn("[quotes] falha ao gravar histórico:", error.message);
}

/** Formas de pagamento que o dono liberou para o cliente ver. */
export async function customerPaymentMethods(ownerId: string) {
  const { data } = await supabaseAdmin
    .from("payment_methods")
    .select("kind,name,max_installments,pix_key,pix_key_type,pix_receiver_name,sort_order")
    .eq("owner_user_id", ownerId)
    .eq("is_active", true)
    .eq("show_to_customer", true)
    .order("sort_order", { ascending: true });
  return ((data ?? []) as any[]).map((m) => ({
    kind: String(m.kind),
    name: String(m.name),
    max_installments: Number(m.max_installments ?? 1),
    pix_key: String(m.pix_key ?? ""),
    pix_key_type: String(m.pix_key_type ?? ""),
    pix_receiver_name: String(m.pix_receiver_name ?? ""),
  }));
}

export function quotePdfInput(args: {
  quote: QuoteRow;
  items: {
    name: string;
    description: string | null;
    quantity: number;
    unit_price_cents: number;
    total_cents: number;
  }[];
  sellerName: string | null;
  methods: Awaited<ReturnType<typeof customerPaymentMethods>>;
  expired: boolean;
}): CommercialDocInput {
  const q = args.quote;
  return {
    kind: "quote",
    number: q.number,
    revision: q.revision,
    createdAt: q.created_at,
    validUntil: q.valid_until,
    expired: args.expired,
    cancelled: q.status === "cancelled" || q.status === "superseded",
    currency: q.currency,
    customerName: q.customer_name,
    customerPhone: q.customer_phone,
    sellerName: args.sellerName,
    items: args.items,
    subtotalCents: Number(q.subtotal_cents),
    discountCents: Number(q.discount_cents),
    totalCents: Number(q.total_cents),
    depositCents: Number(q.deposit_cents),
    methods: args.methods,
    paymentTerms: q.payment_terms,
    notes: q.notes,
  };
}
