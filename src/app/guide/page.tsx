import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ListSkeleton, PageHeader } from "@/components/page-header";
import { StartTourButton } from "@/components/tour";
import { getMyMasjids, viewerRole } from "@/lib/auth";

export const metadata = { title: "Guide" };

type Item = { title: string; href?: string; body: React.ReactNode };

const EVERYONE: Item[] = [
  { title: "All talks", href: "/", body: "Every talk across every masjid, coming up or past, and the dates that still need a speaker, with the next Islamic date on top. Use the filters to narrow it by masjid, speaker, topic or type." },
  { title: "Calendar", href: "/calendar", body: "The same talks as a month you can page through." },
  { title: "Masjids, Speakers, Series", href: "/masjids", body: "Browse by place, by person, or by a run of talks on one subject. Each page lists what’s coming up." },
  { title: "Speeches", href: "/speeches", body: "Speeches our speakers have stored, to download or reuse. A speaker can keep one private; then only they and the admins can open it." },
  { title: "Islamic dates", href: "/holidays", body: "Ramadan, the Eids, Ashura and more, from the Umm al-Qura calendar. Admins confirm each date once the moon is sighted." },
  { title: "Add to your calendar", href: "/subscribe", body: "Subscribe once to your private feed — everything, Islamic dates only, or one masjid — and new talks appear in Apple Calendar, Google Calendar or Outlook by themselves. The link is yours alone; don’t share it." },
];

const SPEAKERS: Item[] = [
  { title: "My talks", href: "/me", body: "Your bookings. Say you’ll be there, or give the date back if you can’t make it: the admins are told and the date opens for another speaker." },
  { title: "Speakers needed", body: "Dates with no speaker at the masjids you chose. The first to press “I’ll take it” gets the date, and the masjid then confirms it. For any other day, ask the admins: they approve it, suggest another date, or say no." },
  { title: "My details", href: "/me/details", body: "The masjids you’re willing to speak at, the days you’re away, the times that suit you, and your profile. You get an email when one of your masjids needs a speaker; you can turn that off here." },
  { title: "Your speeches", body: "Add your speech to a talk as a PDF, Word or text file, or paste it. Other speakers can reuse it unless you untick that." },
  { title: "Choosing topics", body: "Each talk you’re booked for has a topic picker. Choose an existing topic or type a new one. If another speaker has a similar topic at the same masjid within two weeks, you’ll see a note so you can pick something else." },
  { title: "Your topic history", body: "Everything you’ve chosen is listed with where and when, so you can see what you’ve already covered." },
];

const LEADERS: Item[] = [
  { title: "Your masjid", href: "/my-masjid", body: "Every date at your masjid: who is confirmed, what is waiting, and which dates still need a speaker. You get the same news by email, and confirmed talks go on your calendar." },
  { title: "Answering", body: "When someone would like to speak, press Confirm, or We already have someone and give their name. If you don’t see those buttons, someone else at your masjid confirms; the admins can change that." },
  { title: "Booked someone yourselves?", body: "Add them and the date, and nobody else is booked for it." },
  { title: "Invite a speaker", body: "Add their name and email, and they’re sent the app link. They can then take open dates." },
];

const ORGANIZERS: Item[] = [
  { title: "Schedule", href: "/admin", body: "Talks and dates that still need a speaker, in one list for the next four weeks, or month by month. Tap one to open it: book a speaker who is free then, change or swap the speaker, cancel, or see who has confirmed. On a computer you can also drag speakers and talks around the month." },
  { title: "When a masjid confirms", href: "/admin/masjids", body: "A new booking is on hold until the masjid says yes. On the masjid’s page, list the people who should get its news and tick who can confirm. They get the same app link as everyone, sign in with the email you added, and see only their own masjid. There they confirm, say they already have someone, mark dates they filled themselves, or invite a speaker. If they told you by phone, open the talk and press They said yes. A confirmed talk goes on the calendars of its speaker and the masjid’s people by email, and they are reminded the day before and an hour before." },
  { title: "Speakers asking for dates", href: "/admin", body: "A speaker can ask for a date that isn’t open. Approve it, suggest another date, or say no, at the top of the schedule. An approved date is on hold until the masjid confirms." },
  { title: "Speakers", href: "/admin/speakers", body: "Each speaker’s contact details, free times, masjids and topics on one page. Put their email there and they can sign in with it. Changing the email unlinks the old sign-in." },
  { title: "Masjids and weekly times", href: "/admin/masjids", body: "Each masjid’s people, address and weekly times, like a Friday khutbah. A weekly time or a talk can follow Maghrib: its time then changes with sunset at that masjid. A weekly time shows on the schedule as needing a speaker until someone is booked for that date, or the masjid fills it itself." },
  { title: "People", href: "/admin/people", body: "Anyone who signs in with the app link comes in as a speaker, and shows here as new. Tell the calendar if they were already on it under another profile. To make someone an admin, pick it in the menu under their name. Admins run the schedule; an owner also picks the admins." },
  { title: "Settings", href: "/admin/settings", body: "Topics, series and the topic log. Islamic dates, which you can move by a day or two once the moon is sighted. The emails about open dates, and how early they go out." },
];

export default function GuidePage() {
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="How the calendar works"
        subtitle="Who speaks, where, when, and on what — across our masjids. Sign in with your email to see it."
        actions={<Suspense><TourButton /></Suspense>}
      />
      <Suspense fallback={<ListSkeleton rows={3} />}>
        <Sections />
      </Suspense>
    </div>
  );
}

/** There is no tour for a masjid’s people: they have one page. */
async function TourButton() {
  await connection();
  return (await viewerRole()) === "leader" ? null : <StartTourButton />;
}

async function Sections() {
  await connection();
  const [role, masjids] = await Promise.all([viewerRole(), getMyMasjids()]);
  return (
    <div className="space-y-10">
      {role === "organizer" && <Section title="For admins" items={ORGANIZERS} />}
      {role === "speaker" && <Section title="For speakers" items={SPEAKERS} />}
      {masjids.length > 0 && <Section title="For your masjid" items={LEADERS} />}
      {role !== "leader" && <Section title="For everyone" items={EVERYONE} />}
      {role === "organizer" && (
        <Section
          title="What speakers see"
          intro="Useful when you invite a speaker and they have questions."
          items={SPEAKERS.map(({ title, body }) => ({ title, body }))}
        />
      )}
      <p className="text-sm text-muted-foreground">
        Someone new? Send them this site’s address. They sign in with their email, give their name, and they’re in.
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
