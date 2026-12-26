import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { FilterBar, type FilterDef } from "@/components/filter-bar";
import { countdown } from "@/components/holiday-banner";
import { ListSkeleton } from "@/components/page-header";
import { ScheduleBoard } from "@/components/schedule-board";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/lib/auth";
import { getMasjids, getObservances, KINDS } from "@/lib/data";
import { one, uuidParam, type SearchParams } from "@/lib/params";
import { loadSchedule, needsSpeaker, personName } from "@/lib/schedule";
import { speakingReady, type DateRequest } from "@/lib/speaking";
import { addDays, addMonths, dateInZone, formatDate, formatTime, isIsoDate, startOfMonth, startOfWeek, timeInZone, todayInZone } from "@/lib/time";
import { cn } from "@/lib/utils";
import { DateRequests, type AskedDate } from "./date-requests";
import { Panel } from "./schedule/panel";
import { ScheduleList, type Row } from "./schedule/list";

export const metadata = { title: "Schedule" };

export default function SchedulePage({ searchParams }: PageProps<"/admin">) {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <Schedule searchParams={searchParams as SearchParams} />
    </Suspense>
  );
}

const FILTERS = ["masjid", "speaker", "topic", "kind"] as const;
const WEEKS_AHEAD = 28;

async function Schedule({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const sp = await searchParams;
  const { supabase } = await getSession();
  const today = todayInZone();
  const calendar = one(sp.view) === "calendar";
  const monthParam = one(sp.month);
  const month = monthParam && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam) ? `${monthParam}-01` : calendar ? startOfMonth(today) : null;
  const from = month ? (calendar ? startOfWeek(month) : month) : today;
  const monthEnd = month && addMonths(month, 1);
  const lastDay = monthEnd && addDays(monthEnd, -1);
  const to = lastDay ? (calendar ? addDays(startOfWeek(lastDay), 6) : lastDay) : addDays(today, WEEKS_AHEAD);
  const show = ["open", "waiting", "check"].find((s) => s === one(sp.show)) ?? "all";
  const by = Object.fromEntries(FILTERS.map((k) => [k, k === "kind" ? one(sp.kind) : uuidParam(sp[k])]));

  const ready = await speakingReady();
  const [{ events: all, open: allOpen, problems }, masjids, { data: speakerRows }, { data: topics }, { data: askedRows }, holidays, { data: joined }] = await Promise.all([
    loadSchedule(from, to),
    getMasjids(supabase),
    supabase.from("speakers").select("id, full_name, title").eq("active", true).order("full_name"),
    supabase.from("topics").select("id, title").order("title"),
    ready
      ? supabase.from("date_requests").select("*, masjid:masjids(id,name,color), speaker:speakers_public(full_name,title)").in("status", ["pending", "countered"]).order("starts_at")
      : Promise.resolve({ data: [] }),
    getObservances(calendar ? from : today, calendar ? to : addDays(today, 90), supabase),
    supabase.from("speakers").select("full_name, title").eq("active", true).not("joined_at", "is", null).order("joined_at"),
  ]);

  const events = all.filter((e) => (!by.masjid || e.masjid_id === by.masjid) && (!by.speaker || e.speaker_id === by.speaker) && (!by.topic || e.topic_id === by.topic) && (!by.kind || e.kind === by.kind));
  const open = by.speaker || by.topic ? [] : allOpen.filter((o) => (!by.masjid || o.masjidId === by.masjid) && (!by.kind || o.kind === by.kind));
  const upcoming = events.filter((e) => dateInZone(new Date(e.starts_at)) >= today);
  const count = {
    open: open.length + upcoming.filter(needsSpeaker).length,
    waiting: upcoming.filter((e) => e.status === "held" && !needsSpeaker(e)).length,
    check: upcoming.filter((e) => problems.has(e.id)).length,
  };
  const shownEvents = events.filter((e) => show === "all" || (show === "open" ? needsSpeaker(e) : show === "waiting" ? e.status === "held" && !needsSpeaker(e) : problems.has(e.id)));
  const shownOpen = show === "all" || show === "open" ? open : [];

  // Addresses: everything chosen so far stays, except what is open beside the list.
  const keep = new URLSearchParams();
  if (calendar) keep.set("view", "calendar");
  if (month) keep.set("month", month.slice(0, 7));
  if (show !== "all") keep.set("show", show);
  for (const k of FILTERS) if (by[k]) keep.set(k, by[k]!);
  const href = (patch: Record<string, string | null> = {}) => {
    const p = new URLSearchParams(keep);
    for (const [k, v] of Object.entries(patch)) if (v) p.set(k, v); else p.delete(k);
    return p.size ? `/admin?${p}` : "/admin";
  };
  const base = keep.size ? `/admin?${keep}&` : "/admin?";

  const talkId = uuidParam(sp.talk), slotId = uuidParam(sp.slot), date = one(sp.date);
  const selected = talkId ?? (slotId && isIsoDate(date) ? slotId + date : undefined);

  const requests: AskedDate[] = ((askedRows ?? []) as DateRequest[])
    .filter((r) => dateInZone(new Date(r.starts_at)) >= today)
    .map((r) => {
      const day = dateInZone(new Date(r.starts_at));
      return {
        id: r.id,
        speaker: r.speaker ? personName(r.speaker) : "",
        masjidId: r.masjid_id,
        masjid: r.masjid?.name ?? "",
        when: `${formatDate(day, { weekday: "short", month: "short", day: "numeric" })}, ${formatTime(r.starts_at)} – ${formatTime(r.ends_at)}`,
        date: day,
        start: timeInZone(new Date(r.starts_at)),
        end: timeInZone(new Date(r.ends_at)),
        topic: r.topic,
        note: r.note,
        suggested: r.status === "countered",
      };
    });

  const speakers = (speakerRows ?? []).map((s) => ({ id: s.id as string, name: personName(s) }));
  const filters: FilterDef[] = [
    { name: "masjid", label: "Masjids", options: masjids.map((m) => ({ value: m.id, label: m.name })) },
    { name: "speaker", label: "Speakers", options: speakers.map((s) => ({ value: s.id, label: s.name })) },
    { name: "topic", label: "Topics", options: (topics ?? []).map((t) => ({ value: t.id, label: t.title })) },
    { name: "kind", label: "Types", options: KINDS },
  ];
  const filtered = FILTERS.filter((k) => by[k]).length;
  const chip = (value: string, label: string) => (
    <Link
      href={href({ show: value === "all" ? null : value })}
      scroll={false}
      aria-current={show === value ? "true" : undefined}
      className={cn("inline-flex min-h-10 items-center rounded-full border bg-card px-4 text-sm font-medium hover:bg-muted", show === value && "border-primary bg-primary text-primary-foreground hover:bg-primary")}
    >
      {label}
    </Link>
  );
  const next = holidays.find((h) => h.end >= today && h.major) ?? holidays.find((h) => h.end >= today);
  const monthName = month && formatDate(month, { month: "long", year: "numeric" });
  const needs = count.open === 0 ? "Every date has a speaker" : count.open === 1 ? "1 date needs a speaker" : `${count.open} dates need a speaker`;

  const rows: Row[] = [
    ...shownEvents.map((event) => ({ event, at: event.starts_at, problems: problems.get(event.id) ?? [] })),
    ...shownOpen.map((slot) => ({ slot, at: slot.startsAt })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <div className={cn(selected && "lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-8")}>
      <div className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">{needs}</h1>
            <p className="mt-1 text-muted-foreground">
              {monthName ?? "The next four weeks"}
              {!month && next && <> · {next.name}: {countdown(today, next).toLowerCase()}</>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={href({ view: calendar ? null : "calendar", month: null })} className={buttonVariants({ variant: "outline", className: "h-10 px-4" })}>{calendar ? "See as a list" : "See the month"}</Link>
            <Link href="/admin/talks/new" data-tour="schedule-talk" className={buttonVariants({ className: "h-10 px-4" })}>Add a talk</Link>
          </div>
        </div>

        {!!joined?.length && (
          <Link href="/admin/people" className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-gold bg-card px-4 py-3 hover:bg-muted">
            <span><strong>{joined.length === 1 ? personName(joined[0]) : `${joined.length} new people`}</strong> signed in for the first time</span>
            <span className="shrink-0 font-medium text-primary">{joined.length === 1 ? "See who it is" : "See who they are"}</span>
          </Link>
        )}

        <div data-tour="schedule-filters" className="flex flex-wrap items-center gap-2">
          {chip("all", "All dates")}
          {chip("open", `Needs a speaker · ${count.open}`)}
          {chip("waiting", `Waiting for masjid · ${count.waiting}`)}
          {(count.check > 0 || show === "check") && chip("check", `Worth a look · ${count.check}`)}
          <details open={filtered > 0} className="group open:basis-full">
            <summary className="flex min-h-10 cursor-pointer items-center px-2 text-sm font-medium text-primary underline-offset-3 hover:underline">Filter{filtered > 0 && ` · ${filtered}`}</summary>
            <FilterBar filters={filters} />
          </details>
        </div>
        {month && (
          <div className="flex items-center gap-2">
            <Link href={href({ month: addMonths(month, -1).slice(0, 7) })} className={buttonVariants({ variant: "outline", className: "size-10" })} aria-label="Previous month">←</Link>
            <Link href={href({ month: addMonths(month, 1).slice(0, 7) })} className={buttonVariants({ variant: "outline", className: "size-10" })} aria-label="Next month">→</Link>
            {month !== startOfMonth(today) && <Link href={href({ month: startOfMonth(today).slice(0, 7) })} className={buttonVariants({ variant: "outline", className: "h-10 px-4" })}>This month</Link>}
          </div>
        )}
        {one(sp.deleted) && <p className="rounded-lg bg-secondary px-3 py-2 text-sm text-secondary-foreground">Deleted.</p>}
        {speakers.length === 0 && <p className="rounded-lg bg-gold-soft px-3 py-2 text-sm text-accent-foreground">Start by <Link href="/admin/speakers/new" className="underline">adding a speaker</Link>.</p>}

        {requests.length > 0 && show === "all" && !calendar && (
          <section>
            <h2 className="mb-2 font-semibold">Speakers asking for dates</h2>
            <DateRequests items={requests} masjids={masjids.map((m) => ({ value: m.id, label: m.name }))} today={today} />
          </section>
        )}

        <div data-tour="schedule-list">
          {calendar ? (
            <ScheduleBoard
              days={Array.from({ length: Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1 }, (_, i) => addDays(from, i))}
              monthStart={month!}
              monthEnd={monthEnd!}
              today={today}
              events={shownEvents}
              open={shownOpen}
              speakers={speakers}
              holidays={Object.fromEntries(holidays.map((h) => [h.start, h.name]))}
              selected={selected}
              base={base}
            />
          ) : (
            <ScheduleList rows={rows} today={today} month={monthName} selected={selected} base={base} />
          )}
        </div>
        {!calendar && !month && <p className="text-sm text-muted-foreground">Looking for another date? <Link href={href({ view: "calendar" })} className="text-primary underline underline-offset-3">See the month</Link></p>}
      </div>

      {selected && (
        <Suspense key={selected} fallback={<div className="hidden lg:block"><ListSkeleton rows={3} /></div>}>
          <Panel talkId={talkId} slotId={slotId} date={date} change={one(sp.change) === "1"} close={href()} base={base} />
        </Suspense>
      )}
    </div>
  );
}
