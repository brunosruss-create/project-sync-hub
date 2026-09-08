import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  sendBookingConfirmation,
  sendBookingReschedule,
  sendBookingCancellation,
} from "@/lib/booking-confirmation.server";
import {
  cancelBookingReminderJobs,
  syncBookingReminderJobs,
} from "@/lib/booking-reminder.server";
import { startFollowupSequence } from "@/lib/lead-followup.server";

const InputSchema = z.object({
  appointmentId: z.string().uuid(),
  kind: z.enum(["created", "rescheduled", "cancelled"]),
  previousStartsAt: z.string().datetime().optional(),
});

export const notifyAppointmentChange = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => InputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { appointmentId, kind, previousStartsAt } = data;

    const { data: appt } = await supabaseAdmin
      .from("appointments")
      .select(
        "id,owner_user_id,contact_id,service_id,professional_id,starts_at,notify_whatsapp,client_name",
      )
      .eq("id", appointmentId)
      .maybeSingle();
    if (!appt) return { ok: false, reason: "appointment_not_found" };

    // Permissão: workspace owner == owner do appointment (antes de gravar evento)
    const { supabase } = context;
    const { data: ownerId } = await supabase.rpc("get_my_workspace_owner");
    const allowedOwner = (ownerId as string | null) ?? userId;
    if (appt.owner_user_id !== allowedOwner) {
      return { ok: false, reason: "forbidden" };
    }

    // Log do evento no histórico do lead — sempre, mesmo se notify_whatsapp=false.
    await supabaseAdmin.from("appointment_events").insert({
      appointment_id: appt.id,
      owner_user_id: appt.owner_user_id,
      contact_id: appt.contact_id,
      service_id: appt.service_id,
      kind,
      starts_at: appt.starts_at,
      previous_starts_at: kind === "rescheduled" ? previousStartsAt ?? null : null,
    });

    if (kind === "cancelled") {
      await cancelBookingReminderJobs(appt.id);
    } else {
      await syncBookingReminderJobs(appt.id);
    }

    if (!appt.notify_whatsapp) return { ok: true, notified: false };

    const [{ data: profile }, { data: contact }, { data: service }] = await Promise.all([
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
      appt.service_id
        ? supabaseAdmin
            .from("services")
            .select("id,name,duration_minutes,price_cents")
            .eq("id", appt.service_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    if (!profile) return { ok: false, reason: "profile_not_found" };
    if (!contact?.phone) return { ok: false, reason: "contact_missing" };
    if (!service) return { ok: false, reason: "service_missing" };

    let professional: { id: string; name: string } | null = null;
    if (appt.professional_id) {
      const { data: pr } = await supabaseAdmin
        .from("professionals")
        .select("id,name")
        .eq("id", appt.professional_id)
        .maybeSingle();
      professional = pr ?? null;
    }

    const profileLite = {
      id: profile.id,
      business_name: profile.business_name,
      business_timezone: profile.business_timezone,
    };
    const appointmentLite = { id: appt.id, starts_at: appt.starts_at };
    const clientLite = {
      client_name: appt.client_name || contact.name || "cliente",
      client_phone: contact.phone,
    };

    if (kind === "created") {
      await sendBookingConfirmation({
        profile: profileLite,
        appointment: appointmentLite,
        service,
        professional,
        client: clientLite,
        contactId: appt.contact_id,
      });
    } else if (kind === "rescheduled") {
      await sendBookingReschedule({
        profile: profileLite,
        appointment: appointmentLite,
        service,
        professional,
        client: clientLite,
        contactId: appt.contact_id,
      });
    } else {
      await sendBookingCancellation({
        profile: profileLite,
        appointment: appointmentLite,
        service,
        client: clientLite,
        contactId: appt.contact_id,
      });
    }

    return { ok: true };
  });

const AttendanceSchema = z.object({
  appointmentId: z.string().uuid(),
  outcome: z.enum(["completed", "no_show"]),
});

/** Compareceu / Faltou: mesmo status da Agenda, sem WhatsApp, card some se não houver outro horário aberto. */
export const markAppointmentAttendance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => AttendanceSchema.parse(input))
  .handler(async ({ data, context }) => {
    try {
    const { userId } = context;
    const { appointmentId, outcome } = data;

    const { data: appt } = await supabaseAdmin
      .from("appointments")
      .select("id,owner_user_id,contact_id,service_id,starts_at,status")
      .eq("id", appointmentId)
      .maybeSingle();
    if (!appt) return { ok: false as const, reason: "appointment_not_found" };

    const { supabase } = context;
    const { data: ownerId } = await supabase.rpc("get_my_workspace_owner");
    const allowedOwner = (ownerId as string | null) ?? userId;
    const owner = appt.owner_user_id as string | null;
    if (owner && owner !== allowedOwner && owner !== userId) {
      const { data: member } = await supabaseAdmin
        .from("workspace_members")
        .select("member_user_id")
        .eq("workspace_owner_id", owner)
        .eq("member_user_id", userId)
        .eq("active", true)
        .maybeSingle();
      if (!member) return { ok: false as const, reason: "forbidden" };
    }

    if (appt.status === "cancelled") {
      return { ok: false as const, reason: "already_cancelled" };
    }

    const startsMs = new Date(appt.starts_at as string).getTime();
    if (Number.isFinite(startsMs) && startsMs > Date.now() + 60_000) {
      return { ok: false as const, reason: "too_early" };
    }

    const ownerFilter = appt.owner_user_id ?? allowedOwner;
    if (appt.status !== outcome) {
      const upd = supabaseAdmin
        .from("appointments")
        .update({ status: outcome })
        .eq("id", appointmentId);
      const { error: updErr } = ownerFilter
        ? await upd.eq("owner_user_id", ownerFilter)
        : await upd;
      if (updErr) return { ok: false as const, reason: updErr.message };
    }

    const serviceId =
      typeof appt.service_id === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        appt.service_id,
      )
        ? appt.service_id
        : null;

    const { error: evErr } = await supabaseAdmin.from("appointment_events").insert({
      appointment_id: appt.id,
      owner_user_id: appt.owner_user_id ?? allowedOwner,
      contact_id: appt.contact_id,
      service_id: serviceId,
      kind: outcome,
      starts_at: appt.starts_at,
    });
    if (evErr) console.warn("[attendance] evento não gravado:", evErr.message);

    await cancelBookingReminderJobs(appt.id);

    // Faltou = lead que agendou e não veio: gatilho forte de resgate. Se o
    // resgate começar, o contato vai para Follow-up (urgent) em vez de Resolvido.
    let followupStarted = false;
    if (outcome === "no_show" && appt.contact_id) {
      try {
        const r = await startFollowupSequence({
          ownerId: ownerFilter,
          contactId: appt.contact_id,
          trigger: "no_show",
          appointmentId: appt.id,
        });
        followupStarted = r.started;
      } catch (e) {
        console.warn("[attendance] followup no_show falhou:", (e as Error)?.message ?? e);
      }
    }

    let resolvedContact = false;
    if (!followupStarted && appt.contact_id) {
      const { count } = await supabaseAdmin
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("owner_user_id", allowedOwner)
        .eq("contact_id", appt.contact_id)
        .in("status", ["scheduled", "confirmed", "in_progress"]);
      if ((count ?? 0) === 0) {
        const { error: kanbanErr } = await supabaseAdmin
          .from("contacts")
          .update({ kanban_column: "resolved" })
          .eq("id", appt.contact_id)
          .eq("owner_user_id", allowedOwner);
        if (!kanbanErr) resolvedContact = true;
      }
    }

    return { ok: true as const, resolvedContact, outcome };
    } catch (e) {
      const message = e instanceof Error ? e.message : "falha interna";
      console.warn("[attendance]", message);
      return { ok: false as const, reason: message };
    }
  });
