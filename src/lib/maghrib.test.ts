import { describe, expect, it } from "vitest";
import { afterMaghrib, maghribOn } from "./maghrib";
import { expandSlot, slotTime, type RecurringSlot } from "./recurrence";
import { timeInZone } from "./time";

const NEW_YORK = { latitude: 40.7128, longitude: -74.006, maghrib_after_adhan: 0 };
const FIRDAUS = { latitude: 26.695, longitude: -80.11, maghrib_after_adhan: 10 };
const AL_IMAN = { latitude: 26.154, longitude: -80.177, maghrib_after_adhan: 10 };
const clock = (d: Date | null) => minutes(timeInZone(d!, "America/New_York"));
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

describe("Maghrib", () => {
  // Published sunsets for New York City, then West Palm Beach.
  it.each([["2026-03-20", "19:08"], ["2026-06-21", "20:31"], ["2026-09-22", "18:54"], ["2026-12-21", "16:32"]])("the sun sets on %s at about %s", (date, at) => {
    expect(Math.abs(clock(maghribOn(date, NEW_YORK)) - minutes(at))).toBeLessThanOrEqual(1);
  });
  it.each([["2026-12-01", "17:27"], ["2026-12-26", "17:35"], ["2026-12-31", "17:38"]])("at Masjid Firdaus the sun sets on %s at about %s", (date, at) => {
    expect(Math.abs(clock(maghribOn(date, { ...FIRDAUS, maghrib_after_adhan: 0 })) - minutes(at))).toBeLessThanOrEqual(1);
  });

  it("is prayed as long after the adhan as the masjid says, at its own sunset", () => {
    const at = (place: Parameters<typeof maghribOn>[1]) => clock(maghribOn("2026-12-26", place));
    expect(at(AL_IMAN) - at({ ...AL_IMAN, maghrib_after_adhan: 5 })).toBe(5);
    expect(at(AL_IMAN)).toBeGreaterThan(at(FIRDAUS));
    expect([maghribOn("2026-12-26", { ...FIRDAUS, latitude: null }), afterMaghrib("2026-12-26", null, FIRDAUS)]).toEqual([null, null]);
  });

  it("moves a weekly time with the sun, and names it", () => {
    const slot: RecurringSlot = {
      id: "s", masjid_id: "m", label: "Halaqa", kind: "halaqa", weekday: 6, start_time: "18:00", after_maghrib: 15, masjid: NEW_YORK, duration_min: 45,
      frequency: "weekly", week_of_month: null, starts_on: "2026-01-01", ends_on: null, active: true,
    };
    const [winter] = expandSlot(slot, "2026-12-26", "2026-12-26"), [summer] = expandSlot(slot, "2026-06-20", "2026-06-20");
    expect(winter.startsAt.getTime()).toBe(maghribOn("2026-12-26", NEW_YORK)!.getTime() + 15 * 60_000);
    expect(minutes(timeInZone(summer.startsAt, "America/New_York")) - minutes(timeInZone(winter.startsAt, "America/New_York"))).toBeGreaterThan(200);
    expect(winter.endsAt.getTime() - winter.startsAt.getTime()).toBe(45 * 60_000);
    expect([slotTime(slot), slotTime({ ...slot, after_maghrib: 0 }), slotTime({ start_time: "13:15:00" })]).toEqual(["15 min after Maghrib", "Maghrib", "1:15 PM"]);
  });
});
