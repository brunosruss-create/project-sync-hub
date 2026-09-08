import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { resolveWorkspaceOwnerId } from "@/lib/workspace.server";
import {
  capabilitiesForActor,
  FULL_WORKSPACE_CAPABILITIES,
  upsellCopy,
  type WorkspaceCapabilities,
  type WorkspaceCapabilityKey,
} from "@/lib/workspace-capabilities";
import {
  capabilitiesForPlan,
  CONVERSATION_GRACE_MS,
  limitsForPlan,
  normalizeProductPlan,
  startOfMonthSaoPaulo,
  type ConversationQuotaState,
  type ProductPlanId,
} from "@/lib/workspace-plan";
import { hasPaidEntitlement, UNPAID_CAPABILITIES } from "@/lib/stripe-plan";

export type WorkspaceEntitlement = {
  plan: ProductPlanId;
  subscriptionStatus: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  firstPaidAt: string | null;
  paid: boolean;
};

export async function loadWorkspaceEntitlement(
  ownerUserId: string,
): Promise<WorkspaceEntitlement> {
  const full = await supabaseAdmin
    .from("profiles")
    .select("plan, subscription_status, stripe_customer_id, stripe_subscription_id, first_paid_at")
    .eq("id", ownerUserId)
    .maybeSingle();
  if (full.error) {
    const legacy = await supabaseAdmin
      .from("profiles")
      .select("plan")
      .eq("id", ownerUserId)
      .maybeSingle();
    return {
      plan: normalizeProductPlan((legacy.data as { plan?: unknown } | null)?.plan),
      subscriptionStatus: null,
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      firstPaidAt: null,
      paid: true,
    };
  }
  const row = full.data as {
    plan?: unknown;
    subscription_status?: string | null;
    stripe_customer_id?: string | null;
    stripe_subscription_id?: string | null;
    first_paid_at?: string | null;
  } | null;
  const subscriptionStatus = row?.subscription_status ?? null;
  return {
    plan: normalizeProductPlan(row?.plan),
    subscriptionStatus,
    stripeCustomerId: row?.stripe_customer_id ?? null,
    stripeSubscriptionId: row?.stripe_subscription_id ?? null,
    firstPaidAt: row?.first_paid_at ?? null,
    paid: hasPaidEntitlement(subscriptionStatus),
  };
}

export async function loadWorkspacePlan(ownerUserId: string): Promise<ProductPlanId> {
  return (await loadWorkspaceEntitlement(ownerUserId)).plan;
}

export async function loadWorkspaceCapabilities(
  ownerUserId: string,
): Promise<WorkspaceCapabilities> {
  if (await isSuperAdminUser(ownerUserId)) return FULL_WORKSPACE_CAPABILITIES;
  const e = await loadWorkspaceEntitlement(ownerUserId);
  return e.paid ? capabilitiesForPlan(e.plan) : UNPAID_CAPABILITIES;
}

export async function isSuperAdminUser(userId: string): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "super_admin")
    .maybeSingle();
  return Boolean(data);
}

export async function loadCapabilitiesForActor(
  actorUserId: string,
  ownerUserId: string,
): Promise<WorkspaceCapabilities> {
  return capabilitiesForActor(
    await isSuperAdminUser(actorUserId),
    await loadWorkspaceCapabilities(ownerUserId),
  );
}

export async function assertWorkspaceCapability(
  userId: string,
  key: WorkspaceCapabilityKey,
  message?: string,
): Promise<string> {
  const ownerId = await resolveWorkspaceOwnerId(userId);
  const caps = await loadCapabilitiesForActor(userId, ownerId);
  if (!caps[key]) throw new Error(message ?? upsellCopy(key));
  return ownerId;
}

export async function assertExclusiveWhatsApp(
  ownerId: string,
  kind: "qr" | "cloud",
): Promise<void> {
  if (kind === "qr") {
    const { data } = await supabaseAdmin
      .from("zernio_accounts")
      .select("id")
      .eq("owner_user_id", ownerId)
      .eq("platform", "whatsapp")
      .eq("status", "connected")
      .maybeSingle();
    if (data) {
      throw new Error("Este workspace já tem WhatsApp Oficial. Só vale 1 número — desconecte o Oficial para usar QR.");
    }
    return;
  }

  const { data } = await supabaseAdmin
    .from("whatsapp_instances")
    .select("id")
    .eq("owner_user_id", ownerId)
    .eq("status", "connected")
    .maybeSingle();
  if (data) {
    throw new Error("Este workspace já tem WhatsApp por QR. Só vale 1 número — desconecte o QR para usar o Oficial.");
  }
}

export async function countActiveSeats(ownerId: string): Promise<number> {
  const { count } = await supabaseAdmin
    .from("workspace_members")
    .select("id", { count: "exact", head: true })
    .eq("workspace_owner_id", ownerId)
    .eq("active", true);
  return count ?? 0;
}

export async function assertSeatAvailable(ownerId: string, actorUserId?: string): Promise<void> {
  if (await isSuperAdminUser(ownerId)) return;
  if (actorUserId && (await isSuperAdminUser(actorUserId))) return;
  const e = await loadWorkspaceEntitlement(ownerId);
  if (!e.paid) {
    throw new Error("Assine um plano para convidar pessoas.");
  }
  const plan = e.plan;
  const { maxSeats } = limitsForPlan(plan);
  const used = await countActiveSeats(ownerId);
  if (used >= maxSeats) {
    throw new Error(
      `O plano ${plan === "comecar" ? "Começar" : plan === "recepcao" ? "Recepção" : "Operação"} permite ${maxSeats} pessoas. Peça o upgrade para convidar mais.`,
    );
  }
}

export async function countMonthlyConversations(ownerId: string): Promise<number> {
  const from = startOfMonthSaoPaulo().toISOString();
  const { data, error } = await supabaseAdmin.rpc("count_monthly_conversations", {
    p_owner: ownerId,
    p_from: from,
  });
  if (!error && typeof data === "number") return data;

  const { data: rows } = await supabaseAdmin
    .from("messages")
    .select("contact_id")
    .eq("owner_user_id", ownerId)
    .eq("direction", "inbound")
    .eq("is_internal", false)
    .gte("created_at", from);
  return new Set((rows ?? []).map((r: { contact_id?: string }) => r.contact_id).filter(Boolean)).size;
}

export async function syncConversationQuota(ownerId: string): Promise<ConversationQuotaState> {
  const plan = await loadWorkspacePlan(ownerId);
  const { maxConversationsMonth } = limitsForPlan(plan);
  const used = await countMonthlyConversations(ownerId);

  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("conversation_quota_exceeded_at")
    .eq("id", ownerId)
    .maybeSingle();
  let exceededAt = (profile as { conversation_quota_exceeded_at?: string | null } | null)
    ?.conversation_quota_exceeded_at ?? null;

  if (used < maxConversationsMonth) {
    if (exceededAt) {
      await supabaseAdmin
        .from("profiles")
        .update({ conversation_quota_exceeded_at: null })
        .eq("id", ownerId);
      exceededAt = null;
    }
    return {
      used,
      limit: maxConversationsMonth,
      exceededAt: null,
      graceEndsAt: null,
      inGrace: false,
      aiBlocked: false,
    };
  }

  if (!exceededAt) {
    const now = new Date().toISOString();
    await supabaseAdmin
      .from("profiles")
      .update({ conversation_quota_exceeded_at: now })
      .eq("id", ownerId);
    exceededAt = now;
  }

  const graceEnds = new Date(new Date(exceededAt).getTime() + CONVERSATION_GRACE_MS);
  const inGrace = Date.now() < graceEnds.getTime();
  return {
    used,
    limit: maxConversationsMonth,
    exceededAt,
    graceEndsAt: graceEnds.toISOString(),
    inGrace,
    aiBlocked: !inGrace,
  };
}

export async function shouldRunAi(ownerId: string): Promise<boolean> {
  if (await isSuperAdminUser(ownerId)) return true;
  const e = await loadWorkspaceEntitlement(ownerId);
  if (!e.paid) return false;
  const state = await syncConversationQuota(ownerId);
  return !state.aiBlocked;
}
