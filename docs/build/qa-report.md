FAIL

# Masjid Calendar Directions · Independent QA round 1

**Counts** — PASS 15, FAIL 2, MISSING 0, WEAKENED 1, DISABLED 0, FLAKY 0, NOT RUN 3, NEEDS DEVICE 1. All 22 locked IDs are accounted for.

## Lock and candidate

- `verify-test-plan-lock.sh --base 6b5564574e5cbdfe7b4fecf761645899da919514 docs/test-plan` exited 0 and reported that the plan matches its lock and commit. `check-order.sh --lock 6b5564574e5cbdfe7b4fecf761645899da919514 --base 3bcfe1068f9f326e7d87a60f597553a550205bc5` exited 0 and reported that the plan was locked before code.
- Test commits `8f6c963` and `99bedc9` follow the lock. I read the full current test file, compared its follow-up commit to the first test commit, and checked the documented standing commands and scanner invocation. The candidate includes the unstaged talk-page edit. I used `git diff 3bcfe1068f9f326e7d87a60f597553a550205bc5` to include that edit in review.
- A fresh `BUILD_ID=directions-green NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:4937 npm run build` passed. The candidate on port 4931 and detached base on port 4935 served `directions-green` and `directions-base` at `/version.json`. The inspected local runner ran `node e2e/talk-directions.mjs` with both build IDs, server logs, and relay port. Its output ended with `Directions browser checks: 12 passed, 2 failed, 0 unavailable`. The QA tally records SEC-1 as WEAKENED based on test inspection.
- I reran the failed gestures separately in fresh profiles against a second candidate production build, `directions-qa1-direct`, with the normal loopback Supabase URL. The two failures repeated. A separate browser-routed literal HTML anchor reproduced `Navigation canceled by policy check` and zero provider requests on both gestures in Playwright WebKit 27.2. The same literal anchor went to the real Apple Maps directions view by Meta-click, with `350 5th Ave` prefilled and Drive available. That modified gesture is evidence for the URL and provider view.

## Results

| ID | Requirement | Priority | Result | Evidence |
| --- | --- | --- | --- | --- |
| AC-R1-1 | R1.1 | P0 | PASS | Directions runner, `e2e/talk-directions.mjs:390`. Passed one link after the masjid and address with visual order for both authorized roles on confirmed and cancelled talks. |
| AC-R1-2 | R1.2 | P0 | PASS | Directions runner, `e2e/talk-directions.mjs:406`. Passed missing relation and missing, empty and whitespace streets, with no Directions or map link. Postgres requires `masjid_id`, so the runner omitted the relation only for this fixture after an authorized upstream read. The talk route rendered normally. |
| AC-R2-1 | R2.2, R2.3, R2.4 | P0 | FAIL | Directions runner, `e2e/talk-directions.mjs:429`. WebKit reported `page.waitForRequest: Timeout 4500ms exceeded` after ordinary click. In isolation, Chromium 159.0.8154.6 sent the exact initial URL and real Apple Maps showed `350 5th Ave` and Drive. WebKit again sent zero requests, including on the literal control. |
| AC-R2-2 | R2.2, R2.4 | P0 | PASS | Directions runner, `e2e/talk-directions.mjs:453`. All five destination cases passed URL equality and real captured request parsing in the four browser profiles. The Chromium profiles used ordinary click. Desktop and iPhone-profile WebKit on the Mac used Meta-click to a controlled HTTPS provider through the local relay. This test calls for activation and URL parity. |
| AC-R3-1 | R3.1 | P0 | PASS | Directions runner, `e2e/talk-directions.mjs:481`. Passed denied and unavailable scenarios. Authorized positive control had the exact fixture destination. Signed-out and uninvited HTML and visible page disclosed no fixture address or Directions. |
| AC-R3-2 | R3.2, security, performance | P0 | PASS | Directions runner, `e2e/talk-directions.mjs:500`. Passed zero pre-activation requests or location attempts. Controlled navigation sent only the destination, with no body, referrer, credentials, private fixture fields or identifiers. |
| ED-1 | R2.2, R2.3, R2.4, R3.2, offline and retention | P1 | PASS | Directions runner, `e2e/talk-directions.mjs:538`. Five-second delay, offline retry, repeat activation and return passed. Storage matched the control and there were zero app writes. |
| ED-2 | R2.2, R2.4, R3.2, security | P1 | PASS | Directions runner, `e2e/talk-directions.mjs:603`. The complete 175-character street plus city arrived unchanged in both time zones with location denied. |
| SEC-1 | R3.1, security | P0 | WEAKENED | Directions runner printed PASS. At `e2e/talk-directions.mjs:670`, the test signs in fresh, gives the cookies a past browser expiry, then asserts they are absent before navigation. That repeats the signed-out condition. Concurrent denied page checks, ordinary viewer RLS reads, and logout passed. |
| SEC-2 | R2.2, R2.4, R3.2, security | P0 | PASS | Directions runner, `e2e/talk-directions.mjs:680`. Literal markup-like characters remained text and decoded into exactly one destination on desktop Chromium, iPhone-profile WebKit and Android Chrome. iPhone-profile WebKit used Meta-click to the controlled provider. |
| SEC-3 | R3.1, R3.2, security | P1 | PASS | Directions runner, `e2e/talk-directions.mjs:706`. Base and candidate were compared with organizer, uninvited and signed-out requests. Response protections matched. The candidate handoff suppressed the referrer and added no sensitive log entries. |
| SEC-4 | Security | P0 | PASS | `security-scan.sh` exited 0 on base and candidate. Both runs scanned 683 lockfile packages and reported no known vulnerabilities. Both manifests are identical to the base. |
| SEC-5 | R3.2, security | P0 | PASS | Redacted Git and candidate source gitleaks scans exited 0. `e2e/talk-directions.mjs:753` also passed private-value checks on generated public client assets, the signed-out redirect, and sign-in response. |
| A11Y-1 | R1.1, R1.2, R1.3, R3.1, accessibility | P0 | FAIL | Directions runner, `e2e/talk-directions.mjs:768`. Desktop WebKit timed out waiting for a provider request after Enter from both focus positions. The isolated rerun confirmed focus and no request in both WebKit positions. Chromium Enter, accessible name and order, the 320 CSS px touch case with the 44 px target floor, and absent/denied states passed. |
| A11Y-2 | R1.3, accessibility | P1 | NOT RUN | Partial desktop examination passed. Measured text and focus-outline contrast against the card was 7.78:1 in light and 14.23:1 with the CSS dark palette forced. The 14 px text and color matched the talk page series link. Underline was visible before hover and keyboard focus showed a 2 px outline and left normally. Both fixtures fit at 320 CSS px and 200% document zoom, and no Directions motion occurred under reduced-motion emulation. The zoom and reduced-motion observations used page and browser emulation. Actual screen-reader speech and OS-level verification remain open. |
| PERF-1 | R1.1, R3.2, performance | P1 | PASS | Directions runner, `e2e/talk-directions.mjs:845`, five cold loads each on Chromium 159.0.8154.6, Mac arm64, 24 GiB RAM. Desktop p75 LCP 68 ms, INP 16 ms, CLS 0. Mobile at 390×844, CPU 4×, 150 ms, 1.6 Mbit/s down and 750 kbit/s up had p75 LCP 840 ms, INP 32 ms, CLS 0. Zero directions traffic before activation. |
| REL-1 | Standing startup and local checks | P1 | PASS | `PORT=4936 ./start.sh`. The root reached `200 http://localhost:4936/login` with an email field. `npm run typecheck`, `npm run lint` and `npm test` exited 0. Vitest reported `34 passed (34)`. `git check-ignore .env .env.local` listed both files. |
| REL-2 | Standing freshness, offline and retention | P0 | PASS | `UPDATE_PORT=4932 npm run test:update`. All ten checks passed. One foreground reload advanced the build, dirty forms stayed open, and device storage checks reported no service workers or Cache Storage entries. |
| REL-3 | R1.1, standing calendar and tour | P1 | PASS | `TALK_ICS_PORT=4933 npm run test:ics` reported `176 passed, 0 failed (176 checks)`. Authorized confirmed export and cancelled/denied cases passed. The diff touches no existing tour target or tour route flow, so the conditional tour command did not apply. |
| REL-4 | Standing release bookkeeping | P0 | NOT RUN | Release-engineer owns this check after release approval. |
| REL-5 | R3.1, standing live freshness | P0 | NOT RUN | Release-engineer owns this check after deployment approval. The existing live runner also deploys. |
| MAN-1 | R1.3, R2.1, R2.3, R2.4, privacy, accessibility | P0 | NEEDS DEVICE | Native Apple Maps foreground app and destination unverified. Safari fallback foreground browser and destination unverified. Both require the specified physical iPhone state and an accessible approved build with fixture sign-in. |

## Scanner output

```text
PASS    deps     osv-scanner: no known vulnerabilities (/Users/randyschutt/.codex/worktrees/masjid-calendar-directions/docs/build/scans/osv.json)
PASS    secrets  gitleaks: no leaks in tree or history (/Users/randyschutt/.codex/worktrees/masjid-calendar-directions/docs/build/scans/gitleaks.json)
PASS    deps     osv-scanner: no known vulnerabilities (/Users/randyschutt/.codex/worktrees/masjid-calendar-directions/docs/build/scans/base/osv.json)
PASS    secrets  gitleaks: no leaks in tree or history (/Users/randyschutt/.codex/worktrees/masjid-calendar-directions/docs/build/scans/base/gitleaks.json)
```

Since the app change is unstaged, I also ran `gitleaks dir --redact=100 --no-banner --report-format json --report-path docs/build/scans/candidate-source-gitleaks.json src`. It exited 0 and reported `no leaks found`. There are zero known dependency findings on either revision.

## Findings and review

**Blocker · AC-R2-1 and A11Y-1 · Ordinary WebKit activation is unverified in the browser.** Location `e2e/talk-directions.mjs:429` and `e2e/talk-directions.mjs:768`. Path from click or focused Enter to WebKit navigation policy stops before the Apple HTTPS request in the installed runner. The identical behavior on literal HTML isolates the observation from application rendering. The installed runner did not demonstrate the locked browser-only precondition. Chromium and WebKit Meta-click independently reached the provider. A browser-only WebKit environment needs to demonstrate both ordinary gestures at the locked URL. Confidence confirmed for the test outcome and literal control. Native Apple Maps foreground behavior remains a physical-device check. [Apple unified Maps URLs](https://developer.apple.com/documentation/mapkit/unified-map-urls.md#request-directions), [Apple Maps browser compatibility](https://support.apple.com/en-us/120585), [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

**Blocker · SEC-1 · Expired-session assertion coverage** (OWASP A07:2025, CWE-613 coverage, ASVS `v5.0.0-7.4.1`). Location `e2e/talk-directions.mjs:670`. Path from a successful fresh sign-in through a browser-discarded cookie reaches the signed-out redirect. The test never sends an expired session credential. This leaves rejection of an expired session unevidenced. Retain the disposable cookie through request and assert a genuinely expired, unrefreshable session produces sign-in and zero private fixture data. Confidence confirmed as a test-coverage gap. [OWASP Top 10:2025](https://owasp.org/Top10/2025/), [OWASP ASVS](https://asvs.owasp.org/)

**Project standards.** I reviewed the committed diff and the unstaged talk-page edit against CLAUDE.md, AGENTS.md and the implementation plan. The app diff is confined to Where on the talk detail route. It uses the existing request-scoped data read and primary-link style, a plain anchor, and the existing safe outbound-link pattern. No implementation edit touches the Do Not Touch list.

**Requirements.** The link placement, lifecycle, address, retention and privacy behavior have passing direct evidence. Native iPhone handoff, Safari fallback, screen-reader speech and the precise WebKit ordinary activation assertions still need evidence. The product diff retains one server-rendered HTTPS destination with an explicit referrer control. It preserves the standing calendar action.

**Security.** The OWASP Top 10:2025 / ASVS 5.0 review and applicable Cloudflare audit guidance covered the logged-in route, cookie handling, the viewer-scoped `getEvent()` read, RLS on events and masjids, rendering of stored text, outbound URL construction, referrer suppression, private response caching, logs and built client assets. Address fields pass through React text rendering and one query-value encoder before the browser opens the fixed provider origin. No auth, migration, runtime config, dependency or environment change enters the app diff. No critical or high security findings were identified. [OWASP Top 10:2025](https://owasp.org/Top10/2025/), [OWASP ASVS](https://asvs.owasp.org/)

## Unavailable and deferred

- A11Y-2 needs actual VoiceOver or NVDA speech evidence. I used Chromium inspection and page/browser emulation for the completed visual checks. Safari WebDriver was unavailable in this environment without enabling the user's remote automation setting.
- MAN-1 needs a physical iPhone on iOS 18.4 or later with Safari, the native and fallback handler states, and a reachable approved HTTPS build with a synthetic fixture sign-in.
- REL-4 and REL-5 await the release phase. No deployment or live update runner was used.

## Listeners and fixtures

| Run | Port | Listener PID |
| --- | --- | --- |
| Directions suite candidate, base, relay | 4931, 4935, 4937 | 39063, 39064, 39164 |
| Isolated repeat candidate | 4931 | 19320 |
| Local dev startup | 4936 | 20722 |
| Freshness staged builds one, two, three | 4932 | 21466, 21637, 21820 |
| Calendar-export candidate and forwarder | 4933, 4934 | 22327, 22052 |

I preflighted the selected ports and verified all seven were clear after testing. The literal browser-routed control required no extra listener. The pre-existing loopback Supabase on 55421 was used without a restart or migration. Read-only collision checks found zero of 29 fixed calendar-export fixture rows already present. The standing suites reused the designated synthetic organizer with its expected role and retained that account. Final readback found zero residual fixed rows, run-owned Directions fixtures, or disposable calendar-export accounts. Port 3039 was unused by this QA run.

## Return-to-Builder

```yaml
round: 1
blockers:
  - id: AC-R2-1
    where: e2e/talk-directions.mjs:429
    problem: Ordinary desktop WebKit click produced no provider request. A plain literal control reproduced the policy cancellation.
    expected: In browser-only desktop WebKit, one ordinary click sends the exact locked destination and loads the real directions view with route planning available.
  - id: A11Y-1
    where: e2e/talk-directions.mjs:768
    problem: WebKit focused the link, then produced no provider request on Enter at either tested viewport position.
    expected: In the specified WebKit environment, Enter sends exactly one navigation for the original anchor at both focus positions.
  - id: SEC-1
    where: e2e/talk-directions.mjs:670
    problem: Browser-expired cookies are discarded before the request, so this assertion repeats the signed-out branch.
    expected: Submit an expired, unusable disposable session to the real page and assert sign-in and no private fixture content.
reverify_commands:
  - '$HOME/.claude/skills/preflight/bin/preflight.sh --port 4931 --port 4935 --port 4937'
  - 'BUILD_ID=directions-green NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:4937 npm run build'
  - '/bin/zsh /tmp/masjid-directions-run-local.sh'
```
