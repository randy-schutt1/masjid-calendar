// A guess at which existing profile a newcomer already has. Only ever a
// suggestion: an organizer decides (names are typed by the newcomer).

const TITLES = new Set(["br", "bro", "brother", "sr", "sister", "imam", "shaykh", "sheikh", "shaikh", "sh", "ustadh", "ustadha", "ustaz", "dr", "mr", "mrs", "ms", "hafiz", "qari"]);

/** Lowercase words without titles, accents, or doubled letters (Jawwad and Jawad are one name). */
const words = (name: string) =>
  name
    .normalize("NFD")
    .toLowerCase()
    .replace(/[\u0300-\u036f'’`]/g, "")
    .split(/[^\p{L}]+/u)
    .filter((w) => w.length > 1 && !TITLES.has(w))
    .map((w) => w.replace(/(\p{L})\1+/gu, "$1"));

/** The best match, or null when nothing fits or two fit equally well. */
export function likelySame<T extends { full_name: string }>(name: string, profiles: T[]): T | null {
  const mine = words(name);
  const scored = profiles
    .map((p) => {
      const theirs = words(p.full_name);
      const hits = theirs.filter((t) => mine.some((m) => m === t || (Math.min(m.length, t.length) >= 4 && (m.includes(t) || t.includes(m)))));
      return { p, score: hits.length / Math.max(1, Math.min(mine.length, theirs.length)) + hits.length };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.length && scored[0].score !== scored[1]?.score ? scored[0].p : null;
}
