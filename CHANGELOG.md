# Changelog

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow semver.

## [Unreleased]

### Added
- Talks and weekly times can follow Maghrib: at the prayer, or 5 to 30 minutes after it starts. The time is worked out for each date from sunset at that masjid, plus its minutes between the adhan and the prayer (10 unless changed on the masjid's page). `npm run test:maghrib` (19 checks). Needs `20261226060000_maghrib_times.sql` before the merge.

### Changed
- Anyone who signs in gets in: they give their name once and are a speaker. Organizers are emailed, see a notice on the Schedule, and can match the person to a profile that was here already. It can be turned off on People. Needs `20261226050000_open_sign_in.sql` before the merge.
- People is its own tab. Every person has one role menu, their masjids, and Remove.
- The roles are called Speaker, Admin (was Organizer) and Owner (was Admin). "My account" is "Admin view" for admins.
- `npm run test:join` (44 checks).
- One app link for everyone. A masjid's people sign in with the address on their masjid's list and see only their own masjid (`/my-masjid`): confirm, say they have someone, fill a date, see open dates, or invite a speaker. The private link per masjid is gone; old ones lead to the sign-in.
- Settings has People in place of Organizers: everyone who can sign in, what they are here, and one form to invite a speaker, a masjid leader or an organizer. Adding someone sends them the app link.
- Needs `20261226030000_one_app_link.sql` before the merge and `20261226040000_retire_masjid_links.sql` after the new version is live.
- The organizer side has four places instead of thirteen: Schedule, Speakers, Masjids and Settings.
- Schedule puts talks and open dates in one list. Tapping one opens it beside the list (a sheet on a phone): book a free speaker in one tap, change or swap, cancel or put back, record the masjid's yes. It shows who is free, and why the others aren't.
- Double-bookings and repeated topics are marked on the talk itself, and gathered under "Worth a look".
- A speaker's page holds their free times, masjids, topics and contact details. A masjid's page holds its weekly times, people and address.
- Topics, series, the topic log, Islamic dates and organizers moved into Settings.
- Old addresses (`/admin/talks`, `/admin/availability`, `/admin/slots`, `/admin/confirmations`) lead to the new pages. No migration.

### Added
- Admins get an email when a speaker with a talk coming up has no email saved, repeated weekly while it is missing. It has a link to add the address and a private link the speaker can register from.
- `npm run test:register` (25 checks). Needs migration `20261226020000_missing_emails.sql`, applied before the merge.
- `npm run test:organizer` (48 checks).
- Speakers fill open dates themselves: "I'll take it" gives the date to the first speaker who presses it, and the masjid confirms.
- Speakers choose the masjids they'll speak at and are emailed when one of them needs someone; they can mark dates they're away.
- Speakers can ask for a date that isn't open. Organizers approve it, suggest another, or say no, from the dashboard.
- "I'll be there" and "I can't make it" on a speaker's own talks. A date given back opens again and the organizers hear why.
- Speeches: add a PDF, Word or text file (or pasted text) to a talk. Others can reuse it unless it is kept private.
- The first page is now "All talks": everything coming up, past talks, open dates, and a "My talks" filter.
- A masjid is emailed a week ahead about dates that still have no speaker.
- Speakers edit their own profile. Organizers get a Settings page for the new emails.
- `npm run test:speakers` (55 checks). Needs migration `20261226010000_speakers_in_charge.sql`, applied before the merge.
- A new booking is on hold until the masjid's own contact confirms it. The contact answers from a private link, without an account: confirm, or say who they already have, which closes the date.
- The masjid can also mark dates it filled itself, so nobody books them here.
- Each masjid has its own list of people who get its booking news, and who among them can confirm. Admins and the speaker get it too; a masjid with nobody listed tells every organizer.
- Emails when someone is booked, confirmed or not available, with two reminders and then a "please call". Optional: off until `RESEND_API_KEY`, `EMAIL_FROM` and `CRON_SECRET` are set.
- Calendar invitations by email: a confirmed talk goes on the calendars of its speaker and the masjid's people, and later changes or a cancellation update it there.
- Reminder emails the day before and an hour before each confirmed talk.
- Organizers: "Waiting for the masjid" on the dashboard and a Confirmations page with each masjid's people and link.
- `npm run test:confirm` (70 checks).

### Changed
- Moving a confirmed talk to another date or masjid asks the masjid again.

### Fixed
- Filling an open slot now warns when that masjid already has another talk at that time. It only checked the speaker.

Needs migration `20261225230000_masjid_confirmation.sql`, applied before the merge. Talks already confirmed stay confirmed.

## [0.3.0] - 2026-12-11

### Added
- "Directions" link under Where on a talk's page. It opens Apple Maps directions to the masjid's street address (and city, if saved). The link is the same on every phone and browser; it opens the Maps app when the device hands it over, and Apple Maps on the web otherwise.
- It shows only when the masjid has a street address, on confirmed and cancelled talks. A city alone does not show it.
- Nothing is sent to Apple until the link is tapped, and then only the address. No migration, no new environment variables, no new dependencies.
- `npm run test:directions` (browser proof of the link, 14 checks).

## [0.2.1] - 2026-12-10

### Security
- Updated `cross-spawn` to 7.1.2 and `minimatch` to 11.0.12 (dev and CLI tooling, through eslint, typescript-eslint and shadcn). Clears GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f, GHSA-c859-jr93-m5j4 and GHSA-g3hv-75wg-m249. `osv-scanner` now reports 0.

### Fixed
- `package-lock.json` now carries the same version as `package.json`.

## [0.2.0] - 2026-12-10

### Added
- "Add to calendar" button on a confirmed talk's page. It downloads a one-event `.ics` file that Apple Calendar and Google Calendar import at the right time (`/talks/[id]/event.ics`).
- The file uses the visitor's sign-in. Signed-out visitors, ended sessions and talks the visitor may not read all get `404 Talk not found.` or the sign-in page, never the talk.
- `npm run test:ics` (browser proof), `node e2e/talk-ics-release.mjs` and `node e2e/talk-ics-live.mjs <talk-id>` (after deploy), and unit tests in `src/lib/talk-ics.test.ts`.

### Changed
- The subscribable feed and the talk file now share `talkToIcal()`, so both say the same thing about a talk.
- The site header reserves its real height while it streams, so the page no longer jumps.
- The `X-Powered-By` header is off.

No database migration and no new environment variables.

## [0.1.0] - 2026-11-15

First releases: schedule, speakers, topics, iCal feed, sign-in only access, onboarding tour.
