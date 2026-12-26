import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { TalkForm, type TalkValues } from "@/components/talk-form";
import { slotStart } from "@/lib/recurrence";
import { getSession } from "@/lib/auth";
import { isUuid, one, type SearchParams } from "@/lib/params";
import { dateInZone, isIsoDate, timeInZone, todayInZone } from "@/lib/time";

export default function TalkEdit({ params, searchParams }: PageProps<"/admin/talks/[id]">) {
  return (
    <Suspense fallback={<ListSkeleton rows={3} />}>
      <Edit params={params} searchParams={searchParams as SearchParams} />
    </Suspense>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
function plus(hhmm: string, minutes: number) {
  const [h, m] = hhmm.split(":").map(Number);
  const t = Math.min(h * 60 + m + minutes, 23 * 60 + 59);
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
}

async function Edit({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (id !== "new" && !isUuid(id)) notFound();
  await connection();
  const { supabase } = await getSession();

  const [masjids, speakers, topics, series, existing] = await Promise.all([
    supabase.from("masjids").select("*").eq("active", true).order("name"),
    supabase.from("speakers").select("id,full_name,title").eq("active", true).order("full_name"),
    supabase.from("topics").select("id,title,category").order("title"),
    supabase.from("series").select("id,title,speaker_id,masjid_id,topic_id").order("title"),
    id === "new" ? Promise.resolve({ data: null }) : supabase.from("events").select("*").eq("id", id).maybeSingle(),
  ]);
  if (id !== "new" && !existing.data) notFound();

  let initial: TalkValues;
  if (existing.data) {
    const e = existing.data;
    initial = {
      masjid_id: e.masjid_id, speaker_id: e.speaker_id ?? "", topic_id: e.topic_id ?? "", series_id: e.series_id ?? "",
      slot_id: e.slot_id ?? "", slot_date: e.slot_date ?? "", title: e.title, kind: e.kind, language: e.language ?? "",
      date: dateInZone(new Date(e.starts_at)), start: timeInZone(new Date(e.starts_at)), end: timeInZone(new Date(e.ends_at)),
      status: e.status, notes: e.notes ?? "", after_maghrib: String(e.after_maghrib ?? ""),
    };
  } else {
    const date = isIsoDate(one(sp.date)) ? one(sp.date)! : todayInZone();
    initial = {
      masjid_id: isUuid(one(sp.masjid) ?? "") ? one(sp.masjid)! : "", speaker_id: isUuid(one(sp.speaker) ?? "") ? one(sp.speaker)! : "", topic_id: "", series_id: "",
      slot_id: "", slot_date: "", title: "", kind: "lecture", language: "English", date, start: "19:00", end: "20:00",
      status: "held", notes: "", after_maghrib: "",
    };
    const slotId = one(sp.slot);
    if (slotId && isUuid(slotId)) {
      const { data: slot } = await supabase.from("recurring_slots").select("*, masjid:masjids(*)").eq("id", slotId).maybeSingle();
      if (slot) {
        const start = timeInZone(slotStart(slot, date));
        initial = { ...initial, masjid_id: slot.masjid_id, slot_id: slot.id, slot_date: date, title: slot.label, kind: slot.kind, start, end: plus(start, slot.duration_min), after_maghrib: String(slot.after_maghrib ?? "") };
      }
    }
  }

  return (
    <div className="max-w-3xl">
      <PageHeader
        title={existing.data ? "Edit talk" : initial.slot_id ? `Book: ${initial.title}` : "Add a talk"}
        subtitle={<Link href={existing.data ? `/admin?talk=${id}` : "/admin"} className="text-primary hover:underline">← Schedule</Link>}
        actions={existing.data ? <Link href={`/talks/${id}`} className="text-sm text-primary hover:underline">Shared page ↗</Link> : undefined}
      />
      <div className="rounded-xl border bg-card p-5">
        <TalkForm
          id={existing.data ? id : null}
          initial={initial}
          masjids={(masjids.data ?? []).map((m) => ({ value: m.id, label: m.name, place: { latitude: m.latitude, longitude: m.longitude, maghrib_after_adhan: m.maghrib_after_adhan } }))}
          speakers={(speakers.data ?? []).map((s) => ({ value: s.id, label: [s.title, s.full_name].filter(Boolean).join(" ") }))}
          topics={(topics.data ?? []).map((t) => ({ value: t.id, label: t.title }))}
          series={(series.data ?? []).map((s) => ({ value: s.id, label: s.title, speaker_id: s.speaker_id, masjid_id: s.masjid_id, topic_id: s.topic_id }))}
        />
      </div>
    </div>
  );
}
