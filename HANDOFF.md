# Handoff

Written 2026-12-10, at the release of 0.2.0 ("Add to calendar" on a talk). This file ships inside the release PR, so it was written before the merge. The live-check results are posted as a comment on that PR.

## Where it stands
- **Release**: 0.2.0, branch `feat/add-talk-to-calendar`, squash-merged to `main`; merging deploys production through Vercel's Git integration. Before it, production served build `dpl_Hks6B2A8w8ABra8wW9Dd9xatZRNj` (0.1.0).
- **Live**: https://masjid-calendar.vercel.app. Check `/version.json`: its build should differ from the one above.
- **Built**: "Add to calendar" button on a confirmed talk's page, serving `/talks/[id]/event.ics` (sign-in session, `404 Talk not found.` for anything not deliverable). No migration, no new env vars. `CHANGELOG.md` starts with this release.
- `package-lock.json` still says 0.1.0 on purpose: the locked test SEC-7 requires it identical to `origin/main`. Next release that is allowed to touch the lockfile can fix the root version.

## Checked
- `npm run typecheck`, `npm run lint`: clean. `npm test`: 34/34.
- `npm run test:update` (WebKit freshness, run on port 4720 because 3039 is held by another app): 10/10.
- `npm run test:ics`: 175 of 176 checks on the first run. The 1 failure was SEC-7 (lockfile identical), caused by the version bump; after reverting the lockfile bump, SEC-7 reran 3/3. QA's earlier round also passed all 25 automated plan IDs.
- REL-3: version 0.2.0, CHANGELOG dated entry, 0 files changed in `supabase/migrations/`, the 4 Vercel env names unchanged, `.env` and `.env.local` git-ignored.
- **Not run**: `npm run test:tour` in this session (QA ran it on the same code). GitHub CI: see the PR; GitHub may not have started it (billing).
- **Not checked**: the three device checks below.

## External blockers
All three need the owner's devices or sign-ins. Source of truth: `docs/test-plan/manual-device.md`. Use files downloaded from the live site, not the localhost ones in `docs/build/qa-files/` (`T-JUL.ics`, `T-JAN.ics`, `T-SPECIAL.ics`, made-up data). Create a calendar named `QA test` first (Apple, on iCloud; and Google), import only into it, and delete it at the end. Note the calendar and subscription counts before starting.

Expected times (New York / Los Angeles): T-JUL Thu 15 Jul 2027 7:00-8:30 PM / 4:00-5:30 PM; T-JAN Thu 14 Jan 2027 same times; T-SPECIAL Thu 21 Jan 2027 same times.
T-SPECIAL title: `Tafsir of Surat al-Kahf; verses 1–10, part 2, with Q&A, notes, and discussion — دروس من سورة الكهف — عبد الله بن يوسف`; location `Masjid Al-Huda; East Campus, 45 Oak Ave, Suite 2, Riverton`; notes lines `Line one`, `Line two; with, punctuation`, `Backslash \ here`, `Arabic: بسم الله الرحمن الرحيم`. No visible `\n`, `\,` or `\;`, no boxes or `?` for Arabic.

1. **MAN-1 iPhone**, blocked by device test. iPhone on New York time, Calendar Time Zone Override off, Safari signed in to the live site.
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
- `osv-scanner` reports `cross-spawn` 7.0.6 and `minimatch` 10.2.6. Both were already on `main` (dev tooling) and are not from this release. Follow-up: update them in their own change. Report: `docs/build/scans/osv.json`.
- `package-lock.json` root version is 0.1.0 (see above).

## The one next action
Owner: run MAN-1 to MAN-3 above and tell the next session which passed.

## Next session prompt
```text
Work in a fresh worktree from origin/main of masjid-calendar. Read HANDOFF.md and CLAUDE.md first. 0.2.0 ("Add to calendar") is live. I ran the device checks: MAN-1 <passed / failed at step …>, MAN-2 <passed / failed at step …>, MAN-3 <passed / failed at step …>. For each failure, reproduce against https://masjid-calendar.vercel.app and fix it in a branch. If all passed, delete this section's blockers and move on to updating cross-spawn and minimatch.
```
