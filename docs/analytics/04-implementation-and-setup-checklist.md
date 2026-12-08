# D & E. Implementation Report and Setup & Credentials Checklist

## 1. Implementation Report (Deliverable D)

### Files Created
- [`analytics/config.json`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/analytics/config.json) — Network identity (`network_id`, `network_name`, `platform`, `production_host`, `official_domains`) and live public analytics IDs (`gtm_container_id: "GTM-WK33B9XB"`, `ga4_measurement_id: "G-4T64W3ZT64"`, `clarity_project_id: "zpqhkgrupz"`).
- [`analytics/taxonomy.json`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/analytics/taxonomy.json) — Unified multi-network event taxonomy (32 events, 46 parameters + 7 global context dimensions).
- [`analytics/gtm_container.py`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/analytics/gtm_container.py) — Parameterized GTM Container v2 generator reading `config.json` and `taxonomy.json`.
- [`analytics/gtm-container.json`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/analytics/gtm-container.json) — Importable GTM container for Bengaluru Metro Guide (2 tags, 1 trigger, 57 variables; `Const - GA4 Measurement ID` = `G-4T64W3ZT64`, container `GTM-WK33B9XB`), imported & published as **Version 2**.
- [`analytics/apply_analytics.py`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/analytics/apply_analytics.py) — Deterministic HTML metadata injector (`pmg-net`, `pmg-gtm`, `pmg-clarity`, station masthead `data-track`, `404.html`, asset cache-buster `?v=`).
- [`analytics/check_analytics.py`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/analytics/check_analytics.py) — Static validator verifying SEO tags, zero unconsented third-party scripts, taxonomy adherence, `pmg-net`/`pmg-ctx`, `gtm-container.json`, `privacy.html`, and `sitemap.xml`.
- [`analytics/test/analytics.unit.test.mjs`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/analytics/test/analytics.unit.test.mjs) — Automated Node.js unit & DOM-simulation suite (9 tests).
- [`analytics/test/chrome_e2e.mjs`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/analytics/test/chrome_e2e.mjs) — Headless Google Chrome CDP E2E validation suite (22 checks).
- [`docs/analytics/01-technical-audit-report.md`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/docs/analytics/01-technical-audit-report.md) through [`06-operations-and-governance.md`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/docs/analytics/06-operations-and-governance.md).

### Files Modified
- [`assets/site.js`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/assets/site.js) — Added `window.PMGAnalytics` provider-agnostic service, `pmg-net` network & environment detection, localized `en`/`kn`/`mr` consent banner, config-driven `official_domains` check, `mobile_menu_open`/`mobile_menu_close` events, Aadhaar/email/phone PII scrubber, and fixed `providers` hoisting bug.
- [`privacy.html`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/privacy.html) — Added DPDP Act 2023 disclosures, GA4 + Clarity cookie & retention table, data processor links, under-18 notice, and `#reset-choice` button.
- `404.html` + 204 content HTML pages — Injected `<meta name="pmg-net">`, added `data-track="station_directions_click"` to masthead Google Maps links across 176 station pages, wired `404.html` (`content_group: "404"`), and updated asset version query string to `?v=230f6c3087`.

### Dependencies & Environment Variables
- **Runtime third-party dependencies added:** None (`0` npm runtime dependencies; `site.js` remains vanilla JS).
- **Environment variables supported (optional overrides, never secrets):**
  - `PMG_GTM_ID` (`GTM-[A-Z0-9]{4,12}`)
  - `PMG_GA4_ID` (`G-[A-Z0-9]{4,14}`)
  - `PMG_CLARITY_ID` (`[a-z0-9]{6,14}`)

---

## 2. Setup and Credentials Checklist (Deliverable E)

| Integration / Component | Classification | Current State & Required Manual Actions |
| --- | --- | --- |
| **Provider-agnostic `PMGAnalytics` service & multi-network taxonomy** | **Implemented and verified** | Validated by `check_analytics.py` (0 errors), `analytics.unit.test.mjs` (9/9), and `chrome_e2e.mjs` (22/22). |
| **DPDP consent banner (`en` / `kn`) & `privacy.html` disclosures** | **Implemented and verified** | Banner renders cleanly on staging builds in EN & KN; stays hidden in production while IDs are empty. |
| **Station, Planner, Map, Menu, Outbound & 404 tracking** | **Implemented and verified** | Tested locally in headless Chrome with stubbed GTM/Clarity; zero duplicate events, zero PII leaks. |
| **Google Analytics 4 (`bengaluru.metroguide.app`)** | **Implemented and verified (live)** | Property `568144691` + Web Stream `16502357889` (`G-4T64W3ZT64`) created under `Mobile Utility`; Enhanced Measurement configured; 14-month retention; Google Signals OFF; 41/41 Custom Dimensions & 5/5 Custom Metrics registered; Key Events (`journey_result_view`, `app_download_click`) marked; Search Console linked. Duplicate property `568196794` moved to Trash Can. Live Realtime verified (`network_id=bengaluru`, 12 event types ingested). |
| **Google Tag Manager (`bengaluru.metroguide.app`)** | **Implemented and verified (live)** | Web container `GTM-WK33B9XB` (`326644890`) created; `analytics/gtm-container.json` imported (60 added: 2 tags, 1 trigger, 57 user vars) and published as **Version 2 (Live)**. Confirmed live HTTP 200 delivery + GA4 `g/collect` HTTP 204 beacons. |
| **Microsoft Clarity (`bengaluru.metroguide.app`)** | **Implemented and verified (live)** | Project `zpqhkgrupz` created; Masking set to Balanced; Cookies ON; `u.clarity.ms/collect` HTTP 204 confirmed and **3 live sessions/recordings** observed in Clarity UI (initial dashboard aggregation in progress). |
| **Google Search Console (`bengaluru.metroguide.app`)** | **Implemented and verified (live)** | Root Domain property `sc-domain:metroguide.app` verified via Wix DNS TXT (`Xl5gaUcDUvY-eT5KhcSeW0wORoWB1TLgBgEwUNtcIeU`). URL-prefix `https://bengaluru.metroguide.app/` verified via HTML tag; `/sitemap.xml` submitted (**Success**, **205 discovered pages**); indexing requested for `/` and `/plan/`; linked to GA4 `568144691`. |
| **Google Play Console Store Acquisition (`play_live: false`)** | **Awaiting manual configuration / app launch** | Play listing not yet live (`Coming soon to Google Play`). Once Play listing publishes, update `pune_metro/apps/bengaluru/site/config.json` (`play_live: true`) and rebuild to activate store badges, sticky banner, and `/app/?get=qr`. |
| **Looker Studio Dashboards (City & Cross-Network)** | **Awaiting account access / live data** | Architecture specified in `02-analytics-architecture.md`; connect GA4 + GSC properties after 24–48h of live data. |

---

## 3. Step-by-Step Account Configuration Guide

### A. Google Analytics 4
1. [analytics.google.com](https://analytics.google.com) › Admin › **Create › Property**: Name `Bengaluru Metro Guide`, Time zone `India`, Currency `Indian rupee (INR)`.
2. **Data streams › Add stream › Web**: `https://bengaluru.metroguide.app`, stream name `Website`. Copy the **Measurement ID** (`G-…`).
3. **Enhanced measurement** (gear icon):
   - Leave **Page views** ON, click *Show advanced settings* and **uncheck** *Page changes based on browser history events*.
   - **Turn OFF** *Scrolls*, *Outbound clicks*, *Site search*, *Form interactions*, and *Video engagement* (replaced by `scroll_depth`, `outbound_link_click`, `search`, and `journey_search` to prevent duplicates).
4. Admin › **Data collection and modification › Data retention**: set Event data retention to **14 months**.
5. Admin › **Data collection**: keep **Google signals OFF**.
6. Admin › **Custom definitions**: register the 41 event-scoped Custom Dimensions (`network_id`, `network_name`, `platform`, `environment`, `content_id`, `page_language`, plus the 35 `dimension` params in `analytics/taxonomy.json`) and 5 Custom Metrics (`total_stops`, `interchange_count`, `estimated_fare`, `estimated_fare_max`, `estimated_duration`).
7. Admin › **Events › Key events**: mark `journey_result_view` and `app_download_click`.
8. Admin › Data streams › **Configure tag settings › Define internal traffic**: optionally filter office/home IPs.

### B. Google Tag Manager
1. [tagmanager.google.com](https://tagmanager.google.com) › Create Web container `bengaluru.metroguide.app` (`GTM-…`).
2. Put `ga4_measurement_id` and `gtm_container_id` into `analytics/config.json` and run:
   ```sh
   python3 analytics/gtm_container.py
   ```
3. GTM › Admin › **Import container** › select `analytics/gtm-container.json` › Workspace: *Default* › *Overwrite* (new container) › Confirm.
4. Run **Preview** (Tag Assistant) before publishing; verify `page_view` and `pmg_event` tags fire once with `network_id = bengaluru`. Click **Submit › Publish**.

### C. Microsoft Clarity
1. [clarity.microsoft.com](https://clarity.microsoft.com) › **New project**: `Bengaluru Metro Guide`, URL `https://bengaluru.metroguide.app`.
2. Settings › **Masking**: set **Balanced**. (All search/planner inputs also carry `data-clarity-mask="true"`.)
3. Copy Project ID into `analytics/config.json` (`clarity_project_id`).
4. Optional: Settings › Setup › **Google Analytics integration** to link recordings with GA4.

### D. Enable & Verify on Live Site
```sh
python3 analytics/apply_analytics.py
python3 analytics/check_analytics.py
node --test analytics/test/analytics.unit.test.mjs
node analytics/test/chrome_e2e.mjs
```
Also update `about/index.html` and `kn/about/index.html` (or rebuild from `pune_metro` once `apps/bengaluru/site/analytics.json` is added) so the About page reflects active opt-in analytics, then commit and push to `bengaluru-metro-data`.

### E. Google Search Console
1. [search.google.com/search-console](https://search.google.com/search-console) › **Add property › Domain** (`bengaluru.metroguide.app`) › add DNS TXT record at domain registrar › **Verify**.
2. **Sitemaps** › submit `https://bengaluru.metroguide.app/sitemap.xml`.
3. **URL Inspection** › test `/`, `/kn/`, `/plan/`, `/stations/nadaprabhu-kempegowda-station-majestic/`.
4. GA4 Admin › **Product links › Search Console links** › link property to the Web stream.
