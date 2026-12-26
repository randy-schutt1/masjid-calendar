import { connection } from "next/server";
import { Suspense } from "react";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { SpeechForm } from "@/components/speech-form";
import { getSpeakerSession } from "@/lib/auth";
import { getTopics } from "@/lib/data";
import { getSpeeches, speakingReady } from "@/lib/speaking";
import { dateInZone, formatDate, todayInZone } from "@/lib/time";
import { SpeechList, type SpeechRow } from "./speech-list";

export const metadata = { title: "Speeches" };
export const instant = false;

export default function SpeechesPage() {
  return (
    <div className="max-w-3xl">
      <PageHeader title="Speeches" subtitle="Speeches our speakers have stored. Download one, or reuse it for your next talk." />
      <Suspense fallback={<ListSkeleton />}>
        <Library />
      </Suspense>
    </div>
  );
}

type Given = { starts_at: string; topic: { id: string; title: string } | null; masjid: { name: string } | null };

async function Library() {
  await connection();
  const { supabase, speaker, organizer } = await getSpeakerSession();
  const today = todayInZone();
  const ready = await speakingReady();
  const [speeches, topics, { data: history }, { data: used }] = await Promise.all([
    getSpeeches(supabase),
    getTopics(),
    supabase
      .from("events")
      .select("starts_at, topic:topics(id,title), masjid:masjids(name)")
      .eq("speaker_id", speaker?.id ?? "00000000-0000-0000-0000-000000000000")
      .neq("status", "cancelled")
      .not("topic_id", "is", null)
      .order("starts_at", { ascending: false }),
    supabase.from("events").select("speech_id").not("speech_id", "is", null).neq("status", "cancelled"),
  ]);
  const row = (s: (typeof speeches)[number]): SpeechRow => {
    const times = (used ?? []).filter((u) => u.speech_id === s.id).length;
    return {
      id: s.id,
      title: s.title,
      by: [s.speaker?.title, s.speaker?.full_name].filter(Boolean).join(" "),
      topic: s.topic?.title ?? null,
      type: s.file_type,
      size: s.file_size,
      added: formatDate(dateInZone(new Date(s.created_at)), { month: "short", day: "numeric", year: "numeric" }),
      used: times,
      shared: s.shared,
      canEdit: !!organizer || s.speaker_id === speaker?.id,
    };
  };
  const mine = speeches.filter((s) => s.speaker_id === speaker?.id), others = speeches.filter((s) => s.speaker_id !== speaker?.id);

  // Running list of the topics this speaker has chosen, most recent first.
  const byTopic = new Map<string, { title: string; count: number; last: string; masjids: Set<string> }>();
  for (const h of (history ?? []) as unknown as Given[]) {
    if (!h.topic) continue;
    const entry = byTopic.get(h.topic.id) ?? { title: h.topic.title, count: 0, last: dateInZone(new Date(h.starts_at)), masjids: new Set<string>() };
    entry.count++;
    if (h.masjid) entry.masjids.add(h.masjid.name);
    byTopic.set(h.topic.id, entry);
  }

  return (
    <div className="space-y-10">
      {ready && speaker && (
        <section className="space-y-3">
          <h2 className="font-heading text-xl font-semibold">Yours</h2>
          {mine.length > 0 && <SpeechList rows={mine.map(row)} />}
          <details open={mine.length === 0} className="rounded-xl border bg-card p-4">
            <summary className="cursor-pointer font-medium text-primary">Add a speech</summary>
            <div className="mt-3"><SpeechForm topics={topics.map((t) => ({ value: t.id, label: t.title }))} /></div>
          </details>
        </section>
      )}

      {ready && (
        <section className="space-y-3">
          <h2 className="font-heading text-xl font-semibold">{speaker ? "Shared by other speakers" : "All speeches"}</h2>
          {others.length === 0 ? <p className="text-sm text-muted-foreground">Nothing here yet.</p> : <SpeechList rows={others.map(row)} search />}
        </section>
      )}

      {speaker && (
        <section data-tour="my-topics" className="space-y-3">
          <h2 className="font-heading text-xl font-semibold">Topics you’ve covered</h2>
          {byTopic.size === 0 ? (
            <p className="text-sm text-muted-foreground">Topics you choose for your talks are kept here.</p>
          ) : (
            <ul className="divide-y rounded-xl border bg-card text-sm">
              {[...byTopic.entries()].map(([id, t]) => (
                <li key={id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
                  <span className="min-w-0 flex-1 font-medium">{t.title}</span>
                  <span className="text-muted-foreground">{[...t.masjids].join(", ")}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {t.count}× · {t.last > today ? "next" : "last"} {formatDate(t.last, { month: "short", day: "numeric", year: "numeric" })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
