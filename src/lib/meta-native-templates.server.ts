import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { zernio } from "@/lib/zernio.server";
import { toZernioTemplateComponents, translateMetaTemplateError } from "@/lib/whatsapp-cloud-template";
import {
  convertCopyToMetaBody,
  effectiveMessageText,
  isNativeMetaMessageKey,
  mapMetaApiStatus,
  META_TEMPLATE_LANGUAGE,
  MetaTemplateCopyError,
  NATIVE_META_REQUIRED_KEYS,
  nextNativeTemplateName,
  type NativeMetaMessageKey,
  type NativeTemplateStatus,
} from "@/lib/meta-automation-template";

const COPY_COLS: Record<NativeMetaMessageKey, string> = {
  booking_confirmed: "msg_booking_confirmed_text",
  booking_rescheduled: "msg_booking_rescheduled_text",
  booking_cancelled: "msg_booking_cancelled_text",
  booking_reminder: "msg_booking_reminder_text",
  csat_survey: "msg_csat_text",
};

async function loadCopyText(ownerId: string, key: NativeMetaMessageKey): Promise<string> {
  const col = COPY_COLS[key];
  const { data } = await supabaseAdmin.from("profiles").select(col).eq("id", ownerId).maybeSingle();
  const stored = (data as Record<string, unknown> | null)?.[col];
  return effectiveMessageText(key, typeof stored === "string" ? stored : "");
}

export type NativeTemplateRow = {
  message_key: NativeMetaMessageKey;
  template_name: string;
  language: string;
  status: NativeTemplateStatus;
  source_text: string;
  param_keys: string[];
  rejection_reason: string | null;
};

export async function findConnectedWhatsAppCloudAccount(
  ownerUserId: string,
): Promise<{ accountId: string } | null> {
  const { data } = await supabaseAdmin
    .from("zernio_accounts")
    .select("account_id,status")
    .eq("owner_user_id", ownerUserId)
    .eq("platform", "whatsapp")
    .maybeSingle();
  if (!data?.account_id || data.status !== "connected") return null;
  return { accountId: data.account_id as string };
}

export async function listNativeTemplateRows(
  ownerUserId: string,
): Promise<NativeTemplateRow[]> {
  const { data, error } = await supabaseAdmin
    .from("whatsapp_cloud_native_templates")
    .select("message_key,template_name,language,status,source_text,param_keys,rejection_reason")
    .eq("owner_user_id", ownerUserId);
  if (error) {
    console.warn("[native-meta] list falhou:", error.message);
    return [];
  }
  const rows: NativeTemplateRow[] = [];
  for (const r of data ?? []) {
    const key = String((r as { message_key?: string }).message_key ?? "");
    if (!isNativeMetaMessageKey(key)) continue;
    const status = String((r as { status?: string }).status ?? "not_sent") as NativeTemplateStatus;
    rows.push({
      message_key: key,
      template_name: String((r as { template_name?: string }).template_name ?? ""),
      language: String((r as { language?: string }).language ?? META_TEMPLATE_LANGUAGE),
      status: (
        ["not_sent", "pending", "approved", "rejected", "paused"] as string[]
      ).includes(status)
        ? status
        : "not_sent",
      source_text: String((r as { source_text?: string }).source_text ?? ""),
      param_keys: Array.isArray((r as { param_keys?: string[] }).param_keys)
        ? ((r as { param_keys: string[] }).param_keys)
        : [],
      rejection_reason: (r as { rejection_reason?: string | null }).rejection_reason ?? null,
    });
  }
  return rows;
}

export async function loadApprovedNativeTemplate(
  ownerUserId: string,
  key: NativeMetaMessageKey,
): Promise<{ template_name: string; language: string; param_keys: string[] } | null> {
  const { data } = await supabaseAdmin
    .from("whatsapp_cloud_native_templates")
    .select("template_name,language,status,param_keys")
    .eq("owner_user_id", ownerUserId)
    .eq("message_key", key)
    .maybeSingle();
  if (!data || (data as { status?: string }).status !== "approved") return null;
  const name = String((data as { template_name?: string }).template_name ?? "");
  if (!name) return null;
  return {
    template_name: name,
    language: String((data as { language?: string }).language ?? META_TEMPLATE_LANGUAGE),
    param_keys: Array.isArray((data as { param_keys?: string[] }).param_keys)
      ? ((data as { param_keys: string[] }).param_keys)
      : [],
  };
}

function looksLikeAlreadyExists(err: unknown): boolean {
  const msg = String((err as Error)?.message ?? err ?? "").toLowerCase();
  return (
    msg.includes("already exists") ||
    msg.includes("duplicate") ||
    msg.includes("já existe") ||
    msg.includes("already been taken")
  );
}

async function upsertNativeRow(
  ownerUserId: string,
  row: {
    message_key: NativeMetaMessageKey;
    template_name: string;
    language: string;
    status: NativeTemplateStatus;
    source_text: string;
    param_keys: string[];
    rejection_reason: string | null;
  },
) {
  const { error } = await supabaseAdmin.from("whatsapp_cloud_native_templates").upsert(
    {
      owner_user_id: ownerUserId,
      message_key: row.message_key,
      template_name: row.template_name,
      language: row.language,
      status: row.status,
      source_text: row.source_text,
      param_keys: row.param_keys,
      rejection_reason: row.rejection_reason,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "owner_user_id,message_key" },
  );
  if (error) throw new Error(`Falha ao gravar modelo: ${error.message}`);
}

export type SubmitNativeResult = {
  key: NativeMetaMessageKey;
  ok: boolean;
  status: NativeTemplateStatus;
  error?: string;
};

export async function submitNativeMetaTemplatesForOwner(args: {
  ownerUserId: string;
  keys?: NativeMetaMessageKey[];
}): Promise<{ results: SubmitNativeResult[] }> {
  const acc = await findConnectedWhatsAppCloudAccount(args.ownerUserId);
  if (!acc) {
    throw new Error("Conecte o WhatsApp oficial em Integrações antes de enviar para a Meta.");
  }

  const keys = args.keys?.length
    ? args.keys.filter(isNativeMetaMessageKey)
    : [...NATIVE_META_REQUIRED_KEYS];
  const existing = await listNativeTemplateRows(args.ownerUserId);
  const byKey = new Map(existing.map((r) => [r.message_key, r]));
  const results: SubmitNativeResult[] = [];

  for (const key of keys) {
    const sourceText = await loadCopyText(args.ownerUserId, key);
    const prev = byKey.get(key) ?? null;
    const sourceChanged = !prev || prev.source_text !== sourceText;

    if (prev?.status === "pending" && !sourceChanged) {
      results.push({ key, ok: true, status: "pending" });
      continue;
    }

    let converted;
    try {
      converted = convertCopyToMetaBody(sourceText, key);
    } catch (e) {
      const msg = e instanceof MetaTemplateCopyError ? e.message : "Texto inválido para a Meta.";
      results.push({ key, ok: false, status: prev?.status ?? "not_sent", error: msg });
      continue;
    }

    const templateName = nextNativeTemplateName({
      key,
      currentName: prev?.template_name ?? null,
      status: prev?.status ?? null,
      sourceChanged,
    });

    const components = toZernioTemplateComponents([
      {
        type: "BODY",
        text: converted.body,
        ...(converted.examples.length
          ? { example: { body_text: [converted.examples] } }
          : {}),
      },
    ]);

    try {
      try {
        await zernio.createWhatsAppTemplate({
          accountId: acc.accountId,
          name: templateName,
          category: "UTILITY",
          language: META_TEMPLATE_LANGUAGE,
          components,
        });
      } catch (e) {
        if (!looksLikeAlreadyExists(e)) throw e;
        await zernio.patchWhatsAppTemplate(templateName, {
          accountId: acc.accountId,
          language: META_TEMPLATE_LANGUAGE,
          components,
        });
      }

      await upsertNativeRow(args.ownerUserId, {
        message_key: key,
        template_name: templateName,
        language: META_TEMPLATE_LANGUAGE,
        status: "pending",
        source_text: sourceText,
        param_keys: converted.paramKeys,
        rejection_reason: null,
      });
      results.push({ key, ok: true, status: "pending" });
    } catch (e) {
      const msg = translateMetaTemplateError(String((e as Error)?.message ?? e));
      results.push({
        key,
        ok: false,
        status: prev?.status ?? "not_sent",
        error: msg,
      });
    }
  }

  return { results };
}

function firstString(...vals: unknown[]): string | null {
  for (const v of vals) if (typeof v === "string" && v.trim()) return v.trim();
  return null;
}

/** Atualiza status local a partir do webhook da Zernio. Retorna true se gravou. */
export async function applyWhatsAppTemplateStatusUpdate(payload: unknown): Promise<boolean> {
  const p = (payload ?? {}) as Record<string, unknown>;
  const tpl = (p.template ?? p.data ?? p) as Record<string, unknown>;
  const name = firstString(tpl?.name, p.name);
  const rawStatus = firstString(tpl?.status, p.status);
  const status = mapMetaApiStatus(rawStatus);
  if (!name || !status || status === "not_sent") return false;

  const acct = (p.account ?? {}) as Record<string, unknown>;
  const accountId = firstString(acct.accountId, acct.id, p.accountId);
  const reason = firstString(p.reason, tpl.rejected_reason, tpl.rejection_reason, p.message);

  let ownerId: string | null = null;
  if (accountId) {
    const { data } = await supabaseAdmin
      .from("zernio_accounts")
      .select("owner_user_id")
      .eq("account_id", accountId)
      .maybeSingle();
    ownerId = (data as { owner_user_id?: string } | null)?.owner_user_id ?? null;
  }

  let q = supabaseAdmin
    .from("whatsapp_cloud_native_templates")
    .update({
      status,
      rejection_reason: status === "rejected" ? reason : null,
      updated_at: new Date().toISOString(),
    })
    .eq("template_name", name);
  if (ownerId) q = q.eq("owner_user_id", ownerId);
  const { data, error } = await q.select("id");
  if (error) {
    console.warn("[native-meta] webhook status falhou:", error.message);
    return false;
  }
  return Array.isArray(data) && data.length > 0;
}

function templatesFromList(raw: unknown): Array<{ name: string; status: string | null }> {
  const obj = raw as Record<string, unknown> | null;
  const arr: unknown[] = Array.isArray(raw)
    ? raw
    : Array.isArray(obj?.templates)
      ? (obj!.templates as unknown[])
      : Array.isArray(obj?.data)
        ? (obj!.data as unknown[])
        : [];
  return arr.map((t) => {
    const row = (t ?? {}) as Record<string, unknown>;
    return {
      name: String(row.name ?? ""),
      status: row.status != null ? String(row.status) : null,
    };
  });
}

/** Rede de segurança: alinha status local com o que a Meta devolve na listagem. */
export async function syncNativeTemplateStatusFromMeta(ownerUserId: string): Promise<void> {
  const acc = await findConnectedWhatsAppCloudAccount(ownerUserId);
  if (!acc) return;
  const rows = await listNativeTemplateRows(ownerUserId);
  if (rows.length === 0) return;
  let listed: Array<{ name: string; status: string | null }> = [];
  try {
    listed = templatesFromList(await zernio.listTemplates(acc.accountId));
  } catch (e) {
    console.warn("[native-meta] listTemplates falhou:", (e as Error)?.message ?? e);
    return;
  }
  const byName = new Map(listed.filter((t) => t.name).map((t) => [t.name, t.status]));
  for (const row of rows) {
    const mapped = mapMetaApiStatus(byName.get(row.template_name) ?? null);
    if (!mapped || mapped === row.status) continue;
    await supabaseAdmin
      .from("whatsapp_cloud_native_templates")
      .update({
        status: mapped,
        rejection_reason: mapped === "rejected" ? row.rejection_reason : null,
        updated_at: new Date().toISOString(),
      })
      .eq("owner_user_id", ownerUserId)
      .eq("message_key", row.message_key);
  }
}
