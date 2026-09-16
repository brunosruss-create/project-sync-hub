import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarCheck, Check, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { markAppointmentAttendance } from "@/lib/appointments.functions";
import { notify } from "@/lib/notify";
import { useLocale } from "@/i18n/locale-provider";
import { applyAttendanceOutcome } from "./apply-attendance";
import {
  canMarkAttendance,
  formatAppointmentWhen,
  pickAttendanceAppointment,
} from "./appointment-outcome";

type Props = {
  contactId: string;
  onResolved?: () => void;
};

function useTick(ms = 30_000) {
  const [, setT] = React.useState(0);
  React.useEffect(() => {
    const id = window.setInterval(() => setT((v) => v + 1), ms);
    return () => window.clearInterval(id);
  }, [ms]);
}

export function AppointmentOutcomeBar({ contactId, onResolved }: Props) {
  useTick();
  const { t, locale } = useLocale();
  const markFn = useServerFn(markAppointmentAttendance);
  const qc = useQueryClient();
  const [busy, setBusy] = React.useState<"completed" | "no_show" | null>(null);

  const q = useQuery({
    queryKey: ["contact-open-appointments", contactId],
    enabled: !!contactId,
    staleTime: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("appointments")
        .select("id,starts_at,status,professional_id")
        .eq("contact_id", contactId)
        .in("status", ["scheduled", "confirmed", "in_progress"])
        .order("starts_at", { ascending: true });
      if (error) throw error;
      const rows = (data ?? []) as Array<{
        id: string;
        starts_at: string;
        status: string;
        professional_id: string | null;
      }>;
      const proIds = [...new Set(rows.map((r) => r.professional_id).filter(Boolean))] as string[];
      const names = new Map<string, string>();
      if (proIds.length > 0) {
        const { data: pros } = await supabase
          .from("professionals")
          .select("id,name")
          .in("id", proIds);
        for (const p of pros ?? []) names.set(p.id, p.name);
      }
      return rows.map((r) => ({
        ...r,
        professionalName: r.professional_id ? names.get(r.professional_id) ?? null : null,
      }));
    },
  });

  React.useEffect(() => {
    const onCreated = () => {
      void qc.invalidateQueries({ queryKey: ["contact-open-appointments", contactId] });
    };
    window.addEventListener("zf:appointment-created", onCreated);
    return () => window.removeEventListener("zf:appointment-created", onCreated);
  }, [contactId, qc]);

  const picked = pickAttendanceAppointment(q.data ?? []);
  if (!picked) return null;

  const when = formatAppointmentWhen(new Date(picked.starts_at), new Date(), locale);
  const label = picked.professionalName
    ? `${when} · ${picked.professionalName}`
    : when;
  const showOutcome = canMarkAttendance(picked.starts_at);

  const mark = async (outcome: "completed" | "no_show") => {
    if (!canMarkAttendance(picked.starts_at)) return;
    setBusy(outcome);
    try {
      const ok = await applyAttendanceOutcome({
        appointmentId: picked.id,
        contactId,
        outcome,
        startsAt: picked.starts_at,
      });
      if (!ok) return;
      onResolved?.();
      await qc.invalidateQueries({ queryKey: ["contact-open-appointments", contactId] });
      void markFn({ data: { appointmentId: picked.id, outcome } }).catch((e) => {
        console.warn("[attendance] histórico/lembrete:", e);
      });
    } catch (e) {
      notify.error(e instanceof Error ? e.message : t("inbox.outcomeRegisterFail"));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="flex items-center"
      style={{
        gap: 8,
        padding: "7px 10px",
        borderBottom: "1px solid var(--border)",
        background: "color-mix(in oklab, var(--brand-400) 7%, var(--bg-surface))",
        flexShrink: 0,
      }}
    >
      <CalendarCheck size={14} style={{ color: "var(--brand-400)", flexShrink: 0 }} />
      <span
        className="truncate"
        style={{ flex: 1, fontSize: 12, fontWeight: 600, color: "var(--text-primary)" }}
      >
        {label}
      </span>
      {showOutcome && (
      <>
      <button
        type="button"
        disabled={!!busy}
        onClick={() => void mark("completed")}
        style={{
          height: 26,
          padding: "0 10px",
          borderRadius: "var(--radius-pill)",
          border: "1px solid color-mix(in oklab, #25C880 45%, var(--border))",
          background: "color-mix(in oklab, #25C880 16%, transparent)",
          color: "var(--text-primary)",
          fontSize: 11,
          fontWeight: 600,
          cursor: busy ? "wait" : "pointer",
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
          opacity: busy && busy !== "completed" ? 0.5 : 1,
        }}
      >
        <Check size={12} />
        {busy === "completed" ? t("common.saving") : t("schedule.statusCompleted")}
      </button>
      <button
        type="button"
        disabled={!!busy}
        onClick={() => void mark("no_show")}
        style={{
          height: 26,
          padding: "0 10px",
          borderRadius: "var(--radius-pill)",
          border: "1px solid color-mix(in oklab, #F59E0B 45%, var(--border))",
          background: "color-mix(in oklab, #F59E0B 14%, transparent)",
          color: "var(--text-primary)",
          fontSize: 11,
          fontWeight: 600,
          cursor: busy ? "wait" : "pointer",
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
          opacity: busy && busy !== "no_show" ? 0.5 : 1,
        }}
      >
        <X size={12} />
        {busy === "no_show" ? t("common.saving") : t("schedule.statusNoShow")}
      </button>
      </>
      )}
    </div>
  );
}
