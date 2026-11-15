import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { EventsByDay } from "@/components/event-card";
import { FilterBar } from "@/components/filter-bar";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/lib/auth";
import { getEvents, getMasjids } from "@/lib/data";
import { one, uuidParam, type SearchParams } from "@/lib/params";
import { addDays, todayInZone } from "@/lib/time";

export const metadata = { title: "Talks" };

export default function TalksAdmin({ searchParams }: PageProps<"/admin/talks">) {
  return (
    <div>
      <PageHeader title="Talks" actions={<Link href="/admin/talks/new" className={buttonVariants()}>Schedule a talk</Link>} />
      <Suspense fallback={<ListSkeleton />}>
        <List searchParams={searchParams as SearchParams} />
      </Suspense>
    </div>
  );
}

async function List({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const sp = await searchParams;
  const { supabase } = await getSession();
  const today = todayInZone();
  const range = one(sp.range) === "past" ? "past" : "upcoming";
  const [events, masjids] = await Promise.all([
    getEvents(
      {
        from: range === "past" ? addDays(today, -120) : today,
        to: range === "past" ? addDays(today, -1) : addDays(today, 120),
        masjid: uuidParam(sp.masjid),
        includeDrafts: true,
        includeCancelled: true,
      },
      supabase,
    ),
    getMasjids(supabase),
  ]);
  const list = range === "past" ? [...events].reverse() : events;
  const href = (r: string) => `/admin/talks?range=${r}${uuidParam(sp.masjid) ? `&masjid=${sp.masjid}` : ""}`;
  return (
    <div className="space-y-4">
      {one(sp.saved) && <p className="rounded-lg bg-secondary px-3 py-2 text-sm text-secondary-foreground">Saved.</p>}
      {one(sp.deleted) && <p className="rounded-lg bg-secondary px-3 py-2 text-sm text-secondary-foreground">Deleted.</p>}
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border bg-card p-0.5 text-sm">
          {(["upcoming", "past"] as const).map((r) => (
            <Link key={r} href={href(r)} className={`rounded-md px-3 py-1 capitalize ${range === r ? "bg-secondary font-medium" : "text-muted-foreground"}`}>
              {r}
            </Link>
          ))}
        </div>
        <FilterBar filters={[{ name: "masjid", label: "Masjids", options: masjids.map((m) => ({ value: m.id, label: m.name })) }]} />
      </div>
      <EventsByDay events={list} editable empty={<p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">No talks here yet.</p>} />
    </div>
  );
}
