import { describe, expect, it } from "vitest";
import {
  canMarkAttendance,
  formatAppointmentWhen,
  pickAttendanceAppointment,
} from "@/features/inbox/appointment-outcome";

const NOW = new Date("2026-09-04T15:00:00-03:00").getTime();

function appt(id: string, startsAt: string, status = "scheduled") {
  return { id, starts_at: startsAt, status };
}

describe("pickAttendanceAppointment", () => {
  it("escolhe o horário mais perto de agora na janela", () => {
    const picked = pickAttendanceAppointment(
      [
        appt("a", "2026-09-04T10:00:00-03:00"),
        appt("b", "2026-09-04T16:00:00-03:00"),
        appt("c", "2026-09-10T16:00:00-03:00"),
      ],
      NOW,
    );
    expect(picked?.id).toBe("b");
  });

  it("prioriza em andamento só se estiver na janela", () => {
    const picked = pickAttendanceAppointment(
      [
        appt("old", "2026-07-31T10:00:00-03:00", "in_progress"),
        appt("near", "2026-09-04T16:00:00-03:00"),
      ],
      NOW,
    );
    expect(picked?.id).toBe("near");
  });

  it("mostra o próximo horário aberto se não houver um de hoje", () => {
    expect(
      pickAttendanceAppointment(
        [
          appt("next", "2026-09-09T14:00:00-03:00"),
          appt("done", "2026-09-04T14:00:00-03:00", "completed"),
        ],
        NOW,
      )?.id,
    ).toBe("next");
  });

  it("ainda aceita falta de ontem", () => {
    const picked = pickAttendanceAppointment(
      [appt("y", "2026-09-03T09:00:00-03:00")],
      NOW,
    );
    expect(picked?.id).toBe("y");
  });
});

describe("canMarkAttendance", () => {
  it("só depois do início do horário", () => {
    expect(canMarkAttendance("2026-09-04T15:00:00-03:00", NOW)).toBe(true);
    expect(canMarkAttendance("2026-09-04T15:00:01-03:00", NOW)).toBe(false);
    expect(canMarkAttendance("2026-09-04T14:59:00-03:00", NOW)).toBe(true);
  });
});

describe("formatAppointmentWhen", () => {
  const now = new Date("2026-09-04T15:00:00-03:00");
  it("usa Hoje / Ontem / data", () => {
    expect(formatAppointmentWhen(new Date("2026-09-04T14:00:00-03:00"), now)).toMatch(/^Hoje /);
    expect(formatAppointmentWhen(new Date("2026-09-03T14:00:00-03:00"), now)).toMatch(/^Ontem /);
    expect(formatAppointmentWhen(new Date("2026-09-06T14:00:00-03:00"), now)).toMatch(/06\/09/);
  });

  it("respeita o locale do painel", () => {
    expect(formatAppointmentWhen(new Date("2026-09-04T14:00:00-03:00"), now, "en")).toMatch(/^Today /);
    expect(formatAppointmentWhen(new Date("2026-09-05T14:00:00-03:00"), now, "es")).toMatch(/^Mañana /);
  });
});
