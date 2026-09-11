import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolveWorkspaceOwnerId } from "@/lib/workspace.server";
import {
  applyReferralCodeToOwner,
  assertAffiliateSuperAdmin,
  bindAffiliateUserByEmail,
  bindAttributionByEmail,
  completeAffiliateOnboarding,
  createAffiliate,
  listAffiliateClients,
  listAffiliates,
  loadAffiliateByCode,
  loadAffiliateByUserId,
  loadPayoutDayGlobal,
  resendAffiliateInvite,
  saveAffiliatePix,
  setAffiliateStatus,
  setPayoutDayGlobal,
  updateAffiliateRates,
} from "@/lib/affiliates.server";
import { isRecebedorComplete } from "@/lib/affiliate-commission";
import {
  isPayableNow,
  nextPayoutOnOrAfter,
} from "@/lib/affiliate-commission";
import { effectivePayoutDay } from "@/lib/affiliates.server";
import {
  listCommissionsForAffiliate,
  listPaidCommissions,
  listPayableCommissions,
  markCommissionsPaid,
} from "@/lib/affiliate-ledger.server";

export const listAdminAffiliates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAffiliateSuperAdmin(context.userId);
    const [affiliates, payoutDay] = await Promise.all([listAffiliates(), loadPayoutDayGlobal()]);
    return { affiliates, payoutDay };
  });

export const createAdminAffiliate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        email: z.string().email(),
        firstMonthBps: z.number().int().min(0).max(10000),
        recurringBps: z.number().int().min(0).max(10000),
        payoutDay: z.number().int().min(1).max(28).nullable().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAffiliateSuperAdmin(context.userId);
    return createAffiliate({
      email: data.email,
      firstMonthBps: data.firstMonthBps,
      recurringBps: data.recurringBps,
      payoutDay: data.payoutDay,
      actorId: context.userId,
      actorEmail: context.user.email ?? null,
    });
  });

export const resendAdminAffiliateInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAffiliateSuperAdmin(context.userId);
    await resendAffiliateInvite({
      id: data.id,
      actorId: context.userId,
      actorEmail: context.user.email ?? null,
    });
    return { ok: true as const };
  });

export const updateAdminAffiliateRates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        firstMonthBps: z.number().int().min(0).max(10000),
        recurringBps: z.number().int().min(0).max(10000),
        payoutDay: z.number().int().min(1).max(28).nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAffiliateSuperAdmin(context.userId);
    return updateAffiliateRates({
      id: data.id,
      firstMonthBps: data.firstMonthBps,
      recurringBps: data.recurringBps,
      payoutDay: data.payoutDay,
      actorId: context.userId,
      actorEmail: context.user.email ?? null,
    });
  });

export const setAdminAffiliateStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), status: z.enum(["active", "blocked", "invited"]) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAffiliateSuperAdmin(context.userId);
    return setAffiliateStatus({
      id: data.id,
      status: data.status,
      actorId: context.userId,
      actorEmail: context.user.email ?? null,
    });
  });

export const setAdminPayoutDay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ payoutDay: z.number().int().min(1).max(28) }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAffiliateSuperAdmin(context.userId);
    const payoutDay = await setPayoutDayGlobal(
      data.payoutDay,
      context.userId,
      context.user.email ?? null,
    );
    return { payoutDay };
  });

export const bindAdminAttribution = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ email: z.string().email(), affiliateId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAffiliateSuperAdmin(context.userId);
    await bindAttributionByEmail({
      email: data.email,
      affiliateId: data.affiliateId,
      source: "manual",
      actorId: context.userId,
      actorEmail: context.user.email ?? null,
    });
    return { ok: true as const };
  });

export const listAdminPayable = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAffiliateSuperAdmin(context.userId);
    const [rows, paid] = await Promise.all([listPayableCommissions(), listPaidCommissions()]);
    return { rows, payable: rows.filter((r) => r.payable), paid };
  });

export const markAdminPaid = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ ids: z.array(z.string().uuid()).min(1), paidRef: z.string().trim().min(3).max(200) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAffiliateSuperAdmin(context.userId);
    const count = await markCommissionsPaid({
      ids: data.ids,
      paidRef: data.paidRef,
      actorId: context.userId,
      actorEmail: context.user.email ?? null,
    });
    return { count };
  });

export const claimAffiliateSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ code: z.string().optional() }).parse(input))
  .handler(async ({ data, context }) => {
    const email = context.user.email ?? "";
    await bindAffiliateUserByEmail(context.userId, email);
    if (data.code) {
      try {
        const ownerId = await resolveWorkspaceOwnerId(context.userId);
        await applyReferralCodeToOwner(ownerId, data.code);
      } catch {
        /* convite de afiliado sem workspace ainda */
      }
    }
    const aff = await loadAffiliateByUserId(context.userId);
    const needsOnboarding = Boolean(
      aff &&
        aff.status !== "blocked" &&
        !isRecebedorComplete({
          personType: aff.person_type,
          legalName: aff.legal_name,
          taxId: aff.tax_id,
          phone: aff.phone,
          pixKey: aff.pix_key,
          pixKeyType: aff.pix_key_type,
        }),
    );
    return {
      ok: true as const,
      isAffiliate: Boolean(aff && aff.status !== "blocked"),
      needsOnboarding,
    };
  });

export const getAffiliatePanel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await bindAffiliateUserByEmail(context.userId, context.user.email ?? "");
    const aff = await loadAffiliateByUserId(context.userId);
    if (!aff) throw new Error("Acesso negado");
    if (aff.status === "blocked") throw new Error("Seu acesso de afiliado está bloqueado.");
    const needsOnboarding = !isRecebedorComplete({
      personType: aff.person_type,
      legalName: aff.legal_name,
      taxId: aff.tax_id,
      phone: aff.phone,
      pixKey: aff.pix_key,
      pixKeyType: aff.pix_key_type,
    });
    if (needsOnboarding) {
      return {
        affiliate: aff,
        needsOnboarding: true as const,
        payoutDay: 10,
        nextPayout: new Date().toISOString(),
        clients: [],
        commissions: [],
        totals: { holdCents: 0, batchCents: 0, paidCents: 0 },
      };
    }
    const [clients, commissions, globalDay] = await Promise.all([
      listAffiliateClients(aff.id),
      listCommissionsForAffiliate(aff.id),
      loadPayoutDayGlobal(),
    ]);
    const payoutDay = effectivePayoutDay(aff, globalDay);
    const today = new Date();
    const nextPayout = nextPayoutOnOrAfter(today, payoutDay).toISOString();
    const holdCents = commissions.filter((c) => c.status === "hold").reduce((s, c) => s + c.commission_cents, 0);
    const dueRows = commissions.filter((c) => c.status === "due");
    const batchCents = dueRows
      .filter((c) =>
        isPayableNow(new Date(c.became_due_at ?? c.created_at), payoutDay, today),
      )
      .reduce((s, c) => s + (c.kind === "void_adjust" ? -c.commission_cents : c.commission_cents), 0);
    const paidCents = commissions
      .filter((c) => c.status === "paid")
      .reduce((s, c) => s + c.commission_cents, 0);
    return {
      affiliate: aff,
      needsOnboarding: false as const,
      payoutDay,
      nextPayout,
      clients,
      commissions,
      totals: { holdCents, batchCents, paidCents },
    };
  });

export const completeMyAffiliateOnboarding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        personType: z.enum(["pf", "pj"]),
        legalName: z.string().trim().min(2).max(120),
        taxId: z.string().trim().min(11).max(20),
        phone: z.string().trim().min(10).max(20),
        pixKey: z.string().trim().min(5).max(120),
        pixKeyType: z.string().trim().min(2).max(32),
        password: z.string().min(8).max(80).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await bindAffiliateUserByEmail(context.userId, context.user.email ?? "");
    return completeAffiliateOnboarding({
      userId: context.userId,
      personType: data.personType,
      legalName: data.legalName,
      taxId: data.taxId,
      phone: data.phone,
      pixKey: data.pixKey,
      pixKeyType: data.pixKeyType,
      password: data.password,
    });
  });

export const saveMyAffiliatePix = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ pixKey: z.string().trim().min(5).max(120), pixKeyType: z.string().trim().min(2).max(32) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    return saveAffiliatePix({
      userId: context.userId,
      pixKey: data.pixKey,
      pixKeyType: data.pixKeyType,
    });
  });

export const bindMyClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ email: z.string().email() }).parse(input))
  .handler(async ({ data, context }) => {
    const aff = await loadAffiliateByUserId(context.userId);
    if (!aff || aff.status !== "active") throw new Error("Conclua o cadastro antes de vincular clientes.");
    await bindAttributionByEmail({
      email: data.email,
      affiliateId: aff.id,
      source: "manual",
      actorId: context.userId,
      actorEmail: context.user.email ?? null,
    });
    return { ok: true as const };
  });

export const resolvePublicAffiliateReferral = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ code: z.string().min(3).max(32) }).parse(input))
  .handler(async ({ data }) => {
    const aff = await loadAffiliateByCode(data.code);
    return { ok: Boolean(aff && aff.status === "active" && aff.code) };
  });
