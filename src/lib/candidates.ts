// Who could speak at a given time: everyone, split into free and not free, with the reason.
import { availableSpeakers, WEEKDAY_NAMES, type Availability } from "./availability";
import type { IsoDate } from "./time";

export type Candidate = { id: string; name: string; why: string };

export type CandidateInput = {
  speakers: { id: string; name: string }[];
  availability: Availability[];
  /** Days away. */
  away: { speaker_id: string; starts_on: IsoDate; ends_on: IsoDate }[];
  /** Masjids each speaker chose to speak at. */
  chosen: { speaker_id: string; masjid_id: string }[];
  /** Other talks at that time, one entry per speaker and talk. */
  busy: { speaker_id: string; at: string }[];
  masjidId: string;
  date: IsoDate;
  start: string;
  durationMin: number;
};

const clock = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

export function rankCandidates(i: CandidateInput): { free: Candidate[]; notFree: Candidate[] } {
  const open = availableSpeakers(i.availability, i.masjidId, i.date, i.start, i.durationMin);
  const free: (Candidate & { rank: number })[] = [];
  const notFree: Candidate[] = [];
  for (const s of i.speakers) {
    const away = i.away.some((a) => a.speaker_id === s.id && a.starts_on <= i.date && i.date <= a.ends_on);
    const talk = i.busy.find((b) => b.speaker_id === s.id);
    const window = open.findIndex((a) => a.speaker_id === s.id);
    const here = i.chosen.some((c) => c.speaker_id === s.id && c.masjid_id === i.masjidId);
    const shared = i.availability.some((a) => a.speaker_id === s.id);
    if (away) notFree.push({ ...s, why: "Away that day" });
    else if (talk) notFree.push({ ...s, why: `Speaking at ${talk.at}` });
    else if (window >= 0) {
      const a = open[window];
      const times = `Free ${WEEKDAY_NAMES[a.weekday]}s ${clock(a.start_time)} to ${clock(a.end_time)}`;
      free.push({ ...s, why: a.preference === "preferred" ? times : `${times}, if needed`, rank: window });
    } else if (here && !shared) free.push({ ...s, why: "Speaks at this masjid. Hasn’t shared times", rank: 1000 });
    else notFree.push({ ...s, why: shared ? "Not one of their free times" : "Hasn’t shared free times" });
  }
  return { free: free.sort((a, b) => a.rank - b.rank).map(({ id, name, why }) => ({ id, name, why })), notFree };
}
