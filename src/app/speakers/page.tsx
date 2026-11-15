import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { getEvents, getSpeakers } from "@/lib/data";
import { requestTime, addDays, dateInZone, formatDate, todayInZone } from "@/lib/time";

export const metadata = { title: "Speakers" };

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
}

export default function SpeakersPage() {
  return (
    <div>
      <PageHeader title="Speakers" subtitle="Imams, scholars and teachers who speak in our community." />
      <Suspense fallback={<ListSkeleton />}>
        <List />
      </Suspense>
    </div>
  );
}

async function List() {
  await connection();
  const today = todayInZone();
  const [speakers, events] = await Promise.all([getSpeakers(), getEvents({ from: today, to: addDays(today, 60) })]);
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {speakers.map((s) => {
        const next = events.find((e) => e.speaker_id === s.id && new Date(e.ends_at).getTime() > requestTime());
        return (
          <Link key={s.id} href={`/speakers/${s.id}`} className="group flex gap-4 rounded-xl border bg-card p-4 transition-shadow hover:shadow-md">
            {s.photo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={s.photo_url} alt="" className="size-14 shrink-0 rounded-full object-cover" />
            ) : (
              <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-secondary font-heading text-lg font-semibold text-secondary-foreground">
                {initials(s.full_name)}
              </span>
            )}
            <div className="min-w-0">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{s.title}</p>
              <h2 className="font-heading text-lg leading-tight font-semibold group-hover:underline">{s.full_name}</h2>
              {s.languages.length > 0 && <p className="text-xs text-muted-foreground">{s.languages.join(" · ")}</p>}
              <p className="mt-1 truncate text-sm">
                {next ? (
                  <>Next: {formatDate(dateInZone(new Date(next.starts_at)), { weekday: "short", month: "short", day: "numeric" })} at {next.masjid?.name}</>
                ) : (
                  <span className="text-muted-foreground">No upcoming talks</span>
                )}
              </p>
            </div>
          </Link>
        );
      })}
      {speakers.length === 0 && <p className="text-muted-foreground">No speakers added yet.</p>}
    </div>
  );
}
