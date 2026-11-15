import { Suspense } from "react";
import { connection } from "next/server";
import { countdown } from "@/components/holiday-banner";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { getObservances } from "@/lib/data";
import { formatHijri, toHijri } from "@/lib/hijri";
import { addDays, formatDate, todayInZone } from "@/lib/time";
import { cn } from "@/lib/utils";

export const metadata = { title: "Islamic dates" };

export default function HolidaysPage() {
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Islamic dates"
        subtitle="The year ahead, from the Umm al-Qura calendar. Dates marked “expected” may move a day once the moon is sighted."
      />
      <Suspense fallback={<ListSkeleton rows={6} />}>
        <List />
      </Suspense>
    </div>
  );
}

async function List() {
  await connection();
  const today = todayInZone();
  const list = (await getObservances(today, addDays(today, 365))).filter((o) => o.end >= today);
  return (
    <ol className="space-y-2">
      {list.map((o) => {
        const now = o.start <= today && today <= o.end;
        const span = o.start === o.end
          ? formatDate(o.start, { weekday: "long", month: "long", day: "numeric", year: "numeric" })
          : `${formatDate(o.start, { weekday: "short", month: "short", day: "numeric" })} – ${formatDate(o.end, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}`;
        return (
          <li key={o.key + o.start} className={cn("flex items-start gap-4 rounded-xl border bg-card p-4", o.major && "border-gold/50", now && "bg-gold-soft")}>
            <div className="w-20 shrink-0 text-xs font-semibold tracking-wide text-accent-foreground uppercase">{countdown(today, o)}</div>
            <div className="min-w-0 flex-1">
              <p className="font-heading text-lg font-semibold">
                {o.name}
                {o.arabicName && <span className="font-arabic ms-2 font-normal text-muted-foreground">{o.arabicName}</span>}
              </p>
              <p className="text-sm">{span}</p>
              <p className="text-sm text-muted-foreground">
                {formatHijri(o.hijri)}
                {o.end !== o.start && ` – ${formatHijri(toHijri(o.end))}`}
              </p>
              {o.description && <p className="mt-1 text-sm text-muted-foreground">{o.description}</p>}
            </div>
            {o.confirmed ? <Badge>Confirmed</Badge> : <Badge variant="outline">Expected</Badge>}
          </li>
        );
      })}
    </ol>
  );
}
