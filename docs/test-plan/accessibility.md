# Accessibility tests

Standard: **WCAG 2.2, Level AA**, as given in the `web-accessibility` skill (version 2.0) and its WCAG 2.2 quick reference. Owner decision 2 adds a stricter phone rule: under 640 px width, the control is at least 44 px tall. Where the `web-design-guidelines` skill (1.1.0) conflicts with a requirement, the requirement wins. For example, it asks for Title Case, but the text is fixed as `Add to calendar`.

**Screens:** the confirmed talk page (where the control is), and the cancelled talk page (where it must be absent, checked in AC-R1-1).

**Where each criterion is covered:**

| WCAG criterion | Test |
|---|---|
| 4.1.2 Name, Role, Value; 2.5.3 Label in Name | AC-R1-1 |
| 2.1.1 Keyboard; 2.1.2 No Keyboard Trap; 2.5.2 Pointer Cancellation | AC-R1-2 |
| 1.4.3 Contrast; 1.4.11 Non-text Contrast; 2.4.7 Focus Visible; 2.4.11 Focus Not Obscured; 2.5.8 Target Size | A11Y-1 |
| 1.4.10 Reflow; 1.4.4 Resize Text | A11Y-2 |

**Not tested separately:**
- 4.1.3 Status Messages: decision 6 rules out extra UI, so no status message appears.
- 1.4.12 Text Spacing: implied by A11Y-2.
- 2.2.2 Pause, Stop, Hide: A11Y-1 checks that no animation runs on the control.

**Preconditions for both tests:** P-LOCAL ([README](README.md#how-the-plan-is-run)), signed in as O, on T-JUL's page. If the app offers more than one colour scheme, run the colour checks in each.

### A11Y-1 Size, contrast and focus at desktop and phone widths
- **WCAG:** 2.5.8 (AA), 1.4.3 (AA), 1.4.11 (AA), 2.4.7 (AA), 2.4.11 (AA); owner decision 2
- **Covers:** R1 accessibility, decision 2 · **Type:** e2e · **Priority:** P0 · **Runner:** anyone with the repo
- **Steps:** At 1280×800 (Chromium) and at 375×812 (WebKit, iPhone profile):
  1. Measure the control's clickable box.
  2. Read the text colour and the effective background at rest, on hover (desktop) and on focus.
  3. Measure the contrast of the control's text and its icon (if it has one) against the control's background. Text is measured under 1.4.3, and the icon under 1.4.11, which the `web-accessibility` skill words as "UI components have 3:1 contrast". The outline border is not measured: the visible label identifies the control, so the border is not needed to identify it.
  4. Screenshot the control unfocused and focused, and measure the focus indicator against the colour next to it.
  5. Scroll so the control is at the top edge, then the bottom edge, of the viewport, and Tab to it each time.
  - Keyboard in the WebKit run: reach the control in steps 4 and 5 with Option+Tab instead of Tab, because Safari's default Tab key reaches only form fields unless "Press Tab to highlight each item" is on. The Chromium run uses plain Tab.
- **Expected:**
  - Step 1: at 1280 wide, at least 24 × 24 CSS px. At 375 wide, at least 44 CSS px tall and at least 24 CSS px wide.
  - Step 2: text contrast is at least 4.5:1 in each state. If the text is large (at least 18 px, or at least 14 px bold), at least 3:1.
  - Step 3: the text against the control's background is at least 4.5:1, or at least 3:1 if large (1.4.3). The icon against the control's background is at least 3:1 (1.4.11). If there is no icon, the icon value is not applicable.
  - Step 4: the screenshots differ in the control's area, and the indicator has at least 3:1 contrast.
  - Step 5: part of the control is visible each time, not covered by a sticky header, footer or the onboarding tour.
  - Throughout: 0 animations are running on the control after load, after hover, and 1 second after activation.

### A11Y-2 Reflow at 320 px and text at 200 %
- **WCAG:** 1.4.10 Reflow (AA), 1.4.4 Resize Text (AA)
- **Covers:** R1 accessibility · **Type:** e2e · **Priority:** P1 · **Runner:** anyone with the repo
- **Steps:**
  1. Set the viewport to 320×640.
  2. Separately, at 1280×800, set the page zoom to 200 %.
- **Expected:** In both:
  - The whole control and its full text `Add to calendar` are visible, with no clipping or ellipsis.
  - No horizontal scrolling is needed to reach it.
  - Activating it gives 1 `.ics` download.
