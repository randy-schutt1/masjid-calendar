import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { EventCard } from "@/components/event-card";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/lib/auth";
import { getEvents, getMasjids, getSlots } from "@/lib/data";
import { siteOrigin } from "@/lib/notify/send";
import { availableSpeakers, type Availability } from "@/lib/availability";
import { openOccurrences } from "@/lib/recurrence";
import { toTopicTalk } from "@/lib/topic-data";
import { findTopicRepeats, REPEAT_WINDOW_DAYS } from "@/lib/topics";
import { addDays, dateInZone, formatDate, formatTime, timeInZone, todayInZone } from "@/lib/time";

import { speakingReady, type DateRequest } from "@/lib/speaking";
import { DateRequests, type AskedDate } from "./date-requests";
import { WaitingList, type Waiting } from "./waiting-list";

export const metadata = { title: "Organizer dashboard" };

export default function AdminHome() {
  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle="What needs attention in the next four weeks."
        actions={<Link href="/admin/talks/new" data-tour="schedule-talk" className={buttonVariants()}>Schedule a talk</Link>}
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
  // Two weeks back too, so a topic repeated soon after a recent talk is caught.
  const [allEvents, slots, { data: availability }, { data: speakerRows }, { data: requests }, { data: askedRows }, { data: away }] = await Promise.all([
    getEvents({ from: addDays(today, -REPEAT_WINDOW_DAYS), to: addDays(to, REPEAT_WINDOW_DAYS), includeDrafts: true, includeCancelled: true }, supabase),
    getSlots(supabase),
    supabase.from("speaker_availability").select("*"),
    supabase.from("speakers").select("id,full_name,title").eq("active", true),
    // Every unanswered booking, however far ahead.
    supabase
      .from("booking_requests")
      .select("last_asked_at, reminders, event:events(id, title, starts_at, speaker_id, masjid:masjids(name, contact_name, contact_phone, link:masjid_links(token)))")
      .is("answer", null),
    supabase.from("date_requests").select("*, masjid:masjids(id,name,color), speaker:speakers_public(full_name,title)").in("status", ["pending", "countered"]).order("starts_at"),
    supabase.from("speaker_time_off").select("speaker_id, starts_on, ends_on").gte("ends_on", today),
  ]);
  const ready = await speakingReady();
  const masjids = ready ? await getMasjids(supabase) : [];
  const asked: AskedDate[] = ((askedRows ?? []) as DateRequest[])
    .filter((r) => dateInZone(new Date(r.starts_at)) >= today)
    .map((r) => {
      const date = dateInZone(new Date(r.starts_at));
      return {
        id: r.id,
        speaker: [r.speaker?.title, r.speaker?.full_name].filter(Boolean).join(" "),
        masjidId: r.masjid_id,
        masjid: r.masjid?.name ?? "",
        when: `${formatDate(date, { weekday: "short", month: "short", day: "numeric" })}, ${formatTime(r.starts_at)} – ${formatTime(r.ends_at)}`,
        date,
        start: timeInZone(new Date(r.starts_at)),
        end: timeInZone(new Date(r.ends_at)),
        topic: r.topic,
        note: r.note,
        suggested: r.status === "countered",
      };
    });
  const events = allEvents.filter((e) => {
    const d = dateInZone(new Date(e.starts_at));
    return d >= today && d <= to;
  });
  const repeats = findTopicRepeats(allEvents.map(toTopicTalk)).filter((r) => (r.a.date >= today && r.a.date <= to) || (r.b.date >= today && r.b.date <= to));
  const speakerName = (id: string) => {
    const s = speakerRows?.find((x) => x.id === id);
    return s ? [s.title, s.full_name].filter(Boolean).join(" ") : null;
  };
  const freeFor = (masjidId: string, date: string, startsAt: Date, durationMin: number) =>
    availableSpeakers((availability ?? []) as Availability[], masjidId, date, timeInZone(startsAt), durationMin)
      .filter((a) => !(away ?? []).some((t) => t.speaker_id === a.speaker_id && t.starts_on <= date && date <= t.ends_on))
      .filter((a) => {
        // Not if they're already speaking somewhere then.
        const end = startsAt.getTime() + durationMin * 60_000;
        return !events.some((e) => e.speaker_id === a.speaker_id && e.status !== "cancelled" && new Date(e.starts_at).getTime() < end && new Date(e.ends_at).getTime() > startsAt.getTime());
      })
      .flatMap((a) => {
        const name = speakerName(a.speaker_id);
        return name ? [{ id: a.speaker_id, name, preferred: a.preference === "preferred" }] : [];
      });
  const open = openOccurrences(slots.filter((s) => s.active), events, today, to);
  const masjidOf = (id: string) => slots.find((s) => s.masjid_id === id)?.masjid;
  const drafts = events.filter((e) => e.status === "draft");
  const noSpeaker = events.filter((e) => !e.speaker_id && !e.outside_speaker && e.status !== "cancelled");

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

  type Request = {
    last_asked_at: string | null;
    reminders: number;
    event: { id: string; title: string; starts_at: string; speaker_id: string | null; masjid: { name: string; contact_name: string | null; contact_phone: string | null; link: { token: string } | null } };
  };
  const waiting: Waiting[] = ((requests ?? []) as unknown as Request[])
    .filter((q) => dateInZone(new Date(q.event.starts_at)) >= today)
    .sort((a, b) => a.event.starts_at.localeCompare(b.event.starts_at))
    .map(({ last_asked_at, reminders, event: e }) => ({
      id: e.id,
      when: `${formatDate(dateInZone(new Date(e.starts_at)), { weekday: "short", month: "short", day: "numeric" })}, ${formatTime(e.starts_at)}`,
      speaker: (e.speaker_id && speakerName(e.speaker_id)) || "No speaker yet",
      title: e.title,
      masjid: e.masjid.name,
      contact: [e.masjid.contact_name, e.masjid.contact_phone].filter(Boolean).join(", "),
      asked: last_asked_at
        ? `${reminders ? "Last reminded" : "Asked"} ${formatDate(dateInZone(new Date(last_asked_at)), { month: "short", day: "numeric" })}`
        : "Not asked by email: nobody there is set to confirm",
      url: e.masjid.link ? `${siteOrigin()}/reply/${e.masjid.link.token}` : null,
    }));

  const stats = [
    { label: "Talks scheduled", value: live.length },
    { label: "Open slots", value: open.length, warn: open.length > 0 },
    { label: "Need a speaker", value: noSpeaker.length, warn: noSpeaker.length > 0 },
    { label: "Double-bookings", value: clashes.length, warn: clashes.length > 0 },
    { label: "Repeated topics", value: repeats.length, warn: repeats.length > 0 },
  ];

  return (
    <div className="space-y-8">
      <div data-tour="dashboard-stats" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} className={`rounded-xl border bg-card p-4 ${s.warn ? "border-gold/60 bg-gold-soft/60" : ""}`}>
            <p className="text-3xl font-semibold tabular-nums">{s.value}</p>
            <p className="text-sm text-muted-foreground">{s.label}</p>
          </div>
        ))}
      </div>

      {asked.length > 0 && (
        <section>
          <h2 className="mb-2 font-semibold">Speakers asking for dates</h2>
          <DateRequests items={asked} masjids={masjids.map((m) => ({ value: m.id, label: m.name }))} today={today} />
        </section>
      )}

      {waiting.length > 0 && (
        <section>
          <h2 className="mb-2 font-semibold">Waiting for the masjid</h2>
          <WaitingList items={waiting} />
        </section>
      )}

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

      {repeats.length > 0 && (
        <section>
          <h2 className="mb-2 font-semibold text-accent-foreground">Repeated topics</h2>
          <ul className="space-y-2 text-sm">
            {repeats.map((r) => (
              <li key={r.a.id + r.b.id} className="rounded-lg border border-gold bg-gold-soft p-3 text-accent-foreground">
                <span className="font-medium">{r.a.note.masjid}</span> has {r.match === "same" ? "the same topic" : "similar topics"} from two speakers{" "}
                {r.daysApart} day{r.daysApart === 1 ? "" : "s"} apart: {r.a.note.speaker} —{" "}
                <Link className="font-medium underline" href={`/admin/talks/${r.a.id}`}>“{r.a.topic_title}”</Link> (
                {formatDate(r.a.date, { weekday: "short", month: "short", day: "numeric" })}) and {r.b.note.speaker} —{" "}
                <Link className="font-medium underline" href={`/admin/talks/${r.b.id}`}>“{r.b.topic_title}”</Link> (
                {formatDate(r.b.date, { weekday: "short", month: "short", day: "numeric" })}).
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-muted-foreground">
            <Link href="/admin/topic-log" className="underline">See every topic in the topic log</Link>
          </p>
        </section>
      )}

      <section data-tour="open-slots">
        <h2 className="mb-2 font-semibold">Open slots</h2>
        {open.length === 0 ? (
          <p className="text-sm text-muted-foreground">Every recurring slot has a speaker for the next four weeks.</p>
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {open.map((o) => {
              const m = masjidOf(o.slot.masjid_id);
              const free = freeFor(o.slot.masjid_id, o.date, o.startsAt, o.slot.duration_min);
              return (
                <li key={o.slot.id + o.date} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="size-2.5 rounded-full" style={{ background: m?.color }} />
                    <span className="w-28 font-medium">{formatDate(o.date, { weekday: "short", month: "short", day: "numeric" })}</span>
                    <span className="tabular-nums text-muted-foreground">{formatTime(o.startsAt)}</span>
                    <span>{o.slot.label} · {m?.name}</span>
                    <span className="basis-full text-xs text-muted-foreground sm:ms-30">
                      {free.length ? (
                        <>
                          Available:{" "}
                          {free.map((f, i) => (
                            <span key={f.id}>
                              {i > 0 && ", "}
                              <Link className="text-primary hover:underline" href={`/admin/talks/new?slot=${o.slot.id}&date=${o.date}&speaker=${f.id}`}>{f.name}</Link>
                              {!f.preferred && " (if needed)"}
                            </span>
                          ))}
                        </>
                      ) : (
                        "No speaker has said they’re free then."
                      )}
                    </span>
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
