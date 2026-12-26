// Maghrib is prayed 10 minutes after the adhan (or what the masjid says), and the
// adhan is at sunset, so its clock time is worked out for each date and masjid
// (NOAA's sunset formula, good to a minute).

import { daysBetween, partsOf, type IsoDate } from "./time";

/** What a masjid's Maghrib is worked out from. */
export type Place = { latitude: number | null; longitude: number | null; maghrib_after_adhan: number };

const rad = Math.PI / 180;
const sin = (deg: number) => Math.sin(deg * rad);
const cos = (deg: number) => Math.cos(deg * rad);
const tan = (deg: number) => Math.tan(deg * rad);

/** When Maghrib is prayed at a masjid on a date; null when its location isn't known. Same sums as maghrib_on() in the database: change both together. */
export function maghribOn(date: IsoDate, place: Place | null | undefined): Date | null {
  if (place?.latitude == null || place.longitude == null) return null;
  const { latitude, longitude, maghrib_after_adhan: afterAdhan } = place;
  const t = (daysBetween("2000-01-01", date) + 0.25 - longitude / 360) / 36525;
  const l0 = 280.46646 + 36000.76983 * t;
  const m = 357.52911 + 35999.05029 * t;
  const ecc = 0.016708634 - 0.000042037 * t;
  const node = 125.04 - 1934.136 * t;
  const lambda = l0 + (1.914602 - 0.004817 * t) * sin(m) + 0.019993 * sin(2 * m) + 0.000289 * sin(3 * m) - 0.00569 - 0.00478 * sin(node);
  const eps = 23.439291 - 0.0130042 * t + 0.00256 * cos(node);
  const decl = Math.asin(sin(eps) * sin(lambda)) / rad;
  const y = tan(eps / 2) ** 2;
  const eot = (4 / rad) * (y * sin(2 * l0) - 2 * ecc * sin(m) + 4 * ecc * y * sin(m) * cos(2 * l0) - 0.5 * y * y * sin(4 * l0) - 1.25 * ecc * ecc * sin(2 * m));
  const halfDay = Math.acos(cos(90.833) / (cos(latitude) * cos(decl)) - tan(latitude) * tan(decl)) / rad;
  const { y: year, m: month, d } = partsOf(date);
  return new Date(Date.UTC(year, month - 1, d, 0, afterAdhan + Math.round(720 - 4 * longitude - eot + 4 * halfDay)));
}

/** How long after the prayer begins a talk can start. */
export const AFTER_MAGHRIB = [
  { value: "0", label: "At Maghrib prayer" },
  ...[5, 10, 15, 20, 30].map((n) => ({ value: String(n), label: `${n} minutes after Maghrib prayer starts` })),
];

/** When a talk that follows Maghrib starts on a date; null when it keeps a clock time. */
export function afterMaghrib(date: IsoDate, minutes: number | null | undefined, place: Place | null | undefined): Date | null {
  const prayer = minutes == null ? null : maghribOn(date, place);
  return prayer && new Date(prayer.getTime() + minutes! * 60_000);
}
