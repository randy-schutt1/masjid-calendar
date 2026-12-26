// The organizer's schedule: talks and dates that still need a speaker, in one list.
import "server-only";
import { cache } from "react";
import { getSession } from "./auth";
import { getEvents, getSlots, type TalkEvent } from "./data";
import { openOccurrences } from "./recurrence";
import { toTopicTalk } from "./topic-data";
import { findTopicRepeats, REPEAT_WINDOW_DAYS } from "./topics";
import { addDays, dateInZone, todayInZone, type IsoDate } from "./time";

export type OpenSlot = {
  slotId: string;
  date: IsoDate;
  startsAt: string;
  endsAt: string;
  label: string;
  kind: string;
  masjidId: string;
  masjidName: string;
  color: string;
};

export const personName = (s: { title: string | null; full_name: string }) => [s.title, s.full_name].filter(Boolean).join(" ");
export const whoSpeaks = (e: TalkEvent) => (e.speaker ? personName(e.speaker) : (e.outside_speaker ?? null));
export const needsSpeaker = (e: TalkEvent) => !e.speaker_id && !e.outside_speaker && e.status !== "cancelled";

/** Problems worth a look, by talk: two things at once, or a topic given twice close together. */
export function findProblems(events: TalkEvent[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (id: string, text: string) => out.set(id, [...(out.get(id) ?? []), text]);
  const live = events.filter((e) => e.status !== "cancelled");
  live.forEach((a, i) =>
    live.slice(i + 1).forEach((b) => {
      if (new Date(b.starts_at) >= new Date(a.ends_at) || new Date(a.starts_at) >= new Date(b.ends_at)) return;
      if (a.speaker_id && a.speaker_id === b.speaker_id) {
        add(a.id, `${whoSpeaks(a)} is also booked for “${b.title}” at ${b.masjid?.name} then`);
        add(b.id, `${whoSpeaks(b)} is also booked for “${a.title}” at ${a.masjid?.name} then`);
      } else if (a.masjid_id === b.masjid_id) {
        add(a.id, `${a.masjid?.name} also has “${b.title}” at that time`);
        add(b.id, `${b.masjid?.name} also has “${a.title}” at that time`);
      }
    }),
  );
  for (const r of findTopicRepeats(live.map(toTopicTalk))) {
    const text = (other: typeof r.a) => `${other.note.speaker} has ${r.match === "same" ? "the same" : "a similar"} topic here ${r.daysApart === 0 ? "the same day" : `${r.daysApart} day${r.daysApart === 1 ? "" : "s"} apart`}`;
    add(r.a.id, text(r.b));
    add(r.b.id, text(r.a));
  }
  return out;
}

export const loadSchedule = cache(async function loadSchedule(from: IsoDate, to: IsoDate) {
  const { supabase } = await getSession();
  // Two weeks either side too, so a topic repeated just outside the range is caught.
  const [around, slots] = await Promise.all([
    getEvents({ from: addDays(from, -REPEAT_WINDOW_DAYS), to: addDays(to, REPEAT_WINDOW_DAYS), includeDrafts: true, includeCancelled: true }, supabase),
    getSlots(supabase),
  ]);
  const today = todayInZone();
  const start = from > today ? from : today; // a past date can no longer be filled
  const open: OpenSlot[] =
    start > to
      ? []
      : openOccurrences(slots.filter((s) => s.active), around, start, to).map((o) => {
          const m = slots.find((s) => s.id === o.slot.id)?.masjid;
          return {
            slotId: o.slot.id, date: o.date, startsAt: o.startsAt.toISOString(), endsAt: o.endsAt.toISOString(),
            label: o.slot.label, kind: o.slot.kind, masjidId: o.slot.masjid_id, masjidName: m?.name ?? "", color: m?.color ?? "#999",
          };
        });
  const events = around.filter((e) => {
    const d = dateInZone(new Date(e.starts_at));
    return d >= from && d <= to;
  });
  return { events, open, problems: findProblems(around) };
});
