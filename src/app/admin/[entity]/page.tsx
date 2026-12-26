import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { SavedNote } from "@/components/saved-note";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/lib/auth";
import { ENTITIES, isEntityKey } from "@/lib/entities";
import { one, type SearchParams } from "@/lib/params";

export default function EntityList({ params, searchParams }: PageProps<"/admin/[entity]">) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <List params={params} searchParams={searchParams as SearchParams} />
    </Suspense>
  );
}

type Row = Record<string, unknown> & { id: string; category?: string | null; speaker?: { full_name: string } | null; masjid?: { name: string } | null };

// Speakers, masjids and weekly times have pages of their own.
const LISTED = ["topics", "series"];

async function List({ params, searchParams }: { params: Promise<{ entity: string }>; searchParams: SearchParams }) {
  const [{ entity }, sp] = await Promise.all([params, searchParams]);
  if (!isEntityKey(entity) || !LISTED.includes(entity)) notFound();
  await connection();
  const def = ENTITIES[entity];
  const { supabase } = await getSession();
  const select = entity === "series" ? "*, speaker:speakers(full_name), masjid:masjids(name)" : "*";
  const { data, error } = await supabase.from(def.table).select(select).order(def.order);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[];
  return (
    <div>
      <PageHeader
        title={def.plural}
        subtitle={<Link href="/admin/settings" className="text-primary hover:underline">← Settings</Link>}
        actions={<Link href={`/admin/${entity}/new`} className={buttonVariants()}>Add {def.singular.toLowerCase()}</Link>}
      />
      <SavedNote sp={sp} />
      {one(sp.deleted) && <p className="mb-4 rounded-lg bg-secondary px-3 py-2 text-sm text-secondary-foreground">Deleted.</p>}
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">None yet.</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/${entity}/${r.id}`} className="flex items-center gap-3 p-3 hover:bg-muted/50">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{String(r[def.titleField])}</span>
                  <span className="block truncate text-sm text-muted-foreground">{[r.category, r.speaker?.full_name, r.masjid?.name].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="text-sm text-primary">Edit</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
