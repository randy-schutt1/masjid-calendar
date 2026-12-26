import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { EntityForm } from "@/components/entity-form";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { SavedNote } from "@/components/saved-note";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/lib/auth";
import { getSlots } from "@/lib/data";
import { ENTITIES } from "@/lib/entities";
import { siteOrigin } from "@/lib/notify/send";
import { isUuid, type SearchParams } from "@/lib/params";
import { describeSlot } from "@/lib/recurrence";
import { formatTime, zonedToUtc } from "@/lib/time";
import { MasjidPeople, type Person } from "../people";

export default function MasjidPage({ params, searchParams }: PageProps<"/admin/masjids/[id]">) {
  return (
    <div className="max-w-3xl">
      <Suspense fallback={<ListSkeleton rows={3} />}>
        <Place params={params} searchParams={searchParams as SearchParams} />
      </Suspense>
    </div>
  );
}

const clock = (t: string) => formatTime(zonedToUtc("2026-01-05", t.slice(0, 5)));
const back = <Link href="/admin/masjids" className="text-primary hover:underline">← Masjids</Link>;
const h2 = "font-heading text-xl font-semibold";

async function Place({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (id !== "new" && !isUuid(id)) notFound();
  await connection();
  const def = ENTITIES.masjids;
  if (id === "new")
    return (
      <>
        <PageHeader title="Add a masjid" subtitle={back} />
        <div className="rounded-xl border bg-card p-5"><EntityForm entity="masjids" id={null} fields={def.fields} values={null} refOptions={{}} /></div>
      </>
    );
  const { supabase } = await getSession();
  const [{ data }, slots] = await Promise.all([
    supabase.from("masjids").select("*, link:masjid_links(token), people:masjid_people(id, name, email, confirms)").eq("id", id).order("name", { referencedTable: "masjid_people" }).maybeSingle(),
    getSlots(supabase),
  ]);
  if (!data) notFound();
  const m = data as unknown as Record<string, unknown> & { name: string; address: string | null; city: string | null; link: { token: string } | null; people: Person[] };
  const times = slots.filter((s) => s.masjid_id === id);
  return (
    <>
      <PageHeader title={m.name} subtitle={back} />
      <SavedNote sp={sp} />
      <div className="space-y-10">
        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className={h2}>Weekly times</h2>
              <p className="text-sm text-muted-foreground">Repeating times that need a speaker, like each Jumu’ah. If you change a time, booked talks move with it.</p>
            </div>
            <Link href={`/admin/slots/new?masjid=${id}`} className={buttonVariants({ variant: "outline", className: "h-10 px-4" })}>Add a weekly time</Link>
          </div>
          {times.length ? (
            <ul className="divide-y rounded-xl border bg-card">
              {times.map((s) => (
                <li key={s.id}>
                  <Link href={`/admin/slots/${s.id}`} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 hover:bg-muted/60">
                    <span><span className="font-medium">{s.label}</span> <span className="text-sm text-muted-foreground">{describeSlot(s)} at {clock(s.start_time)}{!s.active && " · paused"}</span></span>
                    <span className="text-sm text-primary">Change</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">None yet.</p>}
        </section>

        <section className="space-y-3">
          <div>
            <h2 className={h2}>People</h2>
            <p className="text-sm text-muted-foreground">Everyone here gets the news about bookings. Only the people you tick can say yes, and a booking waits until one of them does.</p>
          </div>
          <MasjidPeople id={id} name={m.name} people={m.people} url={m.link ? `${siteOrigin()}/reply/${m.link.token}` : null} />
          <p className="text-sm text-muted-foreground">Admins and the speaker always get the news too. With nobody listed, every organizer gets it. Anyone with the masjid’s link can answer for it, so make a new one if it reaches the wrong person.</p>
        </section>

        <section className="space-y-3">
          <h2 className={h2}>Address, website and color</h2>
          <div className="rounded-xl border bg-card p-5"><EntityForm entity="masjids" id={id} fields={def.fields} values={m} refOptions={{}} /></div>
        </section>
      </div>
    </>
  );
}
