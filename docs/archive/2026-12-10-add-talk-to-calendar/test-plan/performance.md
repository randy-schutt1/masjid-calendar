# Performance tests

The requirements set **no performance target**, because the file holds one event. One check makes sure the new control doesn't make the talk page jump. It uses the Core Web Vitals "good" threshold for CLS as the official source states it.

The check is a **lab measurement, used as a pre-release proxy**. The app collects no field data.

Source: https://web.dev/articles/vitals, read 2026-12-10. It gives CLS 0.1 or less, at the 75th percentile of page loads.

No target is set for LCP, INP/TBT or file delivery time. The requirements give none, and the Lighthouse checks in the earlier draft were dropped at the owner's request.

### PERF-1 The talk page does not shift when the control appears
- **Covers:** NF3, decision 2 (control under the title) · **Type:** e2e · **Priority:** P1 · **Runner:** anyone with the repo
- **Preconditions:** P-PROD-LOCAL ([README](README.md#how-the-plan-is-run)). Signed in as O. Chromium, because WebKit does not report layout shifts. Viewports 1280×800 and 375×812.
- **Steps:**
  1. Load T-JUL's talk page.
  2. Sum the layout-shift values without recent input, from navigation to 5 seconds after load.
  3. Record the control's position at first paint and at 5 seconds.
- **Expected:**
  - At each viewport, the sum is at most 0.1.
  - The control's top-left corner moves by 0 CSS px.
