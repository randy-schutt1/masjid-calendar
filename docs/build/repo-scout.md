# Repository scout — Masjid Calendar Directions

**Recommendation.** Borrow the existing app’s address and link patterns for a single HTTPS Directions link under Where. Use a Google Maps directions URL for cross-platform handoff. Add no dependency and fork no repository.

**Owner’s catalog.** Read `Catalog!A1:K1000` through the Google Sheets connector, including cell hyperlinks. The range contained 98 populated entries after the header, with 0 direct GitHub repository links and 0 entries graded. All 98 entries lacked a direct repository link. The map-related search hits described learning maps and mind maps, so none warranted a GitHub name search. [AI_Tools_Skills_Catalog](https://docs.google.com/spreadsheets/d/109_M_M0_EBvm6mXXNPjAyJKkJpLKNVKHEc6U-M531vg/edit)

## Reuse candidates

Repository metadata came from individual `gh api` calls on December 10, 2026, Eastern time. Push times are UTC.

| Name | URL | Stars | License | Last push | Status | Verdict | Reason | Checklist items it serves |
| --- | --- | ---: | --- | --- | --- | --- | --- | --- |
| Masjid Calendar | [Owner repository](https://github.com/randy-schutt1/masjid-calendar) | 0 | No SPDX license reported | 2026-12-10 19:51 | ok | borrow | Reuse the owner's authorized talk-to-masjid data and the masjid page's plain external Directions anchor as a UI pattern. The owner can reuse their own code. | Directions under Where |
| Next.js | [vercel/next.js](https://github.com/vercel/next.js) | 144,059 | MIT | 2026-12-11 02:36 | ok | skip | The installed framework already serves the talk page. A standard anchor suffices for the handoff. | Talk page |
| Leaflet | [Leaflet/Leaflet](https://github.com/Leaflet/Leaflet) | 46,053 | BSD-2-Clause | 2026-12-09 12:45 | ok | skip | Provides an interactive map on the page. The feature only needs to open directions. | Maps handoff |
| MapLibre GL JS | [maplibre/maplibre-gl-js](https://github.com/maplibre/maplibre-gl-js) | 12,291 | NOASSERTION | 2026-12-10 13:22 | ok | skip | Provides browser map rendering. A directions URL supplies the handoff. | Maps handoff |
| Google Maps JS API Loader | [googlemaps/js-api-loader](https://github.com/googlemaps/js-api-loader) | 452 | Apache-2.0 | 2026-12-07 06:53 | ok | skip | Loads a browser SDK. Google Maps documents a plain HTTPS directions URL that needs no API key. | Maps handoff |
| React Google Maps | [visgl/react-google-maps](https://github.com/visgl/react-google-maps) | 1,966 | MIT | 2026-12-08 07:31 | ok | skip | Provides React wrappers for embedded maps and API access. | Maps handoff |
| OSRM | [Project-OSRM/osrm-backend](https://github.com/Project-OSRM/osrm-backend) | 8,282 | BSD-2-Clause | 2026-12-11 01:15 | ok | skip | A routing backend would duplicate route calculation the maps provider already performs. | Route to the masjid |

## Existing app patterns

- The talk page’s **Where** section already uses the related masjid’s address and city from the signed-in visitor’s `getEvent()` query. The related masjid and its address fields can be null. The organizer form trims address fields and stores empty values as null. Calendar export also treats whitespace-only legacy values as blank. [Talk page](../../src/app/talks/%5Bid%5D/page.tsx), [data query](../../src/lib/data.ts), [organizer fields](../../src/lib/entities.ts), [calendar export](../../src/lib/ical.ts)
- The masjid detail page uses a plain external **Directions** anchor with `rel="noreferrer"` and address encoding. Its Apple Maps `q` parameter opens a search. Reuse the link pattern with a directions endpoint. Offer the link when the street address has text after trimming, append the city when available, and send only that encoded destination to the provider. [Masjid page](../../src/app/masjids/%5Bid%5D/page.tsx)
- Google documents `https://www.google.com/maps/dir/?api=1&destination=…` for opening route directions. Google Maps handles the link in its iOS or Android app when available, with a browser fallback. Apple documents `https://maps.apple.com/directions?destination=…` for native Apple Maps on iOS 18.4 and later. Google’s universal URL is the recommended default for one link across phones and desktops. Native handoff and fallback remain device checks after Checkpoint 1. [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started#directions), [Apple Maps URLs](https://developer.apple.com/documentation/mapkit/unified-map-urls.md)

## License flags

- **MapLibre GL JS** — GitHub returned `NOASSERTION`. Treat it as unlicensed for this scout. Ideas only.
- **Masjid Calendar** — GitHub returned a null license for the existing private project. This finding applies to third-party redistribution, while the owner can reuse patterns within the original project.
- **Forge’s vendored Vercel web design guidelines** — existing verdict reports no upstream license file. Keep the existing copy private and unmodified.
- No copyleft candidates appeared in the graded set.

## Sources

1. **Owner catalog.** Read successfully and counted from a scratch export using Python. [Catalog](https://docs.google.com/spreadsheets/d/109_M_M0_EBvm6mXXNPjAyJKkJpLKNVKHEc6U-M531vg/edit)
2. **Forge vetted skills.** `~/projects/forge/claude-skills/SOURCES.md` was readable. Its existing verdict takes `web-accessibility` as a locally vendored MIT reference for later QA and `web-design-guidelines` as an existing private, unmodified copy because the upstream repository lacks a license file. Neither provides the maps handoff.
3. **skills.sh.** Directory and targeted maps-directions discovery yielded no handoff candidate. [Skills directory](https://www.skills.sh/)
4. **GitHub Top 100.** Read the README and the overall, TypeScript and JavaScript star lists via `gh api`. Next.js and Leaflet surfaced. The TypeScript list supplied no directly relevant candidate. Additional mapping and routing candidates were checked individually via `gh api`. [GitHub Ranking](https://github.com/EvanLi/Github-Ranking)
5. **Trendshift.** The public daily listing loaded and yielded no directly relevant repository. [Trendshift](https://trendshift.io/)

All requested discovery sources were accessible.

## Needs the owner

No install, download, or additional owner input is needed for the recommended reuse. Implementation, QA execution, and release remain deferred until after Checkpoint 1.
