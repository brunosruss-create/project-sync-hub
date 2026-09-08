import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { zernio } from "@/lib/zernio.server";
import { zernioPublishing } from "@/lib/zernio-publishing.server";

const META_PLATFORMS = ["instagram", "facebook"] as const;
export type MetaSocialPlatform = (typeof META_PLATFORMS)[number];

function isMeta(p: string): p is MetaSocialPlatform {
  return p === "instagram" || p === "facebook";
}

/** Espelha Instagram/Facebook entre chat (zernio_accounts) e publicação. */
export async function upsertPairedMetaConnection(params: {
  ownerUserId: string;
  platform: MetaSocialPlatform;
  accountId: string;
  username?: string | null;
  profileId: string;
}): Promise<void> {
  const { ownerUserId, platform, accountId, username, profileId } = params;
  const now = new Date().toISOString();

  const { data: chat } = await supabaseAdmin
    .from("zernio_accounts")
    .select("id")
    .eq("owner_user_id", ownerUserId)
    .eq("platform", platform)
    .maybeSingle();

  const chatPatch = {
    account_id: accountId,
    username: username ?? null,
    display_name: username ?? null,
    status: "connected",
    connected_at: now,
    zernio_profile_id: profileId,
  };

  if (chat?.id) {
    await supabaseAdmin.from("zernio_accounts").update(chatPatch).eq("id", chat.id);
  } else {
    await supabaseAdmin.from("zernio_accounts").insert({
      owner_user_id: ownerUserId,
      platform,
      ...chatPatch,
    });
  }

  const { data: social } = await supabaseAdmin
    .from("social_account_connections")
    .select("id")
    .eq("owner_user_id", ownerUserId)
    .eq("platform", platform)
    .maybeSingle();

  const socialPatch = {
    account_id: accountId,
    account_name: username ?? null,
    status: "connected",
    connected_at: now,
    updated_at: now,
    zernio_profile_id: profileId,
  };

  if (social?.id) {
    await supabaseAdmin.from("social_account_connections").update(socialPatch).eq("id", social.id);
  } else {
    await supabaseAdmin.from("social_account_connections").insert({
      owner_user_id: ownerUserId,
      platform,
      ...socialPatch,
    });
  }
}

export async function activeAccountIdsForWorkspace(ownerUserId: string): Promise<Set<string>> {
  const ids = new Set<string>();
  const [{ data: chat }, { data: social }] = await Promise.all([
    supabaseAdmin.from("zernio_accounts").select("account_id").eq("owner_user_id", ownerUserId),
    supabaseAdmin.from("social_account_connections").select("account_id").eq("owner_user_id", ownerUserId),
  ]);
  for (const row of [...(chat ?? []), ...(social ?? [])]) {
    const id = (row as any)?.account_id;
    if (typeof id === "string" && id.length > 0) ids.add(id);
  }
  return ids;
}

/**
 * Se chat e publicação tiverem Instagram/Facebook distintos, mantém o da
 * mensageria, desconecta o órfão na Zernio e aponta social para o mesmo id.
 */
export async function reconcileDuplicateMetaAccounts(ownerUserId: string): Promise<void> {
  for (const platform of META_PLATFORMS) {
    const { data: chat } = await supabaseAdmin
      .from("zernio_accounts")
      .select("account_id,status")
      .eq("owner_user_id", ownerUserId)
      .eq("platform", platform)
      .maybeSingle();
    const { data: social } = await supabaseAdmin
      .from("social_account_connections")
      .select("id,account_id,status")
      .eq("owner_user_id", ownerUserId)
      .eq("platform", platform)
      .maybeSingle();

    const chatId =
      chat?.status === "connected" && typeof chat.account_id === "string" ? chat.account_id : null;
    const socialId =
      social?.status === "connected" && typeof social.account_id === "string"
        ? social.account_id
        : null;

    if (chatId && socialId && chatId !== socialId) {
      try {
        await zernio.deleteAccount(socialId);
      } catch (e: any) {
        console.warn("[zernio sync] delete duplicata:", e?.message ?? e);
      }
      await supabaseAdmin
        .from("social_account_connections")
        .update({
          account_id: chatId,
          status: "connected",
          updated_at: new Date().toISOString(),
        })
        .eq("id", social!.id);
    } else if (chatId && (!social || social.status !== "connected")) {
      const { data: profile } = await supabaseAdmin
        .from("zernio_accounts")
        .select("zernio_profile_id,username")
        .eq("owner_user_id", ownerUserId)
        .eq("platform", platform)
        .maybeSingle();
      await upsertPairedMetaConnection({
        ownerUserId,
        platform,
        accountId: chatId,
        username: (profile as any)?.username ?? null,
        profileId: (profile as any)?.zernio_profile_id ?? "",
      });
    } else if (socialId && (!chat || chat.status !== "connected")) {
      const { data: profile } = await supabaseAdmin
        .from("social_account_connections")
        .select("zernio_profile_id,account_name")
        .eq("id", social!.id)
        .maybeSingle();
      await upsertPairedMetaConnection({
        ownerUserId,
        platform,
        accountId: socialId,
        username: (profile as any)?.account_name ?? null,
        profileId: (profile as any)?.zernio_profile_id ?? "",
      });
    }
  }
}

/** Só apaga na Zernio se nem chat nem publicação ainda usam este account_id. */
export async function deleteRemoteIfUnused(ownerUserId: string, accountId: string): Promise<void> {
  const [{ data: chat }, { data: social }] = await Promise.all([
    supabaseAdmin
      .from("zernio_accounts")
      .select("id")
      .eq("owner_user_id", ownerUserId)
      .eq("account_id", accountId)
      .eq("status", "connected")
      .maybeSingle(),
    supabaseAdmin
      .from("social_account_connections")
      .select("id")
      .eq("owner_user_id", ownerUserId)
      .eq("account_id", accountId)
      .eq("status", "connected")
      .maybeSingle(),
  ]);
  if (chat?.id || social?.id) return;
  try {
    await zernioPublishing.disconnectAccount(accountId);
  } catch (e: any) {
    try {
      await zernio.deleteAccount(accountId);
    } catch (e2: any) {
      console.error("[zernio sync] delete remoto falhou:", e2?.message ?? e?.message ?? e2);
    }
  }
}

/**
 * Solta TODAS as contas Zernio do workspace (WhatsApp Oficial, Instagram,
 * Facebook) para parar a cobrança por dia conectado da Zernio. Usado quando o
 * workspace perde o direito (cancelou / não pagou). Best-effort e idempotente:
 * só age no que ainda está conectado. NÃO toca Evolution/QR (não custa Zernio).
 *
 * Marca chat e publicação como desconectados localmente e depois faz o hard
 * delete remoto de cada account_id que ninguém mais usa (reusa
 * deleteRemoteIfUnused, que confere os dois lados antes de apagar).
 */
export async function disconnectAllZernioForWorkspace(
  ownerUserId: string,
): Promise<{ disconnected: number }> {
  const { data: chatRows } = await supabaseAdmin
    .from("zernio_accounts")
    .select("id,account_id")
    .eq("owner_user_id", ownerUserId)
    .eq("status", "connected");

  const { data: socialRows } = await supabaseAdmin
    .from("social_account_connections")
    .select("id,account_id")
    .eq("owner_user_id", ownerUserId)
    .eq("status", "connected");

  const accountIds = new Set<string>();
  for (const row of [...(chatRows ?? []), ...(socialRows ?? [])]) {
    const id = (row as any)?.account_id;
    if (typeof id === "string" && id.length > 0) accountIds.add(id);
  }

  const now = new Date().toISOString();
  // Solta os dois lados localmente antes do delete remoto, senão
  // deleteRemoteIfUnused acha que o account_id ainda está em uso e não apaga.
  await supabaseAdmin
    .from("zernio_accounts")
    .update({ status: "disconnected", account_id: null })
    .eq("owner_user_id", ownerUserId)
    .eq("status", "connected");
  await supabaseAdmin
    .from("social_account_connections")
    .update({ status: "disconnected", account_id: null, updated_at: now })
    .eq("owner_user_id", ownerUserId)
    .eq("status", "connected");

  for (const accountId of accountIds) {
    await deleteRemoteIfUnused(ownerUserId, accountId);
  }

  return { disconnected: accountIds.size };
}

export { isMeta };
