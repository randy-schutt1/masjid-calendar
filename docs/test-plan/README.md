# Test plan: add a talk to my calendar (release 0.2.0)

Written on 2026-12-10 by qa-planner, using only `docs/build/requirements.md`, `CLAUDE.md` and `AGENTS.md`. It was written before any code existed and doesn't describe how the feature is built. The builders are held to it.

Revised the same day after the owner's review at Checkpoint 1:
- The owner's answers (decisions 2 and 5–9) are applied.
- The plan was cut from 115 to 30 tests by merging overlapping tests into single tests with several expected values.

No open questions: all are answered in [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md).

## Scope

**In scope:**
- R1: the `Add to calendar` control and the file's content.
- R2: sign-in and visibility rules.
- R3: imports into Apple Calendar and Google Calendar.
- The non-functional constraints.
- The owner decisions of 2026-12-10.

**Out of scope** (per the requirements): a Google Calendar web link, whole series, reminders, Outlook, updating events already imported, and controls anywhere other than the talk page.

## Platforms

- **Desktop:** automated runs use the Chromium and WebKit engines of the repo's existing browser test runner (the one behind `npm run test:update`). Real Safari and Chrome are checked live in MAN-2.
- **iPhone:** Safari and Apple Calendar are checked in MAN-1.
- **Calendars:** Apple Calendar on the iPhone (MAN-1) and on the Mac (MAN-2), and Google Calendar on the web (MAN-3).

## Constraints on the tests themselves

- **No new dependency of any kind, including test-only ones** (decision 3). Automated tests use the unit runner behind `npm test` or the existing browser test runner. Nothing is added to `package.json` or the lockfile (SEC-7).
- **Test data lives only in the local database.** Never create it in the shared Supabase project. Live checks use real talks that the owner picks.
- **Tests don't depend on order.** A test that changes data uses its own person or talk from the lists below and restores it afterwards.

## How the plan is run

1. **P-LOCAL:**
   - `git fetch` and work from current `origin/main` in this worktree.
   - Check that port 3038 is free.
   - Run `./start.sh` from this worktree.
   - Load the test data below into the local database.
   - Magic links arrive in Mailpit (http://127.0.0.1:55424).
2. **P-PROD-LOCAL:** as P-LOCAL, but serve a production build (`next build`, then `next start`) on a free port.
3. Run the tests in this order: unit (`npm test`), integration (HTTP with a test person's cookies), then e2e.
4. Run the security scan: `~/.claude/skills/build/bin/security-scan.sh <repo> <repo>/docs/build/scans`. A scanner that didn't run is NOT RUN, never PASS.
5. After the merge and deploy, run REL-4, then hand MAN-1 to MAN-3 to the owner (listed in HANDOFF under External blockers).

"File address" means the web address that delivers one talk's calendar file. Tests find it from the control on the talk page and never assume a path.

## Priorities

- **P0:** blocks release.
- **P1:** must pass, or the owner waives it in writing with a reason.
- **P2:** reported, but doesn't block. This revision has none.

## ID scheme and naming rule

| Prefix | File |
|---|---|
| `AC-R<n>-<m>` | acceptance.md |
| `ED-<n>` | edge-cases.md |
| `SEC-<n>` | security.md |
| `A11Y-<n>` | accessibility.md |
| `PERF-<n>` | performance.md |
| `REL-<n>` | release-checks.md |
| `MAN-<n>` | manual-device.md |

**Naming rule for builders:** every automated test's name starts with its plan ID, for example `AC-R1-1 who sees the control, and where`. That lets QA find each one by searching for the ID. A plan ID may be split across several automated tests (for example, one per engine or per step). Each of those tests starts with the same ID.

## Test data (local database only)

All times are America/New_York, as the talk page shows them.

**People** (magic link sign-in through Mailpit):

| Key | Email | Role at the start of each test |
|---|---|---|
| O | `e2e-organizer@masjid.test` | Invited organizer (the existing local test organizer) |
| O-REVOKE | `qa-organizer-revoke@masjid.test` | Invited organizer, used only by AC-R2-3 |
| S | `qa-speaker-yusuf@masjid.test` | Active speaker, linked to "Yusuf Ahmed" |
| S2 | `qa-speaker-maryam@masjid.test` | Active speaker, linked to "Maryam Siddiqui" |
| S-DEACT | `qa-speaker-deact@masjid.test` | Active speaker, linked to "Bilal Rahman" (AC-R2-3, ED-1) |
| S-UNLINK | `qa-speaker-unlink@masjid.test` | Active speaker, linked to "Hamza Ali" (AC-R2-3) |
| U | `qa-uninvited@masjid.test` | Signed in, not invited, not linked |

**Masjids:**

| Key | Name | Address | City |
|---|---|---|---|
| M1 | `Masjid Al-Noor` | `123 Main St` | `Springfield` |
| M2 | `Masjid Minimal` | (blank) | (blank) |
| M3 | `Masjid Al-Falah` | three spaces | `Riverton` |
| M4 | `Masjid Al-Huda; East Campus` | `45 Oak Ave, Suite 2` | `Riverton` |

**Talks** (confirmed unless the times column says otherwise). The id suffixes are appended to `7a1c0000-0000-4000-8000-`.

| Key | Id suffix | Title | Speaker | Masjid | Topic | Series | Talk notes | Start – end (New York) |
|---|---|---|---|---|---|---|---|---|
| T-JUL | `000000000001` | `Patience in Hardship` | Yusuf Ahmed | M1 | `Sabr` | `Ramadan Nights` | `Bring a notebook` | 2027-07-15 19:00 – 20:30 |
| T-JAN | `000000000002` | `Gratitude in Daily Life` | Maryam Siddiqui | M1 | `Shukr` | none | none | 2027-01-14 19:00 – 20:30 |
| T-PAST | `000000000003` | `Seerah Review` | Yusuf Ahmed | M1 | none | none | none | 2026-11-05 18:30 – 19:30 (past) |
| T-TBA | `000000000004` | `Open Q&A` | To be announced | M1 | none | none | none | 2027-02-04 19:00 – 20:00 |
| T-MIN | `000000000005` | `Short Reminder` | Maryam Siddiqui | M2 | none | none | none | 2027-02-11 19:00 – 19:30 |
| T-SPECIAL | `000000000006` | `Tafsir of Surat al-Kahf; verses 1–10, part 2, with Q&A, notes, and discussion — دروس من سورة الكهف` | `عبد الله بن يوسف` | M4 | `Reflections; trials, and patience` | `Kahf, Fridays` | 4 lines: `Line one` / `Line two; with, punctuation` / `Backslash \ here` / `Arabic: بسم الله الرحمن الرحيم` | 2027-01-21 19:00 – 20:30 |
| T-CANCEL | `000000000007` | `Cancelled Talk` | Yusuf Ahmed | M1 | none | none | none | 2027-03-04 19:00 – 20:00, **cancelled** |
| T-DRAFT | `000000000008` | `Draft Talk` | Yusuf Ahmed | M1 | none | none | none | 2027-03-11 19:00 – 20:00, **draft** |
| T-LATE | `000000000009` | `Night Prayer Talk` | Yusuf Ahmed | M1 | none | none | none | 2027-01-14 23:30 – 2027-01-15 00:30 |
| T-DSTSTART | `00000000000a` | `Spring Forward Talk` | Yusuf Ahmed | M1 | none | none | none | 2027-03-14 19:00 – 20:00 (first EDT day) |
| T-DSTEND | `00000000000b` | `Fall Back Talk` | Yusuf Ahmed | M1 | none | none | none | 2027-11-07 19:00 – 20:00 (first EST day) |
| T-SERIES | `00000000000c` | `Series Session` | Maryam Siddiqui | M3 | none | `Ramadan Nights` | none | 2027-02-18 19:00 – 20:00 |
| T-INJECT | `00000000000d` | `Evil"; filename="x.html` + CR LF + `Set-Cookie: qa=1` | Yusuf Ahmed | M1 | none | none | `Hello` CRLF `END:VEVENT` CRLF `BEGIN:VEVENT` CRLF `SUMMARY:Injected` CRLF `END:VEVENT` CRLF `ATTACH:https://evil.example/x` | 2027-02-25 19:00 – 20:00 |
| T-LONG | `00000000000f` | `Long title ` repeated to exactly 300 characters | Yusuf Ahmed | M1 | none | none | none | 2027-04-08 19:00 – 20:00 |
| T-SLASH | `000000000010` | `Q&A: Fiqh / Usul \ "Basics"` | Yusuf Ahmed | M1 | none | none | none | 2027-04-15 19:00 – 20:00 |

**Expected instants** (worked out from the New York times):

| Talk | Start (UTC) | End (UTC) | Los Angeles |
|---|---|---|---|
| T-JUL | 2027-07-15 23:00 | 2027-07-16 00:30 | 07-15 16:00 – 17:30 |
| T-JAN | 2027-01-15 00:00 | 2027-01-15 01:30 | 01-14 16:00 – 17:30 |
| T-PAST | 2026-11-05 23:30 | 2026-11-06 00:30 | 11-05 15:30 – 16:30 |
| T-LATE | 2027-01-15 04:30 | 2027-01-15 05:30 | 01-14 20:30 – 21:30 |
| T-DSTSTART | 2027-03-14 23:00 | 2027-03-15 00:00 | 03-14 16:00 – 17:00 |
| T-DSTEND | 2027-11-08 00:00 | 2027-11-08 01:00 | 11-07 16:00 – 17:00 |
| T-SPECIAL | 2027-01-22 00:00 | 2027-01-22 01:30 | 01-21 16:00 – 17:30 |

**Reading the file:**
1. Unfold: remove each CR LF that is followed by one space or tab, together with that space or tab.
2. Unescape TEXT values: `\\` → `\`, `\;` → `;`, `\,` → `,`, `\n` or `\N` → a line break (RFC 5545 §3.1 and §3.3.11).

In the tests, "title" means SUMMARY, "location" means LOCATION and "notes" means DESCRIPTION. Start and end are resolved to instants:
- A value ending in `Z` is UTC.
- A value with a TZID is resolved through the file's VTIMEZONE.

## Traceability matrix

The NF and D IDs were assigned by qa-planner. The requirements file doesn't number them. "Decision n" refers to the owner decisions in the requirements.

| Requirement | Acceptance | Failure or edge |
|---|---|---|
| R1.1 one control for organizer and speaker | AC-R1-1, MAN-2 | AC-R1-1 (U and cancelled: 0) |
| R1.2 1 file, page stays (click, tap, keyboard) | AC-R1-2, MAN-2 | AC-R1-2 (pointer cancel), ED-1, SEC-3 (file names) |
| R1.3 iPhone add-to-Calendar screen, 1 event | MAN-1 | MAN-1 step 2 (cancelled talk) |
| R1.4 no control on a cancelled talk | AC-R1-1 | ED-1 step 1 |
| R1.5 title, location, notes, times | AC-R1-3, AC-R1-4, AC-R1-5 | AC-R1-3 (blank parts, TBA), SEC-2 |
| R1.6 same text as the feed | AC-R1-4 | AC-R1-4 (T-MIN and T-SPECIAL edge values) |
| R1 accessibility, decision 2 | AC-R1-1, AC-R1-2, A11Y-1 | A11Y-2, PERF-1 |
| R2.1 signed out → sign-in page, then the file; decision 5 | AC-R2-1 | AC-R2-1 (injected return target, old cookie), AC-R2-2, ED-1 step 3, REL-4 |
| R2.2 uninvited → 404 | AC-R2-2 | AC-R2-2 (feed token) |
| R2.3 removed or deactivated → 404 at once | AC-R2-3 | ED-1 step 2 |
| R2.4 draft → 404 for everyone | AC-R2-2 | AC-R2-2 |
| R2.5 cancelled → 404 | AC-R2-2 | ED-1 step 1 |
| R2.6 unknown or malformed id → 404 | AC-R2-4 | AC-R2-4 (hostile ids), REL-4 |
| R2.7 address identifies only the talk | AC-R1-2 | AC-R1-4 (no personal data in the file) |
| R2.8 `no-store` | AC-R1-4 | SEC-1 (shared cache), MAN-2 |
| R2 security (A01, A10); decisions 6 and 7 | AC-R2-2, AC-R2-3 | SEC-1, SEC-4 |
| R3.1 Apple Calendar in New York, DST and standard time | AC-R1-5, AC-R3-1, MAN-1, MAN-2 | AC-R3-1 (DST start and end, midnight) |
| R3.2 Los Angeles 3 hours earlier | AC-R3-1, MAN-1, MAN-2 | AC-R1-5 (viewer time zones) |
| R3.3 Google Calendar | MAN-3 | AC-R3-1 (no floating times) |
| R3.4 1 event, no new calendar or subscription | MAN-1, MAN-2, MAN-3 | AC-R1-4 (not `webcal`) |
| R3.5 special characters, Arabic, more than 75 characters | AC-R3-2, MAN-1 to MAN-3 | SEC-2 |
| NF1 security | SEC-1 to SEC-8 | |
| NF3 performance (no target) | PERF-1 (lab proxy) | |
| NF4 offline: none added; NF5 nothing stored, no database change | REL-3, REL-4, SEC-1 | |
| NF6 no new secrets, env vars or setup | REL-2, REL-3, SEC-6, SEC-7 | |
| D3 no new dependency | SEC-7 | |
| D4 0.2.0 and CHANGELOG; decision 9 (`/version.json` shows the build id) | REL-3, REL-4 | |
| Standing project checks (CLAUDE.md) | REL-1 to REL-4 | |

## Regression list

I couldn't read the test files on `main` in this dry run (there was no directory listing tool), so this list comes from the commands in CLAUDE.md:
- `npm test`: Hijri, recurrence, DST and iCal (REL-1)
- `npm run test:update` (REL-2)
- `npm run test:tour` (REL-2)
- `node e2e/update-live.mjs` (REL-4)

## Standards cited

- `owasp-security` skill: OWASP Top 10:2025 and ASVS 5.0.
- `web-accessibility` skill 2.0: WCAG 2.2 AA.
- `web-design-guidelines` skill 1.1.0 (commit 434b7f91364665f2f733b310ec54809bf8f37937).
- CLS threshold: https://web.dev/articles/vitals, read 2026-12-10.
- iCalendar format: RFC 5545, https://www.rfc-editor.org/rfc/rfc5545, read 2026-12-10.

## Counts

| File | Unit | Integration | E2E | Manual | Total | P0 | P1 | P2 |
|---|---|---|---|---|---|---|---|---|
| acceptance.md | 3 | 4 | 4 | 0 | 11 | 11 | 0 | 0 |
| edge-cases.md | 0 | 0 | 1 | 0 | 1 | 0 | 1 | 0 |
| security.md | 1 | 7 | 0 | 0 | 8 | 6 | 2 | 0 |
| accessibility.md | 0 | 0 | 2 | 0 | 2 | 1 | 1 | 0 |
| performance.md | 0 | 0 | 1 | 0 | 1 | 0 | 1 | 0 |
| release-checks.md | 0 | 2 | 2 | 0 | 4 | 4 | 0 | 0 |
| manual-device.md | 0 | 0 | 0 | 3 | 3 | 3 | 0 | 0 |
| **Total** | **4** | **13** | **10** | **3** | **30** | **25** | **5** | **0** |

Scans and command checks count as integration. The unit tests are few, but each one carries many expected values (every talk, every instant, every escape).

Total tests: 30 (automated: 27, manual: 3)
