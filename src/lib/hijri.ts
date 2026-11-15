// Hijri dates from the Umm al-Qura calendar built into every modern JS engine
// (Intl "islamic-umalqura"), so there is no dependency and no network call.
// Computed dates are estimates: organizers shift them ±days once the moon
// sighting is announced (observance_adjustments).

import { addDays, daysBetween, isoFromParts, utcNoon, type IsoDate } from "./time";

export type Hijri = { y: number; m: number; d: number };

export const HIJRI_MONTHS = [
  "Muharram",
  "Safar",
  "Rabi' al-Awwal",
  "Rabi' al-Thani",
  "Jumada al-Ula",
  "Jumada al-Akhirah",
  "Rajab",
  "Sha'ban",
  "Ramadan",
  "Shawwal",
  "Dhul Qa'dah",
  "Dhul Hijjah",
] as const;

const formatter = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", {
  timeZone: "UTC",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

export function toHijri(date: IsoDate): Hijri {
  const parts = formatter.formatToParts(utcNoon(date));
  const n = (t: string) => parseInt(parts.find((p) => p.type === t)!.value, 10);
  return { y: n("year"), m: n("month"), d: n("day") };
}

function compare(a: Hijri, b: Hijri): number {
  return a.y - b.y || a.m - b.m || a.d - b.d;
}

/**
 * The Gregorian date of a Hijri date, or null when it does not exist
 * (day 30 of a 29-day month).
 */
export function fromHijri(target: Hijri): IsoDate | null {
  // 1 Muharram 1 AH = 622-07-19 in the Umm al-Qura proleptic reckoning; a
  // mean-length estimate lands within a couple of days, then step to it.
  const approxDays = Math.floor((target.y - 1) * 354.36707 + (target.m - 1) * 29.530589 + (target.d - 1));
  let date = addDays("0622-07-19", approxDays);
  for (let i = 0; i < 40; i++) {
    const h = toHijri(date);
    if (compare(h, target) === 0) return date;
    const gap = Math.round((target.y - h.y) * 354.36707 + (target.m - h.m) * 29.530589 + (target.d - h.d));
    if (Math.abs(gap) <= 1) {
      // Close: if the target sits between two neighbouring days it does not exist.
      const before = compare(h, target) < 0 ? h : toHijri(addDays(date, -1));
      const after = compare(h, target) < 0 ? toHijri(addDays(date, 1)) : h;
      if (compare(before, target) < 0 && compare(after, target) > 0) return null;
    }
    date = addDays(date, gap === 0 ? Math.sign(compare(target, h)) : gap);
  }
  return null;
}

export function formatHijri(h: Hijri): string {
  return `${h.d} ${HIJRI_MONTHS[h.m - 1]} ${h.y} AH`;
}

export type Observance = {
  key: string;
  name: string;
  arabic_name: string | null;
  hijri_month: number;
  hijri_day: number;
  duration_days: number;
  description: string | null;
  major: boolean;
  sort_order: number;
};

export type ObservanceAdjustment = {
  observance_key: string;
  hijri_year: number;
  offset_days: number;
  confirmed: boolean;
  note: string | null;
};

export type ObservanceOccurrence = {
  key: string;
  name: string;
  arabicName: string | null;
  description: string | null;
  major: boolean;
  hijri: Hijri;
  /** First day (Gregorian), after any moon-sighting adjustment. */
  start: IsoDate;
  /** Last day, inclusive. */
  end: IsoDate;
  computedStart: IsoDate;
  offsetDays: number;
  confirmed: boolean;
};

/** Occurrences of the observances whose span touches [from, to] (inclusive). */
export function observancesBetween(
  from: IsoDate,
  to: IsoDate,
  observances: Observance[],
  adjustments: ObservanceAdjustment[] = [],
): ObservanceOccurrence[] {
  const firstYear = toHijri(addDays(from, -40)).y;
  const lastYear = toHijri(to).y;
  const result: ObservanceOccurrence[] = [];
  for (let y = firstYear; y <= lastYear; y++) {
    for (const o of observances) {
      const hijri = { y, m: o.hijri_month, d: o.hijri_day };
      const computedStart = fromHijri(hijri);
      if (!computedStart) continue;
      const adj = adjustments.find((a) => a.observance_key === o.key && a.hijri_year === y);
      const offsetDays = adj?.offset_days ?? 0;
      const start = addDays(computedStart, offsetDays);
      const end = addDays(start, Math.max(1, o.duration_days) - 1);
      if (end < from || start > to) continue;
      result.push({
        key: o.key,
        name: o.name,
        arabicName: o.arabic_name,
        description: o.description,
        major: o.major,
        hijri,
        start,
        end,
        computedStart,
        offsetDays,
        confirmed: !!adj?.confirmed,
      });
    }
  }
  return result.sort((a, b) => a.start.localeCompare(b.start) || a.key.localeCompare(b.key));
}

/** Observances whose span covers that day. */
export function observancesOn(date: IsoDate, occurrences: ObservanceOccurrence[]): ObservanceOccurrence[] {
  return occurrences.filter((o) => o.start <= date && date <= o.end);
}

export function daysUntil(today: IsoDate, date: IsoDate): number {
  return daysBetween(today, date);
}

export { isoFromParts };
