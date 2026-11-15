// Speakers' standing availability ("Fridays 1–3pm, any masjid") and matching
// it against times that need a speaker.
import { weekdayOf, type IsoDate } from "./time";

export type Availability = {
  id: string;
  speaker_id: string;
  masjid_id: string | null; // null = any masjid
  weekday: number; // 0 = Sunday
  start_time: string; // "HH:MM" or "HH:MM:SS", local
  end_time: string;
  preference: "preferred" | "available";
  notes: string | null;
};

export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Whether an availability window covers a talk at this masjid, date and local time. */
export function covers(a: Availability, masjidId: string, date: IsoDate, start: string, durationMin: number): boolean {
  if (a.masjid_id && a.masjid_id !== masjidId) return false;
  if (a.weekday !== weekdayOf(date)) return false;
  const s = minutes(start);
  return minutes(a.start_time) <= s && s + durationMin <= minutes(a.end_time);
}

/**
 * Speakers free for a talk, best first: a preferred window before one marked
 * "available if needed", and one naming this masjid before "any masjid".
 */
export function availableSpeakers(all: Availability[], masjidId: string, date: IsoDate, start: string, durationMin: number) {
  const best = new Map<string, Availability>();
  const rank = (a: Availability) => (a.preference === "preferred" ? 0 : 2) + (a.masjid_id ? 0 : 1);
  for (const a of all) {
    if (!covers(a, masjidId, date, start, durationMin)) continue;
    const prev = best.get(a.speaker_id);
    if (!prev || rank(a) < rank(prev)) best.set(a.speaker_id, a);
  }
  return [...best.values()].sort((x, y) => rank(x) - rank(y));
}
