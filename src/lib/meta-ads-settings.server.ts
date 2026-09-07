import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const META_ADS_SETTING_KEYS = [
  "meta_pixel_id",
  "meta_capi_access_token",
  "meta_capi_test_event_code",
] as const;

export type MetaAdsSettingKey = (typeof META_ADS_SETTING_KEYS)[number];

export type MetaAdsRuntimeConfig = {
  META_PIXEL_ID: string;
  META_CAPI_ACCESS_TOKEN: string;
  META_CAPI_TEST_EVENT_CODE: string;
};

const DB_TO_ENV: Record<MetaAdsSettingKey, keyof MetaAdsRuntimeConfig> = {
  meta_pixel_id: "META_PIXEL_ID",
  meta_capi_access_token: "META_CAPI_ACCESS_TOKEN",
  meta_capi_test_event_code: "META_CAPI_TEST_EVENT_CODE",
};

let cache: { cfg: MetaAdsRuntimeConfig; expiresAt: number } | null = null;
const TTL_MS = 30_000;

function emptyConfig(): MetaAdsRuntimeConfig {
  return {
    META_PIXEL_ID: "",
    META_CAPI_ACCESS_TOKEN: "",
    META_CAPI_TEST_EVENT_CODE: "",
  };
}

function fromEnv(): MetaAdsRuntimeConfig {
  const env = process.env;
  return {
    META_PIXEL_ID: env.META_PIXEL_ID?.trim() ?? "",
    META_CAPI_ACCESS_TOKEN: env.META_CAPI_ACCESS_TOKEN?.trim() ?? "",
    META_CAPI_TEST_EVENT_CODE: env.META_CAPI_TEST_EVENT_CODE?.trim() ?? "",
  };
}

export function invalidateMetaAdsSettingsCache(): void {
  cache = null;
}

export async function loadMetaAdsConfig(): Promise<MetaAdsRuntimeConfig> {
  const now = Date.now();
  if (cache && cache.expiresAt > now) return cache.cfg;

  const fallback = fromEnv();
  const { data } = await supabaseAdmin
    .from("global_settings")
    .select("key,value")
    .in("key", [...META_ADS_SETTING_KEYS]);

  const cfg = emptyConfig();
  for (const key of META_ADS_SETTING_KEYS) {
    const envKey = DB_TO_ENV[key];
    cfg[envKey] = fallback[envKey];
  }
  for (const row of data ?? []) {
    const key = (row as { key: string }).key as MetaAdsSettingKey;
    const envKey = DB_TO_ENV[key];
    if (!envKey) continue;
    const value = ((row as { value?: string | null }).value ?? "").trim();
    if (value) cfg[envKey] = value;
  }

  cache = { cfg, expiresAt: now + TTL_MS };
  return cfg;
}

export async function saveMetaAdsSettings(
  patch: Partial<Record<MetaAdsSettingKey, string>>,
): Promise<void> {
  const rows = Object.entries(patch)
    .filter((entry): entry is [MetaAdsSettingKey, string] => {
      const [key, value] = entry;
      return (
        (META_ADS_SETTING_KEYS as readonly string[]).includes(key) && typeof value === "string"
      );
    })
    .map(([key, value]) => ({
      key,
      value: value.trim(),
      updated_at: new Date().toISOString(),
    }));
  if (rows.length === 0) return;
  const { error } = await supabaseAdmin.from("global_settings").upsert(rows, { onConflict: "key" });
  if (error) throw new Error(error.message);
  invalidateMetaAdsSettingsCache();
}
