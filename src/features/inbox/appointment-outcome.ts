import { localeToBcp47, parseUiLocale, t } from "@/i18n";

export const OPEN_APPOINTMENT_STATUSES = ["scheduled", "confirmed", "in_progress"] as const;

/** Passado recente (falta de ontem). Futuro aberto: o próximo horário do contato. */
export const ATTENDANCE_PAST_MS = 36 * 60 * 60 * 1000;

export type AttendanceAppointment = {
  id: string;
  starts_at: string | Date;
  status: string;
  professional_id?: string | null;
};

export function pickAttendanceAppointment<T extends AttendanceAppointment>(
  appointments: T[],
  now = Date.now(),
): T | null {
  const from = now - ATTENDANCE_PAST_MS;
  const inWindow = appointments.filter((a) => {
    if (!(OPEN_APPOINTMENT_STATUSES as readonly string[]).includes(a.status)) return false;
    const t = new Date(a.starts_at).getTime();
    return Number.isFinite(t) && t >= from;
  });
  const inProgress = inWindow.find((a) => a.status === "in_progress");
  if (inProgress) return inProgress;
  if (inWindow.length === 0) return null;
  return [...inWindow].sort(
    (a, b) =>
      Math.abs(new Date(a.starts_at).getTime() - now) -
      Math.abs(new Date(b.starts_at).getTime() - now),
  )[0] ?? null;
}

/** Compareceu / Faltou só depois do início do horário. */
export function canMarkAttendance(startsAt: string | Date, now = Date.now()): boolean {
  const t = new Date(startsAt).getTime();
  return Number.isFinite(t) && t <= now;
}

export function formatAppointmentWhen(
  startsAt: Date,
  now = new Date(),
  locale?: string | null,
): string {
  const loc = parseUiLocale(locale);
  const bcp = localeToBcp47(loc);
  const time = startsAt.toLocaleTimeString(bcp, { hour: "2-digit", minute: "2-digit" });
  const startToday = new Date(now);
  startToday.setHours(0, 0, 0, 0);
  const startThat = new Date(startsAt);
  startThat.setHours(0, 0, 0, 0);
  const dayDiff = Math.round((startThat.getTime() - startToday.getTime()) / 86_400_000);
  if (dayDiff === 0) return t(loc, "inbox.whenToday", { time });
  if (dayDiff === 1) return t(loc, "inbox.whenTomorrow", { time });
  if (dayDiff === -1) return t(loc, "inbox.whenYesterday", { time });
  const date = startsAt.toLocaleDateString(bcp, { day: "2-digit", month: "2-digit" });
  return t(loc, "inbox.whenDate", { date, time });
}
