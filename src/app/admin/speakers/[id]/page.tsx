import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { setSpeakerMasjid } from "@/app/admin/actions";
import { MasjidChoice } from "@/app/me/details/forms";
import { AvailabilityForm, AvailabilityList } from "@/components/availability";
import { AppLink } from "@/components/app-link";
import { EntityForm } from "@/components/entity-form";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { SavedNote } from "@/components/saved-note";
import { getSession } from "@/lib/auth";
import type { Availability } from "@/lib/availability";
import { getMasjids } from "@/lib/data";
import { ENTITIES } from "@/lib/entities";
import { emailReady, siteOrigin } from "@/lib/notify/send";
import { isUuid, type SearchParams } from "@/lib/params";
import { personName } from "@/lib/schedule";
import { speakingReady } from "@/lib/speaking";
import { loadTopicTalks } from "@/lib/topic-data";
import { addDays, formatDate, formatTime, todayInZone, zonedToUtc } from "@/lib/time";

export default function SpeakerPage({ params, searchParams }: PageProps<"/admin/speakers/[id]">) {
  return (
    <div className="max-w-3xl">
      <Suspense fallback={<ListSkeleton rows={3} />}>
        <Person params={params} searchParams={searchParams as SearchParams} />
      </Suspense>
    </div>
  );
}

const clock = (t: string) => formatTime(zonedToUtc("2026-01-05", t.slice(0, 5)));
const day = (d: string) => formatDate(d, { weekday: "short", month: "short", day: "numeric" });
const back = <Link href="/admin/speakers" className="text-primary hover:underline">← Speakers</Link>;
const h2 = "font-heading text-xl font-semibold";

async function Person({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (id !== "new" && !isUuid(id)) notFound();
  await connection();
  const def = ENTITIES.speakers;
  if (id === "new")
    return (
      <>
        <PageHeader title="Add a speaker" subtitle={back} />
        <p className="mb-4 text-sm text-muted-foreground">With their email here, they can sign in, choose where they’ll speak and take open dates. They get in with the same app link as everyone else.</p>
        <div className="rounded-xl border bg-card p-5"><EntityForm entity="speakers" id={null} fields={def.fields} values={null} refOptions={{}} /></div>
      </>
    );

  const { supabase } = await getSession();
  const today = todayInZone();
  const [{ data: s }, { data: availability }, masjids, { data: chosen }, { data: away }, talks, ready] = await Promise.all([
    supabase.from("speakers").select("*").eq("id", id).maybeSingle(),
    supabase.from("speaker_availability").select("*, masjid:masjids(name, color)").eq("speaker_id", id).order("weekday").order("start_time"),
    getMasjids(supabase),
    supabase.from("speaker_masjids").select("masjid_id").eq("speaker_id", id),
    supabase.from("speaker_time_off").select("id, starts_on, ends_on, note").eq("speaker_id", id).gte("ends_on", today).order("starts_on"),
    loadTopicTalks(supabase, addDays(today, -365), addDays(today, 183), { includeDrafts: true }),
    speakingReady(),
  ]);
  if (!s) notFound();
  const theirs = talks.filter((t) => t.speaker_id === id);
  const coming = theirs.filter((t) => t.date >= today);
  const past = theirs.filter((t) => t.date < today && t.topic_title && t.status === "confirmed").reverse();

  return (
    <>
      <PageHeader title={personName(s)} subtitle={back} actions={s.email && s.active ? <AppLink email={s.email} name={personName(s)} url={siteOrigin()} canEmail={emailReady()} className="h-10 px-4 text-sm" /> : undefined} />
      <SavedNote sp={sp} />
      <div className="space-y-10">
        <p className="text-sm text-muted-foreground">
          {[s.email, s.phone].filter(Boolean).join(" · ")}
          {s.email ? (s.user_id ? "" : ". Hasn’t signed in yet: send them the app link, and they sign in with this email.") : `${s.phone ? ". " : ""}No email yet. Add one below so they can sign in.`}
        </p>

        <section className="space-y-3">
          <h2 className={h2}>Coming up</h2>
          {coming.length ? (
            <ul className="divide-y rounded-xl border bg-card text-sm">
              {coming.map((t) => (
                <li key={t.id}><Link href={`/admin?talk=${t.id}`} className="flex min-h-11 flex-wrap items-center gap-x-3 px-4 py-2 hover:bg-muted/60"><span className="font-medium">{day(t.date)}, {formatTime(t.note.starts_at)}</span><span className="text-muted-foreground">{t.note.title} · {t.note.masjid}</span></Link></li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Nothing booked.</p>}
        </section>

        <section className="space-y-3">
          <h2 className={h2}>Free times</h2>
          <AvailabilityList
            empty="No times yet. They can add their own, or you can add one here."
            rows={((availability ?? []) as (Availability & { masjid: { name: string; color: string } | null })[]).map((a) => ({
              id: a.id, weekday: a.weekday, start: clock(a.start_time), end: clock(a.end_time), masjid: a.masjid?.name ?? null, masjidColor: a.masjid?.color ?? null, preference: a.preference, notes: a.notes,
            }))}
          />
          {(away ?? []).map((a) => <p key={a.id} className="text-sm">Away {day(a.starts_on)}{a.ends_on !== a.starts_on && ` to ${day(a.ends_on)}`}{a.note && <span className="text-muted-foreground"> · {a.note}</span>}</p>)}
          <details className="rounded-xl border bg-card p-4">
            <summary className="cursor-pointer font-medium text-primary">Add a time</summary>
            <div className="mt-4"><AvailabilityForm masjids={masjids.map((m) => ({ value: m.id, label: m.name }))} speakerId={id} /></div>
          </details>
        </section>

        {ready && (
          <section className="space-y-3">
            <div>
              <h2 className={h2}>Speaks at</h2>
              <p className="text-sm text-muted-foreground">They’re emailed when one of these has an open date. They can change this too.</p>
            </div>
            <MasjidChoice masjids={masjids.map((m) => ({ id: m.id, name: m.name, city: m.city }))} chosen={(chosen ?? []).map((c) => c.masjid_id as string)} save={setSpeakerMasjid.bind(null, id)} />
          </section>
        )}

        <section className="space-y-3">
          <h2 className={h2}>Topics covered</h2>
          {past.length ? (
            <ul className="divide-y rounded-xl border bg-card text-sm">
              {past.slice(0, 20).map((t) => <li key={t.id} className="px-4 py-2.5"><span className="font-medium">{t.topic_title}</span> <span className="text-muted-foreground">{t.note.masjid}, {day(t.date)}</span></li>)}
            </ul>
          ) : <p className="text-sm text-muted-foreground">None in the last year.</p>}
        </section>

        <section className="space-y-3">
          <h2 className={h2}>Name, contact and bio</h2>
          <div className="rounded-xl border bg-card p-5"><EntityForm entity="speakers" id={id} fields={def.fields} values={s} refOptions={{}} /></div>
        </section>
      </div>
    </>
  );
}
