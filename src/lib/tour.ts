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
export const tourSeenKey = (role: TourRole) => `masjid-calendar:tour:${role}:v2`;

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
      title: "Welcome, admin",
      body: "This calendar keeps every masjid’s talks in one place: who speaks, where, when, and on what. Here’s a one-minute look at what you can do.",
    },
    {
      target: "schedule-list",
      path: "/admin",
      title: "Your schedule",
      body: "Talks and dates that still need a speaker, together, for the next four weeks. Tap one and everything about it opens beside the list: book someone, change them, or see who has confirmed.",
    },
    {
      target: "schedule-filters",
      path: "/admin",
      title: "What needs you",
      body: "See only the dates without a speaker, or the ones waiting for a masjid. Worth a look appears when two talks overlap or a topic repeats.",
    },
    {
      target: "schedule-talk",
      path: "/admin",
      title: "Add a talk",
      body: "For a one-off khutbah, lecture or class. Weekly times appear on the schedule by themselves.",
    },
    {
      target: "admin-nav",
      path: "/admin",
      title: "Everything else",
      body: "Speakers has contact details and free times. Masjids has weekly times and the people who confirm. People shows who can sign in, and who’s new. Topics, Islamic dates and emails are in Settings.",
    },
    ...sharedSteps,
    {
      target: "help",
      title: "Come back any time",
      body: "The guide explains every screen, and you can take this tour again from there. Admin view brings you back to your schedule.",
    },
    {
      title: "You’re all set",
      body: "JazakAllahu khairan for organizing. Start with the schedule: it always shows which dates need you.",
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
      body: "The first speaker to press “I’ll take it” gets the date, and the masjid confirms. Want a different day? Ask the admins for it here.",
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
