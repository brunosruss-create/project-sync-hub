import { supabaseAdmin } from "@/integrations/supabase/client.server";

/** Recusa accountId que não esteja gravado neste workspace. */
export async function requireSocialAccountOfWorkspace(
  ownerUserId: string,
  accountId: string,
): Promise<{ id: string; account_id: string; platform: string; status: string }> {
  const { data } = await supabaseAdmin
    .from("social_account_connections")
    .select("id,account_id,platform,status")
    .eq("owner_user_id", ownerUserId)
    .eq("account_id", accountId)
    .maybeSingle();
  if (!data?.account_id) throw new Error("Conta não pertence a este workspace.");
  return data as any;
}

export async function requireZernioInboxAccountOfWorkspace(
  ownerUserId: string,
  accountId: string,
): Promise<{ id: string; account_id: string; platform: string; status: string }> {
  const { data } = await supabaseAdmin
    .from("zernio_accounts")
    .select("id,account_id,platform,status")
    .eq("owner_user_id", ownerUserId)
    .eq("account_id", accountId)
    .maybeSingle();
  if (!data?.account_id) throw new Error("Conta não pertence a este workspace.");
  return data as any;
}

export async function getConnectedSocialAccount(
  ownerUserId: string,
  platform: "instagram" | "facebook" | "youtube" | "tiktok",
) {
  const { data } = await supabaseAdmin
    .from("social_account_connections")
    .select("id,account_id,account_name,status,platform")
    .eq("owner_user_id", ownerUserId)
    .eq("platform", platform)
    .eq("status", "connected")
    .not("account_id", "is", null)
    .maybeSingle();
  return data as {
    id: string;
    account_id: string;
    account_name: string | null;
    status: string;
    platform: string;
  } | null;
}

export async function getConnectedInstagramSocialAccount(ownerUserId: string) {
  return getConnectedSocialAccount(ownerUserId, "instagram");
}

export async function listWorkspaceSocialAccountIds(ownerUserId: string): Promise<string[]> {
  const { data } = await supabaseAdmin
    .from("social_account_connections")
    .select("account_id")
    .eq("owner_user_id", ownerUserId)
    .eq("status", "connected")
    .not("account_id", "is", null);
  return (data ?? []).map((r: any) => r.account_id as string).filter(Boolean);
}

export async function listWorkspaceInboxAccountIds(ownerUserId: string): Promise<string[]> {
  const { data } = await supabaseAdmin
    .from("zernio_accounts")
    .select("account_id")
    .eq("owner_user_id", ownerUserId)
    .eq("status", "connected")
    .not("account_id", "is", null);
  return (data ?? []).map((r: any) => r.account_id as string).filter(Boolean);
}
