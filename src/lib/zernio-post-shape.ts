/** Formato real da Zernio: accountId pode ser string ou objeto populado; platforms[] muitas vezes sem _id. */

export function unwrapZernioPost(resp: any): any | null {
  if (!resp || typeof resp !== "object") return null;
  return resp.post ?? resp.data?.post ?? resp.existingPost ?? (resp._id || resp.id ? resp : null);
}

export function zernioAccountId(raw: unknown): string | null {
  if (typeof raw === "string" && raw) return raw;
  if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    const id = o._id ?? o.id;
    return typeof id === "string" && id ? id : null;
  }
  return null;
}

export function zernioPlatformRowId(p: any): string | null {
  const id = p?._id ?? p?.id;
  return typeof id === "string" && id ? id : null;
}

export function matchZernioPlatform(
  platforms: any[] | undefined,
  target: {
    zernioTargetId?: string | null;
    platform?: string | null;
    accountId?: string | null;
  },
): any | null {
  const list = Array.isArray(platforms) ? platforms : [];
  const tid = target.zernioTargetId;
  if (tid) {
    const byId = list.find((p) => zernioPlatformRowId(p) === tid);
    if (byId) return byId;
  }
  const plat = String(target.platform ?? "").toLowerCase();
  const byPlat = plat
    ? list.filter((p) => String(p?.platform ?? "").toLowerCase() === plat)
    : [];
  if (target.accountId) {
    const sameAcc = (p: any) => zernioAccountId(p?.accountId) === target.accountId;
    const hit = byPlat.find(sameAcc) ?? list.find(sameAcc);
    if (hit) return hit;
  }
  if (byPlat.length === 1) return byPlat[0];
  return null;
}

export function interpretZernioPlatform(
  p: any,
  postStatus?: string | null,
): {
  status: "published" | "failed" | null;
  platformPostId: string | null;
  platformPostUrl: string | null;
  publishedAt: string | null;
  errorMessage: string | null;
} {
  const remote = String(p?.status ?? "").toLowerCase();
  const postAgg = String(postStatus ?? "").toLowerCase();
  const platformPostUrl =
    (typeof p?.platformPostUrl === "string" && p.platformPostUrl) ||
    (typeof p?.platform_post_url === "string" && p.platform_post_url) ||
    null;
  const rawId = p?.platformPostId ?? p?.platform_post_id ?? null;
  const platformPostId = typeof rawId === "string" && rawId && !/^https?:/i.test(rawId) ? rawId : null;
  const publishedAt =
    (typeof p?.publishedAt === "string" && p.publishedAt) ||
    (typeof p?.published_at === "string" && p.published_at) ||
    null;
  const errorMessage =
    (typeof p?.errorMessage === "string" && p.errorMessage) ||
    (typeof p?.error === "string" && p.error) ||
    null;

  if (remote === "failed") {
    return { status: "failed", platformPostId, platformPostUrl, publishedAt, errorMessage };
  }
  if (postAgg === "failed" && remote !== "published" && !platformPostUrl && !platformPostId) {
    return { status: "failed", platformPostId, platformPostUrl, publishedAt, errorMessage };
  }
  if (
    remote === "published" ||
    platformPostUrl ||
    platformPostId ||
    postAgg === "published" ||
    (postAgg === "partial" && remote !== "failed")
  ) {
    return {
      status: "published",
      platformPostId,
      platformPostUrl,
      publishedAt,
      errorMessage: null,
    };
  }
  return { status: null, platformPostId, platformPostUrl, publishedAt, errorMessage };
}
