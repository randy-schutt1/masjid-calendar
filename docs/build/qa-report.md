FAIL

# QA report: add a talk to my calendar (round 1)

- **Date:** 2026-12-10, by qa-tester. This was a dry run of the agent, which isn't installed yet.
- **Worktree:** `/Users/randyschutt/projects/apps/masjid-calendar/.claude/worktrees/add-talk-to-calendar`, branch `feat/add-talk-to-calendar`, head `7c89bdf`.
- **Base:** `f27c115`, equal to `origin/main` after `git fetch`.
- **Lock:** `cdc27b9`.
- Nothing was fixed and nothing was committed.

**Why the verdict is FAIL:**
- SEC-5 (P0) failed. The dependency scan found known vulnerabilities in 2 packages. Both were already on `main` and are dev tooling only; see Findings.
- AC-R1-4 (P0) and A11Y-1 (P0) are WEAKENED. Each test asserts less than the plan asks for.

**What passed:**
- Every other automated test passed: `npm run test:ics` 172/172 checks, `npm test` 34/34, and lint, typecheck, the tour and the freshness proof.
- The security review found nothing exploitable that this change introduces.

## Lock

```
$ verify-test-plan-lock.sh --base cdc27b9 docs/test-plan
OK: docs/test-plan matches its lock (2026-12-10T15:39:29Z) and commit cdc27b9.
exit=0
```

There is 1 amendment on record, the one the owner approved: Option+Tab in WebKit, an empty id may give 308 then 404, and A11Y-1 measures the label, not the outline. The test edits made after the lock (`git diff cdc27b9..HEAD -- e2e/talk-ics.mjs`) match that amendment exactly.

## Counts

| Result | Count | IDs |
|---|---|---|
| PASS | 22 | AC-R1-1, AC-R1-2, AC-R1-3, AC-R1-5, AC-R2-1, AC-R2-2, AC-R2-3, AC-R2-4, AC-R3-1, AC-R3-2, ED-1, SEC-1, SEC-2, SEC-3, SEC-4, SEC-6, SEC-7, SEC-8, A11Y-2, PERF-1, REL-1, REL-2 |
| FAIL | 1 | SEC-5 |
| MISSING | 0 | |
| WEAKENED | 2 | AC-R1-4, A11Y-1 |
| DISABLED | 0 | |
| FLAKY | 0 | |
| NOT RUN | 2 | REL-3, REL-4 (release-time, done by release-engineer after Checkpoint 2) |
| NEEDS DEVICE | 3 | MAN-1, MAN-2, MAN-3 |
| **Total** | **30** | Equals the plan's total in `docs/test-plan/README.md`. Every ID is accounted for. |

**Disabled-test search:** `.skip`, `.only`, `.todo`, `xit`, `xdescribe`, `test.fixme` and raised timeouts across `src/lib/talk-ics.test.ts` and `e2e/talk-ics*.mjs` found 0 matches. The project has no vitest config, so nothing is excluded from `npm test`.

**Fixtures:** `e2e/fixtures/talk-ics.json` matches the plan's README test data: people, masjids, talks, notes, and the UTC instants worked out from the New York times.

## Per test ID

**Commands behind the evidence column:**
- `run` means `caffeinate -i with-timeout.sh 1500 npm run test:ics`: a production build on port 4713, with a forwarder on 4714. Exit 0, "172 passed, 0 failed (172 checks)".
- `unit` means `npm test`: 3 files, 34 tests passed, exit 0.

| ID | Requirement | Pri | Result | Evidence |
|---|---|---|---|---|
| AC-R1-1 | R1.1, R1.4, D2 | P0 | PASS | run: `PASS AC-R1-1 O sees exactly 1 control … on T-JUL — links=1 texts=1` (also O/T-PAST, S/T-JUL, S/T-PAST, S2/T-JUL); `PASS … sits directly under the title — {"below":true,"between":0}`; `PASS AC-R1-1 O/S sees 0 controls on T-CANCEL`, `U sees 0 controls on T-JUL`. Note: the position is checked on O/T-JUL only. |
| AC-R1-2 | R1.2, R2.7 | P0 | PASS | run: click, Tab+Enter, and pointer-cancel (0 downloads) in Chromium and WebKit (Alt+Tab); `PASS AC-R1-2 iPhone profile: tap gives 1 .ics download, page stays — talk-2027-07-15.ics`; `PASS … O's and S's addresses are the same string`; `PASS … the address holds no email, feed token, user id or cookie value`. Note: the URL is recorded for the click and tap activations, not the keyboard ones (same href). |
| AC-R1-3 | R1.5, D9 | P0 | PASS | unit: `src/lib/talk-ics.test.ts:56-102`, 5 tests passed (T-JUL, T-TBA, T-MIN, T-SERIES and the 1-event counts) |
| AC-R1-4 | R1.5, R1.6, R2.8, R3.4 | P0 | **WEAKENED** | `e2e/talk-ics.mjs:213-246`. The plan's step 1 says "T-JUL's body meets every T-JUL value in AC-R1-3". The test asserts the title, location, instants and `BEGIN:VEVENT` count (`:232`). It does not assert T-JUL's 4 notes lines (`Sabr`, `Part of Ramadan Nights`, `Bring a notebook`, the address line containing the id) or the `END:VEVENT` count. The notes are only compared with the feed (`:228`), which is built by the same function. Every check that does exist passed (`PASS AC-R1-4 T-JUL: 200, text/calendar, no-store — … private, no-store`, the 12 feed-parity checks, O vs S identical, no personal data). |
| AC-R1-5 | R1.5, R3.1, R3.2 | P0 | PASS | run: 18 checks in New York, Los Angeles and Dubai, e.g. `PASS AC-R1-5 Asia/Dubai T-JUL: the page shows 7:00 PM – 8:30 PM on 2027-07-15` and `… the file is 2027-07-15T23:00:00.000Z to 2027-07-16T00:30:00.000Z UTC` |
| AC-R2-1 | R2.1, D5, A01, A07 | P0 | PASS | run: steps 1–5 pass, e.g. `PASS AC-R2-1 step 2: after sign-in the browser is on the app, not on the file; 0 downloads; nothing sent to evil.example — …/admin`; `PASS … step 5: the copied cookies of the ended session give no file — 307 …/login` |
| AC-R2-2 | R2.1, R2.2, R2.4, R2.5, A01, A10 | P0 | PASS | run: all 30 matrix cells and 4 feed-token cases pass; `PASS AC-R2-2 every not-found body is the same — Talk not found.` |
| AC-R2-3 | R2.3, D6 | P0 | PASS | run: `before … 200,200,200,200`; O-REVOKE, S-DEACT and S-UNLINK each get `404 Talk not found.`; `O still gets 200 with the title`. Note: the changes are made with the local service role, not through O's screens. |
| AC-R2-4 | R2.6, A05, A10 | P0 | PASS | run: all 11 ids get `404 Talk not found.`, except `empty id: 308 then 404` (amended); `upper-case id … — 200` (T-JUL's own file) |
| AC-R3-1 | R3.1–R3.3 | P0 | PASS | unit: `talk-ics.test.ts:105-144`, 3 tests passed (6 talks in UTC and Los Angeles; nothing floating; VTIMEZONE count equals TZID count) |
| AC-R3-2 | R3.5, R1.5 | P0 | PASS | unit: `talk-ics.test.ts:146-188`, 2 tests passed (text byte for byte; escapes, CRLF, 75 octets, UTF-8 per line, 1 UID and 1 DTSTAMP, no DURATION) |
| ED-1 | R1.2, R1.4, R2.3, R2.5, D6 | P1 | PASS | run: `PASS ED-1 step 1 … — downloads=0 body=Talk not found.`, step 2 the same, `step 3 … — downloads=0 …/login` |
| SEC-1 | A01, A02 | P0 | PASS | run: `O's response has no-store and no Age header — private, no-store age=null`; CORS `null null`; POST/PUT/PATCH/DELETE all `405`; talk page unchanged |
| SEC-2 | A05 | P0 | PASS | unit: `talk-ics.test.ts:190-210`, 2 tests passed |
| SEC-3 | A05, A02 | P1 | PASS | run: T-INJECT, T-LONG and T-SLASH each `200 attachment; filename="talk-YYYY-MM-DD.ics"`; `T-LONG: the title is the full 300 characters then the speaker`; `no X-Powered-By — null`. Step 2 passed with no comparisons: the talk page sends none of the 6 listed headers, so no header-equality line printed (see Notes). |
| SEC-4 | A10, D7 | P0 | PASS | run: `database unreachable: … — 200 …/login`; `no talk details, no internal details`; `after the database is back the file is served again`. Note: the database is cut off with a TCP forwarder, not by stopping the Supabase stack (same effect on the app). |
| SEC-5 | A03, NF1 | P0 | **FAIL** | `FAIL    deps     osv-scanner: vulnerabilities found (…/docs/build/scans/osv.json)`. Found: cross-spawn 7.0.6 (3 advisories), minimatch 10.2.6 (2). The lockfile is unchanged from `origin/main`, so these predate this branch. |
| SEC-6 | A04, NF1, NF6 | P0 | PASS | `PASS    secrets  gitleaks: no leaks in tree or history (…/docs/build/scans/gitleaks.json)`; 20 commits scanned, `[]` findings |
| SEC-7 | A03, A04, D3 | P0 | PASS | run: `PASS SEC-7 package.json: 0 dependency entries added or changed`, `the lockfile is identical to origin/main`, `no service key, 'service_role' or feed token in the files browsers receive`. QA also searched `public/` for the service key and `service_role`: 0 matches (the test walks `.next/static` only). |
| SEC-8 | A09 | P1 | PASS | run: `no email, feed token or session cookie`; `no string starting with eyJ` (whole run's server log plus browser console) |
| A11Y-1 | 2.5.8, 1.4.3, 1.4.11, 2.4.7, 2.4.11, D2 | P0 | **WEAKENED** | `e2e/talk-ics.mjs:396-478`. Plan step 2 reads the text colour "at rest, on hover (desktop) and on focus", and expects "at least 4.5:1 in each state". The test measures rest and hover only (`:436`); text contrast on focus is not measured. Every check that does exist passed: `target … 144.2×32.0` (desktop) and `144.2×44.0` (phone); text `rest 16.46, hover 15.10`; icon 16.46; focus `differs=true border-vs-around 4.65`; not covered at the top or bottom; `0,0,0` animations. |
| A11Y-2 | 1.4.10, 1.4.4 | P1 | PASS | run: 320×640 and 200 % (emulated as 640×400 CSS px at 2×): `{"text":"Add to calendar","inside":true,"clip":false,"hscroll":false,"ellipsis":false}`, 1 download each |
| PERF-1 | NF3, D2 | P1 | PASS | run: `1280×800: CLS 0.0000`, `moved 0`; `375×812: CLS 0.0000`, `moved 0` |
| REL-1 | standing | P0 | PASS | `npm test` exit 0 (34 passed, including Hijri, recurrence, DST, iCal in `lib.test.ts`); `npm run lint` exit 0; `npm run typecheck` exit 0; run: `PASS REL-1 each of the 27 automated plan IDs starts at least one test name — missing: `. **CI did not run:** no pull request exists yet (`gh pr list --head feat/add-talk-to-calendar` returned `[]`), so the local pass is the gate. Re-read the check runs once the PR is opened. |
| REL-2 | standing, NF6 | P0 | PASS | (1) `./start.sh` from this worktree served on 3038; the process cwd was checked. Signed in as O on T-JUL: `PASS REL-2 step 1: http://localhost:3038 talk page status 200, title "Patience in Hardship", controls=1`. (2) `npm run test:tour -- http://localhost:3038`: exit 0, 32 PASS, 0 FAIL, "All checks passed". (3) `UPDATE_PORT=3040 npm run test:update`: exit 0, 10 PASS, "All checks passed". Port 3039 is held by another app (agent-hub), so the plan's precondition "3039 free" could not be met; 3040 was used instead. |
| REL-3 | D4, NF5, NF6 | P0 | NOT RUN (release-time) | Version 0.2.0 and the CHANGELOG are release-engineer's step by owner decision; `package.json` is still `0.1.0` and there's no `CHANGELOG.md`. Pre-checks QA ran: `git diff --stat origin/main -- supabase/migrations` is empty; no added `process.env` name in `src` or `next.config.ts`; `git check-ignore .env .env.local` lists both. The Vercel env name list (`vercel env ls`) wasn't read. |
| REL-4 | standing, D9, R2.1, R2.6 live | P0 | NOT RUN (release-time) | Needs the production deploy. Script: `node e2e/talk-ics-live.mjs <real-talk-id> --expect-build=<id>`, then `node e2e/update-live.mjs`. |
| MAN-1 | R1.3, R1.4, R3.1, R3.2, R3.4, R3.5 | P0 | NEEDS DEVICE | Owner's iPhone and sign-in on the live site |
| MAN-2 | R1.1, R1.2, R2.1, R2.8, R3.x live | P0 | NEEDS DEVICE | Owner's Mac (Safari, Chrome, Apple Calendar) and live sign-in |
| MAN-3 | R3.3, R3.4, R3.5 | P0 | NEEDS DEVICE | Owner's Google sign-in |

## What would clear the WEAKENED results

These are notes for the builder. QA changed nothing.

- **AC-R1-4:** in the HTTP test, add assertions on T-JUL's notes lines: exactly 4 non-empty lines, `Sabr`, `Part of Ramadan Nights`, `Bring a notebook`, and 1 `http(s)://` line containing T-JUL's id. Also add an `END:VEVENT` count of 1, as the unit test does.
- **A11Y-1:** after `keyboardFocus()`, probe the text colour against the effective background while focused, and require 4.5:1 (or 3:1 if large) in both runs.

## Scans

Command: `security-scan.sh <worktree> <worktree>/docs/build/scans` (osv-scanner 2.7.1, gitleaks 8.30.1). Exit 1.

```
FAIL    deps     osv-scanner: vulnerabilities found (/Users/randyschutt/projects/apps/masjid-calendar/.claude/worktrees/add-talk-to-calendar/docs/build/scans/osv.json)
PASS    secrets  gitleaks: no leaks in tree or history (/Users/randyschutt/projects/apps/masjid-calendar/.claude/worktrees/add-talk-to-calendar/docs/build/scans/gitleaks.json)
```

**osv detail** (from `osv.json`):

| Package | Version | Advisory | Severity score | What it is | Fixed in |
|---|---|---|---|---|---|
| cross-spawn | 7.0.6 | GHSA-ghv9-86vm-4v8m | 9.2 | Windows batch-file command injection | 7.1.0 |
| cross-spawn | 7.0.6 | GHSA-m6qr-m48x-3xhh | 8.3 | Windows argument injection | 7.1.0 |
| cross-spawn | 7.0.6 | GHSA-w3gc-668g-rf8f | 8.1 | Windows command injection | 7.1.1 |
| minimatch | 10.2.6 | GHSA-c859-jr93-m5j4 | 5.4 | `escape()` mismatch | 11.0.8 |
| minimatch | 10.2.6 | GHSA-g3hv-75wg-m249 | 6.9 | globparts DoS | 11.0.1 |

**Where they come from** (`npm ls`):
- **cross-spawn:** reached through `eslint` and `shadcn` (via `execa` and `@dotenvx/dotenvx`).
- **minimatch 10.2.6:** reached through `typescript-eslint` and `shadcn` (via `ts-morph`).
- **Shipped code:** neither appears in `.next/server`. `shadcn` is used in `src` only as `@import "shadcn/tailwind.css"` (`src/app/globals.css:3`).

## Findings

The security review covered `git diff f27c115..HEAD`:
- It used the `owasp-security` skill (Top 10:2025, ASVS 5.0) and its finding format.
- It used the `cloudflare-security-audit` diff-review guidance. The packet was built with `diff-review/build-packet.cjs`, and the review was done in-session; the gate wasn't run. The packet chose the WEB-PROTOCOL-AND-AUTH classes: CSRF, session invalidation, server-generated redirects and cookie scope.
- The skill files were read from the build-team-agents worktree, because `~/.claude/skills/{owasp-security,pocock-code-review,cloudflare-security-audit}` are not installed.

**Assumed attacker:** a signed-in person who is not invited (U), a former organizer or speaker, or a signed-out visitor.

**Nothing exploitable is introduced by this change.** The paths QA checked:

| Path | What the code does |
|---|---|
| The new route `src/app/talks/[id]/event.ics/route.ts` | Rejects a non-UUID id (`:17`) and asks Supabase `getUser()` (`:22`), which closes ended sessions (proven by AC-R2-1 step 5). It reads the talk with the visitor's own cookie client, `getEvent` → `viewer()` → `createClient()` in `src/lib/data.ts:133`, so RLS decides. It serves confirmed talks only (`:26`). |
| Error handling | Every error becomes the same 404. |
| Headers | `Cache-Control: private, no-store`. The `Content-Disposition` file name comes only from the talk's date. |
| Request types | GET only (others get 405). The route changes nothing, so there's no CSRF surface. |
| The `src/proxy.ts` change | It removes the `next` return target for file addresses only. Nothing else is widened. |
| Escaping | iCalendar TEXT escaping and folding are reused unchanged (SEC-2 and AC-R3-2 prove them). |
| `poweredByHeader: false` | Hardening only. |

### [Low] Known-vulnerable packages in dev and CLI tooling (CWE-78, CWE-88, CWE-400; OWASP A03:2025)

- **Location:** `package-lock.json` (cross-spawn 7.0.6, minimatch 10.2.6).
- **Path:** lint, the shadcn CLI or a TypeScript tool spawns a process or matches a glob on a developer machine. Nothing in the deployed server bundle uses either package.
- **Impact:** The cross-spawn issues need Windows and attacker-influenced command arguments. The minimatch issues need attacker-supplied glob patterns. Neither path is reachable from the app's users. This is pre-existing: the branch doesn't touch the lockfile. It still makes SEC-5, a P0, FAIL as the plan defines it.
- **Fix:** update cross-spawn to 7.1.1 or later (within `^7`) and minimatch to 11.0.8 or later. The minimatch fix is a major version under typescript-eslint and ts-morph, so it needs their updates or an `overrides` entry.
- **Owner decision needed:** any such update changes the lockfile. That fails SEC-7 step 1 ("lockfile identical to origin/main") and touches decision 3 ("no new dependency"). Two ways out:
  - fix it in a separate change on `main` first, then rebase this branch; or
  - amend the plan to allow a security-only version bump.
- **Confidence:** Confirmed (scanner output, `npm ls`, not present in `.next/server`).

### Standards (repo `CLAUDE.md`/`AGENTS.md`, plus the smell baseline)

These are judgement calls; none is a hard violation.
- **Duplication:** the 404 reply is written twice, in `src/app/talks/[id]/event.ics/route.ts:41-46` and `src/app/talks/event.ics/route.ts:4-10` (possible Duplicated Code; a shared helper would keep them byte-identical, which AC-R2-2 depends on).
- **Doc mismatch:** `CLAUDE.md` says `npm run test:ics` takes about 10 minutes, but the header of `e2e/talk-ics.mjs:5` says about 3 minutes.
- **Tour run differs from the plan:** `e2e/talk-ics-release.mjs` runs the tour against `next start` on 4713, while the plan (REL-2) names the dev server on 3038. QA ran the plan's version.
- **Rule followed:** the documented rule "await connection() first" is followed in the new route.

### Spec (`docs/build/requirements.md`)

- R1.1 to R2.8, R3.1, R3.2 and R3.5 are implemented. The automated tests show it, apart from the two WEAKENED gaps above.
- R1.3, R3.3 and R3.4 depend on the manual sessions.
- **A behaviour change outside the new file:** `talkToIcal()` now drops blank and whitespace-only parts for the subscribed feed too (`src/lib/ical.ts:76-77`). This follows R1.6 (file and feed must match) and decision 9. Mention it in the 0.2.0 CHANGELOG.
- **Not asked for:** a separate route `src/app/talks/event.ics/route.ts` for the empty-id redirect (supports the amended AC-R2-4). A signed-out request to `/talks/event.ics` is still sent to `/login?next=%2Ftalks%2Fevent.ics`, because the proxy's `isFile` pattern needs an id. That address is not a talk's file address, and the `next` value is a same-site path, so decision 5 isn't breached.
- **Missing:** nothing, apart from release-time REL-3.

## Not run and why

- **REL-3 and REL-4:** release-time by owner decision. release-engineer runs them after Checkpoint 2. REL-3's version and CHANGELOG checks will fail until that step.
- **MAN-1, MAN-2, MAN-3:** they need the owner's iPhone, Mac and Google sign-in. They go in HANDOFF under External blockers.
- **The 3 files the manual sessions import:** `manual-device.md` says QA saves `T-JUL.ics`, `T-JAN.ics` and `T-SPECIAL.ics` to `docs/build/qa-files/`. That was not done, because QA writes only this report and `docs/build/scans/`. Whoever prepares the manual sessions must produce them.
- **CI:** there's no pull request yet, so GitHub has no check runs to read.
- **Vercel env name list (REL-3 step 3):** not read; it needs the Vercel CLI against the linked project.

## Notes on how tests were run (not failures)

- **Header comparison in SEC-3:** locally, the talk page sends none of CSP, HSTS, X-Content-Type-Options, Referrer-Policy, X-Frame-Options or Permissions-Policy, so the "same value on the file" comparison had nothing to compare. MAN-2 step 3 repeats it on production, where Vercel adds HSTS. This is a pre-existing app-wide gap, not a vulnerability of this change.
- **Process hygiene:** every server QA started ran from this worktree:
  - `npm run test:ics`: its own build on 4713 and 4714.
  - `./start.sh` on 3038, stopped by its own PIDs (36846, 36850, 36919, 36920, 37030).
  - `test:update` on 3040.
  - All ports were free afterwards. The suite and the QA step-1 script loaded and then removed their test data in the local database only (no clean-up errors).
- **Data changes:** ED-1 and AC-R2-3 make their changes with the local service role, not through O's screens. The plan's observable conditions are the same.
- **Files QA wrote:** `docs/build/qa-report.md` and `docs/build/scans/` (untracked). A scratch script for REL-2 step 1 is outside the repo, at `/private/tmp/claude-501/s/248465372906/scratchpad/qa/rel2-step1.mjs`.
