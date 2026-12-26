import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/lib/auth";
import { getSlots } from "@/lib/data";
import { emailReady } from "@/lib/notify/send";
import { one, type SearchParams } from "@/lib/params";
import { describeSlot } from "@/lib/recurrence";
import { formatTime, zonedToUtc } from "@/lib/time";

export const metadata = { title: "Masjids" };

export default function MasjidsPage({ searchParams }: PageProps<"/admin/masjids">) {
  return (
    <div>
      <PageHeader title="Masjids" subtitle="Tap a masjid for its weekly times and the people who confirm." actions={<Link href="/admin/masjids/new" className={buttonVariants({ className: "h-10 px-4" })}>Add a masjid</Link>} />
      <Suspense fallback={<ListSkeleton rows={3} />}>
        <List searchParams={searchParams as SearchParams} />
      </Suspense>
    </div>
  );
}

const clock = (t: string) => formatTime(zonedToUtc("2026-01-05", t.slice(0, 5)));

async function List({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const sp = await searchParams;
  const { supabase } = await getSession();
  const [{ data, error }, slots] = await Promise.all([
    supabase.from("masjids").select("id, name, color, address, city, active, people:masjid_people(name, confirms)").order("active", { ascending: false }).order("name"),
    getSlots(supabase),
  ]);
  if (error) throw new Error(`Could not load the masjids: ${error.message}`);
  const masjids = data as unknown as { id: string; name: string; color: string; address: string | null; city: string | null; active: boolean; people: { name: string; confirms: boolean }[] }[];
  return (
    <>
      {one(sp.deleted) && <p className="mb-4 rounded-lg bg-secondary px-3 py-2 text-sm text-secondary-foreground">Deleted.</p>}
      {!emailReady() && <p className="mb-4 rounded-lg bg-gold-soft px-3 py-2 text-sm text-accent-foreground">Emails aren’t set up here, so nothing is sent. Text people the app link yourself; they sign in with the email you added.</p>}
      {masjids.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">No masjids yet.</p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {masjids.map((m) => {
            const times = slots.filter((s) => s.active && s.masjid_id === m.id).map((s) => `${s.label}, ${describeSlot(s)} ${clock(s.start_time)}`);
            const yes = m.people.filter((p) => p.confirms).map((p) => p.name);
            return (
              <li key={m.id}>
                <Link href={`/admin/masjids/${m.id}`} className="grid gap-x-6 gap-y-1 px-4 py-3 hover:bg-muted/60 sm:grid-cols-3 sm:items-center">
                  <span>
                    <span className="flex items-center gap-2 font-semibold"><span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: m.color }} />{m.name}</span>
                    <span className="block text-sm text-muted-foreground">{m.active ? [m.address, m.city].filter(Boolean).join(", ") : "Inactive"}</span>
                  </span>
                  <span className="text-sm"><span className="me-1.5 text-muted-foreground sm:block">Weekly times</span>{times.length > 2 ? `${times.slice(0, 2).join("; ")} and ${times.length - 2} more` : times.join("; ") || "None"}</span>
                  <span className="text-sm"><span className="me-1.5 text-muted-foreground sm:block">Confirms bookings</span>{yes.join(", ") || <span className="text-open-slot-foreground">Nobody yet</span>}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
