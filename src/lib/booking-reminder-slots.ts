export type ReminderSlotKey = "1" | "2";

export type ReminderSlot = {
  slot: ReminderSlotKey;
  hoursBefore: number;
  scheduledAt: Date;
};

/** Calcula 1–2 disparos (starts_at − N horas). Slot já no passado não entra. */
export function computeReminderSlots(args: {
  startsAt: Date;
  hours1: number;
  hours2: number | null;
  now?: Date;
}): ReminderSlot[] {
  const now = args.now ?? new Date();
  const startsMs = args.startsAt.getTime();
  if (!Number.isFinite(startsMs)) return [];

  const pairs: Array<{ slot: ReminderSlotKey; hours: number }> = [
    { slot: "1", hours: args.hours1 },
  ];
  if (args.hours2 != null && args.hours2 !== args.hours1) {
    pairs.push({ slot: "2", hours: args.hours2 });
  }

  const out: ReminderSlot[] = [];
  for (const p of pairs) {
    const hours = Math.round(p.hours);
    if (hours < 1) continue;
    const scheduledAt = new Date(startsMs - hours * 3600_000);
    if (scheduledAt.getTime() <= now.getTime()) continue;
    if (scheduledAt.getTime() >= startsMs) continue;
    out.push({ slot: p.slot, hoursBefore: hours, scheduledAt });
  }
  return out;
}
