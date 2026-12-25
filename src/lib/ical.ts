// Minimal RFC 5545 calendar feed: talks as timed events, observances as all-day events.

import type { TalkEvent } from "./data";
import { addDays, type IsoDate } from "./time";

export type IcalTimed = {
  uid: string;
  start: Date;
  end: Date;
  summary: string;
  description?: string;
  location?: string;
  cancelled?: boolean;
  updated?: Date;
};

export type IcalAllDay = {
  uid: string;
  start: IsoDate;
  end: IsoDate; // inclusive last day
  summary: string;
  description?: string;
};

export function escapeText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Lines longer than 75 octets continue on the next line after a space. */
export function foldLine(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let current = "";
  let size = 0;
  for (const ch of line) {
    const len = new TextEncoder().encode(ch).length;
    const limit = out.length === 0 ? 75 : 74;
    if (size + len > limit) {
      out.push(current);
      current = "";
      size = 0;
    }
    current += ch;
    size += len;
  }
  out.push(current);
  return out.join("\r\n ");
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const day = (d: IsoDate) => d.replace(/-/g, "");

/** The lines of one timed VEVENT (shared by the feed and the single-talk file). */
function timedEventLines(e: IcalTimed, now: Date): string[] {
  const lines = [
    "BEGIN:VEVENT",
    `UID:${e.uid}`,
    `DTSTAMP:${stamp(e.updated ?? now)}`,
    `DTSTART:${stamp(e.start)}`,
    `DTEND:${stamp(e.end)}`,
    `SUMMARY:${escapeText(e.summary)}`,
  ];
  if (e.location) lines.push(`LOCATION:${escapeText(e.location)}`);
  if (e.description) lines.push(`DESCRIPTION:${escapeText(e.description)}`);
  lines.push(`STATUS:${e.cancelled ? "CANCELLED" : "CONFIRMED"}`, "END:VEVENT");
  return lines;
}

export type IcalTalk = Pick<TalkEvent, "id" | "title" | "starts_at" | "ends_at" | "status" | "notes" | "masjid" | "speaker" | "topic" | "series" | "outside_speaker">;

const filled = (v: string | null | undefined): v is string => typeof v === "string" && v.trim() !== "";

/** A talk as a calendar event. The feed and the single-talk file both use this, so they say the same thing. */
export function talkToIcal(e: IcalTalk, origin: string): IcalTimed {
  const location = [e.masjid?.name, e.masjid?.address, e.masjid?.city].filter(filled).join(", ");
  const description = [e.topic?.title, e.series && `Part of ${e.series.title}`, e.notes, `${origin}/talks/${e.id}`].filter(filled).join("\n");
  const speaker = e.speaker?.full_name ?? e.outside_speaker;
  return {
    uid: `${e.id}@${new URL(origin).host}`,
    start: new Date(e.starts_at),
    end: new Date(e.ends_at),
    summary: speaker ? `${e.title} — ${speaker}` : e.title,
    ...(location && { location }),
    description,
    cancelled: e.status === "cancelled",
  };
}

/** A calendar file holding exactly one timed event, for a person to import. */
export function buildEvent(event: IcalTimed, now = new Date()): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Masjid Calendar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", ...timedEventLines(event, now), "END:VCALENDAR"];
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

export type Invitation = {
  method: "REQUEST" | "CANCEL";
  /** Must grow with every change, or calendars ignore it. */
  sequence: number;
  organizer: { name: string; email: string };
  /** Only ever the person it is sent to, so guests don't see each other's addresses. */
  guest: string;
};

/**
 * One talk as an emailed invitation (RFC 6047): mail programs put it on the
 * guest's calendar, and later ones with the same UID change or remove it.
 * The alarms are for calendars that keep them. Google ignores a sender's
 * reminders, which is why the app also emails its own.
 */
export function buildInvitation(event: IcalTimed, invite: Invitation, now = new Date()): string {
  const cancel = invite.method === "CANCEL";
  const lines = timedEventLines({ ...event, cancelled: cancel, updated: now }, now);
  lines.pop(); // END:VEVENT
  lines.push(
    `SEQUENCE:${invite.sequence}`,
    `ORGANIZER;CN="${invite.organizer.name.replace(/["\r\n]/g, "")}":mailto:${invite.organizer.email}`,
    `ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=FALSE:mailto:${invite.guest}`,
  );
  if (!cancel) for (const before of ["P1D", "PT1H"]) lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escapeText(event.summary)}`, `TRIGGER:-${before}`, "END:VALARM");
  lines.push("END:VEVENT");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Masjid Calendar//EN", "CALSCALE:GREGORIAN", `METHOD:${invite.method}`, ...lines, "END:VCALENDAR"].map(foldLine).join("\r\n") + "\r\n";
}

export function buildCalendar(name: string, timed: IcalTimed[], allDay: IcalAllDay[] = [], now = new Date()): string {
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Masjid Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(name)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
  ];
  for (const e of timed) lines.push(...timedEventLines(e, now));
  for (const e of allDay) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${day(e.start)}`,
      `DTEND;VALUE=DATE:${day(addDays(e.end, 1))}`,
      `SUMMARY:${escapeText(e.summary)}`,
      "TRANSP:TRANSPARENT",
    );
    if (e.description) lines.push(`DESCRIPTION:${escapeText(e.description)}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
