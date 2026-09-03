/**
 * Checagem read-only: chave anônima sem login não lê tabelas nem lista Storage.
 * npx tsx --env-file=.env scripts/verify-anon-access.ts
 */
import { createClient } from "@supabase/supabase-js";

const URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SERVICE =
  process.env.APP_SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!URL || !ANON || !SERVICE) {
  console.error("Faltam VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY / service role");
  process.exit(1);
}

const anon = createClient(URL, ANON, { auth: { persistSession: false } });
const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });

async function main() {
  const tables = [
    "contacts",
    "messages",
    "appointments",
    "services",
    "profiles",
    "global_settings",
    "whatsapp_instances",
  ];
  let failed = 0;
  for (const t of tables) {
    const { data, error } = await anon.from(t).select("*").limit(5);
    const n = data?.length ?? 0;
    const ok = n === 0;
    if (!ok) failed++;
    console.log(
      `${ok ? "ok" : "FAIL"} anon ${t}: ${n} linhas${error ? ` (${error.message})` : ""}`,
    );
  }

  const { data: buckets, error: bErr } = await admin.storage.listBuckets();
  if (bErr) {
    console.log("FAIL listBuckets", bErr.message);
    failed++;
  } else {
    for (const b of buckets ?? []) {
      console.log(`bucket ${b.id} public=${b.public}`);
      const { data: listed, error: lErr } = await anon.storage.from(b.id).list("", { limit: 5 });
      const n = listed?.length ?? 0;
      const listBlocked = n === 0;
      if (!listBlocked) failed++;
      console.log(
        `  ${listBlocked ? "ok" : "FAIL"} anon list: ${n} objetos${lErr ? ` (${lErr.message})` : ""}`,
      );
    }
  }

  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
