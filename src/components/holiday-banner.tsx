import Link from "next/link";
import type { ObservanceOccurrence } from "@/lib/hijri";
import { formatHijri } from "@/lib/hijri";
import { daysBetween, formatDate, type IsoDate } from "@/lib/time";

export function countdown(today: IsoDate, o: ObservanceOccurrence) {
  if (o.start <= today && today <= o.end) {
    const day = daysBetween(o.start, today) + 1;
    return o.start === o.end ? "Today" : `Day ${day}`;
  }
  const n = daysBetween(today, o.start);
  return n === 1 ? "Tomorrow" : `In ${n} days`;
}

/** The next (or current) major observance, front and centre. */
export function HolidayBanner({ today, occurrences }: { today: IsoDate; occurrences: ObservanceOccurrence[] }) {
  const next = occurrences.find((o) => o.end >= today && o.major) ?? occurrences.find((o) => o.end >= today);
  if (!next) return null;
  return (
    <Link
      href="/holidays"
      className="group flex items-center justify-between gap-4 rounded-2xl border border-gold/40 bg-gold-soft px-5 py-4 transition-colors hover:border-gold"
    >
      <div className="min-w-0">
        <p className="text-xs font-semibold tracking-wider text-accent-foreground/80 uppercase">{countdown(today, next)}</p>
        <p className="font-heading text-xl font-semibold text-accent-foreground sm:text-2xl">
          {next.name}
          {next.arabicName && <span className="font-arabic ms-3 text-lg font-normal opacity-80">{next.arabicName}</span>}
        </p>
        <p className="text-sm text-accent-foreground/80">
          {formatDate(next.start, { weekday: "long", month: "long", day: "numeric", year: "numeric" })} · {formatHijri(next.hijri)}
          {!next.confirmed && " · expected"}
        </p>
      </div>
      <span className="hidden text-sm font-medium text-accent-foreground group-hover:underline sm:block">All Islamic dates →</span>
    </Link>
  );
}
