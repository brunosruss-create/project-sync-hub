import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertWorkspaceCapability } from "@/lib/workspace-capabilities.server";
import { zernioPublishing } from "@/lib/zernio-publishing.server";
import { activateCommentAutomationRow } from "@/lib/comment-automations.server";

const UpsertSchema = z
  .object({
    postId: z.string().uuid().optional(),
    platformPostId: z.string().trim().min(1).max(200).optional(),
    captionPreview: z.string().trim().max(200).optional(),
    keyword: z.string().trim().min(1).max(80),
    dmMessage: z.string().trim().min(1).max(1000),
    trigger: z.enum(["comment", "story_reply"]).optional(),
    alsoMatchInDms: z.boolean().optional(),
    platform: z.enum(["instagram", "facebook"]).optional(),
    anyPost: z.boolean().optional(),
  })
  .refine((d) => Boolean(d.postId || d.platformPostId || d.anyPost || d.trigger === "story_reply"), {
    message: "Escolha um post, qualquer post, ou story.",
  });

/** Cria ou atualiza a regra ManyChat (post do chatzen ou post já no Instagram). */
export const upsertCommentAutomation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => UpsertSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "comment_to_dm");

    if (data.postId) {
      const { data: post } = await supabaseAdmin
        .from("social_posts")
        .select("id")
        .eq("id", data.postId)
        .eq("owner_user_id", context.userId)
        .maybeSingle();
      if (!post) throw new Error("Post não encontrado.");
    }

    let existing: any = null;
    if (data.postId) {
      const { data: row } = await supabaseAdmin
        .from("social_comment_automations")
        .select("id,zernio_automation_id,status")
        .eq("post_id", data.postId)
        .eq("owner_user_id", context.userId)
        .maybeSingle();
      existing = row;
    }
    if (!existing && data.platformPostId) {
      const { data: row } = await supabaseAdmin
        .from("social_comment_automations")
        .select("id,zernio_automation_id,status")
        .eq("platform_post_id", data.platformPostId)
        .eq("owner_user_id", context.userId)
        .maybeSingle();
      existing = row;
    }

    let id = existing?.id as string | undefined;
    const patch = {
      keyword: data.keyword,
      dm_message: data.dmMessage,
      caption_preview: data.captionPreview ?? null,
      platform_post_id: data.anyPost ? null : data.platformPostId ?? undefined,
      post_id: data.anyPost ? null : data.postId ?? undefined,
      trigger: data.trigger ?? "comment",
      also_match_in_dms: data.trigger === "story_reply" ? false : Boolean(data.alsoMatchInDms),
      platform: data.platform ?? "instagram",
      updated_at: new Date().toISOString(),
    };

    if (id) {
      await supabaseAdmin.from("social_comment_automations").update(patch).eq("id", id);
      if (existing?.zernio_automation_id && existing.status === "active") {
        await zernioPublishing.updateCommentAutomation(existing.zernio_automation_id as string, {
          keywords: [data.keyword],
          dmMessage: data.dmMessage,
          name: `chatzen: ${data.keyword}`,
        });
      }
    } else {
      const { data: inserted, error } = await supabaseAdmin
        .from("social_comment_automations")
        .insert({
          owner_user_id: context.userId,
          post_id: data.anyPost ? null : data.postId ?? null,
          platform_post_id: data.anyPost ? null : data.platformPostId ?? null,
          caption_preview: data.captionPreview ?? null,
          keyword: data.keyword,
          dm_message: data.dmMessage,
          trigger: data.trigger ?? "comment",
          also_match_in_dms: data.trigger === "story_reply" ? false : Boolean(data.alsoMatchInDms),
          platform: data.platform ?? "instagram",
          status: "pending",
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      id = inserted.id as string;
    }

    try {
      await activateCommentAutomationRow(id!);
    } catch (e: any) {
      await supabaseAdmin
        .from("social_comment_automations")
        .update({
          status: "failed",
          error_message: e?.message ?? "Não foi possível ligar a automação. Tente de novo ou abra um ticket.",
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);
      if (data.postId) {
        const { data: ig } = await supabaseAdmin
          .from("social_post_targets")
          .select("platform_post_id,status")
          .eq("post_id", data.postId)
          .eq("platform", "instagram")
          .maybeSingle();
        if ((ig as any)?.status === "published" && (ig as any)?.platform_post_id) {
          throw e;
        }
      } else {
        throw e;
      }
    }

    const { data: row } = await supabaseAdmin
      .from("social_comment_automations")
      .select("id,status,keyword,dm_message,error_message")
      .eq("id", id)
      .single();
    return { automation: row };
  });

export const listCommentAutomations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertWorkspaceCapability(context.userId, "comment_to_dm");
    const { data, error } = await supabaseAdmin
      .from("social_comment_automations")
      .select(
        "id,post_id,platform_post_id,caption_preview,keyword,dm_message,status,error_message,created_at,updated_at,trigger,also_match_in_dms,platform",
      )
      .eq("owner_user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);

    const postIds = [...new Set((data ?? []).map((r: any) => r.post_id).filter(Boolean))];
    let posts: any[] = [];
    if (postIds.length > 0) {
      const { data: p } = await supabaseAdmin
        .from("social_posts")
        .select("id,base_text,status")
        .eq("owner_user_id", context.userId)
        .in("id", postIds);
      posts = p ?? [];
    }
    const postMap = new Map(posts.map((p) => [p.id, p]));
    return {
      automations: (data ?? []).map((r: any) => ({
        ...r,
        post_preview:
          (r.caption_preview as string | null) ||
          (postMap.get(r.post_id)?.base_text ?? "").slice(0, 80) ||
          (r.platform_post_id ? `Post ${String(r.platform_post_id).slice(0, 12)}…` : ""),
        post_status: postMap.get(r.post_id)?.status ?? null,
      })),
    };
  });

const ToggleSchema = z.object({
  id: z.string().uuid(),
  active: z.boolean(),
});

export const toggleCommentAutomation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ToggleSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "comment_to_dm");
    const { data: row } = await supabaseAdmin
      .from("social_comment_automations")
      .select("id,zernio_automation_id,status")
      .eq("id", data.id)
      .eq("owner_user_id", context.userId)
      .maybeSingle();
    if (!row) throw new Error("Automação não encontrada.");

    if (data.active) {
      if ((row as any).zernio_automation_id) {
        await zernioPublishing.updateCommentAutomation((row as any).zernio_automation_id, {
          isActive: true,
        });
        await supabaseAdmin
          .from("social_comment_automations")
          .update({ status: "active", error_message: null, updated_at: new Date().toISOString() })
          .eq("id", data.id);
      } else {
        await activateCommentAutomationRow(row.id as string);
      }
    } else {
      if ((row as any).zernio_automation_id) {
        await zernioPublishing.updateCommentAutomation((row as any).zernio_automation_id, {
          isActive: false,
        });
      }
      await supabaseAdmin
        .from("social_comment_automations")
        .update({ status: "paused", updated_at: new Date().toISOString() })
        .eq("id", data.id);
    }
    return { ok: true };
  });
