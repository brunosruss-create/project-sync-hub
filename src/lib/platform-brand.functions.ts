import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const BUCKET = "platform-brand";
const KEYS = [
  "brand_logo_url",
  "brand_logo_dark_url",
  "brand_mark_url",
  "brand_mark_dark_url",
  "brand_font_url",
] as const;
const MAX_BYTES = 2_000_000;

async function assertSuperAdmin(userId: string) {
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "super_admin")
    .maybeSingle();
  if (!data) throw new Error("Acesso negado");
}

export type PlatformBrand = {
  logoUrl: string | null;
  logoDarkUrl: string | null;
  markUrl: string | null;
  markDarkUrl: string | null;
  fontUrl: string | null;
};

export type BrandAssetKind = "logo" | "logo_dark" | "mark" | "mark_dark" | "font";

function mapSettings(rows: Array<{ key: string; value: string | null }> | null): PlatformBrand {
  const map = new Map((rows ?? []).map((r) => [r.key, (r.value ?? "").trim()]));
  const v = (k: string) => {
    const s = map.get(k) ?? "";
    return s.length > 0 ? s : null;
  };
  return {
    logoUrl: v("brand_logo_url"),
    logoDarkUrl: v("brand_logo_dark_url"),
    markUrl: v("brand_mark_url"),
    markDarkUrl: v("brand_mark_dark_url"),
    fontUrl: v("brand_font_url"),
  };
}

function settingKey(kind: BrandAssetKind) {
  if (kind === "logo") return "brand_logo_url";
  if (kind === "logo_dark") return "brand_logo_dark_url";
  if (kind === "mark") return "brand_mark_url";
  if (kind === "mark_dark") return "brand_mark_dark_url";
  return "brand_font_url";
}

function pathPrefix(kind: BrandAssetKind) {
  return kind.replace("_", "-");
}

export const getPlatformBrand = createServerFn({ method: "POST" }).handler(async () => {
  const { data, error } = await supabaseAdmin
    .from("global_settings")
    .select("key,value")
    .in("key", KEYS as unknown as string[]);
  if (error) throw new Error(error.message);
  return mapSettings(data);
});

const KIND = z.enum(["logo", "logo_dark", "mark", "mark_dark", "font"]);

function extFor(kind: BrandAssetKind, filename: string, mime: string): string {
  const lower = filename.toLowerCase();
  const m = (mime || "").toLowerCase();
  if (kind === "font") {
    if (lower.endsWith(".woff2") || m.includes("woff2")) return "woff2";
    if (lower.endsWith(".woff") || m.includes("woff")) return "woff";
    if (lower.endsWith(".otf") || m.includes("otf")) return "otf";
    if (lower.endsWith(".ttf") || m.includes("ttf") || m.includes("font")) return "ttf";
    throw new Error("Fonte: use .woff2, .woff, .ttf ou .otf.");
  }
  if (lower.endsWith(".svg") || m.includes("svg")) return "svg";
  if (lower.endsWith(".webp") || m.includes("webp")) return "webp";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg") || m.includes("jpeg")) return "jpg";
  if (lower.endsWith(".png") || m.includes("png")) return "png";
  throw new Error("Logo: use PNG, SVG, WebP ou JPEG.");
}

function contentTypeFor(ext: string, mime: string): string {
  if (mime && mime !== "application/octet-stream") return mime;
  if (ext === "svg") return "image/svg+xml";
  if (ext === "png") return "image/png";
  if (ext === "jpg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  if (ext === "woff2") return "font/woff2";
  if (ext === "woff") return "font/woff";
  if (ext === "ttf") return "font/ttf";
  if (ext === "otf") return "font/otf";
  return "application/octet-stream";
}

export const beginPlatformBrandUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        kind: KIND,
        filename: z.string().min(1).max(120),
        mime: z.string().max(80).optional(),
        size: z.number().int().positive(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.userId);
    if (data.size > MAX_BYTES) throw new Error("Arquivo acima de 2 MB. Comprima ou use SVG.");
    const ext = extFor(data.kind, data.filename, data.mime ?? "");
    const path = `${pathPrefix(data.kind)}.${ext}`;
    const contentType = contentTypeFor(ext, data.mime ?? "");
    const { data: signed, error } = await supabaseAdmin.storage
      .from(BUCKET)
      .createSignedUploadUrl(path, { upsert: true });
    if (error || !signed?.signedUrl || !signed.token) {
      throw new Error(error?.message ?? "Não foi possível assinar o upload.");
    }
    return { path, token: signed.token, signedUrl: signed.signedUrl, contentType };
  });

export const finishPlatformBrandUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ kind: KIND, path: z.string().min(1).max(80) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.userId);
    const prefix = pathPrefix(data.kind);
    if (!data.path.startsWith(`${prefix}.`)) throw new Error("Arquivo inválido.");
    const pub = supabaseAdmin.storage.from(BUCKET).getPublicUrl(data.path).data.publicUrl;
    const url = `${pub}?v=${Date.now()}`;
    const { error } = await supabaseAdmin.from("global_settings").upsert(
      { key: settingKey(data.kind), value: url, updated_at: new Date().toISOString() },
      { onConflict: "key" },
    );
    if (error) throw new Error(error.message);
    return { url };
  });

export const clearPlatformBrandAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ kind: KIND }).parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.userId);
    const { error } = await supabaseAdmin
      .from("global_settings")
      .update({ value: "", updated_at: new Date().toISOString() })
      .eq("key", settingKey(data.kind));
    if (error) throw new Error(error.message);
    return { ok: true };
  });
