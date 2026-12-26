import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { StartTourButton } from "@/components/tour";
import { viewerRole } from "@/lib/auth";

export const metadata = { title: "Guide" };

type Item = { title: string; href?: string; body: React.ReactNode };

const EVERYONE: Item[] = [
  { title: "All talks", href: "/", body: "Every talk across every masjid, coming up or past, and the dates that still need a speaker, with the next Islamic date on top. Use the filters to narrow it by masjid, speaker, topic or type." },
  { title: "Calendar", href: "/calendar", body: "The same talks as a month you can page through." },
  { title: "Masjids, Speakers, Series", href: "/masjids", body: "Browse by place, by person, or by a run of talks on one subject. Each page lists what’s coming up." },
  { title: "Speeches", href: "/speeches", body: "Speeches our speakers have stored, to download or reuse. A speaker can keep one private; then only they and the organizers can open it." },
  { title: "Islamic dates", href: "/holidays", body: "Ramadan, the Eids, Ashura and more, from the Umm al-Qura calendar. Organizers confirm each date once the moon is sighted." },
  { title: "Add to your calendar", href: "/subscribe", body: "Subscribe once to your private feed — everything, Islamic dates only, or one masjid — and new talks appear in Apple Calendar, Google Calendar or Outlook by themselves. The link is yours alone; don’t share it." },
];

const SPEAKERS: Item[] = [
  { title: "My talks", href: "/me", body: "Your bookings. Say you’ll be there, or give the date back if you can’t make it: the organizers are told and the date opens for another speaker." },
  { title: "Speakers needed", body: "Dates with no speaker at the masjids you chose. The first to press “I’ll take it” gets the date, and the masjid then confirms it. For any other day, ask the organizers: they approve it, suggest another date, or say no." },
  { title: "My details", href: "/me/details", body: "The masjids you’re willing to speak at, the days you’re away, the times that suit you, and your profile. You get an email when one of your masjids needs a speaker; you can turn that off here." },
  { title: "Your speeches", body: "Add your speech to a talk as a PDF, Word or text file, or paste it. Other speakers can reuse it unless you untick that." },
  { title: "Choosing topics", body: "Each talk you’re booked for has a topic picker. Choose an existing topic or type a new one. If another speaker has a similar topic at the same masjid within two weeks, you’ll see a note so you can pick something else." },
  { title: "Your topic history", body: "Everything you’ve chosen is listed with where and when, so you can see what you’ve already covered." },
];

const ORGANIZERS: Item[] = [
  { title: "Dashboard", href: "/admin", body: "Four weeks ahead: open slots, talks without a speaker, double-bookings and repeated topics. Gold cards need a look. Under each open slot are the speakers who said they’re free then — pick one to book them." },
  { title: "Schedule", href: "/admin/talks", body: "Every talk. Use Schedule a talk to add one; keep it as a draft until it’s settled — drafts stay off the shared schedule and speakers’ topic notes." },
  { title: "Confirmations", href: "/admin/confirmations", body: "A new booking is on hold until the masjid says yes. List the people at each masjid who should get its news, and tick who can confirm. Or copy their private link and text it to them. From that link, without signing in, they confirm, say they already have someone, or mark dates they filled themselves. If they told you by phone, confirm it from the dashboard. A confirmed talk goes on the calendars of its speaker and the masjid’s people by email, and they are reminded the day before and an hour before." },
  { title: "Speakers asking for dates", href: "/admin", body: "A speaker can ask for a date that isn’t open. Approve it, suggest another date, or say no, from the dashboard. An approved date is on hold until the masjid confirms." },
  { title: "Settings", href: "/admin/settings", body: "Speakers are emailed when a date at one of their masjids needs someone, and masjids when a date is close and still open. Turn either off, or change how early they go out." },
  { title: "Recurring slots", href: "/admin/slots", body: "Regular times, like a Friday khutbah or a weekly halaqa. They show as open on the dashboard until a speaker is booked for that date, or the masjid fills it itself." },
  { title: "Masjids, Series, Topics", href: "/admin/masjids", body: "The lists the schedule is built from. A masjid’s color marks its talks everywhere." },
  { title: "Speakers", href: "/admin/speakers", body: "Put a speaker’s email on their profile and they can sign in with it to share availability and choose topics. Changing the email unlinks the old sign-in." },
  { title: "Availability and Topic log", href: "/admin/availability", body: "Every speaker’s availability in one place, and every topic given at each masjid, so you can spot repeats before they happen." },
  { title: "Islamic dates", href: "/admin/islamic-dates", body: "Shift a date a day or two when the moon sighting your community follows is announced, then mark it confirmed." },
];

export default function GuidePage() {
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="How the calendar works"
        subtitle="Who speaks, where, when, and on what — across our masjids. Only invited organizers and speakers can see it."
        actions={<StartTourButton />}
      />
      <Suspense fallback={<ListSkeleton rows={3} />}>
        <Sections />
      </Suspense>
    </div>
  );
}

async function Sections() {
  await connection();
  const role = await viewerRole();
  return (
    <div className="space-y-10">
      {role === "organizer" && <Section title="For organizers" items={ORGANIZERS} />}
      {role === "speaker" && <Section title="For speakers" items={SPEAKERS} />}
      <Section title="For everyone" items={EVERYONE} />
      {role === "organizer" && (
        <Section
          title="What speakers see"
          intro="Useful when you invite a speaker and they have questions."
          items={SPEAKERS.map(({ title, body }) => ({ title, body }))}
        />
      )}
      <p className="text-sm text-muted-foreground">
        Someone can’t see the calendar? They need an invitation: organizers are invited by an admin from Organizers, and speakers by putting their email on their speaker profile.
      </p>
    </div>
  );
}

function Section({ title, intro, items }: { title: string; intro?: string; items: Item[] }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-heading text-2xl font-semibold">{title}</h2>
        {intro && <p className="text-sm text-muted-foreground">{intro}</p>}
      </div>
      <dl className="divide-y rounded-xl border bg-card">
        {items.map((i) => (
          <div key={i.title} className="p-4">
            <dt className="font-medium">
              {i.href ? (
                <Link href={i.href} className="text-primary hover:underline">
                  {i.title}
                </Link>
              ) : (
                i.title
              )}
            </dt>
            <dd className="mt-1 text-sm leading-relaxed text-muted-foreground">{i.body}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
