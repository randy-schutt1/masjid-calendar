PASS EXCEPT NOT RUN: A11Y-2, REL-4, REL-5, MAN-1

# Masjid Calendar Directions · Independent QA round 5 (pre-release re-run)

**Counts:** PASS 18, FAIL 0, MISSING 0, WEAKENED 0, DISABLED 0, FLAKY 0, NOT RUN 3, NEEDS DEVICE 1. Total 22, which matches `Total tests: 22` in `docs/test-plan/README.md`. Every ID is accounted for.

This round ran the whole plan with the committed commands only. All automated checks passed on the first run, so nothing needed a rerun. The directions suite ran through the new `npm run test:directions`: 14 passed, 0 failed, 0 unavailable. The results are the same as round 4. What is left is the device check, the manual screen-reader check and the two release-time checks.

## Lock and order

- `verify-test-plan-lock.sh --base fc7ffe3 docs/test-plan` exited 0 with `OK: docs/test-plan matches its lock (2026-12-11T15:05:10Z) and commit fc7ffe3.` One amendment is on record (owner decision 3).
- `check-order.sh --lock fc7ffe3 --base 3bcfe10` exited 0 with `OK: test plan first locked at 6b55645 before any code; later changes are amendments only (current lock fc7ffe3).`
- Candidate: `8e1c783` on `feat/talk-directions`. The tree was clean at the start.
- Since round 4 (`1a37424`) there are two commits:
  - `c027e43` adds an `[Unreleased]` CHANGELOG entry and updates HANDOFF (docs only).
  - `8e1c783` adds `e2e/talk-directions-run.mjs` (+129), the `test:directions` script in `package.json` (+1 line, plus a trailing comma on the line above), and one comment line in `e2e/talk-directions.mjs`.
- `git diff 3bcfe10..HEAD -- src` still shows a single file, `src/app/talks/[id]/page.tsx`, unchanged since round 4.

## Commit 8e1c783: assertions and the new runner

- **Assertions:** none changed. `git diff 1a37424 HEAD -- e2e/talk-directions.mjs` is one removed and one added line, and both are line 1's comment (`// Run with node e2e/...` became `// Run with \`npm run test:directions\` ...`). No test was skipped, focused, given a longer timeout or removed. `grep` finds no `.skip`, `.only`, `.todo`, `xit` or `fixme`.
- **Self-contained:** not fully. The runner keeps its temporary files in OS temp (`mkdtempSync(join(tmpdir(), "talk-directions-"))`, `:26`), and its base worktree sits under that folder. It reaches outside the repo in two places, both at `:104-105`:
  - `/usr/bin/caffeinate`, a macOS system binary.
  - `~/.claude/skills/preflight/bin/with-timeout.sh` (`join(homedir(), ".claude/skills/preflight/bin/with-timeout.sh")`).

  The repo already does the same in `e2e/talk-ics-release.mjs:25`. If the helper is missing, the test process exits non-zero and the run reports failure, so it cannot produce a false PASS. See Findings.
- **Base ref:** the default is `origin/main` (`:24`). Today that resolves to `3bcfe10`. I pinned it anyway with the runner's own `TALK_DIRECTIONS_BASE_REF=3bcfe10`, and the log confirms `preparing base 3bcfe10 (3bcfe10)…`. See Findings.
- **Worktree cleanup:** verified. `cleanup()` (`:34-46`) runs `git worktree remove --force`, then `git worktree prune`, then removes the temp folder, and it runs from `finally` and from the SIGINT and SIGTERM handlers. After the run:
  - `git worktree list` showed only the main checkout and this worktree.
  - No `talk-directions-*` folder was left in `$TMPDIR`.
- **Stops only its own PIDs:** verified.
  - `children` holds only the two `next start` processes the runner spawned (`:59`), and `cleanup()` sends SIGTERM to those PIDs only. There is no `pkill` or pattern kill.
  - The log shows `stopped PID 97351` and `stopped PID 97355`. The relay (PID 97362) lives inside the test process and exited with it.
  - Afterwards `ps -p 97351,97355,97362` returned nothing, and ports 4931, 4935 and 4937 were free.
  - One gap is under Findings: a SIGTERM sent to the runner alone does not stop the test child.

## Results

| ID | Requirement | Priority | Result | Evidence |
| --- | --- | --- | --- | --- |
| AC-R1-1 | R1.1 | P0 | PASS | `TALK_DIRECTIONS_BASE_REF=3bcfe10 npm run test:directions`: `PASS AC-R1-1 Shows the one Directions link under Where for both roles and states` (log `docs/build/qa-round-5/test-directions.log`) |
| AC-R1-2 | R1.2 | P0 | PASS | `PASS AC-R1-2 Omits Directions for no masjid and missing, empty and whitespace-only streets` |
| AC-R2-1 | R2.2, R2.3, R2.4 | P0 | PASS | `PASS AC-R2-1 Opens the real Apple Maps web directions view in both desktop browsers`. Chromium followed the link to the live Apple Maps view. WebKit checked the URL plus the plain click and Enter through `activateWebKit` (owner decision 3). |
| AC-R2-2 | R2.2, R2.4 | P0 | PASS | `PASS AC-R2-2 Opens the identical encoded destination for all four browser profiles` |
| AC-R3-1 | R3.1 | P0 | PASS | `PASS AC-R3-1 Protects denied and unavailable talks` |
| AC-R3-2 | R3.2, security, performance | P0 | PASS | `PASS AC-R3-2 Shares only the destination after user activation` |
| ED-1 | R2.2–R2.4, R3.2, offline | P1 | PASS | `PASS ED-1 Handles a delayed, offline and repeated handoff without app retention` |
| ED-2 | R2.2, R2.4, R3.2, security | P1 | PASS | `PASS ED-2 Preserves all 175 street characters with location denied in both time zones` |
| SEC-1 | R3.1, security | P0 | PASS | `PASS SEC-1 Keeps warm page data and row reads scoped to invited viewers` |
| SEC-2 | R2.2, R2.4, R3.2, security | P0 | PASS | `PASS SEC-2 Renders stored punctuation literally and sends only one destination` |
| SEC-3 | R3.1, R3.2, security | P1 | PASS | `PASS SEC-3 Matches base response security and keeps identities out of referrer and app logs`, against base `3bcfe10` (`directions-base-1797035290719`, port 4935) |
| SEC-4 | Security | P0 | PASS | `security-scan.sh`: `PASS deps osv-scanner: no known vulnerabilities` (0 packages with findings). `git diff 3bcfe10 HEAD -- package-lock.json` is empty. `test:ics` also passed `SEC-7 package.json: 0 dependency entries added or changed`. |
| SEC-5 | R3.2, security | P0 | PASS | `security-scan.sh`: `PASS secrets gitleaks: no leaks in tree or history` (30 commits scanned). Runner: `PASS SEC-5 Keeps service and fixture values out of served client artifacts and signed-out replies` |
| A11Y-1 | R1.1–R1.3, R3.1, accessibility | P0 | PASS | `PASS A11Y-1 Exposes a link name, logical keyboard order, Enter, and a 320 px tap target` |
| A11Y-2 | R1.3, accessibility | P1 | NOT RUN | Manual check: screen-reader speech, 200% zoom and OS reduced motion. No screen reader was driven. |
| PERF-1 | R1.1, R3.2, performance | P1 | PASS | Chromium 159.0.8154.6, arm64. Desktop: `p75 LCP 80 ms, INP 16 ms, CLS 0`. Mobile (390×844, 4× CPU, 150 ms, 1.6/0.75 Mbit/s): `p75 LCP 920 ms, INP 24 ms, CLS 0`. `PASS PERF-1 Measures talk-page LCP, INP, and CLS on five cold loads per profile`. These are lab numbers, a proxy for field data. The runner noted `150 MiB free` RAM. |
| REL-1 | Standing startup | P1 | PASS | `npm run typecheck` exit 0. `npm run lint` exit 0. `npm test`: `Tests 34 passed (34)`. `PORT=4936 ./start.sh` gave `200` on `/login` with `type="email"`. `git check-ignore -v` matched `.env` and `.env.local` (`.gitignore:34`). |
| REL-2 | Standing freshness, offline | P0 | PASS | `UPDATE_PORT=4932 npm run test:update`: 10 of 10 PASS, including `nothing of the app is kept on the device`, then `All checks passed` |
| REL-3 | R1.1, calendar and tour | P1 | PASS | `TALK_ICS_PORT=4933 npm run test:ics`: `176 passed, 0 failed (176 checks)`. No tour target or flow changed, so `test:tour` was not required. |
| REL-4 | Release bookkeeping | P0 | NOT RUN | Release-time check, owned by release-engineer. The version is still `0.2.1`. CHANGELOG has an `[Unreleased]` entry for Directions. |
| REL-5 | Live freshness | P0 | NOT RUN | Release-time check, owned by release-engineer (the live runner deploys) |
| MAN-1 | R1.3, R2.1, R2.3, R2.4 | P0 | NEEDS DEVICE | Needs the owner's iPhone on iOS 18.4+ in both the native Maps state and the Safari fallback state, a reachable approved HTTPS build, and a fixture sign-in |

## Scans

```text
PASS    deps     osv-scanner: no known vulnerabilities (/Users/randyschutt/.codex/worktrees/masjid-calendar-directions/docs/build/scans/round-5/osv.json)
PASS    secrets  gitleaks: no leaks in tree or history (/Users/randyschutt/.codex/worktrees/masjid-calendar-directions/docs/build/scans/round-5/gitleaks.json)
```

There were no osv findings, so nothing needed an introduced or pre-existing label.

## Findings

**Non-blocking · `package.json` edited, and dependency manifests are on the Do Not Touch list.**
- **Where:** `package.json:15-16`.
- **What changed:** `8e1c783` adds `"test:directions": "node e2e/talk-directions-run.mjs"` and a comma on the `test:ics` line. No dependency, version or other field changed, and the lockfile is identical to base (confirmed by `test:ics` SEC-7).
- **Why it matters:** the plan's Do Not Touch list names "dependency manifests". This edit is a script entry, not a dependency change, and it was the requested way to commit the runner. Flagged so the owner can confirm it is acceptable.
- **What would fix it (only if not acceptable):** run the runner as `node e2e/talk-directions-run.mjs` and drop the script line.

**Non-blocking · The directions runner depends on a helper outside the repo.**
- **Where:** `e2e/talk-directions-run.mjs:104-105` spawns `/usr/bin/caffeinate -i ~/.claude/skills/preflight/bin/with-timeout.sh 600 node e2e/talk-directions.mjs`.
- **Why it matters:** on a machine without that skill (CI, another Mac) `npm run test:directions` fails before any check runs. It fails safe, as an exit 1 with no PASS lines, but it is not portable. `e2e/talk-ics-release.mjs:25` has the same pattern, so this follows existing repo practice. Also, the two `next build` calls (`:50`) have no timeout of their own.
- **What would fix it:** replace the wrapper with a timer in Node that kills the child, and make `caffeinate` optional.

**Non-blocking · The runner's default base is `origin/main`, not the branch's base commit.**
- **Where:** `e2e/talk-directions-run.mjs:24`.
- **Why it matters:** once `main` moves, or after this branch merges, SEC-3 compares against a different base, without saying so beyond the `preparing base` line. Today `origin/main` resolves to `3bcfe10`, and this run pinned `TALK_DIRECTIONS_BASE_REF=3bcfe10`.
- **What would fix it:** default to `git merge-base HEAD origin/main`, or keep passing the base explicitly.

**Non-blocking · A SIGTERM to the runner does not stop its test child.**
- **Where:** `e2e/talk-directions-run.mjs:73-74, 103-121`.
- **Why it matters:** `cleanup()` stops only the two servers. The `caffeinate → with-timeout.sh → talk-directions.mjs` child is not in `children`. If the runner alone gets SIGTERM, that child keeps running: its fixture relay holds port 4937, and its browsers and fixtures may be left until it exits on its own. A Ctrl-C in a terminal reaches the whole process group, so it is not affected. In this run's normal path everything stopped (verified above).
- **What would fix it:** add `tests` to `children`, or send it SIGTERM in `cleanup()`.

**Non-blocking, pre-existing · The sign-in page's Lighthouse mobile LCP is bimodal.**
- **What ran:** `perf-check.sh http://127.0.0.1:4931/talks/<valid-format id> docs/build/perf/round-5 --lcp-ms 2500 --cls 0.1 --tbt-ms 200` against a fresh production build (`npm run build`, then `next start`, build `local-1797035655053`). Lighthouse cannot sign in, so it measured `/login?next=…`, not the PERF-1 page.
- **Result:** `PASS LCP 936 ms`, `PASS CLS 0.000`, `PASS TBT 59 ms`, as medians of 3 runs. The individual LCP runs were 921, 4810 and 936 ms.
- **Assessment:** round 4 saw the same spread on both candidate and base, with medians of 4811 and 4223 ms. This change touches no sign-in code, so it is pre-existing. These are lab numbers, and TBT stands in for INP.
- **Evidence:** `docs/build/perf/round-5/summary.txt`; round 4's base run is in `docs/build/perf/base/summary.txt`.

**Carried over, unchanged · SEC-2 WebKit relay check.** In the iPhone Safari profile, `activateViaRelay` checks the effective request, not the DOM `href`. The same `href` is compared directly in Chromium and in AC-R2-2, so the plan is met.

**Code review.** `pocock-code-review` is present. I applied its two axes one after the other.
- **App code:** unchanged since round 4.
- **Standards:** the new runner follows the repo's existing runner patterns (`portFree` from `talk-ics-lib.mjs`, a `/version.json` build check before tests, stopping its servers by PID).
- **Requirements:** the runner implements the plan's two-build setup for SEC-3 and its "stop only processes started by the current run" rule.
- **Do Not Touch:** the only file on the list that was touched is `package.json`, a scripts-only edit (finding above). Add to calendar, masjid details, calendar lists, the tour, feeds, organizer forms, auth and proxy, schemas, runtime and hosting config, and the lockfile are unchanged. The locked test plan changed only through the recorded amendment.
- **Security:** the security review is Haris's (`docs/build/security-report.md`). No app code changed and I saw no security problem.

## Not run and why

- **A11Y-2:** needs a person to check screen-reader speech, OS-level zoom and reduced motion.
- **MAN-1:** needs the owner's iPhone in both handler states and a reachable approved build.
- **REL-4, REL-5:** release-time checks, owned by release-engineer after the owner's approval.

## Ports, processes and fixtures

All ports passed `preflight.sh --port` before use (the Mac was on battery, under `caffeinate`). Every step ran under `caffeinate -i with-timeout.sh`.

| Run | Port | PID | Stopped |
| --- | --- | --- | --- |
| `test:directions` candidate (`directions-green-1797035290719`) | 4931 | 97351 | by the runner (`stopped PID 97351`) |
| `test:directions` base (`directions-base-1797035290719`) | 4935 | 97355 | by the runner (`stopped PID 97355`) |
| Fixture relay (inside the test process) | 4937 | 97362 | exited with the test process |
| `test:update` staged builds | 4932 | suite-managed | by the suite |
| `test:ics` app and forwarder | 4933, 4934 | suite-managed | by the suite |
| `./start.sh` (`npm exec` → `next dev` → `next-server`) | 4936 | 87708 → 88164 → 88212 | each stopped by PID |
| Lighthouse server (`next start`, `local-1797035655053`) | 4931 | 90617 | stopped by PID |

- **Ports:** after each run, `ps -p` showed the PIDs gone and `lsof` showed the port free. No `pkill` or `killall` was used, and no port held by another session was touched.
- **Fixtures:** a read-only readback of `masjid_calendar` after all runs returned `{"masjids":0,"events":0,"speakers":0,"directionsUsers":0}`.
- **Build output:** the candidate `.next` now holds the Lighthouse production build (`local-1797035655053`), which is gitignored output from the same source.
- **Evidence:** logs are in `docs/build/qa-round-5/`, scans in `docs/build/scans/round-5/`, and Lighthouse output in `docs/build/perf/round-5/`.
