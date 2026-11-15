import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { getSeriesList } from "@/lib/data";

export const metadata = { title: "Series" };

export default function SeriesPage() {
  return (
    <div>
      <PageHeader title="Series" subtitle="Multi-week courses and lecture series." />
      <Suspense fallback={<ListSkeleton />}>
        <List />
      </Suspense>
    </div>
  );
}

async function List() {
  await connection();
  const list = await getSeriesList();
  if (list.length === 0) return <p className="text-muted-foreground">No series yet.</p>;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {list.map((s) => (
        <Link key={s.id} href={`/series/${s.id}`} className="group rounded-xl border bg-card p-5 transition-shadow hover:shadow-md">
          <h2 className="font-heading text-xl font-semibold group-hover:underline">{s.title}</h2>
          <p className="text-sm text-muted-foreground">
            {[s.speaker && [s.speaker.title, s.speaker.full_name].filter(Boolean).join(" "), s.masjid?.name].filter(Boolean).join(" · ")}
          </p>
          {s.description && <p className="mt-2 line-clamp-2 text-sm">{s.description}</p>}
        </Link>
      ))}
    </div>
  );
}
