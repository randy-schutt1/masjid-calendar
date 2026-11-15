import { connection } from "next/server";
import { getFeedToken } from "@/lib/auth";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EventsByDay } from "@/components/event-card";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { getEvents, getMasjid, getSlots } from "@/lib/data";
import { isUuid } from "@/lib/params";
import { describeSlot } from "@/lib/recurrence";
import { addDays, formatTime, todayInZone, zonedToUtc } from "@/lib/time";

export default function MasjidPage({ params }: PageProps<"/masjids/[id]">) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Masjid params={params} />
    </Suspense>
  );
}

async function Masjid({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  await connection();
  const today = todayInZone();
  const [masjid, events, slots, feedToken] = await Promise.all([getMasjid(id), getEvents({ from: today, to: addDays(today, 90), masjid: id, includeCancelled: true }), getSlots(), getFeedToken()]);
  if (!masjid) notFound();
  const regular = slots.filter((s) => s.masjid_id === id && s.active);
  const mapUrl = masjid.address ? `https://maps.apple.com/?q=${encodeURIComponent([masjid.name, masjid.address, masjid.city].filter(Boolean).join(", "))}` : null;
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_18rem]">
      <div>
        <PageHeader
          title={
            <span className="flex items-center gap-3">
              <span className="size-4 rounded-full" style={{ background: masjid.color }} />
              {masjid.name}
            </span>
          }
          subtitle={[masjid.address, masjid.city].filter(Boolean).join(", ")}
          actions={
            <a href={`/api/ical?token=${feedToken}&masjid=${masjid.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Subscribe
            </a>
          }
        />
        <EventsByDay events={events} empty={<p className="text-muted-foreground">Nothing scheduled in the next three months.</p>} />
      </div>
      <aside className="space-y-4 text-sm">
        {regular.length > 0 && (
          <section className="rounded-xl border bg-card p-4">
            <h2 className="mb-2 font-semibold">Regular programs</h2>
            <ul className="space-y-1.5">
              {regular.map((s) => (
                <li key={s.id}>
                  <p className="font-medium">{s.label}</p>
                  <p className="text-muted-foreground">
                    {describeSlot(s)} · {formatTime(zonedToUtc(today, s.start_time.slice(0, 5)))}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}
        {(masjid.contact_name || masjid.contact_phone || masjid.website || mapUrl) && (
          <section className="space-y-1 rounded-xl border bg-card p-4">
            <h2 className="mb-1 font-semibold">Contact</h2>
            {masjid.contact_name && <p>{masjid.contact_name}</p>}
            {masjid.contact_phone && <a className="block text-primary hover:underline" href={`tel:${masjid.contact_phone}`}>{masjid.contact_phone}</a>}
            {masjid.website && <a className="block truncate text-primary hover:underline" href={masjid.website} rel="noreferrer" target="_blank">{masjid.website.replace(/^https?:\/\//, "")}</a>}
            {mapUrl && <a className="block text-primary hover:underline" href={mapUrl} rel="noreferrer" target="_blank">Directions</a>}
          </section>
        )}
        {masjid.notes && <p className="whitespace-pre-line text-muted-foreground">{masjid.notes}</p>}
        <Link href="/masjids" className="inline-block text-primary hover:underline">← All masjids</Link>
      </aside>
    </div>
  );
}
