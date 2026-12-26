import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { signOut } from "@/app/admin/actions";
import { OpenDateCard } from "@/components/open-date-card";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { getSpeakerSession } from "@/lib/auth";
import { getMasjids, getTopics } from "@/lib/data";
import { directionsUrl } from "@/lib/directions";
import { getOpenDates, getSpeeches, speakingReady, type DateRequest } from "@/lib/speaking";
import { loadTopicTalks } from "@/lib/topic-data";
import { repeatsFor } from "@/lib/topics";
import { addDays, dateInZone, formatDate, formatTime, requestTime, todayInZone } from "@/lib/time";
import { RequestForm, RequestList, type RequestRow } from "./requests";
import { SpeechBox, type SpeechOption } from "./speech-box";
import { TalkActions } from "./talk-actions";
import { TopicPicker } from "./topic-picker";

export const metadata = { title: "My talks" };
export const instant = false;

export default function MePage() {
  return (
    <Suspense fallback={<ListSkeleton rows={3} />}>
      <Me />
    </Suspense>
  );
}

const whenOf = (starts: string, ends: string) =>
  `${formatDate(dateInZone(new Date(starts)), { weekday: "short", month: "short", day: "numeric" })}, ${formatTime(starts)} – ${formatTime(ends)}`;

async function Me() {
  await connection();
  const { supabase, speaker, organizer } = await getSpeakerSession();
  if (!speaker) return null; // the layout says why
  const today = todayInZone(), now = requestTime();
  const ready = await speakingReady();

  // Talks up to 26 weeks ahead, and two weeks back so repeats near today show.
  const [masjids, topics, talks, speeches, open, { data: chosenRows }, { data: awayRows }, { data: requestRows }] = await Promise.all([
    getMasjids(),
    getTopics(),
    loadTopicTalks(supabase, addDays(today, -14), addDays(today, 26 * 7), { includeDrafts: true }),
    getSpeeches(supabase),
    getOpenDates(supabase),
    supabase.from("speaker_masjids").select("masjid_id").eq("speaker_id", speaker.id),
    supabase.from("speaker_time_off").select("starts_on, ends_on").eq("speaker_id", speaker.id).gte("ends_on", today),
    supabase
      .from("date_requests")
      .select("*, masjid:masjids(id,name,color)")
      .eq("speaker_id", speaker.id)
      .in("status", ["pending", "countered", "declined"])
      .gt("starts_at", new Date(now).toISOString())
      .order("starts_at"),
  ]);
  const mine = talks.filter((t) => t.speaker_id === speaker.id && new Date(t.event.ends_at).getTime() >= now && t.status !== "cancelled");
  // Only published talks of other speakers count for a speaker's callouts.
  const visible = talks.filter((t) => t.speaker_id === speaker.id || t.status === "confirmed");

  const chosen = new Set((chosenRows ?? []).map((r) => r.masjid_id as string));
  // Not dates they couldn't take anyway.
  const free = open.filter((o) => {
    const day = dateInZone(new Date(o.starts_at));
    return !(awayRows ?? []).some((a) => a.starts_on <= day && day <= a.ends_on) && !mine.some((t) => t.status !== "draft" && t.event.starts_at < o.ends_at && t.event.ends_at > o.starts_at);
  });
  const needed = chosen.size ? free.filter((o) => chosen.has(o.masjid_id)) : free;
  const elsewhere = chosen.size ? free.filter((o) => !chosen.has(o.masjid_id)) : [];
  const card = (o: (typeof open)[number]) => <OpenDateCard key={o.key} open={o} masjid={masjids.find((m) => m.id === o.masjid_id)} canTake showDate />;

  const requests: RequestRow[] = ((requestRows ?? []) as DateRequest[])
    // A "no" stays for two weeks.
    .filter((r) => r.status !== "declined" || (r.answered_at && new Date(r.answered_at).getTime() > now - 14 * 86_400_000))
    .map((r) => ({
      id: r.id,
      when: whenOf(r.starts_at, r.ends_at),
      masjid: r.masjid?.name ?? "",
      topic: r.topic,
      status: r.status as RequestRow["status"],
      reply: r.answer_note,
    }));

  const speechOptions = (topicId: string | null): SpeechOption[] =>
    speeches
      .map((s) => ({
        id: s.id,
        label: s.speaker_id === speaker.id ? s.title : `${s.title} (${[s.speaker?.title, s.speaker?.full_name].filter(Boolean).join(" ")})`,
        group: topicId && s.topic_id === topicId ? "On this topic" : s.speaker_id === speaker.id ? "Yours" : "Shared by other speakers",
      }))
      .sort((a, b) => a.group.localeCompare(b.group));

  return (
    <div className="space-y-10">
      <PageHeader
        title={`Assalamu alaikum, ${[speaker.title, speaker.full_name].filter(Boolean).join(" ")}`}
        subtitle="Your talks, and the dates that need a speaker."
        actions={
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <Link href="/me/details" data-tour="my-details" className="text-primary hover:underline">My details</Link>
            {organizer && <Link href="/admin" className="text-primary hover:underline">Organizer dashboard</Link>}
            <form action={signOut}><button className="text-primary hover:underline">Sign out</button></form>
          </div>
        }
      />

      {ready && chosen.size === 0 && (
        <p className="rounded-xl border border-gold bg-gold-soft p-4 text-sm text-accent-foreground">
          <Link href="/me/details" className="font-semibold underline">Choose the masjids you’ll speak at</Link>, and we’ll email you when one of them needs a speaker.
        </p>
      )}

      <section data-tour="my-talks" className="space-y-3">
        <h2 className="font-heading text-xl font-semibold">Your talks</h2>
        {mine.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            {ready ? "No talks booked yet. Take an open date below, or ask for one." : "No talks booked yet. Organizers will use your availability to schedule you."}
          </p>
        ) : (
          <ul className="space-y-3">
            {mine.map((t) => {
              const e = t.event;
              const speech = e.speech_id ? speeches.find((s) => s.id === e.speech_id) : null;
              const directions = directionsUrl(e.masjid);
              return (
                <li key={t.id} data-talk={t.id} className="space-y-4 rounded-xl border bg-card p-4">
                  <div>
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Link href={`/talks/${t.id}`} className="font-semibold hover:underline">{whenOf(e.starts_at, e.ends_at)}</Link>
                      {t.status === "held" && <span className="rounded-full bg-gold-soft px-2 py-0.5 text-xs text-accent-foreground">Waiting for the masjid to confirm</span>}
                      {t.status === "draft" && <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">Not yet published</span>}
                    </p>
                    <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
                      <span className="size-2.5 rounded-full" style={{ background: e.masjid?.color }} />
                      {e.masjid?.name} · {e.title}
                    </p>
                    <p className="flex flex-wrap gap-x-4 text-sm">
                      {directions && <a href={directions} rel="noreferrer" className="inline-flex min-h-9 items-center text-primary hover:underline">Directions</a>}
                      {t.status === "confirmed" && <a href={`/talks/${t.id}/event.ics`} className="inline-flex min-h-9 items-center text-primary hover:underline">Add to calendar</a>}
                    </p>
                  </div>
                  <TopicPicker
                    eventId={t.id}
                    topics={topics.map((x) => ({ value: x.id, label: x.title }))}
                    initialTopicId={t.topic_id}
                    initialRepeats={repeatsFor(t.id, visible).map((r) => ({ ...r.other.note, match: r.match, daysApart: r.daysApart }))}
                  />
                  {ready && <SpeechBox eventId={t.id} current={speech ? { id: speech.id, title: speech.title } : null} library={speechOptions(t.topic_id)} />}
                  {ready && t.status !== "draft" && new Date(e.starts_at).getTime() > now && <TalkActions eventId={t.id} coming={!!e.speaker_confirmed_at} />}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {ready && (
        <section data-tour="open-dates" className="space-y-3">
          <h2 className="font-heading text-xl font-semibold">Speakers needed</h2>
          {needed.length === 0 && <p className="text-sm text-muted-foreground">{chosen.size ? "Your masjids have a speaker for every date in the next eight weeks." : "Every date in the next eight weeks has a speaker."}</p>}
          <div className="grid gap-3 lg:grid-cols-2">{needed.slice(0, 6).map(card)}</div>
          {needed.length > 6 && (
            <details>
              <summary className="min-h-9 cursor-pointer text-sm text-primary">{needed.length - 6} more later on</summary>
              <div className="mt-3 grid gap-3 lg:grid-cols-2">{needed.slice(6).map(card)}</div>
            </details>
          )}
          {elsewhere.length > 0 && (
            <details>
              <summary className="min-h-9 cursor-pointer text-sm text-primary">{elsewhere.length} at other masjids</summary>
              <div className="mt-3 grid gap-3 lg:grid-cols-2">{elsewhere.map(card)}</div>
            </details>
          )}
          {requests.length > 0 && (
            <div className="space-y-2 pt-3">
              <h3 className="font-semibold">Dates you asked for</h3>
              <RequestList rows={requests} />
            </div>
          )}
          {/* Their own masjids first. */}
          <RequestForm today={today} masjids={[...masjids].sort((a, b) => Number(chosen.has(b.id)) - Number(chosen.has(a.id))).map((m) => ({ value: m.id, label: m.name }))} />
        </section>
      )}
    </div>
  );
}
