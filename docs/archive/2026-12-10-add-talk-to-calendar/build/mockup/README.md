# Mockup: Add to calendar

Open `index.html` from disk. Bottom bar switches placement, screen and width.

## Screens (talk page, `/talks/[id]`)

| Screen | Requirements |
|---|---|
| Upcoming confirmed talk | R1.1, R1.2 |
| Past confirmed talk | R1.1 (past talks keep the control) |
| Cancelled talk, no control | R1.4 |
| Long Arabic title (wraps, right-to-left) | R3.5 (layout only) |
| Speaker "To be announced" | R1.5 (page side only) |
| File address: not found (plain text `Talk not found.`) | R2.2, R2.4, R2.5, R2.6 |
| Click on the button: simulated download note | R1.2 |

The mockup copies the page's real markup and the app's tokens and `outline` button (32 px high, calendar-plus icon). Everything except the button is unchanged.

## Options (owner picks)

- **A, directly under the title (planner recommends):** first thing seen, one tap on a phone without scrolling; sits apart from the details it acts on.
- **B, inside the "When" block under the times:** sits next to the date it adds; on a phone it drops below the times, a little further down; in the two-column desktop layout it makes the When column taller than Where.

## Not shown

- R1.3, R3.1 to R3.4: the iPhone Calendar sheet, Apple and Google Calendar imports are device or other-app behaviour. The mockup only notes the download.
- R2.1 and R2.3: sign-in redirect uses the existing sign-in page (unchanged), and removal/deactivation has no screen of its own.
- R1.6 and R2.7, R2.8: file contents and headers, nothing to draw.
- Loading and error states: the control is a plain link and the browser shows the download; no in-app loading or error UI is added.

## Accessibility notes

- Control is a native link with visible text `Add to calendar`; the icon is hidden from screen readers. Focus uses the app's existing ring.
- Height is 32 px, above the WCAG 2.2 24 px minimum; below Apple's 44 pt guidance for iPhone. If a larger touch target is wanted on the phone, use the `lg` size (36 px) or a taller one on small screens (the owner's call; not drawn).
- Contrast: button text is the app's foreground colour on its background, far above 4.5:1. The outline border is light (about 1.2:1), same as every outline button in the app; the text and icon identify the control. My estimate for the page's grey "muted" text is about 4.6:1, existing and out of scope. These ratios were estimated by eye from the token values, not computed with a tool (no shell in this role).
- Design skills: `web-accessibility`, `ui-ux-pro-max` and `web-design-guidelines` were read from the repo copy of the skills; `frontend-design` loaded. `swiftui-pro` and `ios-accessibility` not needed (web only).
- Sample content only (titles, dates, Hijri line shown as the label "Hijri date" instead of a computed date).
