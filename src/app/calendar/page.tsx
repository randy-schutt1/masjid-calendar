import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import { EventsByDay } from "@/components/event-card";
import { FilterBar } from "@/components/filter-bar";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { getEvents, getMasjids, getObservances, getSpeakers, type TalkEvent } from "@/lib/data";
import { HIJRI_MONTHS, observancesOn, toHijri } from "@/lib/hijri";
import { one, uuidParam, type SearchParams } from "@/lib/params";
import { addDays, addMonths, dateInZone, formatDate, formatTime, partsOf, startOfMonth, startOfWeek, todayInZone } from "@/lib/time";
import { cn } from "@/lib/utils";

export const metadata = { title: "Calendar" };

export default function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <Month searchParams={searchParams as SearchParams} />
    </Suspense>
  );
}

async function Month({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const sp = await searchParams;
  const today = todayInZone();
  const monthParam = one(sp.month);
  const first = monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? `${monthParam}-01` : startOfMonth(today);
  const nextMonth = addMonths(first, 1);
  const gridStart = startOfWeek(first);
  const gridEnd = addDays(startOfWeek(addDays(nextMonth, -1)), 6);
  const masjid = uuidParam(sp.masjid);
  const speaker = uuidParam(sp.speaker);

  const [events, occurrences, masjids, speakers] = await Promise.all([
    getEvents({ from: gridStart, to: gridEnd, masjid, speaker }),
    getObservances(gridStart, gridEnd),
    getMasjids(),
    getSpeakers(),
  ]);

  const byDay = new Map<string, TalkEvent[]>();
  for (const e of events) {
    const d = dateInZone(new Date(e.starts_at));
    byDay.set(d, [...(byDay.get(d) ?? []), e]);
  }
  const days: string[] = [];
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) days.push(d);

  const keep = new URLSearchParams();
  if (masjid) keep.set("masjid", masjid);
  if (speaker) keep.set("speaker", speaker);
  const monthHref = (m: string) => {
    const p = new URLSearchParams(keep);
    p.set("month", m.slice(0, 7));
    return `/calendar?${p}`;
  };

  const hFirst = toHijri(first);
  const hLast = toHijri(addDays(nextMonth, -1));
  const hijriSpan =
    hFirst.m === hLast.m
      ? `${HIJRI_MONTHS[hFirst.m - 1]} ${hFirst.y}`
      : `${HIJRI_MONTHS[hFirst.m - 1]} – ${HIJRI_MONTHS[hLast.m - 1]} ${hLast.y} AH`;
  const monthEvents = events.filter((e) => {
    const d = dateInZone(new Date(e.starts_at));
    return d >= first && d < nextMonth;
  });

  return (
    <div>
      <PageHeader
        title={formatDate(first, { month: "long", year: "numeric" })}
        subtitle={hijriSpan}
        actions={
          <>
            <Link href={monthHref(addMonths(first, -1))} className={buttonVariants({ variant: "outline", size: "sm" })} aria-label="Previous month">
              ←
            </Link>
            <Link href={monthHref(startOfMonth(today))} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Today
            </Link>
            <Link href={monthHref(nextMonth)} className={buttonVariants({ variant: "outline", size: "sm" })} aria-label="Next month">
              →
            </Link>
          </>
        }
      />
      <div className="mb-4">
        <FilterBar
          filters={[
            { name: "masjid", label: "Masjids", options: masjids.map((m) => ({ value: m.id, label: m.name })) },
            { name: "speaker", label: "Speakers", options: speakers.map((s) => ({ value: s.id, label: s.full_name })) },
          ]}
        />
      </div>

      {/* Month grid: tablets and up */}
      <div className="hidden overflow-hidden rounded-xl border bg-card sm:block">
        <div className="grid grid-cols-7 border-b bg-muted/60 text-center text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div key={d} className={cn("py-2", d === "Fri" && "text-primary")}>
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((d) => {
            const inMonth = d >= first && d < nextMonth;
            const h = toHijri(d);
            const obs = observancesOn(d, occurrences);
            const list = byDay.get(d) ?? [];
            return (
              <div
                key={d}
                className={cn(
                  "min-h-28 border-r border-b p-1.5 text-xs [&:nth-child(7n)]:border-r-0",
                  !inMonth && "bg-muted/30 text-muted-foreground/60",
                  obs.length > 0 && inMonth && "bg-gold-soft/70",
                )}
              >
                <div className="mb-1 flex items-baseline justify-between">
                  <span
                    className={cn(
                      "inline-flex size-6 items-center justify-center rounded-full text-sm font-semibold tabular-nums",
                      d === today && "bg-primary text-primary-foreground",
                    )}
                  >
                    {partsOf(d).d}
                  </span>
                  <span className="text-[10px] text-muted-foreground tabular-nums" title={`${h.d} ${HIJRI_MONTHS[h.m - 1]}`}>
                    {h.d === 1 ? HIJRI_MONTHS[h.m - 1] : h.d}
                  </span>
                </div>
                {obs.map((o) => (
                  <p key={o.key} className="mb-0.5 truncate font-semibold text-accent-foreground" title={o.name}>
                    {o.name}
                  </p>
                ))}
                <ul className="space-y-0.5">
                  {list.slice(0, 4).map((e) => (
                    <li key={e.id}>
                      <Link
                        href={`/talks/${e.id}`}
                        className="block rounded border-l-2 px-1 py-0.5 hover:bg-muted"
                        style={{ borderColor: e.masjid?.color }}
                        title={`${formatTime(e.starts_at)} ${e.title} — ${e.speaker?.full_name ?? "speaker TBA"}, ${e.masjid?.name ?? ""}`}
                      >
                        <span className="flex items-center gap-1">
                          <span className="tabular-nums text-muted-foreground">{formatTime(e.starts_at).replace(":00", "")}</span>
                          <span className="truncate font-semibold">{e.speaker?.full_name ?? "TBA"}</span>
                        </span>
                        <span className="block truncate text-muted-foreground">{e.title}</span>
                        {e.masjid && <span className="block wrap-anywhere font-medium leading-tight">{e.masjid.name}</span>}
                      </Link>
                    </li>
                  ))}
                  {list.length > 4 && <li className="px-1 text-muted-foreground">+{list.length - 4} more</li>}
                </ul>
              </div>
            );
          })}
        </div>
      </div>

      {/* Agenda: phones */}
      <div className="space-y-4 sm:hidden">
        {occurrences
          .filter((o) => o.end >= first && o.start < nextMonth)
          .map((o) => (
            <p key={o.key + o.start} className="rounded-lg bg-gold-soft px-3 py-2 text-sm font-medium text-accent-foreground">
              {o.name} · {formatDate(o.start, { month: "short", day: "numeric" })}
            </p>
          ))}
        <EventsByDay events={monthEvents} empty={<p className="text-muted-foreground">No talks this month.</p>} />
      </div>

      {masjids.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {masjids.map((m) => (
            <span key={m.id} className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full" style={{ background: m.color }} />
              {m.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
