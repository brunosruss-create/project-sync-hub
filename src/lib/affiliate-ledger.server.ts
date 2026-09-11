import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  AFFILIATE_COMMISSION_COLUMNS,
  mapAffiliateCommissionRow,
  type AffiliateCommissionRow,
} from "@/features/affiliates/affiliate-row";
import {
  bpsForKind,
  canInsertCommissionRow,
  commissionCents,
  commissionKind,
  initialCommissionStatus,
  isPayableNow,
  shouldReleaseHold,
  type AffiliateCommissionKind,
} from "@/lib/affiliate-commission";
import {
  effectivePayoutDay,
  loadAffiliateIdForOwner,
  loadAffiliatesByIds,
  loadPayoutDayGlobal,
  lockAttribution,
} from "@/lib/affiliates.server";

export type StripeInvoiceLike = {
  id: string;
  amount_paid?: number | null;
  billing_reason?: string | null;
  customer?: string | { id?: string } | null;
  subscription?: string | { id?: string } | null;
  parent?: { subscription_details?: { subscription?: string } } | null;
};

function subIdOf(inv: StripeInvoiceLike): string | null {
  if (typeof inv.subscription === "string") return inv.subscription;
  if (inv.subscription && typeof inv.subscription === "object" && inv.subscription.id) {
    return inv.subscription.id;
  }
  const nested = inv.parent?.subscription_details?.subscription;
  return typeof nested === "string" ? nested : null;
}

function customerIdOf(inv: StripeInvoiceLike): string | null {
  if (typeof inv.customer === "string") return inv.customer;
  if (inv.customer && typeof inv.customer === "object") return inv.customer.id ?? null;
  return null;
}

async function ownerIdFromInvoice(inv: StripeInvoiceLike): Promise<string | null> {
  const subId = subIdOf(inv);
  const customerId = customerIdOf(inv);
  if (subId) {
    const { data } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("stripe_subscription_id", subId)
      .maybeSingle();
    const id = (data as { id?: string } | null)?.id;
    if (id) return id;
  }
  if (customerId) {
    const { data } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("stripe_customer_id", customerId)
      .maybeSingle();
    return (data as { id?: string } | null)?.id ?? null;
  }
  return null;
}

async function hasFirstCommission(subscriptionId: string | null, ownerId: string): Promise<boolean> {
  let q = supabaseAdmin
    .from("affiliate_commissions")
    .select("id")
    .eq("kind", "first")
    .neq("status", "void")
    .limit(1);
  if (subscriptionId) q = q.eq("stripe_subscription_id", subscriptionId);
  else q = q.eq("workspace_owner_id", ownerId);
  const { data } = await q.maybeSingle();
  return Boolean(data);
}

/** Idempotente. Sem afiliado ou taxa 0 → no-op. */
export async function recordAffiliateCommission(inv: StripeInvoiceLike): Promise<void> {
  const invoiceId = (inv.id ?? "").trim();
  if (!invoiceId) return;
  const amountPaid = Math.max(0, Math.trunc(inv.amount_paid ?? 0));
  if (amountPaid <= 0) return;

  const { data: existing } = await supabaseAdmin
    .from("affiliate_commissions")
    .select("id")
    .eq("stripe_invoice_id", invoiceId)
    .maybeSingle();

  const ownerId = await ownerIdFromInvoice(inv);
  if (!ownerId) return;
  const affiliateId = await loadAffiliateIdForOwner(ownerId);
  if (!affiliateId) return;
  const affs = await loadAffiliatesByIds([affiliateId]);
  const aff = affs.get(affiliateId);
  if (!aff || aff.status === "blocked") return;

  const subscriptionId = subIdOf(inv);
  const alreadyFirst = await hasFirstCommission(subscriptionId, ownerId);
  const kind = commissionKind(inv.billing_reason, alreadyFirst);
  const bps = bpsForKind(kind, aff.first_month_bps, aff.recurring_bps);
  const cents = commissionCents(amountPaid, bps);
  if (
    !canInsertCommissionRow({
      alreadyHasInvoice: Boolean(existing),
      amountPaidCents: amountPaid,
      commissionCents: cents,
    })
  ) {
    return;
  }

  const status = initialCommissionStatus(kind);
  const now = new Date().toISOString();
  const { error } = await supabaseAdmin.from("affiliate_commissions").insert({
    affiliate_id: affiliateId,
    workspace_owner_id: ownerId,
    stripe_invoice_id: invoiceId,
    stripe_subscription_id: subscriptionId,
    kind,
    amount_paid_cents: amountPaid,
    bps_applied: bps,
    commission_cents: cents,
    status,
    became_due_at: status === "due" ? now : null,
    invoice_billing_reason: inv.billing_reason ?? null,
  });
  if (error) {
    if (error.code === "23505" || error.message.includes("affiliate_commissions_invoice")) return;
    console.warn("[affiliate-ledger] insert falhou:", error.message);
    return;
  }
  await lockAttribution(ownerId, affiliateId);
}

export async function voidFirstHoldForWorkspace(ownerId: string): Promise<void> {
  await supabaseAdmin
    .from("affiliate_commissions")
    .update({ status: "void" })
    .eq("workspace_owner_id", ownerId)
    .eq("kind", "first")
    .eq("status", "hold");
}

export async function voidOrClawbackInvoice(invoiceId: string): Promise<void> {
  if (!invoiceId.trim()) return;
  const { data } = await supabaseAdmin
    .from("affiliate_commissions")
    .select(AFFILIATE_COMMISSION_COLUMNS)
    .eq("stripe_invoice_id", invoiceId)
    .maybeSingle();
  if (!data) return;
  const row = mapAffiliateCommissionRow(data as Record<string, unknown>);
  if (row.status === "void" || row.kind === "void_adjust") return;
  if (row.status === "hold" || row.status === "due") {
    await supabaseAdmin.from("affiliate_commissions").update({ status: "void" }).eq("id", row.id);
    return;
  }
  if (row.status === "paid") {
    const clawbackId = `${invoiceId}:clawback`;
    const { data: dup } = await supabaseAdmin
      .from("affiliate_commissions")
      .select("id")
      .eq("stripe_invoice_id", clawbackId)
      .maybeSingle();
    if (dup) return;
    await supabaseAdmin.from("affiliate_commissions").insert({
      affiliate_id: row.affiliate_id,
      workspace_owner_id: row.workspace_owner_id,
      stripe_invoice_id: clawbackId,
      stripe_subscription_id: row.stripe_subscription_id,
      kind: "void_adjust" satisfies AffiliateCommissionKind,
      amount_paid_cents: row.amount_paid_cents,
      bps_applied: 0,
      commission_cents: row.commission_cents,
      status: "due",
      became_due_at: new Date().toISOString(),
      invoice_billing_reason: "clawback",
    });
  }
}

export async function releaseHoldsDue(nowMs = Date.now()): Promise<number> {
  const { data, error } = await supabaseAdmin
    .from("affiliate_commissions")
    .select(AFFILIATE_COMMISSION_COLUMNS)
    .eq("status", "hold")
    .eq("kind", "first");
  if (error) {
    console.warn("[affiliate-ledger] list hold falhou:", error.message);
    return 0;
  }
  let n = 0;
  const dueAt = new Date(nowMs).toISOString();
  for (const raw of data ?? []) {
    const row = mapAffiliateCommissionRow(raw as Record<string, unknown>);
    const created = Date.parse(row.created_at);
    if (!shouldReleaseHold(created, nowMs)) continue;
    const { error: upErr } = await supabaseAdmin
      .from("affiliate_commissions")
      .update({ status: "due", became_due_at: dueAt })
      .eq("id", row.id)
      .eq("status", "hold");
    if (!upErr) n += 1;
  }
  return n;
}

export async function listCommissionsForAffiliate(
  affiliateId: string,
): Promise<AffiliateCommissionRow[]> {
  await releaseHoldsDue();
  const { data, error } = await supabaseAdmin
    .from("affiliate_commissions")
    .select(AFFILIATE_COMMISSION_COLUMNS)
    .eq("affiliate_id", affiliateId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => mapAffiliateCommissionRow(r as Record<string, unknown>));
}

export type PayableCommissionView = AffiliateCommissionRow & {
  payout_day: number;
  payable: boolean;
  affiliate_name: string;
  affiliate_code: string;
  pix_key: string | null;
};

export async function listPayableCommissions(): Promise<PayableCommissionView[]> {
  await releaseHoldsDue();
  const globalDay = await loadPayoutDayGlobal();
  const { data, error } = await supabaseAdmin
    .from("affiliate_commissions")
    .select(AFFILIATE_COMMISSION_COLUMNS)
    .in("status", ["due", "hold"])
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  const mapped = (data ?? []).map((r) => mapAffiliateCommissionRow(r as Record<string, unknown>));
  const affs = await loadAffiliatesByIds(mapped.map((r) => r.affiliate_id));
  const today = new Date();
  const out: PayableCommissionView[] = [];
  for (const row of mapped) {
    if (row.status !== "due") continue;
    const aff = affs.get(row.affiliate_id);
    const day = aff ? effectivePayoutDay(aff, globalDay) : globalDay;
    const became = row.became_due_at ? new Date(row.became_due_at) : new Date(row.created_at);
    out.push({
      ...row,
      payout_day: day,
      payable: isPayableNow(became, day, today),
      affiliate_name: aff?.name ?? "—",
      affiliate_code: aff?.code ?? "",
      pix_key: aff?.pix_key ?? null,
    });
  }
  return out;
}

export async function listPaidCommissions(limit = 40): Promise<PayableCommissionView[]> {
  const globalDay = await loadPayoutDayGlobal();
  const { data, error } = await supabaseAdmin
    .from("affiliate_commissions")
    .select(AFFILIATE_COMMISSION_COLUMNS)
    .eq("status", "paid")
    .order("paid_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  const mapped = (data ?? []).map((r) => mapAffiliateCommissionRow(r as Record<string, unknown>));
  const affs = await loadAffiliatesByIds(mapped.map((r) => r.affiliate_id));
  return mapped.map((row) => {
    const aff = affs.get(row.affiliate_id);
    return {
      ...row,
      payout_day: aff ? effectivePayoutDay(aff, globalDay) : globalDay,
      payable: false,
      affiliate_name: aff?.name ?? "—",
      affiliate_code: aff?.code ?? "",
      pix_key: aff?.pix_key ?? null,
    };
  });
}

export async function markCommissionsPaid(opts: {
  ids: string[];
  paidRef: string;
  actorId: string;
  actorEmail: string | null;
}): Promise<number> {
  const paidRef = opts.paidRef.trim();
  if (paidRef.length < 3) throw new Error("Informe o comprovante PIX (paid_ref).");
  if (!opts.ids.length) return 0;
  await releaseHoldsDue();
  const payable = await listPayableCommissions();
  const allowed = new Set(payable.filter((c) => c.payable).map((c) => c.id));
  const ids = opts.ids.filter((id) => allowed.has(id));
  if (!ids.length) throw new Error("Nenhuma comissão deste lote está liberada para pagar.");
  const now = new Date().toISOString();
  const { data, error } = await supabaseAdmin
    .from("affiliate_commissions")
    .update({
      status: "paid",
      paid_at: now,
      paid_by: opts.actorId,
      paid_ref: paidRef.slice(0, 200),
    })
    .in("id", ids)
    .eq("status", "due")
    .select("id");
  if (error) throw new Error(error.message);
  const count = data?.length ?? 0;
  await supabaseAdmin.from("audit_logs").insert({
    actor_id: opts.actorId,
    actor_email: opts.actorEmail,
    action: "affiliate.mark_paid",
    resource_type: "affiliate_commission",
    resource_id: ids[0],
    metadata: { ids, paidRef, count },
  });
  return count;
}
