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

/** Só conta account_id de linha ainda `connected`. Desconectado com id
 *  leftover não segura a cobrança na Zernio nem bloqueia o prune remoto. */
export function accountIdsInUse(
  chat: Array<{ account_id?: string | null; status?: string | null }>,
  social: Array<{ account_id?: string | null; status?: string | null }>,
): Set<string> {
  const ids = new Set<string>();
  for (const row of [...chat, ...social]) {
    if (row.status !== "connected") continue;
    const id = row.account_id;
    if (typeof id === "string" && id.length > 0) ids.add(id);
  }
  return ids;
}

export async function activeAccountIdsForWorkspace(ownerUserId: string): Promise<Set<string>> {
  const [{ data: chat }, { data: social }] = await Promise.all([
    supabaseAdmin
      .from("zernio_accounts")
      .select("account_id,status")
      .eq("owner_user_id", ownerUserId)
      .eq("status", "connected"),
    supabaseAdmin
      .from("social_account_connections")
      .select("account_id,status")
      .eq("owner_user_id", ownerUserId)
      .eq("status", "connected"),
  ]);
  return accountIdsInUse(
    (chat ?? []) as Array<{ account_id?: string | null; status?: string | null }>,
    (social ?? []) as Array<{ account_id?: string | null; status?: string | null }>,
  );
}

/** Janela após um "Conectar" em que a reconciliação NÃO apaga órfãs — cobre a
 *  corrida entre a Zernio criar a conta e o callback OAuth gravar aqui. */
export const CONNECT_GRACE_MS = 15 * 60 * 1000;

export function isConnectPending(
  pendingAt: string | number | Date | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!pendingAt) return false;
  const ms = pendingAt instanceof Date ? pendingAt.getTime() : new Date(pendingAt).getTime();
  if (!Number.isFinite(ms)) return false;
  return nowMs - ms < CONNECT_GRACE_MS;
}

/** Marca que este workspace acabou de iniciar um Conectar (OAuth). */
export async function markChannelConnectPending(ownerUserId: string): Promise<void> {
  await supabaseAdmin
    .from("profiles")
    .update({ channel_connect_pending_at: new Date().toISOString() })
    .eq("id", ownerUserId);
}

/** True se há um Conectar recente — a reconciliação deve adiar o prune. */
export async function hasPendingChannelConnect(ownerUserId: string): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("channel_connect_pending_at")
    .eq("id", ownerUserId)
    .maybeSingle();
  return isConnectPending(
    (data as { channel_connect_pending_at?: string | null } | null)?.channel_connect_pending_at,
  );
}

export function isZernioGoneError(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e ?? "");
  return /404|not found|already (deleted|disconnected)|does not exist|não encontr/i.test(msg);
}

/** Hard delete na Zernio. 404 / já apagada conta como sucesso. Outro erro propaga. */
export async function removeZernioAccountRemote(accountId: string): Promise<void> {
  try {
    await zernioPublishing.disconnectAccount(accountId);
  } catch (e) {
    if (isZernioGoneError(e)) return;
    try {
      await zernio.deleteAccount(accountId);
    } catch (e2) {
      if (isZernioGoneError(e2)) return;
      throw e2 instanceof Error ? e2 : new Error(String(e2));
    }
  }
}

/** Apaga na Zernio e solta inbox + publicação locais deste account_id. */
export async function disconnectZernioAccountEverywhere(
  ownerUserId: string,
  accountId: string,
): Promise<void> {
  await removeZernioAccountRemote(accountId);
  const now = new Date().toISOString();
  await supabaseAdmin
    .from("zernio_accounts")
    .update({ status: "disconnected", account_id: null })
    .eq("owner_user_id", ownerUserId)
    .eq("account_id", accountId);
  await supabaseAdmin
    .from("social_account_connections")
    .update({ status: "disconnected", account_id: null, updated_at: now })
    .eq("owner_user_id", ownerUserId)
    .eq("account_id", accountId);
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
        await removeZernioAccountRemote(socialId);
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
  const inUse = await activeAccountIdsForWorkspace(ownerUserId);
  if (inUse.has(accountId)) return;
  await removeZernioAccountRemote(accountId);
}

/**
 * Solta TODAS as contas Zernio do workspace (WhatsApp Oficial, Instagram,
 * Facebook) para parar a cobrança por dia conectado da Zernio. Usado quando o
 * workspace perde o direito (cancelou / não pagou). Best-effort e idempotente:
 * só age no que ainda está conectado. NÃO toca Evolution/QR (não custa Zernio).
 *
 * Hard delete remoto primeiro (para a Zernio parar o relógio) e depois
 * marca chat e publicação como desconectados localmente.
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

  // Remoto primeiro: se a Zernio recusar, o job/retry ainda vê as linhas
  // conectadas e tenta de novo. 404 = já saiu, segue.
  for (const accountId of accountIds) {
    await removeZernioAccountRemote(accountId);
  }

  const now = new Date().toISOString();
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

  return { disconnected: accountIds.size };
}

export { isMeta };
