// Unit tests for the single-talk calendar file. Test data is the locked test
// plan's README data (docs/test-plan/README.md), shared with the e2e runner in
// e2e/fixtures/talk-ics.json. Every test name starts with its plan ID.
import { describe, expect, it } from "vitest";
import fixtures from "../../e2e/fixtures/talk-ics.json";
import { buildCalendar, buildEvent, talkToIcal, type IcalTalk } from "./ical";

type Fx = (typeof fixtures)["talks"][number];
const ORIGIN = "https://masjid-calendar.example";
const ID_OF = (key: string) => fixtures.talks.find((t) => t.key === key)!.id;

function toTalk(fx: Fx): IcalTalk {
  const m = fixtures.masjids[fx.masjid as keyof typeof fixtures.masjids];
  const s = fx.speaker ? fixtures.speakers[fx.speaker as keyof typeof fixtures.speakers] : null;
  const t = fx.topic ? fixtures.topics[fx.topic as keyof typeof fixtures.topics] : null;
  const se = fx.series ? fixtures.series[fx.series as keyof typeof fixtures.series] : null;
  return {
    id: fx.id,
    title: fx.title,
    starts_at: fx.startUtc,
    ends_at: fx.endUtc,
    status: fx.status as IcalTalk["status"],
    notes: fx.notes,
    masjid: { id: m.id, name: m.name, color: "#0f766e", address: m.address, city: m.city },
    speaker: s ? { id: s.id, full_name: s.full_name, title: null } : null,
    topic: t ? { id: t.id, title: t.title, category: null } : null,
    series: se ? { id: se.id, title: se.title } : null,
  };
}

/** The file for one fixture talk, as the download route would write it. */
function fileFor(key: string): string {
  const fx = fixtures.talks.find((t) => t.key === key)!;
  return buildEvent(talkToIcal(toTalk(fx), ORIGIN), new Date("2026-12-10T12:00:00Z"));
}

// README "Reading the file": unfold, then unescape TEXT values.
const unfold = (ics: string) => ics.replace(/\r\n[ \t]/g, "");
const unescapeText = (v: string) => v.replace(/\\([\\;,nN])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c));
function prop(ics: string, name: string): string | undefined {
  const line = unfold(ics).split("\r\n").find((l) => l.startsWith(name + ":") || l.startsWith(name + ";"));
  return line ? line.slice(line.indexOf(":") + 1) : undefined;
}
const text = (ics: string, name: string) => unescapeText(prop(ics, name) ?? "");
const notesLines = (ics: string) => text(ics, "DESCRIPTION").split("\n").filter((l) => l.trim() !== "");
const count = (ics: string, needle: string) => ics.split("\r\n").filter((l) => l === needle).length;
/** A UTC value like 20270715T230000Z as an ISO instant. */
const instant = (v: string | undefined) => {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(v ?? "");
  if (!m) throw new Error(`not a UTC date-time: ${v}`);
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.000Z`;
};
const inLosAngeles = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .format(new Date(iso))
    .replace(",", "");

describe("AC-R1-3 file content: every field, blank parts and 'To be announced'", () => {
  it("AC-R1-3 each file has exactly one event", () => {
    for (const key of ["T-JUL", "T-TBA", "T-MIN", "T-SERIES"]) {
      const ics = fileFor(key);
      expect(count(ics, "BEGIN:VEVENT"), key).toBe(1);
      expect(count(ics, "END:VEVENT"), key).toBe(1);
    }
  });

  it("AC-R1-3 T-JUL: title, location, four notes lines", () => {
    const ics = fileFor("T-JUL");
    expect(text(ics, "SUMMARY")).toBe("Patience in Hardship — Yusuf Ahmed");
    expect(text(ics, "LOCATION")).toBe("Masjid Al-Noor, 123 Main St, Springfield");
    const lines = notesLines(ics);
    expect(lines).toHaveLength(4);
    expect(lines.filter((l) => !/^https?:\/\//.test(l)).sort()).toEqual(["Bring a notebook", "Part of Ramadan Nights", "Sabr"]);
    const url = lines.filter((l) => /^https?:\/\//.test(l));
    expect(url).toHaveLength(1);
    expect(url[0]).toContain(ID_OF("T-JUL"));
  });

  it("AC-R1-3 T-TBA: title alone, no dash, no 'To be announced'", () => {
    const ics = fileFor("T-TBA");
    expect(text(ics, "SUMMARY")).toBe("Open Q&A");
    expect(text(ics, "SUMMARY")).not.toContain("—");
    expect(unfold(ics)).not.toContain("To be announced");
  });

  it("AC-R1-3 T-MIN: location is the masjid name, notes are the address line only", () => {
    const ics = fileFor("T-MIN");
    expect(text(ics, "LOCATION")).toBe("Masjid Minimal");
    const lines = notesLines(ics);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^https?:\/\//);
    for (const bad of ["Part of", "undefined", "null", "None"]) expect(text(ics, "DESCRIPTION")).not.toContain(bad);
  });

  it("AC-R1-3 T-SERIES: a whitespace-only address counts as blank", () => {
    const ics = fileFor("T-SERIES");
    expect(text(ics, "LOCATION")).toBe("Masjid Al-Falah, Riverton");
    const lines = notesLines(ics);
    expect(lines).toHaveLength(2);
    expect(lines).toContain("Part of Ramadan Nights");
    expect(lines.filter((l) => /^https?:\/\//.test(l))).toHaveLength(1);
  });
});

describe("AC-R3-1 fixed instants across DST, midnight and Los Angeles", () => {
  const EXPECTED: Record<string, { start: string; end: string; laStart: string; laEnd: string }> = {
    "T-JUL": { start: "2027-07-15T23:00:00.000Z", end: "2027-07-16T00:30:00.000Z", laStart: "2027-07-15 16:00", laEnd: "2027-07-15 17:30" },
    "T-JAN": { start: "2027-01-15T00:00:00.000Z", end: "2027-01-15T01:30:00.000Z", laStart: "2027-01-14 16:00", laEnd: "2027-01-14 17:30" },
    "T-PAST": { start: "2026-11-05T23:30:00.000Z", end: "2026-11-06T00:30:00.000Z", laStart: "2026-11-05 15:30", laEnd: "2026-11-05 16:30" },
    "T-LATE": { start: "2027-01-15T04:30:00.000Z", end: "2027-01-15T05:30:00.000Z", laStart: "2027-01-14 20:30", laEnd: "2027-01-14 21:30" },
    "T-DSTSTART": { start: "2027-03-14T23:00:00.000Z", end: "2027-03-15T00:00:00.000Z", laStart: "2027-03-14 16:00", laEnd: "2027-03-14 17:00" },
    "T-DSTEND": { start: "2027-11-08T00:00:00.000Z", end: "2027-11-08T01:00:00.000Z", laStart: "2027-11-07 16:00", laEnd: "2027-11-07 17:00" },
  };

  it("AC-R3-1 every start and end equals the plan's table, in UTC and in Los Angeles", () => {
    for (const [key, want] of Object.entries(EXPECTED)) {
      const ics = fileFor(key);
      const start = instant(prop(ics, "DTSTART"));
      const end = instant(prop(ics, "DTEND"));
      expect(start, `${key} start`).toBe(want.start);
      expect(end, `${key} end`).toBe(want.end);
      expect(inLosAngeles(start), `${key} LA start`).toBe(want.laStart);
      expect(inLosAngeles(end), `${key} LA end`).toBe(want.laEnd);
    }
  });

  it("AC-R3-1 nothing is floating: every date-time ends in Z, and no VTIMEZONE is needed", () => {
    for (const key of Object.keys(EXPECTED)) {
      const raw = unfold(fileFor(key));
      const dates = raw.split("\r\n").filter((l) => /^(DTSTART|DTEND|DTSTAMP)/.test(l));
      expect(dates, key).toHaveLength(3);
      for (const l of dates) expect(l, key).toMatch(/^(DTSTART|DTEND|DTSTAMP):\d{8}T\d{6}Z$/);
      const tzids = raw.match(/TZID=([^:;\r\n]+)/g) ?? [];
      expect(count(raw, "BEGIN:VTIMEZONE"), key).toBe(new Set(tzids).size);
    }
  });

  it("AC-R3-1 summer and winter at the same local time differ by one hour in UTC", () => {
    const jul = instant(prop(fileFor("T-JUL"), "DTSTART")); // 19:00 EDT
    const jan = instant(prop(fileFor("T-JAN"), "DTSTART")); // 19:00 EST
    expect(jul.slice(11, 16)).toBe("23:00");
    expect(jan.slice(11, 16)).toBe("00:00");
  });
});

describe("AC-R3-2 special text survives, and the file follows the format importers rely on", () => {
  const ics = fileFor("T-SPECIAL");
  const sp = fixtures.talks.find((t) => t.key === "T-SPECIAL")!;

  it("AC-R3-2 title, location and notes unescape to the source text", () => {
    expect(text(ics, "SUMMARY")).toBe(
      "Tafsir of Surat al-Kahf; verses 1–10, part 2, with Q&A, notes, and discussion — دروس من سورة الكهف — عبد الله بن يوسف",
    );
    expect(text(ics, "LOCATION")).toBe("Masjid Al-Huda; East Campus, 45 Oak Ave, Suite 2, Riverton");
    const lines = text(ics, "DESCRIPTION").split("\n");
    expect(lines).toContain("Reflections; trials, and patience");
    expect(lines).toContain("Part of Kahf, Fridays");
    const at = lines.indexOf("Line one");
    expect(at).toBeGreaterThanOrEqual(0);
    expect(lines.slice(at, at + 4)).toEqual(["Line one", "Line two; with, punctuation", "Backslash \\ here", "Arabic: بسم الله الرحمن الرحيم"]);
    expect(sp.notes).toContain("Backslash \\ here");
  });

  it("AC-R3-2 raw text: escapes, CRLF, 75 octets, UTF-8 per line, one UID and DTSTAMP", () => {
    const logical = unfold(ics).split("\r\n");
    for (const name of ["SUMMARY", "LOCATION", "DESCRIPTION"]) {
      const value = logical.find((l) => l.startsWith(name + ":"))!.slice(name.length + 1);
      expect(value.replace(/\\[\\;,nN]/g, ""), name).not.toMatch(/[;,\\]/);
    }
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    const bytes = new TextEncoder().encode(ics);
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    // Each physical line is valid UTF-8 by itself (no split inside a character).
    const dec = new TextDecoder("utf-8", { fatal: true });
    let start = 0;
    for (let i = 0; i < bytes.length - 1; i++) {
      if (bytes[i] === 13 && bytes[i + 1] === 10) {
        expect(dec.decode(bytes.slice(start, i))).not.toContain("�");
        start = i + 2;
      }
    }
    expect(count(unfold(ics), "BEGIN:VEVENT")).toBe(1);
    expect(logical.filter((l) => l.startsWith("UID:"))).toHaveLength(1);
    expect(logical.filter((l) => l.startsWith("DTSTAMP:"))).toHaveLength(1);
    expect(logical.some((l) => l.startsWith("DTEND")) && logical.some((l) => l.startsWith("DURATION"))).toBe(false);
  });
});

describe("SEC-2 text in a talk can't add events or properties to the file", () => {
  const ics = fileFor("T-INJECT");
  const src = fixtures.talks.find((t) => t.key === "T-INJECT")!;

  it("SEC-2 exactly one event, no ATTACH line, no 'Injected' summary", () => {
    const lines = ics.split("\r\n");
    expect(lines.filter((l) => l === "BEGIN:VEVENT")).toHaveLength(1);
    expect(lines.filter((l) => l === "END:VEVENT")).toHaveLength(1);
    expect(lines.some((l) => l.startsWith("ATTACH"))).toBe(false);
    expect(lines.some((l) => l === "SUMMARY:Injected")).toBe(false);
    expect(text(ics, "SUMMARY")).not.toBe("Injected");
  });

  it("SEC-2 unescaped title and notes equal the source, CR LF as line breaks", () => {
    const crlf = (s: string) => s.replace(/\r\n/g, "\n");
    expect(text(ics, "SUMMARY")).toBe(`${crlf(src.title)} — Yusuf Ahmed`);
    const notes = text(ics, "DESCRIPTION");
    expect(notes.startsWith(crlf(src.notes!) + "\n")).toBe(true);
    expect(notes.slice(crlf(src.notes!).length + 1)).toBe(`${ORIGIN}/talks/${src.id}`);
  });
});

describe("buildEvent shape (single-talk file, shared with the feed)", () => {
  const talk = toTalk(fixtures.talks.find((t) => t.key === "T-JUL")!);

  it("writes a calendar with one event and none of the feed-only lines", () => {
    const ics = buildEvent(talkToIcal(talk, ORIGIN), new Date("2026-12-10T00:00:00Z"));
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    for (const l of ["PRODID:-//Masjid Calendar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "STATUS:CONFIRMED", `UID:${talk.id}@masjid-calendar.example`]) expect(ics).toContain(l);
    for (const l of ["X-WR-CALNAME", "REFRESH-INTERVAL", "VTIMEZONE"]) expect(ics).not.toContain(l);
  });

  it("matches the subscribed feed's entry for the same talk (R1.6)", () => {
    const e = talkToIcal(talk, ORIGIN);
    const feed = buildCalendar("Feed", [e]);
    const file = buildEvent(e);
    for (const name of ["SUMMARY", "LOCATION", "DESCRIPTION"]) expect(prop(file, name), name).toBe(prop(feed, name));
  });
});
