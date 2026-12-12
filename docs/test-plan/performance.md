# Performance

The good Core Web Vitals cutoffs are LCP ≤ 2.5 seconds, INP ≤ 200 milliseconds, and CLS ≤ 0.1, evaluated at the 75th percentile separately for mobile and desktop. This plan uses a pre-release lab proxy. Source read 2026-12-10. [Web Vitals](https://web.dev/articles/vitals).

## PERF-1 — Authenticated talk-page Web Vitals

R1.1, R3.2, non-functional performance · e2e · P1 · Anyone with the repo.

- **Preconditions.** Production-mode build, standard talk and authorized session on a local test service. Use Chromium DevTools performance measurement or a browser automation collector of actual LCP, INP and CLS. Use unthrottled desktop and mobile emulation at 390 by 844 CSS px with 4× CPU slowdown, 150 ms latency, 1.6 Mbit/s download and 750 kbit/s upload. Record the browser version, machine and applied profile. Intercept the Apple Maps navigation so the timings measure the talk page.
- **Steps.** Collect five cold page loads per profile, retaining only the sign-in state between runs. In each run wait for Where, use a real pointer interaction inside Where while the page is open, then activate Directions. Capture the three metrics for the talk document. If a metric is missing, repeat the run with interaction tracking enabled. Compute a separate nearest-rank 75th percentile for each profile and metric.
- **Expected.** Both profiles have LCP ≤ 2.5 seconds, INP ≤ 200 milliseconds, and CLS ≤ 0.1. The Directions link is available when Where shows the saved location, and capture shows zero Apple Maps requests and zero requests for directions before activation. Record missing metrics as NOT RUN if measurement remains unavailable.
