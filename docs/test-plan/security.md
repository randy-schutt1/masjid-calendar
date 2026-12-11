# Security

Category names follow the `owasp-security` skill's OWASP Top 10:2025. Requirement references use OWASP ASVS 5.0.0. The feature's boundaries are the private talk and location read, the stored address rendered as text and sent out on activation, and the release artifacts. [OWASP ASVS 5.0.0](https://asvs.owasp.org/).

## SEC-1 — Keep authorization and row-level reads scoped to the viewer

R3.1, non-functional security · integration · P0 · Anyone with the repo.

- **Mapping.** A01 Broken Access Control and A07 Authentication Failures. ASVS `v5.0.0-8.2.1`, `v5.0.0-8.2.2`, `v5.0.0-8.3.1`, `v5.0.0-7.4.1`.
- **Preconditions.** Standard talk, concurrent isolated organizer and uninvited sessions, a separate signed-out session, and the local data service using ordinary viewer identities.
- **Steps.** Warm the talk with the organizer session. Open its URL as the uninvited and signed-out viewers. For the relevant talk and saved-location reads, exercise the standing row-level policies with each viewer identity. Sign out the organizer in that context and reload the talk. Repeat with an expired test session.
- **Expected.** Authorized reads return the fixture. Row-level reads by uninvited and signed-out viewers disclose zero private talk and location rows. The warm authorized view discloses zero saved address or Directions data to either unauthorized session, including any page data sent to the browser. Logout and expiry lead to sign-in with zero fixture data.

## SEC-2 — Treat stored address characters as data

R2.2, R2.4, R3.2, non-functional security · integration · P0 · Anyone with the repo.

- **Mapping.** A05 Injection and A01 Broken Access Control. ASVS `v5.0.0-1.2.1`, `v5.0.0-1.2.2`.
- **Preconditions.** Authorized session and a saved street containing literal `12 <b>QA</b> #4 & marker=QA_ADDRESS` with city `New York`. Intercept the provider handoff.
- **Steps.** Inspect the rendered street, then activate its Directions link on desktop, iPhone Safari and Android Chrome profiles. Check the effective navigation URL and parsed query.
- **Expected.** The complete street displays as text, with zero elements generated from its markup-like characters. Each handoff targets `https://maps.apple.com/directions` with a single query parameter named `destination` and no fragment. It decodes to `12 <b>QA</b> #4 & marker=QA_ADDRESS, New York`. The stored text creates zero separate request fields, redirects or executable content.

## SEC-3 — Check privacy controls and security headers

R3.1, R3.2, non-functional security · integration · P1 · Anyone with the repo.

- **Mapping.** A02 Security Misconfiguration and A09 Security Logging and Alerting Failures. ASVS `v5.0.0-3.4.5`, `v5.0.0-14.2.3`, `v5.0.0-14.2.5`, `v5.0.0-16.2.5`.
- **Preconditions.** Base and candidate production-mode builds with equivalent local config, standard talk, and authorized and unauthorized sessions. Capture response and outgoing request headers and local application logs.
- **Steps.** Compare the talk page and denied responses on the base and candidate. Activate Directions on the candidate, then inspect the request and the new log entries. Use only disposable credentials in the fixture.
- **Expected.** Existing security headers and private-response cache protections are present with equivalent protection. Zero public cache responses contain private talk data. The initial Apple Maps navigation sends zero private talk-page URLs or identifiers in the effective referrer. Directions contributes zero log entries containing the raw destination, talk detail markers, credentials, session values or feed token. Routine logs from loading the calendar page are compared separately against the base.

## SEC-4 — Dependency scan

Non-functional security · integration · P0 · Anyone with the repo and scanner.

- **Mapping.** A03 Software Supply Chain Failures. OWASP Top 10:2025.
- **Preconditions.** Dependency manifests and lockfiles at the candidate and base commits, with `osv-scanner` available and its advisory data reachable.
- **Steps.** Run `~/.codex/skills/sahil/bin/security-scan.sh` for both revisions under comparable conditions. Record dependency findings by package, version and advisory.
- **Expected.** Zero vulnerable packages or advisory findings introduced by additions or upgrades in the candidate. Report findings already present on the base to the owner as pre-existing. A scanner that did not run is **NOT RUN**.

## SEC-5 — Redacted secret scan and client artifact check

R3.2, non-functional security · integration · P0 · Anyone with the repo and scanner.

- **Mapping.** A02 Security Misconfiguration and A04 Cryptographic Failures. ASVS `v5.0.0-14.2.1` for inadvertent credential exposure in the outbound request, also exercised in AC-R3-2.
- **Preconditions.** Candidate checkout, `gitleaks` available, and built publicly served client assets. Use disposable, distinct values for the local service credential, session and feed-token checks.
- **Steps.** Run `~/.codex/skills/sahil/bin/security-scan.sh` and inspect the redacted `gitleaks` result. Inspect the public assets and the signed-out response for those private values and fixture data.
- **Expected.** Zero confirmed secret findings in the scan and zero private credentials, session or feed tokens, or fixture-address values in public assets or signed-out responses. Record only redacted results. A scanner that did not run is **NOT RUN**.
