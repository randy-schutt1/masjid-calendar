import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AvailabilityForm, AvailabilityList, type AvailabilityRow } from "@/components/availability";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { getSpeakerSession } from "@/lib/auth";
import type { Availability } from "@/lib/availability";
import { loadTopicTalks } from "@/lib/topic-data";
import { repeatsFor } from "@/lib/topics";
import { addDays, dateInZone, formatDate, formatTime, todayInZone, zonedToUtc } from "@/lib/time";
import { signOut } from "@/app/admin/actions";
import { TopicPicker } from "./topic-picker";

export const metadata = { title: "My availability" };

// Signed-in, per-request page (same reason as the admin layout).
export const instant = false;

export default function MePage() {
  return (
    <Suspense fallback={<ListSkeleton rows={3} />}>
      <Me />
    </Suspense>
  );
}

const clock = (t: string) => formatTime(zonedToUtc("2026-01-05", t.slice(0, 5)));

async function Me() {
  await connection();
  const { supabase, email, speaker, organizer } = await getSpeakerSession();
  if (!email) {
    return <p>Please <Link href="/login?next=/me" className="text-primary underline">sign in</Link>.</p>;
  }
  if (!speaker) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border bg-card p-6 text-center">
        <h1 className="font-heading text-2xl font-semibold">No speaker profile yet</h1>
        <p className="mt-2 text-muted-foreground">
          You’re signed in as <strong className="text-foreground">{email}</strong>, but no speaker profile has this address. Ask an organizer to add it to your profile, then reload this page.
        </p>
        <div className="mt-4 flex justify-center gap-2">
          {organizer && <Link href="/admin" className={buttonVariants({ variant: "outline" })}>Organizer dashboard</Link>}
          <form action={signOut}><button className={buttonVariants({ variant: "ghost" })}>Sign out</button></form>
        </div>
      </div>
    );
  }

  const today = todayInZone();
  // Talks up to 26 weeks ahead, and two weeks back so repeats near today show.
  const [{ data: availability }, { data: masjids }, { data: topics }, talks, { data: history }] = await Promise.all([
    supabase.from("speaker_availability").select("*, masjid:masjids(name,color)").eq("speaker_id", speaker.id).order("weekday").order("start_time"),
    supabase.from("masjids").select("id,name").eq("active", true).order("name"),
    supabase.from("topics").select("id,title").order("title"),
    loadTopicTalks(supabase, addDays(today, -14), addDays(today, 26 * 7), { includeDrafts: true }),
    supabase.from("events").select("starts_at, topic:topics(id,title), masjid:masjids(name)").eq("speaker_id", speaker.id).neq("status", "cancelled").not("topic_id", "is", null).order("starts_at", { ascending: false }),
  ]);
  const mine = talks.filter((t) => t.speaker_id === speaker.id && t.date >= today && t.status !== "cancelled");
  // Only published talks of other speakers count for a speaker's callouts.
  const visible = talks.filter((t) => t.speaker_id === speaker.id || t.status === "confirmed");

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

  // Running list of the topics this speaker has chosen, most recent first.
  const byTopic = new Map<string, { title: string; count: number; last: string; masjids: Set<string> }>();
  for (const h of (history ?? []) as unknown as { starts_at: string; topic: { id: string; title: string } | null; masjid: { name: string } | null }[]) {
    if (!h.topic) continue;
    const entry = byTopic.get(h.topic.id) ?? { title: h.topic.title, count: 0, last: dateInZone(new Date(h.starts_at)), masjids: new Set<string>() };
    entry.count++;
    if (h.masjid) entry.masjids.add(h.masjid.name);
    byTopic.set(h.topic.id, entry);
  }

  return (
    <div className="space-y-10">
      <PageHeader
        title={`Assalamu alaikum, ${[speaker.title, speaker.full_name].filter(Boolean).join(" ")}`}
        subtitle="Tell the organizers when and where you can speak, and choose topics for your talks."
        actions={
          <div className="flex items-center gap-3 text-sm">
            {organizer && <Link href="/admin" className="text-primary hover:underline">Organizer dashboard</Link>}
            <form action={signOut}><button className="text-primary hover:underline">Sign out</button></form>
          </div>
        }
      />

      <section data-tour="availability" className="space-y-3">
        <h2 className="font-heading text-xl font-semibold">When you can speak</h2>
        <AvailabilityList rows={rows} empty="You haven’t added any times yet. Add the days and times that suit you below." />
        <div className="rounded-xl border bg-card p-4">
          <h3 className="mb-3 text-sm font-semibold tracking-wide text-muted-foreground uppercase">Add a time</h3>
          <AvailabilityForm masjids={(masjids ?? []).map((m) => ({ value: m.id, label: m.name }))} />
        </div>
      </section>

      <section data-tour="my-talks" className="space-y-3">
        <h2 className="font-heading text-xl font-semibold">Your upcoming talks</h2>
        {mine.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No talks booked yet. Organizers will use your availability to schedule you.</p>
        ) : (
          <ul className="space-y-3">
            {mine.map((t) => (
              <li key={t.id} className="rounded-xl border bg-card p-4">
                <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-medium">{formatDate(t.date, { weekday: "short", month: "short", day: "numeric" })}</span>
                  <span className="tabular-nums text-muted-foreground">{formatTime(t.event.starts_at)}</span>
                  <span className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full" style={{ background: t.event.masjid?.color }} />
                    {t.event.masjid?.name}
                  </span>
                  <Link href={`/talks/${t.id}`} className="text-sm text-primary hover:underline">{t.event.title}</Link>
                  {t.status === "held" && <span className="rounded-full bg-gold-soft px-2 py-0.5 text-xs text-accent-foreground">Waiting for the masjid to confirm</span>}
                  {t.status === "draft" && <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">Not yet published</span>}
                </div>
                <TopicPicker
                  eventId={t.id}
                  topics={(topics ?? []).map((x) => ({ value: x.id, label: x.title }))}
                  initialTopicId={t.topic_id}
                  initialRepeats={repeatsFor(t.id, visible).map((r) => ({ ...r.other.note, match: r.match, daysApart: r.daysApart }))}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section data-tour="my-topics" className="space-y-3">
        <h2 className="font-heading text-xl font-semibold">Your topics</h2>
        {byTopic.size === 0 ? (
          <p className="text-sm text-muted-foreground">Topics you choose for your talks are kept here.</p>
        ) : (
          <ul className="divide-y rounded-xl border bg-card text-sm">
            {[...byTopic.entries()].map(([id, t]) => (
              <li key={id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
                <span className="min-w-0 flex-1 font-medium">{t.title}</span>
                <span className="text-muted-foreground">{[...t.masjids].join(", ")}</span>
                <span className="text-muted-foreground tabular-nums">
                  {t.count}× · {t.last > today ? "next" : "last"} {formatDate(t.last, { month: "short", day: "numeric", year: "numeric" })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
