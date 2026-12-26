import type { Masjid } from "@/lib/data";
import type { OpenDate } from "@/lib/speaking";
import { dateInZone, formatDate, formatTime } from "@/lib/time";
import { TakeDate } from "./take-date";

/** A date that needs a speaker. Speakers can take it on the spot. */
export function OpenDateCard({ open, masjid, canTake, showDate = false }: { open: OpenDate; masjid: Pick<Masjid, "name" | "color"> | undefined; canTake: boolean; showDate?: boolean }) {
  const day = formatDate(dateInZone(new Date(open.starts_at)), { weekday: "short", month: "short", day: "numeric" });
  return (
    <article data-open-date={open.key} className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-dashed border-open-slot-border bg-open-slot p-4 text-open-slot-foreground">
      <div className="min-w-0 flex-1 basis-52">
        <p className="font-semibold tabular-nums">
          {showDate && `${day}, `}{formatTime(open.starts_at)} – {formatTime(open.ends_at)}
        </p>
        <p className="text-sm">{open.label} · {masjid?.name}</p>
        {!canTake && <p className="text-xs">Needs a speaker</p>}
      </div>
      {canTake && <TakeDate dateKey={open.key} when={`${day}, ${formatTime(open.starts_at)}`} masjid={masjid?.name ?? "the masjid"} masjidSaidYes={!!open.event_id} />}
    </article>
  );
}
