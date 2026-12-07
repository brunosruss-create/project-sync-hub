import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { isValidDocument } from "@/lib/cpf-cnpj";
import { resolveOnboardingGate } from "@/lib/onboarding-gate";
import { isSuperAdminUser } from "@/lib/workspace-capabilities.server";
import { parseUiLocale, type UiLocale } from "@/i18n";
import {
  currencyForCountry,
  DEFAULT_BUSINESS_COUNTRY,
  parseBusinessCountry,
} from "@/lib/business-country";
import {
  DEFAULT_SERVICE_CURRENCY,
  parseServiceCurrency,
  type ServiceCurrency,
} from "@/lib/service-currency";
import { defaultTransferKeywords } from "@/lib/transfer-keywords";
import { resolveWorkspaceOwnerId } from "@/lib/workspace.server";

export type BusinessHours = Record<string, { active: boolean; start: string; end: string }>;

/** Idioma da secretária, para nascer com palavras-chave que o cliente usa. */
async function chatLocaleOf(userId: string): Promise<UiLocale> {
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("chat_locale, ui_locale")
    .eq("id", userId)
    .maybeSingle();
  const row = (data ?? {}) as { chat_locale?: unknown; ui_locale?: unknown };
  return parseUiLocale(row.chat_locale ?? row.ui_locale);
}

function readOutOfHoursEnabled(row: any, direct?: boolean | null): boolean {
  if (typeof direct === "boolean") return direct;
  const marker = row?.ai_working_hours?.__out_of_hours?.enabled;
  // Default seguro: false. Se o usuario nunca configurou explicitamente,
  // NAO enviamos a mensagem fora do horario (evita spam).
  return typeof marker === "boolean" ? marker : false;
}

function mergeOutOfHoursMarker(hours: unknown, enabled: boolean) {
  const base = hours && typeof hours === "object" && !Array.isArray(hours) ? hours : {};
  return { ...base, __out_of_hours: { enabled } };
}

const SEGMENT_LIST_COLS =
  "id,name,slug,description,icon,sort_order,default_assistant_name,suggested_services,is_active";

/** Cliente só vê ativo. Super Admin também vê inativo (ex.: ChatZen interno). */
async function loadAssignableSegment<T extends Record<string, unknown>>(
  segmentId: string,
  userId: string,
  columns: string,
): Promise<T | null> {
  const { data } = await supabaseAdmin
    .from("ai_segments")
    .select(columns)
    .eq("id", segmentId)
    .maybeSingle();
  if (!data) return null;
  const row = data as unknown as T & { is_active?: boolean };
  if (row.is_active) return row;
  if (await isSuperAdminUser(userId)) return row;
  return null;
}

// ============= LIST PUBLIC ACTIVE SEGMENTS (onboarding) =============
export const listActiveSegments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    let q = supabaseAdmin
      .from("ai_segments")
      .select(SEGMENT_LIST_COLS)
      .order("sort_order", { ascending: true });
    if (!(await isSuperAdminUser(context.userId))) {
      q = q.eq("is_active", true);
    }
    const { data } = await q;
    return { segments: data ?? [] };
  });

// ============= GET ONBOARDING STATUS =============
export const getOnboardingStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const userId = context.userId;
    const [{ data }, ownerRes, contactsRes] = await Promise.all([
      supabaseAdmin
        .from("profiles")
        .select("onboarding_completed,segment_id,business_name")
        .eq("id", userId)
        .maybeSingle(),
      supabaseAdmin
        .from("workspace_members")
        .select("workspace_owner_id")
        .eq("workspace_owner_id", userId)
        .eq("member_user_id", userId)
        .eq("active", true)
        .maybeSingle(),
      supabaseAdmin
        .from("contacts")
        .select("id", { count: "exact", head: true })
        .eq("owner_user_id", userId),
    ]);
    const isWorkspaceOwner = !!ownerRes.data;
    const contactCount = contactsRes.error ? 0 : (contactsRes.count ?? 0);
    const gate = resolveOnboardingGate({
      onboardingCompleted: data?.onboarding_completed ?? false,
      isWorkspaceOwner,
      contactCount,
    });
    return {
      completed: gate.completed,
      should_onboard: gate.shouldOnboard,
      is_workspace_owner: isWorkspaceOwner,
      segment_id: data?.segment_id ?? null,
      business_name: data?.business_name ?? null,
    };
  });

// ============= COMPLETE ONBOARDING =============
export const completeOnboarding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        business_name: z.string().min(1).max(120),
        business_description: z.string().max(500).optional(),
        segment_id: z.string().uuid(),
        // false = só marca concluído (o guia já gravou IA/horários nos passos).
        // Default true preserva o contrato antigo de quem chama sem o campo.
        apply_segment_defaults: z.boolean().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const userId = context.userId;
    const applyDefaults = data.apply_segment_defaults !== false;

    const segment = await loadAssignableSegment<{
      id: string;
      default_assistant_name: string | null;
      default_tone: string | null;
      default_transfer_keywords: string[] | null;
      default_transfer_after_messages: number | null;
      default_handoff_mode: string | null;
    }>(
      data.segment_id,
      userId,
      "id,is_active,default_assistant_name,default_tone,default_transfer_keywords,default_transfer_after_messages,default_handoff_mode",
    );
    if (!segment) throw new Error("Segmento inválido ou inativo");

    const profileUpdate: Record<string, unknown> = {
      onboarding_completed: true,
      business_name: data.business_name,
      business_description: data.business_description ?? null,
      segment_id: segment.id,
    };
    if (applyDefaults) {
      profileUpdate.ai_enabled = true;
      profileUpdate.ai_assistant_name = segment.default_assistant_name ?? "Sofia";
      profileUpdate.ai_tone = segment.default_tone ?? "Amigável";
      profileUpdate.ai_transfer_keywords =
        segment.default_transfer_keywords ?? defaultTransferKeywords(await chatLocaleOf(userId));
      profileUpdate.ai_transfer_after_messages = segment.default_transfer_after_messages ?? 5;
      profileUpdate.ai_handoff_mode =
        (segment as { default_handoff_mode?: string | null }).default_handoff_mode === "collect"
          ? "collect"
          : "off";
    }

    const { error: pErr } = await supabaseAdmin
      .from("profiles")
      .update(profileUpdate)
      .eq("id", userId);
    if (pErr) throw new Error(pErr.message);

    return { ok: true, services_created: 0 };
  });

// ============= GET WORKSPACE AI CONFIG (for /ai-agent page) =============
export const getWorkspaceAiConfig = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await supabaseAdmin
      .from("profiles")
      .select(
        "ai_enabled,ai_assistant_name,ai_tone,ai_custom_prompt,ai_transfer_keywords,ai_transfer_after_messages,ai_schedule_enabled,ai_schedule_instruction,ai_working_hours,ai_out_of_hours_message,ai_enabled_service_ids,ai_timezone,business_name,business_description,business_timezone,segment_id,ai_introduce_by_name,ai_declare_as_ai,ai_mention_business_name,ai_has_multiple_professionals,ai_can_reschedule,ai_can_cancel,ai_min_advance_hours,ai_required_fields,ai_custom_questions,ai_max_questions_per_message,ai_can_share_contact_info,ai_handoff_mode",
      )
      .eq("id", context.userId)
      .maybeSingle();
    const { data: outOfHoursToggle } = await supabaseAdmin
      .from("profiles")
      .select("ai_out_of_hours_enabled")
      .eq("id", context.userId)
      .maybeSingle();
    // Query separada e tolerante: se a migration de follow-up ainda não rodou,
    // a página de IA não pode quebrar por coluna inexistente.
    const { data: followupRow } = await supabaseAdmin
      .from("profiles")
      .select(
        "followup_enabled,followup_max_attempts,followup_ghost_hours,followup_no_show_hours,followup_on_ghost,followup_on_no_show,followup_respect_ai_hours,followup_intervals_hours,followup_optout_keywords",
      )
      .eq("id", context.userId)
      .maybeSingle();
    // Critérios de qualificação do lead (migration 20261207120000) — query
    // própria pelo mesmo motivo: coluna ausente não pode apagar o resto.
    const { data: leadCriteriaRow } = await supabaseAdmin
      .from("profiles")
      .select("followup_qualified_criteria,followup_disqualified_criteria")
      .eq("id", context.userId)
      .maybeSingle();
    let segment: {
      id: string;
      name: string;
      icon: string | null;
      segment_prompt: string;
      default_required_fields: string[] | null;
    } | null = null;
    if (data?.segment_id) {
      const { data: s } = await supabaseAdmin
        .from("ai_segments")
        .select("id,name,icon,segment_prompt,default_required_fields")
        .eq("id", data.segment_id)
        .maybeSingle();
      segment = s ?? null;
    }
    return {
      config: data
        ? {
            ...data,
            ...(followupRow ?? {}),
            ...(leadCriteriaRow ?? {}),
            ai_out_of_hours_enabled: readOutOfHoursEnabled(
              data,
              outOfHoursToggle?.ai_out_of_hours_enabled,
            ),
          }
        : data,
      segment,
    };
  });

// ============= UPDATE WORKSPACE AI CONFIG =============
export const updateWorkspaceAiConfig = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        ai_enabled: z.boolean().optional(),
        ai_assistant_name: z.string().max(80).optional(),
        ai_tone: z.string().max(40).optional(),
        ai_custom_prompt: z.string().max(8000).optional().nullable(),
        ai_transfer_keywords: z.array(z.string().max(40)).max(40).optional(),
        ai_transfer_after_messages: z.number().int().min(1).max(50).optional(),
        ai_schedule_enabled: z.boolean().optional(),
        ai_schedule_instruction: z.string().max(2000).optional().nullable(),
        ai_working_hours: z.record(z.string(), z.any()).optional(),
        ai_out_of_hours_enabled: z.boolean().optional(),
        ai_out_of_hours_message: z.string().max(1000).optional(),
        ai_enabled_service_ids: z.array(z.string().uuid()).max(200).optional(),
        ai_timezone: z.string().min(1).max(64).optional(),
        // Comportamento (novos)
        ai_introduce_by_name: z.boolean().optional(),
        ai_declare_as_ai: z.boolean().optional(),
        ai_mention_business_name: z.boolean().optional(),
        ai_has_multiple_professionals: z.boolean().optional(),
        ai_can_reschedule: z.boolean().optional(),
        ai_can_cancel: z.boolean().optional(),
        ai_min_advance_hours: z.number().int().min(0).max(720).optional(),
        ai_required_fields: z.array(z.string().max(64)).max(40).optional().nullable(),
        ai_custom_questions: z.array(z.string().max(200)).max(20).optional(),
        ai_max_questions_per_message: z.number().int().min(1).max(5).optional(),
        ai_can_share_contact_info: z.boolean().optional(),
        ai_handoff_mode: z.enum(["off", "collect"]).optional(),
        // Resgate de lead (follow-up)
        followup_enabled: z.boolean().optional(),
        followup_max_attempts: z.number().int().min(1).max(5).optional(),
        followup_ghost_hours: z.number().int().min(1).max(336).optional(),
        followup_no_show_hours: z.number().int().min(1).max(336).optional(),
        followup_on_ghost: z.boolean().optional(),
        followup_on_no_show: z.boolean().optional(),
        followup_respect_ai_hours: z.boolean().optional(),
        followup_intervals_hours: z.array(z.number().int().min(1).max(336)).max(5).optional(),
        followup_optout_keywords: z.array(z.string().max(40)).max(40).optional(),
        followup_qualified_criteria: z.string().max(1000).nullable().optional(),
        followup_disqualified_criteria: z.string().max(1000).nullable().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    // Se o usuario mexeu no toggle "fora do horario", garantimos que tanto
    // a coluna real quanto o marcador no JSON ai_working_hours fiquem
    // sincronizados. Isso protege contra o caso da coluna nao existir
    // ainda no banco (fallback) e contra divergencias entre as 2 telas.
    const payload: Record<string, unknown> = { ...data };
    if (typeof data.ai_out_of_hours_enabled === "boolean") {
      payload.ai_working_hours = mergeOutOfHoursMarker(
        data.ai_working_hours ?? null,
        data.ai_out_of_hours_enabled,
      );
    }
    let { error } = await supabaseAdmin.from("profiles").update(payload).eq("id", context.userId);
    if (error && /followup_(dis)?qualified_criteria/.test(error.message)) {
      // Migration de qualificação ainda não aplicada: salva o resto.
      const {
        followup_qualified_criteria: _q,
        followup_disqualified_criteria: _d,
        ...rest
      } = payload as Record<string, unknown>;
      ({ error } = await supabaseAdmin.from("profiles").update(rest).eq("id", context.userId));
    }
    if (error && "ai_out_of_hours_enabled" in payload) {
      // Coluna nao existe no banco -> grava apenas no JSON.
      const { ai_out_of_hours_enabled: _omit, ...fallbackData } = payload;
      const { error: fallbackError } = await supabaseAdmin
        .from("profiles")
        .update(fallbackData)
        .eq("id", context.userId);
      if (!fallbackError && error.message.includes("ai_out_of_hours_enabled")) {
        return { ok: true };
      }
    }
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ============= GET WORKSPACE PROFILE (settings/workspace page) =============
export const getWorkspaceProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await supabaseAdmin
      .from("profiles")
      .select(
        "business_name,business_description,segment_id,business_hours,business_timezone,welcome_message,ai_working_hours,business_address,business_phone,business_website,business_logo_url,business_cep,business_street,business_address_number,business_address_complement,business_neighborhood,business_city,business_state,business_general_info,business_general_info_included,business_general_info_custom,business_general_info_notes,business_document_type,business_document_number,business_legal_name",
      )
      .eq("id", context.userId)
      .maybeSingle();
    // welcome_message_enabled e uma coluna nova; lemos em select separado
    // para tolerar o caso da migration ainda nao ter rodado.
    let welcomeEnabled = false;
    {
      const { data: row, error } = await supabaseAdmin
        .from("profiles")
        .select("welcome_message_enabled")
        .eq("id", context.userId)
        .maybeSingle();
      if (!error && row && typeof (row as any).welcome_message_enabled === "boolean") {
        welcomeEnabled = (row as any).welcome_message_enabled;
      }
    }
    let segmentGeneralInfoDefaults: string[] = [];
    if (data?.segment_id) {
      const { data: seg } = await supabaseAdmin
        .from("ai_segments")
        .select("default_general_info_fields")
        .eq("id", data.segment_id)
        .maybeSingle();
      if (Array.isArray((seg as any)?.default_general_info_fields)) {
        segmentGeneralInfoDefaults = (seg as any).default_general_info_fields as string[];
      }
    }
    // País e moeda vivem no dono do workspace, como os locales. Select
    // separado e tolerante: a migration pode ainda não ter rodado.
    let money = {
      country: DEFAULT_BUSINESS_COUNTRY,
      serviceCurrency: DEFAULT_SERVICE_CURRENCY as ServiceCurrency,
    };
    let uiLocale: UiLocale = "pt";
    let chatLocale: UiLocale = "pt";
    {
      const ownerId = await resolveWorkspaceOwnerId(context.userId);
      const { data: moneyRow, error: moneyErr } = await supabaseAdmin
        .from("profiles")
        .select("business_country, service_currency")
        .eq("id", ownerId)
        .maybeSingle();
      if (!moneyErr && moneyRow) {
        const row = moneyRow as { business_country?: unknown; service_currency?: unknown };
        const country = parseBusinessCountry(row.business_country);
        money = {
          country,
          serviceCurrency: row.service_currency
            ? parseServiceCurrency(row.service_currency)
            : currencyForCountry(country),
        };
      }
      const { data: locRow, error: locErr } = await supabaseAdmin
        .from("profiles")
        .select("ui_locale")
        .eq("id", ownerId)
        .maybeSingle();
      if (!locErr) {
        uiLocale = parseUiLocale((locRow as { ui_locale?: unknown } | null)?.ui_locale);
        chatLocale = uiLocale;
      }
      const { data: chatRow, error: chatErr } = await supabaseAdmin
        .from("profiles")
        .select("chat_locale")
        .eq("id", ownerId)
        .maybeSingle();
      if (!chatErr) {
        chatLocale = parseUiLocale(
          (chatRow as { chat_locale?: unknown } | null)?.chat_locale ?? uiLocale,
        );
      }
    }
    return {
      business_name: data?.business_name ?? "",
      business_description: data?.business_description ?? "",
      segment_id: data?.segment_id ?? null,
      business_hours: (data?.business_hours as BusinessHours | null) ?? null,
      business_timezone: data?.business_timezone ?? "America/Sao_Paulo",
      welcome_message: data?.welcome_message ?? "",
      welcome_message_enabled: welcomeEnabled,
      business_address: data?.business_address ?? "",
      business_phone: data?.business_phone ?? "",
      business_website: data?.business_website ?? "",
      business_logo_url: data?.business_logo_url ?? "",
      business_cep: (data as any)?.business_cep ?? "",
      business_street: (data as any)?.business_street ?? "",
      business_address_number: (data as any)?.business_address_number ?? "",
      business_address_complement: (data as any)?.business_address_complement ?? "",
      business_neighborhood: (data as any)?.business_neighborhood ?? "",
      business_city: (data as any)?.business_city ?? "",
      business_state: (data as any)?.business_state ?? "",
      business_document_type: (data as any)?.business_document_type ?? null,
      business_document_number: (data as any)?.business_document_number ?? "",
      business_legal_name: (data as any)?.business_legal_name ?? "",
      business_general_info:
        (data as any)?.business_general_info &&
        typeof (data as any).business_general_info === "object"
          ? ((data as any).business_general_info as Record<string, boolean>)
          : {},
      business_general_info_included: Array.isArray((data as any)?.business_general_info_included)
        ? ((data as any).business_general_info_included as string[])
        : null,
      business_general_info_custom: Array.isArray((data as any)?.business_general_info_custom)
        ? ((data as any).business_general_info_custom as {
            id: string;
            label: string;
            value: boolean | null;
            note?: string;
          }[])
        : [],
      business_general_info_notes:
        (data as any)?.business_general_info_notes &&
        typeof (data as any).business_general_info_notes === "object"
          ? ((data as any).business_general_info_notes as Record<string, string>)
          : {},
      segment_general_info_defaults: segmentGeneralInfoDefaults,
      ui_locale: uiLocale,
      chat_locale: chatLocale,
      business_country: money.country,
      service_currency: money.serviceCurrency,
    };
  });

const HoursSchema = z
  .record(
    z.string(),
    z.object({
      active: z.boolean(),
      start: z.string().regex(/^\d{2}:\d{2}$/),
      end: z.string().regex(/^\d{2}:\d{2}$/),
    }),
  )
  .optional();

// ============= UPDATE WORKSPACE PROFILE =============
// Salva nome, segmento, horários do negócio, fuso e mensagem de boas-vindas.
// Para trocar segmento aplicando defaults da IA use updateWorkspaceSegmentWithDefaults.
export const updateWorkspaceProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        business_name: z.string().min(1).max(120),
        business_description: z.string().max(500).optional(),
        segment_id: z.string().uuid(),
        business_hours: HoursSchema,
        business_timezone: z.string().min(1).max(64).optional(),
        business_country: z.string().length(2).optional(),
        service_currency: z.string().max(3).optional(),
        welcome_message: z.string().max(2000).optional(),
        welcome_message_enabled: z.boolean().optional(),
        business_address: z.string().max(500).optional(),
        business_phone: z.string().max(40).optional(),
        business_website: z.string().max(300).optional(),
        business_logo_url: z.string().max(500).optional(),
        business_cep: z.string().max(20).optional(),
        business_street: z.string().max(200).optional(),
        business_address_number: z.string().max(20).optional(),
        business_address_complement: z.string().max(120).optional(),
        business_neighborhood: z.string().max(120).optional(),
        business_city: z.string().max(120).optional(),
        business_state: z.string().max(4).optional(),
        business_document_type: z.enum(["pessoa_fisica", "pessoa_juridica"]).optional().nullable(),
        business_document_number: z.string().max(20).optional().nullable(),
        business_legal_name: z.string().max(160).optional().nullable(),
        business_general_info: z.record(z.string().max(64), z.boolean()).optional(),
        business_general_info_included: z.array(z.string().max(64)).max(40).optional().nullable(),
        business_general_info_notes: z.record(z.string().max(64), z.string().max(200)).optional(),
        business_general_info_custom: z
          .array(
            z.object({
              id: z.string().max(64),
              label: z.string().min(1).max(120),
              value: z.boolean().nullable(),
              note: z.string().max(200).optional().nullable(),
            }),
          )
          .max(20)
          .optional(),
        ui_locale: z.enum(["pt", "en", "es"]).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const seg = await loadAssignableSegment<{ id: string }>(
      data.segment_id,
      context.userId,
      "id,is_active",
    );
    if (!seg) throw new Error("Segmento inválido ou inativo");
    // Defesa em profundidade: a validação de dígito verificador já roda no
    // cliente, mas o servidor não confia nisso — recusa aqui também.
    if (data.business_document_number && data.business_document_type) {
      if (!isValidDocument(data.business_document_number, data.business_document_type)) {
        throw new Error("Documento fiscal inválido");
      }
    }
    const update: Record<string, unknown> = {
      business_name: data.business_name,
      segment_id: data.segment_id,
    };
    if (data.business_description !== undefined) {
      update.business_description = data.business_description;
    }
    if (data.business_general_info !== undefined) {
      update.business_general_info = data.business_general_info;
    }
    if (data.business_general_info_included !== undefined) {
      update.business_general_info_included = data.business_general_info_included;
    }
    if (data.business_general_info_notes !== undefined) {
      update.business_general_info_notes = data.business_general_info_notes;
    }
    if (data.business_general_info_custom !== undefined) {
      update.business_general_info_custom = data.business_general_info_custom;
    }
    if (data.business_hours !== undefined) update.business_hours = data.business_hours;
    if (data.business_timezone !== undefined) {
      update.business_timezone = data.business_timezone;
      // mantém ai_timezone alinhado quando o usuário não setou um diferente
      update.ai_timezone = data.business_timezone;
    }
    if (data.welcome_message !== undefined) update.welcome_message = data.welcome_message;
    if (data.welcome_message_enabled !== undefined) {
      update.welcome_message_enabled = data.welcome_message_enabled;
    }
    if (data.business_address !== undefined) update.business_address = data.business_address;
    if (data.business_phone !== undefined) update.business_phone = data.business_phone;
    if (data.business_website !== undefined) update.business_website = data.business_website;
    if (data.business_logo_url !== undefined) update.business_logo_url = data.business_logo_url;
    if (data.business_cep !== undefined) update.business_cep = data.business_cep;
    if (data.business_street !== undefined) update.business_street = data.business_street;
    if (data.business_address_number !== undefined)
      update.business_address_number = data.business_address_number;
    if (data.business_address_complement !== undefined)
      update.business_address_complement = data.business_address_complement;
    if (data.business_neighborhood !== undefined)
      update.business_neighborhood = data.business_neighborhood;
    if (data.business_city !== undefined) update.business_city = data.business_city;
    if (data.business_state !== undefined) update.business_state = data.business_state;
    if (data.business_document_type !== undefined) {
      update.business_document_type = data.business_document_type;
    }
    if (data.business_document_number !== undefined) {
      update.business_document_number = data.business_document_number;
    }
    if (data.business_legal_name !== undefined)
      update.business_legal_name = data.business_legal_name;
    const { error } = await supabaseAdmin.from("profiles").update(update).eq("id", context.userId);
    if (error && "welcome_message_enabled" in update) {
      // Coluna ainda nao existe -> remove e tenta de novo sem ela.
      const { welcome_message_enabled: _omit, ...fallbackUpdate } = update;
      const { error: fallbackError } = await supabaseAdmin
        .from("profiles")
        .update(fallbackUpdate)
        .eq("id", context.userId);
      if (!fallbackError && error.message.includes("welcome_message_enabled")) {
        return { ok: true };
      }
    }
    if (error) throw new Error(error.message);
    if (data.ui_locale !== undefined) {
      const ownerId = await resolveWorkspaceOwnerId(context.userId);
      const { error: locErr } = await supabaseAdmin
        .from("profiles")
        .update({ ui_locale: data.ui_locale })
        .eq("id", ownerId);
      if (locErr && !locErr.message.includes("ui_locale")) throw new Error(locErr.message);
    }
    // País e moeda são do workspace, não de quem clicou Salvar — um agente
    // editando o negócio não pode gravar isso no próprio perfil.
    if (data.business_country !== undefined || data.service_currency !== undefined) {
      const ownerId = await resolveWorkspaceOwnerId(context.userId);
      const moneyUpdate: Record<string, string> = {};
      if (data.business_country !== undefined) {
        moneyUpdate.business_country = parseBusinessCountry(data.business_country);
      }
      if (data.service_currency !== undefined) {
        moneyUpdate.service_currency = parseServiceCurrency(data.service_currency);
      }
      const { error: moneyErr } = await supabaseAdmin
        .from("profiles")
        .update(moneyUpdate)
        .eq("id", ownerId);
      if (
        moneyErr &&
        !moneyErr.message.includes("business_country") &&
        !moneyErr.message.includes("service_currency")
      ) {
        throw new Error(moneyErr.message);
      }
    }
    return { ok: true };
  });

// ============= UPDATE SEGMENT + APLICAR DEFAULTS DA IA =============
// Usado ao trocar o segmento: sobrescreve nome do assistente, tom,
// palavras-chave de transferência e contagem de mensagens com os defaults
// do segmento alvo.
export const updateWorkspaceSegmentWithDefaults = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        business_name: z.string().min(1).max(120),
        segment_id: z.string().uuid(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const segment = await loadAssignableSegment<{
      id: string;
      default_assistant_name: string | null;
      default_tone: string | null;
      default_transfer_keywords: string[] | null;
      default_transfer_after_messages: number | null;
      default_handoff_mode: string | null;
    }>(
      data.segment_id,
      context.userId,
      "id,is_active,default_assistant_name,default_tone,default_transfer_keywords,default_transfer_after_messages,default_handoff_mode",
    );
    if (!segment) throw new Error("Segmento inválido ou inativo");
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({
        business_name: data.business_name,
        segment_id: segment.id,
        ai_enabled: true,
        ai_assistant_name: segment.default_assistant_name ?? "Sofia",
        ai_tone: segment.default_tone ?? "Amigável",
        ai_transfer_keywords:
          segment.default_transfer_keywords ??
          defaultTransferKeywords(await chatLocaleOf(context.userId)),
        ai_transfer_after_messages: segment.default_transfer_after_messages ?? 5,
        ai_handoff_mode: segment.default_handoff_mode === "collect" ? "collect" : "off",
      })
      .eq("id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ============= MÉTRICAS DA IA DO WORKSPACE (página /ai-agent) =============
export const getWorkspaceAiStats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const since = today.toISOString();
    const [{ count: messages }, { count: transfers }, { count: errors }] = await Promise.all([
      supabaseAdmin
        .from("ai_usage_logs")
        .select("id", { count: "exact", head: true })
        .eq("workspace_owner_id", context.userId)
        .eq("action", "send_message")
        .gte("created_at", since),
      supabaseAdmin
        .from("ai_usage_logs")
        .select("id", { count: "exact", head: true })
        .eq("workspace_owner_id", context.userId)
        .eq("action", "transfer_to_human")
        .gte("created_at", since),
      supabaseAdmin
        .from("ai_usage_logs")
        .select("id", { count: "exact", head: true })
        .eq("workspace_owner_id", context.userId)
        .eq("action", "error")
        .gte("created_at", since),
    ]);
    return {
      messages_today: messages ?? 0,
      transfers_today: transfers ?? 0,
      errors_today: errors ?? 0,
    };
  });
