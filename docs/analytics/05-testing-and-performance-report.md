# F. Testing and Performance Report

All automated tests and browser checks below were executed after the final edit to [`assets/site.js`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/assets/site.js), [`analytics/apply_analytics.py`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/analytics/apply_analytics.py), [`analytics/check_analytics.py`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/analytics/check_analytics.py), and [`privacy.html`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/privacy.html).

---

## 1. Static & Taxonomy Integrity Validation (`analytics/check_analytics.py`)

Command: `python3 analytics/check_analytics.py`
- **Scope:** 204 content HTML pages (EN + KN) + `404.html` + `privacy.html` + `sitemap.xml` + `assets/site.js` + `analytics/taxonomy.json` + `analytics/gtm-container.json`.
- **Result:** **0 errors, 0 warnings.**
- Verified:
  - Zero third-party `<script src>` tags in any static HTML page.
  - Every `track()` / `track.once()` call and `data-track` attribute matches `analytics/taxonomy.json`.
  - Every content page + `404.html` carries valid `<meta name="pmg-net">` (`id: "bengaluru"`, `platform: "web"`) and `<meta name="pmg-ctx">`.
  - All 205 canonical URLs (204 content pages + `privacy.html`) exist in `sitemap.xml` with zero broken local links.
  - `analytics/gtm-container.json` has zero dangling `{{...}}` variable references or missing triggers.

---

## 2. Automated Unit & DOM Test Suite (`analytics/test/analytics.unit.test.mjs`)

Command: `node --test analytics/test/analytics.unit.test.mjs`
- **Result:** **9 / 9 tests passed** (`53.99 ms`).

| Test Case | Expected Result | Actual Result | Status |
| --- | --- | --- | --- |
| No-config mode (`pmg-gtm`/`pmg-clarity` empty) | No banner, settings hidden, 0 third-party scripts, `network_id="bengaluru"` | Verified | **PASS** |
| Environment classification | `production` on prod host, `development` on localhost, `staging` on preview host | Verified | **PASS** |
| Banner localization (`en-IN` & `kn-IN`) | Shows `Bengaluru Metro Guide` / `ಬೆಂಗಳೂರು ಮೆಟ್ರೋ ಮಾರ್ಗದರ್ಶಿ`; zero `Pune` / Marathi text | Verified | **PASS** |
| Reject consent | Stores `{a:false, r:false}`, closes banner, 0 third-party loads, pre-consent events unsent | Verified | **PASS** |
| Accept all + Consent Mode v2 + Attribution | `default(denied)` before `update(analytics_storage: granted)` before `gtm.js`; `pmg_page` carries `network_*`, UTM & referrer; 1 `page_view`; Clarity tagged | Verified | **PASS** |
| Consent withdrawal | Deletes `_ga`, `_clck`, `_clsk` cookies and triggers reload | Verified | **PASS** |
| Provider abstraction, reset, dedupe & PII guard | Custom provider receives normalized envelope; throwing provider isolated; email/phone/12-digit IDs redacted; 700ms dedupe active; `pmg_p: null` precedes every `pmg_event` | Verified | **PASS** |
| Official link classification & mobile menu | `bmrc.co.in` tagged `link_type="official"`; `mobile_menu_open` & `mobile_menu_close` emitted; `contact_click` omits raw email | Verified | **PASS** |
| App QR redirect, 300-event cap & Delhi portability | `/app/?get=qr` emits `app_download_click` (`qr`); 350 events capped at 301; Delhi config classifies `delhimetrorail.com` as `official` | Verified | **PASS** |

---

## 3. Real Headless Google Chrome E2E Validation (`analytics/test/chrome_e2e.mjs`)

Command: `node analytics/test/chrome_e2e.mjs` (runs real Chrome headless via CDP against both a `--no-analytics` build and the live-configured `GTM-WK33B9XB` + `zpqhkgrupz` repo with stubbed GTM/Clarity responses via CDP `Fetch` interception)
- **Result:** **22 / 22 checks passed.**

| Suite | Check | Actual Result | Status |
| --- | --- | --- | --- |
| Production Build | No consent banner when IDs empty | Verified | **PASS** |
| Production Build | Zero third-party requests | Verified | **PASS** |
| Production Build | `PMGAnalytics.config()` network=`bengaluru`, platform=`web` | Verified | **PASS** |
| Production Build | Real route planner (`Majestic` → `Whitefield`) renders fare (`₹80`) | Verified | **PASS** |
| Production Build | Interactive map station click opens `.map-panel` | Verified | **PASS** |
| Production Build | Zero Cumulative Layout Shift (`CLS === 0`) | `0` | **PASS** |
| Production Build | Zero uncaught JS exceptions | `0` | **PASS** |
| Staging (Stubbed GTM/Clarity) | Kannada consent banner localized for Bengaluru | Verified | **PASS** |
| Staging (Stubbed GTM/Clarity) | Zero third-party requests before consent | Verified | **PASS** |
| Staging (Stubbed GTM/Clarity) | Reject persists across navigation with 0 requests | Verified | **PASS** |
| Staging (Stubbed GTM/Clarity) | Nothing loaded before consent on second page | Verified | **PASS** |
| Staging (Stubbed GTM/Clarity) | GTM & Clarity each requested exactly once on Accept | Verified | **PASS** |
| Staging (Stubbed GTM/Clarity) | `pmg_page` carries `network_id`, `network_name`, `platform`, `environment`, UTM & referrer | Verified | **PASS** |
| Staging (Stubbed GTM/Clarity) | Planner events (`open`, `search`, `result_view`, `swap`, `result_click`) | Verified | **PASS** |
| Staging (Stubbed GTM/Clarity) | `mobile_menu_open` & `mobile_menu_close` (`action="button"`) | Verified | **PASS** |
| Staging (Stubbed GTM/Clarity) | `faq_expand` fired | Verified | **PASS** |
| Staging (Stubbed GTM/Clarity) | `bmrc.co.in` tracked as `link_type="official"` | Verified | **PASS** |
| Staging (Stubbed GTM/Clarity) | Masthead `station_directions_click` tracked on station page | Verified | **PASS** |
| Staging (Stubbed GTM/Clarity) | `404.html` tracked with `content_group="404"` & `network_id="bengaluru"` | Verified | **PASS** |
| Staging (Stubbed GTM/Clarity) | Consent withdrawal reloads with 0 new third-party loads | Verified | **PASS** |
| Staging (Stubbed GTM/Clarity) | Zero CLS with consent banner rendered (`CLS === 0`) | `0` | **PASS** |
| Staging (Stubbed GTM/Clarity) | Zero uncaught JS exceptions | `0` | **PASS** |

---

## 4. Performance & Bundle Impact

| Asset | Before (Git `HEAD`) | After | Delta |
| --- | --- | --- | --- |
| `assets/site.js` (raw) | 82,104 bytes | 89,223 bytes | +7,119 bytes |
| `assets/site.js` (gzip -9) | 25,668 bytes | 27,565 bytes | **+1,897 bytes (+1.85 KB)** |
| `assets/site.css` (gzip -9) | 15,098 bytes | 15,098 bytes | 0 bytes |
| `assets/network.json` (gzip -9) | 5,680 bytes | 5,680 bytes | 0 bytes |
| Pre-consent third-party requests | 0 | 0 | 0 |
| Layout Shift (`CLS`) in Chrome | 0 | 0 | 0 |

- `site.js` loads with `defer` (non-render-blocking).
- GTM and Clarity load `async` **only** after explicit user opt-in.
- Note on Lighthouse CLI: `lighthouse` CLI was not installed in this environment, so full Lighthouse score runs and real network GA4 DebugView / Clarity cloud ingestion remain to be verified once external GTM/GA4/Clarity credentials are added.

---

## 5. Live Production Verification Summary

1. **Live Headless Chrome (`https://bengaluru.metroguide.app/?pmg_debug=1`):**
   - Pre-consent: `0` third-party requests.
   - Post-consent: `gtm.js?id=GTM-WK33B9XB` (`HTTP 200`), `gtag/js?id=G-4T64W3ZT64` (`HTTP 200`), `google-analytics.com/g/collect` (`HTTP 204`), `clarity.ms/tag/zpqhkgrupz` (`HTTP 200`), and `u.clarity.ms/collect` (`HTTP 204`).
2. **GA4 Realtime (`568144691`):** Confirmed `2` active users, `8` views across 7 paths (`/` and `/kn/` included), `38` events across 12 event types (`page_view`, `scroll_depth`, `navigation_click`, `app_promotion_view`, `faq_expand`, `journey_planner_open`, `journey_search`, `journey_result_view` key event, `station_search_result_select`, `language_change`, `first_visit`, `session_start`), with `network_id = "bengaluru"`, `network_name`, `platform`, `environment`, and route metrics populated. *(DebugView was empty because live test traffic did not run inside Tag Assistant `?gtm_debug` mode.)*
3. **Microsoft Clarity (`zpqhkgrupz`):** Confirmed **3 live sessions / recordings** arriving from `bengaluru.metroguide.app` (Dashboard/Heatmaps aggregation still completing for brand-new project).
4. **Google Search Console:** `sc-domain:metroguide.app` verified via Wix DNS TXT; `https://bengaluru.metroguide.app/` verified via HTML tag; `/sitemap.xml` status **Success** (`205` discovered pages); Search Console linked to GA4 (`568144691`).
5. **Deferred (App not yet live):** Google Play Console Store Acquisition referrer attribution once `play_live` becomes `true`, and Looker Studio dashboard creation once 24–48h of organic/analytics data accrues.
