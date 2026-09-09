/** Leitura só: mostra o estado das contas Zernio de um workspace no NOSSO banco.
 *  npx tsx scripts/zernio-diagnose.ts 491da44f
 */
import { createClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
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
      process.env[key] = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    }
  }
}

async function main() {
  loadEnvFiles();
  const url = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL ?? "";
  const key =
    process.env.APP_SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    "";
  if (!url || !key) throw new Error("Falta SUPABASE_URL / SERVICE_ROLE no .env");
  const needle = (process.argv[2] ?? "491da44f").toLowerCase();
  const db = createClient(url, key, { auth: { persistSession: false } });

  const { data: chat } = await db
    .from("zernio_accounts")
    .select("owner_user_id,platform,account_id,status,zernio_profile_id");
  const { data: social } = await db
    .from("social_account_connections")
    .select("owner_user_id,platform,account_id,status,zernio_profile_id");

  const match = (r: any) =>
    typeof r.owner_user_id === "string" && r.owner_user_id.toLowerCase().startsWith(needle);

  console.log("=== zernio_accounts (chat) ===");
  for (const r of (chat ?? []).filter(match)) {
    console.log(
      r.platform.padEnd(10),
      String(r.status).padEnd(13),
      "acc=" + (r.account_id ? String(r.account_id).slice(0, 10) : "null"),
      "prof=" + (r.zernio_profile_id ? String(r.zernio_profile_id).slice(0, 10) : "null"),
    );
  }
  console.log("=== social_account_connections (publicacao) ===");
  for (const r of (social ?? []).filter(match)) {
    console.log(
      r.platform.padEnd(10),
      String(r.status).padEnd(13),
      "acc=" + (r.account_id ? String(r.account_id).slice(0, 10) : "null"),
      "prof=" + (r.zernio_profile_id ? String(r.zernio_profile_id).slice(0, 10) : "null"),
    );
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
