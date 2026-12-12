PASS
Date: 2026-12-11   Range: 3bcfe10..e1b263b

Reviewer: Haris (security-infra). Read-only review. Nothing was run against a live service, nothing was built and no file other than this one was changed. Method: the `owasp-security` skill's review workflow and finding format, and the diff-review method of `cloudflare-security-audit` done by hand (its packet and gate scripts were not run). Lock `fc7ffe3`: `git diff fc7ffe3..HEAD -- docs/test-plan` is empty.

Application code changed: one file, `src/app/talks/[id]/page.tsx` (+17/-1). Test code: `e2e/talk-directions.mjs` (new). Everything else in the range is docs, scans and the archive move by Sahil or Mizan.

## Planned security tests
| ID | Result (as Mizan's report will show) | Reviewed in code: path:line |
|---|---|---|
| SEC-1 | PASS in round 3 (`docs/build/qa-report.md:30`). The test did not change in `e1b263b`. Round 4 is pending. | Test `e2e/talk-directions.mjs:769`. App: `src/app/talks/[id]/page.tsx:26-29` (UUID check, `getEvent` as the viewer, `notFound()` for missing or draft talks). `src/lib/data.ts:97-98,133-136` (masjid `address`, `city` were already selected before this change). RLS: `supabase/migrations/20261116120000_sign_in_only.sql:83-117` (`masjids` and `events` read only when `can_view()`). `src/proxy.ts:22-31` (signed-out visitors go to `/login`). |
| SEC-2 | WEAKENED in round 3 (WebKit stopped capturing the real request). `e1b263b` puts the capture back: on macOS the WebKit profiles Meta-click through the loopback relay into the local HTTPS fixture, and the test asserts method, host, no `Referer`, no body and one `destination`. Round 4 is pending. | Test `e2e/talk-directions.mjs:819-844` → `activateViaRelay` `:353-369`. Profiles are desktop Chromium, iPhone Safari and Android Chrome. App: `page.tsx:31-35` (fixed `https://maps.apple.com/directions?destination=` origin and path, the value goes through `encodeURIComponent` once), `page.tsx:64` (address rendered as a React text child). |
| SEC-3 | PASS in round 3 (`qa-report.md:32`). Round 4 is pending. | Test `e2e/talk-directions.mjs:846`. App: `page.tsx:69` `rel="noreferrer"`, same tab, no `target`. No logging was added in the change. |
| SEC-4 | PASS in round 3: osv-scanner found nothing, and `package.json` and `package-lock.json` are unchanged in the range. | `git diff 3bcfe10..HEAD -- package.json package-lock.json` is empty. |
| SEC-5 | PASS in round 3: gitleaks found no leaks, and the runner check passed (`qa-report.md:34`). | Test `e2e/talk-directions.mjs:892`. My own pattern grep of the `src`/`e2e` diff for JWT, private-key and service-key shapes found nothing. |

## Findings
| Severity | Title | OWASP / CWE | Where | Why it matters | Fix |
|---|---|---|---|---|---|
| — | No findings. | — | — | The only new sink is an `href` with a fixed HTTPS origin and path. The single viewer-controlled part (the masjid street and city, which only organizers can write) is percent-encoded with `encodeURIComponent`, and React escapes it again as an attribute. It cannot change the scheme, host or path, and it cannot add a query field or fragment. The link has `rel="noreferrer"` and opens in the same tab, so the talk URL and id never reach Apple and there is no `window.opener`. The change adds no new data read, write, route, env var, header or dependency. | — |

## Infrastructure
| Check | Result | Evidence |
|---|---|---|
| Deploy config | Unchanged | `git diff 3bcfe10..HEAD -- next.config.ts vercel.json src/proxy.ts` is empty, and there is no `vercel.json` or `vercel.ts`. |
| Env vars | None needed. None added. | No new `process.env` reads in `src/`. `.env.example` is unchanged. `.gitignore:34` `.env*` covers `.env` and `.env.local` (`git check-ignore -v`). |
| Migrations | None | `git diff 3bcfe10..HEAD -- supabase` is empty. |
| No service worker / PWA plugin | PASS | No `serviceWorker`, `next-pwa`, `serwist`, `workbox` or `vite-plugin-pwa` in `src/`, `public/` or `package.json`. |
| Uncached `/version.json` + foreground check | PASS (unchanged) | `src/app/version.json/route.ts:5-10` sends `Cache-Control: no-store` plus the CDN variants. `src/components/keep-current.tsx` is mounted at `src/app/layout.tsx:43`. `src/proxy.ts:38` lets `/version.json` through when signed out. |
| Do Not Touch | PASS | The builder's commits (`8f6c963`, `99bedc9`, `b5f20c0`, `a4847b5`, `9e4e83d`, `e1b263b`) touch only `e2e/talk-directions.mjs` and `src/app/talks/[id]/page.tsx`. In `page.tsx` the Add to calendar block (`:45-53`) is unchanged. No changes to masjid details, calendar lists, the tour, calendar files, feeds, organizer forms, auth/proxy, schema, hosting config, manifests or the test plan after the lock. |
| Test harness stays local | PASS | `e2e/talk-ics-lib.mjs:40` refuses a non-loopback Supabase URL before it uses the service key. SEC-1 also asserts `127.0.0.1:55421` (`e2e/talk-directions.mjs:390`). Fixtures are run-owned random UUIDs, checked for collisions, with cleanup (`:187-201`, teardown at the end of the file). The relay binds to `127.0.0.1` (`:148`), forwards only to the Supabase origin (`:99`) and answers CONNECT only for `maps.apple.com:443`, which it ends locally (`:135-145`). The self-signed fixture cert is trusted only inside the Playwright context (`:344-346`), and its key directory is deleted (`:169`). The local Auth signing key is read from the local container into memory only and is never logged (`:405-417`). |

## Checked, not confirmed
- **Lone-surrogate throw in `encodeURIComponent` (A10:2025, CWE-755), `page.tsx:34`.** A street with an unpaired UTF-16 surrogate would throw `URIError` and break the talk page. I don't think this can happen: Postgres `text` in UTF-8 cannot hold an unpaired surrogate, and only organizers can write addresses. I did not test it against the database.
- **App-wide security headers (CSP, X-Frame-Options / frame-ancestors, Referrer-Policy).** `next.config.ts` and `src/proxy.ts` set none, and this change does not alter that. Whether Vercel adds any in production was not checked, because the live site was not probed. This link gets no referrer regardless, because of `rel="noreferrer"`. This gap is pre-existing and not caused by this change.
- **Address in the outbound query string (ASVS v5.0.0-14.2.1).** By design: owner decision 2 and R3.2 make the masjid street and city the only data shared, and only when the viewer taps the link. It is not a credential or a talk detail.
- **Native handoff on a physical iPhone (MAN-1).** Device-only and outside what I can check.
- **SEC-2 round-4 result.** I reviewed the restored relay capture in code. The pass/fail result comes from Mizan's run, which is still going.

## Return-to-Builder
Not applicable (PASS).
