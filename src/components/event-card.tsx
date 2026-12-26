import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import type { TalkEvent } from "@/lib/data";
import { dateInZone, formatDate, formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";

export { kindLabel } from "./kind-label";
import { kindLabel } from "./kind-label";

export function EventCard({ event, editHref, showDate = false, mine = false }: { event: TalkEvent; editHref?: string; showDate?: boolean; mine?: boolean }) {
  const cancelled = event.status === "cancelled";
  const color = event.masjid?.color ?? "#0f766e";
  return (
    <article
      className={cn(
        "relative flex gap-4 overflow-hidden rounded-xl border bg-card p-4 pl-5 shadow-[0_1px_0_rgba(0,0,0,0.03)]",
        cancelled && "opacity-60",
      )}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ background: color }} />
      <div className="w-16 shrink-0 text-sm sm:w-20">
        {showDate && (
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {formatDate(dateInZone(new Date(event.starts_at)), { month: "short", day: "numeric" })}
          </p>
        )}
        <p className="font-semibold tabular-nums">{formatTime(event.starts_at)}</p>
        <p className="text-xs text-muted-foreground tabular-nums">{formatTime(event.ends_at)}</p>
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {mine && <Badge>You</Badge>}
          <Badge variant="secondary">{kindLabel(event.kind)}</Badge>
          {event.status === "draft" && <Badge variant="outline">Draft</Badge>}
          {event.status === "held" && <Badge variant="outline" className="border-gold bg-gold-soft text-accent-foreground">Waiting for the masjid</Badge>}
          {cancelled && <Badge variant="destructive">Cancelled</Badge>}
          {event.language && event.language !== "English" && <Badge variant="outline">{event.language}</Badge>}
        </div>
        <h3 className={cn("font-heading text-lg leading-snug font-semibold", cancelled && "line-through")}><Link href={`/talks/${event.id}`} className="hover:underline">{event.title}</Link></h3>
        <p className="text-sm text-muted-foreground">
          {event.speaker ? (
            <Link href={`/speakers/${event.speaker.id}`} className="font-medium text-foreground hover:underline">
              {[event.speaker.title, event.speaker.full_name].filter(Boolean).join(" ")}
            </Link>
          ) : event.outside_speaker ? (
            <span className="font-medium text-foreground">{event.outside_speaker}</span>
          ) : (
            <span className="italic">Speaker to be announced</span>
          )}
          {event.masjid && (
            <>
              {" · "}
              <Link href={`/masjids/${event.masjid.id}`} className="hover:underline">
                {event.masjid.name}
              </Link>
            </>
          )}
        </p>
        {(event.topic || event.series) && (
          <p className="text-xs text-muted-foreground">
            {event.topic && <span>{event.topic.category ? `${event.topic.category}: ` : ""}{event.topic.title}</span>}
            {event.topic && event.series && " · "}
            {event.series && (
              <Link href={`/series/${event.series.id}`} className="text-primary hover:underline">
                Part of {event.series.title}
              </Link>
            )}
          </p>
        )}
      </div>
      {editHref && event.speaker_confirmed_at && event.status !== "cancelled" && <Badge variant="outline" className="self-start">Speaker said yes</Badge>}
      {editHref && (
        <Link href={editHref} className="self-start text-xs font-medium text-primary hover:underline">
          Edit
        </Link>
      )}
    </article>
  );
}

/** Talks grouped under day headings. */
export function EventsByDay({ events, empty, editable = false }: { events: TalkEvent[]; empty?: React.ReactNode; editable?: boolean }) {
  if (events.length === 0) return <>{empty ?? <p className="text-muted-foreground">No talks scheduled.</p>}</>;
  const groups = new Map<string, TalkEvent[]>();
  for (const e of events) {
    const day = dateInZone(new Date(e.starts_at));
    groups.set(day, [...(groups.get(day) ?? []), e]);
  }
  return (
    <div className="space-y-6">
      {[...groups].map(([day, list]) => (
        <section key={day} className="space-y-2">
          <h2 className="sticky top-0 z-10 -mx-1 bg-background/95 px-1 py-1 text-sm font-semibold tracking-wide text-muted-foreground uppercase backdrop-blur">
            {formatDate(day)}
          </h2>
          <div className="space-y-2">
            {list.map((e) => (
              <EventCard key={e.id} event={e} editHref={editable ? `/admin/talks/${e.id}` : undefined} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
