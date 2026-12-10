PASS EXCEPT NOT RUN: REL-3, REL-4 (release-time); MAN-1, MAN-2, MAN-3 (owner's devices and sign-ins)

# QA report, round 2: add a talk to my calendar

Written 2026-12-10 by qa-tester (dry run; the agent isn't installed yet).

| | |
|---|---|
| Worktree | `/Users/randyschutt/projects/apps/masjid-calendar/.claude/worktrees/add-talk-to-calendar` |
| Branch | `feat/add-talk-to-calendar` |
| Head | `146ef98` |
| Base | `f27c115` (equals `origin/main` after `git fetch`) |
| Lock | `49ae21d` |

Nothing was fixed or committed.

## Summary

All 25 tests that can run before release pass:
- **The two tests that were WEAKENED in round 1 are fixed.** The builder's fix (`146ef98`) changes only `e2e/talk-ics.mjs`. AC-R1-4 and A11Y-1 now assert everything the plan asks for.
- **SEC-5 passes under the amended plan.** The 5 osv findings are all pre-existing. Each package@version was already in the base commit's lockfile.
- **Nothing is MISSING, WEAKENED, DISABLED or FLAKY.** The security review found no critical or high issue.

Still open:
- **REL-3 and REL-4 are release-time.** release-engineer runs them after Checkpoint 2.
- **MAN-1 to MAN-3 need the owner's devices.**
- **CI did not run.** No pull request exists yet.

**Round 1 to round 2:**
- App code is unchanged since round 1: `git diff 7c89bdf..146ef98 -- src next.config.ts package.json package-lock.json` is empty.
- `49ae21d` amended SEC-5 and committed the round-1 report.
- `146ef98` changes `e2e/talk-ics.mjs` only (+12 −1).

## Lock

```
$ verify-test-plan-lock.sh --base 49ae21d docs/test-plan
OK: docs/test-plan matches its lock (2026-12-10T15:57:20Z) and commit 49ae21d.
exit=0
```

There are 2 amendments on record, both owner-approved:
1. 15:39Z: WebKit uses Option+Tab; an empty id may give 308 then 404; A11Y-1 measures the label, not the outline.
2. 15:57Z: SEC-5 fails only on vulnerable packages this change adds. Pre-existing ones are reported, not waived.

**Test edits after the lock** (`git log 49ae21d..HEAD -- e2e src`): only `146ef98`. Re-inspected:
- **AC-R1-4** (`e2e/talk-ics.mjs:236-242`) now checks, on the HTTP file:
  - exactly 1 `BEGIN:VEVENT` and 1 `END:VEVENT` (`:238`);
  - exactly 4 non-empty notes lines: `Sabr`, `Part of Ramadan Nights`, `Bring a notebook`, and 1 `http(s)://` line containing T-JUL's id (`:239`);
  - the title, location and instants.

  These are AC-R1-3's own values, as the plan asks. The feed-parity checks are kept.
- **A11Y-1** (`e2e/talk-ics.mjs:456-457`) now probes the text and icon contrast while the control has keyboard focus. It asserts focus is really on the control. It requires 4.5:1 for the text (3:1 if large) and 3:1 for the icon, in both runs. That covers plan step 2's "on focus" state.

Neither change weakens or removes an existing check.

## Counts

| Result | Count | IDs |
|---|---|---|
| PASS | 25 | AC-R1-1, AC-R1-2, AC-R1-3, AC-R1-4, AC-R1-5, AC-R2-1, AC-R2-2, AC-R2-3, AC-R2-4, AC-R3-1, AC-R3-2, ED-1, SEC-1, SEC-2, SEC-3, SEC-4, SEC-5, SEC-6, SEC-7, SEC-8, A11Y-1, A11Y-2, PERF-1, REL-1, REL-2 |
| FAIL | 0 | |
| MISSING | 0 | |
| WEAKENED | 0 | |
| DISABLED | 0 | |
| FLAKY | 0 | |
| NOT RUN | 2 | REL-3, REL-4 (release-time, release-engineer after Checkpoint 2) |
| NEEDS DEVICE | 3 | MAN-1, MAN-2, MAN-3 |
| **Total** | **30** | Equals the plan's total in `docs/test-plan/README.md`. Every ID is accounted for. |

**Disabled-test search:** no `.skip`, `.only`, `.todo`, `xit`, `xdescribe`, `test.fixme` or raised timeout in `src/lib/talk-ics.test.ts` or `e2e/talk-ics*.mjs`. There's no vitest config, so nothing is excluded.

**Fixtures:** `e2e/fixtures/talk-ics.json` is unchanged since round 1, where it was checked against the plan's README test data.

## Per test ID

**What "run" and "unit" mean in the evidence column:**
- **run:** `caffeinate -i with-timeout.sh 1500 npm run test:ics`. It makes a production build on 4713, with a forwarder on 4714. Exit 0, "176 passed, 0 failed (176 checks)".
- **unit:** `npm test`. 3 files, 34 tests passed, exit 0.

| ID | Requirement | Pri | Result | Evidence |
|---|---|---|---|---|
| AC-R1-1 | R1.1, R1.4, D2 | P0 | PASS | run: `PASS AC-R1-1 O sees exactly 1 control named "Add to calendar" on T-JUL — links=1 texts=1`. Same for O/T-PAST, S/T-JUL, S/T-PAST and S2/T-JUL. `… sits directly under the title — {"below":true,"between":0}`. `O/S sees 0 controls on T-CANCEL — found 0`. `U sees 0 controls on T-JUL — found 0`. |
| AC-R1-2 | R1.2, R2.7 | P0 | PASS | run: click, keyboard (Tab in Chromium, Alt+Tab in WebKit), no focus trap, and pointer-cancel with 0 downloads, in both engines. `iPhone profile: tap gives 1 .ics download, page stays — talk-2027-07-15.ics`. `O's and S's addresses are the same string`. `the address holds no email, feed token, user id or cookie value`. |
| AC-R1-3 | R1.5, D9 | P0 | PASS | unit: `src/lib/talk-ics.test.ts:58-103`, 5 tests passed |
| AC-R1-4 | R1.5, R1.6, R2.8, R3.4 | P0 | PASS | run: `T-JUL: 200, text/calendar, no-store — 200 text/calendar; charset=utf-8 private, no-store` (also T-TBA, T-MIN, T-SPECIAL). The 12 feed-parity checks pass. `T-JUL: exactly 1 BEGIN:VEVENT and 1 END:VEVENT`. `notes are exactly Sabr, Part of Ramadan Nights, Bring a notebook and the talk's address — ["Sabr","Part of Ramadan Nights","Bring a notebook","http://localhost:4713/talks/7a1c0000-0000-4000-8000-000000000001"]`. `title, location and instants are the plan's`. The address line opens the talk page. O's and S's files are identical apart from DTSTAMP and UID. No personal data. |
| AC-R1-5 | R1.5, R3.1, R3.2 | P0 | PASS | run: 18 checks in New York, Los Angeles and Dubai. Example: `Asia/Dubai T-JUL: the page shows 7:00 PM – 8:30 PM on 2027-07-15`, and the file is `2027-07-15T23:00:00.000Z to 2027-07-16T00:30:00.000Z UTC`. |
| AC-R2-1 | R2.1, D5, A01, A07 | P0 | PASS | run: steps 1 to 5. `step 2: after sign-in the browser is on the app, not on the file; 0 downloads; nothing sent to evil.example`. `step 5: the copied cookies of the ended session give no file — 307 …/login`. |
| AC-R2-2 | R2.1, R2.2, R2.4, R2.5, A01, A10 | P0 | PASS | run: all 30 matrix cells and the 4 feed-token cases. `every not-found body is the same — Talk not found.` |
| AC-R2-3 | R2.3, D6 | P0 | PASS | run: `before the changes all four get 200 — 200,200,200,200`. O-REVOKE, S-DEACT and S-UNLINK each get `404 Talk not found.` `O still gets 200 with the title`. |
| AC-R2-4 | R2.6, A05, A10 | P0 | PASS | run: all 11 ids get `404 Talk not found.`, except `empty id: 308 then 404 … — 308 -> 404` (amended). `upper-case id … — 200` (T-JUL's own file). |
| AC-R3-1 | R3.1–R3.3 | P0 | PASS | unit: `talk-ics.test.ts:105-144`, 3 tests passed |
| AC-R3-2 | R3.5, R1.5 | P0 | PASS | unit: `talk-ics.test.ts:146-188`, 2 tests passed |
| ED-1 | R1.2, R1.4, R2.3, R2.5, D6 | P1 | PASS | run: `step 1 … — downloads=0 body=Talk not found.`, `step 2 … — downloads=0 body=Talk not found.`, `step 3 … — downloads=0 http://localhost:4713/login` |
| SEC-1 | A01, A02 | P0 | PASS | run: `O's response has no-store and no Age header — private, no-store age=null`. No CORS allow for evil.example. POST, PUT, PATCH and DELETE each get 405. The talk page is unchanged. |
| SEC-2 | A05 | P0 | PASS | unit: `talk-ics.test.ts:190-210`, 2 tests passed |
| SEC-3 | A05, A02 | P1 | PASS | run: T-INJECT, T-LONG and T-SLASH each get `200 attachment; filename="talk-YYYY-MM-DD.ics"`. `T-LONG: the title is the full 300 characters then the speaker`. `no X-Powered-By`. Step 2 had nothing to compare, because the talk page sends none of the 6 listed headers locally (see Notes). |
| SEC-4 | A10, D7 | P0 | PASS | run: `database unreachable: … — 200 http://localhost:4713/login`. `no talk details, no internal details in the body`. `after the database is back the file is served again`. |
| SEC-5 | A03, NF1 | P0 | PASS | Scan line: `FAIL deps osv-scanner: vulnerabilities found`. All 5 findings are pre-existing, so this is a pass under the amended plan: each package@version is in `git show f27c115:package-lock.json`. Introduced: 0. Details under Findings. |
| SEC-6 | A04, NF1, NF6 | P0 | PASS | `PASS secrets gitleaks: no leaks in tree or history`. 22 commits scanned. |
| SEC-7 | A03, A04, D3 | P0 | PASS | run: `package.json: 0 dependency entries added or changed`. `the lockfile is identical to origin/main`. `no service key, 'service_role' or feed token in the files browsers receive`. |
| SEC-8 | A09 | P1 | PASS | run: `no email, feed token or session cookie`. `no string starting with eyJ`. |
| A11Y-1 | 2.5.8, 1.4.3, 1.4.11, 2.4.7, 2.4.11, D2 | P0 | PASS | run, desktop: `target … 144.2×32.0`; `text contrast at rest and on hover — rest 16.46, hover 15.10`; `text and icon contrast with the control focused — via Tab, text 16.46, icon 16.46`. Phone: `144.2×44.0`; `rest 16.49, hover 16.49`; focused `via Alt+Tab, text 16.49, icon 16.49`. Focus indicator `differs=true border-vs-around 4.65`. Not covered at the top or bottom edge. Animations `0,0,0`. |
| A11Y-2 | 1.4.10, 1.4.4 | P1 | PASS | run: at 320×640 and at 200 % (emulated as 640×400 CSS px at 2×), `{"text":"Add to calendar","inside":true,"clip":false,"hscroll":false,"ellipsis":false}`, 1 download each |
| PERF-1 | NF3, D2 | P1 | PASS | run: `1280×800: CLS 0.0000`, `moved 0`. `375×812: CLS 0.0000`, `moved 0`. |
| REL-1 | standing | P0 | PASS | `npm test` exit 0: 34 passed, including Hijri, recurrence, DST and iCal. `npm run lint` exit 0. `npm run typecheck` exit 0. run: `REL-1 each of the 27 automated plan IDs starts at least one test name — missing: ` (none). **CI did not run:** no pull request exists (`gh pr list --head feat/add-talk-to-calendar` returns `[]`), so the local pass is the gate. Read the check runs once the PR is opened. |
| REL-2 | standing, NF6 | P0 | PASS | See below. |
| REL-3 | D4, NF5, NF6 | P0 | NOT RUN (release-time) | Version and CHANGELOG are release-engineer's step: `package.json` is still `0.1.0` and there's no `CHANGELOG.md`. Pre-checks pass: no migration change against `origin/main`; 0 added `process.env` names; `git check-ignore` lists `.env` and `.env.local`. The Vercel env name list wasn't read. |
| REL-4 | standing, D9, R2.1, R2.6 live | P0 | NOT RUN (release-time) | Needs the production deploy. Then `node e2e/talk-ics-live.mjs <real-talk-id> --expect-build=<id>` and `node e2e/update-live.mjs`. |
| MAN-1 | R1.3, R1.4, R3.1, R3.2, R3.4, R3.5 | P0 | NEEDS DEVICE | Owner's iPhone and live sign-in |
| MAN-2 | R1.1, R1.2, R2.1, R2.8, R3.x live | P0 | NEEDS DEVICE | Owner's Mac (Safari, Chrome, Apple Calendar) and live sign-in |
| MAN-3 | R3.3, R3.4, R3.5 | P0 | NEEDS DEVICE | Owner's Google sign-in |

**REL-2 evidence:**
1. **Start:** `./start.sh` from this worktree served on 3038. The listener's working folder was checked and is this worktree.
2. **Control on the page:** signed in as O on T-JUL: `PASS REL-2 step 1: http://localhost:3038 talk page status 200, title "Patience in Hardship", controls=1`.
3. **Tour:** `npm run test:tour -- http://localhost:3038` exit 0, 32 PASS, 0 FAIL, "All checks passed".
4. **Freshness:** `UPDATE_PORT=3040 npm run test:update` exit 0, 10 PASS, "All checks passed".

Another app (agent-hub) holds port 3039, so the plan's precondition "3039 free" couldn't be met, and 3040 was used instead.

## QA files for the manual checks

`manual-device.md` says QA saves `T-JUL.ics`, `T-JAN.ics` and `T-SPECIAL.ics` from the local test data in `docs/build/qa-files/`. They're there now.

**How they were made:**
- Against the `./start.sh` server on 3038, signed in as O.
- Each was downloaded through the address of the talk page's own `Add to calendar` control.
- Each was saved only after it returned 200 with exactly 1 event and the plan's title:

```
PASS  QA file T-JUL.ics: 200, 1 event, SUMMARY as planned -> docs/build/qa-files/T-JUL.ics (517 bytes)
PASS  QA file T-JAN.ics: 200, 1 event, SUMMARY as planned -> docs/build/qa-files/T-JAN.ics (483 bytes)
PASS  QA file T-SPECIAL.ics: 200, 1 event, SUMMARY as planned -> docs/build/qa-files/T-SPECIAL.ics (793 bytes)
```

**What's in them:**
- Only made-up test data. A search for `@masjid.test`, `token` and `eyJ` found nothing.
- The notes address is `http://localhost:3038/talks/<id>`, which decision 9 allows for local builds.
- The test data was removed from the local database afterwards.

## Scans

Command: `security-scan.sh <worktree> <worktree>/docs/build/scans` (osv-scanner 2.7.1, gitleaks 8.30.1). Exit 1.

```
FAIL    deps     osv-scanner: vulnerabilities found (/Users/randyschutt/projects/apps/masjid-calendar/.claude/worktrees/add-talk-to-calendar/docs/build/scans/osv.json)
PASS    secrets  gitleaks: no leaks in tree or history (/Users/randyschutt/projects/apps/masjid-calendar/.claude/worktrees/add-talk-to-calendar/docs/build/scans/gitleaks.json)
```

Each osv finding was labelled by checking `git show f27c115:package-lock.json` for that package@version:

| Package@version | Advisory | Score | Label | Pulled in by | Fixed in |
|---|---|---|---|---|---|
| cross-spawn@7.0.6 | GHSA-ghv9-86vm-4v8m (Windows batch-file command injection) | 9.2 | pre-existing | `eslint`; `shadcn` (via `execa`, `@dotenvx/dotenvx`) | 7.1.0 |
| cross-spawn@7.0.6 | GHSA-m6qr-m48x-3xhh (Windows argument injection) | 8.3 | pre-existing | same | 7.1.0 |
| cross-spawn@7.0.6 | GHSA-w3gc-668g-rf8f (Windows command injection) | 8.1 | pre-existing | same | 7.1.1 |
| minimatch@10.2.6 | GHSA-c859-jr93-m5j4 (`escape()` mismatch) | 5.4 | pre-existing | `typescript-eslint`; `shadcn` (via `ts-morph`) | 11.0.8 |
| minimatch@10.2.6 | GHSA-g3hv-75wg-m249 (globparts DoS) | 6.9 | pre-existing | same | 11.0.1 |

Introduced: 0. The branch doesn't change the lockfile (SEC-7).

## Findings

**How the review was done:**
- **Range:** `git diff f27c115..146ef98`. The app code is the same as in round 1. The only new commit (`146ef98`) is a test file.
- **Standards and guidance used:** `owasp-security` (Top 10:2025, ASVS 5.0) with its finding format, and the `cloudflare-security-audit` diff-review guidance. The packet was built with `diff-review/build-packet.cjs` in round 1, and the review was done in-session; the gate wasn't run.
- **Skill files:** read from the build-team-agents worktree, because `~/.claude/skills/{owasp-security,pocock-code-review,cloudflare-security-audit}` are not installed.
- **Assumed attacker:** a signed-in person who isn't invited, a former organizer or speaker, or a signed-out visitor.

**Nothing exploitable is introduced, and there are no critical or high findings:**
- `src/app/talks/[id]/event.ics/route.ts` rejects a non-UUID id (`:17`). It asks Supabase `getUser()` (`:22`), so an ended session gets nothing.
- It reads the talk as the visitor, through `getEvent` → `viewer()` → `createClient()` (`src/lib/data.ts:133`), so RLS decides who sees what. It serves confirmed talks only (`:26`).
- Every error becomes the same 404, and every reply sends `private, no-store`.
- The file name is built from the talk's date only. Only GET is allowed, and the route changes nothing.
- The `src/proxy.ts` change only removes a return target.

### [Low] Pre-existing known-vulnerable packages in dev and CLI tooling (CWE-78, CWE-88, CWE-400; OWASP A03:2025)

- **Location:** `package-lock.json`: cross-spawn 7.0.6 and minimatch 10.2.6, both already in base `f27c115`.
- **Path:** lint, the shadcn CLI or a TypeScript tool spawns a process or matches a glob on a developer machine. Neither package is in `.next/server`. `shadcn` appears in `src` only as `@import "shadcn/tailwind.css"` (`src/app/globals.css:3`).
- **Impact:**
  - The cross-spawn issues need Windows and attacker-influenced arguments.
  - The minimatch issues need attacker-supplied glob patterns.
  - The app's users can reach neither. SEC-5 doesn't fail on these, by the owner's amendment.
- **Fix:** do it in a separate change on `main`, not this branch, since SEC-7 needs the lockfile unchanged here. Update cross-spawn to 7.1.1 or later (within `^7`), and minimatch to 11.0.8 or later. The minimatch move is a major version under typescript-eslint and ts-morph, so it needs their updates or an `overrides` entry.
- **Confidence:** Confirmed (scanner output, `npm ls`, and the base lockfile).

### Standards (repo `CLAUDE.md`/`AGENTS.md` plus the smell baseline)

These are judgement calls; none is a hard violation. They're unchanged from round 1.
- **Duplication:** the 404 reply is written twice, in `src/app/talks/[id]/event.ics/route.ts:41-46` and `src/app/talks/event.ics/route.ts:4-10` (possible Duplicated Code). AC-R2-2 depends on the two staying byte-identical.
- **Documentation mismatch:** `CLAUDE.md` says `npm run test:ics` takes about 10 minutes, but `e2e/talk-ics.mjs:5` says about 3 minutes.
- **The release script differs from the plan:** `e2e/talk-ics-release.mjs` runs the tour against `next start` on 4713, but the plan (REL-2) names the dev server on 3038. QA ran the plan's version.

### Spec (`docs/build/requirements.md`)

- **Implemented:** R1.1 to R2.8, R3.1, R3.2 and R3.5, and the automated tests show it. R1.3, R3.3 and R3.4 depend on the manual sessions.
- **A behaviour change outside the new file:** `talkToIcal()` now drops blank and whitespace-only parts from the subscribed feed too (`src/lib/ical.ts:76-77`). This matches R1.6 and decision 9. It should be mentioned in the 0.2.0 CHANGELOG.
- **Signed out on `/talks/event.ics`:** a request there still gets `/login?next=%2Ftalks%2Fevent.ics`, because the proxy's `isFile` pattern needs an id. This is not a talk's file address, and the target stays on the same site, so decision 5 is not breached.

## Not run and why

- **REL-3 and REL-4:** release-time by owner decision; release-engineer runs them after Checkpoint 2. REL-3's version and CHANGELOG checks fail until that step.
- **MAN-1, MAN-2 and MAN-3:** they need the owner's iPhone, Mac and Google sign-in. Put them in HANDOFF under External blockers. The files to import are in `docs/build/qa-files/`.
- **CI:** there's no pull request yet, so no check runs to read.
- **REL-3 step 3:** the Vercel env name list needs the Vercel CLI.

## Notes on how tests were run (not failures)

- **SEC-3 step 2:** locally, the talk page sends none of CSP, HSTS, X-Content-Type-Options, Referrer-Policy, X-Frame-Options or Permissions-Policy, so there was nothing to compare. MAN-2 step 3 repeats the comparison on production, where Vercel adds HSTS. The missing headers are an app-wide gap that predates this change.
- **SEC-4:** the app is cut off from the database with a TCP forwarder rather than by stopping the Supabase stack. The effect on the app is the same.
- **ED-1 and AC-R2-3:** the changes are made with the local service role, not through O's screens.
- **AC-R1-1:** the position check runs on O's T-JUL page.
- **AC-R1-2:** the file address is recorded for the click and tap activations, which use the same href as the keyboard ones.
- **Servers QA started, all from this worktree:**
  - `npm run test:ics` on 4713 and 4714, stopped by the suite itself.
  - `./start.sh` on 3038, stopped by its own PIDs 41941, 41945, 42010, 42012 and 42018.
  - `test:update` on 3040.

  All ports were free afterwards.
- **Files QA wrote:** `docs/build/qa-report.md` (this file), `docs/build/scans/` (rewritten), and `docs/build/qa-files/T-JUL.ics`, `T-JAN.ics` and `T-SPECIAL.ics`.
- **Scratch script outside the repo:** `/private/tmp/claude-501/s/248465372906/scratchpad/qa2/rel2-step1-qafiles.mjs`.
