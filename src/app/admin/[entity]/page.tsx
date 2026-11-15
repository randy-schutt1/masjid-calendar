import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/lib/auth";
import { ENTITIES, isEntityKey, type EntityKey } from "@/lib/entities";
import { describeSlot } from "@/lib/recurrence";
import { formatTime, todayInZone, zonedToUtc } from "@/lib/time";
import { one, type SearchParams } from "@/lib/params";

export default function EntityList({ params, searchParams }: PageProps<"/admin/[entity]">) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <List params={params} searchParams={searchParams as SearchParams} />
    </Suspense>
  );
}

type Row = Record<string, unknown> & { id: string };

function describe(entity: EntityKey, r: Row): string {
  switch (entity) {
    case "masjids":
      return [r.address, r.city].filter(Boolean).join(", ");
    case "speakers":
      return [r.title, (r.languages as string[])?.join(", ")].filter(Boolean).join(" · ");
    case "topics":
      return String(r.category ?? "");
    case "series":
      return [(r.speaker as { full_name?: string })?.full_name, (r.masjid as { name?: string })?.name].filter(Boolean).join(" · ");
    case "slots": {
      const s = r as unknown as Parameters<typeof describeSlot>[0] & { start_time: string; masjid?: { name: string } };
      return `${describeSlot(s)} at ${formatTime(zonedToUtc(todayInZone(), s.start_time.slice(0, 5)))} · ${s.masjid?.name ?? ""}`;
    }
  }
}

async function List({ params, searchParams }: { params: Promise<{ entity: string }>; searchParams: SearchParams }) {
  const [{ entity }, sp] = await Promise.all([params, searchParams]);
  if (!isEntityKey(entity)) notFound();
  await connection();
  const def = ENTITIES[entity];
  const { supabase } = await getSession();
  const select = entity === "series" ? "*, speaker:speakers(full_name), masjid:masjids(name)" : entity === "slots" ? "*, masjid:masjids(name, color)" : "*";
  let q = supabase.from(def.table).select(select).order(def.order);
  if (entity === "slots") q = q.order("start_time");
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[];
  return (
    <div>
      <PageHeader
        title={def.plural}
        subtitle={entity === "slots" ? "Repeating times that need a speaker, like each Jumu’ah. Add one for a new prayer time, or edit one when the time changes — talks already assigned move with it. Fill them from the Schedule page." : undefined}
        actions={<Link href={`/admin/${entity}/new`} className={buttonVariants()}>Add {def.singular.toLowerCase()}</Link>}
      />
      {one(sp.saved) && (
        <p className="mb-4 rounded-lg bg-secondary px-3 py-2 text-sm text-secondary-foreground">
          Saved.
          {Number(one(sp.moved)) > 0 && ` ${one(sp.moved)} assigned talk${one(sp.moved) === "1" ? "" : "s"} moved to the new time.`}
          {Number(one(sp.unlinked)) > 0 &&
            ` ${one(sp.unlinked)} assigned talk${one(sp.unlinked) === "1" ? " no longer fits" : "s no longer fit"} the slot's days, so ${one(sp.unlinked) === "1" ? "it stays" : "they stay"} on the schedule as ${one(sp.unlinked) === "1" ? "a separate talk — check it" : "separate talks — check them"} on the Schedule page.`}
        </p>
      )}
      {one(sp.deleted) && <p className="mb-4 rounded-lg bg-secondary px-3 py-2 text-sm text-secondary-foreground">Deleted.</p>}
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">None yet.</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/${entity}/${r.id}`} className="flex items-center gap-3 p-3 hover:bg-muted/50">
                {"color" in r && <span className="size-3 shrink-0 rounded-full" style={{ background: String(r.color) }} />}
                {entity === "slots" && <span className="size-3 shrink-0 rounded-full" style={{ background: (r.masjid as { color?: string })?.color }} />}
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{String(r[def.titleField])}</span>
                  <span className="block truncate text-sm text-muted-foreground">{describe(entity, r)}</span>
                </span>
                {r.active === false && <span className="text-xs text-muted-foreground">Inactive</span>}
                <span className="text-sm text-primary">Edit</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
