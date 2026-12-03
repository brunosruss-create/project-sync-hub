import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { DEFAULT_BUSINESS_TIMEZONE } from "@/i18n/timezones";
import { findReusableContact } from "@/lib/find-open-contact.server";
import { toE164 } from "@/lib/phone";
import { parseServiceCurrency, type ServiceCurrency } from "@/lib/service-currency";
import { randomDocNumber, type SaleStatus } from "@/lib/sales-policy";
import { loadOwnerI18n } from "@/lib/workspace-i18n.server";
import { resolveWorkspaceOwnerId } from "@/lib/workspace.server";

/**
 * Peças server-only do módulo de vendas. Tudo aqui roda com service role, que
 * ignora a RLS — por isso cada consulta filtra por `owner_user_id` e a
 * visibilidade do atendente é conferida à mão, com o mesmo critério de
 * `public.is_sale_visible` (migration 20261203013000_sales_module.sql).
 */

export type SalesActor = {
  db: typeof supabaseAdmin;
  userId: string;
  ownerId: string;
  isManager: boolean;
  settings: {
    enabled: boolean;
    defaultDepositPercent: number;
    agentMaxDiscountPercent: number;
    pixRequiresManager: boolean;
    scheduleMode: "normal" | "after_payment";
    receiptFooter: string;
    quoteValidityDays: number;
    timezone: string;
    currency: ServiceCurrency;
  };
  userNames: (ids: string[]) => Promise<Map<string, string>>;
};

export async function loadSalesActor(userId: string): Promise<SalesActor> {
  const ownerId = await resolveWorkspaceOwnerId(userId);
  const [{ data: profile }, { data: managerRole }] = await Promise.all([
    supabaseAdmin
      .from("profiles")
      .select(
        "sales_enabled,sales_default_deposit_percent,sales_agent_max_discount_percent,sales_pix_requires_manager,sales_schedule_mode,sales_receipt_footer,sales_quote_validity_days,business_timezone,service_currency",
      )
      .eq("id", ownerId)
      .maybeSingle(),
    userId === ownerId
      ? Promise.resolve({ data: { role: "manager" } })
      : supabaseAdmin
          .from("user_roles")
          .select("role")
          .eq("user_id", userId)
          .eq("role", "manager")
          .maybeSingle(),
  ]);
  const p = (profile ?? {}) as Record<string, unknown>;
  const nameCache = new Map<string, string>();
  return {
    db: supabaseAdmin,
    userId,
    ownerId,
    isManager: userId === ownerId || !!managerRole,
    settings: {
      enabled: p.sales_enabled === true,
      defaultDepositPercent: Number(p.sales_default_deposit_percent ?? 0),
      agentMaxDiscountPercent: Number(p.sales_agent_max_discount_percent ?? 0),
      pixRequiresManager: p.sales_pix_requires_manager === true,
      scheduleMode: p.sales_schedule_mode === "after_payment" ? "after_payment" : "normal",
      receiptFooter: typeof p.sales_receipt_footer === "string" ? p.sales_receipt_footer : "",
      quoteValidityDays: Math.min(365, Math.max(1, Number(p.sales_quote_validity_days ?? 7) || 7)),
      timezone:
        typeof p.business_timezone === "string" && p.business_timezone
          ? p.business_timezone
          : DEFAULT_BUSINESS_TIMEZONE,
      currency: parseServiceCurrency(p.service_currency),
    },
    async userNames(ids: string[]) {
      const missing = Array.from(new Set(ids.filter((id) => id && !nameCache.has(id))));
      if (missing.length > 0) {
        const { data } = await supabaseAdmin
          .from("profiles")
          .select("id,full_name,email")
          .in("id", missing);
        for (const r of (data ?? []) as any[]) {
          nameCache.set(r.id, (r.full_name as string)?.trim() || (r.email as string) || "—");
        }
      }
      return new Map(ids.filter(Boolean).map((id) => [id, nameCache.get(id) ?? "—"]));
    },
  };
}

export type SaleRow = {
  id: string;
  number: string;
  contact_id: string | null;
  customer_name: string;
  customer_phone: string;
  seller_user_id: string | null;
  professional_id: string | null;
  origin: string;
  status: SaleStatus;
  currency: string;
  subtotal_cents: number | string;
  discount_cents: number | string;
  total_cents: number | string;
  deposit_cents: number | string;
  paid_cents: number | string;
  pending_cents: number | string;
  balance_cents: number | string;
  payment_status: string;
  notes: string;
  payment_terms: string;
  ready_at: string | null;
  ready_by: string | null;
  delivered_at: string | null;
  delivered_by: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  cancel_reason: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

const SALE_COLS =
  "id,number,contact_id,customer_name,customer_phone,seller_user_id,professional_id,origin,status,currency,subtotal_cents,discount_cents,total_cents,deposit_cents,paid_cents,pending_cents,balance_cents,payment_status,notes,payment_terms,ready_at,ready_by,delivered_at,delivered_by,cancelled_at,cancelled_by,cancel_reason,created_by,created_at,updated_at";

/** Carrega a venda do workspace e confere se o usuário pode vê-la. */
export async function loadVisibleSale(actor: SalesActor, saleId: string): Promise<SaleRow> {
  const { data, error } = await actor.db
    .from("sales")
    .select(SALE_COLS)
    .eq("id", saleId)
    .eq("owner_user_id", actor.ownerId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Venda não encontrada.");
  const sale = data as unknown as SaleRow;
  if (actor.isManager || sale.seller_user_id === actor.userId) return sale;
  if (sale.contact_id) {
    const { data: c } = await actor.db
      .from("contacts")
      .select("id")
      .eq("id", sale.contact_id)
      .eq("owner_user_id", actor.ownerId)
      .eq("assigned_agent_id", actor.userId)
      .maybeSingle();
    if (c) return sale;
  }
  if (sale.professional_id) {
    const { data: p } = await actor.db
      .from("professionals")
      .select("id")
      .eq("id", sale.professional_id)
      .eq("owner_user_id", actor.ownerId)
      .eq("linked_user_id", actor.userId)
      .maybeSingle();
    if (p) return sale;
  }
  throw new Error("Venda não encontrada.");
}

/**
 * Cliente da venda: um contato existente (visível a quem vende) ou um novo,
 * criado na hora no balcão. Telefone que já existe reaproveita o contato.
 * Contato novo nasce fora do quadro do dia (`resolved` no insert não dispara
 * a pesquisa de satisfação — o gatilho é só em UPDATE) e atribuído ao
 * atendente, senão ele mesmo deixaria de enxergar o cliente.
 */
export async function resolveSaleContact(
  actor: SalesActor,
  input: { id: string } | { name: string; phone: string },
): Promise<{ id: string; name: string; phone: string; created: boolean }> {
  if ("id" in input) {
    let q = actor.db
      .from("contacts")
      .select("id,name,phone,assigned_agent_id")
      .eq("id", input.id)
      .eq("owner_user_id", actor.ownerId);
    if (!actor.isManager) q = q.eq("assigned_agent_id", actor.userId);
    const { data } = await q.maybeSingle();
    if (!data) throw new Error("Cliente não encontrado.");
    const c = data as { id: string; name: string | null; phone: string | null };
    return { id: c.id, name: c.name ?? "", phone: c.phone ?? "", created: false };
  }

  const { country } = await loadOwnerI18n(actor.ownerId);
  const e164 = toE164(input.phone, country) ?? input.phone.trim();
  const existing = await findReusableContact({
    ownerUserId: actor.ownerId,
    channel: "whatsapp_evolution",
    phone: input.phone,
  });
  if (existing?.id) {
    const { data } = await actor.db
      .from("contacts")
      .select("id,name,phone,assigned_agent_id")
      .eq("id", existing.id)
      .eq("owner_user_id", actor.ownerId)
      .maybeSingle();
    const c = data as {
      id: string;
      name: string | null;
      phone: string | null;
      assigned_agent_id: string | null;
    } | null;
    if (c) {
      if (!actor.isManager && c.assigned_agent_id !== actor.userId) {
        if (c.assigned_agent_id) {
          throw new Error("Este telefone já é cliente de outro atendente. Peça ao gestor.");
        }
        await actor.db
          .from("contacts")
          .update({ assigned_agent_id: actor.userId })
          .eq("id", c.id)
          .eq("owner_user_id", actor.ownerId);
      }
      return { id: c.id, name: c.name || input.name, phone: c.phone ?? e164, created: false };
    }
  }

  const payload: Record<string, unknown> = {
    owner_user_id: actor.ownerId,
    name: input.name,
    phone: e164,
    channel: "whatsapp_evolution",
    kanban_column: "resolved",
    is_unread: false,
    tags: [],
  };
  if (!actor.isManager) payload.assigned_agent_id = actor.userId;
  const { data: created, error } = await actor.db
    .from("contacts")
    .insert(payload)
    .select("id,name,phone")
    .single();
  if (error || !created) throw new Error(error?.message ?? "Não foi possível criar o cliente.");
  const c = created as { id: string; name: string; phone: string };
  return { id: c.id, name: c.name, phone: c.phone, created: true };
}

/** Insere a venda com número VEN-xxxxx único no workspace (tenta de novo se colidir). */
export async function insertSaleWithNumber(
  actor: SalesActor,
  fields: Record<string, unknown>,
): Promise<{ id: string; number: string }> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const number = randomDocNumber("VEN");
    const { data, error } = await actor.db
      .from("sales")
      .insert({ ...fields, owner_user_id: actor.ownerId, number })
      .select("id,number")
      .single();
    if (!error && data) return data as { id: string; number: string };
    if (error && (error as { code?: string }).code !== "23505") throw new Error(error.message);
  }
  throw new Error("Não foi possível gerar o número da venda. Tente de novo.");
}

export async function logSaleEvent(
  actor: SalesActor,
  saleId: string,
  kind: string,
  data: Record<string, unknown>,
): Promise<void> {
  const { error } = await actor.db.from("sale_events").insert({
    sale_id: saleId,
    owner_user_id: actor.ownerId,
    actor_user_id: actor.userId,
    kind,
    data,
  });
  if (error) console.warn("[sales] falha ao gravar histórico:", error.message);
}
