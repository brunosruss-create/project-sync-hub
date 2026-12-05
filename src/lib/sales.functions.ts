import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  PAYMENT_METHOD_KINDS,
  acceptsPayments,
  canMarkReady,
  initialPaymentStatus,
  isSaleEditable,
  itemsSubtotalCents,
  maxDiscountCents,
  type PaymentMethodKind,
  type SaleStatus,
} from "@/lib/sales-policy";
import {
  insertSaleWithNumber,
  loadSalesActor,
  loadVisibleSale,
  logSaleEvent,
  resolveSaleContact,
  type SalesActor,
} from "@/lib/sales.server";

/**
 * Módulo de vendas (etapa 1a). Toda escrita passa por aqui, com service role:
 * cada handler resolve o workspace (owner) do usuário, confere o papel e só
 * então grava — sempre filtrando por owner_user_id. Totais, saldo e situação
 * de pagamento são calculados pelo banco (triggers), nunca aqui.
 */

const PROOF_BUCKET = "payment-proofs";

function fail(message: string): never {
  throw new Error(message);
}

// ───────────────────────── Configuração ─────────────────────────

export type SalesSettings = {
  enabled: boolean;
  defaultDepositPercent: number;
  agentMaxDiscountPercent: number;
  pixRequiresManager: boolean;
  scheduleMode: "normal" | "after_payment";
  receiptFooter: string;
  quoteValidityDays: number;
  isManager: boolean;
  userId: string;
};

export const getSalesSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SalesSettings> => {
    const actor = await loadSalesActor(context.userId);
    return {
      enabled: actor.settings.enabled,
      defaultDepositPercent: actor.settings.defaultDepositPercent,
      agentMaxDiscountPercent: actor.settings.agentMaxDiscountPercent,
      pixRequiresManager: actor.settings.pixRequiresManager,
      scheduleMode: actor.settings.scheduleMode,
      receiptFooter: actor.settings.receiptFooter,
      quoteValidityDays: actor.settings.quoteValidityDays,
      isManager: actor.isManager,
      userId: actor.userId,
    };
  });

export const updateSalesSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        enabled: z.boolean().optional(),
        defaultDepositPercent: z.number().min(0).max(100).optional(),
        agentMaxDiscountPercent: z.number().min(0).max(100).optional(),
        pixRequiresManager: z.boolean().optional(),
        scheduleMode: z.enum(["normal", "after_payment"]).optional(),
        receiptFooter: z.string().max(1000).optional(),
        quoteValidityDays: z.number().int().min(1).max(365).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    if (!actor.isManager) fail("Apenas o gestor altera as configurações de vendas.");
    const patch: Record<string, unknown> = {};
    if (data.enabled !== undefined) patch.sales_enabled = data.enabled;
    if (data.defaultDepositPercent !== undefined)
      patch.sales_default_deposit_percent = data.defaultDepositPercent;
    if (data.agentMaxDiscountPercent !== undefined)
      patch.sales_agent_max_discount_percent = data.agentMaxDiscountPercent;
    if (data.pixRequiresManager !== undefined)
      patch.sales_pix_requires_manager = data.pixRequiresManager;
    if (data.scheduleMode !== undefined) patch.sales_schedule_mode = data.scheduleMode;
    if (data.receiptFooter !== undefined) patch.sales_receipt_footer = data.receiptFooter;
    if (data.quoteValidityDays !== undefined) patch.sales_quote_validity_days = data.quoteValidityDays;
    if (Object.keys(patch).length === 0) return { ok: true };
    const { error } = await actor.db.from("profiles").update(patch).eq("id", actor.ownerId);
    if (error) fail(error.message);
    return { ok: true };
  });

// ───────────────────────── Formas de pagamento ─────────────────────────

export type PaymentMethod = {
  id: string;
  kind: PaymentMethodKind;
  name: string;
  is_active: boolean;
  show_to_customer: boolean;
  requires_proof: boolean;
  max_installments: number;
  fee_percent: number;
  pix_key: string;
  pix_key_type: string;
  pix_receiver_name: string;
  sort_order: number;
};

const PAYMENT_METHOD_COLS =
  "id,kind,name,is_active,show_to_customer,requires_proof,max_installments,fee_percent,pix_key,pix_key_type,pix_receiver_name,sort_order";

export const listPaymentMethods = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<PaymentMethod[]> => {
    const actor = await loadSalesActor(context.userId);
    let q = actor.db
      .from("payment_methods")
      .select(PAYMENT_METHOD_COLS)
      .eq("owner_user_id", actor.ownerId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (!actor.isManager) q = q.eq("is_active", true);
    const { data, error } = await q;
    if (error) fail(error.message);
    return ((data ?? []) as any[]).map((r) => ({ ...r, fee_percent: Number(r.fee_percent) }));
  });

const PaymentMethodInput = z.object({
  id: z.string().uuid().optional(),
  kind: z.enum(PAYMENT_METHOD_KINDS),
  name: z.string().trim().min(1).max(60),
  is_active: z.boolean(),
  show_to_customer: z.boolean(),
  requires_proof: z.boolean(),
  max_installments: z.number().int().min(1).max(36),
  fee_percent: z.number().min(0).max(100),
  pix_key: z.string().max(140).default(""),
  pix_key_type: z.string().max(20).default(""),
  pix_receiver_name: z.string().max(120).default(""),
  sort_order: z.number().int().min(0).max(999).default(0),
});

export const savePaymentMethod = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => PaymentMethodInput.parse(input))
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    if (!actor.isManager) fail("Apenas o gestor configura as formas de pagamento.");
    if (data.kind === "pix" && data.is_active && !data.pix_key.trim()) {
      fail("Informe a chave PIX.");
    }
    const payload = {
      kind: data.kind,
      name: data.name,
      is_active: data.is_active,
      show_to_customer: data.show_to_customer,
      requires_proof: data.requires_proof,
      max_installments: data.kind === "credit_card" ? data.max_installments : 1,
      fee_percent: data.fee_percent,
      pix_key: data.kind === "pix" ? data.pix_key.trim() : "",
      pix_key_type: data.kind === "pix" ? data.pix_key_type : "",
      pix_receiver_name: data.kind === "pix" ? data.pix_receiver_name.trim() : "",
      sort_order: data.sort_order,
      updated_at: new Date().toISOString(),
    };
    if (data.id) {
      const { error } = await actor.db
        .from("payment_methods")
        .update(payload)
        .eq("id", data.id)
        .eq("owner_user_id", actor.ownerId);
      if (error) fail(error.message);
      return { id: data.id };
    }
    const { data: row, error } = await actor.db
      .from("payment_methods")
      .insert({ ...payload, owner_user_id: actor.ownerId })
      .select("id")
      .single();
    if (error || !row) fail(error?.message ?? "Não foi possível salvar.");
    return { id: (row as { id: string }).id };
  });

/** Forma já usada em algum pagamento é só desativada — o histórico precisa dela. */
export const deletePaymentMethod = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    if (!actor.isManager) fail("Apenas o gestor configura as formas de pagamento.");
    const { count } = await actor.db
      .from("sale_payments")
      .select("id", { count: "exact", head: true })
      .eq("owner_user_id", actor.ownerId)
      .eq("payment_method_id", data.id);
    if ((count ?? 0) > 0) {
      const { error } = await actor.db
        .from("payment_methods")
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq("id", data.id)
        .eq("owner_user_id", actor.ownerId);
      if (error) fail(error.message);
      return { deactivated: true };
    }
    const { error } = await actor.db
      .from("payment_methods")
      .delete()
      .eq("id", data.id)
      .eq("owner_user_id", actor.ownerId);
    if (error) fail(error.message);
    return { deactivated: false };
  });

// ───────────────────────── Opções da tela de venda ─────────────────────────

export type SaleOptions = {
  services: {
    id: string;
    name: string;
    description: string;
    price_cents: number;
    /** Nome da categoria, para a busca do atendente. Null se sem categoria. */
    category_name: string | null;
  }[];
  sellers: { id: string; name: string }[];
  professionals: { id: string; name: string; linked_user_id: string | null }[];
};

export const listSaleOptions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SaleOptions> => {
    const actor = await loadSalesActor(context.userId);
    const [services, members, pros, cats] = await Promise.all([
      actor.db
        .from("services")
        .select("id,name,description,price_cents,status,category_id")
        .eq("owner_user_id", actor.ownerId)
        .order("name", { ascending: true }),
      actor.db
        .from("workspace_members")
        .select("member_user_id")
        .eq("workspace_owner_id", actor.ownerId)
        .eq("active", true),
      actor.db
        .from("professionals")
        .select("id,name,linked_user_id,is_active")
        .eq("owner_user_id", actor.ownerId)
        .eq("is_active", true)
        .order("name", { ascending: true }),
      // Sem a tabela (migration não aplicada) só perde o nome da categoria na busca.
      actor.db.from("service_categories").select("id,name").eq("owner_user_id", actor.ownerId),
    ]);
    const catName = new Map<string, string>(
      ((cats.error ? [] : (cats.data ?? [])) as { id: unknown; name: unknown }[]).map((c) => [
        String(c.id),
        String(c.name),
      ]),
    );
    const memberIds = Array.from(
      new Set([actor.ownerId, ...((members.data ?? []) as any[]).map((m) => m.member_user_id)]),
    );
    const names = await actor.userNames(memberIds);
    return {
      services: ((services.data ?? []) as any[])
        .filter((s) => (s.status ?? "active") === "active")
        .map((s) => ({
          id: s.id,
          name: s.name,
          description: s.description ?? "",
          price_cents: Number(s.price_cents ?? 0),
          category_name: s.category_id ? (catName.get(String(s.category_id)) ?? null) : null,
        })),
      sellers: memberIds.map((id) => ({ id, name: names.get(id) ?? "—" })),
      professionals: ((pros.data ?? []) as any[]).map((p) => ({
        id: p.id,
        name: p.name,
        linked_user_id: p.linked_user_id ?? null,
      })),
    };
  });

/** Busca de cliente para a venda. Atendente só acha os contatos atribuídos a ele. */
export const searchSaleContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ query: z.string().trim().max(80) }).parse(input))
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    let q = actor.db
      .from("contacts")
      .select("id,name,phone")
      .eq("owner_user_id", actor.ownerId)
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(20);
    if (!actor.isManager) q = q.eq("assigned_agent_id", actor.userId);
    const term = data.query.replace(/[%,()]/g, " ").trim();
    if (term) {
      const digits = term.replace(/\D/g, "");
      q =
        digits.length >= 4
          ? q.or(`name.ilike.%${term}%,phone.ilike.%${digits}%`)
          : q.ilike("name", `%${term}%`);
    }
    const { data: rows, error } = await q;
    if (error) fail(error.message);
    return ((rows ?? []) as any[]).map((r) => ({
      id: r.id as string,
      name: (r.name as string) ?? "",
      phone: (r.phone as string) ?? "",
    }));
  });

// ───────────────────────── Listagem e detalhe ─────────────────────────

export type SaleListRow = {
  id: string;
  number: string;
  customer_name: string;
  customer_phone: string;
  status: SaleStatus;
  payment_status: string;
  total_cents: number;
  paid_cents: number;
  pending_cents: number;
  balance_cents: number;
  seller_user_id: string | null;
  seller_name: string | null;
  created_at: string;
};

const SALE_LIST_COLS =
  "id,number,customer_name,customer_phone,status,payment_status,total_cents,paid_cents,pending_cents,balance_cents,seller_user_id,created_at,contact_id,professional_id";

export const listSales = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        status: z.enum(["active", "ready", "delivered", "cancelled", "all"]).default("active"),
        search: z.string().trim().max(80).default(""),
        limit: z.number().int().min(1).max(200).default(100),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<SaleListRow[]> => {
    const actor = await loadSalesActor(context.userId);
    let q = actor.db
      .from("sales")
      .select(SALE_LIST_COLS)
      .eq("owner_user_id", actor.ownerId)
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (data.status === "active") q = q.in("status", ["open", "in_progress"]);
    else if (data.status !== "all") q = q.eq("status", data.status);
    const term = data.search.replace(/[%,()]/g, " ").trim();
    if (term) {
      q = q.or(
        `number.ilike.%${term}%,customer_name.ilike.%${term}%,customer_phone.ilike.%${term}%`,
      );
    }
    if (!actor.isManager) {
      // Mesmo critério da RLS (is_sale_visible): vendedor, contato atribuído
      // ou profissional vinculado.
      const [assigned, myPros] = await Promise.all([
        actor.db
          .from("contacts")
          .select("id")
          .eq("owner_user_id", actor.ownerId)
          .eq("assigned_agent_id", actor.userId),
        actor.db
          .from("professionals")
          .select("id")
          .eq("owner_user_id", actor.ownerId)
          .eq("linked_user_id", actor.userId),
      ]);
      const contactIds = ((assigned.data ?? []) as any[]).map((c) => c.id);
      const proIds = ((myPros.data ?? []) as any[]).map((p) => p.id);
      const ors = [`seller_user_id.eq.${actor.userId}`];
      if (contactIds.length) ors.push(`contact_id.in.(${contactIds.join(",")})`);
      if (proIds.length) ors.push(`professional_id.in.(${proIds.join(",")})`);
      q = q.or(ors.join(","));
    }
    const { data: rows, error } = await q;
    if (error) fail(error.message);
    const list = (rows ?? []) as any[];
    const names = await actor.userNames(list.map((r) => r.seller_user_id).filter(Boolean));
    return list.map((r) => ({
      id: r.id,
      number: r.number,
      customer_name: r.customer_name,
      customer_phone: r.customer_phone,
      status: r.status,
      payment_status: r.payment_status,
      total_cents: Number(r.total_cents),
      paid_cents: Number(r.paid_cents),
      pending_cents: Number(r.pending_cents),
      balance_cents: Number(r.balance_cents),
      seller_user_id: r.seller_user_id,
      seller_name: r.seller_user_id ? (names.get(r.seller_user_id) ?? null) : null,
      created_at: r.created_at,
    }));
  });

export type SaleDetail = Awaited<ReturnType<typeof buildSaleDetail>>;

async function buildSaleDetail(actor: SalesActor, saleId: string) {
  const sale = await loadVisibleSale(actor, saleId);
  const [items, payments, events, pro] = await Promise.all([
    actor.db
      .from("sale_items")
      .select("id,service_id,name,description,quantity,unit_price_cents,total_cents,sort_order")
      .eq("sale_id", saleId)
      .eq("owner_user_id", actor.ownerId)
      .order("sort_order", { ascending: true }),
    actor.db
      .from("sale_payments")
      .select(
        "id,payment_method_id,method_kind,method_name,type,amount_cents,installments,status,paid_at,notes,proof_path,recorded_by,recorded_at,confirmed_by,confirmed_at,rejected_by,rejected_at,reject_reason",
      )
      .eq("sale_id", saleId)
      .eq("owner_user_id", actor.ownerId)
      .order("recorded_at", { ascending: true }),
    actor.db
      .from("sale_events")
      .select("id,kind,data,actor_user_id,created_at")
      .eq("sale_id", saleId)
      .eq("owner_user_id", actor.ownerId)
      .order("created_at", { ascending: false })
      .limit(100),
    sale.professional_id
      ? actor.db
          .from("professionals")
          .select("id,name,linked_user_id")
          .eq("id", sale.professional_id)
          .eq("owner_user_id", actor.ownerId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const payRows = (payments.data ?? []) as any[];
  const evRows = (events.data ?? []) as any[];
  const userIds = [
    sale.seller_user_id,
    sale.created_by,
    sale.ready_by,
    sale.delivered_by,
    sale.cancelled_by,
    ...payRows.flatMap((p) => [p.recorded_by, p.confirmed_by, p.rejected_by]),
    ...evRows.map((e) => e.actor_user_id),
  ].filter(Boolean) as string[];
  const names = await actor.userNames(userIds);
  const professional = (pro as any).data as {
    id: string;
    name: string;
    linked_user_id: string | null;
  } | null;
  const status = sale.status as SaleStatus;
  return {
    sale: {
      ...sale,
      subtotal_cents: Number(sale.subtotal_cents),
      discount_cents: Number(sale.discount_cents),
      total_cents: Number(sale.total_cents),
      deposit_cents: Number(sale.deposit_cents),
      paid_cents: Number(sale.paid_cents),
      pending_cents: Number(sale.pending_cents),
      balance_cents: Number(sale.balance_cents),
    },
    professional,
    items: ((items.data ?? []) as any[]).map((i) => ({
      ...i,
      quantity: Number(i.quantity),
      unit_price_cents: Number(i.unit_price_cents),
      total_cents: Number(i.total_cents),
    })),
    payments: payRows.map((p) => ({
      ...p,
      amount_cents: Number(p.amount_cents),
      has_proof: !!p.proof_path,
      proof_path: undefined,
    })),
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
      canEdit: isSaleEditable(status),
      canAddPayment: acceptsPayments(status),
      canConfirmPayments: actor.isManager,
      canRefund: actor.isManager && Number(sale.paid_cents) > 0,
      canCancel: actor.isManager && status !== "cancelled" && status !== "delivered",
      canMarkReady:
        (status === "open" || status === "in_progress") &&
        canMarkReady({
          userId: actor.userId,
          isManager: actor.isManager,
          sellerUserId: sale.seller_user_id,
          professionalLinkedUserId: professional?.linked_user_id ?? null,
        }),
      canMarkDelivered: status === "ready",
      canChangeSeller: actor.isManager,
      maxDiscountCents: maxDiscountCents(
        Number(sale.subtotal_cents),
        actor.isManager,
        actor.settings.agentMaxDiscountPercent,
      ),
      agentMaxDiscountPercent: actor.settings.agentMaxDiscountPercent,
      pixRequiresManager: actor.settings.pixRequiresManager,
    },
  };
}

export const getSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    return buildSaleDetail(actor, data.id);
  });

// ───────────────────────── Criar e editar ─────────────────────────

export const ItemInput = z.object({
  service_id: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1).max(160),
  description: z.string().max(1000).default(""),
  quantity: z.number().positive().max(10000),
  unit_price_cents: z.number().int().min(0).max(1_000_000_00),
});

export const PaymentInput = z.object({
  payment_method_id: z.string().uuid(),
  amount_cents: z.number().int().positive().max(1_000_000_00),
  installments: z.number().int().min(1).max(36).default(1),
  notes: z.string().max(500).default(""),
  proof_path: z.string().max(300).nullable().optional(),
});

const CreateSaleInput = z.object({
  contact: z.union([
    z.object({ id: z.string().uuid() }),
    z.object({ name: z.string().trim().min(1).max(120), phone: z.string().trim().min(8).max(32) }),
  ]),
  origin: z.enum(["counter", "whatsapp"]).default("counter"),
  seller_user_id: z.string().uuid().nullable().optional(),
  professional_id: z.string().uuid().nullable().optional(),
  items: z.array(ItemInput).min(1).max(100),
  discount_cents: z.number().int().min(0).default(0),
  deposit_cents: z.number().int().min(0).default(0),
  notes: z.string().max(2000).default(""),
  payment_terms: z.string().max(1000).default(""),
  payment: PaymentInput.nullable().optional(),
});

async function assertSellerAndProfessional(
  actor: SalesActor,
  sellerId: string | null | undefined,
  professionalId: string | null | undefined,
) {
  if (sellerId && sellerId !== actor.ownerId) {
    const { data } = await actor.db
      .from("workspace_members")
      .select("member_user_id")
      .eq("workspace_owner_id", actor.ownerId)
      .eq("member_user_id", sellerId)
      .eq("active", true)
      .maybeSingle();
    if (!data) fail("Vendedor não pertence a este workspace.");
  }
  if (professionalId) {
    const { data } = await actor.db
      .from("professionals")
      .select("id")
      .eq("id", professionalId)
      .eq("owner_user_id", actor.ownerId)
      .maybeSingle();
    if (!data) fail("Profissional não pertence a este workspace.");
  }
}

export function assertDiscountAndDeposit(
  actor: SalesActor,
  subtotal: number,
  discount: number,
  deposit: number,
) {
  const maxDiscount = maxDiscountCents(
    subtotal,
    actor.isManager,
    actor.settings.agentMaxDiscountPercent,
  );
  if (discount > maxDiscount) {
    fail(
      actor.isManager
        ? "O desconto não pode passar do subtotal."
        : `Desconto acima do seu limite (${actor.settings.agentMaxDiscountPercent}%). Peça ao gestor.`,
    );
  }
  if (deposit > subtotal - discount) fail("A entrada não pode ser maior que o total.");
}

export const createSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => CreateSaleInput.parse(input))
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    if (!actor.settings.enabled) fail("O módulo de vendas está desligado neste workspace.");

    // Atendente vende em nome próprio; só o gestor escolhe outro vendedor.
    const sellerId = actor.isManager ? (data.seller_user_id ?? actor.userId) : actor.userId;
    await assertSellerAndProfessional(actor, sellerId, data.professional_id);

    const subtotal = itemsSubtotalCents(data.items);
    assertDiscountAndDeposit(actor, subtotal, data.discount_cents, data.deposit_cents);

    const contact = await resolveSaleContact(actor, data.contact);

    const sale = await insertSaleWithNumber(actor, {
      contact_id: contact.id,
      customer_name: contact.name,
      customer_phone: contact.phone,
      seller_user_id: sellerId,
      professional_id: data.professional_id ?? null,
      origin: data.origin,
      currency: actor.settings.currency,
      discount_cents: 0,
      deposit_cents: data.deposit_cents,
      notes: data.notes,
      payment_terms: data.payment_terms,
      created_by: actor.userId,
    });

    const { error: itemsErr } = await actor.db.from("sale_items").insert(
      data.items.map((i, idx) => ({
        sale_id: sale.id,
        owner_user_id: actor.ownerId,
        service_id: i.service_id ?? null,
        name: i.name,
        description: i.description,
        quantity: i.quantity,
        unit_price_cents: i.unit_price_cents,
        sort_order: idx,
      })),
    );
    if (itemsErr) {
      await actor.db.from("sales").delete().eq("id", sale.id).eq("owner_user_id", actor.ownerId);
      fail(itemsErr.message);
    }
    // Desconto depois dos itens: o trigger limita desconto ao subtotal, e o
    // subtotal só existe depois que os itens entram.
    if (data.discount_cents > 0) {
      await actor.db
        .from("sales")
        .update({ discount_cents: data.discount_cents })
        .eq("id", sale.id)
        .eq("owner_user_id", actor.ownerId);
    }

    await logSaleEvent(actor, sale.id, "created", {
      number: sale.number,
      origin: data.origin,
      items: data.items.length,
      discount_cents: data.discount_cents,
      deposit_cents: data.deposit_cents,
      new_contact: contact.created,
    });

    if (data.payment) {
      await recordSalePayment(actor, sale.id, data.payment);
    }
    return { id: sale.id, number: sale.number };
  });

const UpdateSaleInput = z.object({
  id: z.string().uuid(),
  items: z
    .array(ItemInput.extend({ id: z.string().uuid().optional() }))
    .min(1)
    .max(100)
    .optional(),
  discount_cents: z.number().int().min(0).optional(),
  deposit_cents: z.number().int().min(0).optional(),
  notes: z.string().max(2000).optional(),
  payment_terms: z.string().max(1000).optional(),
  seller_user_id: z.string().uuid().optional(),
  professional_id: z.string().uuid().nullable().optional(),
});

export const updateSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => UpdateSaleInput.parse(input))
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    const sale = await loadVisibleSale(actor, data.id);
    if (!isSaleEditable(sale.status)) fail("Esta venda não pode mais ser alterada.");
    if (data.seller_user_id !== undefined && !actor.isManager) {
      fail("Apenas o gestor troca o vendedor.");
    }
    await assertSellerAndProfessional(actor, data.seller_user_id, data.professional_id);

    const subtotal = data.items ? itemsSubtotalCents(data.items) : Number(sale.subtotal_cents);
    const discount = data.discount_cents ?? Number(sale.discount_cents);
    const deposit = data.deposit_cents ?? Number(sale.deposit_cents);
    assertDiscountAndDeposit(actor, subtotal, discount, deposit);

    const changes: Record<string, unknown> = {};

    if (data.items) {
      const { error: delErr } = await actor.db
        .from("sale_items")
        .delete()
        .eq("sale_id", sale.id)
        .eq("owner_user_id", actor.ownerId);
      if (delErr) fail(delErr.message);
      const { error: insErr } = await actor.db.from("sale_items").insert(
        data.items.map((i, idx) => ({
          sale_id: sale.id,
          owner_user_id: actor.ownerId,
          service_id: i.service_id ?? null,
          name: i.name,
          description: i.description,
          quantity: i.quantity,
          unit_price_cents: i.unit_price_cents,
          sort_order: idx,
        })),
      );
      if (insErr) fail(insErr.message);
      changes.items = {
        before_subtotal_cents: Number(sale.subtotal_cents),
        after_subtotal_cents: subtotal,
      };
    }

    const patch: Record<string, unknown> = {};
    if (data.discount_cents !== undefined && data.discount_cents !== Number(sale.discount_cents)) {
      patch.discount_cents = data.discount_cents;
      changes.discount_cents = { before: Number(sale.discount_cents), after: data.discount_cents };
    } else if (data.items) {
      // Itens mudaram: reaplica o desconto para o trigger recalcular contra o subtotal novo.
      patch.discount_cents = discount;
    }
    if (data.deposit_cents !== undefined && data.deposit_cents !== Number(sale.deposit_cents)) {
      patch.deposit_cents = data.deposit_cents;
      changes.deposit_cents = { before: Number(sale.deposit_cents), after: data.deposit_cents };
    }
    if (data.notes !== undefined) patch.notes = data.notes;
    if (data.payment_terms !== undefined) patch.payment_terms = data.payment_terms;
    if (data.seller_user_id !== undefined && data.seller_user_id !== sale.seller_user_id) {
      patch.seller_user_id = data.seller_user_id;
      changes.seller_user_id = { before: sale.seller_user_id, after: data.seller_user_id };
    }
    if (data.professional_id !== undefined && data.professional_id !== sale.professional_id) {
      patch.professional_id = data.professional_id;
      changes.professional_id = { before: sale.professional_id, after: data.professional_id };
    }
    if (Object.keys(patch).length > 0) {
      const { error } = await actor.db
        .from("sales")
        .update(patch)
        .eq("id", sale.id)
        .eq("owner_user_id", actor.ownerId);
      if (error) fail(error.message);
    }
    if (Object.keys(changes).length > 0) await logSaleEvent(actor, sale.id, "updated", changes);
    return { ok: true };
  });

// ───────────────────────── Pagamentos ─────────────────────────

export async function recordSalePayment(
  actor: SalesActor,
  saleId: string,
  input: z.infer<typeof PaymentInput>,
) {
  const sale = await loadVisibleSale(actor, saleId);
  if (!acceptsPayments(sale.status)) fail("Venda cancelada não recebe pagamento.");
  const { data: method } = await actor.db
    .from("payment_methods")
    .select("id,kind,name,is_active,max_installments,requires_proof")
    .eq("id", input.payment_method_id)
    .eq("owner_user_id", actor.ownerId)
    .maybeSingle();
  if (!method || !(method as any).is_active) fail("Forma de pagamento inválida ou desativada.");
  const m = method as {
    id: string;
    kind: PaymentMethodKind;
    name: string;
    max_installments: number;
    requires_proof: boolean;
  };
  if (input.installments > Math.max(1, m.max_installments)) {
    fail(`Esta forma aceita no máximo ${m.max_installments}x.`);
  }
  if (input.proof_path && !input.proof_path.startsWith(`${actor.ownerId}/${saleId}/`)) {
    fail("Comprovante inválido.");
  }
  // Recalcula o saldo na hora (outro atendente pode ter registrado antes).
  const open = Number(sale.total_cents) - Number(sale.paid_cents) - Number(sale.pending_cents);
  if (input.amount_cents > open) {
    fail("O valor passa do saldo em aberto desta venda.");
  }
  const status = initialPaymentStatus({
    methodKind: m.kind,
    pixRequiresManager: actor.settings.pixRequiresManager,
    isManager: actor.isManager,
  });
  const now = new Date().toISOString();
  const { data: row, error } = await actor.db
    .from("sale_payments")
    .insert({
      sale_id: saleId,
      owner_user_id: actor.ownerId,
      payment_method_id: m.id,
      method_kind: m.kind,
      method_name: m.name,
      type: "payment",
      amount_cents: input.amount_cents,
      installments: input.installments,
      status,
      paid_at: now,
      notes: input.notes,
      proof_path: input.proof_path ?? null,
      recorded_by: actor.userId,
      recorded_at: now,
      confirmed_by: status === "confirmed" ? actor.userId : null,
      confirmed_at: status === "confirmed" ? now : null,
    })
    .select("id")
    .single();
  if (error || !row) fail(error?.message ?? "Não foi possível registrar o pagamento.");
  await logSaleEvent(actor, saleId, "payment_added", {
    payment_id: (row as { id: string }).id,
    amount_cents: input.amount_cents,
    method: m.name,
    installments: input.installments,
    status,
    with_proof: !!input.proof_path,
  });
  return { id: (row as { id: string }).id, status };
}

export const addSalePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    PaymentInput.extend({ sale_id: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    const { sale_id, ...payment } = data;
    return recordSalePayment(actor, sale_id, payment);
  });

async function loadPaymentForManager(actor: SalesActor, paymentId: string) {
  if (!actor.isManager) fail("Apenas o gestor confere pagamentos.");
  const { data } = await actor.db
    .from("sale_payments")
    .select("id,sale_id,status,amount_cents,type,method_name")
    .eq("id", paymentId)
    .eq("owner_user_id", actor.ownerId)
    .maybeSingle();
  if (!data) fail("Pagamento não encontrado.");
  return data as {
    id: string;
    sale_id: string;
    status: string;
    amount_cents: number;
    type: string;
    method_name: string;
  };
}

export const confirmSalePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    const p = await loadPaymentForManager(actor, data.id);
    if (p.status !== "pending") fail("Este pagamento não está aguardando conferência.");
    const { error } = await actor.db
      .from("sale_payments")
      .update({
        status: "confirmed",
        confirmed_by: actor.userId,
        confirmed_at: new Date().toISOString(),
      })
      .eq("id", p.id)
      .eq("owner_user_id", actor.ownerId);
    if (error) fail(error.message);
    await logSaleEvent(actor, p.sale_id, "payment_confirmed", {
      payment_id: p.id,
      amount_cents: Number(p.amount_cents),
      method: p.method_name,
    });
    return { ok: true };
  });

export const rejectSalePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), reason: z.string().trim().min(3).max(300) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    const p = await loadPaymentForManager(actor, data.id);
    if (p.status !== "pending") fail("Este pagamento não está aguardando conferência.");
    const { error } = await actor.db
      .from("sale_payments")
      .update({
        status: "rejected",
        rejected_by: actor.userId,
        rejected_at: new Date().toISOString(),
        reject_reason: data.reason,
      })
      .eq("id", p.id)
      .eq("owner_user_id", actor.ownerId);
    if (error) fail(error.message);
    await logSaleEvent(actor, p.sale_id, "payment_rejected", {
      payment_id: p.id,
      amount_cents: Number(p.amount_cents),
      reason: data.reason,
    });
    return { ok: true };
  });

export const registerSaleRefund = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        sale_id: z.string().uuid(),
        payment_method_id: z.string().uuid(),
        amount_cents: z.number().int().positive(),
        reason: z.string().trim().min(3).max(300),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    if (!actor.isManager) fail("Apenas o gestor registra estorno.");
    const sale = await loadVisibleSale(actor, data.sale_id);
    await insertRefund(actor, sale, data.payment_method_id, data.amount_cents, data.reason);
    return { ok: true };
  });

async function insertRefund(
  actor: SalesActor,
  sale: { id: string; paid_cents: number | string },
  methodId: string,
  amountCents: number,
  reason: string,
) {
  if (amountCents > Number(sale.paid_cents)) fail("O estorno não pode passar do valor já pago.");
  const { data: method } = await actor.db
    .from("payment_methods")
    .select("id,kind,name")
    .eq("id", methodId)
    .eq("owner_user_id", actor.ownerId)
    .maybeSingle();
  if (!method) fail("Forma de pagamento inválida.");
  const m = method as { id: string; kind: string; name: string };
  const now = new Date().toISOString();
  const { error } = await actor.db.from("sale_payments").insert({
    sale_id: sale.id,
    owner_user_id: actor.ownerId,
    payment_method_id: m.id,
    method_kind: m.kind,
    method_name: m.name,
    type: "refund",
    amount_cents: amountCents,
    installments: 1,
    status: "confirmed",
    paid_at: now,
    notes: reason,
    recorded_by: actor.userId,
    recorded_at: now,
    confirmed_by: actor.userId,
    confirmed_at: now,
  });
  if (error) fail(error.message);
  await logSaleEvent(actor, sale.id, "refund", {
    amount_cents: amountCents,
    method: m.name,
    reason,
  });
}

// ───────────────────────── Status da venda ─────────────────────────

export const cancelSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        reason: z.string().trim().min(3).max(300),
        /** Com valor pago: "refund" devolve tudo pela forma indicada; "credit" mantém como crédito. */
        paid_handling: z.enum(["refund", "credit"]).optional(),
        refund_method_id: z.string().uuid().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    if (!actor.isManager) fail("Apenas o gestor cancela vendas.");
    const sale = await loadVisibleSale(actor, data.id);
    if (sale.status === "cancelled") fail("Esta venda já está cancelada.");
    if (sale.status === "delivered")
      fail("Venda entregue não pode ser cancelada; registre um estorno.");
    const paid = Number(sale.paid_cents);
    if (paid > 0) {
      if (!data.paid_handling)
        fail("Esta venda tem valor pago: escolha estornar ou manter como crédito.");
      if (data.paid_handling === "refund") {
        if (!data.refund_method_id) fail("Escolha a forma do estorno.");
        await insertRefund(
          actor,
          sale,
          data.refund_method_id,
          paid,
          `Cancelamento: ${data.reason}`,
        );
      }
    }
    // Pagamentos aguardando conferência não valem mais.
    await actor.db
      .from("sale_payments")
      .update({
        status: "rejected",
        rejected_by: actor.userId,
        rejected_at: new Date().toISOString(),
        reject_reason: "Venda cancelada",
      })
      .eq("sale_id", sale.id)
      .eq("owner_user_id", actor.ownerId)
      .eq("status", "pending");
    const { error } = await actor.db
      .from("sales")
      .update({
        status: "cancelled",
        cancelled_at: new Date().toISOString(),
        cancelled_by: actor.userId,
        cancel_reason: data.reason,
      })
      .eq("id", sale.id)
      .eq("owner_user_id", actor.ownerId);
    if (error) fail(error.message);
    await logSaleEvent(actor, sale.id, "cancelled", {
      reason: data.reason,
      paid_cents: paid,
      paid_handling: paid > 0 ? data.paid_handling : null,
    });
    return { ok: true };
  });

export const markSaleReady = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    const sale = await loadVisibleSale(actor, data.id);
    if (sale.status !== "open" && sale.status !== "in_progress") {
      fail("Só uma venda em aberto pode ser marcada como pronta.");
    }
    let linkedUserId: string | null = null;
    if (sale.professional_id) {
      const { data: pro } = await actor.db
        .from("professionals")
        .select("linked_user_id")
        .eq("id", sale.professional_id)
        .eq("owner_user_id", actor.ownerId)
        .maybeSingle();
      linkedUserId = ((pro as any)?.linked_user_id as string | null) ?? null;
    }
    if (
      !canMarkReady({
        userId: actor.userId,
        isManager: actor.isManager,
        sellerUserId: sale.seller_user_id,
        professionalLinkedUserId: linkedUserId,
      })
    ) {
      fail("Só o profissional que executa o serviço ou o gestor marca como pronto.");
    }
    const { error } = await actor.db
      .from("sales")
      .update({ status: "ready", ready_at: new Date().toISOString(), ready_by: actor.userId })
      .eq("id", sale.id)
      .eq("owner_user_id", actor.ownerId);
    if (error) fail(error.message);
    await logSaleEvent(actor, sale.id, "ready", {});
    return { ok: true };
  });

export const markSaleDelivered = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    const sale = await loadVisibleSale(actor, data.id);
    if (sale.status !== "ready") fail("Marque a venda como pronta antes de entregar.");
    const { error } = await actor.db
      .from("sales")
      .update({
        status: "delivered",
        delivered_at: new Date().toISOString(),
        delivered_by: actor.userId,
      })
      .eq("id", sale.id)
      .eq("owner_user_id", actor.ownerId);
    if (error) fail(error.message);
    await logSaleEvent(actor, sale.id, "delivered", {
      balance_cents: Number(sale.balance_cents),
    });
    return { ok: true };
  });

// ───────────────────────── Comprovantes ─────────────────────────

const ALLOWED_PROOF_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

export const createProofUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        sale_id: z.string().uuid(),
        content_type: z.string().max(60),
        size: z
          .number()
          .int()
          .positive()
          .max(10 * 1024 * 1024),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    await loadVisibleSale(actor, data.sale_id);
    if (!ALLOWED_PROOF_TYPES.includes(data.content_type)) {
      fail("Envie uma imagem (JPG, PNG, WEBP) ou um PDF.");
    }
    const ext =
      data.content_type === "application/pdf" ? "pdf" : (data.content_type.split("/")[1] ?? "jpg");
    const path = `${actor.ownerId}/${data.sale_id}/${crypto.randomUUID()}.${ext}`;
    const { data: signed, error } = await actor.db.storage
      .from(PROOF_BUCKET)
      .createSignedUploadUrl(path);
    if (error || !signed) fail(error?.message ?? "Não foi possível preparar o envio.");
    return { path, token: signed.token };
  });

export const getProofUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ payment_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    const { data: p } = await actor.db
      .from("sale_payments")
      .select("sale_id,proof_path")
      .eq("id", data.payment_id)
      .eq("owner_user_id", actor.ownerId)
      .maybeSingle();
    if (!p || !(p as any).proof_path) fail("Este pagamento não tem comprovante.");
    await loadVisibleSale(actor, (p as any).sale_id);
    const { data: signed, error } = await actor.db.storage
      .from(PROOF_BUCKET)
      .createSignedUrl((p as any).proof_path, 120);
    if (error || !signed) fail(error?.message ?? "Não foi possível abrir o comprovante.");
    return { url: signed.signedUrl };
  });

// ───────────────────────── Recibo ─────────────────────────

export const getSaleReceiptPdf = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const actor = await loadSalesActor(context.userId);
    const detail = await buildSaleDetail(actor, data.id);
    const { buildSaleReceiptPdf } = await import("@/lib/sale-receipt.server");
    const bytes = await buildSaleReceiptPdf(actor, detail);
    return {
      fileName: `${detail.sale.number}.pdf`,
      base64: Buffer.from(bytes).toString("base64"),
    };
  });
