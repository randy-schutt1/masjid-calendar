import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { FilterBar } from "@/components/filter-bar";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { ScheduleBoard, type OpenSlot } from "@/components/schedule-board";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/lib/auth";
import { getEvents, getMasjids, getSlots } from "@/lib/data";
import { one, uuidParam, type SearchParams } from "@/lib/params";
import { openOccurrences } from "@/lib/recurrence";
import { addDays, addMonths, formatDate, startOfMonth, startOfWeek, todayInZone } from "@/lib/time";
import { cn } from "@/lib/utils";

export const metadata = { title: "Schedule" };

export default function SchedulePage({ searchParams }: PageProps<"/admin/talks">) {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <Board searchParams={searchParams as SearchParams} />
    </Suspense>
  );
}

async function Board({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const sp = await searchParams;
  const { supabase } = await getSession();
  const today = todayInZone();
  const view = one(sp.view) === "calendar" ? "calendar" : "list";
  const monthParam = one(sp.month);
  const first = monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? `${monthParam}-01` : startOfMonth(today);
  const nextMonth = addMonths(first, 1);
  const gridStart = startOfWeek(first);
  const gridEnd = addDays(startOfWeek(addDays(nextMonth, -1)), 6);
  const masjid = uuidParam(sp.masjid);

  const [events, slots, masjids, speakers] = await Promise.all([
    getEvents({ from: gridStart, to: gridEnd, masjid, includeDrafts: true, includeCancelled: true }, supabase),
    getSlots(supabase),
    getMasjids(supabase),
    supabase.from("speakers").select("id, full_name, title").eq("active", true).order("full_name"),
  ]);

  // Open recurring slots from today on (past ones can no longer be filled).
  const openFrom = gridStart > today ? gridStart : today;
  const open: OpenSlot[] = openFrom > gridEnd
    ? []
    : openOccurrences(slots.filter((s) => s.active && (!masjid || s.masjid_id === masjid)), events, openFrom, gridEnd).map((o) => {
        const m = slots.find((s) => s.id === o.slot.id)?.masjid;
        return {
          slotId: o.slot.id,
          date: o.date,
          startsAt: o.startsAt.toISOString(),
          endsAt: o.endsAt.toISOString(),
          label: o.slot.label,
          masjidId: o.slot.masjid_id,
          masjidName: m?.name ?? "",
          color: m?.color ?? "#999",
        };
      });

  const days: string[] = [];
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) days.push(d);

  const href = (patch: Record<string, string>) => {
    const p = new URLSearchParams();
    p.set("view", view);
    p.set("month", first.slice(0, 7));
    if (masjid) p.set("masjid", masjid);
    for (const [k, v] of Object.entries(patch)) p.set(k, v);
    return `/admin/talks?${p}`;
  };
  const tab = (v: "list" | "calendar", label: string) => (
    <Link href={href({ view: v })} className={cn("rounded-md px-3 py-1", view === v ? "bg-secondary font-medium" : "text-muted-foreground")}>
      {label}
    </Link>
  );

  return (
    <div>
      <PageHeader
        title="Schedule"
        subtitle={`${formatDate(first, { month: "long", year: "numeric" })} · who is speaking where, and what is still open`}
        actions={<Link href="/admin/talks/new" className={buttonVariants()}>Schedule a talk</Link>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border bg-card p-0.5 text-sm">
          {tab("list", "List")}
          {tab("calendar", "Calendar")}
        </div>
        <div className="inline-flex items-center gap-1 text-sm">
          <Link href={href({ month: addMonths(first, -1).slice(0, 7) })} className={buttonVariants({ variant: "outline", size: "sm" })} aria-label="Previous month">←</Link>
          <Link href={href({ month: startOfMonth(today).slice(0, 7) })} className={buttonVariants({ variant: "outline", size: "sm" })}>This month</Link>
          <Link href={href({ month: nextMonth.slice(0, 7) })} className={buttonVariants({ variant: "outline", size: "sm" })} aria-label="Next month">→</Link>
        </div>
        <FilterBar filters={[{ name: "masjid", label: "Masjids", options: masjids.map((m) => ({ value: m.id, label: m.name })) }]} />
      </div>
      {speakers.data?.length === 0 && (
        <p className="mb-4 rounded-lg bg-gold-soft px-3 py-2 text-sm text-accent-foreground">
          Add speakers first on the <Link href="/admin/speakers" className="underline">Speakers</Link> page.
        </p>
      )}
      <ScheduleBoard
        view={view}
        days={days}
        monthStart={first}
        monthEnd={nextMonth}
        today={today}
        events={events}
        open={open}
        speakers={(speakers.data ?? []).map((s) => ({ id: s.id, name: [s.title, s.full_name].filter(Boolean).join(" ") }))}
      />
    </div>
  );
}
