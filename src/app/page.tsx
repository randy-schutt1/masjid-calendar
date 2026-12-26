import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { EventCard } from "@/components/event-card";
import { FilterBar } from "@/components/filter-bar";
import { HolidayBanner } from "@/components/holiday-banner";
import { OpenDateCard } from "@/components/open-date-card";
import { ListSkeleton } from "@/components/page-header";
import { getSpeakerSession, viewerRole } from "@/lib/auth";
import { getEvents, getMasjids, getObservances, getSpeakers, getTopics, KINDS, type TalkEvent } from "@/lib/data";
import { one, uuidParam, type SearchParams } from "@/lib/params";
import { getOpenDates, type OpenDate } from "@/lib/speaking";
import { requestTime, addDays, dateInZone, formatDate, todayInZone, type IsoDate } from "@/lib/time";
import { cn } from "@/lib/utils";

const DAYS = 365; // how far "Coming up" and "Past" reach

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<div className="h-24 animate-pulse rounded-2xl bg-gold-soft" />}>
        <NextHoliday />
      </Suspense>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">All talks</h1>
          <p className="text-muted-foreground">Every talk across our masjids, and the dates that need a speaker.</p>
        </div>
        <Link href="/calendar" className={buttonVariants({ variant: "outline" })}>
          Month view
        </Link>
      </div>
      <Suspense fallback={<ListSkeleton />}>
        <Talks searchParams={searchParams as SearchParams} />
      </Suspense>
    </div>
  );
}

async function NextHoliday() {
  await connection();
  const today = todayInZone();
  const occurrences = await getObservances(today, addDays(today, 400));
  return <HolidayBanner today={today} occurrences={occurrences} />;
}

type Item = { at: string; talk: TalkEvent; open?: undefined } | { at: string; open: OpenDate; talk?: undefined };

async function Talks({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  // The site's name links here without ViewerGate running again.
  if ((await viewerRole()) === "leader") redirect("/my-masjid");
  const sp = await searchParams;
  const today = todayInZone();
  const { supabase, speaker } = await getSpeakerSession();
  const past = one(sp.when) === "past";
  const show = one(sp.show);
  const masjid = uuidParam(sp.masjid), topic = uuidParam(sp.topic);
  const speakerFilter = show === "mine" && speaker ? speaker.id : uuidParam(sp.speaker);
  const kind = KINDS.some((k) => k.value === one(sp.kind)) ? one(sp.kind) : undefined;
  // An open date has no speaker or topic to match.
  const withOpen = !past && show !== "mine" && show !== "talks" && !speakerFilter && !topic;
  const [events, openDates, masjids, speakers, topics] = await Promise.all([
    show === "open"
      ? []
      : getEvents({
          from: past ? addDays(today, -DAYS) : today,
          to: past ? today : addDays(today, DAYS),
          masjid,
          speaker: speakerFilter,
          topic,
          kind,
          includeCancelled: !past,
        }),
    withOpen ? getOpenDates(supabase) : [],
    getMasjids(),
    getSpeakers(),
    getTopics(),
  ]);
  const now = requestTime();
  const open = openDates.filter((o) => (!masjid || o.masjid_id === masjid) && (!kind || o.kind === kind));
  const listed = new Set(open.map((o) => o.event_id).filter(Boolean)); // a talk without a speaker is one card, not two
  const items: Item[] = [
    ...events.filter((e) => new Date(e.ends_at).getTime() >= now !== past && !listed.has(e.id)).map((talk) => ({ at: talk.starts_at, talk })),
    ...open.map((o) => ({ at: o.starts_at, open: o })),
  ].sort((a, b) => (new Date(a.at).getTime() - new Date(b.at).getTime()) * (past ? -1 : 1));

  const days = new Map<IsoDate, Item[]>();
  for (const i of items) {
    const day = dateInZone(new Date(i.at));
    days.set(day, [...(days.get(day) ?? []), i]);
  }
  const tab = (label: string, when: string | null, active: boolean) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (k !== "when" && one(v)) p.set(k, one(v)!);
    if (when) p.set("when", when);
    return (
      <Link href={p.size ? `/?${p}` : "/"} aria-current={active ? "page" : undefined} className={cn("rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground", active && "bg-card text-foreground shadow-xs")}>
        {label}
      </Link>
    );
  };

  return (
    <div className="space-y-5">
      <nav aria-label="Period" className="inline-flex rounded-lg bg-muted p-1">
        {tab("Coming up", null, !past)}
        {tab("Past", "past", past)}
      </nav>
      <FilterBar
        filters={[
          {
            name: "show",
            label: "Talks and open dates",
            options: [...(speaker ? [{ value: "mine", label: "My talks" }] : []), { value: "open", label: "Speaker needed" }, { value: "talks", label: "Booked talks" }],
          },
          { name: "masjid", label: "Masjids", options: masjids.map((m) => ({ value: m.id, label: m.name })) },
          { name: "speaker", label: "Speakers", options: speakers.map((s) => ({ value: s.id, label: [s.title, s.full_name].filter(Boolean).join(" ") })) },
          { name: "topic", label: "Topics", options: topics.map((t) => ({ value: t.id, label: t.title })) },
          { name: "kind", label: "Types", options: KINDS.map((k) => ({ value: k.value, label: k.label })) },
        ]}
      />
      {items.length === 0 && (
        <div className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">
          {show === "open" ? "Every date in the next eight weeks has a speaker." : past ? "No past talks match." : "No talks match."}
        </div>
      )}
      <div className="space-y-6">
        {[...days].map(([day, list]) => (
          <section key={day} className="space-y-2">
            <h2 className="sticky top-0 z-10 -mx-1 bg-background/95 px-1 py-1 text-sm font-semibold tracking-wide text-muted-foreground uppercase backdrop-blur">
              {formatDate(day, past ? { weekday: "long", month: "long", day: "numeric", year: "numeric" } : undefined)}
            </h2>
            <div className="space-y-2">
              {list.map((i) =>
                i.open ? (
                  <OpenDateCard key={i.open.key} open={i.open} masjid={masjids.find((m) => m.id === i.open.masjid_id)} canTake={!!speaker} />
                ) : (
                  <EventCard key={i.talk.id} event={i.talk} mine={!!speaker && i.talk.speaker_id === speaker.id} />
                ),
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
