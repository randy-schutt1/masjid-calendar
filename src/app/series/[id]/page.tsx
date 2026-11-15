import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { getSeries, getSeriesEvents } from "@/lib/data";
import { isUuid } from "@/lib/params";
import { requestTime, dateInZone, formatDate, formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";

export default function SeriesDetail({ params }: PageProps<"/series/[id]">) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Detail params={params} />
    </Suspense>
  );
}

async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  await connection();
  const [series, events] = await Promise.all([getSeries(id), getSeriesEvents(id)]);
  if (!series) notFound();
  const now = requestTime();
  return (
    <div className="max-w-3xl">
      <PageHeader
        title={series.title}
        subtitle={[series.speaker && [series.speaker.title, series.speaker.full_name].filter(Boolean).join(" "), series.masjid?.name, series.topic?.category]
          .filter(Boolean)
          .join(" · ")}
      />
      {series.description && <p className="mb-6 whitespace-pre-line">{series.description}</p>}
      <ol className="relative space-y-3 border-s-2 border-border ps-6">
        {events.map((e, i) => {
          const past = new Date(e.ends_at).getTime() < now;
          return (
            <li key={e.id} className={cn("relative", past && "opacity-60")}>
              <span className={cn("absolute -start-[33px] top-1 flex size-5 items-center justify-center rounded-full border-2 bg-background text-[10px] font-bold", !past && "border-primary text-primary")}>
                {i + 1}
              </span>
              <Link href={`/talks/${e.id}`} className="font-medium hover:underline">
                {e.title}
              </Link>
              <p className="text-sm text-muted-foreground">
                {formatDate(dateInZone(new Date(e.starts_at)), { weekday: "short", month: "short", day: "numeric", year: "numeric" })} · {formatTime(e.starts_at)} · {e.masjid?.name}
                {e.status === "cancelled" && " · Cancelled"}
              </p>
            </li>
          );
        })}
        {events.length === 0 && <li className="text-muted-foreground">Sessions will be announced soon.</li>}
      </ol>
    </div>
  );
}
