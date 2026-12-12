# Talk directions mockup

Open [index.html](index.html) from disk. Use **Preview state** and **Device preview** at the bottom. Both selectors belong to the prototype. The default is a confirmed talk in the iPhone app-handoff preview. The page uses synthetic examples, the calendar’s existing layout and pattern, and embedded copies of its Figtree and Fraunces fonts.

## Screens and states

| Screen or state | Requirements | What to look for |
| --- | --- | --- |
| Confirmed talk, cancelled talk | R1.1, R1.3, R2.4 | Directions sits below the address. Confirmed also shows Add to calendar. |
| Street only, long address | R1.1, R1.3, R2.4 | A street works on its own. The long fixture wraps and keeps punctuation and Arabic text in the destination. Edge spaces are trimmed. |
| City only, empty street, whitespace street, no masjid | R1.2 | Where shows the available location details. Directions is absent. |
| Apple Maps app preview | R2.1, R2.2, R2.4, R3.2 | Select iPhone · app and open Directions to see the app handoff and destination. |
| Apple Maps browser preview | R2.2, R2.3, R2.4, R3.2 | Open Directions with iPhone · browser, Android · browser, or Desktop · browser selected to see the browser handoff and destination. |
| Signed out, private calendar | R3.1 | Sign-in screen or private-calendar notice. Both omit talk content and the address. |
| Draft talk, missing talk | R3.1 | Both show the same 404. |
| Loading talk | R3.2 | The existing talk skeleton appears before the private talk details. |

## Approved design

Use one underlined link in the existing green under Where. The row gives the link a 44 px tap area and adds a line of height to the location block.

The app uses the same `https://maps.apple.com/directions?destination=…` link on every platform. Apple Maps handles the link where available, with Apple Maps in the browser as the fallback.

## Contrast as drawn

Ratios use the WCAG relative luminance formula `(Llighter + 0.05) / (Ldarker + 0.05)` after linearizing the sRGB values. The header pattern row uses the brightest overlap of two 9% white strokes.

| Use | Foreground / background | Ratio |
| --- | --- | --- |
| Main text on white and off-white | `#091f1a` / `#ffffff`, `#fdfaf4` | 17.18:1, 16.49:1 |
| Muted text on white and off-white | `#556862` / `#ffffff`, `#fdfaf4` | 5.93:1, 5.69:1 |
| Link and dark focus indicator on white and off-white | `#005e4a` / `#ffffff`, `#fdfaf4` | 7.78:1, 7.47:1 |
| Talk badge | `#0c362b` / `#f5eee0` | 11.53:1 |
| Cancelled badge | `#a01426` / `#fcebec` | 6.95:1 |
| Light text and header focus indicator on solid and patterned green | `#fdfaf3` / `#005e4a`, `#2c7a69` | 7.46:1, 4.92:1 |
| Preview button on hover | `#462d0b` / `#f7e6c3` | 10.40:1 |
| Interactive outlines on white, off-white, and button hover fill | `#2c826b` / `#ffffff`, `#fdfaf4`, `#f7e6c3` | 4.65:1, 4.47:1, 3.78:1 |

The star, colored rule, and skeleton are decorative. Directions uses a native link with a visible focus outline. The simulated handoff uses a native dialog. Escape and Back to talk restore focus to Directions.

## Evidence limits

Directions opens a local Apple Maps preview dialog. It shows the preview mode and destination. The device selector sets the presentation width to 393 CSS px for iPhone and 360 CSS px for Android, and shows the full layout for desktop. Existing calendar navigation, sign-in controls, and Add to calendar are visual context.

Physical-device handoff, browser fallback, offline behavior, destination encoding, production access control, and request privacy require the implemented link and a test build. This standalone prototype has no external assets or network calls. Browser rendering, assistive-technology interaction, and real device behavior are unverified.
