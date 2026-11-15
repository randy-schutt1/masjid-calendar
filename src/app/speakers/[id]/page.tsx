import { connection } from "next/server";
import { getFeedToken } from "@/lib/auth";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EventsByDay } from "@/components/event-card";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { getEvents, getSpeaker } from "@/lib/data";
import { isUuid } from "@/lib/params";
import { addDays, todayInZone } from "@/lib/time";

export default function SpeakerPage({ params }: PageProps<"/speakers/[id]">) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Speaker params={params} />
    </Suspense>
  );
}

async function Speaker({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  await connection();
  const today = todayInZone();
  const [speaker, upcoming, past, feedToken] = await Promise.all([
    getSpeaker(id),
    getEvents({ from: today, to: addDays(today, 180), speaker: id, includeCancelled: true }),
    getEvents({ from: addDays(today, -180), to: addDays(today, -1), speaker: id }),
    getFeedToken(),
  ]);
  if (!speaker) notFound();
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_18rem]">
      <div>
        <PageHeader
          title={speaker.full_name}
          subtitle={[speaker.title, speaker.languages.join(" · ")].filter(Boolean).join(" — ")}
          actions={<a href={`/api/ical?token=${feedToken}&speaker=${speaker.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>Subscribe</a>}
        />
        <h2 className="mb-3 font-semibold">Upcoming</h2>
        <EventsByDay events={upcoming} empty={<p className="text-muted-foreground">No upcoming talks.</p>} />
        {past.length > 0 && (
          <details className="mt-8">
            <summary className="cursor-pointer font-semibold">Recent talks ({past.length})</summary>
            <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
              {past.reverse().map((e) => (
                <li key={e.id}>
                  <Link href={`/talks/${e.id}`} className="hover:underline">{e.title}</Link> · {e.masjid?.name}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <aside className="space-y-4 text-sm">
        {speaker.photo_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={speaker.photo_url} alt={speaker.full_name} className="aspect-square w-full rounded-xl object-cover" />
        )}
        {speaker.bio && <p className="whitespace-pre-line">{speaker.bio}</p>}
        <Link href="/speakers" className="inline-block text-primary hover:underline">← All speakers</Link>
      </aside>
    </div>
  );
}
