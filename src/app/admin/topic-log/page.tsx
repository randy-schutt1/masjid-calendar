import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { getSession } from "@/lib/auth";
import { loadTopicTalks, type NotedTalk } from "@/lib/topic-data";
import { findTopicRepeats, REPEAT_WINDOW_DAYS } from "@/lib/topics";
import { addDays, formatDate, todayInZone } from "@/lib/time";

export const metadata = { title: "Topic log" };

export default function TopicLogPage() {
  return (
    <div>
      <p className="mb-2"><Link href="/admin/settings" className="text-primary hover:underline">← Settings</Link></p>
      <PageHeader
        title="Topic log"
        subtitle={`Every topic chosen for a talk, newest first. Different speakers giving the same or a similar topic at one masjid within ${REPEAT_WINDOW_DAYS} days are called out.`}
        actions={<Link href="/admin/topics" className="text-sm text-primary hover:underline">Edit the topic list →</Link>}
      />
      <Suspense fallback={<ListSkeleton />}>
        <Log />
      </Suspense>
    </div>
  );
}

const short = (d: string) => formatDate(d, { weekday: "short", month: "short", day: "numeric" });

async function Log() {
  await connection();
  const { supabase } = await getSession();
  const today = todayInZone();
  // A year back and six months ahead keeps the page quick and covers planning.
  const talks = (await loadTopicTalks(supabase, addDays(today, -365), addDays(today, 183), { includeDrafts: true })).filter(
    (t) => t.topic_title && t.status !== "cancelled",
  );
  const repeats = findTopicRepeats(talks).filter((r) => r.b.date >= addDays(today, -REPEAT_WINDOW_DAYS));
  const flagged = new Set(repeats.flatMap((r) => [r.a.id, r.b.id]));

  const groups = new Map<string, { title: string; talks: NotedTalk[] }>();
  for (const t of talks) {
    const key = t.topic_id ?? t.topic_title!;
    const g = groups.get(key) ?? { title: t.topic_title!, talks: [] };
    g.talks.push(t);
    groups.set(key, g);
  }
  const sorted = [...groups.values()]
    .map((g) => ({ ...g, talks: g.talks.sort((a, b) => b.date.localeCompare(a.date)) }))
    .sort((a, b) => b.talks[0].date.localeCompare(a.talks[0].date));

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-2 font-semibold">Repeated topics</h2>
        {repeats.length === 0 ? (
          <p className="text-sm text-muted-foreground">No masjid has the same or a similar topic from two speakers within {REPEAT_WINDOW_DAYS} days.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {repeats.map((r) => (
              <li key={r.a.id + r.b.id} className="rounded-lg border border-gold bg-gold-soft p-3 text-accent-foreground">
                <span className="font-medium">{r.a.note.masjid}</span>: {r.a.note.speaker} on “{r.a.topic_title}” ({short(r.a.date)}) and{" "}
                {r.b.note.speaker} on “{r.b.topic_title}” ({short(r.b.date)}) — {r.daysApart} day{r.daysApart === 1 ? "" : "s"} apart
                {r.match === "same" ? ", same topic" : ", similar topic"}.{" "}
                <Link href={`/admin/talks/${r.a.id}`} className="underline">Edit first</Link> ·{" "}
                <Link href={`/admin/talks/${r.b.id}`} className="underline">Edit second</Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 font-semibold">All topics ({sorted.length})</h2>
        {sorted.length === 0 ? (
          <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">No talks have a topic yet.</p>
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {sorted.map((g) => (
              <li key={g.title + g.talks[0].id} className="p-3">
                <p className="font-medium">
                  {g.title} <span className="text-sm font-normal text-muted-foreground">· {g.talks.length}×</span>
                </p>
                <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
                  {g.talks.map((t) => (
                    <li key={t.id} className={flagged.has(t.id) ? "text-accent-foreground" : undefined}>
                      <Link href={`/admin/talks/${t.id}`} className="hover:underline">
                        <span className="tabular-nums">{short(t.date)}</span> · {t.note.speaker ?? "TBA"} · {t.note.masjid}
                        {t.date >= today && " · upcoming"}
                        {t.status === "draft" && " · draft"}
                      </Link>
                      {flagged.has(t.id) && <span className="ms-1.5 rounded-full bg-gold-soft px-1.5 text-xs">repeat</span>}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
