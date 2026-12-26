import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { getSession } from "@/lib/auth";
import { getObservanceData } from "@/lib/data";
import { formatHijri, observancesBetween } from "@/lib/hijri";
import { addDays, formatDate, todayInZone } from "@/lib/time";
import { AdjustRow } from "./adjust-row";

export const metadata = { title: "Islamic dates" };

export default function IslamicDatesAdmin() {
  return (
    <div className="max-w-4xl">
      <p className="mb-2"><Link href="/admin/settings" className="text-primary hover:underline">← Settings</Link></p>
      <PageHeader
        title="Islamic dates"
        subtitle="Dates are calculated from the Umm al-Qura calendar. When the moon sighting your community follows is announced, shift the date here and mark it confirmed."
      />
      <Suspense fallback={<ListSkeleton rows={6} />}>
        <List />
      </Suspense>
    </div>
  );
}

async function List() {
  await connection();
  const { supabase } = await getSession();
  const today = todayInZone();
  const { observances, adjustments } = await getObservanceData(supabase);
  const list = observancesBetween(addDays(today, -7), addDays(today, 420), observances, adjustments);
  const label = (d: string) => formatDate(d, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  return (
    <div className="divide-y rounded-xl border bg-card">
      {list.map((o) => {
        const adj = adjustments.find((a) => a.observance_key === o.key && a.hijri_year === o.hijri.y);
        return (
          <AdjustRow
            key={`${o.key}-${o.hijri.y}`}
            observanceKey={o.key}
            hijriYear={o.hijri.y}
            offset={o.offsetDays}
            confirmed={o.confirmed}
            note={adj?.note ?? ""}
            name={o.name}
            hijriLabel={formatHijri(o.hijri)}
            computedLabel={label(o.computedStart)}
            shownLabel={label(o.start)}
          />
        );
      })}
    </div>
  );
}
