# Handoff

## 0.3.0: talk directions, released 2026-12-11

**Released as 0.3.0** from `feat/talk-directions` (base `3bcfe10`); merging to `main` deploys production. Pull request #10, merge `32bcbbc`.

**Live result (checked 2026-12-11, after the merge):**
- `/version.json`: `dpl_51qwhgJWPUNrjwYsh7ENFFY8hrY4` (0.2.1) before; `dpl_9jsQWeEe6m9sV47Z9eTeyGDCQ3Qm` after the merge; `dpl_7RPVyNpjnXD48z33jDJJGRy5jToy` after `update-live.mjs`'s own extra deployment.
- `node e2e/update-live.mjs` passed. A signed-out visit to a talk URL answers 307 to `/login`.
- REL-4 and REL-5 pass.
- GitHub Actions did not run; only the two Vercel checks exist, and both passed. QA round 5 and the local release gate were the gate.
- Release gate: `test:ics` 175/176. SEC-7 (lockfile identical to `origin/main`) fails on the version bump's two lines, which REL-3 exempts. The same thing happened in 0.2.0. Requirements: `docs/build/requirements.md`. Plan: `docs/plans/2026-12-10-talk-directions.md`.

### Built
- A "Directions" link under Where on the talk page. Only one source file changed: `src/app/talks/[id]/page.tsx`.
  - URL built from the masjid's trimmed street and city: `https://maps.apple.com/directions?destination=<street, city>`, encoded once with `encodeURIComponent`; city dropped if empty (`page.tsx:31-35`).
  - No street (no masjid, empty or whitespace-only) means no link (`page.tsx:33-35`, `:65`).
  - Plain `<a>`, `rel="noreferrer"`, same tab, at least 44 px tall and wide, underlined, focus outline (`page.tsx:65-75`).
- No migration, no new env vars, no new dependencies, nothing stored.
- Tests: `e2e/talk-directions.mjs` (new, browser, Chromium and WebKit, 4 profiles). It reads `TALK_DIRECTIONS_URL`, `TALK_DIRECTIONS_BASE_URL`, `TALK_DIRECTIONS_RELAY_PORT`, `TALK_DIRECTIONS_LOG`, `TALK_DIRECTIONS_BASE_LOG`, `TALK_DIRECTIONS_BUILD`, `TALK_DIRECTIONS_BASE_BUILD` (`:39-44`, `:490-491`); run it with `npm run test:directions` (14 checks; builds candidate and base).

### Decisions
- Owner decision 1: no Android physical-device check.
- Owner decision 2: one Apple Maps link on every platform; no device detection, no Google Maps.
- Owner decision 3 (test-plan amendment, `docs/test-plan/AMENDMENTS.md`): WebKit tests check the link URL and that click/Enter activate it, because macOS hands `maps.apple.com` links to the Maps app. Chromium also checks the navigation. The real handoff is MAN-1.

### Checked (QA rounds 4 and 5, `docs/build/qa-report.md`)
- PASS 18, FAIL 0, NOT RUN 3, NEEDS DEVICE 1, of 22, in both rounds. Round 5 re-ran the plan with the committed `npm run test:directions` (14/14). Security review: PASS, no findings (`docs/build/security-report.md`).
- `typecheck`, `lint`, `npm test` (34), `test:update` (10/10), `test:ics` (176/176) passed in QA.
- Non-blocking, already on base: the sign-in page's mobile Lighthouse LCP is over 2500 ms (4811 ms here, 4223 ms on base). Not caused by this change.
- Pre-existing, left alone: the displayed address line still joins the untrimmed saved values.

### Open items (the owner's)
1. **MAN-1, iPhone.** iOS 18.4+, Safari, the live site, a test sign-in. Open a talk at `350 5th Ave, New York`, tap Directions once: Maps opens in directions mode with the destination filled. Repeat where Maps is unavailable: Apple Maps website, same destination. Steps: `docs/test-plan/manual-device.md`.
2. **A11Y-2, screen reader.** VoiceOver says "Directions, link"; check 200% zoom and reduced motion (`docs/test-plan/accessibility.md`).
3. Not checked on the live site: the talk page itself (needs sign-in), so the live Directions link was not seen.

### Next action
Owner: run MAN-1 and A11Y-2 on the live site and report.

---

## Earlier: 0.2.0 release ("Add to calendar") (written 2026-12-10)

The sections below are from the 0.2.0 release and were not re-checked in this build. `CHANGELOG.md` shows 0.2.1 (dependency fix) was released after it; the "next session" prompt below predates that. Its MAN-1 to MAN-3 are device checks for Add to calendar, not for Directions.

This file ships inside the release PR, so it was written before the merge. The live-check results are posted as a comment on that PR.

## Where it stands
- **Release**: 0.2.0, branch `feat/add-talk-to-calendar`, squash-merged to `main`; merging deploys production through Vercel's Git integration. Before it, production served build `dpl_Hks6B2A8w8ABra8wW9Dd9xatZRNj` (0.1.0).
- **Live**: https://masjid-calendar.vercel.app. Check `/version.json`: its build should differ from the one above.
- **Built**: "Add to calendar" button on a confirmed talk's page, serving `/talks/[id]/event.ics` (sign-in session, `404 Talk not found.` for anything not deliverable). No migration, no new env vars. `CHANGELOG.md` starts with this release.

## Checked
- `npm run typecheck`, `npm run lint`: clean. `npm test`: 34/34.
- `npm run test:update` (WebKit freshness, run on port 4720 because 3039 is held by another app): 10/10.
- `npm run test:ics`: 175 of 176 checks on the first run. The 1 failure was SEC-7 (lockfile identical), caused by the version bump; after reverting the lockfile bump, SEC-7 reran 3/3. QA's earlier round also passed all 25 automated plan IDs.
- REL-3: version 0.2.0, CHANGELOG dated entry, 0 files changed in `supabase/migrations/`, the 4 Vercel env names unchanged, `.env` and `.env.local` git-ignored.
- **Not run**: `npm run test:tour` in this session (QA ran it on the same code). GitHub CI: see the PR; GitHub may not have started it (billing).
- **Not checked**: the three device checks below.

## External blockers
All three need the owner's devices or sign-ins. Source of truth: the 0.2.0 test plan, now at `docs/archive/2026-12-10-add-talk-to-calendar/test-plan/manual-device.md` (the live `docs/test-plan/` is for Directions). Use files downloaded from the live site, not the localhost ones in the archived `qa-files/` (`T-JUL.ics`, `T-JAN.ics`, `T-SPECIAL.ics`, made-up data). Create a calendar named `QA test` first (Apple, on iCloud; and Google), import only into it, and delete it at the end. Note the calendar and subscription counts before starting.

Expected times (New York / Los Angeles): T-JUL Thu 15 Jul 2027 7:00-8:30 PM / 4:00-5:30 PM; T-JAN Thu 14 Jan 2027 same times; T-SPECIAL Thu 21 Jan 2027 same times.
T-SPECIAL title: `Tafsir of Surat al-Kahf; verses 1–10, part 2, with Q&A, notes, and discussion — دروس من سورة الكهف — عبد الله بن يوسف`; location `Masjid Al-Huda; East Campus, 45 Oak Ave, Suite 2, Riverton`; notes lines `Line one`, `Line two; with, punctuation`, `Backslash \ here`, `Arabic: بسم الله الرحمن الرحيم`. No visible `\n`, `\,` or `\;`, no boxes or `?` for Arabic.

1. **MAN-1 iPhone (Add to calendar)**, blocked by device test. iPhone on New York time, Calendar Time Zone Override off, Safari signed in to the live site.
   Do: open a real confirmed upcoming talk, tap `Add to calendar`; the system sheet must list exactly 1 event titled `<talk title> — <speaker full name>` with the page's date and times; Cancel leaves Safari on the talk page. A cancelled talk (if any) has no button. AirDrop the 3 files, add each to `QA test`, open each. Then Settings, General, Date & Time, turn off Set Automatically, choose Los Angeles, check the 3 events, set back to automatic.
   Expect: New York and Los Angeles times above; calendar count unchanged; `QA test` has exactly 3 events.
   Then the next session checks: owner's report of pass or the failing step.
2. **MAN-2 Mac**, blocked by device test and sign-in. Mac on New York time; Calendar, Settings, Advanced: "Turn on time zone support" off; signed in on the live site in Safari and Chrome (Safari: Settings, Advanced, "Press Tab to highlight each item").
   Do: in each browser open a real confirmed talk (note its id for item 4); exactly 1 `Add to calendar` control; click it, and Tab to it and press Enter; each saves 1 `.ics` and the tab stays on the talk page. Open one file in TextEdit and compare with the page. In Chrome DevTools, Network: the file's `Cache-Control` contains `no-store` and it carries every security header the talk page has. Paste the file address into a private window: sign-in page, no download. Double-click the 3 QA files into `QA test`; check New York times; then set the Mac to Los Angeles, recheck, set back to automatic.
3. **MAN-3 Google Calendar**, blocked by sign-in. Primary time zone Eastern Time - New York.
   Do: Settings, Import & export, Import each of the 3 files into `QA test`; open each event; compare My calendars and Other calendars counts.
   Expect: 1 event imported per file, New York times, T-SPECIAL text exactly as above, `QA test` has exactly 3 events.
4. **REL-4 step 4 with a real talk** (optional, needs a talk id from MAN-2): `node e2e/talk-ics-live.mjs <talk-id>` should land on the sign-in page with no download.

## Known and left
- Fixed in 0.2.1 (`chore/deps-advisories`, PR #9, 2026-12-10): `cross-spawn` 7.0.6 → 7.1.2 and `minimatch` 10.2.6 → 11.0.12 (via typescript-eslint and shadcn 4.24.1), and the `package-lock.json` root version is synced to 0.2.0. `osv-scanner scan source -r .` reports 0 vulnerabilities on that branch.

## The one next action
Owner: run MAN-1 to MAN-3 above and tell the next session which passed.

## Next session prompt
```text
Work in a fresh worktree from origin/main of masjid-calendar. Read HANDOFF.md and CLAUDE.md first. 0.2.0 ("Add to calendar") is live. I ran the device checks: MAN-1 <passed / failed at step …>, MAN-2 <passed / failed at step …>, MAN-3 <passed / failed at step …>. For each failure, reproduce against https://masjid-calendar.vercel.app and fix it in a branch. If all passed, delete this section's blockers and move on to updating cross-spawn and minimatch.
```
