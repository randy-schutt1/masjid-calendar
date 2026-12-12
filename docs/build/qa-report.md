PASS EXCEPT NOT RUN: A11Y-2, REL-4, REL-5, MAN-1

# Masjid Calendar Directions · Independent QA round 4

**Counts:** PASS 18, FAIL 0, MISSING 0, WEAKENED 0, DISABLED 0, FLAKY 0, NOT RUN 3, NEEDS DEVICE 1. Total 22, matching `Total tests: 22` in `docs/test-plan/README.md`. All IDs are accounted for.

Both round 3 blockers are closed by `e1b263b`, and every automated check passed on the first run (directions runner: 14 passed, 0 failed, 0 unavailable). What is left is the device check, the manual screen-reader check and the two release-time checks.

## Lock and order

- `verify-test-plan-lock.sh --base fc7ffe3 docs/test-plan` exited 0: `OK: docs/test-plan matches its lock (2026-12-11T15:05:10Z) and commit fc7ffe3.` One amendment on record (owner decision 3).
- `check-order.sh --lock fc7ffe3 --base 3bcfe10` exited 0: `OK: test plan first locked at 6b55645 before any code; later changes are amendments only (current lock fc7ffe3).`
- Candidate `e1b263b` on `feat/talk-directions`, clean tree at start. Since round 3 (`d2e6ca2`), the only commit is `e1b263b`, which changes only `e2e/talk-directions.mjs` (+46/−9). I read it in full. Since the lock, the only commits outside `docs/` are `8f6c963`, `99bedc9`, `b5f20c0`, `a4847b5`, `9e4e83d` and `e1b263b`.

## Round 3 blockers

**SEC-2 (closed).** `e1b263b` restores the round-2 relay capture for WebKit profiles. `activateViaRelay` (`e2e/talk-directions.mjs:353`, used at `:832`) is identical, line for line, to `activateInBrowser` in `b5f20c0` (`:294-310`). For iPhone Safari it opens a new tab with Meta-click through the loopback relay to the HTTPS fixture and asserts the effective request: `GET`, Host `maps.apple.com`, no Referer, no body, and exactly one `destination` parameter decoding to `12 <b>QA</b> #4 & marker=QA_ADDRESS, New York`. Desktop Chromium and Android Chrome use `activate`, which also asserts `redirectedFrom() === null`. The profiles are desktop Chromium, iPhone Safari and Android Chrome (`[profiles[0], ...profiles.slice(2)]`), as SEC-2 names. SEC-2 names no gesture.

**AC-R2-1, AC-R2-2, A11Y-1 same-origin gap (closed).** `watchActivation` (`:306`) now records every request the context starts, with no host or navigation filter. `activateWebKit` (`:330-331`) fails on any recorded URL other than the link's `href`.

**The builder's deviation (judged: meets the locked text).** Before clearing the recorders, `activateWebKit` waits for network idle plus 1.5 s (`:319-320`), so that Next.js link prefetches started after hydration finish first. I accept this for four reasons:

- **What the locked text covers.** It says "the talk page starts zero navigations or requests to any URL other than the link's URL" as the evidence of the activation (acceptance.md AC-R2-1 WebKit, AC-R2-2, accessibility.md A11Y-1). Requests that start before the click are not part of the activation. AC-R3-2 and PERF-1 cover pre-activation traffic, in Chromium.
- **Nothing is filtered after the click.** The wait only delays the click. The recorders are cleared at `:321-324`, immediately before `action()`. From that point every request is kept and asserted. Playwright fires `request` when a request starts, so no request started by the click is dropped.
- **The failure mode is safe.** A prefetch that started late would be recorded and fail the test. It cannot hide a request, so the wait can only cause a false FAIL, never a false PASS.
- **Unchanged limit.** The observation window after activation is still 600 ms (`:326`), the same as in round 3. The plan states no window length.

## Results

| ID | Requirement | Priority | Result | Evidence |
| --- | --- | --- | --- | --- |
| AC-R1-1 | R1.1 | P0 | PASS | `e2e/talk-directions.mjs:510`; runner `PASS AC-R1-1 Shows the one Directions link under Where for both roles and states` |
| AC-R1-2 | R1.2 | P0 | PASS | `:526`; runner `PASS AC-R1-2 Omits Directions for no masjid and missing, empty and whitespace-only streets` |
| AC-R2-1 | R2.2, R2.3, R2.4 | P0 | PASS | `:549`. In Chromium the test followed the link to the real Apple Maps directions view, with the To field matching `350 5th Ave` or `Empire State Building` and Drive available. In WebKit, a plain click, then `Alt+Tab` + Enter, each went through `activateWebKit` (recording everything). Runner: `PASS AC-R2-1 Opens the real Apple Maps web directions view in both desktop browsers` |
| AC-R2-2 | R2.2, R2.4 | P0 | PASS | `:583`. 5 address cases × 4 profiles, identical `href` in every profile. Chromium profiles assert the navigation. WebKit profiles go through `activateWebKit`. Runner: `PASS AC-R2-2 Opens the identical encoded destination for all four browser profiles` |
| AC-R3-1 | R3.1 | P0 | PASS | `:610`; runner `PASS AC-R3-1 Protects denied and unavailable talks` |
| AC-R3-2 | R3.2, security, performance | P0 | PASS | `:629`; runner `PASS AC-R3-2 Shares only the destination after user activation` |
| ED-1 | R2.2–R2.4, R3.2, offline | P1 | PASS | `:667`; runner `PASS ED-1 Handles a delayed, offline and repeated handoff without app retention` |
| ED-2 | R2.2, R2.4, R3.2, security | P1 | PASS | `:732`; runner `PASS ED-2 Preserves all 175 street characters with location denied in both time zones` |
| SEC-1 | R3.1, security | P0 | PASS | `:769`; runner `PASS SEC-1 Keeps warm page data and row reads scoped to invited viewers` |
| SEC-2 | R2.2, R2.4, R3.2, security | P0 | PASS | `:819`, `activateViaRelay` `:353`; runner `PASS SEC-2 Renders stored punctuation literally and sends only one destination` |
| SEC-3 | R3.1, R3.2, security | P1 | PASS | `:846`, against base `3bcfe10` (`directions-base`, port 4935); runner `PASS SEC-3 Matches base response security and keeps identities out of referrer and app logs` |
| SEC-4 | Security | P0 | PASS | `security-scan.sh`: `PASS deps osv-scanner: no known vulnerabilities` (683 lockfile packages). `git diff 3bcfe10 HEAD -- package.json package-lock.json` is empty, so the candidate introduces nothing. |
| SEC-5 | R3.2, security | P0 | PASS | `security-scan.sh`: `PASS secrets gitleaks: no leaks in tree or history` (27 commits). Runner `:892`: `PASS SEC-5 Keeps service and fixture values out of served client artifacts and signed-out replies` |
| A11Y-1 | R1.1–R1.3, R3.1, accessibility | P0 | PASS | `:907`. The Chromium and WebKit Enter checks ran at the normal position and at the viewport edge, and the 320 px touch ran in both engines (the target is 44 px or larger, underlined). In WebKit both go through `activateWebKit`. Absent and denied states expose no Directions entry. Runner: `PASS A11Y-1 Exposes a link name, logical keyboard order, Enter, and a 320 px tap target` |
| A11Y-2 | R1.3, accessibility | P1 | NOT RUN | A manual check: screen-reader speech, OS 200% zoom and reduced motion. No screen reader was driven this round. |
| PERF-1 | R1.1, R3.2, performance | P1 | PASS | `:993`, Chromium 159.0.8154.6, arm64. Desktop: `p75 LCP 68 ms, INP 16 ms, CLS 0`. Mobile (390×844, 4× CPU, 150 ms, 1.6/0.75 Mbit/s): `p75 LCP 844 ms, INP 8 ms, CLS 0`. These are lab numbers, a proxy for field data. Supplementary Lighthouse run: see Findings. |
| REL-1 | Standing startup | P1 | PASS | `npm run typecheck` exit 0, `npm run lint` exit 0, `npm test` `Tests 34 passed (34)`. `PORT=4936 ./start.sh` gave `200 http://localhost:4936/login` with an email field. `git check-ignore -v` matched `.env` and `.env.local` (`.gitignore:34`). |
| REL-2 | Standing freshness, offline | P0 | PASS | `UPDATE_PORT=4932 npm run test:update` gave `All checks passed`, 10 of 10 PASS, including `nothing of the app is kept on the device` |
| REL-3 | R1.1, calendar and tour | P1 | PASS | `TALK_ICS_PORT=4933 npm run test:ics` gave `176 passed, 0 failed (176 checks)`. No tour target or flow changed, so `test:tour` was not required. |
| REL-4 | Release bookkeeping | P0 | NOT RUN | Release-time check, owned by release-engineer |
| REL-5 | Live freshness | P0 | NOT RUN | Release-time check, owned by release-engineer (the live runner deploys) |
| MAN-1 | R1.3, R2.1, R2.3, R2.4 | P0 | NEEDS DEVICE | Needs the owner's iPhone on iOS 18.4+, in both the native Maps state and the Safari fallback state, and a reachable approved HTTPS build with a fixture sign-in |

## Scans

```text
PASS    deps     osv-scanner: no known vulnerabilities (/Users/randyschutt/.codex/worktrees/masjid-calendar-directions/docs/build/scans/round-4/osv.json)
PASS    secrets  gitleaks: no leaks in tree or history (/Users/randyschutt/.codex/worktrees/masjid-calendar-directions/docs/build/scans/round-4/gitleaks.json)
```

There were no osv findings, so nothing needed an introduced or pre-existing label.

## Findings

**Non-blocking · Sign-in page LCP over budget in the Lighthouse mobile lab, and the same on base.**

- **What ran:** `perf-check.sh <talk URL> --lcp-ms 2500 --cls 0.1 --tbt-ms 200`, Lighthouse 13.8.0 with mobile emulation, 3 runs. Lighthouse cannot sign in, so the signed-out talk URL redirected to `/login`. This measures the sign-in page, not the PERF-1 page.
- **Candidate:** `FAIL LCP 4811 ms`, `PASS CLS 0.016`, `PASS TBT 75 ms`. Runs were 4813, 915 and 4810 ms.
- **Base `3bcfe10`:** `FAIL LCP 4223 ms`, `PASS CLS 0.016`, `PASS TBT 89 ms`. Runs were 4222, 4808 and 914 ms.
- **Assessment:** the two builds have the same bimodal spread, and this change touches no sign-in code (`git diff 3bcfe10..HEAD -- src` is only `src/app/talks/[id]/page.tsx`). The finding is pre-existing and not introduced. The candidate server ran with the `.next` that `test:ics` had rebuilt (build `talk-ics-1797034090473`) from the same source. Evidence: `docs/build/perf/summary.txt` and `docs/build/perf/base/summary.txt`. These are lab numbers, and TBT stands in for INP.
- **What would fix it (owner's call):** look into the sign-in page's LCP element and font or JS loading in its own change.

**Non-blocking · SEC-2 WebKit relay checks the effective request, not the DOM `href`.** In the iPhone Safari profile, `activateViaRelay` (`:353`) checks the request that reaches the fixture. A redirect bounced through the app origin, which bypasses the proxy, would arrive looking the same. The same server-rendered `href` is compared directly in Chromium (`redirectedFrom() === null`) and in every profile in AC-R2-2, so the plan's assertion is still met. This is the round-2 behaviour, noted for completeness.

**Code review.** `pocock-code-review` is present; I applied its two axes one after the other. `src` is unchanged since round 3: one hunk in `src/app/talks/[id]/page.tsx`.

- **Standards:** a plain anchor, the existing `text-primary` link color and underline, a `min-h-11`/`min-w-11` target, `rel="noreferrer"`, and `encodeURIComponent` once over the trimmed street and optional city, behind a fixed `https://maps.apple.com/directions?destination=` prefix.
- **Requirements:** R1.1, R1.2, R2.2 and R2.4 match the code. R1.3 is automated except for speech (A11Y-2). R2.1 and R2.3 on iPhone are MAN-1.
- **Do Not Touch:** no file on the list was edited. Add to calendar, masjid details, calendar lists, the tour, feeds, organizer forms, auth and proxy, schemas, runtime and hosting config, and the manifests are unchanged. The locked test plan changed only through the recorded amendment.
- **Pre-existing, out of scope:** the displayed address line still joins the untrimmed saved values.
- **Security:** the security review is Haris's (`docs/build/security-report.md`). I saw no security problem.

## Not run and why

- **A11Y-2:** needs screen-reader speech and OS-level zoom and reduced-motion checks by a person.
- **MAN-1:** needs the owner's iPhone in both handler states and a reachable approved build.
- **REL-4, REL-5:** release-time checks, owned by release-engineer after the owner's approval.

## Ports, processes and fixtures

| Run | Port | PID | Stopped |
| --- | --- | --- | --- |
| Directions candidate (`directions-green`) | 4931 | 60601 | by the runner's trap (`stopped PID 60601`) |
| Directions base (`directions-base`) | 4935 | 60602 | by the runner's trap (`stopped PID 60602`) |
| Fixture relay (inside the runner) | 4937 | 60609 | exited with the runner |
| `test:update` staged builds | 4932 | suite-managed | by the suite |
| `test:ics` app and forwarder | 4933, 4934 | suite-managed | by the suite |
| `./start.sh` (`next dev`) | 4936 | 94036 → 95332 → 95475 | each stopped by PID |
| Lighthouse candidate (`next start`) | 4931 | 6180 | stopped by PID |
| Lighthouse base (`next start`) | 4935 | 22541 | stopped by PID |

- **Ports:** every port passed preflight or `lsof` before use and was clear afterwards. No `pkill` or `killall` was used. No port used by another session was touched.
- **Fixtures:** a read-only readback after all runs returned `{"masjids":0,"events":0,"speakers":0,"directionsUsers":0}`.
- **Build output:** the candidate `.next` now holds the `test:ics` build (`talk-ics-1797034090473`). This is gitignored build output from the same source.
