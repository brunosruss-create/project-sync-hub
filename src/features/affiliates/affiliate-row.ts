import type {
  AffiliateAttributionSource,
  AffiliateCommissionKind,
  AffiliateCommissionStatus,
  AffiliatePersonType,
  AffiliateStatus,
} from "@/lib/affiliate-commission";

export const AFFILIATE_COLUMNS =
  "id,user_id,email,name,code,first_month_bps,recurring_bps,payout_day,pix_key,pix_key_type,status,person_type,legal_name,tax_id,phone,onboarded_at,created_at,updated_at";

export const AFFILIATE_COMMISSION_COLUMNS =
  "id,affiliate_id,workspace_owner_id,stripe_invoice_id,stripe_subscription_id,kind,amount_paid_cents,bps_applied,commission_cents,status,became_due_at,paid_at,paid_by,paid_ref,invoice_billing_reason,created_at";

export type AffiliateRow = {
  id: string;
  user_id: string | null;
  email: string;
  name: string;
  code: string | null;
  first_month_bps: number;
  recurring_bps: number;
  payout_day: number | null;
  pix_key: string | null;
  pix_key_type: string | null;
  status: AffiliateStatus;
  person_type: AffiliatePersonType | null;
  legal_name: string | null;
  tax_id: string | null;
  phone: string | null;
  onboarded_at: string | null;
  created_at: string;
  updated_at: string;
};

export type AffiliateCommissionRow = {
  id: string;
  affiliate_id: string;
  workspace_owner_id: string;
  stripe_invoice_id: string;
  stripe_subscription_id: string | null;
  kind: AffiliateCommissionKind;
  amount_paid_cents: number;
  bps_applied: number;
  commission_cents: number;
  status: AffiliateCommissionStatus;
  became_due_at: string | null;
  paid_at: string | null;
  paid_by: string | null;
  paid_ref: string | null;
  invoice_billing_reason: string | null;
  created_at: string;
};

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function strOrNull(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

function int(v: unknown, fallback = 0): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

const STATUSES: AffiliateStatus[] = ["invited", "active", "blocked"];
const KINDS: AffiliateCommissionKind[] = ["first", "recurring", "upgrade", "void_adjust"];
const CSTATUSES: AffiliateCommissionStatus[] = ["hold", "due", "paid", "void"];

export function mapAffiliateRow(r: Record<string, unknown>): AffiliateRow {
  const status = STATUSES.includes(r.status as AffiliateStatus)
    ? (r.status as AffiliateStatus)
    : "invited";
  return {
    id: str(r.id),
    user_id: strOrNull(r.user_id),
    email: str(r.email),
    name: str(r.name),
    code: strOrNull(r.code),
    first_month_bps: int(r.first_month_bps),
    recurring_bps: int(r.recurring_bps),
    payout_day: r.payout_day == null ? null : int(r.payout_day),
    pix_key: strOrNull(r.pix_key),
    pix_key_type: strOrNull(r.pix_key_type),
    status,
    person_type: r.person_type === "pf" || r.person_type === "pj" ? r.person_type : null,
    legal_name: strOrNull(r.legal_name),
    tax_id: strOrNull(r.tax_id),
    phone: strOrNull(r.phone),
    onboarded_at: strOrNull(r.onboarded_at),
    created_at: str(r.created_at),
    updated_at: str(r.updated_at),
  };
}

export function mapAffiliateCommissionRow(r: Record<string, unknown>): AffiliateCommissionRow {
  const kind = KINDS.includes(r.kind as AffiliateCommissionKind)
    ? (r.kind as AffiliateCommissionKind)
    : "recurring";
  const status = CSTATUSES.includes(r.status as AffiliateCommissionStatus)
    ? (r.status as AffiliateCommissionStatus)
    : "due";
  return {
    id: str(r.id),
    affiliate_id: str(r.affiliate_id),
    workspace_owner_id: str(r.workspace_owner_id),
    stripe_invoice_id: str(r.stripe_invoice_id),
    stripe_subscription_id: strOrNull(r.stripe_subscription_id),
    kind,
    amount_paid_cents: int(r.amount_paid_cents),
    bps_applied: int(r.bps_applied),
    commission_cents: int(r.commission_cents),
    status,
    became_due_at: strOrNull(r.became_due_at),
    paid_at: strOrNull(r.paid_at),
    paid_by: strOrNull(r.paid_by),
    paid_ref: strOrNull(r.paid_ref),
    invoice_billing_reason: strOrNull(r.invoice_billing_reason),
    created_at: str(r.created_at),
  };
}

export type AffiliateClientSnapshot = {
  workspaceOwnerId: string;
  email: string | null;
  name: string | null;
  phone: string | null;
  plan: string | null;
  subscriptionStatus: string | null;
  affiliateLocked: boolean;
};
