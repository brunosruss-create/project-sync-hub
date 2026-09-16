import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { MESSAGE_DEFAULTS, type MessageKey } from "@/lib/message-defaults";
import { defaultMessageText } from "@/lib/message-defaults-i18n";
import { loadOwnerI18n } from "@/lib/workspace-i18n.server";

const TEMPLATE_COLUMNS = [
  "welcome_message",
  "welcome_message_enabled",
  "ai_out_of_hours_message",
  "ai_out_of_hours_enabled",
  "msg_away_text",
  "msg_away_enabled",
  "msg_transfer_text",
  "msg_transfer_enabled",
  "msg_booking_confirmed_text",
  "msg_booking_confirmed_enabled",
  "msg_booking_rescheduled_text",
  "msg_booking_rescheduled_enabled",
  "msg_booking_cancelled_text",
  "msg_booking_cancelled_enabled",
  "msg_csat_text",
  "msg_csat_enabled",
  "msg_booking_reminder_text",
  "msg_booking_reminder_enabled",
  "msg_booking_reminder_hours_1",
  "msg_booking_reminder_hours_2",
  "msg_booking_reminder_second_enabled",
].join(",");

type Row = Record<string, unknown>;

export type MessageTemplate = {
  key: MessageKey;
  enabled: boolean;
  text: string; // valor atual (vazio = usa default)
};

function rowToTemplates(row: Row | null): Record<MessageKey, MessageTemplate> {
  const r = row ?? {};
  const get = (k: string) => (typeof r[k] === "string" ? (r[k] as string) : "");
  const getBool = (k: string, fallback: boolean) =>
    typeof r[k] === "boolean" ? (r[k] as boolean) : fallback;
  return {
    welcome: {
      key: "welcome",
      enabled: getBool("welcome_message_enabled", false),
      text: get("welcome_message"),
    },
    out_of_hours: {
      key: "out_of_hours",
      enabled: getBool("ai_out_of_hours_enabled", false),
      text: get("ai_out_of_hours_message"),
    },
    away: {
      key: "away",
      enabled: getBool("msg_away_enabled", false),
      text: get("msg_away_text"),
    },
    transfer: {
      key: "transfer",
      enabled: getBool("msg_transfer_enabled", true),
      text: get("msg_transfer_text"),
    },
    booking_confirmed: {
      key: "booking_confirmed",
      enabled: getBool("msg_booking_confirmed_enabled", true),
      text: get("msg_booking_confirmed_text"),
    },
    booking_rescheduled: {
      key: "booking_rescheduled",
      enabled: getBool("msg_booking_rescheduled_enabled", true),
      text: get("msg_booking_rescheduled_text"),
    },
    booking_cancelled: {
      key: "booking_cancelled",
      enabled: getBool("msg_booking_cancelled_enabled", true),
      text: get("msg_booking_cancelled_text"),
    },
    csat_survey: {
      key: "csat_survey",
      enabled: getBool("msg_csat_enabled", false),
      text: get("msg_csat_text"),
    },
    booking_reminder: {
      key: "booking_reminder",
      enabled: getBool("msg_booking_reminder_enabled", false),
      text: get("msg_booking_reminder_text"),
    },
  };
}

export const getMessageTemplates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await supabaseAdmin
      .from("profiles")
      .select(TEMPLATE_COLUMNS)
      .eq("id", context.userId)
      .maybeSingle();
    const { resolveWorkspaceOwnerId } = await import("@/lib/workspace.server");
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const i18n = await loadOwnerI18n(ownerId);
    const defaults = Object.fromEntries(
      (Object.keys(MESSAGE_DEFAULTS) as MessageKey[]).map((key) => [
        key,
        { ...MESSAGE_DEFAULTS[key], default: defaultMessageText(key, i18n.chatLocale) },
      ]),
    ) as typeof MESSAGE_DEFAULTS;
    return {
      templates: rowToTemplates(data as Row | null),
      defaults,
      reminderHours: {
        hours1:
          typeof (data as Row | null)?.msg_booking_reminder_hours_1 === "number"
            ? ((data as Row).msg_booking_reminder_hours_1 as number)
            : 24,
        hours2:
          typeof (data as Row | null)?.msg_booking_reminder_hours_2 === "number"
            ? ((data as Row).msg_booking_reminder_hours_2 as number)
            : 1,
        secondEnabled:
          typeof (data as Row | null)?.msg_booking_reminder_second_enabled === "boolean"
            ? ((data as Row).msg_booking_reminder_second_enabled as boolean)
            : true,
      },
    };
  });

const UpdateSchema = z.object({
  welcome: z
    .object({ enabled: z.boolean(), text: z.string().max(2000) })
    .optional(),
  out_of_hours: z
    .object({ enabled: z.boolean(), text: z.string().max(2000) })
    .optional(),
  away: z
    .object({ enabled: z.boolean(), text: z.string().max(2000) })
    .optional(),
  transfer: z
    .object({ enabled: z.boolean(), text: z.string().max(2000) })
    .optional(),
  booking_confirmed: z
    .object({ enabled: z.boolean(), text: z.string().max(2000) })
    .optional(),
  booking_rescheduled: z
    .object({ enabled: z.boolean(), text: z.string().max(2000) })
    .optional(),
  booking_cancelled: z
    .object({ enabled: z.boolean(), text: z.string().max(2000) })
    .optional(),
  csat_survey: z
    .object({ enabled: z.boolean(), text: z.string().max(2000) })
    .optional(),
  booking_reminder: z
    .object({
      enabled: z.boolean(),
      text: z.string().max(2000),
      hours1: z.number().int().min(1).max(168).optional(),
      hours2: z.number().int().min(1).max(168).optional(),
      secondEnabled: z.boolean().optional(),
    })
    .optional(),
});

const COLUMN_MAP: Record<MessageKey, { text: string; enabled: string }> = {
  welcome: { text: "welcome_message", enabled: "welcome_message_enabled" },
  out_of_hours: {
    text: "ai_out_of_hours_message",
    enabled: "ai_out_of_hours_enabled",
  },
  away: { text: "msg_away_text", enabled: "msg_away_enabled" },
  transfer: { text: "msg_transfer_text", enabled: "msg_transfer_enabled" },
  booking_confirmed: {
    text: "msg_booking_confirmed_text",
    enabled: "msg_booking_confirmed_enabled",
  },
  booking_rescheduled: {
    text: "msg_booking_rescheduled_text",
    enabled: "msg_booking_rescheduled_enabled",
  },
  booking_cancelled: {
    text: "msg_booking_cancelled_text",
    enabled: "msg_booking_cancelled_enabled",
  },
  csat_survey: { text: "msg_csat_text", enabled: "msg_csat_enabled" },
  booking_reminder: {
    text: "msg_booking_reminder_text",
    enabled: "msg_booking_reminder_enabled",
  },
};

export const updateMessageTemplates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => UpdateSchema.parse(input))
  .handler(async ({ data, context }) => {
    const update: Record<string, unknown> = {};
    for (const k of Object.keys(data) as MessageKey[]) {
      const entry = data[k];
      if (!entry) continue;
      const cols = COLUMN_MAP[k];
      update[cols.text] = entry.text;
      update[cols.enabled] = entry.enabled;
      if (k === "booking_reminder") {
        const extra = entry as {
          hours1?: number;
          hours2?: number;
          secondEnabled?: boolean;
        };
        if (typeof extra.hours1 === "number") {
          update.msg_booking_reminder_hours_1 = extra.hours1;
        }
        if (typeof extra.hours2 === "number") {
          update.msg_booking_reminder_hours_2 = extra.hours2;
        }
        if (typeof extra.secondEnabled === "boolean") {
          update.msg_booking_reminder_second_enabled = extra.secondEnabled;
        }
      }
    }
    if (Object.keys(update).length === 0) return { ok: true };
    const { error } = await supabaseAdmin
      .from("profiles")
      .update(update)
      .eq("id", context.userId);

    // Degradação aberta: a tela envia o rascunho INTEIRO a cada save, então uma
    // coluna nova ainda não aplicada no banco derrubaria o salvamento de TODAS
    // as mensagens, não só da nova. Retenta removendo a coluna faltante — e
    // repete até esgotar erros de coluna inexistente (pode haver mais de uma
    // migration pendente ao mesmo tempo, ex.: csat + away).
    if (error && /Could not find the '(\w+)' column|column .* does not exist/i.test(error.message)) {
      const workingUpdate: Record<string, unknown> = { ...update };
      let workingErrMessage: string | null = error.message;
      let attempts = 0;
      while (
        workingErrMessage &&
        /Could not find the '(\w+)' column|column .* does not exist/i.test(workingErrMessage) &&
        attempts < 8
      ) {
        const faltando: string | undefined = workingErrMessage.match(/'(\w+)'/)?.[1];
        if (!faltando || !(faltando in workingUpdate)) break;
        console.warn(
          `[messages] coluna ${faltando} não existe neste banco (migration pendente); pulando.`,
        );
        delete workingUpdate[faltando];
        if (Object.keys(workingUpdate).length === 0) return { ok: true };
        const retryRes: { error: { message: string } | null } = await supabaseAdmin
          .from("profiles")
          .update(workingUpdate)
          .eq("id", context.userId);
        workingErrMessage = retryRes.error?.message ?? null;
        attempts += 1;
      }
      if (workingErrMessage) throw new Error(workingErrMessage);
      return { ok: true };
    }

    if (error) throw new Error(error.message);
    return { ok: true };
  });
