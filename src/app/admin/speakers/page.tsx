import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/lib/auth";
import { WEEKDAY_NAMES } from "@/lib/availability";
import { getEvents } from "@/lib/data";
import { one, type SearchParams } from "@/lib/params";
import { personName } from "@/lib/schedule";
import { addDays, dateInZone, formatDate, formatTime, todayInZone, zonedToUtc } from "@/lib/time";

export const metadata = { title: "Speakers" };

export default function SpeakersPage({ searchParams }: PageProps<"/admin/speakers">) {
  return (
    <div>
      <PageHeader
        title="Speakers"
        subtitle="Tap a name for their contact details, free times and topics."
        actions={
          <>
            <Link href="/speeches" className={buttonVariants({ variant: "outline", className: "h-10 px-4" })}>Speeches</Link>
            <Link href="/admin/speakers/new" className={buttonVariants({ className: "h-10 px-4" })}>Add a speaker</Link>
          </>
        }
      />
      <Suspense fallback={<ListSkeleton />}>
        <People searchParams={searchParams as SearchParams} />
      </Suspense>
    </div>
  );
}

const clock = (t: string) => formatTime(zonedToUtc("2026-01-05", t.slice(0, 5)));

async function People({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const sp = await searchParams;
  const { supabase } = await getSession();
  const today = todayInZone();
  const [{ data: speakers, error }, { data: availability }, events] = await Promise.all([
    supabase.from("speakers").select("id, full_name, title, languages, email, user_id, active").order("active", { ascending: false }).order("full_name"),
    supabase.from("speaker_availability").select("speaker_id, weekday, start_time, end_time").order("weekday").order("start_time"),
    getEvents({ from: today, to: addDays(today, 180) }, supabase),
  ]);
  if (error) throw new Error(`Could not load the speakers: ${error.message}`);
  const free = (id: string) => {
    const times = (availability ?? []).filter((a) => a.speaker_id === id).map((a) => `${WEEKDAY_NAMES[a.weekday]}s ${clock(a.start_time)} to ${clock(a.end_time)}`);
    return times.length > 2 ? `${times.slice(0, 2).join(", ")} and ${times.length - 2} more` : times.join(", ") || "Not shared yet";
  };
  const next = (id: string) => {
    const e = events.find((x) => x.speaker_id === id);
    return e ? `${formatDate(dateInZone(new Date(e.starts_at)), { weekday: "short", month: "short", day: "numeric" })}, ${e.masjid?.name}` : "Nothing booked";
  };
  return (
    <>
      {one(sp.deleted) && <p className="mb-4 rounded-lg bg-secondary px-3 py-2 text-sm text-secondary-foreground">Deleted.</p>}
      {speakers.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">No speakers yet.</p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {speakers.map((s) => (
            <li key={s.id}>
              <Link href={`/admin/speakers/${s.id}`} className="grid gap-x-6 gap-y-1 px-4 py-3 hover:bg-muted/60 sm:grid-cols-3 sm:items-center">
                <span>
                  <span className="block font-semibold">{personName(s)}</span>
                  <span className="block text-sm text-muted-foreground">{!s.active ? "Inactive" : !s.email ? "No email yet, so they can’t sign in" : !s.user_id ? "Hasn’t signed in yet" : (s.languages ?? []).join(", ")}</span>
                </span>
                <span className="text-sm"><span className="me-1.5 text-muted-foreground sm:block">Free</span>{free(s.id)}</span>
                <span className="text-sm"><span className="me-1.5 text-muted-foreground sm:block">Speaks next</span>{next(s.id)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
