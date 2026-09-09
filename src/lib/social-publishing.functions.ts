// Server functions do módulo de publicação em redes sociais.
// 100% isolado do módulo de mensageria — tabelas, profiles e contas próprias.

import { createServerFn } from "@tanstack/react-start";
import { getRequest, getRequestHost } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  zernioPublishing,
  getSocialProfileId,
  SOCIAL_PROFILE_PREFIX,
  type SocialPlatform,
  type ZernioCreatePostBody,
} from "@/lib/zernio-publishing.server";
import { validatePostTarget, resolveTargetMedia, zernioPlatformSpecificData, type PostTargetInput, type PostType } from "@/lib/social-post-validation";
import { assertWorkspaceCapability } from "@/lib/workspace-capabilities.server";
import {
  upsertPairedMetaConnection,
  reconcileDuplicateMetaAccounts,
  disconnectZernioAccountEverywhere,
  removeZernioAccountRemote,
  activeAccountIdsForWorkspace,
  markChannelConnectPending,
  hasPendingChannelConnect,
  isMeta,
} from "@/lib/zernio-account-sync.server";
import {
  interpretZernioPlatform,
  matchZernioPlatform,
  unwrapZernioPost,
  zernioPlatformRowId,
} from "@/lib/zernio-post-shape";
import { socialEditPolicy } from "@/lib/social-edit-policy";
import { requireSocialAccountOfWorkspace } from "@/lib/zernio-tenant.server";

// URL pública do app para montar o redirect do OAuth. Mesma lógica usada por
// zernio.functions.ts e evolution.functions.ts — nunca hardcode outro projeto.
function isPublicHost(host: string | null | undefined): host is string {
  if (!host) return false;
  return !/^(localhost|127\.|0\.0\.0\.0|::1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(host);
}
function publicBaseUrl(): string {
  const fromEnv =
    process.env.PUBLIC_APP_URL || process.env.APP_PUBLIC_URL || process.env.VITE_PUBLIC_APP_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  try {
    const req = getRequest();
    const fwdHost = req.headers.get("x-forwarded-host");
    const fwdProto = req.headers.get("x-forwarded-proto") ?? "https";
    if (isPublicHost(fwdHost)) return `${fwdProto}://${fwdHost}`;
    const host = getRequestHost();
    if (isPublicHost(host)) return `https://${host}`;
  } catch {}
  return "";
}

// ============================================================
// Task 4: OAuth — Connect, list, disconnect
// ============================================================

const ConnectSchema = z.object({
  platform: z.enum(["facebook", "instagram", "tiktok", "youtube"]),
});

/** Inicia o fluxo OAuth de conexão de uma conta social para publicação. */
export const getSocialConnectUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ConnectSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    const profileId = await getSocialProfileId(context.userId);

    // Blinda a corrida do OAuth (ver markChannelConnectPending).
    await markChannelConnectPending(context.userId);

    if (isMeta(data.platform)) {
      const { data: chat } = await supabaseAdmin
        .from("zernio_accounts")
        .select("account_id,username,status")
        .eq("owner_user_id", context.userId)
        .eq("platform", data.platform)
        .maybeSingle();
      if (chat?.status === "connected" && chat.account_id) {
        await upsertPairedMetaConnection({
          ownerUserId: context.userId,
          platform: data.platform,
          accountId: chat.account_id as string,
          username: (chat as any).username ?? null,
          profileId,
        });
        return { alreadyConnected: true as const };
      }
    }

    const base = publicBaseUrl();
    if (!base) {
      throw new Error(
        "URL pública do app não detectada. Defina o secret PUBLIC_APP_URL (Vercel).",
      );
    }
    const redirectUrl = `${base}/social/callback`;
    const result = await zernioPublishing.getConnectUrl(
      data.platform as SocialPlatform,
      profileId,
      redirectUrl,
    );
    return { authUrl: result.authUrl };
  });

/** Lista as contas sociais conectadas do workspace (para publicação).
 *  Antes de responder, roda uma reconciliação silenciosa: qualquer conta que
 *  esteja pendurada só no lado da Zernio (sem registro local) é hard-deletada
 *  lá pra não ocupar slot do plano. É best-effort — falha não afeta a listagem.
 *  Detalhes internos ficam fora de qualquer texto/nome visível pro cliente.
 */
export const listSocialAccounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Reconciliação silenciosa — encapsulada em try/catch pra não poluir a UI.
    try {
      await reconcileDuplicateMetaAccounts(context.userId);
      await reconcileOrphanSocialAccountsInternal(context.userId);
    } catch (e: any) {
      console.warn("[social accounts] reconciliação silenciosa falhou:", e?.message ?? e);
    }

    const { data, error } = await supabaseAdmin
      .from("social_account_connections")
      .select("id,platform,account_id,account_name,status,connected_at")
      .eq("owner_user_id", context.userId)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return { accounts: data ?? [] };
  });

const DisconnectSchema = z.object({ connectionId: z.string().uuid() });

/** Desconecta uma conta social: hard delete na Zernio (para o relógio)
 *  e zera account_id local. Se a Zernio recusar (exceto 404), a UI vê o erro
 *  e a linha local permanece para retry.
 */
export const disconnectSocialAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => DisconnectSchema.parse(input))
  .handler(async ({ data, context }) => {
    // 1) Lê o account_id remoto antes de zerar localmente.
    const { data: row } = await supabaseAdmin
      .from("social_account_connections")
      .select("account_id")
      .eq("id", data.connectionId)
      .eq("owner_user_id", context.userId)
      .maybeSingle();

    if (row?.account_id) {
      await disconnectZernioAccountEverywhere(context.userId, row.account_id as string);
    }

    const { error } = await supabaseAdmin
      .from("social_account_connections")
      .update({
        status: "disconnected",
        account_id: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.connectionId)
      .eq("owner_user_id", context.userId);
    if (error) throw new Error(error.message);

    return { ok: true };
  });

export const listYoutubePlaylists = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ accountId: z.string().min(1) }).parse(input))
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    await requireSocialAccountOfWorkspace(context.userId, data.accountId);
    const raw = await zernioPublishing.listYouTubePlaylists(data.accountId);
    const playlists = Array.isArray(raw?.playlists)
      ? raw.playlists
      : Array.isArray(raw?.items)
        ? raw.items
        : Array.isArray(raw)
          ? raw
          : [];
    return { playlists };
  });

/**
 * Callback de OAuth bem-sucedido: grava a conexão na tabela.
 * Chamado pelo route handler de callback após extrair params da URL.
 *
 * Isolamento multi-tenant: o profileId do callback é validado contra o profile
 * calculado a partir do userId autenticado. Se não bater, rejeita — assim
 * ninguém consegue "sequestrar" uma account de outro workspace mesmo que
 * consiga fazer um usuário logado abrir uma URL de callback forjada.
 */
export const completeSocialConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        platform: z.enum(["facebook", "instagram", "tiktok", "youtube"]),
        accountId: z.string().min(1),
        username: z.string().optional().nullable(),
        profileId: z.string().min(1),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    // Valida que o profileId do callback bate com o profile deste workspace.
    // getSocialProfileId é estável para o mesmo workspace ao longo do tempo
    // (busca linha existente ou reusa profile pelo nome canônico).
    const expectedProfileId = await getSocialProfileId(context.userId);
    const allowedIds = await collectWorkspaceProfileIds(context.userId);
    if (data.profileId !== expectedProfileId && !allowedIds.has(data.profileId)) {
      throw new Error(
        "Conexão rejeitada: o retorno do OAuth não pertence a este workspace.",
      );
    }

    if (isMeta(data.platform)) {
      await upsertPairedMetaConnection({
        ownerUserId: context.userId,
        platform: data.platform,
        accountId: data.accountId,
        username: data.username ?? null,
        profileId: expectedProfileId,
      });
      return { ok: true };
    }

    // Upsert: se reconectar uma conta que já existia (ex: token expirado), atualiza.
    const { data: existing } = await supabaseAdmin
      .from("social_account_connections")
      .select("id")
      .eq("owner_user_id", context.userId)
      .eq("platform", data.platform)
      .eq("account_id", data.accountId)
      .maybeSingle();

    if (existing?.id) {
      await supabaseAdmin
        .from("social_account_connections")
        .update({
          status: "connected",
          account_name: data.username ?? null,
          connected_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          zernio_profile_id: expectedProfileId,
        })
        .eq("id", existing.id);
    } else {
      await supabaseAdmin.from("social_account_connections").insert({
        owner_user_id: context.userId,
        platform: data.platform,
        zernio_profile_id: expectedProfileId,
        account_id: data.accountId,
        account_name: data.username ?? null,
        status: "connected",
        connected_at: new Date().toISOString(),
      });
    }
    return { ok: true };
  });

// ============================================================
// Task 5: CRUD de rascunhos
// ============================================================

/** Cria um post em rascunho. */
export const createSocialDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ baseText: z.string().max(50000).optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    const { data: post, error } = await supabaseAdmin
      .from("social_posts")
      .insert({
        owner_user_id: context.userId,
        created_by: context.userId,
        base_text: data.baseText ?? "",
        status: "draft",
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: post.id as string };
  });

const UpdatePostSchema = z.object({
  postId: z.string().uuid(),
  baseText: z.string().max(50000).optional(),
});

/** Atualiza texto base de um post em rascunho. */
export const updateSocialPost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => UpdatePostSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (data.baseText !== undefined) update.base_text = data.baseText;
    const { error } = await supabaseAdmin
      .from("social_posts")
      .update(update)
      .eq("id", data.postId)
      .eq("owner_user_id", context.userId)
      .in("status", ["draft", "scheduled"]);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const AddTargetSchema = z.object({
  postId: z.string().uuid(),
  connectionId: z.string().uuid(),
  platform: z.enum(["facebook", "instagram", "tiktok", "youtube"]),
  postType: z.string().min(1),
  text: z.string().max(50000).optional(),
  title: z.string().max(200).optional(),
  mediaUrls: z.array(z.string().url()).max(35).optional(),
  mediaItems: z
    .array(
      z.object({
        url: z.string().url(),
        type: z.enum(["image", "video"]),
        mime: z.string().optional(),
        durationSec: z.number().optional(),
        width: z.number().optional(),
        height: z.number().optional(),
        name: z.string().optional(),
      }),
    )
    .max(35)
    .optional(),
});

/** Adiciona um Post_Target a um post existente. */
export const addSocialPostTarget = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => AddTargetSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    const { data: target, error } = await supabaseAdmin
      .from("social_post_targets")
      .insert({
        post_id: data.postId,
        owner_user_id: context.userId,
        social_account_connection_id: data.connectionId,
        platform: data.platform,
        post_type: data.postType,
        text: data.text ?? "",
        title: data.title ?? null,
        media_urls: data.mediaUrls ?? data.mediaItems?.map((m) => m.url) ?? [],
        media_items: data.mediaItems ?? [],
        status: "draft",
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: target.id as string };
  });

const UpdateTargetSchema = z.object({
  targetId: z.string().uuid(),
  text: z.string().max(50000).optional(),
  title: z.string().max(200).optional(),
  postType: z.string().min(1).optional(),
  mediaUrls: z.array(z.string().url()).max(35).optional(),
});

/** Atualiza campos de um Post_Target individual. */
export const updateSocialPostTarget = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => UpdateTargetSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (data.text !== undefined) update.text = data.text;
    if (data.title !== undefined) update.title = data.title;
    if (data.postType !== undefined) update.post_type = data.postType;
    if (data.mediaUrls !== undefined) update.media_urls = data.mediaUrls;
    const { error } = await supabaseAdmin
      .from("social_post_targets")
      .update(update)
      .eq("id", data.targetId)
      .eq("owner_user_id", context.userId)
      .eq("status", "draft");
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const RemoveTargetSchema = z.object({ targetId: z.string().uuid() });

/** Remove um Post_Target em draft. */
export const removeSocialPostTarget = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => RemoveTargetSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    const { error } = await supabaseAdmin
      .from("social_post_targets")
      .delete()
      .eq("id", data.targetId)
      .eq("owner_user_id", context.userId)
      .eq("status", "draft");
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const DeletePostSchema = z.object({ postId: z.string().uuid() });

/** Deleta um post inteiro (somente se todos os targets estão em draft). */
export const deleteSocialPost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => DeletePostSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    // Verifica se todos os targets estão em draft
    const { data: targets } = await supabaseAdmin
      .from("social_post_targets")
      .select("status")
      .eq("post_id", data.postId)
      .eq("owner_user_id", context.userId);
    const nonDraft = (targets ?? []).filter((t: any) => t.status !== "draft");
    if (nonDraft.length > 0) {
      throw new Error("Não é possível deletar um post que já tem targets agendados ou publicados.");
    }
    // Cascade deleta os targets
    const { error } = await supabaseAdmin
      .from("social_posts")
      .delete()
      .eq("id", data.postId)
      .eq("owner_user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Lista posts do workspace com seus targets. */
export const listSocialPosts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: posts, error } = await supabaseAdmin
      .from("social_posts")
      .select("id,base_text,status,created_at,updated_at")
      .eq("owner_user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    // Busca targets de todos os posts de uma vez
    const postIds = (posts ?? []).map((p: any) => p.id);
    let targets: any[] = [];
    if (postIds.length > 0) {
      const { data: t } = await supabaseAdmin
        .from("social_post_targets")
        .select("id,post_id,platform,post_type,status,scheduled_for,published_at,error_message,platform_post_id,media_urls,media_items,zernio_post_id,text")
        .in("post_id", postIds);
      targets = t ?? [];
    }
    let automations: any[] = [];
    if (postIds.length > 0) {
      const { data: a, error: aErr } = await supabaseAdmin
        .from("social_comment_automations")
        .select("id,post_id,keyword,dm_message,status,error_message")
        .eq("owner_user_id", context.userId)
        .in("post_id", postIds);
      if (!aErr) automations = a ?? [];
    }
    return {
      posts: (posts ?? []).map((p: any) => ({
        ...p,
        targets: targets.filter((t: any) => t.post_id === p.id),
        commentAutomation: automations.find((a: any) => a.post_id === p.id) ?? null,
      })),
    };
  });

export const getSocialPost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ postId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: post, error } = await supabaseAdmin
      .from("social_posts")
      .select("id,base_text,status,created_at,updated_at")
      .eq("id", data.postId)
      .eq("owner_user_id", context.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!post) throw new Error("Post não encontrado.");
    const { data: targets } = await supabaseAdmin
      .from("social_post_targets")
      .select(
        "id,post_id,platform,post_type,status,scheduled_for,published_at,error_message,platform_post_id,media_urls,media_items,zernio_post_id,text",
      )
      .eq("post_id", data.postId)
      .eq("owner_user_id", context.userId);
    return { post: { ...post, targets: targets ?? [] } };
  });

/** Consulta a Zernio e atualiza posts presos em Publicando (sem esperar webhook). */
export const refreshSocialPublishingStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { reconcileStalePostTargets } = await import("@/lib/social-reconciliation.server");
    return reconcileStalePostTargets({ ownerUserId: context.userId, ignoreAge: true });
  });

export const updateUnpublishedSocialContent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        postId: z.string().uuid(),
        baseText: z.string().max(50000),
        mediaUrls: z.array(z.string().min(8).max(2048)).max(35).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    const { data: targets, error } = await supabaseAdmin
      .from("social_post_targets")
      .select("id,status,zernio_post_id,platform,text,media_urls")
      .eq("post_id", data.postId)
      .eq("owner_user_id", context.userId);
    if (error) throw new Error(error.message);
    const rows = targets ?? [];
    if (rows.length === 0) throw new Error("Post sem destinos.");
    if (!socialEditPolicy(rows).canEditCopyAndMedia) {
      throw new Error("Só dá para trocar copy e mídia em rascunho ou agendado. Publicado não troca foto/vídeo.");
    }
    await supabaseAdmin
      .from("social_posts")
      .update({ base_text: data.baseText, updated_at: new Date().toISOString() })
      .eq("id", data.postId)
      .eq("owner_user_id", context.userId);
    const patch: Record<string, unknown> = {
      text: data.baseText,
      updated_at: new Date().toISOString(),
    };
    if (data.mediaUrls) {
      patch.media_urls = data.mediaUrls;
      patch.media_items = data.mediaUrls.map((url) => ({
        url,
        type: /\.(mp4|mov|webm)(\?|$)/i.test(url) ? "video" : "image",
      }));
    }
    await supabaseAdmin
      .from("social_post_targets")
      .update(patch)
      .eq("post_id", data.postId)
      .eq("owner_user_id", context.userId);

    const zIds = [...new Set(rows.map((t: any) => t.zernio_post_id).filter(Boolean))];
    for (const zid of zIds) {
      const body: Record<string, unknown> = { content: data.baseText };
      if (data.mediaUrls) {
        body.mediaItems = data.mediaUrls.map((url) => ({
          url,
          type: /\.(mp4|mov|webm)(\?|$)/i.test(url) ? "video" : "image",
        }));
      }
      await zernioPublishing.updatePost(zid as string, body);
    }
    return { ok: true };
  });

export const editPublishedSocialCaption = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        postId: z.string().uuid(),
        platform: z.enum(["facebook", "youtube"]),
        content: z.string().min(1).max(50000),
        title: z.string().max(100).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    const { data: target } = await supabaseAdmin
      .from("social_post_targets")
      .select("id,status,zernio_post_id,platform")
      .eq("post_id", data.postId)
      .eq("owner_user_id", context.userId)
      .eq("platform", data.platform)
      .maybeSingle();
    if (!target?.zernio_post_id) throw new Error("Não encontramos esse post publicado.");
    if ((target as any).status !== "published") {
      throw new Error("Este destino ainda não está publicado.");
    }
    const policy = socialEditPolicy([target as any]);
    if (data.platform === "facebook" && !policy.canEditFacebookCaption) {
      throw new Error("Instagram e TikTok não editam post publicado. Só Facebook (legenda) e YouTube.");
    }
    if (data.platform === "youtube" && !policy.canEditYoutubeCaption) {
      throw new Error("Instagram e TikTok não editam post publicado. Só Facebook (legenda) e YouTube.");
    }
    await zernioPublishing.editPublishedPost((target as any).zernio_post_id, {
      platform: data.platform,
      content: data.content,
    });
    if (data.platform === "youtube" && data.title) {
      await zernioPublishing.updatePostMetadata((target as any).zernio_post_id, {
        platform: "youtube",
        title: data.title,
        description: data.content,
      });
    }
    await supabaseAdmin
      .from("social_post_targets")
      .update({ text: data.content, updated_at: new Date().toISOString() })
      .eq("id", (target as any).id);
    await supabaseAdmin
      .from("social_posts")
      .update({ base_text: data.content, updated_at: new Date().toISOString() })
      .eq("id", data.postId)
      .eq("owner_user_id", context.userId);
    return { ok: true };
  });

export const unpublishSocialPost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        postId: z.string().uuid(),
        platform: z.enum(["facebook", "youtube"]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    const { data: target } = await supabaseAdmin
      .from("social_post_targets")
      .select("id,status,zernio_post_id,platform")
      .eq("post_id", data.postId)
      .eq("owner_user_id", context.userId)
      .eq("platform", data.platform)
      .maybeSingle();
    if (!target?.zernio_post_id) throw new Error("Não encontramos esse post publicado.");
    if ((target as any).status !== "published") throw new Error("Só despublica o que já saiu.");
    await zernioPublishing.unpublishPost((target as any).zernio_post_id, data.platform);
    await supabaseAdmin
      .from("social_post_targets")
      .update({ status: "failed", error_message: "Despublicado", updated_at: new Date().toISOString() })
      .eq("id", (target as any).id);
    return { ok: true };
  });

// ============================================================
// Task 7: Agendamento e publicação
// ============================================================

const SubmitTargetSchema = z.object({
  targetId: z.string().uuid(),
  mode: z.enum(["now", "scheduled"]),
  scheduledFor: z.string().datetime().optional(),
  timezone: z.string().min(1).optional(),
  firstComment: z.string().max(8000).optional(),
  youtubePlaylistId: z.string().max(128).optional(),
});

const SubmitPostSchema = z.object({
  postId: z.string().uuid(),
  targets: z.array(SubmitTargetSchema).min(1),
});

/** Submete um post para publicação (imediata ou agendada). */
export const submitSocialPost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SubmitPostSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    const ownerUserId = context.userId;

    // Busca targets com dados completos
    const targetIds = data.targets.map((t) => t.targetId);
    const { data: dbTargets, error: tErr } = await supabaseAdmin
      .from("social_post_targets")
      .select("id,post_id,social_account_connection_id,platform,post_type,text,title,media_urls,media_items,status")
      .eq("owner_user_id", ownerUserId)
      .in("id", targetIds);
    if (tErr) throw new Error(tErr.message);
    if (!dbTargets || dbTargets.length !== data.targets.length) {
      throw new Error("Um ou mais targets não encontrados ou não pertencem a este workspace.");
    }

    // Verifica que todos estão em draft
    for (const t of dbTargets) {
      if ((t as any).status !== "draft") {
        throw new Error(`Target ${(t as any).id} já foi submetido (status: ${(t as any).status}).`);
      }
    }

    // Valida conexões ativas
    const connIds = [...new Set(dbTargets.map((t: any) => t.social_account_connection_id))];
    const { data: conns } = await supabaseAdmin
      .from("social_account_connections")
      .select("id,account_id,status,platform")
      .in("id", connIds);
    const connMap = new Map((conns ?? []).map((c: any) => [c.id, c]));
    for (const t of dbTargets) {
      const conn = connMap.get((t as any).social_account_connection_id);
      if (!conn || conn.status !== "connected") {
        throw new Error(`Conta ${conn?.platform ?? "?"} não está conectada. Reconecte antes de publicar.`);
      }
    }

    // Valida conteúdo
    for (const t of dbTargets) {
      const row = t as any;
      const media = resolveTargetMedia(row);
      const input: PostTargetInput = {
        platform: row.platform,
        postType: row.post_type,
        text: row.text ?? "",
        title: row.title ?? undefined,
        mediaItems: media.map((m) => ({
          type: m.type,
          mime: m.mime,
          durationSec: m.durationSec,
        })),
      };
      const result = validatePostTarget(input);
      if (!result.valid) {
        throw new Error(
          `Validação falhou para ${row.platform} (${row.post_type}): ${result.violations[0].message}`,
        );
      }
    }

    // Valida scheduledFor
    for (const t of data.targets) {
      if (t.mode === "scheduled") {
        if (!t.scheduledFor) throw new Error("scheduledFor é obrigatório para modo agendado.");
        if (!t.timezone) throw new Error("timezone é obrigatório para modo agendado.");
        if (new Date(t.scheduledFor).getTime() <= Date.now()) {
          throw new Error("O horário de agendamento precisa ser no futuro.");
        }
      }
    }

    const targetMap = new Map(data.targets.map((t) => [t.targetId, t]));
    const results: Array<{ targetId: string; ok: boolean; error?: string }> = [];

    type GroupItem = { row: any; spec: (typeof data.targets)[number]; conn: any; media: ReturnType<typeof resolveTargetMedia> };
    const groups = new Map<string, GroupItem[]>();
    for (const dbTarget of dbTargets) {
      const row = dbTarget as any;
      const spec = targetMap.get(row.id)!;
      const conn = connMap.get(row.social_account_connection_id)!;
      const media = resolveTargetMedia(row);
      const key = JSON.stringify({
        mode: spec.mode,
        scheduledFor: spec.scheduledFor ?? null,
        timezone: spec.timezone ?? null,
        media: media.map((m) => m.url),
        content: row.text ?? "",
      });
      const list = groups.get(key) ?? [];
      list.push({ row, spec, conn, media });
      groups.set(key, list);
    }

    for (const items of groups.values()) {
      const first = items[0];
      const body: ZernioCreatePostBody = {
        content: first.row.text ?? "",
        mediaItems: first.media.map((m) => ({
          url: m.url,
          type: m.type,
        })),
        platforms: items.map((it) => ({
          platform: it.row.platform as SocialPlatform,
          accountId: it.conn.account_id,
          platformSpecificData: zernioPlatformSpecificData(
            it.row.platform,
            it.row.post_type as PostType,
            it.row.title,
            {
              firstComment: it.spec.firstComment,
              youtubePlaylistId: it.spec.youtubePlaylistId,
            },
          ),
        })),
        ...(first.spec.mode === "now" ? { publishNow: true } : {}),
        ...(first.spec.mode === "scheduled"
          ? { scheduledFor: first.spec.scheduledFor, timezone: first.spec.timezone }
          : {}),
      };

      try {
        const resp = await zernioPublishing.createPost(body);
        const zernioPost = unwrapZernioPost(resp);
        if (!zernioPost?._id && !zernioPost?.id) throw new Error("Não deu para publicar agora. Tente de novo em instantes.");
        const zernioPostId = zernioPost._id ?? zernioPost.id;
        const { applyZernioPostResult } = await import("@/lib/social-post-result.server");

        for (const it of items) {
          const zernioTarget = matchZernioPlatform(zernioPost.platforms, {
            accountId: it.conn.account_id,
            platform: it.row.platform,
          });
          const interpreted = interpretZernioPlatform(zernioTarget, zernioPost.status);
          const initialStatus =
            interpreted.status ?? (it.spec.mode === "now" ? "publishing" : "scheduled");
          await supabaseAdmin
            .from("social_post_targets")
            .update({
              status: initialStatus === "published" || initialStatus === "failed" ? "publishing" : initialStatus,
              scheduled_for: it.spec.scheduledFor ?? null,
              timezone: it.spec.timezone ?? null,
              zernio_post_id: zernioPostId,
              zernio_target_id: zernioPlatformRowId(zernioTarget),
              updated_at: new Date().toISOString(),
            })
            .eq("id", it.row.id);

          await supabaseAdmin.from("social_publish_attempts").insert({
            post_target_id: it.row.id,
            owner_user_id: ownerUserId,
            attempt_number: 1,
            result: "pending",
            started_at: new Date().toISOString(),
          });
          if (interpreted.status) {
            await applyZernioPostResult({
              localTargetId: it.row.id,
              zernioPostId,
              zernioTargetId: zernioPlatformRowId(zernioTarget),
              platform: it.row.platform,
              status: interpreted.status,
              platformPostId: interpreted.platformPostId,
              platformPostUrl: interpreted.platformPostUrl,
              publishedAt: interpreted.publishedAt,
              errorMessage: interpreted.errorMessage,
            });
          }
          results.push({ targetId: it.row.id, ok: true });
        }
      } catch (e: any) {
        for (const it of items) {
          await supabaseAdmin
            .from("social_post_targets")
            .update({
              status: "failed",
              error_message: e?.message ?? "Falha ao enviar para a rede.",
              updated_at: new Date().toISOString(),
            })
            .eq("id", it.row.id);
          results.push({ targetId: it.row.id, ok: false, error: e?.message });
        }
      }
    }

    // Atualiza status agregado do post
    const postId = (dbTargets[0] as any).post_id;
    const { data: allTargets } = await supabaseAdmin
      .from("social_post_targets")
      .select("status")
      .eq("post_id", postId);
    const statuses = (allTargets ?? []).map((t: any) => t.status);
    let postStatus = "draft";
    if (statuses.every((s: string) => s === "published")) postStatus = "published";
    else if (statuses.every((s: string) => s === "failed")) postStatus = "failed";
    else if (statuses.some((s: string) => s === "published") && statuses.some((s: string) => s === "failed"))
      postStatus = "partially_published";
    else if (statuses.some((s: string) => s === "scheduled")) postStatus = "scheduled";
    else if (statuses.some((s: string) => s === "publishing")) postStatus = "publishing";

    await supabaseAdmin
      .from("social_posts")
      .update({ status: postStatus, updated_at: new Date().toISOString() })
      .eq("id", postId);

    return { results };
  });

// ============================================================
// Task 9: Retry de Post_Target com falha
// ============================================================

const RetrySchema = z.object({ targetId: z.string().uuid() });

/** Retenta publicação de um Post_Target que falhou. */
export const retrySocialPostTarget = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => RetrySchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "publish_social");
    const { data: target, error: tErr } = await supabaseAdmin
      .from("social_post_targets")
      .select("id,social_account_connection_id,platform,post_type,text,title,media_urls,media_items,status,zernio_post_id")
      .eq("id", data.targetId)
      .eq("owner_user_id", context.userId)
      .maybeSingle();
    if (tErr || !target) throw new Error("Target não encontrado.");
    if ((target as any).status !== "failed") {
      throw new Error("Só é possível retentar targets com status 'failed'.");
    }

    // Verifica conexão
    const { data: conn } = await supabaseAdmin
      .from("social_account_connections")
      .select("id,account_id,status")
      .eq("id", (target as any).social_account_connection_id)
      .maybeSingle();
    if (!conn || (conn as any).status !== "connected") {
      throw new Error("Conta não está conectada. Reconecte antes de retentar.");
    }

    // Conta attempts existentes
    const { count } = await supabaseAdmin
      .from("social_publish_attempts")
      .select("id", { count: "exact", head: true })
      .eq("post_target_id", data.targetId);
    const nextAttempt = (count ?? 0) + 1;

    // Re-submete à Zernio
    const row = target as any;
    const media = resolveTargetMedia(row);

    const body: ZernioCreatePostBody = {
      content: row.text ?? "",
      mediaItems: media.map((m) => ({
        url: m.url,
        type: m.type,
      })),
      platforms: [
        {
          platform: row.platform as SocialPlatform,
          accountId: (conn as any).account_id,
          platformSpecificData: zernioPlatformSpecificData(
            row.platform,
            row.post_type as PostType,
            row.title,
          ),
        },
      ],
      publishNow: true,
    };

    try {
      const resp = await zernioPublishing.createPost(body);
      const zernioPost = unwrapZernioPost(resp);
      if (!zernioPost?._id && !zernioPost?.id) throw new Error("Não deu para publicar agora. Tente de novo em instantes.");
      const zernioPostId = zernioPost._id ?? zernioPost.id;
      const zernioTarget = matchZernioPlatform(zernioPost.platforms, {
        accountId: (conn as any).account_id,
        platform: row.platform,
      });
      const interpreted = interpretZernioPlatform(zernioTarget, zernioPost.status);

      await supabaseAdmin
        .from("social_post_targets")
        .update({
          status: "publishing",
          error_message: null,
          zernio_post_id: zernioPostId,
          zernio_target_id: zernioPlatformRowId(zernioTarget),
          updated_at: new Date().toISOString(),
        })
        .eq("id", data.targetId);

      await supabaseAdmin.from("social_publish_attempts").insert({
        post_target_id: data.targetId,
        owner_user_id: context.userId,
        attempt_number: nextAttempt,
        result: "pending",
        started_at: new Date().toISOString(),
      });

      if (interpreted.status) {
        const { applyZernioPostResult } = await import("@/lib/social-post-result.server");
        await applyZernioPostResult({
          localTargetId: data.targetId,
          zernioPostId,
          zernioTargetId: zernioPlatformRowId(zernioTarget),
          platform: row.platform,
          status: interpreted.status,
          platformPostId: interpreted.platformPostId,
          platformPostUrl: interpreted.platformPostUrl,
          publishedAt: interpreted.publishedAt,
          errorMessage: interpreted.errorMessage,
        });
      }

      return { ok: true };
    } catch (e: any) {
      await supabaseAdmin.from("social_publish_attempts").insert({
        post_target_id: data.targetId,
        owner_user_id: context.userId,
        attempt_number: nextAttempt,
        result: "failure",
        error_message: e?.message ?? "Falha",
        started_at: new Date().toISOString(),
        finished_at: new Date().toISOString(),
      });
      throw new Error(e?.message ?? "Falha ao retentar publicação.");
    }
  });

// ============================================================
// Reconciliação: limpa contas órfãs na Zernio.
//
// Contexto: quando o callback OAuth falhou/nunca existiu, a Zernio manteve
// contas conectadas do lado dela sem correspondência local. Isso ocupa slot
// do plano e não aparece na UI para o usuário desconectar manualmente.
// Esta função lista o que a Zernio tem no profile deste workspace e deleta
// qualquer accountId que não tenha registro em social_account_connections.
// ============================================================

function extractAccountId(a: any): string | null {
  return (
    (typeof a?.accountId === "string" && a.accountId) ||
    (typeof a?._id === "string" && a._id) ||
    (typeof a?.id === "string" && a.id) ||
    null
  );
}

function extractPlatform(a: any): string | null {
  const p = a?.platform ?? a?.provider ?? null;
  return typeof p === "string" ? p : null;
}

/**
 * Descobre todos os profileIds da Zernio que pertencem a este workspace.
 *
 * Um mesmo workspace pode acumular mais de um profile ao longo do tempo se o
 * `business_name` mudou (vazio → preenchido, ou renomeado), porque
 * `ensureSocialProfile` compõe o label como `zapflow-social:<label>` e cria um
 * novo profile quando não encontra match exato. Ignorar isso deixa contas
 * pendurados em profiles antigos.
 *
 * Fontes:
 *   1) Profiles da Zernio cujo label começa com `zapflow-social:` E o sufixo é
 *      um dos labels candidatos deste workspace (business_name atual + fallback
 *      via userId.slice(0, 12)).
 *   2) Qualquer `zernio_profile_id` já registrado em
 *      social_account_connections deste owner (histórico).
 */
async function collectWorkspaceProfileIds(userId: string): Promise<Set<string>> {
  const ids = new Set<string>();
  const wantedMessaging = `zapflow:${userId}`;

  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("business_name")
    .eq("id", userId)
    .maybeSingle();
  const businessName = (profile as any)?.business_name;
  const candidateLabels = new Set<string>([wantedMessaging]);
  if (typeof businessName === "string" && businessName.trim()) {
    candidateLabels.add(`${SOCIAL_PROFILE_PREFIX}${businessName.trim()}`);
  }
  candidateLabels.add(`${SOCIAL_PROFILE_PREFIX}${userId.slice(0, 12)}`);

  try {
    const resp: any = await zernioPublishing.listProfiles();
    const all: any[] = Array.isArray(resp?.profiles) ? resp.profiles : [];
    for (const p of all) {
      const name = typeof p?.name === "string" ? p.name : "";
      if (candidateLabels.has(name) && typeof p?._id === "string") {
        ids.add(p._id);
      }
    }
  } catch (e: any) {
    console.warn("[reconcile] falha ao listar profiles Zernio:", e?.message ?? e);
  }

  const { data: localConns } = await supabaseAdmin
    .from("social_account_connections")
    .select("zernio_profile_id")
    .eq("owner_user_id", userId);
  for (const r of localConns ?? []) {
    const pid = (r as any)?.zernio_profile_id;
    if (typeof pid === "string" && pid.length > 0) ids.add(pid);
  }
  const { data: chatRows } = await supabaseAdmin
    .from("zernio_accounts")
    .select("zernio_profile_id")
    .eq("owner_user_id", userId);
  for (const r of chatRows ?? []) {
    const pid = (r as any)?.zernio_profile_id;
    if (typeof pid === "string" && pid.length > 0) ids.add(pid);
  }

  return ids;
}

/**
 * Núcleo da reconciliação: itera por todos os profiles do workspace na Zernio,
 * lista as contas em cada um e faz hard delete daquelas que não têm registro
 * em social_account_connections deste owner. Best-effort — erros individuais
 * não abortam o loop.
 *
 * Chamado tanto pela server fn pública (para logs/observabilidade quando
 * necessário) quanto silenciosamente pelo listSocialAccounts, então não expõe
 * nenhum vocabulário interno pra UI.
 */
async function reconcileOrphanSocialAccountsInternal(userId: string) {
  // Corrida do OAuth: adia o prune se há um Conectar recente (ver
  // markChannelConnectPending) — evita apagar conta com callback pendente.
  if (await hasPendingChannelConnect(userId)) {
    return {
      profilesScanned: 0,
      totalRemote: 0,
      totalLocal: 0,
      removed: [] as Array<{ accountId: string; platform: string | null }>,
      failed: [] as Array<{ accountId: string; error: string }>,
    };
  }

  const profileIds = await collectWorkspaceProfileIds(userId);

  // Só conta o que ainda está connected. Linha desconectada com account_id
  // leftover é órfã na Zernio e deve ser apagada (para o relógio parar).
  const localIds = await activeAccountIdsForWorkspace(userId);

  const removed: Array<{ accountId: string; platform: string | null }> = [];
  const failed: Array<{ accountId: string; error: string }> = [];
  let totalRemote = 0;

  for (const profileId of profileIds) {
    let remote: any;
    try {
      remote = await zernioPublishing.listAccounts(profileId);
    } catch (e: any) {
      console.warn(`[reconcile] listAccounts(${profileId}):`, e?.message ?? e);
      continue;
    }
    const remoteList: any[] = Array.isArray(remote?.accounts)
      ? remote.accounts
      : Array.isArray(remote)
        ? remote
        : [];
    totalRemote += remoteList.length;

    for (const a of remoteList) {
      const accountId = extractAccountId(a);
      if (!accountId) continue;
      if (localIds.has(accountId)) continue;
      try {
        await removeZernioAccountRemote(accountId);
        removed.push({ accountId, platform: extractPlatform(a) });
      } catch (e: any) {
        failed.push({ accountId, error: String(e?.message ?? e) });
      }
    }
  }

  return {
    profilesScanned: profileIds.size,
    totalRemote,
    totalLocal: localIds.size,
    removed,
    failed,
  };
}

/** Server fn preservada para debugging/super-admin. UI não expõe pro cliente. */
export const reconcileSocialAccounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => reconcileOrphanSocialAccountsInternal(context.userId));
