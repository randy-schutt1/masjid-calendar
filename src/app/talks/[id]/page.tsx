import { CalendarPlus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { kindLabel } from "@/components/event-card";
import { ListSkeleton } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getEvent } from "@/lib/data";
import { formatHijri, toHijri } from "@/lib/hijri";
import { isUuid } from "@/lib/params";
import { dateInZone, formatDate, formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";

export default function TalkPage({ params }: PageProps<"/talks/[id]">) {
  return (
    <Suspense fallback={<ListSkeleton rows={1} />}>
      <Talk params={params} />
    </Suspense>
  );
}

async function Talk({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  await connection();
  const e = await getEvent(id);
  if (!e || e.status === "draft") notFound();
  const day = dateInZone(new Date(e.starts_at));
  const street = e.masjid?.address?.trim();
  const city = e.masjid?.city?.trim();
  const directionsUrl = street
    ? `https://maps.apple.com/directions?destination=${encodeURIComponent(city ? `${street}, ${city}` : street)}`
    : null;
  return (
    <article className="mx-auto max-w-2xl rounded-2xl border bg-card p-6 sm:p-8">
      <span className="mb-4 block h-1.5 w-16 rounded-full" style={{ background: e.masjid?.color }} />
      <div className="mb-2 flex flex-wrap gap-1.5">
        <Badge variant="secondary">{kindLabel(e.kind)}</Badge>
        {e.status === "held" && <Badge variant="outline" className="border-gold bg-gold-soft text-accent-foreground">Waiting for the masjid</Badge>}
        {e.status === "cancelled" && <Badge variant="destructive">Cancelled</Badge>}
        {e.language && <Badge variant="outline">{e.language}</Badge>}
      </div>
      <h1 className="font-heading text-3xl font-semibold tracking-tight">{e.title}</h1>
      {e.status === "confirmed" && (
        <div className="mt-4">
          {/* A plain link, not next/link: the file must not be prefetched. At least 44 px tall on phones. */}
          <a href={`/talks/${e.id}/event.ics`} className={cn(buttonVariants({ variant: "outline" }), "max-sm:h-11")}>
            <CalendarPlus aria-hidden="true" />
            Add to calendar
          </a>
        </div>
      )}
      <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">When</dt>
          <dd className="font-medium">{formatDate(day, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</dd>
          <dd>{formatTime(e.starts_at)} – {formatTime(e.ends_at)}</dd>
          <dd className="text-muted-foreground">{formatHijri(toHijri(day))}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Where</dt>
          <dd className="font-medium">{e.masjid ? <Link href={`/masjids/${e.masjid.id}`} className="hover:underline">{e.masjid.name}</Link> : "—"}</dd>
          <dd className="wrap-anywhere">{[e.masjid?.address, e.masjid?.city].filter(Boolean).join(", ")}</dd>
          {directionsUrl && (
            <dd>
              <a
                href={directionsUrl}
                rel="noreferrer"
                className="inline-flex min-h-11 min-w-11 scroll-mb-4 touch-manipulation items-center text-primary underline underline-offset-3 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Directions
              </a>
            </dd>
          )}
        </div>
        <div>
          <dt className="text-muted-foreground">Speaker</dt>
          <dd className="font-medium">
            {e.speaker ? <Link href={`/speakers/${e.speaker.id}`} className="hover:underline">{[e.speaker.title, e.speaker.full_name].filter(Boolean).join(" ")}</Link> : (e.outside_speaker ?? "To be announced")}
          </dd>
        </div>
        {(e.topic || e.series) && (
          <div>
            <dt className="text-muted-foreground">Topic</dt>
            {e.topic && <dd className="font-medium">{e.topic.title}</dd>}
            {e.series && <dd><Link href={`/series/${e.series.id}`} className="text-primary hover:underline">Part of {e.series.title}</Link></dd>}
          </div>
        )}
      </dl>
      {e.notes && <p className="mt-6 whitespace-pre-line border-t pt-4 text-sm">{e.notes}</p>}
    </article>
  );
}
