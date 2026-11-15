import { describe, expect, it } from "vitest";
import { availableSpeakers, covers, type Availability } from "./availability";
import { findTopicRepeats, repeatsFor, topicSimilarity, topicWords, type TopicTalk } from "./topics";

describe("topic similarity", () => {
  it("ignores filler words, case, plurals and spellings", () => {
    expect([...topicWords("The Tafseer of Surah Al-Kahf")]).toEqual(["tafsir", "surah", "kahf"]);
    expect(topicSimilarity("Tafsir of Surah Al-Kahf", "tafseer surah al kahf")).toBe(1);
    expect(topicSimilarity("Life of the Prophet ﷺ", "The Seerah: Life of the Prophet")).toBeGreaterThanOrEqual(0.6);
  });

  it("scores a narrower title inside a broader one as similar", () => {
    expect(topicSimilarity("Fasting", "Fiqh of Fasting")).toBeGreaterThanOrEqual(0.6);
    expect(topicSimilarity("Fiqh of Salah", "Fiqh of Prayer")).toBe(1);
  });

  it("keeps unrelated topics apart", () => {
    expect(topicSimilarity("Purifying the Heart", "Fiqh of Fasting")).toBe(0);
    expect(topicSimilarity("Tafsir of Surah Al-Kahf", "Tafsir of Surah Yasin")).toBeLessThan(0.6);
  });
});

const talk = (id: string, date: string, speaker: string | null, topic: string | null, masjid = "m1", topicId: string | null = null, status = "confirmed"): TopicTalk => ({
  id, date, masjid_id: masjid, speaker_id: speaker, topic_id: topicId, topic_title: topic, status,
});

describe("topic repeats", () => {
  it("calls out different speakers on a similar topic at one masjid within two weeks", () => {
    const r = findTopicRepeats([talk("a", "2026-12-01", "s1", "Fiqh of Fasting"), talk("b", "2026-12-15", "s2", "Fasting in Ramadan")]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ match: "similar", daysApart: 14 });
  });

  it("matches the same topic id even when titles differ", () => {
    const r = findTopicRepeats([talk("a", "2026-12-01", "s1", "Kahf", "m1", "t1"), talk("b", "2026-12-03", "s2", "Something else", "m1", "t1")]);
    expect(r[0].match).toBe("same");
  });

  it("ignores more than 14 days, other masjids, the same speaker, cancelled and topicless talks", () => {
    expect(findTopicRepeats([talk("a", "2026-12-01", "s1", "Fasting"), talk("b", "2026-12-16", "s2", "Fasting")])).toHaveLength(0);
    expect(findTopicRepeats([talk("a", "2026-12-01", "s1", "Fasting"), talk("b", "2026-12-02", "s2", "Fasting", "m2")])).toHaveLength(0);
    expect(findTopicRepeats([talk("a", "2026-12-01", "s1", "Fasting"), talk("b", "2026-12-02", "s1", "Fasting")])).toHaveLength(0);
    expect(findTopicRepeats([talk("a", "2026-12-01", "s1", "Fasting"), talk("b", "2026-12-02", "s2", "Fasting", "m1", null, "cancelled")])).toHaveLength(0);
    expect(findTopicRepeats([talk("a", "2026-12-01", "s1", null), talk("b", "2026-12-02", "s2", null)])).toHaveLength(0);
  });

  it("finds repeats for one talk in either direction", () => {
    const all = [talk("a", "2026-12-01", "s1", "Fasting"), talk("b", "2026-12-05", "s2", "Fasting"), talk("c", "2026-11-25", "s3", "Fasting")];
    expect(repeatsFor("a", all).map((r) => r.other.id).sort()).toEqual(["b", "c"]);
  });
});

const av = (p: Partial<Availability>): Availability => ({
  id: "x", speaker_id: "s1", masjid_id: null, weekday: 5, start_time: "13:00:00", end_time: "15:00:00", preference: "preferred", notes: null, ...p,
});

describe("availability", () => {
  // 2026-12-04 is a Friday.
  it("covers a talk inside the window on that weekday and masjid", () => {
    expect(covers(av({}), "m1", "2026-12-04", "13:15", 45)).toBe(true);
    expect(covers(av({}), "m1", "2026-12-04", "14:30", 45)).toBe(false); // runs past 3pm
    expect(covers(av({}), "m1", "2026-12-03", "13:15", 45)).toBe(false); // Thursday
    expect(covers(av({ masjid_id: "m2" }), "m1", "2026-12-04", "13:15", 45)).toBe(false);
  });

  it("ranks preferred and masjid-specific windows first, one entry per speaker", () => {
    const list = availableSpeakers(
      [
        av({ id: "1", speaker_id: "s1", preference: "available" }),
        av({ id: "2", speaker_id: "s2", masjid_id: "m1" }),
        av({ id: "3", speaker_id: "s3" }),
        av({ id: "4", speaker_id: "s1", masjid_id: "m1", preference: "available" }),
      ],
      "m1", "2026-12-04", "13:15", 45,
    );
    expect(list.map((a) => a.id)).toEqual(["2", "3", "4"]);
  });
});
