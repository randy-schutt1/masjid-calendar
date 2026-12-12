# Edge cases

Empty values are covered in AC-R1-2 and AC-R2-2. Unicode and punctuation are covered in AC-R2-2. Session isolation is covered in SEC-1.

## ED-1 — Recover from an interrupted or repeated handoff

R2.2, R2.3, R2.4, R3.2, non-functional offline and retention · e2e · P1 · Anyone with the repo.

- **Preconditions.** Standard talk, authorized desktop browser, controlled provider network, and a read-only observation of application storage and writes.
- **Steps.** Start from a fresh talk page for each scenario. Delay the provider response by five seconds. In a second run go offline after loading the talk, click Directions, restore connectivity, return to the talk if needed, and activate again. In a third run click twice in quick succession. Return to the talk after each scenario and compare application storage and writes with an otherwise identical page view without activation.
- **Expected.** Each observed activation targets the same `https://maps.apple.com/directions` URL with one query parameter, `destination`, that decodes to `350 5th Ave, New York`. Offline, the Apple Maps directions view cannot load over the network. After restoration the next activation reaches the controlled Apple Maps response at the same URL. Where is usable on returning. There are zero application writes or stored records for Directions, zero history entries in Masjid Calendar, and zero provider attempts initiated by Masjid Calendar beyond the user's activations. Browser and provider history are outside the storage assertion.

## ED-2 — Keep a long destination intact across time zones and location denial

R2.2, R2.4, R3.2, non-functional security · integration · P1 · Anyone with the repo.

- **Preconditions.** Save the long-address fixture `12 ` followed by `Oak Avenue ` repeated 15 times and then `Suite 8`, with city `New York`. Use browser time zones America/New_York and Pacific/Auckland. Set location permission to denied for the calendar origin and intercept the provider.
- **Steps.** Open the talk and activate Directions in both time zones. Compare the received destination to the complete fixture.
- **Expected.** Both observations use the same `https://maps.apple.com/directions` URL with one query parameter named `destination`. It decodes to the entire 175-character street, a comma and a space, and `New York`, with zero truncation or extra calendar data. Masjid Calendar attempts zero geolocation requests and sends zero origin coordinates. A device's local time zone has no effect on the destination. The long fixture stress-tests the location display and handoff within a normal provider request size.
