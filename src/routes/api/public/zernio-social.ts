// Webhook dedicado do módulo de publicação em redes sociais.
// 100% isolado do webhook de mensageria (api/public/zernio.ts).
// Trata eventos: post.published, post.failed, post.platform.*, account.*,
// comment.received (grava no inbox social_post_comments).
//
// Na Zernio: segundo webhook (não reutilizar o de inbox)
//   URL: https://<PUBLIC_APP_URL>/api/public/zernio-social
//   Secret: ZERNIO_SOCIAL_WEBHOOK_SECRET (Vercel)
//   Eventos: post.published, post.failed, post.platform.published, post.platform.failed
//            comment.received, e opcionalmente post.external.created / updated

import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "node:crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { applyZernioPostResult } from "@/lib/social-post-result.server";
import {
  interpretZernioPlatform,
  unwrapZernioPost,
  zernioPlatformRowId,
} from "@/lib/zernio-post-shape";

function verifySignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature) return false;
  const computed = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(computed, "utf8");
  const b = Buffer.from(signature.trim().toLowerCase(), "utf8");
  if (a.length !== b.length) return false;
  try {
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export const Route = createFileRoute("/api/public/zernio-social")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env.ZERNIO_SOCIAL_WEBHOOK_SECRET ?? "";
        const rawBody = await request.text();

        if (secret) {
          const sig = request.headers.get("x-zernio-signature");
          if (!verifySignature(rawBody, sig, secret)) {
            console.warn("[zernio-social webhook] assinatura inválida");
            return new Response("invalid signature", { status: 401 });
          }
        }

        let payload: any = null;
        try {
          payload = rawBody ? JSON.parse(rawBody) : null;
        } catch {
          return new Response("bad json", { status: 400 });
        }

        const event = String(payload?.event ?? "");

        console.log("[zernio-social]", { event, id: payload?.id });

        try {
          if (
            event === "post.published" ||
            event === "post.failed" ||
            event === "post.partial" ||
            event === "post.platform.published" ||
            event === "post.platform.failed"
          ) {
            const post = unwrapZernioPost(payload) ?? payload?.post ?? payload?.data?.post ?? {};
            const platforms: any[] = Array.isArray(post?.platforms) ? post.platforms : [];
            const zernioPostId = String(post._id ?? post.id ?? "");
            const asFailed =
              event === "post.failed" || event === "post.platform.failed";

            for (const p of platforms) {
              const interpreted = interpretZernioPlatform(
                p,
                asFailed ? "failed" : event === "post.published" ? "published" : post?.status,
              );
              let status: "published" | "failed" | null = interpreted.status;
              if (asFailed) status = "failed";
              else if (event === "post.published" || event === "post.platform.published") {
                status = interpreted.status === "failed" ? "failed" : "published";
              }
              if (!status) continue;

              await applyZernioPostResult({
                zernioPostId,
                zernioTargetId: zernioPlatformRowId(p),
                platform: p.platform ?? null,
                status,
                platformPostId: interpreted.platformPostId,
                platformPostUrl: interpreted.platformPostUrl,
                publishedAt: interpreted.publishedAt,
                errorMessage: interpreted.errorMessage,
              });
            }
          } else if (event === "comment.received") {
            const { ingestCommentReceived } = await import("@/lib/social-comments.server");
            const row = await ingestCommentReceived(payload);
            console.log("[zernio-social] comment.received", {
              platform: row?.platform ?? payload?.comment?.platform ?? payload?.platform,
              postId: row?.postId ?? payload?.post?.id ?? payload?.postId,
              commentId: row?.platformCommentId ?? payload?.comment?.id,
              stored: Boolean(row),
            });
          } else if (
            event === "account.connected" ||
            event === "account.disconnected" ||
            event === "account.token_expired"
          ) {
            const account = payload?.account ?? payload?.data?.account ?? {};
            const accountId = account?.accountId ?? account?._id ?? account?.id;
            if (!accountId) return new Response("ok", { status: 200 });

            const newStatus =
              event === "account.connected"
                ? "connected"
                : event === "account.token_expired"
                  ? "expired"
                  : "disconnected";

            await supabaseAdmin
              .from("social_account_connections")
              .update({
                status: newStatus,
                ...(event === "account.connected" ? { connected_at: new Date().toISOString() } : {}),
                updated_at: new Date().toISOString(),
              })
              .eq("account_id", accountId);
          } else {
            console.log("[zernio-social] evento ignorado:", event);
          }
        } catch (e: any) {
          console.error("[zernio-social webhook] erro:", e?.message ?? e);
        }

        return new Response("ok", { status: 200 });
      },
    },
  },
});

