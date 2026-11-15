import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { buttonVariants } from "@/components/ui/button";
import { EventsByDay } from "@/components/event-card";
import { FilterBar } from "@/components/filter-bar";
import { HolidayBanner } from "@/components/holiday-banner";
import { ListSkeleton } from "@/components/page-header";
import { getEvents, getMasjids, getObservances, getSpeakers, getTopics, KINDS } from "@/lib/data";
import { one, uuidParam, type SearchParams } from "@/lib/params";
import { requestTime, addDays, todayInZone } from "@/lib/time";

const DAYS_AHEAD = 28;

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<div className="h-24 animate-pulse rounded-2xl bg-gold-soft" />}>
        <NextHoliday />
      </Suspense>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">Upcoming talks</h1>
          <p className="text-muted-foreground">The next four weeks across all our masjids.</p>
        </div>
        <Link href="/calendar" className={buttonVariants({ variant: "outline" })}>
          Month view
        </Link>
      </div>
      <Suspense fallback={<ListSkeleton />}>
        <Upcoming searchParams={searchParams as SearchParams} />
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

async function Upcoming({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const sp = await searchParams;
  const today = todayInZone();
  const [events, masjids, speakers, topics] = await Promise.all([
    getEvents({
      from: today,
      to: addDays(today, DAYS_AHEAD),
      masjid: uuidParam(sp.masjid),
      speaker: uuidParam(sp.speaker),
      topic: uuidParam(sp.topic),
      kind: KINDS.some((k) => k.value === one(sp.kind)) ? one(sp.kind) : undefined,
      includeCancelled: true,
    }),
    getMasjids(),
    getSpeakers(),
    getTopics(),
  ]);
  const now = requestTime();
  const ahead = events.filter((e) => new Date(e.ends_at).getTime() >= now);
  return (
    <div className="space-y-5">
      <FilterBar
        filters={[
          { name: "masjid", label: "Masjids", options: masjids.map((m) => ({ value: m.id, label: m.name })) },
          { name: "speaker", label: "Speakers", options: speakers.map((s) => ({ value: s.id, label: [s.title, s.full_name].filter(Boolean).join(" ") })) },
          { name: "topic", label: "Topics", options: topics.map((t) => ({ value: t.id, label: t.title })) },
          { name: "kind", label: "Types", options: KINDS.map((k) => ({ value: k.value, label: k.label })) },
        ]}
      />
      <EventsByDay
        events={ahead}
        empty={
          <div className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">
            No talks match in the next four weeks.
          </div>
        }
      />
    </div>
  );
}
