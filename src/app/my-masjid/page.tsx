import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { signOut } from "@/app/admin/actions";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { getMyMasjids, getSession, viewerRole } from "@/lib/auth";
import { one, type SearchParams } from "@/lib/params";
import { openOccurrences, type RecurringSlot } from "@/lib/recurrence";
import { addDays, dateInZone, formatDate, formatTime, todayInZone } from "@/lib/time";
import { cn } from "@/lib/utils";
import { InviteSpeakerForm, OwnBookingForm, WaitingBooking } from "./forms";

export const metadata = { title: "Your masjid" };
export const instant = false;

type Dates = {
  masjid: string;
  talks: { id: string; title: string; starts_at: string; ends_at: string; status: "held" | "confirmed"; speaker: string | null; outside: boolean }[];
  slots: RecurringSlot[];
  reserved: { slot_id: string; slot_date: string }[];
};

export default function MyMasjidPage({ searchParams }: PageProps<"/my-masjid">) {
  return (
    <Suspense fallback={<ListSkeleton rows={3} />}>
      <MyMasjid searchParams={searchParams as SearchParams} />
    </Suspense>
  );
}

const when = (t: { starts_at: string; ends_at: string }) =>
  `${formatDate(dateInZone(new Date(t.starts_at)))}, ${formatTime(t.starts_at)} – ${formatTime(t.ends_at)}`;
const h2 = "font-heading text-xl font-semibold";

async function MyMasjid({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const [{ supabase, email }, mine, role, sp] = await Promise.all([getSession(), getMyMasjids(), viewerRole(), searchParams]);
  if (!mine.length) {
    return (
      <div className="mx-auto mt-6 max-w-md rounded-2xl border bg-card p-6 text-center">
        <h1 className="font-heading text-2xl font-semibold">You’re not on a masjid’s list</h1>
        <p className="mt-2 text-muted-foreground">
          You’re signed in as <strong className="text-foreground">{email}</strong>. Ask the organizers to add this address to your masjid’s people.
        </p>
      </div>
    );
  }
  const loaded = await Promise.all(
    mine.map(async (m) => {
      const { data, error } = await supabase.rpc("masjid_page", { p_masjid: m.id });
      if (error) throw new Error(`Could not load the dates: ${error.message}`);
      const dates = (data ?? { masjid: m.name, talks: [], slots: [], reserved: [] }) as Dates;
      return { ...m, dates, waiting: dates.talks.filter((t) => t.status === "held") };
    }),
  );
  // The masjid asked for, else the first with something to answer.
  const current = loaded.find((m) => m.id === one(sp.m)) ?? loaded.find((m) => m.confirms && m.waiting.length) ?? loaded[0];
  const { dates, waiting, confirms } = current;
  const settled = dates.talks.filter((t) => t.status === "confirmed");
  const today = todayInZone();
  const open = openOccurrences(dates.slots, dates.reserved, addDays(today, 1), addDays(today, 90));
  const shown = open.filter((o) => o.date <= addDays(today, 28));
  return (
    <div className="mx-auto max-w-2xl space-y-10">
      <PageHeader
        title={dates.masjid}
        subtitle={confirms ? "Confirm who is speaking, and fill dates yourselves." : "Who is speaking at your masjid. Someone else there confirms the dates."}
        actions={role === "leader" ? <form action={signOut}><button className="text-sm text-primary hover:underline">Sign out</button></form> : undefined}
      />
      {loaded.length > 1 && (
        <nav aria-label="Your masjids" className="flex flex-wrap gap-2">
          {loaded.map((m) => (
            <Link
              key={m.id}
              href={`/my-masjid?m=${m.id}`}
              aria-current={m.id === current.id ? "page" : undefined}
              className={cn("flex min-h-11 items-center rounded-full border px-4 text-sm font-medium hover:bg-muted", m.id === current.id && "border-primary bg-secondary text-secondary-foreground")}
            >
              {m.name}
              {m.confirms && m.waiting.length > 0 && <span className="ms-2 text-muted-foreground">{m.waiting.length} to answer</span>}
            </Link>
          ))}
        </nav>
      )}

      <section className="space-y-3">
        <h2 className={h2}>{confirms ? "Waiting for your answer" : "Waiting to be confirmed"}</h2>
        {waiting.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{confirms ? "Nothing is waiting for you." : "Nothing is waiting."}</p>
        ) : (
          <ul className="space-y-3">
            {waiting.map((t) => (
              <WaitingBooking key={t.id + t.starts_at} masjid={current.id} id={t.id} startsAt={t.starts_at} when={when(t)} speaker={t.speaker ?? "Speaker to be announced"} title={t.title} canAnswer={confirms} />
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className={h2}>Dates without a speaker</h2>
        {shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">Every weekly date in the next four weeks has a speaker.</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">The next four weeks. Speakers who chose your masjid can take these, and the first to accept gets the date.</p>
            <ul className="divide-y rounded-xl border bg-card text-sm">
              {shown.map((o) => (
                <li key={o.slot.id + o.date} className="p-3"><span className="font-medium">{formatDate(o.date)}, {formatTime(o.startsAt)}</span> <span className="text-muted-foreground">{o.slot.label}</span></li>
              ))}
            </ul>
          </>
        )}
      </section>

      {confirms && (
        <>
          <section className="space-y-3">
            <h2 className={h2}>Booked someone yourselves?</h2>
            <p className="text-sm text-muted-foreground">Add them here so nobody else is booked for that date.</p>
            <OwnBookingForm
              key={current.id}
              masjid={current.id}
              minDate={today}
              open={open.map((o) => ({ value: `${o.slot.id}|${o.date}`, label: `${formatDate(o.date, { weekday: "short", month: "short", day: "numeric" })}, ${formatTime(o.startsAt)} · ${o.slot.label}` }))}
            />
          </section>

          <section className="space-y-3">
            <h2 className={h2}>Invite a speaker</h2>
            <p className="text-sm text-muted-foreground">They’ll be able to see the calendar, take open dates at any masjid, and add their topics and speeches. We’ll let the organizers know.</p>
            <InviteSpeakerForm key={current.id} masjid={current.id} />
          </section>
        </>
      )}

      <section className="space-y-3">
        <h2 className={h2}>Confirmed dates</h2>
        {settled.length === 0 ? (
          <p className="text-sm text-muted-foreground">No confirmed dates yet.</p>
        ) : (
          <ul className="divide-y rounded-xl border bg-card text-sm">
            {settled.map((t) => (
              <li key={t.id} className="p-3">
                <p className="font-medium">{when(t)}</p>
                <p className="text-muted-foreground">
                  {t.speaker ?? "Speaker to be announced"} · {t.title}
                  {t.outside && " · booked by your masjid"}
                </p>
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-muted-foreground">Something wrong here? Tell the organizers and they’ll change it.</p>
      </section>
    </div>
  );
}
