# Acceptance

Use the shared fixtures in [README.md](README.md). R2 failure-path coverage includes Apple Maps in the browser when the native handler is absent (AC-R2-1 and MAN-1) and loss of connectivity ([ED-1](edge-cases.md#ed-1--recover-from-an-interrupted-or-repeated-handoff)).

## AC-R1-1 — Show Directions under Where

R1.1 · e2e · P0 · Anyone with the repo.

- **Preconditions.** Confirmed and cancelled talk fixtures, organizer and active linked speaker sessions.
- **Steps.** As each role, open both talk pages.
- **Expected.** Each page has exactly one link named “Directions.” In the Where section the reading and visual order is masjid name, saved address, then Directions. The standard fixture shows `QA East Masjid`, `350 5th Ave` and `New York` there.

## AC-R1-2 — Omit Directions without a street address

R1.2 · integration · P0 · Anyone with the repo.

- **Preconditions.** Authorized session, confirmed variants with no assigned masjid, missing street with city `New York`, empty street with city `New York`, and street consisting of a space, tab, newline and nonbreaking space with city `New York`.
- **Steps.** Load each talk and inspect the page and its available links.
- **Expected.** Each page contains zero Directions links and zero focusable map handoff targets.

## AC-R2-1 — Open Apple Maps directions in a desktop browser

R2.2, R2.3, R2.4 · e2e · P0 · Anyone with the repo and internet.

- **Preconditions.** Standard talk in an authorized session, desktop Chromium and WebKit, with native Apple Maps handling unavailable. Use a fresh browser context for Apple Maps.
- **Steps.** In each browser open the talk, click Directions once, capture the initial navigation URL, and inspect the resulting Apple Maps view. If consent is shown, complete it in the test session and inspect the destination.
- **Expected.** The initial navigation is to `https://maps.apple.com/directions` with a single query parameter named `destination` that decodes to `350 5th Ave, New York`. Apple Maps on the web shows its directions view with that destination. Its display may normalize the address or show the landmark name if it resolves to that street address. Route planning is available without entering the destination again.

## AC-R2-2 — Use the same Apple Maps directions link across profiles

R2.2, R2.4 · integration · P0 · Anyone with the repo.

- **Preconditions.** Authorized local sessions and each address pair below. Use desktop Chromium and WebKit, iPhone Safari (WebKit), and Android Chrome (Chromium) browser profiles, including the mobile profiles’ browser identity and viewport. Intercept each outgoing handoff before sending the fixture address over the internet.
- **Steps.** For each saved address pair, open the same fixture talk in every profile. Record the Directions link URL and the initial navigation URL on activation. Compare them across profiles and parse the captured URL to check the path and query.
- **Expected.** For each fixture, every profile exposes and opens the identical URL. The portion of the URL before the query is exactly `https://maps.apple.com/directions`. There is one query parameter named `destination` and no fragment. The decoded value exactly matches the table, including the comma and space between street and city when a city is present.

| Saved street | Saved city | Expected destination |
| --- | --- | --- |
| `  350 5th Ave  ` | `  New York  ` | `350 5th Ave, New York` |
| `  350 5th Ave  ` | Missing, empty, or a space, tab, newline and nonbreaking space only, as three cases | `350 5th Ave` with no city or trailing separator |
| `  12 شارع النور، Unit #4 & Co. + 5%  ` | `  القاهرة  ` | `12 شارع النور، Unit #4 & Co. + 5%, القاهرة` with all literal characters preserved |

Provider references read on 2026-12-10. [Apple Maps URLs](https://developer.apple.com/documentation/mapkit/unified-map-urls), [Compatible browsers for Maps on the web](https://support.apple.com/en-us/120585).

## AC-R3-1 — Protect private or unavailable talks

R3.1 · integration · P0 · Anyone with the repo.

- **Preconditions.** Standard, draft, and missing talk fixtures. On the standard fixture replace the street and city with distinct private test strings `17 QA Private Lane` and `QA Private City`. Use separate organizer, uninvited signed-in, and signed-out contexts.
- **Steps.** Open the standard talk as the organizer for the positive control. Open the same talk signed out and then as the uninvited user. As the organizer request the draft and missing talks directly.
- **Expected.** The organizer sees exactly one Directions link on the standard talk. The signed-out visitor reaches sign-in. The uninvited user sees “This calendar is private.” Both denied responses have zero Directions links and zero occurrences of the saved street or city in the returned calendar content or browser-visible page. The draft and missing responses have zero Directions links.

## AC-R3-2 — Share only the destination on activation

R3.2, non-functional security and performance · integration · P0 · Anyone with the repo.

- **Preconditions.** Standard talk, authorized session, network capture including request headers, and location permission set to ask.
- **Steps.** Open the talk and let Where render. Scroll it into view, focus or hover over Directions without activating it, and observe traffic through load and a further two seconds. Then activate the link once and capture the initial Apple Maps request before it leaves the test browser.
- **Expected.** Where has the saved location and its Directions link together when the location details become usable. There are zero Apple Maps requests and zero requests for directions before activation. No Masjid Calendar geolocation prompt appears before or on activation. The initial handoff uses `https://maps.apple.com/directions` with only the `destination` parameter, which decodes to `350 5th Ave, New York`. Its URL, body and headers carry zero talk-page URLs, talk or user IDs, titles, speaker details, notes, session information or feed tokens. Apple Maps may request the viewer's location after the handoff.
