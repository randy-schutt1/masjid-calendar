# Physical phone checks

iOS decides whether Safari opens the native Apple Maps app or the Apple Maps website. AC-R2-2 captures the link in browser automation. The native app switch and the outcome when iOS leaves the URL in Safari require a physical iPhone. Use an approved build accessible over HTTPS with the standard fixture and a test organizer or linked speaker sign-in. Record the OS and browser versions, build, handler state, and result per scenario. Redact credentials and identifiers in evidence.

## MAN-1 — iPhone Apple Maps and Safari fallback

R1.3, R2.1, R2.3, R2.4, non-functional privacy and accessibility · manual · P0 · Requires an iPhone and authorized calendar sign-in.

- **Preconditions.** iPhone on iOS 18.4 or later, Safari, internet, and Apple Maps available with default link handling. For the fallback use a test iPhone on iOS 18.4 or later where Apple Maps is unavailable or iOS leaves the link in Safari. Use the same approved build and fixture.
- **Steps.** With default Apple Maps handling, open the standard talk in Safari and tap Directions once. Identify the foreground app and inspect the destination. If Apple Maps requests location permission, decline it and check that the destination remains selected. On the fallback device repeat from the same talk. Identify the website in Safari and inspect its destination. Restore any device settings changed for the test.
- **Expected.** One tap opens Apple Maps in directions mode for `350 5th Ave, New York` with default Apple Maps handling. In the fallback case Safari opens the Apple Maps website in directions mode with the same destination. A normalized address or landmark label is acceptable when it resolves to that street address. In both cases the destination is prefilled. Any Apple Maps location prompt appears after the handoff.
- **Handoff evidence.** Report native and fallback independently with the actual foreground app or browser and destination. List any untested handler scenario as NOT RUN with the missing device state.
