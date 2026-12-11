# Talk directions requirements

## Summary

Masjid Calendar shows a Directions link under Where on a talk’s page when the masjid has a saved street address.\
People can open Apple Maps directions to that address with one tap.

**Platforms** Web app in iPhone Safari, Android Chrome, and desktop browsers.\
**Users** Invited organizers and active speakers linked to their sign-in.

Build and independent QA are in scope through Checkpoint 2.

## Owner decisions

At Checkpoint 1, the owner replied “Approve with trims”.

1. Drop the Android physical-device check (MAN-2). The owner has no Android phone available for that check.
2. Use one Apple Maps directions destination on every platform (`https://maps.apple.com/directions?destination=…`). Use the same link regardless of the browser or device. Skip device detection and Google Maps. The link opens Apple Maps when it handles the link and Apple Maps in the browser when the app cannot open it.

At Checkpoint 2 (QA round 2), the owner chose “A: amend tests”.

3. On a Mac, macOS hands an ordinary click or Enter on a `maps.apple.com` link to the Maps app, so desktop WebKit on the test Mac sends no browser request; a plain HTML link behaves the same. Browser tests therefore check, in WebKit, the link's exact URL (one `destination` value as in R2.4) and that an ordinary click and Enter activate the link; in Chromium they also check the navigation to that URL. The handoff to the Maps app, and Apple Maps in the browser when no app handles the link, stay device checks on the owner's iPhone (MAN-1). No Docker image or other download.

## R1 — Find directions under Where

**Checklist item 1** · **Must**

As a calendar viewer, I want to find Directions alongside the talk’s location so I can get there.

- **R1.1** A viewable talk with a saved street address shows exactly one link named “Directions” under Where, after the masjid name and address. This applies to confirmed and cancelled talks that the viewer can open.
- **R1.2** A talk with no assigned masjid or a missing, empty, or whitespace-only street address shows zero Directions links. A saved city alone is insufficient.
- **R1.3** Directions uses the existing talk page’s text style and link color, with an underline visible before hover. Keyboard navigation reaches the link, focus is visible, and Enter activates it. The link is tappable at narrow phone widths. A screen reader identifies it as a link named “Directions.”

## R2 — Open directions to the saved address

**Checklist item 1** · **Must**

As a calendar viewer, I want to open directions to the saved address in Apple Maps so I can choose a route.

- **R2.1** On an iPhone running iOS 18.4 or later with Apple Maps available and default link handling, tapping Directions opens Apple Maps in directions mode with the saved address as the destination.
- **R2.2** The same talk has the same Directions link in iPhone Safari, Android Chrome, and desktop browser profiles. The link uses `https://maps.apple.com/directions` with exactly one `destination` value.
- **R2.3** When an app does not handle the link, a supported browser opens the Apple Maps website in directions mode with the saved address as the destination.
- **R2.4** The destination is the saved street address followed by a comma, a space, and the saved city when present. Leading and trailing whitespace is ignored. A missing, empty, or whitespace-only city yields the street alone. Punctuation and non-Latin text arrive as part of the destination.

## R3 — Keep private calendar details private

**Checklist item 1** · **Must**

As an invited viewer, I want the map handoff to share only the destination so other calendar details stay private.

- **R3.1** A signed-out visitor is sent to sign in. A signed-in visitor without calendar access sees the private-calendar notice. Neither response reveals the Directions link or the saved address. A draft or missing talk has no Directions link.
- **R3.2** Opening a talk page makes zero requests to Apple Maps before activation. Activating Directions shares only the masjid’s street address and optional city as calendar data. Apple Maps receives no talk page address, talk or user identifier, speaker details, notes, session information, or feed token from Masjid Calendar.

## Non-functional requirements

- **Security and privacy.** Apply OWASP ASVS 5.0.0 access control and safe handling of outbound destinations to this feature. The calendar does not ask for the viewer’s location.
- **Accessibility.** Meet WCAG 2.2 AA for the Directions interaction.
- **Performance.** Make the link available with the talk’s location details. Loading the page makes zero extra requests for directions.
- **Offline and retention.** Directions require connectivity to open the provider. Masjid Calendar stores no directions history or new data for this feature.

## Out of scope

- Release is held for separate approval after Checkpoint 2.
- Native Android app handling and the Android physical-device check (MAN-2) are outside the approved scope. Android Chrome browser-profile coverage remains in scope.
- Map embeds, provider selection, in-calendar navigation, address editing, and Directions links on other screens are outside the single talk-page action.
