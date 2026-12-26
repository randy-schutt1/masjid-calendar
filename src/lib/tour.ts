// The first-visit tour: one per role. Each step points at an element marked
// `data-tour="<target>"` on the page at `path` (the tour goes there first).
// A step without a target, or whose target isn't on screen, shows as a centred card.

export type TourRole = "organizer" | "speaker";

export type TourStep = {
  title: string;
  body: string;
  /** `data-tour` value of the element to highlight. */
  target?: string;
  /** Pathname the step lives on. Omitted: wherever the visitor is. */
  path?: string;
};

/** Bump the version to show a changed tour again to people who saw the old one. */
export const tourSeenKey = (role: TourRole) => `masjid-calendar:tour:${role}:${role === "speaker" ? "v2" : "v1"}`;

/** Event that starts the tour from anywhere (the guide's "Take the tour" button). */
export const START_TOUR_EVENT = "masjid-calendar:start-tour";

/** Pages where the tour may start by itself; elsewhere a visitor may be mid-way through a form. */
export const AUTO_START_PATHS = ["/", "/admin", "/me"];

const sharedSteps: TourStep[] = [
  {
    target: "filters",
    path: "/",
    title: "The shared schedule",
    body: "Everyone invited sees this: every talk across our masjids, and the dates that still need a speaker. Narrow it by masjid, speaker, topic or type, or look back at past talks.",
  },
  {
    target: "main-nav",
    path: "/",
    title: "Other ways to look",
    body: "Switch to a month calendar, browse by masjid, open stored speeches, or see the Islamic dates coming up.",
  },
  {
    target: "subscribe",
    path: "/",
    title: "Put it in your own calendar",
    body: "Subscribe to your private feed once, and new talks appear in Apple Calendar, Google Calendar or Outlook by themselves.",
  },
];

export const TOURS: Record<TourRole, TourStep[]> = {
  organizer: [
    {
      title: "Welcome, organizer",
      body: "This calendar keeps every masjid’s talks in one place: who speaks, where, when, and on what. Here’s a one-minute look at what you can do.",
    },
    {
      target: "dashboard-stats",
      path: "/admin",
      title: "What needs attention",
      body: "Your dashboard looks four weeks ahead and counts open slots, talks without a speaker, double-bookings, and topics two speakers are covering close together. Gold cards need a look.",
    },
    {
      target: "schedule-talk",
      path: "/admin",
      title: "Schedule a talk",
      body: "Add a khutbah, lecture or class here. Keep it as a draft until it’s settled: drafts stay off the shared schedule.",
    },
    {
      target: "open-slots",
      path: "/admin",
      title: "Fill the open slots",
      body: "Recurring slots, like a weekly halaqa, wait here until someone is booked. Speakers who said they’re free at that time are listed — pick a name to book them.",
    },
    {
      target: "admin-nav",
      path: "/admin",
      title: "Everything you manage",
      body: "Masjids, speakers, series, topics and recurring slots live here. Put a speaker’s email on their profile and they can sign in to share their availability. Islamic dates lets you shift a date once the moon is sighted.",
    },
    ...sharedSteps,
    {
      target: "help",
      title: "Come back any time",
      body: "The guide explains every screen, and you can take this tour again from there. My account brings you back to your dashboard.",
    },
    {
      title: "You’re all set",
      body: "JazakAllahu khairan for organizing. Start with the dashboard: it always shows what to do next.",
    },
  ],
  speaker: [
    {
      title: "Welcome",
      body: "This calendar keeps every masjid’s talks in one place: who speaks, where, when, and on what. Here’s a one-minute look at what you can do as a speaker.",
    },
    {
      target: "my-talks",
      path: "/me",
      title: "Your talks",
      body: "Say you’ll be there, or give the date back if you can’t make it. Pick a topic and add your speech. If another speaker has a similar topic at the same masjid within two weeks, you’ll see a note.",
    },
    {
      target: "open-dates",
      path: "/me",
      title: "Take a date that needs a speaker",
      body: "The first speaker to press “I’ll take it” gets the date, and the masjid confirms. Want a different day? Ask the organizers for it here.",
    },
    {
      target: "my-masjids",
      path: "/me/details",
      title: "Where you’ll speak",
      body: "Tick the masjids you’re willing to speak at, and you’ll get an email when one of them needs someone. Add the days you’re away here too, so you aren’t asked.",
    },
    {
      target: "my-topics",
      path: "/speeches",
      title: "Speeches and topics",
      body: "Every topic you’ve covered is listed here, along with your speeches and the ones other speakers share for you to reuse.",
    },
    ...sharedSteps,
    {
      target: "help",
      title: "Come back any time",
      body: "My account brings you back to your page. The guide explains every screen, and you can take this tour again from there.",
    },
    {
      title: "You’re all set",
      body: "JazakAllahu khairan. Start by choosing your masjids under My details.",
    },
  ],
};
