import Link from "next/link";
import type { RepeatNote } from "@/lib/topic-data";
import { formatDate } from "@/lib/time";

const when = (n: RepeatNote) => formatDate(n.date, { weekday: "short", month: "short", day: "numeric" });
const gap = (days?: number) => (days === undefined ? "" : days === 0 ? "the same day" : `${days} day${days === 1 ? "" : "s"} apart`);

/** "Heads up: a similar topic is being given at this masjid within two weeks." */
export function TopicRepeatCallout({ repeats, linkTalks = false, className = "" }: { repeats: RepeatNote[]; linkTalks?: boolean; className?: string }) {
  if (!repeats.length) return null;
  return (
    <div role="alert" className={`rounded-xl border border-gold bg-gold-soft p-3 text-sm text-accent-foreground ${className}`}>
      <p className="font-semibold">Similar topic at this masjid within two weeks</p>
      <ul className="mt-1 list-disc space-y-0.5 ps-5">
        {repeats.map((r) => (
          <li key={r.id}>
            {r.speaker ?? "Another speaker"} — “{r.topic}”
            {linkTalks ? (
              <> (<Link href={`/admin/talks/${r.id}`} className="underline" target="_blank">{r.title}</Link>)</>
            ) : null}
            , {when(r)} at {r.masjid}, {gap(r.daysApart)}
            {r.match === "same" ? " · same topic" : ""}
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-xs opacity-80">Consider a different topic or another week, or check with the organizers.</p>
    </div>
  );
}
