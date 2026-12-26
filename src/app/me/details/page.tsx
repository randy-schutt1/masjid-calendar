import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AvailabilityForm, AvailabilityList, type AvailabilityRow } from "@/components/availability";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { getSpeakerSession } from "@/lib/auth";
import type { Availability } from "@/lib/availability";
import { getMasjids } from "@/lib/data";
import { speakingReady } from "@/lib/speaking";
import { formatDate, formatTime, todayInZone, zonedToUtc } from "@/lib/time";
import { MasjidChoice, ProfileForm, TimeOff, type Profile } from "./forms";

export const metadata = { title: "My details" };
export const instant = false;

export default function DetailsPage() {
  return (
    <div className="max-w-3xl">
      <PageHeader title="My details" subtitle={<Link href="/me" className="text-primary hover:underline">← My talks</Link>} />
      <Suspense fallback={<ListSkeleton rows={3} />}>
        <Details />
      </Suspense>
    </div>
  );
}

const clock = (t: string) => formatTime(zonedToUtc("2026-01-05", t.slice(0, 5)));
const day = (d: string) => formatDate(d, { month: "short", day: "numeric", year: "numeric" });

async function Details() {
  await connection();
  const { supabase, speaker } = await getSpeakerSession();
  if (!speaker) return null;
  const today = todayInZone();
  const ready = await speakingReady();
  const [{ data: availability }, masjids, { data: chosen }, { data: away }, { data: profile }] = await Promise.all([
    supabase.from("speaker_availability").select("*, masjid:masjids(name,color)").eq("speaker_id", speaker.id).order("weekday").order("start_time"),
    getMasjids(),
    supabase.from("speaker_masjids").select("masjid_id").eq("speaker_id", speaker.id),
    supabase.from("speaker_time_off").select("*").eq("speaker_id", speaker.id).gte("ends_on", today).order("starts_on"),
    supabase.from("speakers").select("*").eq("id", speaker.id).single(),
  ]);
  const rows: AvailabilityRow[] = ((availability ?? []) as (Availability & { masjid: { name: string; color: string } | null })[]).map((a) => ({
    id: a.id,
    weekday: a.weekday,
    start: clock(a.start_time),
    end: clock(a.end_time),
    masjid: a.masjid?.name ?? null,
    masjidColor: a.masjid?.color ?? null,
    preference: a.preference,
    notes: a.notes,
  }));

  return (
    <div className="space-y-10">
      {ready && (
        <section data-tour="my-masjids" className="space-y-3">
          <div>
            <h2 className="font-heading text-xl font-semibold">Where you’ll speak</h2>
            <p className="text-sm text-muted-foreground">You get an email when one of these needs a speaker. The first to accept gets the date.</p>
          </div>
          <MasjidChoice masjids={masjids.map((m) => ({ id: m.id, name: m.name, city: m.city }))} chosen={(chosen ?? []).map((c) => c.masjid_id as string)} />
        </section>
      )}

      {ready && (
        <section className="space-y-3">
          <div>
            <h2 className="font-heading text-xl font-semibold">Dates you’re away</h2>
            <p className="text-sm text-muted-foreground">You won’t be asked about these days. Talks you already have stay booked.</p>
          </div>
          <TimeOff
            today={today}
            rows={(away ?? []).map((a) => ({ id: a.id, label: a.starts_on === a.ends_on ? day(a.starts_on) : `${day(a.starts_on)} – ${day(a.ends_on)}`, note: a.note }))}
          />
        </section>
      )}

      <section data-tour="availability" className="space-y-3">
        <div>
          <h2 className="font-heading text-xl font-semibold">When you can speak</h2>
          <p className="text-sm text-muted-foreground">Organizers see these times when they book someone. Other speakers can’t.</p>
        </div>
        <AvailabilityList rows={rows} empty="You haven’t added any times yet. Add the days and times that suit you below." />
        <div className="rounded-xl border bg-card p-4">
          <h3 className="mb-3 text-sm font-semibold">Add a time</h3>
          <AvailabilityForm masjids={masjids.map((m) => ({ value: m.id, label: m.name }))} />
        </div>
      </section>

      {ready && profile && (
        <section className="space-y-3">
          <h2 className="font-heading text-xl font-semibold">Your profile</h2>
          <ProfileForm profile={profile as Profile} />
        </section>
      )}
    </div>
  );
}
