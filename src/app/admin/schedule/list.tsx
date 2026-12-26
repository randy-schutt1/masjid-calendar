import Link from "next/link";
import type { TalkEvent } from "@/lib/data";
import { needsSpeaker, whoSpeaks, type OpenSlot } from "@/lib/schedule";
import { addDays, dateInZone, formatDate, formatTime, startOfWeek } from "@/lib/time";
import { cn } from "@/lib/utils";

export type Row = { at: string } & ({ event: TalkEvent; problems: string[]; slot?: undefined } | { slot: OpenSlot; event?: undefined });

export const PILL = {
  open: { label: "Needs a speaker", look: "bg-open-slot text-open-slot-foreground" },
  held: { label: "Waiting for masjid", look: "bg-gold-soft text-accent-foreground" },
  confirmed: { label: "Confirmed", look: "bg-secondary text-secondary-foreground" },
  draft: { label: "Draft", look: "border border-dashed text-muted-foreground" },
  cancelled: { label: "Cancelled", look: "bg-muted text-muted-foreground" },
};
export const pillOf = (e: TalkEvent) => PILL[e.status !== "draft" && needsSpeaker(e) ? "open" : e.status];

/** Talks and open dates together, soonest first. Tapping one opens it beside the list. */
export function ScheduleList({ rows, today, month, selected, base }: { rows: Row[]; today: string; month: string | null; selected?: string; base: string }) {
  if (rows.length === 0) return <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">No dates match.</p>;
  const nextWeek = addDays(startOfWeek(today), 7);
  const groupOf = (d: string) => month ?? (d < nextWeek ? "This week" : d < addDays(nextWeek, 7) ? "Next week" : "Later");
  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const g = groupOf(dateInZone(new Date(r.at)));
    groups.set(g, [...(groups.get(g) ?? []), r]);
  }
  return (
    <div className="space-y-6">
      {[...groups].map(([name, items]) => (
        <section key={name}>
          <h2 className="mb-2 font-semibold">{name}</h2>
          <ul className="divide-y overflow-hidden rounded-xl border bg-card">
            {items.map((r) => {
              const day = dateInZone(new Date(r.at));
              const key = r.event ? r.event.id : r.slot.slotId + r.slot.date;
              const who = r.event ? whoSpeaks(r.event) : null;
              const pill = r.event ? pillOf(r.event) : PILL.open;
              const off = r.event?.status === "cancelled";
              const flag = r.event && (r.problems[0] ?? (r.event.status === "confirmed" && r.event.speaker_id && !r.event.topic_id && day >= today ? "No topic yet" : null));
              return (
                <li key={key} {...(r.event ? { "data-event": key } : { "data-slot": key })}>
                  <Link
                    href={r.event ? `${base}talk=${key}` : `${base}slot=${r.slot.slotId}&date=${r.slot.date}`}
                    scroll={false}
                    aria-current={selected === key ? "true" : undefined}
                    className={cn("grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-1.5 px-4 py-3 outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset sm:grid-cols-[6.5rem_minmax(0,1fr)_auto]", selected === key && "bg-muted")}
                  >
                    <span className="text-sm">
                      <span className="block font-semibold">{formatDate(day, { weekday: "short", month: "short", day: "numeric" })}</span>
                      <span className="text-muted-foreground tabular-nums">{formatTime(r.at)}</span>
                    </span>
                    <span className="min-w-0">
                      <span className={cn("block font-semibold wrap-anywhere", !who && !off && "text-open-slot-foreground", off && "line-through")}>{who ?? "No speaker yet"}</span>
                      <span className="block text-sm text-muted-foreground">
                        <span aria-hidden="true" className="me-1.5 inline-block size-2.5 rounded-full" style={{ background: r.event ? r.event.masjid?.color : r.slot.color }} />
                        {r.event ? r.event.title : r.slot.label} · {r.event ? r.event.masjid?.name : r.slot.masjidName}
                      </span>
                      {flag && <span className="block text-sm text-accent-foreground">{flag}</span>}
                    </span>
                    <span className={cn("col-start-2 justify-self-start rounded-full px-3 py-1 text-xs font-semibold sm:col-start-3 sm:justify-self-end", pill.look)}>{pill.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
