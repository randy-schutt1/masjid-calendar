FAIL

# Masjid Calendar Directions · Independent QA round 3

**Counts:** PASS 14, FAIL 0, MISSING 0, WEAKENED 4, DISABLED 0, FLAKY 0, NOT RUN 3, NEEDS DEVICE 1. Total 22, matching `Total tests: 22` in `docs/test-plan/README.md`. All IDs are accounted for.

Every executed check passed: the directions runner had 14 passed, 0 failed and 0 unavailable. The FAIL comes from four tests that assert less than the locked plan, which counts as a FAIL whatever the run says:

- **SEC-2:** the WebKit part was changed without an amendment.
- **AC-R2-1, AC-R2-2 and A11Y-1:** the new WebKit activation check ignores same-origin requests.

## Lock and order

- `verify-test-plan-lock.sh --base fc7ffe3 docs/test-plan` exited 0 with `OK: docs/test-plan matches its lock (2026-12-11T15:05:10Z) and commit fc7ffe3.` It records one amendment, "Owner decision 3: WebKit checks link URL and activation; native Maps handoff stays MAN-1".
- `check-order.sh --lock 6b55645 --base 3bcfe10` exited 0 with `OK: test plan first locked at 6b55645 before any code; later changes are amendments only`. Run with `--lock fc7ffe3` it also exited 0.
- Candidate: `9e4e83d` on `feat/talk-directions`, with a clean tree. After the amendment, the builder commits `a4847b5` (page) and `9e4e83d` (tests) touch only `src/app/talks/[id]/page.tsx` and `e2e/talk-directions.mjs`. Since the lock, the only commits outside `docs/` are `8f6c963`, `99bedc9`, `b5f20c0`, `a4847b5` and `9e4e83d`. I read `9e4e83d` in full.

## Results

| ID | Requirement | Priority | Result | Evidence |
| --- | --- | --- | --- | --- |
| AC-R1-1 | R1.1 | P0 | PASS | `e2e/talk-directions.mjs:474`; runner `PASS AC-R1-1 Shows the one Directions link under Where for both roles and states` |
| AC-R1-2 | R1.2 | P0 | PASS | `:490`; runner `PASS AC-R1-2 Omits Directions for no masjid and missing, empty and whitespace-only streets` |
| AC-R2-1 | R2.2, R2.3, R2.4 | P0 | WEAKENED | `:513`. The runner passed. Chromium followed the link to the real Apple Maps directions view (`:530-538`). In WebKit the locked text requires "zero navigations or requests to any URL other than the link's URL". `watchActivation` (`:305-308`) records only navigation requests and requests to other hosts, so same-origin fetches or XHRs to the app after activation are never checked. |
| AC-R2-2 | R2.2, R2.4 | P0 | WEAKENED | `:547`. The runner passed for 5 address cases × 4 profiles. The URL parity and Chromium navigation assertions match the plan. The WebKit profiles have the same same-origin gap as AC-R2-1 (`:307`) against "starts zero navigations or requests to any other URL". |
| AC-R3-1 | R3.1 | P0 | PASS | `:574`; runner `PASS AC-R3-1 Protects denied and unavailable talks` |
| AC-R3-2 | R3.2, security, performance | P0 | PASS | `:593`; runner `PASS AC-R3-2 Shares only the destination after user activation`. Checks: no referer, cookie or auth header, no body, no private markers, and geolocation stays `prompt` with 0 calls. |
| ED-1 | R2.2–R2.4, R3.2, offline | P1 | PASS | `:631`; runner `PASS ED-1 Handles a delayed, offline and repeated handoff without app retention` |
| ED-2 | R2.2, R2.4, R3.2, security | P1 | PASS | `:696`; runner `PASS ED-2 Preserves all 175 street characters with location denied in both time zones` |
| SEC-1 | R3.1, security | P0 | PASS | `:733`; runner `PASS SEC-1 Keeps warm page data and row reads scoped to invited viewers`. The test has not changed since round 2. |
| SEC-2 | R2.2, R2.4, R3.2, security | P0 | WEAKENED | `:783`, `:795` → `activateInBrowser` `:336-337` → `activateWebKit` `:314-334`. The locked SEC-2 was not amended. It says to activate the link in the iPhone Safari profile and "Check the effective navigation URL and parsed query", and expects "zero separate request fields, redirects". In the iPhone Safari profile, `9e4e83d` now reads only `element.href` and records the click, so no handoff request or effective navigation is observed. Before `9e4e83d`, this profile captured the real HTTPS request through the relay fixture with a Meta-click; SEC-2 names no gesture. That check passed in round 2. Desktop Chromium and Android Chrome still observe the navigation (`activate`, `:270-280`, which includes `redirectedFrom() === null`). |
| SEC-3 | R3.1, R3.2, security | P1 | PASS | `:809`, base `3bcfe10` built as `directions-base` on 4935. Runner: `PASS SEC-3 Matches base response security and keeps identities out of referrer and app logs` |
| SEC-4 | Security | P0 | PASS | `security-scan.sh`: `PASS deps osv-scanner: no known vulnerabilities` over 683 lockfile packages. `git diff 3bcfe10 HEAD -- package.json package-lock.json` is empty, so nothing was introduced and no base scan was needed. |
| SEC-5 | R3.2, security | P0 | PASS | `security-scan.sh`: `PASS secrets gitleaks: no leaks in tree or history` (25 commits). Runner `:855`: `PASS SEC-5 Keeps service and fixture values out of served client artifacts and signed-out replies` |
| A11Y-1 | R1.1–R1.3, R3.1, accessibility | P0 | WEAKENED | `:870`. The runner passed: accessible name and order, Tab/Option+Tab order, focus not obscured, a 44 px target at 320 px in both engines (`:913-931`), and absent or denied states. The WebKit Enter and touch activations (`:899`, `:923`) use the same check as AC-R2-1, so the gap at `:307` applies to "starts zero navigations or requests to any other URL". |
| A11Y-2 | R1.3, accessibility | P1 | NOT RUN | This is a manual check: screen-reader speech (VoiceOver/NVDA), OS-level 200% zoom and reduced motion. This round did not drive a screen reader. The round 2 partial observations (`3f627c5`) were not re-verified here. |
| PERF-1 | R1.1, R3.2, performance | P1 | PASS | `:956`, Chromium 159.0.8154.6, arm64. `p75 LCP 68 ms, INP 16 ms, CLS 0` (desktop), `p75 LCP 860 ms, INP 32 ms, CLS 0` (390×844, 4× CPU, 150 ms, 1.6/0.75 Mbit/s) |
| REL-1 | Standing startup | P1 | PASS | `npm run typecheck` exit 0, `npm run lint` exit 0, `npm test` `Tests 34 passed (34)`. `PORT=4936 ./start.sh` → `200 http://localhost:4936/login`, with an email field. `git check-ignore` matched both `.env` and `.env.local` (`.gitignore:34`). |
| REL-2 | Standing freshness, offline | P0 | PASS | `UPDATE_PORT=4932 npm run test:update` → `All checks passed`, 10 of 10 PASS, including `nothing of the app is kept on the device` |
| REL-3 | R1.1, calendar and tour | P1 | PASS | `TALK_ICS_PORT=4933 npm run test:ics` → `176 passed, 0 failed (176 checks)`. AC-R1-1 also asserts that Add to calendar is still present on confirmed talks and absent on cancelled ones (`:484`). No tour target or flow changed, so `test:tour` was not required. |
| REL-4 | Release bookkeeping | P0 | NOT RUN | Release-time check, owned by release-engineer |
| REL-5 | Live freshness | P0 | NOT RUN | Release-time check, owned by release-engineer. The live runner deploys. |
| MAN-1 | R1.3, R2.1, R2.3, R2.4 | P0 | NEEDS DEVICE | Needs a physical iPhone on iOS 18.4+ in two states (native Maps handoff, and the Safari fallback), plus a reachable approved HTTPS build with a fixture sign-in |

## Scans

```text
PASS    deps     osv-scanner: no known vulnerabilities (/Users/randyschutt/.codex/worktrees/masjid-calendar-directions/docs/build/scans/round-3/osv.json)
PASS    secrets  gitleaks: no leaks in tree or history (/Users/randyschutt/.codex/worktrees/masjid-calendar-directions/docs/build/scans/round-3/gitleaks.json)
```

There are no osv findings, so nothing needed an introduced or pre-existing label.

## Findings

**Blocker · SEC-2 test weakened without an amendment.** OWASP A05:2025 Injection and A01:2025 Broken Access Control, CWE-74. ASVS v5.0.0-1.2.1 and 1.2.2.

- **Location:** `e2e/talk-directions.mjs:795` via `:337` and `:314-334`.
- **Why it matters:** SEC-2 is the P0 check that stored markup-like text produces exactly one destination and no extra request fields or redirects. In the iPhone Safari profile it now checks only the href attribute. The amendment (owner decision 3) covered AC-R2-1, AC-R2-2 and A11Y-1. `security.md` is unchanged at lock `fc7ffe3`.
- **Fix:** either restore effective-request capture for the iPhone Safari profile (the pre-`9e4e83d` Meta-click into the relay HTTPS fixture, which passed in round 2), or have the owner amend SEC-2 through Sahil. No fix was applied.

**Blocker · WebKit activation check skips same-origin requests (AC-R2-1, AC-R2-2, A11Y-1).**

- **Location:** `e2e/talk-directions.mjs:305-308`: `if (request.isNavigationRequest() || url.host !== appHost) state.requests.push(...)`.
- **Why it matters:** The amended text requires zero requests to any URL other than the link's URL after activation. A click handler that fetched the app's own origin, for example to log the destination, would pass. Chromium's ED-1 write check does not cover WebKit.
- **Fix:** record every request from the page after `state.requests.length = 0`, and assert that none goes to a URL other than `href`. If some same-origin request is expected, the plan has to name it. No fix was applied.

**Code review (no security finding).** I reviewed `git diff 3bcfe10..HEAD -- src`, which is one hunk in `src/app/talks/[id]/page.tsx:31-35, 64-75`, against OWASP Top 10:2025 and ASVS 5.0, `pocock-code-review`'s two axes (done in sequence by me), and `cloudflare-security-audit` diff-review guidance. All three skill files are present.

- **Data flow:** the stored `address` and `city`, which only organizers can edit under the existing RLS, are trimmed and passed through `encodeURIComponent` once. They land in an `href` with a fixed `https://maps.apple.com/directions?destination=` prefix, which React renders as an attribute. That gives no scheme injection, open redirect or XSS path.
- **Outbound link:** `rel="noreferrer"`, same tab, no `target`.
- **Access:** access is unchanged. `getEvent` runs with the viewer session and drafts or missing talks return `notFound()`.
- **No other changes:** there are no new logs, env variables, dependencies, migrations or RLS changes.
- **Standards:** the change follows the plan (a plain anchor, the existing primary link color, a 44 px target). It is not on the Do Not Touch list: the Add to calendar block is untouched and nothing changed in auth/proxy, schemas, config or manifests.
- **Small extra change:** the address `dd` gained `wrap-anywhere`. That serves the long-address reflow (ED-2/A11Y-2) and is not a Do Not Touch item.
- **Requirements:** R1.1, R1.2 and R2.4 match the code. R1.3 is covered by automation except for speech. R2.1 and R2.3 on iPhone remain MAN-1.
- **Non-blocking note:** the displayed address line still joins the untrimmed saved values. That behavior predates this change and is outside its scope.

No critical or high security findings.

## Not run and why

- **A11Y-2:** needs screen-reader speech and OS-level zoom and reduced-motion checks by a person.
- **MAN-1:** needs the owner's iPhone in both handler states and a reachable approved build.
- **REL-4, REL-5:** release-time checks, owned by release-engineer after approval.

## Ports, processes and fixtures

| Run | Port | PID | Stopped |
| --- | --- | --- | --- |
| Directions candidate (`directions-green`) | 4931 | 89133 | by the runner's trap (`stopped PID 89133`) |
| Directions base (`directions-base`, `3bcfe10` extracted to the scratchpad) | 4935 | 89134 | by the runner's trap (`stopped PID 89134`) |
| Fixture relay (inside the runner process) | 4937 | 89555 | exited with the runner |
| `test:update` staged builds | 4932 | suite-managed | by the suite |
| `test:ics` app and forwarder | 4933, 4934 | suite-managed | by the suite |
| `./start.sh` (`next dev`) | 4936 | 6281 (parent 6277, npx 6194) | 6281 by PID; 6277 and 6194 then exited |

- **Ports:** all seven passed preflight before use and were confirmed clear afterwards. No `pkill` or `killall` was used. Port 3039 (agent-hub) and other apps' servers were not touched.
- **Fixtures:** the local Supabase on 55421 was used as-is. A read-only readback after all runs found 0 `QA East Masjid` masjids, 0 `QA_TITLE_17` events, 0 `QA_SPEAKER_17` speakers and 0 `directions-*` users.
- **Maps.app:** it was already running from 10:07:18, before QA started. On this Mac, WebKit hands the activations to it, as owner decision 3 describes.

## Return-to-Builder

```yaml
round: 3
blockers:
  - id: SEC-2
    where: e2e/talk-directions.mjs:795 (activateInBrowser :337 -> activateWebKit :314-334)
    problem: iPhone Safari profile checks only the href and the click; no effective navigation URL, request fields or redirects are observed. SEC-2 was not amended.
    expected: Per locked security.md SEC-2, activate in desktop, iPhone Safari and Android Chrome profiles and check the effective navigation URL and parsed query (one destination, no extra fields, no redirect). Either restore the round-2 relay capture for WebKit or get an owner amendment of SEC-2.
  - id: AC-R2-1, AC-R2-2, A11Y-1
    where: e2e/talk-directions.mjs:305-308 (watchActivation)
    problem: WebKit activation check drops same-origin non-navigation requests, so "zero requests to any URL other than the link's URL" is only partly asserted.
    expected: After activation, record every request the page or context starts and assert that none goes to a URL other than the link's href.
reverify_commands:
  - ~/.claude/skills/preflight/bin/preflight.sh --no-fetch --port 4931 --port 4935 --port 4937
  - BUILD_ID=directions-green NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:4937 npm run build
  - (base 3bcfe10 built with BUILD_ID=directions-base at /private/tmp/claude-501/s/284066969914/scratchpad/base)
  - /bin/zsh /private/tmp/claude-501/s/284066969914/scratchpad/run2.sh
```
