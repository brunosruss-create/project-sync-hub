import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { DEFAULT_BUSINESS_TIMEZONE } from "@/i18n/timezones";
import {
  addDaysIso,
  editCreatesRevision,
  isQuoteExpired,
  isQuoteOpen,
  itemsSubtotalCents,
  todayInTimezone,
  type QuoteStatus,
} from "@/lib/sales-policy";
import {
  ItemInput,
  PaymentInput,
  assertDiscountAndDeposit,
  recordSalePayment,
} from "@/lib/sales.functions";
import {
  insertSaleWithNumber,
  loadSalesActor,
  logSaleEvent,
  resolveSaleContact,
  type SalesActor,
} from "@/lib/sales.server";
import {
  QUOTE_COLS,
  QUOTE_ITEM_COLS,
  customerPaymentMethods,
  insertQuote,
  isValidPublicToken,
  loadVisibleQuote,
  logQuoteEvent,
  publicQuotePdfUrl,
  publicQuoteUrl,
  quotePdfInput,
  replaceQuoteItems,
  type QuoteRow,
} from "@/lib/quotes.server";

/**
 * Orçamentos (etapa 1b). Escrita só aqui, com service role e filtro por
 * owner_user_id. Orçamento enviado não se edita: editar cria revisão nova
 * (mesmo número, link novo). Não existe aprovação pelo link — quem converte em
 * venda é a equipe, com os mesmos dados.
 */

function fail(message: string): never {
  throw new Error(message);
}

const num = (v: number | string | null | undefined) => Number(v ?? 0);

// ───────────────────────── Lista e detalhe ─────────────────────────

export type QuoteListRow = {
  id: string;
  number: string;
  revision: number;
  customer_name: string;
  status: QuoteStatus;
  expired: boolean;
  total_cents: number;
  deposit_cents: number;
  valid_until: string;
  seller_name: string | null;
  created_at: string;
  sent_at: string | null;
  viewed_at: string | null;
  converted_sale_id: string | null;
};

export const listQuotes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        status: z.enum(["open", "converted", "closed", "all"]).default("open"),
        search: z.string().trim().max(80).default(""),
        contact_id: z.string().uuid().optional(),
        limit: z.number().int().min(1).max(200).default(100),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<QuoteListRow[]> => {
    const actor = await loadSalesActor(context.userId);
    let q = actor.db
      .from("quotes")
      .select(
        "id,number,revision,customer_name,status,total_cents,deposit_cents,valid_until,seller_user_id,contact_id,created_at,sent_at,viewed_at,converted_sale_id",
      )
      .eq("owner_user_id", actor.ownerId)
      .neq("status", "superseded")
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (data.status === "open") q = q.in("status", ["draft", "sent", "viewed"]);
    else if (data.status === "converted") q = q.eq("status", "converted");
    else if (data.status === "closed") q = q.eq("status", "cancelled");
    if (data.contact_id) q = q.eq("contact_id", data.contact_id);
    const term = data.search.replace(/[%,()]/g, " ").trim();
    if (term) q = q.or(`number.ilike.%${term}%,customer_name.ilike.%${term}%`);
    if (!actor.isManager) {
      const { data: assigned } = await actor.db
        .from("contacts")
        .select("id")
        .eq("owner_user_id", actor.ownerId)
        .eq("assigned_agent_id", actor.userId);
      const ids = ((assigned ?? []) as any[]).map((c) => c.id);
      const ors = [`seller_user_id.eq.${actor.userId}`];
      if (ids.length) ors.push(`contact_id.in.(${ids.join(",")})`);
      q = q.or(ors.join(","));
    }
    const { data: rows, error } = await q;
    if (error) fail(error.message);
    const list = (rows ?? []) as any[];
    const names = await actor.userNames(list.map((r) => r.seller_user_id).filter(Boolean));
    const today = todayInTimezone(actor.settings.timezone);
    return list.map((r) => ({
      id: r.id,
      number: r.number,
      revision: r.revision,
      customer_name: r.customer_name,
      status: r.status,
      expired: isQuoteOpen(r.status) && isQuoteExpired(r.valid_until, today),
      total_cents: num(r.total_cents),
      deposit_cents: num(r.deposit_cents),
      valid_until: r.valid_until,
      seller_name: r.seller_user_id ? (names.get(r.seller_user_id) ?? null) : null,
      created_at: r.created_at,
      sent_at: r.sent_at,
      viewed_at: r.viewed_at,
      converted_sale_id: r.converted_sale_id,
    }));
  });

async function loadQuoteItems(db: typeof supabaseAdmin, ownerId: string, quoteId: string) {
  const { data } = await db
    .from("quote_items")
    .select(QUOTE_ITEM_COLS)
    .eq("quote_id", quoteId)
    .eq("owner_user_id", ownerId)
    .order("sort_order", { ascending: true });
  return ((data ?? []) as any[]).map((i) => ({
    id: i.id as string,
    service_id: (i.service_id as string | null) ?? null,
    name: i.name as string,
    description: (i.description as string) ?? "",
    quantity: num(i.quantity),
    unit_price_cents: num(i.unit_price_cents),
    total_cents: num(i.total_cents),
  }));
}

export type QuoteDetail = Awaited<ReturnType<typeof buildQuoteDetail>>;

async function buildQuoteDetail(actor: SalesActor, quoteId: string) {
  const q = await loadVisibleQuote(actor, quoteId);
  const [items, events, saleRow] = await Promise.all([
    loadQuoteItems(actor.db, actor.ownerId, q.id),
    actor.db
      .from("quote_events")
      .select("id,kind,data,actor_user_id,created_at")
      .eq("quote_id", q.id)
      .eq("owner_user_id", actor.ownerId)
      .order("created_at", { ascending: false })
      .limit(100),
    q.converted_sale_id
      ? actor.db
          .from("sales")
          .select("id,number")
          .eq("id", q.converted_sale_id)
          .eq("owner_user_id", actor.ownerId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const evRows = (events.data ?? []) as any[];
  const { data: biz } = await actor.db
    .from("profiles")
    .select("business_name")
    .eq("id", actor.ownerId)
    .maybeSingle();
  const names = await actor.userNames(
    [q.seller_user_id, q.created_by, ...evRows.map((e) => e.actor_user_id)].filter(
      Boolean,
    ) as string[],
  );
  const today = todayInTimezone(actor.settings.timezone);
  const open = isQuoteOpen(q.status);
  const expired = open && isQuoteExpired(q.valid_until, today);
  return {
    quote: {
      id: q.id,
      number: q.number,
      revision: q.revision,
      contact_id: q.contact_id,
      customer_name: q.customer_name,
      customer_phone: q.customer_phone,
      seller_user_id: q.seller_user_id,
      status: q.status,
      currency: q.currency,
      subtotal_cents: num(q.subtotal_cents),
      discount_cents: num(q.discount_cents),
      total_cents: num(q.total_cents),
      deposit_cents: num(q.deposit_cents),
      valid_until: q.valid_until,
      payment_terms: q.payment_terms,
      notes: q.notes,
      sent_at: q.sent_at,
      viewed_at: q.viewed_at,
      converted_at: q.converted_at,
      cancelled_at: q.cancelled_at,
      cancel_reason: q.cancel_reason,
      created_by: q.created_by,
      created_at: q.created_at,
    },
    expired,
    businessName: ((biz as any)?.business_name as string) ?? "",
    link: publicQuoteUrl(q.public_token),
    sale: (saleRow as any).data as { id: string; number: string } | null,
    items,
    events: evRows.map((e) => ({
      id: e.id as string,
      kind: e.kind as string,
      data: (e.data ?? {}) as Record<string, string | number | boolean | null>,
      actor_user_id: (e.actor_user_id as string | null) ?? null,
      created_at: e.created_at as string,
    })),
    names: Object.fromEntries(names),
    permissions: {
      isManager: actor.isManager,
      canEdit: open,
      editCreatesRevision: editCreatesRevision(q.status),
      canSend: open && !!q.contact_id,
      canConvert: open,
      canCancel: open,
      canChangeSeller: actor.isManager,
      agentMaxDiscountPercent: actor.settings.agentMaxDiscountPercent,
    },
  };
}

export const getQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    return buildQuoteDetail(actor, data.id);
  });

// ───────────────────────── Criar e editar ─────────────────────────

const QuoteFields = z.object({
  items: z.array(ItemInput).min(1).max(100),
  discount_cents: z.number().int().min(0).default(0),
  deposit_cents: z.number().int().min(0).default(0),
  valid_until: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  payment_terms: z.string().max(1000).default(""),
  notes: z.string().max(2000).default(""),
  seller_user_id: z.string().uuid().nullable().optional(),
});

async function assertSeller(actor: SalesActor, sellerId: string) {
  if (sellerId === actor.ownerId) return;
  const { data } = await actor.db
    .from("workspace_members")
    .select("member_user_id")
    .eq("workspace_owner_id", actor.ownerId)
    .eq("member_user_id", sellerId)
    .eq("active", true)
    .maybeSingle();
  if (!data) fail("Vendedor não pertence a este workspace.");
}

function checkValidity(actor: SalesActor, validUntil: string | undefined): string {
  const today = todayInTimezone(actor.settings.timezone);
  const v = validUntil ?? addDaysIso(today, actor.settings.quoteValidityDays);
  if (v < today) fail("A validade não pode ser uma data passada.");
  if (v > addDaysIso(today, 366)) fail("Validade longa demais.");
  return v;
}

export const createQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    QuoteFields.extend({
      contact: z.union([
        z.object({ id: z.string().uuid() }),
        z.object({
          name: z.string().trim().min(1).max(120),
          phone: z.string().trim().min(8).max(32),
        }),
      ]),
    }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    if (!actor.settings.enabled) fail("O módulo de vendas está desligado neste workspace.");
    const sellerId = actor.isManager ? (data.seller_user_id ?? actor.userId) : actor.userId;
    await assertSeller(actor, sellerId);
    const subtotal = itemsSubtotalCents(data.items);
    assertDiscountAndDeposit(actor, subtotal, data.discount_cents, data.deposit_cents);
    const validUntil = checkValidity(actor, data.valid_until);
    const contact = await resolveSaleContact(actor, data.contact);

    const quote = await insertQuote(actor, {
      contact_id: contact.id,
      customer_name: contact.name,
      customer_phone: contact.phone,
      seller_user_id: sellerId,
      status: "draft",
      currency: actor.settings.currency,
      valid_until: validUntil,
      payment_terms: data.payment_terms,
      notes: data.notes,
      created_by: actor.userId,
    });
    try {
      await replaceQuoteItems(actor, quote.id, data.items);
    } catch (e) {
      await actor.db.from("quotes").delete().eq("id", quote.id).eq("owner_user_id", actor.ownerId);
      throw e;
    }
    // Desconto e entrada depois dos itens: o trigger limita os dois ao subtotal/total.
    await actor.db
      .from("quotes")
      .update({ discount_cents: data.discount_cents, deposit_cents: data.deposit_cents })
      .eq("id", quote.id)
      .eq("owner_user_id", actor.ownerId);
    await logQuoteEvent(actor.db, actor.ownerId, quote.id, actor.userId, "created", {
      number: quote.number,
      items: data.items.length,
      new_contact: contact.created,
    });
    return { id: quote.id, number: quote.number };
  });

export const updateQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => QuoteFields.extend({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    const q = await loadVisibleQuote(actor, data.id);
    if (!isQuoteOpen(q.status)) fail("Este orçamento não pode mais ser alterado.");
    if (data.seller_user_id && data.seller_user_id !== q.seller_user_id && !actor.isManager) {
      fail("Apenas o gestor troca o vendedor.");
    }
    const sellerId = data.seller_user_id ?? q.seller_user_id ?? actor.userId;
    await assertSeller(actor, sellerId);
    const subtotal = itemsSubtotalCents(data.items);
    assertDiscountAndDeposit(actor, subtotal, data.discount_cents, data.deposit_cents);
    const validUntil = checkValidity(actor, data.valid_until ?? q.valid_until);

    if (editCreatesRevision(q.status)) {
      // Já está com o cliente: nova revisão, link novo. A anterior sai de cena.
      const rev = await insertQuote(
        actor,
        {
          contact_id: q.contact_id,
          customer_name: q.customer_name,
          customer_phone: q.customer_phone,
          seller_user_id: sellerId,
          status: "draft",
          currency: q.currency,
          valid_until: validUntil,
          payment_terms: data.payment_terms,
          notes: data.notes,
          created_by: actor.userId,
        },
        { number: q.number, revision: q.revision, parentId: q.id },
      );
      await replaceQuoteItems(actor, rev.id, data.items);
      await actor.db
        .from("quotes")
        .update({ discount_cents: data.discount_cents, deposit_cents: data.deposit_cents })
        .eq("id", rev.id)
        .eq("owner_user_id", actor.ownerId);
      await actor.db
        .from("quotes")
        .update({ status: "superseded" })
        .eq("id", q.id)
        .eq("owner_user_id", actor.ownerId);
      await logQuoteEvent(actor.db, actor.ownerId, q.id, actor.userId, "superseded", {
        revision: rev.revision,
      });
      await logQuoteEvent(actor.db, actor.ownerId, rev.id, actor.userId, "revision_created", {
        from_revision: q.revision,
        before_total_cents: num(q.total_cents),
      });
      return { id: rev.id, revisionCreated: true };
    }

    await replaceQuoteItems(actor, q.id, data.items);
    const { error } = await actor.db
      .from("quotes")
      .update({
        discount_cents: data.discount_cents,
        deposit_cents: data.deposit_cents,
        valid_until: validUntil,
        payment_terms: data.payment_terms,
        notes: data.notes,
        seller_user_id: sellerId,
      })
      .eq("id", q.id)
      .eq("owner_user_id", actor.ownerId);
    if (error) fail(error.message);
    await logQuoteEvent(actor.db, actor.ownerId, q.id, actor.userId, "updated", {
      before_total_cents: num(q.total_cents),
    });
    return { id: q.id, revisionCreated: false };
  });

// ───────────────────────── Enviar, cancelar, converter ─────────────────────────

export const sendQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), message: z.string().trim().min(1).max(3000) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    const q = await loadVisibleQuote(actor, data.id);
    if (!isQuoteOpen(q.status)) fail("Este orçamento não pode mais ser enviado.");
    if (isQuoteExpired(q.valid_until, todayInTimezone(actor.settings.timezone))) {
      fail("Orçamento vencido: edite e ajuste a validade antes de enviar.");
    }
    if (!q.contact_id) fail("Orçamento sem cliente vinculado.");
    const link = publicQuoteUrl(q.public_token);
    const text = data.message.includes(link)
      ? data.message
      : data.message.includes("{link}")
        ? data.message.split("{link}").join(link)
        : `${data.message}\n\n${link}`;

    const { data: contact } = await actor.db
      .from("contacts")
      .select("id,phone,channel")
      .eq("id", q.contact_id)
      .eq("owner_user_id", actor.ownerId)
      .maybeSingle();
    if (!contact) fail("Cliente não encontrado.");
    const c = contact as { id: string; phone: string | null; channel: string | null };

    const { resolveConnectedWhatsAppPipe, deliverCustomerMessage } =
      await import("@/lib/booking-confirmation.server");
    const pipe = await resolveConnectedWhatsAppPipe(actor.ownerId);
    const isWhatsApp = !c.channel || c.channel.startsWith("whatsapp");
    let via: "pdf" | "text";
    if (isWhatsApp && pipe?.kind === "qr") {
      // WhatsApp do QR (Evolution): vai o PDF anexado, com a mensagem e o link.
      const { sendMediaToContact } = await import("@/lib/evolution.server");
      await sendMediaToContact({
        ownerUserId: actor.ownerId,
        contactId: c.id,
        url: publicQuotePdfUrl(q.public_token),
        mime: "application/pdf",
        name: `${q.number}${q.revision > 1 ? `-r${q.revision}` : ""}.pdf`,
        caption: text,
        sentBy: actor.userId,
      });
      via = "pdf";
    } else {
      // Oficial, Instagram ou Facebook: mensagem com o link (a página tem o PDF).
      const outcome = await deliverCustomerMessage({
        ownerUserId: actor.ownerId,
        contactId: c.id,
        phone: c.phone ?? "",
        text,
      });
      if (outcome === "unavailable") fail("Nenhum canal conectado para falar com este cliente.");
      if (outcome !== "sent") {
        fail(
          "O canal não permitiu enviar agora (conversa fora da janela de 24h). Envie o link manualmente.",
        );
      }
      via = "text";
      // Pelo canal oficial o envio não passa pelo caminho de mensagem do
      // atendente; quem mandou o orçamento assume a conversa do mesmo jeito.
      const { claimConversationForHuman } = await import("@/lib/kanban-contact.server");
      await claimConversationForHuman(c.id, actor.userId);
    }
    const now = new Date().toISOString();
    await actor.db
      .from("quotes")
      .update({ status: q.status === "draft" ? "sent" : q.status, sent_at: q.sent_at ?? now })
      .eq("id", q.id)
      .eq("owner_user_id", actor.ownerId);
    await logQuoteEvent(actor.db, actor.ownerId, q.id, actor.userId, "sent", { via });
    return { ok: true, via };
  });

/** Marca como enviado sem mandar nada (quando o atendente copiou o link). */
export const markQuoteSent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    const q = await loadVisibleQuote(actor, data.id);
    if (q.status !== "draft") return { ok: true };
    await actor.db
      .from("quotes")
      .update({ status: "sent", sent_at: new Date().toISOString() })
      .eq("id", q.id)
      .eq("owner_user_id", actor.ownerId);
    await logQuoteEvent(actor.db, actor.ownerId, q.id, actor.userId, "sent", {
      via: "link_copied",
    });
    return { ok: true };
  });

export const cancelQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), reason: z.string().trim().min(3).max(300) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    const q = await loadVisibleQuote(actor, data.id);
    if (!isQuoteOpen(q.status)) fail("Este orçamento já foi encerrado.");
    const { error } = await actor.db
      .from("quotes")
      .update({
        status: "cancelled",
        cancelled_at: new Date().toISOString(),
        cancel_reason: data.reason,
      })
      .eq("id", q.id)
      .eq("owner_user_id", actor.ownerId);
    if (error) fail(error.message);
    await logQuoteEvent(actor.db, actor.ownerId, q.id, actor.userId, "cancelled", {
      reason: data.reason,
    });
    return { ok: true };
  });

/**
 * Orçamento vira venda com os mesmos dados: cliente, vendedor, itens, valores,
 * desconto, entrada e condições. Pode registrar o primeiro pagamento junto.
 */
export const convertQuoteToSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), payment: PaymentInput.nullable().optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    const q = await loadVisibleQuote(actor, data.id);
    if (!isQuoteOpen(q.status)) fail("Este orçamento já foi convertido ou encerrado.");
    // Trava otimista: só um clique converte.
    const { data: locked } = await actor.db
      .from("quotes")
      .update({ status: "converted", converted_at: new Date().toISOString() })
      .eq("id", q.id)
      .eq("owner_user_id", actor.ownerId)
      .in("status", ["draft", "sent", "viewed"])
      .select("id")
      .maybeSingle();
    if (!locked) fail("Este orçamento já foi convertido.");

    const items = await loadQuoteItems(actor.db, actor.ownerId, q.id);
    let saleId: string | null = null;
    try {
      const sale = await insertSaleWithNumber(actor, {
        contact_id: q.contact_id,
        customer_name: q.customer_name,
        customer_phone: q.customer_phone,
        seller_user_id: q.seller_user_id ?? actor.userId,
        origin: "quote",
        quote_id: q.id,
        currency: q.currency,
        discount_cents: 0,
        deposit_cents: 0,
        notes: q.notes,
        payment_terms: q.payment_terms,
        created_by: actor.userId,
      });
      saleId = sale.id;
      const { error: itemsErr } = await actor.db.from("sale_items").insert(
        items.map((i, idx) => ({
          sale_id: sale.id,
          owner_user_id: actor.ownerId,
          service_id: i.service_id,
          name: i.name,
          description: i.description,
          quantity: i.quantity,
          unit_price_cents: i.unit_price_cents,
          sort_order: idx,
        })),
      );
      if (itemsErr) throw new Error(itemsErr.message);
      await actor.db
        .from("sales")
        .update({ discount_cents: num(q.discount_cents), deposit_cents: num(q.deposit_cents) })
        .eq("id", sale.id)
        .eq("owner_user_id", actor.ownerId);
      await actor.db
        .from("quotes")
        .update({ converted_sale_id: sale.id })
        .eq("id", q.id)
        .eq("owner_user_id", actor.ownerId);
      await logSaleEvent(actor, sale.id, "created", {
        number: sale.number,
        origin: "quote",
        quote_number: q.number,
        items: items.length,
      });
      await logQuoteEvent(actor.db, actor.ownerId, q.id, actor.userId, "converted", {
        sale_number: sale.number,
      });
      if (data.payment) await recordSalePayment(actor, sale.id, data.payment);
      return { saleId: sale.id, saleNumber: sale.number };
    } catch (e) {
      // Desfaz: o orçamento volta a ficar aberto se a venda não nasceu inteira.
      if (saleId) {
        const { count } = await actor.db
          .from("sale_payments")
          .select("id", { count: "exact", head: true })
          .eq("sale_id", saleId);
        if ((count ?? 0) === 0) {
          await actor.db.from("sales").delete().eq("id", saleId).eq("owner_user_id", actor.ownerId);
          await actor.db
            .from("quotes")
            .update({ status: q.status, converted_at: null, converted_sale_id: null })
            .eq("id", q.id)
            .eq("owner_user_id", actor.ownerId);
        }
      } else {
        await actor.db
          .from("quotes")
          .update({ status: q.status, converted_at: null })
          .eq("id", q.id)
          .eq("owner_user_id", actor.ownerId);
      }
      throw e;
    }
  });

export const getQuotePdf = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    const q = await loadVisibleQuote(actor, data.id);
    const bytes = await renderQuotePdf(q, actor.settings.timezone);
    return {
      fileName: `${q.number}${q.revision > 1 ? `-r${q.revision}` : ""}.pdf`,
      base64: Buffer.from(bytes).toString("base64"),
    };
  });

/** PDF do orçamento. Usado pela equipe e pelo link público (por token). */
export async function renderQuotePdf(
  q: QuoteRow,
  timezone: string,
  opts: { forPublicLink?: boolean } = {},
): Promise<Uint8Array> {
  const ownerId = await ownerOfQuote(q.id);
  const [items, methods, sellerName] = await Promise.all([
    loadQuoteItems(supabaseAdmin, ownerId, q.id),
    customerPaymentMethods(ownerId),
    q.seller_user_id
      ? supabaseAdmin
          .from("profiles")
          .select("full_name")
          .eq("id", q.seller_user_id)
          .maybeSingle()
          .then((r) => ((r.data as any)?.full_name as string | null) ?? null)
      : Promise.resolve(null),
  ]);
  const { renderCommercialPdf } = await import("@/lib/sale-receipt.server");
  return renderCommercialPdf(supabaseAdmin, ownerId, {
    ...quotePdfInput({
      quote: q,
      items,
      sellerName,
      methods,
      expired: isQuoteOpen(q.status) && isQuoteExpired(q.valid_until, todayInTimezone(timezone)),
    }),
    // O link pode ser repassado: a versão pública não leva o telefone do cliente.
    ...(opts.forPublicLink ? { customerPhone: "" } : {}),
  });
}

async function ownerOfQuote(quoteId: string): Promise<string> {
  const { data } = await supabaseAdmin
    .from("quotes")
    .select("owner_user_id")
    .eq("id", quoteId)
    .maybeSingle();
  if (!data) throw new Error("Orçamento não encontrado.");
  return (data as { owner_user_id: string }).owner_user_id;
}

// ───────────────────────── Link público (sem login) ─────────────────────────

/** Orçamento pelo token do link. Só devolve o que o cliente pode ver. */
export async function loadPublicQuote(token: string) {
  if (!isValidPublicToken(token)) return null;
  const { data } = await supabaseAdmin
    .from("quotes")
    .select(`${QUOTE_COLS},owner_user_id`)
    .eq("public_token", token)
    .maybeSingle();
  if (!data) return null;
  const row = data as unknown as QuoteRow & { owner_user_id: string };
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select(
      "business_name,business_phone,business_logo_url,business_city,business_state,business_timezone,chat_locale,ui_locale,service_currency",
    )
    .eq("id", row.owner_user_id)
    .maybeSingle();
  return { quote: row, profile: (profile ?? {}) as Record<string, any> };
}

const TokenInput = z.object({ token: z.string().min(10).max(80) });

export const getPublicQuote = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => TokenInput.parse(input))
  .handler(async ({ data }) => {
    const found = await loadPublicQuote(data.token);
    if (!found) return { found: false as const };
    const { quote: q, profile: p } = found;
    const tz =
      typeof p.business_timezone === "string" && p.business_timezone
        ? p.business_timezone
        : DEFAULT_BUSINESS_TIMEZONE;
    const [items, methods] = await Promise.all([
      loadQuoteItems(supabaseAdmin, q.owner_user_id, q.id),
      customerPaymentMethods(q.owner_user_id),
    ]);
    const open = isQuoteOpen(q.status);
    return {
      found: true as const,
      locale: (p.chat_locale ?? p.ui_locale ?? "pt") as string,
      currency: (q.currency || p.service_currency || "brl") as string,
      business: {
        name: (p.business_name as string) ?? "",
        phone: (p.business_phone as string) ?? "",
        logo_url: (p.business_logo_url as string) ?? "",
        city: [p.business_city, p.business_state].filter(Boolean).join("/"),
      },
      quote: {
        number: q.number,
        revision: q.revision,
        // Só o primeiro nome: o link pode ser repassado.
        customer_first_name: (q.customer_name || "").trim().split(/\s+/)[0] ?? "",
        status: q.status,
        // Substituído ou cancelado: o cliente vê que não vale mais.
        valid: open && !isQuoteExpired(q.valid_until, todayInTimezone(tz)),
        expired: open && isQuoteExpired(q.valid_until, todayInTimezone(tz)),
        replaced: q.status === "superseded",
        cancelled: q.status === "cancelled",
        converted: q.status === "converted",
        created_at: q.created_at,
        valid_until: q.valid_until,
        subtotal_cents: num(q.subtotal_cents),
        discount_cents: num(q.discount_cents),
        total_cents: num(q.total_cents),
        deposit_cents: num(q.deposit_cents),
        payment_terms: q.payment_terms,
        notes: q.notes,
      },
      items: items.map((i) => ({
        name: i.name,
        description: i.description,
        quantity: i.quantity,
        unit_price_cents: i.unit_price_cents,
        total_cents: i.total_cents,
      })),
      methods: open ? methods : [],
    };
  });

/** Chamado pela página no navegador (não pela prévia do link no WhatsApp). */
export const markPublicQuoteViewed = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => TokenInput.parse(input))
  .handler(async ({ data }) => {
    const found = await loadPublicQuote(data.token);
    if (!found) return { ok: false };
    const q = found.quote;
    if (q.viewed_at || !isQuoteOpen(q.status)) return { ok: true };
    await supabaseAdmin
      .from("quotes")
      .update({
        viewed_at: new Date().toISOString(),
        status: q.status === "sent" ? "viewed" : q.status,
      })
      .eq("id", q.id)
      .is("viewed_at", null);
    await logQuoteEvent(supabaseAdmin, q.owner_user_id, q.id, null, "viewed", {});
    return { ok: true };
  });

export async function publicQuotePdf(
  token: string,
): Promise<{ bytes: Uint8Array; fileName: string } | null> {
  const found = await loadPublicQuote(token);
  if (!found) return null;
  const q = found.quote;
  const tz =
    typeof found.profile.business_timezone === "string" && found.profile.business_timezone
      ? found.profile.business_timezone
      : DEFAULT_BUSINESS_TIMEZONE;
  const bytes = await renderQuotePdf(q, tz, { forPublicLink: true });
  return { bytes, fileName: `${q.number}${q.revision > 1 ? `-r${q.revision}` : ""}.pdf` };
}
