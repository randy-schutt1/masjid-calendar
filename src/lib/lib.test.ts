import { describe, expect, it } from "vitest";
import { fromHijri, observancesBetween, toHijri, type Observance } from "./hijri";
import { expandSlot, openOccurrences, type RecurringSlot } from "./recurrence";
import { buildCalendar, foldLine } from "./ical";
import { addDays, weekdayOf, zonedToUtc } from "./time";

const obs = (key: string, m: number, d: number, duration = 1): Observance => ({
  key, name: key, arabic_name: null, hijri_month: m, hijri_day: d, duration_days: duration,
  description: null, major: true, sort_order: 0,
});

describe("hijri", () => {
  it("converts known Umm al-Qura dates", () => {
    expect(toHijri("2026-02-18")).toEqual({ y: 1447, m: 9, d: 1 }); // 1 Ramadan 1447
    expect(toHijri("2025-03-01")).toEqual({ y: 1446, m: 9, d: 1 }); // 1 Ramadan 1446
  });

  it("round-trips Hijri → Gregorian", () => {
    expect(fromHijri({ y: 1447, m: 9, d: 1 })).toBe("2026-02-18");
    expect(fromHijri({ y: 1446, m: 10, d: 1 })).toBe("2025-03-30"); // Eid al-Fitr 1446
    for (let i = 0; i < 800; i += 37) {
      const date = addDays("2025-01-01", i);
      expect(fromHijri(toHijri(date))).toBe(date);
    }
  });

  it("returns null for day 30 of a 29-day month", () => {
    const thirty = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => fromHijri({ y: 1447, m, d: 30 }));
    expect(thirty.some((d) => d === null)).toBe(true);
    expect(thirty.some((d) => d !== null)).toBe(true);
  });

  it("lists observances in a range and applies moon-sighting offsets", () => {
    const list = [obs("ramadan", 9, 1, 30), obs("eid", 10, 1)];
    const plain = observancesBetween("2026-01-01", "2026-12-31", list);
    expect(plain.map((o) => [o.key, o.start])).toEqual([
      ["ramadan", "2026-02-18"],
      ["eid", "2026-03-20"],
    ]);
    const shifted = observancesBetween("2026-01-01", "2026-12-31", list, [
      { observance_key: "eid", hijri_year: 1447, offset_days: 1, confirmed: true, note: null },
    ]);
    expect(shifted.find((o) => o.key === "eid")).toMatchObject({ start: "2026-03-21", computedStart: "2026-03-20", confirmed: true });
  });

  it("includes an observance already under way at the start of the range", () => {
    const list = [obs("ramadan", 9, 1, 30)];
    expect(observancesBetween("2026-03-01", "2026-03-31", list)).toHaveLength(1);
  });
});

describe("time", () => {
  it("handles daylight saving when converting wall-clock to UTC", () => {
    expect(zonedToUtc("2026-01-09", "13:15", "America/New_York").toISOString()).toBe("2026-01-09T18:15:00.000Z");
    expect(zonedToUtc("2026-07-10", "13:15", "America/New_York").toISOString()).toBe("2026-07-10T17:15:00.000Z");
  });
});

const slot = (over: Partial<RecurringSlot> = {}): RecurringSlot => ({
  id: "s1", masjid_id: "m1", label: "Jumu'ah", kind: "khutbah", weekday: 5, start_time: "13:15:00",
  duration_min: 45, frequency: "weekly", week_of_month: null, starts_on: "2026-01-01", ends_on: null, active: true,
  ...over,
});

describe("recurrence", () => {
  it("expands weekly slots on the right weekday", () => {
    const occ = expandSlot(slot(), "2026-11-01", "2026-11-30", "America/New_York");
    expect(occ.map((o) => o.date)).toEqual(["2026-11-06", "2026-11-13", "2026-11-20", "2026-11-27"]);
    expect(occ.every((o) => weekdayOf(o.date) === 5)).toBe(true);
    expect(occ[0].endsAt.getTime() - occ[0].startsAt.getTime()).toBe(45 * 60_000);
  });

  it("biweekly counts from the first occurrence on or after starts_on", () => {
    const occ = expandSlot(slot({ frequency: "biweekly", starts_on: "2026-11-06" }), "2026-11-01", "2026-12-31");
    expect(occ.map((o) => o.date)).toEqual(["2026-11-06", "2026-11-20", "2026-12-04", "2026-12-18"]);
  });

  it("monthly picks the nth or last weekday", () => {
    expect(expandSlot(slot({ frequency: "monthly", week_of_month: 2 }), "2026-11-01", "2026-12-31").map((o) => o.date))
      .toEqual(["2026-11-13", "2026-12-11"]);
    expect(expandSlot(slot({ frequency: "monthly", week_of_month: 5 }), "2026-11-01", "2026-12-31").map((o) => o.date))
      .toEqual(["2026-11-27", "2026-12-25"]);
  });

  it("respects ends_on and hides filled occurrences", () => {
    const s = slot({ ends_on: "2026-11-14" });
    const open = openOccurrences([s], [{ slot_id: "s1", slot_date: "2026-11-06" }], "2026-11-01", "2026-11-30");
    expect(open.map((o) => o.date)).toEqual(["2026-11-13"]);
  });
});

describe("ical", () => {
  it("builds a valid feed with escaped text and folded lines", () => {
    const ics = buildCalendar("Test", [{
      uid: "e1@test", start: new Date("2026-11-20T18:15:00Z"), end: new Date("2026-11-20T19:00:00Z"),
      summary: "Tafsir, Al-Kahf; part 1", location: "Masjid An-Noor",
    }], [{ uid: "o1@test", start: "2027-02-08", end: "2027-03-09", summary: "Ramadan" }], new Date("2026-11-15T00:00:00Z"));
    expect(ics).toContain("DTSTART:20261120T181500Z");
    expect(ics).toContain("SUMMARY:Tafsir\\, Al-Kahf\\; part 1");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270208");
    expect(ics).toContain("DTEND;VALUE=DATE:20270310");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    const long = foldLine("DESCRIPTION:" + "x".repeat(200));
    expect(long.split("\r\n ").every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });
});
