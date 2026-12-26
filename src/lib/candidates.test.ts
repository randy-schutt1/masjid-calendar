import { describe, expect, it } from "vitest";
import type { Availability } from "./availability";
import { rankCandidates } from "./candidates";

const window = (speaker_id: string, preference: Availability["preference"], start = "13:00", end = "15:00"): Availability => ({
  id: speaker_id, speaker_id, masjid_id: null, weekday: 5, start_time: start, end_time: end, preference, notes: null,
});
const people = ["ifneeded", "preferred", "away", "speaking", "chosen", "silent", "evenings"];

describe("rankCandidates", () => {
  // 2027-01-01 is a Friday.
  const { free, notFree } = rankCandidates({
    speakers: people.map((id) => ({ id, name: id })),
    availability: [window("ifneeded", "available"), window("preferred", "preferred"), window("away", "preferred"), window("speaking", "preferred"), window("evenings", "preferred", "18:00", "20:00")],
    away: [{ speaker_id: "away", starts_on: "2026-12-30", ends_on: "2027-01-01" }],
    chosen: [{ speaker_id: "chosen", masjid_id: "m" }, { speaker_id: "silent", masjid_id: "elsewhere" }, { speaker_id: "evenings", masjid_id: "m" }],
    busy: [{ speaker_id: "speaking", at: "Masjid B" }],
    masjidId: "m",
    date: "2027-01-01",
    start: "13:15",
    durationMin: 30,
  });
  const why = (id: string) => notFree.find((c) => c.id === id)?.why;

  it("lists free speakers best first, then those who only chose the masjid", () => {
    expect(free.map((c) => c.id)).toEqual(["preferred", "ifneeded", "chosen"]);
    expect(free[0].why).toBe("Free Fridays 1:00 PM to 3:00 PM");
    expect(free[1].why).toContain("if needed");
  });
  it("says why the others are not free", () => {
    expect(why("away")).toBe("Away that day");
    expect(why("speaking")).toBe("Speaking at Masjid B");
    expect(why("evenings")).toBe("Not one of their free times");
    expect(why("silent")).toBe("Hasn’t shared free times");
  });
  it("lists everyone once", () => {
    expect([...free, ...notFree].map((c) => c.id).sort()).toEqual([...people].sort());
  });
});
