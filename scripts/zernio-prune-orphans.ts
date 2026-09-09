/**
 * Lista contas na Zernio de um workspace e apaga as que o ChatZen já
 * desconectou (para parar o relógio). Mantém whatsapp + instagram se ainda
 * estiverem connected localmente.
 *
 * Uso:
 *   npx tsx scripts/zernio-prune-orphans.ts
 *   npx tsx scripts/zernio-prune-orphans.ts 491da44f
 */
import { createClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ZERNIO_BASE = "https://zernio.com/api/v1";
const KEEP_IF_LOCAL_CONNECTED = new Set(["whatsapp", "instagram"]);

function loadEnvFiles(): void {
  for (const name of [".env", ".env.local"]) {
    const path = resolve(REPO_ROOT, name);
    if (!existsSync(path)) continue;
    for (const rawLine of readFileSync(path, "utf8").split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      if (process.env[key]) continue;
      process.env[key] = line
        .slice(eq + 1)
        .trim()
        .replace(/^["']|["']$/g, "");
    }
  }
}

function extractAccountId(a: any): string | null {
  return (
    (typeof a?.accountId === "string" && a.accountId) ||
    (typeof a?._id === "string" && a._id) ||
    (typeof a?.id === "string" && a.id) ||
    null
  );
}

function extractPlatform(a: any): string {
  const p = a?.platform ?? a?.provider ?? "";
  return typeof p === "string" ? p.toLowerCase() : "";
}

async function zernioCall(key: string, path: string, init?: RequestInit): Promise<any> {
  const res = await fetch(`${ZERNIO_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const detail = data?.error?.message ?? data?.message ?? data?.error;
    throw new Error(
      (typeof detail === "string" && detail) || `Zernio ${res.status}`,
    );
  }
  return data;
}

async function main() {
  loadEnvFiles();
  const zernioKey = (process.env.ZERNIO_API_KEY ?? "").trim();
  const supabaseUrl = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? "";
  const supabaseKey =
    process.env.APP_SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SERVICE_KEY ??
    "";
  if (!zernioKey) throw new Error("Falta ZERNIO_API_KEY");
  if (!supabaseUrl || !supabaseKey) throw new Error("Falta SUPABASE_URL / SERVICE_ROLE");

  const needle = (process.argv[2] ?? "491da44f").toLowerCase();
  const db = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });

  const { data: chatRows, error: chatErr } = await db
    .from("zernio_accounts")
    .select("owner_user_id,platform,account_id,status,username")
    .eq("status", "connected");
  if (chatErr) throw new Error(chatErr.message);

  const owners = new Set(
    (chatRows ?? [])
      .map((r: any) => r.owner_user_id as string)
      .filter((id) => typeof id === "string" && id.toLowerCase().startsWith(needle)),
  );
  if (owners.size === 0) {
    throw new Error(`Nenhum owner connected começando com ${needle}`);
  }
  if (owners.size > 1) {
    throw new Error(`Mais de um owner para ${needle}: ${[...owners].join(", ")}`);
  }
  const ownerId = [...owners][0];
  console.log("workspace", ownerId.slice(0, 13) + "…");

  const { data: socialRows, error: socialErr } = await db
    .from("social_account_connections")
    .select("platform,account_id,status")
    .eq("owner_user_id", ownerId)
    .eq("status", "connected");
  if (socialErr) throw new Error(socialErr.message);

  const keepIds = new Set<string>();
  for (const row of [...(chatRows ?? []).filter((r: any) => r.owner_user_id === ownerId), ...(socialRows ?? [])]) {
    const platform = String((row as any).platform ?? "").toLowerCase();
    const id = (row as any).account_id;
    if (KEEP_IF_LOCAL_CONNECTED.has(platform) && typeof id === "string" && id) {
      keepIds.add(id);
    }
  }
  console.log("manter local connected:", [...keepIds].map((id) => id.slice(0, 8)).join(", ") || "(nenhum)");

  const profiles = await zernioCall(zernioKey, "/profiles");
  const list: any[] = Array.isArray(profiles?.profiles) ? profiles.profiles : [];
  const wanted = `zapflow:${ownerId}`;
  const profile = list.find((p) => p?.name === wanted);
  if (!profile?._id) throw new Error(`Profile Zernio não achado: ${wanted}`);
  console.log("profile", profile.name);

  const remote = await zernioCall(
    zernioKey,
    `/accounts?profileId=${encodeURIComponent(profile._id)}`,
  );
  const remoteList: any[] = Array.isArray(remote?.accounts)
    ? remote.accounts
    : Array.isArray(remote)
      ? remote
      : [];

  let deleted = 0;
  for (const a of remoteList) {
    const accountId = extractAccountId(a);
    const platform = extractPlatform(a);
    if (!accountId) continue;
    const keep = KEEP_IF_LOCAL_CONNECTED.has(platform);
    console.log(
      keep ? "KEEP " : "DROP ",
      platform || "?",
      accountId.slice(0, 8) + "…",
    );
    if (keep) continue;
    try {
      await zernioCall(zernioKey, `/accounts/${encodeURIComponent(accountId)}`, {
        method: "DELETE",
      });
      deleted += 1;
    } catch (e: any) {
      if (!/404|not found/i.test(String(e?.message ?? e))) throw e;
      console.log("  já não existia");
    }
  }

  const now = new Date().toISOString();
  await db
    .from("social_account_connections")
    .update({ status: "disconnected", account_id: null, updated_at: now })
    .eq("owner_user_id", ownerId)
    .in("platform", ["facebook", "tiktok", "youtube"]);
  await db
    .from("zernio_accounts")
    .update({ status: "disconnected", account_id: null })
    .eq("owner_user_id", ownerId)
    .eq("platform", "facebook");

  console.log("apagadas na Zernio:", deleted);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
