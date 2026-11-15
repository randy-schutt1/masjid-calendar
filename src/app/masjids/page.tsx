import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { getEvents, getMasjids } from "@/lib/data";
import { addDays, todayInZone } from "@/lib/time";

export const metadata = { title: "Masjids" };

export default function MasjidsPage() {
  return (
    <div>
      <PageHeader title="Masjids" subtitle="Every masjid in our community and what's coming up at each." />
      <Suspense fallback={<ListSkeleton />}>
        <List />
      </Suspense>
    </div>
  );
}

async function List() {
  await connection();
  const today = todayInZone();
  const [masjids, events] = await Promise.all([getMasjids(), getEvents({ from: today, to: addDays(today, 30) })]);
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {masjids.map((m) => {
        const upcoming = events.filter((e) => e.masjid_id === m.id);
        return (
          <Link key={m.id} href={`/masjids/${m.id}`} className="group rounded-xl border bg-card p-5 transition-shadow hover:shadow-md">
            <span className="mb-3 block h-1.5 w-12 rounded-full" style={{ background: m.color }} />
            <h2 className="font-heading text-xl font-semibold group-hover:underline">{m.name}</h2>
            <p className="text-sm text-muted-foreground">{[m.address, m.city].filter(Boolean).join(", ") || " "}</p>
            <p className="mt-3 text-sm">
              <span className="font-semibold">{upcoming.length}</span> talk{upcoming.length === 1 ? "" : "s"} in the next 30 days
            </p>
          </Link>
        );
      })}
      {masjids.length === 0 && <p className="text-muted-foreground">No masjids added yet.</p>}
    </div>
  );
}
