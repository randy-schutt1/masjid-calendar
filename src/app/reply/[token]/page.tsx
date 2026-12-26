import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { publicClient } from "@/lib/data";
import { openOccurrences, type RecurringSlot } from "@/lib/recurrence";
import { addDays, dateInZone, formatDate, formatTime, todayInZone } from "@/lib/time";
import { OwnBookingForm, WaitingBooking } from "./reply-forms";

// The address is the key, so it must not travel to other sites.
export const metadata: Metadata = { title: "Confirm bookings", referrer: "no-referrer" };

type Page = {
  masjid: string;
  talks: { id: string; title: string; starts_at: string; ends_at: string; status: "held" | "confirmed"; speaker: string | null; outside: boolean }[];
  slots: RecurringSlot[];
  reserved: { slot_id: string; slot_date: string }[];
};

export default function ReplyPage({ params }: PageProps<"/reply/[token]">) {
  return (
    <Suspense fallback={<ListSkeleton rows={3} />}>
      <Reply params={params} />
    </Suspense>
  );
}

const when = (t: { starts_at: string; ends_at: string }) =>
  `${formatDate(dateInZone(new Date(t.starts_at)))}, ${formatTime(t.starts_at)} – ${formatTime(t.ends_at)}`;

async function Reply({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  await connection();
  const { data, error } = await publicClient().rpc("reply_page", { p_token: token });
  if (error) throw new Error(`Could not load the bookings: ${error.message}`);
  const page = data as Page | null;
  if (!page) {
    return (
      <div className="mx-auto mt-6 max-w-md rounded-2xl border bg-card p-6 text-center">
        <h1 className="font-heading text-2xl font-semibold">This link no longer works</h1>
        <p className="mt-2 text-muted-foreground">Ask the calendar’s organizers to send you a new one.</p>
      </div>
    );
  }
  const waiting = page.talks.filter((t) => t.status === "held");
  const settled = page.talks.filter((t) => t.status === "confirmed");
  const today = todayInZone();
  const open = openOccurrences(page.slots, page.reserved, addDays(today, 1), addDays(today, 90));
  return (
    <div className="mx-auto max-w-2xl space-y-10">
      <PageHeader title={page.masjid} subtitle="Confirm who is speaking at your masjid. You don’t need an account; keep this link to yourself." />

      <section className="space-y-3">
        <h2 className="font-heading text-xl font-semibold">Waiting for your answer</h2>
        {waiting.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nothing is waiting for you.</p>
        ) : (
          <ul className="space-y-3">
            {waiting.map((t) => (
              <WaitingBooking key={t.id + t.starts_at} token={token} id={t.id} startsAt={t.starts_at} when={when(t)} speaker={t.speaker ?? "Speaker to be announced"} title={t.title} />
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-heading text-xl font-semibold">Booked someone yourselves?</h2>
        <p className="text-sm text-muted-foreground">Add them here so nobody else is booked for that date.</p>
        <OwnBookingForm
          token={token}
          minDate={today}
          open={open.map((o) => ({ value: `${o.slot.id}|${o.date}`, label: `${formatDate(o.date, { weekday: "short", month: "short", day: "numeric" })}, ${formatTime(o.startsAt)} · ${o.slot.label}` }))}
        />
      </section>

      <section className="space-y-3">
        <h2 className="font-heading text-xl font-semibold">Confirmed dates</h2>
        {settled.length === 0 ? (
          <p className="text-sm text-muted-foreground">No confirmed dates yet.</p>
        ) : (
          <ul className="divide-y rounded-xl border bg-card text-sm">
            {settled.map((t) => (
              <li key={t.id} className="p-3">
                <p className="font-medium">{when(t)}</p>
                <p className="text-muted-foreground">
                  {t.speaker ?? "Speaker to be announced"} · {t.title}
                  {t.outside && " · added by you"}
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
