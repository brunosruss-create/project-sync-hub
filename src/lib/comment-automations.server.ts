import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { zernioPublishing, getSocialProfileId } from "@/lib/zernio-publishing.server";
import { getConnectedSocialAccount } from "@/lib/zernio-tenant.server";

export async function activateCommentAutomationRow(rowId: string): Promise<void> {
  const { data: row, error } = await supabaseAdmin
    .from("social_comment_automations")
    .select("*")
    .eq("id", rowId)
    .maybeSingle();
  if (error || !row) throw new Error("Automação não encontrada.");
  if ((row as any).status === "active" && (row as any).zernio_automation_id) return;

  const ownerUserId = (row as any).owner_user_id as string;
  const postId = ((row as any).post_id as string | null) ?? null;
  const trigger = ((row as any).trigger as string) === "story_reply" ? "story_reply" : "comment";
  const alsoMatchInDms = Boolean((row as any).also_match_in_dms) && trigger === "comment";
  const platform = ((row as any).platform as string) === "facebook" ? "facebook" : "instagram";
  let platformPostId = ((row as any).platform_post_id as string | null) ?? null;
  let zernioPostId: string | undefined;
  let targetId: string | null = (row as any).target_id ?? null;
  let connectionId: string | null = (row as any).connection_id ?? null;
  let accountId: string | null = null;

  if (postId) {
    const { data: igTarget } = await supabaseAdmin
      .from("social_post_targets")
      .select("id,platform_post_id,zernio_post_id,social_account_connection_id,status")
      .eq("post_id", postId)
      .eq("platform", platform)
      .eq("status", "published")
      .not("platform_post_id", "is", null)
      .maybeSingle();

    if (igTarget?.platform_post_id) {
      platformPostId = (igTarget as any).platform_post_id;
      zernioPostId = (igTarget as any).zernio_post_id ?? undefined;
      targetId = (igTarget as any).id;
      const { data: conn } = await supabaseAdmin
        .from("social_account_connections")
        .select("id,account_id,status")
        .eq("id", (igTarget as any).social_account_connection_id)
        .eq("owner_user_id", ownerUserId)
        .maybeSingle();
      if (!conn?.account_id || (conn as any).status !== "connected") {
        throw new Error("Conta da rede não está conectada. Ligue em Integrações.");
      }
      connectionId = (conn as any).id;
      accountId = conn.account_id as string;
    }
  }

  if (!accountId) {
    const conn = await getConnectedSocialAccount(ownerUserId, platform);
    if (!conn?.account_id) {
      throw new Error(
        platform === "facebook"
          ? "Facebook não está conectado. Ligue em Integrações."
          : "Instagram não está conectado. Ligue em Integrações.",
      );
    }
    connectionId = conn.id;
    accountId = conn.account_id;
  }

  if (!platformPostId && trigger === "comment" && postId) {
    await supabaseAdmin
      .from("social_comment_automations")
      .update({
        status: "pending",
        error_message: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", rowId);
    return;
  }

  const profileId = await getSocialProfileId(ownerUserId);
  const keyword = String((row as any).keyword ?? "").trim();
  const dmMessage = String((row as any).dm_message ?? "").trim();

  const resp = await zernioPublishing.createCommentAutomation({
    profileId,
    accountId,
    trigger,
    ...(platformPostId ? { platformPostId, postId: zernioPostId } : {}),
    name: `chatzen: ${keyword}`,
    keywords: [keyword],
    matchMode: "word",
    dmMessage,
    ...(alsoMatchInDms ? { alsoMatchInDms: true } : {}),
  });

  const remoteId = resp?.automation?.id ?? resp?.automation?._id;
  if (!remoteId) throw new Error("Não foi possível ligar a automação. Tente de novo ou abra um ticket.");

  await supabaseAdmin
    .from("social_comment_automations")
    .update({
      status: "active",
      zernio_automation_id: remoteId,
      platform_post_id: platformPostId,
      target_id: targetId,
      connection_id: connectionId,
      error_message: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", rowId);
}

export async function activatePendingForPublishedTarget(params: {
  postId: string;
  ownerUserId: string;
}): Promise<void> {
  const { data: pending } = await supabaseAdmin
    .from("social_comment_automations")
    .select("id")
    .eq("post_id", params.postId)
    .eq("owner_user_id", params.ownerUserId)
    .in("status", ["pending", "failed"]);

  for (const r of pending ?? []) {
    try {
      await activateCommentAutomationRow((r as any).id);
    } catch (e: any) {
      await supabaseAdmin
        .from("social_comment_automations")
        .update({
          status: "failed",
          error_message: e?.message ?? "Falha ao ligar automação.",
          updated_at: new Date().toISOString(),
        })
        .eq("id", (r as any).id);
    }
  }
}
