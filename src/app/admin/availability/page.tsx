import { connection } from "next/server";
import { Suspense } from "react";
import { AvailabilityForm, AvailabilityList, type AvailabilityRow } from "@/components/availability";
import { FilterBar } from "@/components/filter-bar";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { getSession } from "@/lib/auth";
import { WEEKDAY_NAMES, type Availability } from "@/lib/availability";
import { one, type SearchParams } from "@/lib/params";
import { formatTime, zonedToUtc } from "@/lib/time";

export const metadata = { title: "Speaker availability" };

export default function AvailabilityPage({ searchParams }: PageProps<"/admin/availability">) {
  return (
    <div>
      <PageHeader
        title="Speaker availability"
        subtitle="When and where speakers say they can speak. Speakers add their own after signing in with the email on their profile; you can also add times for them."
      />
      <Suspense fallback={<ListSkeleton />}>
        <Overview searchParams={searchParams as SearchParams} />
      </Suspense>
    </div>
  );
}

const clock = (t: string) => formatTime(zonedToUtc("2026-01-05", t.slice(0, 5)));

async function Overview({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  await connection();
  const { supabase } = await getSession();
  const masjidFilter = one(sp.masjid);
  const [{ data: availability }, { data: masjids }, { data: speakers }] = await Promise.all([
    supabase
      .from("speaker_availability")
      .select("*, masjid:masjids(name,color), speaker:speakers(full_name,title)")
      .order("weekday")
      .order("start_time"),
    supabase.from("masjids").select("id,name").eq("active", true).order("name"),
    supabase.from("speakers").select("id,full_name,title,email,user_id").eq("active", true).order("full_name"),
  ]);
  type Row = Availability & { masjid: { name: string; color: string } | null; speaker: { full_name: string; title: string | null } | null };
  const all = ((availability ?? []) as Row[]).filter((a) => !masjidFilter || !a.masjid_id || a.masjid_id === masjidFilter);
  const toRow = (a: Row): AvailabilityRow => ({
    id: a.id,
    weekday: a.weekday,
    start: clock(a.start_time),
    end: clock(a.end_time),
    masjid: a.masjid?.name ?? null,
    masjidColor: a.masjid?.color ?? null,
    preference: a.preference,
    notes: a.notes,
    speaker: a.speaker ? [a.speaker.title, a.speaker.full_name].filter(Boolean).join(" ") : null,
  });
  const days = WEEKDAY_NAMES.map((name, i) => ({ name, rows: all.filter((a) => a.weekday === i).map(toRow) })).filter((d) => d.rows.length);
  const noEmail = (speakers ?? []).filter((s) => !s.email);
  const signedIn = (speakers ?? []).filter((s) => s.user_id).length;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterBar filters={[{ name: "masjid", label: "Masjids", options: (masjids ?? []).map((m) => ({ value: m.id, label: m.name })) }]} />
        <p className="text-sm text-muted-foreground">
          {signedIn} of {speakers?.length ?? 0} speakers have signed in.
          {noEmail.length > 0 && ` ${noEmail.length} have no email on their profile, so they can’t sign in yet.`}
        </p>
      </div>
      {days.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">No availability yet.</p>
      ) : (
        days.map((d) => (
          <section key={d.name}>
            <h2 className="mb-2 font-semibold">{d.name}</h2>
            <AvailabilityList rows={d.rows} showSpeaker empty="" />
          </section>
        ))
      )}
      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-3 text-sm font-semibold tracking-wide text-muted-foreground uppercase">Add a time for a speaker</h2>
        <AvailabilityForm
          masjids={(masjids ?? []).map((m) => ({ value: m.id, label: m.name }))}
          speakers={(speakers ?? []).map((s) => ({ value: s.id, label: [s.title, s.full_name].filter(Boolean).join(" ") }))}
        />
      </section>
    </div>
  );
}
