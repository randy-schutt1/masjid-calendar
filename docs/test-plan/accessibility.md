# Accessibility

Use WCAG 2.2 Level AA and the `web-accessibility` skill (version 2.0). The `web-design-guidelines` skill supplies Vercel Web Interface Guidelines (skill version 1.1.0, snapshot `434b7f9`) for visible focus, link semantics, touch and reduced motion. WCAG thresholds follow the W3C Recommendation, read 2026-12-10. [WCAG 2.2](https://www.w3.org/TR/WCAG22/), [Vercel Web Interface Guidelines snapshot](https://github.com/vercel-labs/web-interface-guidelines/blob/434b7f91364665f2f733b310ec54809bf8f37937/command.md).

## A11Y-1 — Link semantics, keyboard and narrow-screen tap

R1.1, R1.2, R1.3, R3.1, non-functional accessibility · e2e · P0 · Anyone with the repo.

- **Criteria.** 1.3.1 Info and Relationships, 1.3.2 Meaningful Sequence, 2.1.1 Keyboard, 2.1.2 No Keyboard Trap, 2.4.3 Focus Order, 2.4.4 Link Purpose (In Context), 2.4.11 Focus Not Obscured (Minimum), 2.5.3 Label in Name, 2.5.8 Target Size (Minimum), 4.1.2 Name, Role, Value.
- **Preconditions.** Standard talk, authorized session, interceptable provider navigation in Chromium, desktop Chromium and desktop WebKit on the test Mac, and a 320 CSS px wide mobile profile in each engine. Also prepare an addressless talk and the denied sessions from AC-R3-1. Owner decision 3: macOS hands an ordinary click or Enter on a `maps.apple.com` link in WebKit to the Maps app, so WebKit sends no browser request.
- **Steps.** Inspect the accessibility tree for Where, its content order, and Directions, and read the link's URL. On Chromium Tab to the link, Tab past it and back, then press Enter. In WebKit, use Option+Tab for links, or use Safari's setting to highlight each item with Tab; move past the link and back, then press Enter. Scroll and repeat with the link near the viewport edge. On each mobile profile measure the hit area and tap Directions once. Check that the absent and denied states expose no Directions entry or stray focus stop.
- **Expected.**
  - The accessibility tree has one link with name “Directions” after the address in Where. Keyboard focus enters and leaves it in reading order in both engines, and its target is never fully covered when focused.
  - In both engines the link's URL before the query is exactly `https://maps.apple.com/directions`, with exactly one query parameter, `destination`, that decodes to `350 5th Ave, New York` as R2.4 defines, and no fragment.
  - **Chromium.** Enter produces exactly one navigation to that URL. At 320 CSS px one touch produces exactly one navigation to the same URL.
  - **WebKit.** Enter activates the focused link exactly once: the browser's own link activation proceeds and is not cancelled by the page, the talk page starts zero navigations or requests to any other URL, and zero page errors are raised. At 320 CSS px one touch activates the same link with the same evidence. Whether a request to Apple Maps leaves WebKit is not asserted; the Maps app handoff and the browser fallback are [MAN-1](manual-device.md#man-1--iphone-apple-maps-and-safari-fallback).
  - The hit area is at least 24 by 24 CSS px, or meets the WCAG spacing exception under which a 24 CSS px diameter circle centered on an undersized target overlaps no other target or such circle.
  - The absent and denied states have zero Directions entries in the accessibility tree and tab order.

## A11Y-2 — Focus appearance, readable layout, motion and screen reader speech

R1.3, non-functional accessibility · manual · P1 · Anyone with the repo and desktop VoiceOver or NVDA.

- **Criteria.** 1.4.1 Use of Color, 1.4.3 Contrast (Minimum), 1.4.4 Resize Text, 1.4.10 Reflow, 1.4.11 Non-text Contrast, 2.4.7 Focus Visible, and 4.1.2 Name, Role, Value. Use the Vercel reduced-motion check for any new motion.
- **Preconditions.** Standard and ED-2 long-address talks, authorized local account, desktop browser with contrast inspection and a screen reader.
- **Steps.** Before hovering, compare the link’s text style and color to the existing talk page’s text style and link color. Inspect the link and its focus indicator with a contrast tool. Zoom to 200%, then inspect the Where area at a 320 CSS px viewport. Switch focus into and out of Directions at both sizes in default and any app-supported alternate color schemes. Enable OS reduced motion and repeat. Read Where with the screen reader and use its link navigation to find Directions.
- **Expected.** Normal link text has at least 4.5:1 contrast and large link text has at least 3:1 under WCAG's large-text definition. The keyboard focus indicator is visible and has at least 3:1 contrast where color identifies the focused state. Directions uses the existing talk page’s text style and link color. An underline is visible before hover. Both addresses and the full control remain available at 200% and at 320 CSS px without horizontal scrolling within Where. Reduced-motion mode presents zero nonessential Directions animations. Speech identifies “Directions” as a link and Where gives its location context.
