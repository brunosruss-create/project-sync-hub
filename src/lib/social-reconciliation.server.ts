// Reconciliação periódica do módulo de publicação.
// Rede de segurança para webhooks perdidos: busca targets "presos" em
// scheduled/publishing e consulta o status real na Zernio.
//
// NÃO é um scheduler — não decide "quando publicar". Só corrige status.
// Isolado do job-worker de mensageria: rota HTTP + botão Atualizar no app.

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { applyZernioPostResult } from "@/lib/social-post-result.server";
import { zernioPublishing } from "@/lib/zernio-publishing.server";
import {
  interpretZernioPlatform,
  matchZernioPlatform,
  unwrapZernioPost,
  zernioPlatformRowId,
} from "@/lib/zernio-post-shape";

const STALE_THRESHOLD_MS = 5 * 60 * 1000;

export async function reconcileStalePostTargets(opts?: {
  ownerUserId?: string;
  /** Sem espera de 5 min — usado pelo botão Atualizar. */
  ignoreAge?: boolean;
}): Promise<{ checked: number; updated: number }> {
  const cutoff = new Date(Date.now() - STALE_THRESHOLD_MS).toISOString();

  let q = supabaseAdmin
    .from("social_post_targets")
    .select(
      "id,zernio_post_id,zernio_target_id,scheduled_for,status,owner_user_id,platform,social_account_connection_id",
    )
    .in("status", ["scheduled", "publishing"])
    .not("zernio_post_id", "is", null)
    .limit(50);

  if (opts?.ownerUserId) {
    q = q.eq("owner_user_id", opts.ownerUserId);
  }
  if (!opts?.ignoreAge) {
    q = q.lt("updated_at", cutoff);
  }

  const { data: staleTargets, error } = await q;

  if (error) {
    console.warn("[social-reconciliation] query:", error.message);
    return { checked: 0, updated: 0 };
  }
  if (!staleTargets || staleTargets.length === 0) {
    return { checked: 0, updated: 0 };
  }

  const connIds = [
    ...new Set(
      staleTargets
        .map((t: any) => t.social_account_connection_id as string | null)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const accountByConn = new Map<string, string>();
  if (connIds.length > 0) {
    const { data: conns } = await supabaseAdmin
      .from("social_account_connections")
      .select("id,account_id")
      .in("id", connIds);
    for (const c of conns ?? []) {
      if ((c as any).account_id) accountByConn.set((c as any).id, (c as any).account_id);
    }
  }

  let updated = 0;

  const byPost = new Map<string, Array<any>>();
  for (const t of staleTargets) {
    const pid = (t as any).zernio_post_id as string;
    if (!pid) continue;
    const arr = byPost.get(pid) ?? [];
    arr.push(t);
    byPost.set(pid, arr);
  }

  for (const [zernioPostId, targets] of byPost) {
    try {
      const resp = await zernioPublishing.getPost(zernioPostId);
      const post = unwrapZernioPost(resp);
      if (!post) {
        console.warn("[social-reconciliation] resposta sem post:", zernioPostId);
        continue;
      }
      const platforms = Array.isArray(post.platforms) ? post.platforms : [];

      for (const target of targets) {
        const match = matchZernioPlatform(platforms, {
          zernioTargetId: (target as any).zernio_target_id,
          platform: (target as any).platform,
          accountId: accountByConn.get((target as any).social_account_connection_id) ?? null,
        });
        if (!match) {
          console.warn("[social-reconciliation] plataforma não casou:", {
            zernioPostId,
            platform: (target as any).platform,
            zernioTargetId: (target as any).zernio_target_id,
          });
          continue;
        }

        const interpreted = interpretZernioPlatform(match, post.status);
        if (!interpreted.status) continue;

        await applyZernioPostResult({
          localTargetId: (target as any).id,
          zernioPostId,
          zernioTargetId: zernioPlatformRowId(match) ?? (target as any).zernio_target_id,
          platform: (target as any).platform,
          status: interpreted.status,
          platformPostId: interpreted.platformPostId,
          platformPostUrl: interpreted.platformPostUrl,
          publishedAt: interpreted.publishedAt,
          errorMessage: interpreted.errorMessage,
        });
        updated++;
      }
    } catch (e: any) {
      console.warn("[social-reconciliation] falha ao consultar post:", zernioPostId, e?.message ?? e);
    }
  }

  return { checked: staleTargets.length, updated };
}
