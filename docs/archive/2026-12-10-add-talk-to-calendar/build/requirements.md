# Requirements: add a talk to my calendar

Written 2026-12-10 by product-planner from the owner-approved checklist.

## Owner decisions (2026-12-10)

1. Confirmed talks only, past and upcoming. Cancelled and draft talks show no control, and their file address answers "not found".
2. The control sits directly under the talk title (mockup option A, chosen at Checkpoint 1). On phone widths (under 640 px) it is at least 44 px tall.
3. No new dependency of any kind, including test-only ones.
4. Release as 0.2.0 and start a CHANGELOG.
5. Signing in from a file address does not return the person to the file automatically; after signing in they open the talk and use the control again. No redirect target is taken from the address.
6. When the file cannot be delivered (talk cancelled meanwhile, access removed), the browser shows the plain reply `Talk not found.`. No extra UI. An expired or missing session is treated as signed out (R2.1): the sign-in page, no file, no talk details.
7. If the database or sign-in service is unavailable, either the sign-in page or a "not found" answer is acceptable, provided no talk details or internal error details are shown.
8. A talk's title and end time are always present (required by the data rules), and the end is always after the start.
9. Low-priority defaults: on local and preview builds the notes may carry any web address that opens the same talk page; an address or city of only spaces counts as blank; `/version.json` shows the build id, not the version number.

## Summary

A signed-in organizer or speaker can tap "Add to calendar" on a talk's page and get a file with that one talk, which Apple Calendar and Google Calendar import at the right time. Nothing new is stored and nobody new can see anything.

- **Platforms:** web only. Checked in Safari on iPhone, Safari and Chrome on a Mac, Apple Calendar (iPhone and Mac) and Google Calendar on the web.
- **Users:** invited organizers, and active speakers whose profile is linked to their sign-in (the same people who can open a talk page today).

## Requirements

### R1. "Add to calendar" on a talk page — must
Traces to checklist item 1.
As an organizer or speaker, I want to add a talk I'm looking at to my own calendar, so that I don't have to type it in.

- **R1.1** On the page of a confirmed talk (upcoming or past), a signed-in organizer and a signed-in active speaker each see exactly 1 control whose visible text is exactly `Add to calendar`.
- **R1.2** Activating the control by click, tap, or keyboard (Tab to it, then Enter) on desktop Safari and desktop Chrome delivers exactly 1 file whose name ends in `.ics`, and the talk page stays open in that tab.
- **R1.3** On iPhone Safari, tapping the control shows the system screen that offers to add the event to Calendar, listing exactly 1 event (device check).
- **R1.4** On the page of a cancelled talk, the control is not shown (0 instances).
- **R1.5** The file contains exactly 1 event, and that event has:
  - title `<talk title> — <speaker full name>`, or the talk title alone when the speaker is "To be announced";
  - location: masjid name, address and city joined by `, `, leaving out any that are blank;
  - notes that contain, each on its own line and only when present: the topic title, `Part of <series title>`, the talk's notes, and the full web address of the talk page;
  - start and end equal to the times on the talk page (see R3).
- **R1.6** The file's title, location and notes are the same as the same talk's entry in the person's subscribed calendar feed (`/subscribe`).

Accessibility: the control meets WCAG 2.2 AA (accessible name `Add to calendar`, reachable and operable by keyboard, visible focus, target size 2.5.8, contrast 1.4.3 / 1.4.11).

### R2. Sign-in and the talk page's visibility rules — must
Traces to checklist item 2.
As the owner, I want the file to follow exactly the talk page's rules, so that the calendar stays private.

- **R2.1** A signed-out visitor who opens a talk's file address gets no file and no talk details; they land on the sign-in page. After signing in as an invited person, they receive the file.
- **R2.2** A signed-in person who is neither an organizer nor an active linked speaker gets a "not found" answer (HTTP 404) with no talk details, for every talk.
- **R2.3** An organizer or active linked speaker who is removed or deactivated gets HTTP 404 on their next request for any talk's file, without signing out.
- **R2.4** A draft talk's file address answers HTTP 404 for everyone, organizers included (the talk page also shows "not found" for drafts).
- **R2.5** A cancelled talk's file address answers HTTP 404.
- **R2.6** A file address with an id that does not exist, or that is not a valid id, answers HTTP 404.
- **R2.7** The file address contains the talk's id and nothing else that identifies the person: no feed token, email or other secret.
- **R2.8** The file response tells browsers and shared caches not to store it (a tester sees `no-store` in its cache header).

Security: OWASP Top 10:2025 A01 Broken Access Control (deny by default, enforced on the server by the same database rules as the talk page) and A10 Mishandling of Exceptional Conditions (any failure to load the talk answers 404 with no internal details).

### R3. Imports correctly into Apple Calendar and Google Calendar — must
Traces to checklist item 3.
As an organizer or speaker, I want the imported event at the right time wherever my calendar is set, so that I show up on time.

- **R3.1** Imported into Apple Calendar on a device set to the app's time zone (America/New_York), the event's start and end equal the talk page's times, for a talk in daylight-saving time (e.g. July) and one in standard time (e.g. January).
- **R3.2** Imported on a device set to America/Los_Angeles, the same two talks show 3 hours earlier than the talk page (the page always shows New York time).
- **R3.3** Imported into Google Calendar on the web (Settings → Import, account time zone America/New_York), the same two talks show the talk page's start and end.
- **R3.4** Importing creates 1 event in the calendar the person chooses and does not create a new calendar or a subscription.
- **R3.5** A title, location or notes containing commas, semicolons, line breaks, Arabic text or more than 75 characters imports with that text unchanged.

## Non-functional

- **Security:** OWASP Top 10:2025 A01 and A10 as in R2. No new secrets, keys or environment variables.
- **Accessibility:** WCAG 2.2 AA for the new control.
- **Performance:** no target set; the file is one event.
- **Offline:** none. The app has no offline mode and this adds none.
- **Data retention:** nothing new is stored. No database change (owner constraint: no migration).
- **Setup:** no new accounts, sign-ins, installs or settings (owner constraint).

## Out of scope

- Google Calendar web link (deferred by the owner).
- Adding a whole series in one go (deferred by the owner).
- Reminders/alerts inside the file (deferred by the owner).
- Outlook-specific checks: not on the checklist. The file is a standard calendar file, so Outlook likely imports it too (unverified, not tested).
- Updating an already-imported event when a talk later changes: a downloaded file is a one-time copy; the subscribed feed is the way to stay current.
- Buttons on talk lists, the calendar grid or masjid/speaker pages: the checklist names the talk page only.
