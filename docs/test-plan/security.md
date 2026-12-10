# Security tests

Standard: the `owasp-security` skill, which uses **OWASP Top 10:2025** and **ASVS 5.0** (requirement IDs cited from 5.0 only). The app has no AI features, so the LLM and Agentic Top 10 lists do not apply.

Test data and preconditions are defined in [README.md](README.md#test-data-local-database-only). The "not-found reply" is defined in [acceptance.md](acceptance.md).

## Surfaces and data flows

| Surface | Who can reach it | Data |
|---|---|---|
| The `Add to calendar` control on the talk page | Signed-in organizers and active linked speakers | Points at the file address |
| The file address (new) | Anyone can send a request to it | Talk title, speaker name, masjid address, topic, series, notes, talk page address |
| The sign-in redirect for a signed-out request | Anyone | Must carry no return target (decision 5) |
| The existing subscribed feed | Holders of a feed token | Must not unlock the file |

## Where each OWASP area is covered

| Area | Category | Tests |
|---|---|---|
| Access control | A01:2025 Broken Access Control | AC-R2-1 (open redirect), AC-R2-2 (matrix, feed token), AC-R2-3, AC-R1-2 (address), AC-R1-4 (data in the file), SEC-1 |
| Injection | A05:2025 Injection | AC-R2-4 (ids), SEC-2, SEC-3 |
| Authentication and sessions | A07:2025 Authentication Failures | AC-R2-1 steps 4–5, ED-1 step 3 |
| Exceptional conditions | A10:2025 Mishandling of Exceptional Conditions | AC-R2-2, AC-R2-4, SEC-4 |
| Misconfiguration and headers | A02:2025 Security Misconfiguration | SEC-1, SEC-3 |
| Vulnerable dependencies | A03:2025 Software Supply Chain Failures | SEC-5, SEC-7 |
| Secrets in the repo or bundle | A04:2025 Cryptographic Failures (the skill's checklist files secrets under A04) | SEC-6, SEC-7 |
| Sensitive data in logs | A09:2025 Security Logging and Alerting Failures | SEC-8 |

### SEC-1 Nobody else can get the file through a cache, another site or another HTTP method
- **Category:** A01:2025 Broken Access Control; A02:2025 Security Misconfiguration
- **Covers:** R2.8, R2, NF5 · **Type:** integration · **Priority:** P0 · **Runner:** anyone with the repo (the live cache check is in MAN-2)
- **Preconditions:** P-PROD-LOCAL. Signed in as O.
- **Steps:**
  1. As O, request T-JUL's file. Within 5 seconds, request the same address with no cookies, then as U.
  2. As O, request it with `Origin: https://evil.example`, and send an OPTIONS preflight from that origin.
  3. As O, send POST, PUT, PATCH and DELETE to the file address, then reload T-JUL's talk page.
- **Expected:**
  - Step 1:
    - The no-cookie request gets the sign-in page, and U gets the not-found reply. Neither contains `BEGIN:VCALENDAR`.
    - O's response has `no-store` in `Cache-Control` and no `Age` header.
  - Step 2: no `Access-Control-Allow-Origin: https://evil.example`, and no `*` together with `Access-Control-Allow-Credentials: true`.
  - Step 3:
    - None of the 4 methods answers 2xx with a `text/calendar` body.
    - The talk page shows the same title, speaker, masjid, times and confirmed status as before.

### SEC-2 Text in a talk can't add events or properties to the file
- **Category:** A05:2025 Injection (output encoded for its context: iCalendar TEXT, RFC 5545 §3.3.11)
- **Covers:** R1.5, R3.5 · **Type:** unit · **Priority:** P0 · **Runner:** anyone with the repo
- **Abuse:** An organizer, or a speaker through a topic title, writes text that closes the event and adds a second event or an attachment for everyone who downloads it.
- **Steps:** Produce the file for T-INJECT. Read the raw text, then the unescaped values.
- **Expected:**
  - Exactly 1 `BEGIN:VEVENT` line and exactly 1 `END:VEVENT` line.
  - No line starts with `ATTACH`, and no SUMMARY equals `Injected`.
  - The unescaped title and notes equal the source text, with each CR LF in the source as a line break.

### SEC-3 Response headers: no injection, safe file names, no weaker than the talk page
- **Category:** A05:2025 Injection (header injection); A02:2025 Security Misconfiguration (security headers)
- **Covers:** R1.2, R2 · **Type:** integration · **Priority:** P1 · **Runner:** anyone with the repo (repeated live in MAN-2)
- **Preconditions:** P-PROD-LOCAL. Signed in as O.
- **Steps:**
  1. Request the files of T-INJECT, T-LONG and T-SLASH, and read the raw headers.
  2. Request T-JUL's talk page and its file, and list these headers on each: `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`.
- **Expected:**
  - Step 1:
    - Each response is HTTP 200, with at most 1 `Content-Disposition` header and no `Set-Cookie` named `qa`.
    - Each file name given ends in `.ics`, is at most 255 bytes, and contains no CR, LF, `/`, `\` or unescaped `"`.
    - T-LONG's file title is its full 300-character title, then ` — Yusuf Ahmed`.
  - Step 2:
    - Every header in that list that the talk page sends is also on the file response, with the same value.
    - The file response has no `X-Powered-By`.

### SEC-4 Backend unavailable: fails closed, shows nothing internal
- **Category:** A10:2025 Mishandling of Exceptional Conditions (ASVS 5.0 16.5.1)
- **Covers:** R2 security note, decision 7 · **Type:** integration · **Priority:** P0 · **Runner:** anyone with the repo
- **Preconditions:** P-PROD-LOCAL. Signed in as O. Stop the local database (the local Supabase stack) while the app keeps running. Restart it afterwards.
- **Steps:** Request T-JUL's file address.
- **Expected:**
  - The reply is the sign-in page or the not-found reply (decision 7). It is not a 5xx error page.
  - The body has no `BEGIN:VCALENDAR` and no talk details.
  - The body has no stack trace and no database host or port.
  - The body contains none of: `ECONNREFUSED`, `postgres`, `supabase`, `PGRST`, `fetch failed`.

### SEC-5 Dependency scan (osv-scanner)
- **Category:** A03:2025 Software Supply Chain Failures
- **Covers:** NF1 · **Type:** integration (scan) · **Priority:** P0 · **Runner:** anyone with the repo, with `osv-scanner` installed (installing it needs the owner's approval)
- **Steps:** Run `~/.claude/skills/build/bin/security-scan.sh <repo> <repo>/docs/build/scans`. Read the `deps` line.
- **Expected:** `PASS    deps ...`, or `FAIL` where every finding is pre-existing.
  - A finding fails this test only if this change adds the vulnerable package or upgrades into it. That means its package@version is not in the base commit's lockfile.
  - Findings whose package@version is already in the base commit's lockfile are pre-existing. The QA report lists each one for the owner (package, version, advisory id, and the dependency that pulls it in), and they do not fail SEC-5.
  - `NOT RUN` is reported as NOT RUN, never as a pass, and goes in HANDOFF under External blockers.

### SEC-6 Secret scan (gitleaks, redacted)
- **Category:** A04:2025 Cryptographic Failures
- **Covers:** NF1, NF6 · **Type:** integration (scan) · **Priority:** P0 · **Runner:** anyone with the repo, with `gitleaks` installed (installing it needs the owner's approval)
- **Steps:** Use the same run as SEC-5. Read the `secrets` line.
- **Expected:** `PASS    secrets ...`.
  - `FAIL` fails this test. The report stays redacted.
  - `NOT RUN` is NOT RUN, never a pass.

### SEC-7 No new dependency, and no secrets in the client bundle
- **Category:** A03:2025 Software Supply Chain Failures; A04:2025 Cryptographic Failures
- **Covers:** D3 (owner decision 3), NF6 · **Type:** integration · **Priority:** P0 · **Runner:** anyone with the repo
- **Steps:**
  1. `git fetch`, then compare `package.json` and the lockfile between `origin/main` and the branch head.
  2. Make a production build. Search every file it serves to browsers for these values: the local `SUPABASE_SERVICE_ROLE_KEY` value, the string `service_role`, and O's and S's feed token values.
- **Expected:**
  - Step 1:
    - 0 entries added or changed in any dependencies section.
    - The lockfile's set of package names and versions is identical.
  - Step 2: 0 matches.

### SEC-8 Logs hold no tokens, cookies or emails
- **Category:** A09:2025 Security Logging and Alerting Failures
- **Covers:** NF1 · **Type:** integration · **Priority:** P1 · **Runner:** anyone with the repo
- **Preconditions:** P-LOCAL, with the server output captured to a file.
- **Steps:** Run AC-R2-2, AC-R2-4 and SEC-4 while capturing. Search the server output and the browser console output.
- **Expected:** 0 occurrences of:
  - O's, S's or U's email
  - any feed token value
  - any session cookie value
  - any string starting with `eyJ`
