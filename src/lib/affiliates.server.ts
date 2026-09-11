import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  AFFILIATE_COLUMNS,
  mapAffiliateRow,
  type AffiliateRow,
} from "@/features/affiliates/affiliate-row";
import {
  canBindAttribution,
  DEFAULT_PAYOUT_DAY,
  isRecebedorComplete,
  normalizeAffiliateCode,
  parseAffiliatePhone,
  parseBps,
  parsePersonType,
  parsePixKey,
  parsePayoutDay,
  parseTaxId,
  suggestAffiliateCode,
  type AffiliateAttributionSource,
  type AffiliatePersonType,
  type AffiliateStatus,
} from "@/lib/affiliate-commission";
import { PAID_SUBSCRIPTION_STATUSES } from "@/lib/stripe-plan";

function publicAppUrl(): string {
  const raw =
    process.env.PUBLIC_APP_URL ||
    process.env.APP_PUBLIC_URL ||
    process.env.VITE_PUBLIC_APP_URL ||
    "https://www.chatzen.online";
  return raw.replace(/\/$/, "");
}

export async function assertAffiliateSuperAdmin(userId: string) {
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "super_admin")
    .maybeSingle();
  if (!data) throw new Error("Acesso negado");
}

export async function auditAffiliate(
  actorId: string,
  actorEmail: string | null,
  action: string,
  resourceId: string,
  metadata: Record<string, unknown> = {},
) {
  await supabaseAdmin.from("audit_logs").insert({
    actor_id: actorId,
    actor_email: actorEmail,
    action,
    resource_type: "affiliate",
    resource_id: resourceId,
    metadata,
  });
}

export async function loadPayoutDayGlobal(): Promise<number> {
  const { data } = await supabaseAdmin
    .from("affiliate_payout_settings")
    .select("payout_day")
    .eq("id", 1)
    .maybeSingle();
  const n = (data as { payout_day?: number } | null)?.payout_day;
  try {
    return parsePayoutDay(n ?? DEFAULT_PAYOUT_DAY);
  } catch {
    return DEFAULT_PAYOUT_DAY;
  }
}

export function effectivePayoutDay(affiliate: AffiliateRow, globalDay: number): number {
  return affiliate.payout_day ?? globalDay;
}

export async function setPayoutDayGlobal(day: number, actorId: string, actorEmail: string | null) {
  const payoutDay = parsePayoutDay(day);
  const { error } = await supabaseAdmin
    .from("affiliate_payout_settings")
    .upsert({ id: 1, payout_day: payoutDay, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  await auditAffiliate(actorId, actorEmail, "affiliate.payout_day", "global", { payoutDay });
  return payoutDay;
}

export async function listAffiliates(): Promise<AffiliateRow[]> {
  const { data, error } = await supabaseAdmin
    .from("affiliates")
    .select(AFFILIATE_COLUMNS)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => mapAffiliateRow(r as Record<string, unknown>));
}

export async function loadAffiliateById(id: string): Promise<AffiliateRow | null> {
  const { data, error } = await supabaseAdmin
    .from("affiliates")
    .select(AFFILIATE_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? mapAffiliateRow(data as Record<string, unknown>) : null;
}

export async function loadAffiliateByCode(code: string): Promise<AffiliateRow | null> {
  let normalized: string;
  try {
    normalized = normalizeAffiliateCode(code);
  } catch {
    return null;
  }
  const { data, error } = await supabaseAdmin
    .from("affiliates")
    .select(AFFILIATE_COLUMNS)
    .eq("code", normalized)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? mapAffiliateRow(data as Record<string, unknown>) : null;
}

export async function loadAffiliateByUserId(userId: string): Promise<AffiliateRow | null> {
  const { data, error } = await supabaseAdmin
    .from("affiliates")
    .select(AFFILIATE_COLUMNS)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? mapAffiliateRow(data as Record<string, unknown>) : null;
}

export async function loadAffiliatesByIds(ids: string[]): Promise<Map<string, AffiliateRow>> {
  const unique = [...new Set(ids.filter(Boolean))];
  const map = new Map<string, AffiliateRow>();
  if (!unique.length) return map;
  const { data, error } = await supabaseAdmin
    .from("affiliates")
    .select(AFFILIATE_COLUMNS)
    .in("id", unique);
  if (error) throw new Error(error.message);
  for (const raw of data ?? []) {
    const row = mapAffiliateRow(raw as Record<string, unknown>);
    map.set(row.id, row);
  }
  return map;
}

export async function loadAffiliateIdForOwner(ownerId: string): Promise<string | null> {
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("affiliate_id")
    .eq("id", ownerId)
    .maybeSingle();
  const fromProfile = (data as { affiliate_id?: string | null } | null)?.affiliate_id;
  if (fromProfile) return fromProfile;
  const { data: att } = await supabaseAdmin
    .from("affiliate_attributions")
    .select("affiliate_id")
    .eq("workspace_owner_id", ownerId)
    .maybeSingle();
  return (att as { affiliate_id?: string } | null)?.affiliate_id ?? null;
}

function placeholderNameFromEmail(email: string): string {
  const local = email.split("@")[0]?.trim() || "afiliado";
  return local.length >= 2 ? local : "afiliado";
}

async function findUserIdByEmail(email: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.from("profiles").select("id").eq("email", email).maybeSingle();
  if (!error && data) return (data as { id?: string }).id ?? null;
  return null;
}

function inviteRedirectUrl(): string {
  return `${publicAppUrl()}/auth/callback?next=/afiliado/onboarding`;
}

export async function sendAffiliateInviteEmail(email: string): Promise<void> {
  const redirectTo = inviteRedirectUrl();
  const existingId = await findUserIdByEmail(email);
  if (!existingId) {
    const { error } = await supabaseAdmin.auth.admin.inviteUserByEmail(email, {
      redirectTo,
      data: { affiliate_invite: true },
    });
    if (error) {
      if (/already|registered|exists/i.test(error.message)) {
        await sendExistingUserInvite(email, redirectTo);
        return;
      }
      throw new Error(error.message);
    }
    return;
  }
  await sendExistingUserInvite(email, redirectTo);
}

async function sendExistingUserInvite(email: string, redirectTo: string): Promise<void> {
  const { error } = await supabaseAdmin.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: redirectTo },
  });
  if (error) throw new Error(error.message);
}

export async function createAffiliate(opts: {
  email: string;
  firstMonthBps: number;
  recurringBps: number;
  payoutDay?: number | null;
  actorId: string;
  actorEmail: string | null;
}): Promise<AffiliateRow> {
  const email = opts.email.trim().toLowerCase();
  if (!email || !email.includes("@")) throw new Error("E-mail inválido.");
  const first = parseBps(opts.firstMonthBps);
  const recurring = parseBps(opts.recurringBps);
  const payoutDay =
    opts.payoutDay == null || opts.payoutDay === undefined
      ? null
      : parsePayoutDay(opts.payoutDay);

  const userId = await findUserIdByEmail(email);

  const { data, error } = await supabaseAdmin
    .from("affiliates")
    .insert({
      email,
      name: placeholderNameFromEmail(email),
      code: null,
      first_month_bps: first,
      recurring_bps: recurring,
      payout_day: payoutDay,
      user_id: userId,
      status: "invited",
    })
    .select(AFFILIATE_COLUMNS)
    .single();
  if (error || !data) {
    if (error?.message?.includes("affiliates_email")) throw new Error("Já existe afiliado com este e-mail.");
    throw new Error(error?.message || "Falha ao criar afiliado");
  }
  const row = mapAffiliateRow(data as Record<string, unknown>);
  await sendAffiliateInviteEmail(email);
  await auditAffiliate(opts.actorId, opts.actorEmail, "affiliate.create", row.id, {
    email,
    first,
    recurring,
  });
  return row;
}

export async function resendAffiliateInvite(opts: {
  id: string;
  actorId: string;
  actorEmail: string | null;
}): Promise<void> {
  const aff = await loadAffiliateById(opts.id);
  if (!aff) throw new Error("Afiliado não encontrado.");
  if (aff.status === "blocked") throw new Error("Afiliado bloqueado.");
  await sendAffiliateInviteEmail(aff.email);
  await auditAffiliate(opts.actorId, opts.actorEmail, "affiliate.invite_resend", aff.id, {
    email: aff.email,
  });
}

async function allocateUniqueCode(legalName: string): Promise<string> {
  const base = suggestAffiliateCode(legalName);
  for (let i = 0; i < 20; i += 1) {
    const candidate = i === 0 ? base : `${base.slice(0, 28)}-${i + 1}`;
    let normalized: string;
    try {
      normalized = normalizeAffiliateCode(candidate);
    } catch {
      continue;
    }
    const { data } = await supabaseAdmin
      .from("affiliates")
      .select("id")
      .eq("code", normalized)
      .maybeSingle();
    if (!data) return normalized;
  }
  return normalizeAffiliateCode(`aff-${Date.now().toString(36)}`);
}

export async function completeAffiliateOnboarding(opts: {
  userId: string;
  personType: AffiliatePersonType;
  legalName: string;
  taxId: string;
  phone: string;
  pixKey: string;
  pixKeyType: string;
  password?: string;
}): Promise<AffiliateRow> {
  const aff = await loadAffiliateByUserId(opts.userId);
  if (!aff) throw new Error("Acesso negado");
  if (aff.status === "blocked") throw new Error("Seu acesso de afiliado está bloqueado.");
  const personType = parsePersonType(opts.personType);
  const legalName = opts.legalName.trim();
  if (legalName.length < 2) throw new Error("Informe o nome completo ou a razão social.");
  const taxId = parseTaxId(personType, opts.taxId);
  const phone = parseAffiliatePhone(opts.phone);
  const pixKey = parsePixKey(opts.pixKey);
  const pixKeyType = opts.pixKeyType.trim() || "aleatoria";
  if (
    !isRecebedorComplete({
      personType,
      legalName,
      taxId,
      phone,
      pixKey,
      pixKeyType,
    })
  ) {
    throw new Error("Preencha todos os dados de recebedor.");
  }
  if (opts.password && opts.password.length >= 8) {
    const { error: pwErr } = await supabaseAdmin.auth.admin.updateUserById(opts.userId, {
      password: opts.password,
    });
    if (pwErr) throw new Error(pwErr.message);
  }
  const code = aff.code && aff.status === "active" ? aff.code : await allocateUniqueCode(legalName);
  const now = new Date().toISOString();
  const { data, error } = await supabaseAdmin
    .from("affiliates")
    .update({
      name: legalName,
      legal_name: legalName,
      person_type: personType,
      tax_id: taxId,
      phone,
      pix_key: pixKey,
      pix_key_type: pixKeyType,
      code,
      status: "active",
      onboarded_at: aff.onboarded_at ?? now,
      updated_at: now,
    })
    .eq("id", aff.id)
    .select(AFFILIATE_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message || "Falha ao salvar cadastro");
  return mapAffiliateRow(data as Record<string, unknown>);
}

export async function updateAffiliateRates(opts: {
  id: string;
  firstMonthBps: number;
  recurringBps: number;
  payoutDay: number | null;
  actorId: string;
  actorEmail: string | null;
}): Promise<AffiliateRow> {
  const first = parseBps(opts.firstMonthBps);
  const recurring = parseBps(opts.recurringBps);
  const payoutDay = opts.payoutDay == null ? null : parsePayoutDay(opts.payoutDay);
  const { data, error } = await supabaseAdmin
    .from("affiliates")
    .update({
      first_month_bps: first,
      recurring_bps: recurring,
      payout_day: payoutDay,
      updated_at: new Date().toISOString(),
    })
    .eq("id", opts.id)
    .select(AFFILIATE_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message || "Falha ao atualizar taxas");
  await auditAffiliate(opts.actorId, opts.actorEmail, "affiliate.rates", opts.id, {
    first,
    recurring,
    payoutDay,
  });
  return mapAffiliateRow(data as Record<string, unknown>);
}

export async function setAffiliateStatus(opts: {
  id: string;
  status: AffiliateStatus;
  actorId: string;
  actorEmail: string | null;
}): Promise<AffiliateRow> {
  if (opts.status !== "active" && opts.status !== "blocked" && opts.status !== "invited") {
    throw new Error("Status inválido");
  }
  if (opts.status === "active") {
    const current = await loadAffiliateById(opts.id);
    if (current && !current.onboarded_at) {
      throw new Error("Este afiliado ainda não concluiu o cadastro de recebedor.");
    }
  }
  const { data, error } = await supabaseAdmin
    .from("affiliates")
    .update({ status: opts.status, updated_at: new Date().toISOString() })
    .eq("id", opts.id)
    .select(AFFILIATE_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message || "Falha ao atualizar status");
  await auditAffiliate(opts.actorId, opts.actorEmail, "affiliate.status", opts.id, {
    status: opts.status,
  });
  return mapAffiliateRow(data as Record<string, unknown>);
}

export async function bindAffiliateUserByEmail(userId: string, email: string): Promise<AffiliateRow | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const { data: row } = await supabaseAdmin
    .from("affiliates")
    .select(AFFILIATE_COLUMNS)
    .eq("email", normalized)
    .maybeSingle();
  if (!row) return null;
  const aff = mapAffiliateRow(row as Record<string, unknown>);
  if (aff.user_id && aff.user_id !== userId) return aff;
  if (aff.user_id === userId) return aff;
  const { data, error } = await supabaseAdmin
    .from("affiliates")
    .update({
      user_id: userId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", aff.id)
    .select(AFFILIATE_COLUMNS)
    .single();
  if (error || !data) return aff;
  return mapAffiliateRow(data as Record<string, unknown>);
}

export async function saveAffiliatePix(opts: {
  userId: string;
  pixKey: string;
  pixKeyType: string;
}): Promise<AffiliateRow> {
  const aff = await loadAffiliateByUserId(opts.userId);
  if (!aff) throw new Error("Acesso negado");
  const pixKey = opts.pixKey.trim();
  if (pixKey.length < 5) throw new Error("Informe a chave PIX.");
  const pixKeyType = opts.pixKeyType.trim() || "aleatoria";
  const { data, error } = await supabaseAdmin
    .from("affiliates")
    .update({ pix_key: pixKey, pix_key_type: pixKeyType, updated_at: new Date().toISOString() })
    .eq("id", aff.id)
    .select(AFFILIATE_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message || "Falha ao salvar PIX");
  return mapAffiliateRow(data as Record<string, unknown>);
}

async function workspaceBindState(ownerId: string) {
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("id, affiliate_id, first_paid_at, subscription_status")
    .eq("id", ownerId)
    .maybeSingle();
  const { data: att } = await supabaseAdmin
    .from("affiliate_attributions")
    .select("affiliate_id, locked_at")
    .eq("workspace_owner_id", ownerId)
    .maybeSingle();
  const p = profile as {
    affiliate_id?: string | null;
    first_paid_at?: string | null;
    subscription_status?: string | null;
  } | null;
  return {
    exists: Boolean(profile),
    affiliateId: p?.affiliate_id ?? (att as { affiliate_id?: string } | null)?.affiliate_id ?? null,
    lockedAt: (att as { locked_at?: string | null } | null)?.locked_at ?? null,
    alreadyPaid:
      Boolean(p?.first_paid_at) ||
      (PAID_SUBSCRIPTION_STATUSES as readonly string[]).includes(p?.subscription_status ?? ""),
  };
}

export async function bindAttribution(opts: {
  ownerId: string;
  affiliateId: string;
  source: AffiliateAttributionSource;
  actorId?: string;
  actorEmail?: string | null;
}): Promise<void> {
  const state = await workspaceBindState(opts.ownerId);
  if (!state.exists) throw new Error("Workspace não encontrado.");
  const gate = canBindAttribution({
    lockedAt: state.lockedAt,
    existingAffiliateId: state.affiliateId,
    alreadyPaid: state.alreadyPaid,
  });
  if (!gate.ok) throw new Error(gate.reason);
  const aff = await loadAffiliateById(opts.affiliateId);
  if (!aff || aff.status !== "active") {
    throw new Error("Afiliado ainda não concluiu o cadastro ou está bloqueado.");
  }
  const { error } = await supabaseAdmin.from("affiliate_attributions").insert({
    workspace_owner_id: opts.ownerId,
    affiliate_id: opts.affiliateId,
    source: opts.source,
  });
  if (error) throw new Error(error.message);
  if (opts.actorId) {
    await auditAffiliate(opts.actorId, opts.actorEmail ?? null, "affiliate.bind", opts.affiliateId, {
      ownerId: opts.ownerId,
      source: opts.source,
    });
  }
}

export async function bindAttributionByEmail(opts: {
  email: string;
  affiliateId: string;
  source: AffiliateAttributionSource;
  actorId: string;
  actorEmail: string | null;
}): Promise<void> {
  const email = opts.email.trim().toLowerCase();
  const { data } = await supabaseAdmin.from("profiles").select("id").eq("email", email).maybeSingle();
  const ownerId = (data as { id?: string } | null)?.id;
  if (!ownerId) throw new Error("Nenhuma conta com este e-mail. O cliente precisa se cadastrar primeiro.");
  await bindAttribution({
    ownerId,
    affiliateId: opts.affiliateId,
    source: opts.source,
    actorId: opts.actorId,
    actorEmail: opts.actorEmail,
  });
}

export async function applyReferralCodeToOwner(ownerId: string, code: string): Promise<void> {
  const aff = await loadAffiliateByCode(code);
  if (!aff || aff.status !== "active") return;
  try {
    await bindAttribution({ ownerId, affiliateId: aff.id, source: "link" });
  } catch {
    /* já travado ou já pago — first-touch */
  }
}

export async function lockAttribution(ownerId: string, affiliateId: string): Promise<void> {
  const now = new Date().toISOString();
  await supabaseAdmin
    .from("affiliate_attributions")
    .update({ locked_at: now })
    .eq("workspace_owner_id", ownerId)
    .is("locked_at", null);
  await supabaseAdmin.from("profiles").update({ affiliate_id: affiliateId }).eq("id", ownerId).is("affiliate_id", null);
}

export async function listAffiliateClients(affiliateId: string) {
  const { data: atts, error } = await supabaseAdmin
    .from("affiliate_attributions")
    .select("workspace_owner_id, locked_at")
    .eq("affiliate_id", affiliateId);
  if (error) throw new Error(error.message);
  const ids = (atts ?? []).map((a) => (a as { workspace_owner_id: string }).workspace_owner_id);
  const { data: extra } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq("affiliate_id", affiliateId);
  for (const r of extra ?? []) {
    const id = (r as { id: string }).id;
    if (!ids.includes(id)) ids.push(id);
  }
  if (!ids.length) return [];
  const { data: profiles, error: pErr } = await supabaseAdmin
    .from("profiles")
    .select("id, email, full_name, phone, business_phone, plan, subscription_status, affiliate_id")
    .in("id", ids);
  if (pErr) throw new Error(pErr.message);
  const lockMap = new Map(
    (atts ?? []).map((a) => [
      (a as { workspace_owner_id: string }).workspace_owner_id,
      Boolean((a as { locked_at?: string | null }).locked_at),
    ]),
  );
  return (profiles ?? []).map((p) => {
    const row = p as {
      id: string;
      email?: string | null;
      full_name?: string | null;
      phone?: string | null;
      business_phone?: string | null;
      plan?: string | null;
      subscription_status?: string | null;
    };
    return {
      workspaceOwnerId: row.id,
      email: row.email ?? null,
      name: row.full_name ?? null,
      phone: row.business_phone || row.phone || null,
      plan: row.plan ?? null,
      subscriptionStatus: row.subscription_status ?? null,
      affiliateLocked: lockMap.get(row.id) ?? true,
    };
  });
}
