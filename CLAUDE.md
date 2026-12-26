@AGENTS.md

# Masjid Calendar

Community schedule for several masjids: who speaks, where, when, and on what topic,
plus upcoming Islamic dates (Ramadan, Ashura, Eids…). **Private:** nothing is visible
without signing in, and only invited organizers and speakers linked to a profile may
read. Organizers edit; speakers manage their availability and topics; a masjid's own people
see and answer for their masjid only.

## Stack
- Next.js 16.4 (App Router, **Cache Components on**, Partial Prefetching) + Tailwind 4 + shadcn (base-ui "base-nova" style)
- Supabase (Postgres + Auth magic link) via `@supabase/ssr`. Deploy: Vercel.
- Port **3038**. `./start.sh` starts local Supabase (if `.env.local` points at it) and `next dev`.

## Deployment
- **Live:** https://masjid-calendar.vercel.app (Vercel project `masjid-calendar`, team brightwaveai-7821's projects). Connected to GitHub: **merging to `main` deploys production** and each PR gets a preview. So apply a PR's migration to the shared database *before* merging it (migrations here must stay compatible with the code already live). `vercel deploy --prod` still works for a manual deploy.
- **Database:** Supabase project `brriajiqqbzyqjkxtotq` ("Personal Projects"), **shared with other apps**. Everything lives in schema `masjid_calendar`; never create objects in `public` (it already has unrelated `speakers`, `series`, `topics` tables and an `on_auth_user_created` trigger). The migration appends `masjid_calendar` to `pgrst.db_schemas` and must never overwrite that list.
- **Applying migrations to the shared project:** `supabase db push` refuses (the remote history has other apps' versions). Dry-run in a transaction with `rollback`, then apply with `supabase db query --linked -f` inside `begin/commit`, then `supabase migration repair --linked --status applied <version>`.
- **Auth URLs are project-wide:** leave Site URL alone (other apps use it); only add `https://masjid-calendar.vercel.app/auth/callback` to Redirect URLs.
- Vercel env: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_TIME_ZONE=America/New_York`, `NEXT_PUBLIC_SITE_NAME`. The service role key is not on Vercel; only `scripts/invite.mjs` uses it, locally.
- After each deploy: `node e2e/update-live.mjs` (WebKit; makes one extra production deployment).

## Layout
- `supabase/migrations/` — schema `masjid_calendar`, RLS, grants, Islamic observances. `supabase/seed.sql` — demo data for local only.
- `src/lib/hijri.ts` — Umm al-Qura via `Intl` (`islamic-umalqura`), no dependency. `observancesBetween()` applies organizer offsets.
- `src/lib/recurrence.ts` — recurring slots expanded on the fly; filling one creates an `events` row with `slot_id` + `slot_date`.
- `src/lib/time.ts` — calendar dates are `YYYY-MM-DD` strings in `NEXT_PUBLIC_TIME_ZONE`; `zonedToUtc()` handles DST.
- `src/lib/ical.ts` + `src/app/api/ical` — subscribable feed (`?masjid=`, `?speaker=`, `?only=holidays`). Requires `?token=`: each person's private feed token from `/subscribe` (`my_feed_token()` / `reset_feed_token()`), sent to the database as the `x-feed-token` header; it works only while its owner may view.
- `/talks/[id]/event.ics` — one confirmed talk as an `.ics` download (the "Add to calendar" button on the talk page). It uses the sign-in session, not a feed token: `src/proxy.ts` sends signed-out visitors to `/login` (with no return address, on purpose) and the talk is read as the visitor, so the database's read rules decide. The route also asks Supabase `getUser()`, because the proxy only checks the token's signature and an ended session would otherwise keep working until the token expires. Anything that cannot be delivered answers `404 Talk not found.` `talkToIcal()` in `src/lib/ical.ts` is shared with the feed, so file and feed say the same thing. Times are written in UTC (no VTIMEZONE).
- `src/lib/entities.ts` — field + zod config driving the generic organizer forms (`/admin/[entity]`). Talks and Islamic dates have their own screens.
- **Organizer side** has four places: Schedule (`/admin`), Speakers, Masjids, Settings (which leads to people, topics, series, topic log, Islamic dates). `src/lib/schedule.ts` loads talks + open dates and finds overlaps and repeated topics; `src/app/admin/schedule/panel.tsx` is the side panel, opened by the address (`?talk=<id>`, or `?slot=<id>&date=<day>`, plus `&change=1`). `src/lib/candidates.ts` decides who is free and why the others aren't. Weekly times (`recurring_slots`) are edited from their masjid's page. Moved addresses are in `next.config.ts` redirects.
- `src/app/admin/actions.ts` — all writes (Server Actions), each calls `requireOrganizer()`; RLS enforces it again in the DB.
- **Speakers sign in too.** A speaker profile is linked to a sign-in by its email (`claim_speaker()`, run at `/auth/callback` and on `/me`); changing that email unlinks it. `/me` = their talks (topic choice through the `choose_talk_topic()` RPC; new titles join `topics`, matched case-insensitively), open dates and requests; `/me/details` = masjids, dates away, availability, profile; `/speeches` = stored speeches and their running topic list. `speaker_availability` is private (organizers + that speaker only).
- `src/lib/topics.ts` — topic similarity + `findTopicRepeats()`: different speakers, same masjid, ≤14 days apart, same topic id or similar title. Shown on the schedule, `/admin/topic-log`, the talk form, and `/me` (speakers only see others' confirmed talks). `src/lib/availability.ts` matches availability to open dates.

- **Onboarding tour:** `src/lib/tour.ts` holds the steps per role (organizer / speaker); `src/components/tour.tsx` runs them, mounted from the root layout for invited viewers only. Each step highlights an element marked `data-tour="<target>"` on its `path`, going there first. It starts by itself once per role per device (localStorage `masjid-calendar:tour:<role>:<version>`; bump the version to show a changed tour again), only on `/`, `/admin` or `/me`. `/guide` explains every screen and has "Take the tour". **Renaming or removing an element with `data-tour` breaks its step** — run `npm run test:tour`.

## Asking the masjid (bookings wait for a yes)
- **A new booking is `held`** until the masjid's own contact confirms it, because masjids also book speakers outside the app. `held` blocks the date (it counts in overlaps and fills its slot) but gets no `.ics` and stays out of the feed. Moving a confirmed talk to another date or masjid makes it `held` again.
- **Triggers on `events` do the asking** (`on_talk_change()`): they open a `booking_requests` row and queue emails in `outbox`. Any code that writes `status = 'held'` gets this for free; don't queue mail from the app.
- **`/my-masjid`** is where a masjid's people answer. They sign in at the same app link as everyone; the address on `masjid_people` is their access (role `leader` in `viewerRole()`), checked on every call by `my_masjids()` / `may_confirm()`, so removing them ends it at once. They are **not** viewers: `can_view()` is false for them, no table opens to them, and everything goes through `masjid_page()`, `masjid_answer()`, `masjid_add_booking()` and `masjid_invite_speaker()`. `ViewerGate` sends them to `/my-masjid` from any other page (it reads `x-path`, set by `src/proxy.ts`). Only those with `confirms` may answer. "We already have someone" turns the same event into the masjid's booking (`outside_speaker`, no `speaker_id`).
- **The app link** is the site's address, the same for everyone. `send_app_link()` (organizers) and `masjid_invite_speaker()` queue the `app_link` email. `/admin/people` lists everyone who can sign in (`src/lib/people.ts`).
- **Who gets the mail** is per masjid: `masjid_people` (readable by organizers only; not on `masjids`, which speakers can read). `confirms` people get the question with the link, any one answer settles it; the rest only hear the news. `tell_people()` adds admins and the speaker, and falls back to every organizer when nobody is listed. Their mail links only to `/my-masjid`, the one page they can open.
- **Calendar invitations** (`invites`, `sync_invites()`): the speaker and the masjid's people get a confirmed talk as an emailed iCalendar invitation; admins only if they are on that masjid's list. A deferred trigger compares the talk with what each guest was last sent and queues a REQUEST or CANCEL with the next `SEQUENCE`, attached to news already going out in the same change when there is some. Don't queue invitations from the app. The file is built by `buildInvitation()` in `src/lib/ical.ts`. Nothing is recorded until `notify_config` has a row, and talks confirmed before then are invited when they next change. Answers (Yes/No) are not read: there is no mailbox behind `EMAIL_FROM`.
- **Talk reminders** are our own emails, a day and an hour before (`queue_talk_reminders()`, `/api/cron/upcoming` every five minutes, which needs Vercel Pro), because Google Calendar ignores a sender's reminder times: reminders belong to each guest.
- **Speakers without an email** get nothing, so `queue_missing_emails()` (five-minute job, daytime only) sends admins one list of those with a talk coming up: when someone new is on it, and again weekly. It carries each speaker's private `/register/<token>` link (`speaker_links`): the page opens signed out (`src/proxy.ts`, `ViewerGate`), and there the speaker signs in and `register_speaker()` puts that verified address on the profile. A link works only while the profile has no email.
- **Email is optional.** `src/lib/notify/send.ts` drains the outbox after each change and every five minutes. Unanswered questions are handled daily (`vercel.json` → `/api/cron/reminders`): two reminders, then organizers are told to call. It needs `RESEND_API_KEY`, `EMAIL_FROM` (an address at `1maktabah.org`, the domain set up in Resend), `CRON_SECRET` on Vercel (production only), and the secret's hash in the database: `insert into masjid_calendar.notify_config (secret_sha256) values (encode(sha256(convert_to('<CRON_SECRET>', 'UTF8')), 'hex')) on conflict (id) do update set secret_sha256 = excluded.secret_sha256;`. Without them organizers copy the app link and pass it on. Mail older than two days is never sent.

## Speakers fill dates themselves
- **Open dates** come from the database: `open_dates()` (weekly times nobody has, plus talks without a speaker). Its `slot_on()` repeats the rules of `slotMatches()` in `src/lib/recurrence.ts`: **change both together** (`test:speakers` compares them). It uses the zone in `settings.time_zone`, which must equal `NEXT_PUBLIC_TIME_ZONE`.
- **First come, first served:** `take_open_date()` locks the masjid and the speaker, looks again, then writes a `held` event (a confirmed talk that lost its speaker stays confirmed). `release_talk()` gives one back. Requests (`date_requests`) change only through `request_date()`, `answer_date_request()` and `settle_date_request()`. The app calls these RPCs (`src/app/me/speaking-actions.ts`) and never writes those tables itself.
- **Emails:** `queue_open_dates()` (five-minute job, daytime only) sends one email per speaker for dates new to them at their chosen masjids; `queue_open_week()` (daily) tells a masjid about dates still open a week ahead. `open_date_notices` and `masjid_open_notices` remember who was told; a date that reopens is news again. Organizers switch both at `/admin/settings`.
- **Speeches** live in the database (`speeches`, `speech_files`, 4 MB each), not Storage, because the project is shared. Uploads go to `/speeches/upload` and are always served as downloads. `shared = false` limits a speech to its speaker and organizers.
- `speakingReady()` hides all of this when the migration isn't there yet, so a preview still works.

## Who can see what (sign-in only)
- **The database is the real gate.** Every read policy is `using ((select masjid_calendar.can_view()))`: an organizer, an *active* speaker linked to the sign-in, or a valid feed token. `speakers_public` filters itself (it runs as owner). A new table needs the same read policy — never `using (true)`, and never a plain grant to `anon` without RLS.
- `src/proxy.ts` sends signed-out visitors to `/login` from every page except `/login`, `/auth/*`, `/register/<token>`, `/version.json`, `/api/ical` and `/api/cron/*` (checks its own secret). `src/components/viewer-gate.tsx` (root layout) shows "This calendar is private" to signed-in people who weren't invited — anyone can create an account by typing an email, so "signed in" alone means nothing.
- `src/lib/data.ts` reads as the signed-in visitor by default (`publicClient()` only with a feed token). Any server component that loads data must `await connection()` first.
- `e2e/update.mjs` signs in as a local test organizer (`e2e-organizer@masjid.test`, made with the local service role key); `e2e/update-live.mjs` runs signed out on the sign-in page.

## Rules learned the hard way
- **Every Server Component that reads the clock must `await connection()` first** (Cache Components). `todayInZone()`/`Date.now()` before it fails the prerender. Use `requestTime()` instead of `Date.now()` in server components (lint purity rule).
- **Components using `usePathname`/`useSearchParams` must sit inside `<Suspense>`.**
- **Don't write Supabase cookies outside sign-in/sign-out.** `createClient()` defaults to read-only cookies; `src/proxy.ts` refreshes the session on every `/admin` request. A Server Action that sets cookies makes Next re-render inside the action, which threw `InvariantError: ... does not match either cookies or mutableCookies` in Next 16.4 dev. Only `/login` action, `/auth/callback` and `signOut` pass `{ writeCookies: true }`.
- **Supabase no longer grants table privileges by default** — new tables need explicit `grant` statements (see the end of `0001_init.sql`), or every query fails with 42501.
- **Use `z.guid()` not `z.string().uuid()`** — zod 4's uuid() rejects non-RFC variant digits (the seed IDs).

## Always fresh on a phone (Workspace Principle 7)
No service worker, no offline copy. The build name (`VERCEL_DEPLOYMENT_ID`, else commit SHA, else `BUILD_ID`) is baked in as `NEXT_PUBLIC_BUILD`, exposed in `<meta name="app-build">` and served uncached at `/version.json`. `src/components/keep-current.tsx` checks on coming to the front and reloads once, never while a form has edits. Proof: `npm run test:update` (WebKit, iPhone profile, 10 checks). Live proof: `node e2e/update-live.mjs` (passed 2026-11-15, again after the speaker-availability and onboarding-tour releases).

## Commands
- `npm test` — unit tests (Hijri, recurrence, DST, iCal)
- `npm run test:update` — WebKit freshness proof (rebuilds `.next`, serves on 3039)
- `npm run test:ics` — "Add to calendar" proof (builds the app, serves it on 4713, loads the test plan's talks into the *local* database and removes them again; ~10 minutes). Unit part: `npm test` (`src/lib/talk-ics.test.ts`). Release checks: `node e2e/talk-ics-release.mjs`; after deploy: `node e2e/talk-ics-live.mjs <talk-id>`.
- `npm run test:directions` — "Directions" proof, 14 checks (builds this checkout on 4931 and a temporary worktree of `origin/main` on 4935, relay on 4937; override with `TALK_DIRECTIONS_PORT`, `_BASE_PORT`, `_RELAY_PORT`, `TALK_DIRECTIONS_BASE_REF`; uses the *local* Supabase from `.env.local`, removes its fixtures and the temp worktree; a few minutes)
- `npm run test:confirm` — masjid confirmation and app link proof, 113 checks (after `npm run build`; serves on 4951, stand-in email service on 4952, *local* Supabase, removes its fixtures; `CHROMIUM_PATH` to use an installed browser; under a minute)
- `npm run test:speakers` — speakers' side proof, 55 checks (after `npm run build`; serves on 4961, stand-in email service on 4962, *local* Supabase, removes its fixtures; `CHROMIUM_PATH` to use an installed browser; under a minute)
- `npm run test:register` — missing-email notice and speaker registration, 25 checks (after `npm run build`; serves on 4981, stand-in email service on 4982; otherwise as `test:confirm`, and not at the same time as it or `test:speakers`)
- `npm run test:organizer` — organizer side proof, 48 checks (after `npm run build`; serves on 4971, *local* Supabase, removes its fixtures; `CHROMIUM_PATH` to use an installed browser; under a minute). Do not run `test:confirm` and `test:speakers` at the same time: they share one mail secret. Start `test:organizer` a few seconds apart from either: they sign in as the same organizer.
- `npm run test:tour -- [url]` — WebKit tour proof, organizer + speaker, iPhone + desktop, against a running dev server (default http://localhost:3038)
- `npm run invite -- someone@example.com [admin]` — invite an organizer (needs `SUPABASE_SERVICE_ROLE_KEY`)
- Local mail (magic links): Mailpit at http://127.0.0.1:55424

For current work in progress, read HANDOFF.md if it exists.
