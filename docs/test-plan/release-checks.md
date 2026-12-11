# Release checks

Standing checks use the supplied CLAUDE.md and the release evidence conventions in HANDOFF.md. The existing test inventory includes unit, calendar-export, tour and freshness suites.

## REL-1 — Local startup and regression baseline

Standing startup and local checks · integration · P1 · Anyone with the repo.

- **Preconditions.** Normal local environment and the project's local seed and sign-in facilities.
- **Steps.** Run `./start.sh`, load the app on its configured local port (default 3038), then run `npm run typecheck`, `npm run lint` and `npm test`. Verify Git ignores `.env` and `.env.local`.
- **Expected.** Startup serves the sign-in page. The three commands exit 0 with zero failed tests. Both environment files are ignored.

## REL-2 — Preserve WebKit freshness and no offline copy

Standing phone freshness rule, non-functional offline · e2e · P0 · Anyone with the repo.

- **Preconditions.** Local WebKit iPhone profile and the project's staged two-build freshness fixture.
- **Steps.** Run `npm run test:update`. Check the existing version, foreground reload, dirty-form and storage cases.
- **Expected.** The standing 10 checks pass. A changed build reaches the open phone page on foregrounding with one reload, an edited form does not reload, there are zero service worker registrations, and Cache Storage has zero entries.

## REL-3 — Regressions on nearby actions and tour hooks

R1.1, standing calendar and tour checks · integration · P1 · Anyone with the repo.

- **Preconditions.** Existing calendar-export fixtures and regression suite. Determine whether the change affects existing tour targets or flow.
- **Steps.** Run `npm run test:ics` on the build candidate, including the existing authorized and denied calendar-export cases. If tour targets or flow are touched, also run `npm run test:tour` against a running local build.
- **Expected.** Zero new failures in the existing export checks. Confirmed fixture talks still support the existing calendar export and cancelled talks still cannot export. Where tour checks apply, zero new failures and both organizer and speaker tours still reach every existing target. Report any base failure separately. If the calendar-export suite compares an unchanged manifest or lockfile, exempt only the release version fields of `package.json` and `package-lock.json` when evaluating that comparison.

## REL-4 — Version and CHANGELOG

Standing release bookkeeping · integration · P0 · **release-time**, release-engineer.

- **Preconditions.** Release candidate version and release note prepared, with the last released version recorded.
- **Steps.** Compare the release version to the prior release and inspect the top entry in CHANGELOG with the release metadata.
- **Expected.** The release version is higher than the prior release, version fields agree, and the latest dated CHANGELOG entry names the same version and describes Directions on talk pages.

## REL-5 — Live version and WebKit foreground update

R3.1, standing live freshness rule · e2e · P0 · **release-time**, release-engineer.

- **Preconditions.** Authorized release and a completed deployment, previous production build ID recorded, and access to the project's live freshness runner.
- **Steps.** Fetch live `/version.json`; compare its build against the just-deployed build and the previous build. Open a known valid live talk URL signed out. Run `node e2e/update-live.mjs` as CLAUDE.md specifies. It makes one additional deployment. Verify the resulting live build after the runner.
- **Expected.** The live endpoint returns the new deployed build ID and the signed-out talk visit reaches sign-in with zero private address or Directions data. The WebKit phone profile receives the runner's later build on foregrounding and shows its build ID after one reload. The final live `/version.json` agrees with that deployment, with zero service worker registrations and zero Cache Storage entries in the live check.
