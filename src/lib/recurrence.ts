// Expands recurring slots ("every Friday 1:15pm khutbah") into dated
// occurrences. Nothing is stored until an organizer fills an occurrence.

import { afterMaghrib, type Place } from "./maghrib";
import { addDays, daysBetween, formatTime, partsOf, weekdayOf, zonedToUtc, type IsoDate } from "./time";

export type RecurringSlot = {
  id: string;
  masjid_id: string;
  label: string;
  kind: string;
  weekday: number; // 0 = Sunday
  start_time: string; // "HH:MM" or "HH:MM:SS"
  /** Minutes after Maghrib begins at the masjid; start_time is then not used. */
  after_maghrib?: number | null;
  masjid?: Place | null;
  duration_min: number;
  frequency: "weekly" | "biweekly" | "monthly";
  week_of_month: number | null; // monthly: 1..4, 5 = last
  starts_on: IsoDate;
  ends_on: IsoDate | null;
  active: boolean;
};

export type SlotOccurrence = {
  slot: RecurringSlot;
  date: IsoDate;
  startsAt: Date;
  endsAt: Date;
};

/** When a weekly time starts on a date. */
export function slotStart(slot: Pick<RecurringSlot, "start_time" | "after_maghrib" | "masjid">, date: IsoDate, timeZone?: string): Date {
  return afterMaghrib(date, slot.after_maghrib, slot.masjid) ?? zonedToUtc(date, slot.start_time.slice(0, 5), timeZone);
}

/** Which week of its month a date falls in (1-based), and whether it's the last one. */
function weekOfMonth(date: IsoDate): { n: number; last: boolean } {
  const { d } = partsOf(date);
  const n = Math.ceil(d / 7);
  const last = partsOf(addDays(date, 7)).m !== partsOf(date).m;
  return { n, last };
}

export function slotMatches(slot: RecurringSlot, date: IsoDate): boolean {
  if (!slot.active) return false;
  if (date < slot.starts_on) return false;
  if (slot.ends_on && date > slot.ends_on) return false;
  if (weekdayOf(date) !== slot.weekday) return false;
  if (slot.frequency === "biweekly") {
    const firstOffset = (slot.weekday - weekdayOf(slot.starts_on) + 7) % 7;
    const first = addDays(slot.starts_on, firstOffset);
    return (daysBetween(first, date) / 7) % 2 === 0;
  }
  if (slot.frequency === "monthly") {
    const target = slot.week_of_month ?? 1;
    const { n, last } = weekOfMonth(date);
    return target === 5 ? last : n === target;
  }
  return true;
}

export function expandSlot(slot: RecurringSlot, from: IsoDate, to: IsoDate, timeZone?: string): SlotOccurrence[] {
  const out: SlotOccurrence[] = [];
  const firstOffset = (slot.weekday - weekdayOf(from) + 7) % 7;
  for (let date = addDays(from, firstOffset); date <= to; date = addDays(date, 7)) {
    if (!slotMatches(slot, date)) continue;
    const startsAt = slotStart(slot, date, timeZone);
    out.push({ slot, date, startsAt, endsAt: new Date(startsAt.getTime() + slot.duration_min * 60_000) });
  }
  return out;
}

/** Occurrences across slots with no talk assigned yet. */
export function openOccurrences(
  slots: RecurringSlot[],
  filled: { slot_id: string | null; slot_date: string | null }[],
  from: IsoDate,
  to: IsoDate,
  timeZone?: string,
): SlotOccurrence[] {
  const taken = new Set(filled.filter((e) => e.slot_id && e.slot_date).map((e) => `${e.slot_id}|${e.slot_date}`));
  return slots
    .flatMap((s) => expandSlot(s, from, to, timeZone))
    .filter((o) => !taken.has(`${o.slot.id}|${o.date}`))
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

export function describeSlot(slot: Pick<RecurringSlot, "weekday" | "frequency" | "week_of_month">): string {
  const day = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][slot.weekday];
  if (slot.frequency === "weekly") return `Every ${day}`;
  if (slot.frequency === "biweekly") return `Every other ${day}`;
  const nth = ["", "1st", "2nd", "3rd", "4th", "Last"][slot.week_of_month ?? 1];
  return `${nth} ${day} of the month`;
}

/** "1:15 PM", or "Maghrib" / "15 min after Maghrib" for a time that moves with the sun. */
export function slotTime(slot: Pick<RecurringSlot, "start_time" | "after_maghrib">): string {
  if (slot.after_maghrib != null) return slot.after_maghrib ? `${slot.after_maghrib} min after Maghrib` : "Maghrib";
  return formatTime(zonedToUtc("2026-01-05", slot.start_time.slice(0, 5)));
}
