// Calendar dates are plain "YYYY-MM-DD" strings in the community's time zone.
// Instants (talk start/end) are Date / ISO timestamps in UTC.

export const TIME_ZONE = process.env.NEXT_PUBLIC_TIME_ZONE || "America/New_York";

export type IsoDate = string; // YYYY-MM-DD

const pad = (n: number) => String(n).padStart(2, "0");

export function isoFromParts(y: number, m: number, d: number): IsoDate {
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function partsOf(date: IsoDate): { y: number; m: number; d: number } {
  const [y, m, d] = date.split("-").map(Number);
  return { y, m, d };
}

/** Noon UTC on that calendar date: safe for day arithmetic and Intl calendars. */
export function utcNoon(date: IsoDate): Date {
  const { y, m, d } = partsOf(date);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const t = utcNoon(date);
  t.setUTCDate(t.getUTCDate() + days);
  return isoFromParts(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((utcNoon(to).getTime() - utcNoon(from).getTime()) / 86_400_000);
}

/** 0 = Sunday. */
export function weekdayOf(date: IsoDate): number {
  return utcNoon(date).getUTCDay();
}

/** The calendar date an instant falls on in the given zone. */
export function dateInZone(instant: Date, timeZone = TIME_ZONE): IsoDate {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function todayInZone(timeZone = TIME_ZONE): IsoDate {
  return dateInZone(new Date(), timeZone);
}

/** Minutes the zone is ahead of UTC at that instant. */
function zoneOffsetMinutes(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(instant);
  const n = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
  return Math.round((asUtc - instant.getTime()) / 60_000);
}

/** The instant a wall-clock time on a date happens in the zone ("2026-03-08", "13:15"). */
export function zonedToUtc(date: IsoDate, time: string, timeZone = TIME_ZONE): Date {
  const { y, m, d } = partsOf(date);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let result = guess - zoneOffsetMinutes(new Date(guess), timeZone) * 60_000;
  // Second pass settles dates that straddle a daylight-saving change.
  result = guess - zoneOffsetMinutes(new Date(result), timeZone) * 60_000;
  return new Date(result);
}

/** "HH:MM" wall-clock time of an instant in the zone. */
export function timeInZone(instant: Date, timeZone = TIME_ZONE): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(instant);
}

export function formatTime(instant: Date | string, timeZone = TIME_ZONE): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(instant));
}

export function formatDate(date: IsoDate, opts: Intl.DateTimeFormatOptions = { weekday: "long", month: "long", day: "numeric" }): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...opts }).format(utcNoon(date));
}

export function startOfWeek(date: IsoDate): IsoDate {
  return addDays(date, -weekdayOf(date));
}

export function startOfMonth(date: IsoDate): IsoDate {
  const { y, m } = partsOf(date);
  return isoFromParts(y, m, 1);
}

export function addMonths(date: IsoDate, months: number): IsoDate {
  const { y, m } = partsOf(date);
  const t = new Date(Date.UTC(y, m - 1 + months, 1, 12));
  return isoFromParts(t.getUTCFullYear(), t.getUTCMonth() + 1, 1);
}

export function isIsoDate(value: unknown): value is IsoDate {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(utcNoon(value).getTime());
}

/**
 * The current instant, for Server Components that render once per request
 * (after `connection()`), where it cannot change between renders.
 */
export function requestTime(): number {
  return Date.now();
}
