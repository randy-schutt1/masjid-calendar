import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { EventCard } from "@/components/event-card";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/lib/auth";
import { getEvents, getSlots } from "@/lib/data";
import { openOccurrences } from "@/lib/recurrence";
import { addDays, dateInZone, formatDate, formatTime, todayInZone } from "@/lib/time";

export const metadata = { title: "Organizer dashboard" };

export default function AdminHome() {
  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle="What needs attention in the next four weeks."
        actions={<Link href="/admin/talks/new" className={buttonVariants()}>Schedule a talk</Link>}
      />
      <Suspense fallback={<ListSkeleton />}>
        <Overview />
      </Suspense>
    </div>
  );
}

async function Overview() {
  await connection();
  const { supabase } = await getSession();
  const today = todayInZone();
  const to = addDays(today, 28);
  const [events, slots] = await Promise.all([
    getEvents({ from: today, to, includeDrafts: true, includeCancelled: true }, supabase),
    getSlots(supabase),
  ]);
  const open = openOccurrences(slots.filter((s) => s.active), events, today, to);
  const masjidOf = (id: string) => slots.find((s) => s.masjid_id === id)?.masjid;
  const drafts = events.filter((e) => e.status === "draft");
  const noSpeaker = events.filter((e) => !e.speaker_id && e.status !== "cancelled");

  // Overlaps among the scheduled talks (same speaker, or same masjid).
  const live = events.filter((e) => e.status !== "cancelled");
  const clashes: [typeof live[number], typeof live[number]][] = [];
  for (let i = 0; i < live.length; i++)
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j];
      if (new Date(b.starts_at) >= new Date(a.ends_at)) continue;
      if (new Date(a.starts_at) >= new Date(b.ends_at)) continue;
      if ((a.speaker_id && a.speaker_id === b.speaker_id) || a.masjid_id === b.masjid_id) clashes.push([a, b]);
    }

  const stats = [
    { label: "Talks scheduled", value: live.length },
    { label: "Open slots", value: open.length, warn: open.length > 0 },
    { label: "Need a speaker", value: noSpeaker.length, warn: noSpeaker.length > 0 },
    { label: "Double-bookings", value: clashes.length, warn: clashes.length > 0 },
  ];

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className={`rounded-xl border bg-card p-4 ${s.warn ? "border-gold/60 bg-gold-soft/60" : ""}`}>
            <p className="text-3xl font-semibold tabular-nums">{s.value}</p>
            <p className="text-sm text-muted-foreground">{s.label}</p>
          </div>
        ))}
      </div>

      {clashes.length > 0 && (
        <section>
          <h2 className="mb-2 font-semibold text-destructive">Double-bookings</h2>
          <ul className="space-y-2 text-sm">
            {clashes.map(([a, b]) => (
              <li key={a.id + b.id} className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                <Link className="font-medium hover:underline" href={`/admin/talks/${a.id}`}>{a.title}</Link> and{" "}
                <Link className="font-medium hover:underline" href={`/admin/talks/${b.id}`}>{b.title}</Link> overlap —{" "}
                {a.speaker_id && a.speaker_id === b.speaker_id ? `${a.speaker?.full_name} is booked twice` : `both at ${a.masjid?.name}`},{" "}
                {formatDate(dateInZone(new Date(a.starts_at)), { weekday: "short", month: "short", day: "numeric" })}.
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-2 font-semibold">Open slots</h2>
        {open.length === 0 ? (
          <p className="text-sm text-muted-foreground">Every recurring slot has a speaker for the next four weeks.</p>
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {open.map((o) => {
              const m = masjidOf(o.slot.masjid_id);
              return (
                <li key={o.slot.id + o.date} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                  <span className="flex items-center gap-2">
                    <span className="size-2.5 rounded-full" style={{ background: m?.color }} />
                    <span className="w-28 font-medium">{formatDate(o.date, { weekday: "short", month: "short", day: "numeric" })}</span>
                    <span className="tabular-nums text-muted-foreground">{formatTime(o.startsAt)}</span>
                    <span>{o.slot.label} · {m?.name}</span>
                  </span>
                  <Link href={`/admin/talks/new?slot=${o.slot.id}&date=${o.date}`} className={buttonVariants({ size: "sm", variant: "outline" })}>
                    Assign speaker
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {(drafts.length > 0 || noSpeaker.length > 0) && (
        <section>
          <h2 className="mb-2 font-semibold">Unfinished talks</h2>
          <div className="space-y-2">
            {[...new Map([...drafts, ...noSpeaker].map((e) => [e.id, e])).values()].map((e) => (
              <EventCard key={e.id} event={e} showDate editHref={`/admin/talks/${e.id}`} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
