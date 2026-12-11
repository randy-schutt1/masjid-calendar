# Talk directions test plan

## Scope and execution

This plan covers Directions on the private talk page for invited organizers and active speakers linked to their sign-in. The same Apple Maps link is covered in iPhone Safari, Android Chrome, and desktop browser profiles. In desktop Chromium the check follows the link to Apple Maps on the web. In WebKit, where macOS hands a `maps.apple.com` link to the Maps app and the browser sends no request (owner decision 3), the checks assert the link's exact URL and that an ordinary click and Enter activate it. Native Apple Maps and Safari fallback on iOS 18.4 or later use the iPhone in [manual-device.md](manual-device.md).

Build and run the app with a local test database and isolated browser sessions. Use the fixture definitions below, fresh browser state for each independent case, and the app's existing local test sign-in process. Intercept Apple Maps requests for exact transport assertions and arbitrary test addresses. Use the public address fixture when following the handoff to Apple Maps. Build QA runs the automated checks and the desktop accessibility review. Release-time checks are run by the release-engineer and are **NOT RUN** during build QA. Record **PASS**, **FAIL**, or **NOT RUN** with evidence for each applicable plan ID.

Every automated test's name starts with its plan ID, for example `AC-R1-1 Shows Directions under Where`. Use numbered AC IDs per requirement. ED, SEC, A11Y, PERF, REL, and MAN IDs identify edge, security, accessibility, performance, release, and device checks. Report existing regression commands under their REL IDs. P0 checks cover required behavior, security gates, and production release verification. P1 checks cover supporting behavior and regressions.

## Fixtures

| Fixture | Saved data and access |
| --- | --- |
| Standard talk | Confirmed, with `QA East Masjid`, street `350 5th Ave`, city `New York`, title `QA_TITLE_17`, speaker `QA_SPEAKER_17`, notes `QA_NOTES_17`. Record its generated talk ID. The address is a public landmark chosen to make geocoding reproducible. |
| Cancelled talk | Same masjid and saved address. Select a cancelled talk that both authorized fixture roles can view. |
| Draft and missing talks | One draft with the same saved street and city, and one valid-format unused talk ID. |
| Address variants | Independent copies of the standard talk with the masjid or its address values replaced as stated in each test. |
| Accounts | An invited organizer, an active linked speaker, and a signed-in person with neither role. Record their distinct local user IDs. Use a separate signed-out browser context. For privacy assertions use a local, disposable session credential and feed token as comparison values. Report presence or absence and redact secret values in evidence. |

## Traceability

| Requirement | IDs |
| --- | --- |
| R1.1 | AC-R1-1, A11Y-1, PERF-1, REL-3 |
| R1.2 | AC-R1-2, A11Y-1 |
| R1.3 | A11Y-1, A11Y-2, MAN-1 |
| R2.1 | MAN-1 |
| R2.2 | AC-R2-1, AC-R2-2, ED-1, ED-2, SEC-2 |
| R2.3 | AC-R2-1, ED-1, MAN-1 |
| R2.4 | AC-R2-1, AC-R2-2, ED-1, ED-2, SEC-2, MAN-1 |
| R3.1 | AC-R3-1, SEC-1, SEC-3, A11Y-1, REL-5 |
| R3.2 | AC-R3-2, ED-1, ED-2, SEC-2, SEC-3, SEC-5, PERF-1 |
| Non-functional — Security and privacy | AC-R3-2, ED-2, SEC-1 through SEC-5, MAN-1 |
| Non-functional — Accessibility | A11Y-1, A11Y-2, MAN-1 |
| Non-functional — Performance | AC-R3-2, PERF-1 |
| Non-functional — Offline and retention | ED-1, REL-2 |
| Standing project checks | REL-1 through REL-5 |

R2.1 (native Maps app handoff) and the iPhone side of R2.3 (Apple Maps in the browser when no app handles the link) are proved only by MAN-1. AC-R2-1 covers R2.3 in desktop Chromium.

## Counts

| Type | P0 | P1 | P2 | Total |
| --- | ---: | ---: | ---: | ---: |
| Unit | 0 | 0 | 0 | 0 |
| Integration | 9 | 4 | 0 | 13 |
| End-to-end | 5 | 2 | 0 | 7 |
| Manual | 1 | 1 | 0 | 2 |
| Total | 15 | 7 | 0 | 22 |

Total tests: 22 (automated: 20, manual: 2)
