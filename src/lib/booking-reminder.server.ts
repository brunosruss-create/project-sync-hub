import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { loadTemplate, deliverCustomerMessage } from "@/lib/booking-confirmation.server";
import { renderTemplate } from "@/lib/message-templates";
import { computeReminderSlots } from "@/lib/booking-reminder-slots";

function clampHours(n: unknown, fallback: number): number {
  const v = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(168, Math.max(1, Math.round(v)));
}

async function cancelPendingReminderJobs(appointmentId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("message_jobs")
    .update({ status: "done", last_error: "appointment_sync" })
    .eq("job_type", "booking_reminder")
    .eq("status", "pending")
    .filter("payload->>appointment_id", "eq", appointmentId);
  if (error) {
    console.warn("[booking-reminder] cancel pending falhou:", error.message);
  }
}

type ReminderProfile = {
  enabled: boolean;
  hours1: number;
  hours2: number | null;
};

async function loadReminderProfile(ownerId: string): Promise<ReminderProfile> {
  const { data } = await supabaseAdmin
    .from("profiles")
    .select(
      "msg_booking_reminder_enabled,msg_booking_reminder_hours_1,msg_booking_reminder_hours_2,msg_booking_reminder_second_enabled",
    )
    .eq("id", ownerId)
    .maybeSingle();
  const row = (data ?? {}) as Record<string, unknown>;
  const enabled =
    typeof row.msg_booking_reminder_enabled === "boolean"
      ? row.msg_booking_reminder_enabled
      : false;
  const hours1 = clampHours(row.msg_booking_reminder_hours_1, 24);
  const secondOn =
    typeof row.msg_booking_reminder_second_enabled === "boolean"
      ? row.msg_booking_reminder_second_enabled
      : true;
  const hours2 = secondOn ? clampHours(row.msg_booking_reminder_hours_2, 1) : null;
  return { enabled, hours1, hours2 };
}

/** Apaga jobs pending deste agendamento (cancelamento / exclusão). */
export async function cancelBookingReminderJobs(appointmentId: string): Promise<void> {
  try {
    await cancelPendingReminderJobs(appointmentId);
  } catch (e) {
    console.warn("[booking-reminder] cancel falhou:", (e as Error)?.message ?? e);
  }
}

/**
 * Recria a fila de lembretes deste horário. Falha aqui não deve derrubar
 * create/reagenda — o cliente já tem o compromisso.
 */
export async function syncBookingReminderJobs(appointmentId: string): Promise<void> {
  try {
    await cancelPendingReminderJobs(appointmentId);

    const { data: appt } = await supabaseAdmin
      .from("appointments")
      .select(
        "id,owner_user_id,contact_id,service_id,starts_at,status,notify_whatsapp",
      )
      .eq("id", appointmentId)
      .maybeSingle();
    if (!appt) return;
    if (appt.status === "cancelled" || appt.status === "completed" || appt.status === "no_show") return;
    if (appt.notify_whatsapp === false) return;
    if (!appt.contact_id || !appt.service_id) return;

    const [{ data: service }, reminder] = await Promise.all([
      supabaseAdmin
        .from("services")
        .select("reminder_enabled")
        .eq("id", appt.service_id)
        .maybeSingle(),
      loadReminderProfile(appt.owner_user_id),
    ]);
    if (!reminder.enabled) return;
    if (service && service.reminder_enabled === false) return;

    const startsAt = new Date(appt.starts_at);
    const slots = computeReminderSlots({
      startsAt,
      hours1: reminder.hours1,
      hours2: reminder.hours2,
    });
    if (slots.length === 0) return;

    const instanceName = instanceNameForOwner(appt.owner_user_id);
    const rows = slots.map((s) => ({
      workspace_owner_id: appt.owner_user_id,
      contact_id: appt.contact_id,
      instance_name: instanceName,
      job_type: "booking_reminder",
      scheduled_at: s.scheduledAt.toISOString(),
      payload: { appointment_id: appt.id, slot: s.slot },
    }));
    const { error } = await supabaseAdmin.from("message_jobs").insert(rows);
    if (error) {
      console.warn("[booking-reminder] insert falhou:", error.message);
    }
  } catch (e) {
    console.warn("[booking-reminder] sync falhou:", (e as Error)?.message ?? e);
  }
}

function toUtcDate(iso: string): Date {
  if (/Z$|[+-]\d{2}:?\d{2}$/.test(iso)) return new Date(iso);
  return new Date(iso.replace(" ", "T") + "Z");
}

function formatDateBR(iso: string, tz: string): string {
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      timeZone: tz,
      weekday: "long",
      day: "2-digit",
      month: "long",
      year: "numeric",
    }).format(toUtcDate(iso));
  } catch {
    return toUtcDate(iso).toLocaleDateString("pt-BR");
  }
}

function formatTimeBR(iso: string, tz: string): string {
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(toUtcDate(iso));
  } catch {
    return toUtcDate(iso).toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
}

/**
 * Worker: envia o lembrete. Motivos de negócio não lançam (job vai a done).
 * WhatsApp desconectado lança para o worker tentar de novo até o horário passar.
 */
export async function sendBookingReminder(args: {
  appointmentId: string;
  scheduledAt: string;
}): Promise<void> {
  const { appointmentId } = args;
  if (!appointmentId) {
    console.warn("[booking-reminder] job sem appointment_id, ignorando");
    return;
  }

  const { data: appt, error } = await supabaseAdmin
    .from("appointments")
    .select(
      "id,owner_user_id,contact_id,service_id,professional_id,starts_at,status,notify_whatsapp,client_name",
    )
    .eq("id", appointmentId)
    .maybeSingle();
  if (error) throw new Error(`booking-reminder: falha ao carregar — ${error.message}`);
  if (!appt) return;
  if (appt.status === "cancelled" || appt.status === "completed" || appt.status === "no_show") return;
  if (appt.notify_whatsapp === false) return;

  const startsAt = new Date(appt.starts_at);
  if (!Number.isFinite(startsAt.getTime()) || startsAt.getTime() <= Date.now()) return;

  const { data: service } = await supabaseAdmin
    .from("services")
    .select("id,name,duration_minutes,price_cents,reminder_enabled")
    .eq("id", appt.service_id)
    .maybeSingle();
  if (!service || service.reminder_enabled === false) return;

  const tpl = await loadTemplate(appt.owner_user_id, "booking_reminder");
  if (!tpl.enabled) return;

  const [{ data: profile }, { data: contact }, { data: professional }] = await Promise.all([
    supabaseAdmin
      .from("profiles")
      .select("id,business_name,business_timezone")
      .eq("id", appt.owner_user_id)
      .maybeSingle(),
    appt.contact_id
      ? supabaseAdmin
          .from("contacts")
          .select("name,phone")
          .eq("id", appt.contact_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    appt.professional_id
      ? supabaseAdmin
          .from("professionals")
          .select("id,name")
          .eq("id", appt.professional_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (!profile || !contact) return;

  const tz = profile.business_timezone || "America/Sao_Paulo";
  const vars = {
    cliente: appt.client_name || contact.name || "cliente",
    negocio: profile.business_name ?? "nosso estabelecimento",
    data: formatDateBR(appt.starts_at, tz),
    hora: formatTimeBR(appt.starts_at, tz),
    servico: service.name,
    profissional: professional?.name ?? "",
  };
  const msg = renderTemplate(tpl.text, vars);
  // Modelo da Meta não aceita parâmetro vazio: sem profissional, assina o negócio.
  const metaVars = { ...vars, profissional: vars.profissional || vars.negocio };
  const outcome = await deliverCustomerMessage({
    ownerUserId: appt.owner_user_id,
    contactId: appt.contact_id,
    phone: (contact as { phone?: string }).phone ?? "",
    text: msg,
    automationKey: "booking_reminder",
    vars: metaVars,
  });
  if (outcome === "unavailable") throw new Error("whatsapp_disconnected");
}
