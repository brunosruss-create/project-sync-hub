// Rota de reconciliação periódica do módulo de publicação.
// Cron Vercel (GET, header x-vercel-cron) ou POST com Bearer SOCIAL_RECONCILE_SECRET.

import { createFileRoute } from "@tanstack/react-router";
import { reconcileStalePostTargets } from "@/lib/social-reconciliation.server";

function authorized(request: Request): boolean {
  if (request.headers.get("x-vercel-cron") === "1") return true;
  const secret =
    (process.env.SOCIAL_RECONCILE_SECRET ?? "").trim() ||
    (process.env.CRON_SECRET ?? "").trim();
  if (!secret) return false;
  const auth = request.headers.get("authorization") ?? "";
  return auth === `Bearer ${secret}`;
}

async function run() {
  try {
    const result = await reconcileStalePostTargets();
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (e: any) {
    console.error("[social-reconcile] erro:", e?.message ?? e);
    return new Response("error", { status: 500 });
  }
}

export const Route = createFileRoute("/api/public/social-reconcile")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!authorized(request)) return new Response("unauthorized", { status: 401 });
        return run();
      },
      POST: async ({ request }) => {
        if (!authorized(request)) return new Response("unauthorized", { status: 401 });
        return run();
      },
    },
  },
});
