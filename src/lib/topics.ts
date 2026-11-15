// Spotting the same topic given twice at one masjid by different speakers in
// a short time, so organizers can space them out or ask one to pick another.
import { addDays, type IsoDate } from "./time";

/** Days apart (either way) within which a repeated topic is called out. */
export const REPEAT_WINDOW_DAYS = 14;

// Words that say nothing about what a talk is about.
const STOP = new Set(
  "a an and the of in on for to with from by at our your my their his her its is are be how what why who when we us you i about into part series session lesson night talk class halaqa lecture khutbah intro introduction al el ul".split(" "),
);
// Common spellings that mean the same thing.
const SAME: Record<string, string> = {
  quran: "quran", koran: "quran", qur: "quran",
  prophet: "prophet", rasul: "prophet", nabi: "prophet",
  seerah: "seerah", sirah: "seerah", seera: "seerah",
  ramadhan: "ramadan", ramazan: "ramadan",
  salah: "salah", salat: "salah", salaah: "salah", prayer: "salah", prayers: "salah",
  sawm: "fasting", siyam: "fasting", fast: "fasting",
  tafseer: "tafsir", tafsir: "tafsir",
  dua: "dua", duaa: "dua", supplication: "dua",
  zakah: "zakat", zakat: "zakat",
};

/** The meaningful words of a topic title, lowercased, accents and plurals removed. */
export function topicWords(title: string): Set<string> {
  const words = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’ʿʾ`]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((w) => (w.startsWith("al") && w.length > 4 && !SAME[w] ? w.slice(2) : w)) // al-kahf → kahf
    .map((w) => SAME[w] ?? (w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w))
    .map((w) => SAME[w] ?? w)
    .filter((w) => !STOP.has(w) && !/^\d+$/.test(w));
  return new Set(words);
}

// Field names count for little: two "Tafsir of Surah …" talks on different
// surahs are different topics; "Fiqh of Fasting" and "Fasting in Ramadan" are not.
const GENERIC = new Set("fiqh tafsir hadith seerah aqeedah aqidah tazkiyah arabic surah ayah verse chapter islam islamic muslim muslims rules basic basics guide understanding".split(" "));
const weight = (w: string) => (GENERIC.has(w) ? 0.3 : 1);
const total = (ws: Iterable<string>) => [...ws].reduce((n, w) => n + weight(w), 0);

/**
 * How alike two topic titles are, 0–1. Sharing most of the subject words
 * (or one title's words all inside the other's, like "Fasting" and "Fiqh of
 * Fasting") scores high.
 */
export function topicSimilarity(a: string, b: string): number {
  const wa = topicWords(a);
  const wb = topicWords(b);
  if (!wa.size || !wb.size) return a.trim().toLowerCase() === b.trim().toLowerCase() ? 1 : 0;
  const shared = total([...wa].filter((w) => wb.has(w)));
  if (!shared) return 0;
  const ta = total(wa);
  const tb = total(wb);
  const jaccard = shared / (ta + tb - shared);
  const containment = shared / Math.min(ta, tb);
  return Math.max(jaccard, containment * 0.85);
}

export const SIMILAR_AT = 0.6;

export function similarTopics(a: { id: string | null; title: string }, b: { id: string | null; title: string }): "same" | "similar" | null {
  if (a.id && a.id === b.id) return "same";
  return topicSimilarity(a.title, b.title) >= SIMILAR_AT ? "similar" : null;
}

export type TopicTalk = {
  id: string;
  date: IsoDate; // local calendar date of the talk
  masjid_id: string;
  speaker_id: string | null;
  topic_id: string | null;
  topic_title: string | null;
  status?: string;
};

export type TopicRepeat<T extends TopicTalk = TopicTalk> = { a: T; b: T; match: "same" | "similar"; daysApart: number };

function daysBetween(a: IsoDate, b: IsoDate): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/**
 * Pairs of talks at the same masjid, by different speakers, within
 * REPEAT_WINDOW_DAYS of each other, on the same or a similar topic.
 * Cancelled talks and talks without a topic or speaker are ignored.
 */
export function findTopicRepeats<T extends TopicTalk>(talks: T[], windowDays = REPEAT_WINDOW_DAYS): TopicRepeat<T>[] {
  const live = talks
    .filter((t) => t.status !== "cancelled" && t.speaker_id && t.topic_title)
    .sort((x, y) => x.date.localeCompare(y.date));
  const out: TopicRepeat<T>[] = [];
  for (let i = 0; i < live.length; i++) {
    const a = live[i];
    const last = addDays(a.date, windowDays);
    for (let j = i + 1; j < live.length && live[j].date <= last; j++) {
      const b = live[j];
      if (a.masjid_id !== b.masjid_id || a.speaker_id === b.speaker_id) continue;
      const match = similarTopics({ id: a.topic_id, title: a.topic_title! }, { id: b.topic_id, title: b.topic_title! });
      if (match) out.push({ a, b, match, daysApart: daysBetween(a.date, b.date) });
    }
  }
  return out;
}

/** Repeats that involve one particular talk (for a form or a speaker's page). */
export function repeatsFor<T extends TopicTalk>(talkId: string, talks: T[]): { other: T; match: "same" | "similar"; daysApart: number }[] {
  return findTopicRepeats(talks).flatMap((r) =>
    r.a.id === talkId ? [{ other: r.b, match: r.match, daysApart: r.daysApart }] : r.b.id === talkId ? [{ other: r.a, match: r.match, daysApart: r.daysApart }] : [],
  );
}
