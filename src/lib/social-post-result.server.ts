import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { instagramShortcodeFromUrl } from "@/lib/instagram-permalink";

/**
 * Aplica o resultado de um post da Zernio no banco local.
 * Idempotente — webhook e reconciliação podem chamar sem duplicar.
 */
export async function applyZernioPostResult(params: {
  zernioPostId: string;
  zernioTargetId?: string | null;
  platform?: string | null;
  localTargetId?: string | null;
  status: "published" | "failed";
  platformPostId?: string | null;
  platformPostUrl?: string | null;
  publishedAt?: string | null;
  errorMessage?: string | null;
}) {
  const target = await findSocialPostTarget(params);
  if (!target) {
    console.warn("[zernio-social] target não encontrado:", {
      zernioPostId: params.zernioPostId,
      zernioTargetId: params.zernioTargetId,
      platform: params.platform,
      localTargetId: params.localTargetId,
    });
    return;
  }

  const currentStatus = (target as any).status as string;
  if (currentStatus === "published" || (currentStatus === "failed" && params.status === "failed")) {
    return;
  }

  let platformPostId = params.platformPostId ?? null;
  if (!platformPostId && params.platformPostUrl && (target as any).platform === "instagram") {
    platformPostId = instagramShortcodeFromUrl(params.platformPostUrl);
  }
  if (!platformPostId && params.platformPostUrl && /^https?:/i.test(params.platformPostUrl) === false) {
    platformPostId = params.platformPostUrl;
  }

  const update: Record<string, unknown> = {
    status: params.status,
    updated_at: new Date().toISOString(),
  };
  if (params.zernioTargetId) update.zernio_target_id = params.zernioTargetId;
  if (params.status === "published") {
    update.platform_post_id = platformPostId;
    update.published_at = params.publishedAt ?? new Date().toISOString();
    update.error_message = null;
  } else {
    update.error_message = params.errorMessage ?? "Falha reportada pela rede social.";
  }
  await supabaseAdmin
    .from("social_post_targets")
    .update(update)
    .eq("id", (target as any).id);

  const { data: latestAttempt } = await supabaseAdmin
    .from("social_publish_attempts")
    .select("id")
    .eq("post_target_id", (target as any).id)
    .order("attempt_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latestAttempt) {
    await supabaseAdmin
      .from("social_publish_attempts")
      .update({
        result: params.status === "published" ? "success" : "failure",
        error_message: params.status === "failed" ? params.errorMessage : null,
        finished_at: new Date().toISOString(),
      })
      .eq("id", (latestAttempt as any).id);
  }

  const postId = (target as any).post_id;
  const { data: allTargets } = await supabaseAdmin
    .from("social_post_targets")
    .select("status")
    .eq("post_id", postId);
  const statuses = (allTargets ?? []).map((t: any) => t.status as string);
  let postStatus = "draft";
  if (statuses.every((s) => s === "published")) postStatus = "published";
  else if (statuses.every((s) => s === "failed")) postStatus = "failed";
  else if (statuses.some((s) => s === "published") && statuses.some((s) => s === "failed"))
    postStatus = "partially_published";
  else if (statuses.some((s) => s === "scheduled")) postStatus = "scheduled";
  else if (statuses.some((s) => s === "publishing")) postStatus = "publishing";

  await supabaseAdmin
    .from("social_posts")
    .update({ status: postStatus, updated_at: new Date().toISOString() })
    .eq("id", postId);

  if (params.status === "published" && platformPostId) {
    try {
      const { activatePendingForPublishedTarget } = await import(
        "@/lib/comment-automations.server"
      );
      await activatePendingForPublishedTarget({
        postId,
        ownerUserId: (target as any).owner_user_id,
      });
    } catch (e: any) {
      console.warn("[zernio-social] comment-to-DM:", e?.message ?? e);
    }
  }
}

async function findSocialPostTarget(params: {
  zernioPostId: string;
  zernioTargetId?: string | null;
  platform?: string | null;
  localTargetId?: string | null;
}) {
  const cols = "id,status,post_id,owner_user_id,platform";

  if (params.localTargetId) {
    const { data } = await supabaseAdmin
      .from("social_post_targets")
      .select(cols)
      .eq("id", params.localTargetId)
      .maybeSingle();
    if (data) return data;
  }

  if (params.zernioPostId && params.platform) {
    const { data } = await supabaseAdmin
      .from("social_post_targets")
      .select(cols)
      .eq("zernio_post_id", params.zernioPostId)
      .eq("platform", params.platform)
      .maybeSingle();
    if (data) return data;
  }

  if (params.zernioPostId && params.zernioTargetId) {
    const { data } = await supabaseAdmin
      .from("social_post_targets")
      .select(cols)
      .eq("zernio_post_id", params.zernioPostId)
      .eq("zernio_target_id", params.zernioTargetId)
      .limit(2);
    if (data?.length === 1) return data[0];
  }

  return null;
}
