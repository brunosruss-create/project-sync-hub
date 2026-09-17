import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { classifyBroadcastWorkspace, type BroadcastOfficialChannel, type BroadcastWorkspaceState } from "@/lib/broadcast-logic";
import { isSuperAdminUser } from "@/lib/workspace-capabilities.server";
import { resolveWorkspaceOwnerId } from "@/lib/workspace.server";

export async function assertBroadcastManager(userId: string): Promise<void> {
  if (await isSuperAdminUser(userId)) return;
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "manager")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Apenas gestores podem usar o envio em massa.");
}

export async function loadBroadcastWorkspaceState(userId: string): Promise<BroadcastWorkspaceState> {
  await assertBroadcastManager(userId);
  const ownerId = await resolveWorkspaceOwnerId(userId);

  const [{ data: accounts, error: accErr }, { data: evo, error: evoErr }] = await Promise.all([
    supabaseAdmin
      .from("zernio_accounts")
      .select("id,platform,account_id,username,display_name,status")
      .eq("owner_user_id", ownerId)
      .eq("status", "connected")
      .not("account_id", "is", null),
    supabaseAdmin
      .from("whatsapp_instances")
      .select("phone_number,profile_name,status")
      .eq("owner_user_id", ownerId)
      .eq("status", "connected")
      .maybeSingle(),
  ]);
  if (accErr) throw new Error(accErr.message);
  if (evoErr) throw new Error(evoErr.message);

  const officialChannels = ((accounts ?? []) as BroadcastOfficialChannel[]).filter(
    (c) => typeof c.account_id === "string" && c.account_id.length > 0,
  );

  return classifyBroadcastWorkspace({
    officialChannels,
    evolutionConnected: Boolean(evo),
    evolutionPhone: (evo as { phone_number?: string | null } | null)?.phone_number ?? null,
    evolutionProfileName: (evo as { profile_name?: string | null } | null)?.profile_name ?? null,
  });
}

export async function requireOfficialWhatsAppForBroadcast(
  userId: string,
): Promise<{ ownerId: string; accountId: string }> {
  await assertBroadcastManager(userId);
  const ownerId = await resolveWorkspaceOwnerId(userId);
  const { data } = await supabaseAdmin
    .from("zernio_accounts")
    .select("account_id,status")
    .eq("owner_user_id", ownerId)
    .eq("platform", "whatsapp")
    .eq("status", "connected")
    .not("account_id", "is", null)
    .maybeSingle();
  if (!data?.account_id) {
    throw new Error("Conecte o WhatsApp oficial em Integrações para usar envio em massa.");
  }
  return { ownerId, accountId: data.account_id as string };
}
