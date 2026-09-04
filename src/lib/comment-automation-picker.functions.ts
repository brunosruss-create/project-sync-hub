import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertWorkspaceCapability } from "@/lib/workspace-capabilities.server";
import { zernioPublishing, getSocialProfileId } from "@/lib/zernio-publishing.server";
import {
  getConnectedInstagramSocialAccount,
  getConnectedSocialAccount,
  requireSocialAccountOfWorkspace,
} from "@/lib/zernio-tenant.server";
import { isInstagramPermalink, instagramShortcodeFromUrl } from "@/lib/instagram-permalink";
import { isVideoMediaUrl } from "@/lib/social-post-validation";

export type PickerPost = {
  source: "local" | "external";
  postId: string | null;
  platformPostId: string;
  caption: string;
  thumbnailUrl: string | null;
  mediaType?: "image" | "video";
  permalink: string | null;
};

function asMediaItems(p: any): any[] {
  if (Array.isArray(p?.mediaItems)) return p.mediaItems;
  if (Array.isArray(p?.media_items)) return p.media_items;
  return [];
}

function itemIsVideo(it: any): boolean {
  const t = String(it?.type ?? it?.mime ?? "").toLowerCase();
  const url = typeof it?.url === "string" ? it.url : "";
  return t === "video" || t.startsWith("video/") || (url ? isVideoMediaUrl(url) : false);
}

function firstThumbMedia(p: any): { url: string; type: "image" | "video" } | null {
  const items = asMediaItems(p);
  const cover =
    items[0]?.thumbnail ??
    p?.thumbnailUrl ??
    p?.thumbnail ??
    p?.picture ??
    p?.full_picture ??
    null;
  if (typeof cover === "string" && cover && !isVideoMediaUrl(cover)) {
    return { url: cover, type: "image" };
  }

  const image = items.find((it: any) => typeof it?.url === "string" && it.url && !itemIsVideo(it));
  if (image?.url) return { url: String(image.url), type: "image" };

  const video = items.find((it: any) => typeof it?.url === "string" && it.url && itemIsVideo(it));
  if (video?.url) return { url: String(video.url), type: "video" };

  const urls = p?.media_urls;
  if (Array.isArray(urls) && typeof urls[0] === "string" && urls[0]) {
    return { url: urls[0], type: isVideoMediaUrl(urls[0]) ? "video" : "image" };
  }
  return null;
}

function firstPermalink(p: any): string | null {
  const u = p?.platformPostUrl ?? p?.permalink ?? p?.url ?? null;
  return typeof u === "string" && u ? u : null;
}

function firstPlatformPostId(p: any): string | null {
  const id =
    p?.platformPostId ??
    p?.platforms?.[0]?.platformPostId ??
    p?.mediaId ??
    null;
  if (typeof id === "string" && id && !/^https?:/i.test(id)) return id;
  const permalink = firstPermalink(p);
  if (permalink) return instagramShortcodeFromUrl(permalink);
  if (typeof p?.id === "string" && p.id) return p.id;
  return null;
}

function postsArray(raw: any): any[] {
  if (Array.isArray(raw?.posts)) return raw.posts;
  if (Array.isArray(raw?.data)) return raw.data;
  if (Array.isArray(raw)) return raw;
  return [];
}

export const getCommentAutomationPickerContext = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ platform: z.enum(["instagram", "facebook"]).optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "comment_to_dm");
    const platform = data.platform ?? "instagram";
    const acc = await getConnectedSocialAccount(context.userId, platform);
    return {
      connected: Boolean(acc?.account_id),
      accountName: acc?.account_name ?? null,
      platform,
    };
  });

export const listCommentAutomationPickerPosts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        tab: z.enum(["local", "external"]),
        platform: z.enum(["instagram", "facebook"]).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "comment_to_dm");
    const platform = data.platform ?? "instagram";
    const acc = await getConnectedSocialAccount(context.userId, platform);
    if (!acc?.account_id) {
      return { posts: [] as PickerPost[], connected: false };
    }

    if (data.tab === "local") {
      const { data: targets } = await supabaseAdmin
        .from("social_post_targets")
        .select("id,post_id,platform_post_id,media_urls,media_items,text,status")
        .eq("owner_user_id", context.userId)
        .eq("platform", platform)
        .eq("status", "published")
        .not("platform_post_id", "is", null)
        .order("published_at", { ascending: false })
        .limit(48);
      const postIds = [...new Set((targets ?? []).map((t: any) => t.post_id))];
      let captions = new Map<string, string>();
      if (postIds.length > 0) {
        const { data: posts } = await supabaseAdmin
          .from("social_posts")
          .select("id,base_text")
          .eq("owner_user_id", context.userId)
          .in("id", postIds);
        captions = new Map((posts ?? []).map((p: any) => [p.id, p.base_text ?? ""]));
      }
      const posts: PickerPost[] = (targets ?? [])
        .filter((t: any) => platform !== "instagram" || !/^\d+_\d+$/.test(String(t.platform_post_id ?? "")))
        .map((t: any) => {
          const media = firstThumbMedia(t);
          return {
            source: "local" as const,
            postId: t.post_id as string,
            platformPostId: t.platform_post_id as string,
            caption: String(t.text || captions.get(t.post_id) || "").slice(0, 120),
            thumbnailUrl: media?.url ?? null,
            mediaType: media?.type,
            permalink: null,
          };
        });
      return { posts, connected: true };
    }

    const profileId = await getSocialProfileId(context.userId);
    const [externalRaw, zernioRaw] = await Promise.all([
      zernioPublishing.listPosts({
        profileId,
        accountId: acc.account_id,
        source: "external",
        platform,
        limit: 48,
      }),
      zernioPublishing.listPosts({
        profileId,
        accountId: acc.account_id,
        source: "zernio",
        platform,
        limit: 48,
      }),
    ]);
    const seen = new Set<string>();
    const posts: PickerPost[] = [...postsArray(externalRaw), ...postsArray(zernioRaw)]
      .map((p: any) => {
        const permalink = firstPermalink(p);
        const platformPostId = firstPlatformPostId(p);
        if (!platformPostId) return null;
        if (seen.has(platformPostId)) return null;
        seen.add(platformPostId);
        const media = firstThumbMedia(p);
        return {
          source: "external" as const,
          postId: null,
          platformPostId,
          caption: String(p?.content ?? p?.caption ?? p?.text ?? "").slice(0, 120),
          thumbnailUrl: media?.url ?? null,
          mediaType: media?.type,
          permalink,
        };
      })
      .filter(Boolean) as PickerPost[];
    return { posts, connected: true };
  });

const SyncSchema = z.object({
  url: z.string().trim().optional(),
});

export const syncExternalInstagramPosts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SyncSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertWorkspaceCapability(context.userId, "comment_to_dm");
    const ig = await getConnectedInstagramSocialAccount(context.userId);
    if (!ig?.account_id) throw new Error("Conecte o Instagram em Integrações.");
    await requireSocialAccountOfWorkspace(context.userId, ig.account_id);

    const url = data.url?.trim();
    if (url && !isInstagramPermalink(url)) {
      throw new Error("Cole um link do Instagram (instagram.com/p/… ou reel).");
    }

    const result = await zernioPublishing.syncExternalPosts({
      accountId: ig.account_id,
      url: url || undefined,
      postId: url ? instagramShortcodeFromUrl(url) ?? undefined : undefined,
    });
    return { ok: true, result };
  });
