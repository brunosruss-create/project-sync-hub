import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolveWorkspaceOwnerId } from "@/lib/workspace.server";
import { loadTemplate } from "@/lib/booking-confirmation.server";
import {
  NATIVE_META_MESSAGE_KEYS,
  isNativeMetaMessageKey,
  type NativeMetaMessageKey,
  type NativeTemplateStatus,
} from "@/lib/meta-automation-template";
import {
  findConnectedWhatsAppCloudAccount,
  listNativeTemplateRows,
  submitNativeMetaTemplatesForOwner,
  syncNativeTemplateStatusFromMeta,
} from "@/lib/meta-native-templates.server";

export type NativeMetaTemplateUi = {
  key: NativeMetaMessageKey;
  status: NativeTemplateStatus;
  sourceChanged: boolean;
  rejectionReason: string | null;
  currentText: string;
};

function humanRejection(raw: string | null): string | null {
  if (!raw?.trim()) return null;
  const t = raw.trim();
  if (/[áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ]/.test(t) || /\b(recus|texto|variáv)/i.test(t)) return t;
  return "A Meta recusou este texto. Ajuste a mensagem e envie de novo.";
}

export const getNativeMetaTemplateStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const acc = await findConnectedWhatsAppCloudAccount(ownerId);
    if (!acc) {
      return { connected: false as const, templates: [] as NativeMetaTemplateUi[] };
    }

    try {
      await syncNativeTemplateStatusFromMeta(ownerId);
    } catch (e) {
      console.warn("[native-meta] sync na leitura falhou:", (e as Error)?.message ?? e);
    }

    const rows = await listNativeTemplateRows(ownerId);
    const byKey = new Map(rows.map((r) => [r.message_key, r]));
    const templates: NativeMetaTemplateUi[] = [];
    for (const key of NATIVE_META_MESSAGE_KEYS) {
      const tpl = await loadTemplate(ownerId, key);
      const row = byKey.get(key);
      templates.push({
        key,
        status: row?.status ?? "not_sent",
        sourceChanged: !!row && row.source_text !== tpl.text,
        rejectionReason: humanRejection(row?.rejection_reason ?? null),
        currentText: tpl.text,
      });
    }
    return { connected: true as const, templates };
  });

const submitInput = z.object({
  keys: z
    .array(
      z.enum([
        "booking_confirmed",
        "booking_rescheduled",
        "booking_cancelled",
        "booking_reminder",
        "csat_survey",
      ]),
    )
    .optional(),
});

export const submitNativeMetaTemplates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => submitInput.parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const keys = (data.keys ?? []).filter(isNativeMetaMessageKey);
    return submitNativeMetaTemplatesForOwner({
      ownerUserId: ownerId,
      keys: keys.length ? keys : undefined,
    });
  });
