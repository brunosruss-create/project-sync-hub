import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { zernioPublishing, getSocialProfileId } from "@/lib/zernio-publishing.server";
import { zernio } from "@/lib/zernio.server";
import {
  listWorkspaceSocialAccountIds,
  listWorkspaceInboxAccountIds,
} from "@/lib/zernio-tenant.server";

const PeriodSchema = z.object({
  period: z.enum(["today", "7d", "30d"]),
  platform: z.string().optional(),
});

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function periodToDateRange(period: "today" | "7d" | "30d"): { fromDate: string; toDate: string } {
  const to = new Date();
  const from = new Date();
  if (period === "today") from.setHours(0, 0, 0, 0);
  else if (period === "7d") from.setDate(from.getDate() - 6);
  else from.setDate(from.getDate() - 29);
  return { fromDate: isoDate(from), toDate: isoDate(to) };
}

function n(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0;
}

function belongsToTenant(row: any, accountIds: Set<string>): boolean {
  if (accountIds.size === 0) return false;
  if (typeof row?.accountId === "string" && accountIds.has(row.accountId)) return true;
  const plats = row?.platformAnalytics;
  if (Array.isArray(plats)) {
    return plats.some((p: any) => typeof p?.accountId === "string" && accountIds.has(p.accountId));
  }
  return false;
}

function postsFromAnalytics(raw: any): any[] {
  if (Array.isArray(raw?.posts)) return raw.posts;
  if (Array.isArray(raw?.data)) return raw.data;
  if (Array.isArray(raw?.items)) return raw.items;
  if (Array.isArray(raw) && raw[0]?.analytics) return raw;
  return [];
}

export const getSocialNetworkReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => PeriodSchema.parse(input))
  .handler(async ({ data, context }) => {
    const accountIds = await listWorkspaceSocialAccountIds(context.userId);
    const allowed = new Set(accountIds);
    const { fromDate, toDate } = periodToDateRange(data.period);
    if (allowed.size === 0) {
      return {
        empty: true as const,
        reason: "Nenhuma rede conectada neste workspace.",
        fromDate,
        toDate,
        syncedAt: null as string | null,
        overview: { impressions: 0, reach: 0, engagement: 0, posts: 0 },
        bestPost: null as null,
        posts: [] as Array<Record<string, unknown>>,
        exportRows: [] as Array<Record<string, string | number>>,
      };
    }

    const profileId = await getSocialProfileId(context.userId);
    const raw = await zernioPublishing.getAnalytics({
      profileId,
      fromDate,
      toDate,
      platform: data.platform && data.platform !== "all" ? data.platform : undefined,
      limit: 50,
      sortBy: "engagement",
    });

    const pending = raw?.status === "pending" || raw?.syncStatus === "pending";
    const all = postsFromAnalytics(raw).filter((p) => belongsToTenant(p, allowed));
    let impressions = 0;
    let reach = 0;
    let engagement = 0;
    let syncedAt: string | null = null;
    const posts = all.map((p) => {
      const a = p.analytics ?? {};
      impressions += n(a.impressions);
      reach += n(a.reach);
      const eng = n(a.likes) + n(a.comments) + n(a.shares) + n(a.saves);
      engagement += eng;
      const lu = a.lastUpdated ?? p.analytics?.lastUpdated;
      if (typeof lu === "string" && (!syncedAt || lu > syncedAt)) syncedAt = lu;
      return {
        id: p.postId ?? p.id,
        caption: String(p.content ?? p.caption ?? "").slice(0, 80),
        platform: p.platform ?? p.platformAnalytics?.[0]?.platform ?? "",
        impressions: n(a.impressions),
        reach: n(a.reach),
        likes: n(a.likes),
        comments: n(a.comments),
        engagement: n(a.engagementRate),
        thumbnailUrl: p.thumbnailUrl ?? null,
      };
    });
    posts.sort((a, b) => b.reach - a.reach);
    const bestPost = posts[0] ?? null;
    const ov = raw?.overview ?? {};
    return {
      empty: posts.length === 0,
      reason: pending ? "A Zernio ainda está sincronizando métricas." : null,
      fromDate,
      toDate,
      syncedAt,
      overview: {
        impressions: n(ov.impressions) || impressions,
        reach: n(ov.reach) || reach,
        engagement: n(ov.engagement) || engagement,
        posts: posts.length,
      },
      bestPost,
      posts: posts.slice(0, 20),
      exportRows: posts.map((p) => ({
        caption: p.caption,
        plataforma: p.platform,
        alcance: p.reach,
        impressoes: p.impressions,
        curtidas: p.likes,
        comentarios: p.comments,
      })),
    };
  });

export const getInboxAnalyticsReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => PeriodSchema.parse(input))
  .handler(async ({ data, context }) => {
    const accountIds = await listWorkspaceInboxAccountIds(context.userId);
    const { fromDate, toDate } = periodToDateRange(data.period);
    if (accountIds.length === 0) {
      return {
        empty: true as const,
        reason: "Nenhum canal de conversa (Cloud/IG/Messenger) neste workspace.",
        fromDate,
        toDate,
        syncedAt: null as string | null,
        kpis: { inbound: 0, outbound: 0, conversations: 0 },
        series: [] as Array<{ d: string; inbound: number; outbound: number }>,
        byPlatform: [] as Array<{ platform: string; count: number }>,
        exportRows: [] as Array<Record<string, string | number>>,
      };
    }

    const profileId = await getSocialProfileId(context.userId);
    const raw = await zernio.getInboxVolume({
      profileId,
      fromDate,
      toDate,
      platform: data.platform && data.platform !== "all" ? data.platform : undefined,
    });

    const seriesRaw = raw?.series ?? raw?.daily ?? raw?.volume ?? [];
    const series = (Array.isArray(seriesRaw) ? seriesRaw : []).map((row: any) => ({
      d: String(row.date ?? row.d ?? row.day ?? ""),
      inbound: n(row.inbound ?? row.received ?? row.in),
      outbound: n(row.outbound ?? row.sent ?? row.out),
    }));
    const kpisSrc = raw?.totals ?? raw?.kpis ?? raw?.summary ?? {};
    const inbound = n(kpisSrc.inbound ?? kpisSrc.received) || series.reduce((s, r) => s + r.inbound, 0);
    const outbound = n(kpisSrc.outbound ?? kpisSrc.sent) || series.reduce((s, r) => s + r.outbound, 0);
    const conversations = n(kpisSrc.conversations ?? kpisSrc.conversationCount ?? raw?.conversationCount);
    const plat = raw?.byPlatform ?? raw?.platforms ?? [];
    const byPlatform = (Array.isArray(plat) ? plat : []).map((p: any) => ({
      platform: String(p.platform ?? p.name ?? ""),
      count: n(p.count ?? p.total ?? p.inbound),
    }));

    return {
      empty: inbound === 0 && outbound === 0,
      reason: null as string | null,
      fromDate,
      toDate,
      syncedAt: typeof raw?.generatedAt === "string" ? raw.generatedAt : null,
      kpis: { inbound, outbound, conversations },
      series,
      byPlatform,
      exportRows: series.map((r) => ({
        data: r.d,
        recebidas: r.inbound,
        enviadas: r.outbound,
      })),
    };
  });
