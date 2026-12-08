# A. Technical Audit Report — Bengaluru & Pune Metro Guide

## 1. Executive Summary

Both **Pune Metro Guide** (`https://punemetroguide.com`) and **Bengaluru Metro Guide** (`https://bengaluru.metroguide.app`) are static Multi-Page Applications (MPA) generated from a shared Python generator in `pune_metro/tool/site/build_site.py` and published to separate GitHub Pages repositories (`pune-metro-data` and `bengaluru-metro-data`).

Inspecting Pune's live analytics setup before designing Bengaluru revealed a mature, privacy-first GTM + GA4 + Microsoft Clarity implementation already in place in Pune—alongside **eight multi-network bugs and architectural gaps** that prevented safe reuse across Bengaluru and future networks.

---

## 2. Existing Architecture Audit

### 2.1 Bengaluru Metro Guide (`bengaluru.metroguide.app`)

| Attribute | Observation |
| --- | --- |
| **Rendering / Architecture** | Static Multi-Page Application (MPA); 204 content HTML pages + `404.html` + `privacy.html` = 206 HTML files. |
| **Framework & JS** | Vanilla HTML/CSS/JS (`assets/site.js`, `assets/site.css`, `assets/network.json`), zero external runtime dependencies, `defer` script loading. |
| **Routing** | Directory-based static routes (`/plan/`, `/stations/<slug>/`, `/kn/...`). Only `/plan/?from=&to=` mutates URL via `history.replaceState` (no SPA router). |
| **Languages** | English (`en-IN` at root `/`) and Kannada (`kn-IN` at `/kn/`), linked via `hreflang` and `x-default`. |
| **Hosting & Deployment** | GitHub Pages with `CNAME` = `bengaluru.metroguide.app`, built from `pune_metro/apps/bengaluru/`. |
| **SEO Foundation** | Unique `<title>`, `<meta name="description">`, self-referencing `<link rel="canonical">`, `hreflang`, JSON-LD (`WebSite`, `MobileApplication`, `SubwayStation`, `ItemList`, `FAQPage`, `BreadcrumbList`, `Organization`), `robots.txt`, and `sitemap.xml` (205 URLs). |
| **Network Scale** | 88 stations across 4 lines (`purple`, `green`, `yellow`, `pink`), dataset version `2026.12.07.2`. |
| **App Store Status** | `play_live: false` (`Coming soon to Google Play`), `app_store_url: ""`. |
| **Error Monitoring** | None on web (static client-only site). |
| **Pre-Audit Tracking State** | `site.js` contained Pune's analytics engine, but `<meta name="pmg-gtm">` and `<meta name="pmg-clarity">` were absent; `privacy.html` and `about/` stated no analytics were active; `analytics/config.json` did not exist. |

### 2.2 Pune Metro Guide (`punemetroguide.com` & `pune_metro/tool/site/`)

| Attribute | Observation |
| --- | --- |
| **GTM Container** | `GTM-KWCQT83W` (generated from `tool/site/analytics/gtm_container.py`, stored in `apps/pune/site/gtm-container.json`). |
| **GA4 Property** | `G-M42PJPERWJ` (`Pune Metro Guide`), Enhanced Measurement history/scroll/outbound/search disabled to avoid duplicates. |
| **Microsoft Clarity** | `zevz94f179`, loaded only on separate `replay` opt-in with `consentv2` and `data-clarity-mask="true"` on text inputs. |
| **Search Console** | DNS TXT verification record present on `punemetroguide.com`, sitemap & canonical checks automated. |
| **Consent Model** | Basic Google Consent Mode v2 (opt-in only; zero third-party requests before explicit consent; equal-weight Allow/Reject; 12-month expiry; cookie wipe + reload on withdrawal). |
| **Validation** | `check_site.py` enforces taxonomy compliance; `analytics/test/analytics.test.js` runs 76+ Playwright checks. |

---

## 3. Identified Bugs & Architectural Gaps in the Shared Implementation

1. **Consent Banner Brand & Language Leakage (`site.js` lines 200–222):** Hardcoded `"Help improve Pune Metro Guide"` in English and Marathi (`MR = LG !== "en"`) for any non-English page. Enabling analytics on Bengaluru would show `"Pune Metro Guide"` on English pages and **Marathi** on Kannada (`/kn/`) pages.
2. **Hardcoded Pune Official Domains (`site.js` line 546):** `outbound_link_click` matched `/punemetrorail|punerimetro|mahametro/`, classifying `bmrc.co.in` and `english.bmrc.co.in` as `"other"` instead of `"official"`.
3. **Missing Multi-Network Identification:** Events and `pmg_page` lacked `network_id`, `network_name`, `platform`, and `environment`. Cross-network BI could not segment or union networks cleanly.
4. **Providers Array Hoisting Bug (`site.js`, discovered during unit testing):** Initializing `loadGTM()` when returning-visitor consent existed in `localStorage` executed before lower-down declarations if `providers` was initialized below `if (OFFER)`. Fixed by hoisting `providers` initialization above consent bootstrap.
5. **Untracked Masthead Directions Button (`stations/*/index.html`):** Quick facts `"Open in maps"` carried `data-track="station_directions_click"`, whereas the masthead `"Open in maps"` button on all 176 station pages (88 EN + 88 KN) did not.
6. **Untracked `404.html` & Missing Mobile Menu Events:** `404.html` did not load `site.js` or set `content_group: "404"`, and `#menu` open/close had no `mobile_menu_open` / `mobile_menu_close` events.
7. **Hardcoded Pune References in Generator Helpers:** `gtm_container.py` hardcoded `"name": "Pune Metro Guide"`; `check_site.py` hardcoded `^mr/` and Marathi ad labels.
8. **Outdated Bengaluru Privacy Disclosures:** `bengaluru-metro-data/privacy.html` lacked the `#website` analytics table, DPDP Act 2023 disclosures, cookie lifetimes, and `#reset-choice` control.

---

## 4. Page Inventory — Bengaluru Metro Guide (`206` HTML files)

| Page Type (`content_group`) | English Path | Kannada Path | Count (EN+KN) | Key Meaningful Interactions |
| --- | --- | --- | --- | --- |
| `home` | `/` | `/kn/` | 2 | Hero CTAs, Journey planner, Network board, Interactive map, Station rail, Updates, Popular trips, FAQ, App showcase |
| `planner` | `/plan/` | `/kn/plan/` | 2 | Combobox search/select, Route calculation, Swap, Return trip, Copy/Share link, Show stops, Popular trips |
| `map` | `/map/` | `/kn/map/` | 2 | Map view, Zoom (wheel/pinch/button/reset), Line legend filter, Station select, Panel actions (`plan_from`, `plan_to`, `station_details`) |
| `line_list` | `/lines/` | `/kn/lines/` | 2 | Line cards, Interchange station links |
| `line` | `/lines/<line>-line/` | `/kn/lines/<line>-line/` | 8 | Focused map, Line station rail, Timings, Popular trips |
| `station_list` | `/stations/` | `/kn/stations/` | 2 | Station search filter, Line chip filters, Station cards |
| `station` | `/stations/<slug>/` | `/kn/stations/<slug>/` | 176 | Plan from here, Open in maps (`station_directions_click`), Line strip, Fare table search, Station FAQ, Nearby stations |
| `fares` | `/fares/` | `/kn/fares/` | 2 | Embedded Fare Calculator (`planner_location="fares"`), Fare slabs, Example trips |
| `timings` | `/timings/` | `/kn/timings/` | 2 | Line timing panels, Official BMRCL links |
| `tickets` | `/tickets/` | `/kn/tickets/` | 2 | Official WhatsApp / Namma Metro app links, Support panel |
| `app` | `/app/` | `/kn/app/` | 2 | App feature showcase, Store CTAs / QR redirect (`/app/?get=qr`), App FAQ |
| `about` | `/about/` | `/kn/about/` | 2 | Privacy policy link, Contact email, Official BMRCL link |
| `404` | `/404.html` | — | 1 | Broken URL detection (`content_group="404"`), Recovery links |
| Privacy Policy | `/privacy.html` | — | 1 | Consent reset button (`#reset-choice`), Contact email |

---

## 5. Multi-Network Analytics Architecture Evaluation

### Option A: One Central GA4 Property
- **Pros:** Native cross-network Explorations; single custom-dimension setup; 1 Looker Studio connector.
- **Cons:** Shared access control (no per-city isolation without GA4 360 subproperties); shared 50 custom-dimension quota; Search Console links are 1-to-1 per property in standard reports; staging/test mistakes affect every network; Pune already runs an independent live property (`G-M42PJPERWJ`).

### Option B: Independent GA4 Properties Only
- **Pros:** Clean per-network data ownership, IAM, retention, Search Console link, and 50 custom-dimension quota; zero cross-city contamination.
- **Cons:** No unified cross-network reporting out of the box inside GA4 UI.

### Option C: Hybrid Architecture (**Recommended**)
- **Collection Layer:** Independent GA4 property, GTM container, Microsoft Clarity project, and Search Console property per metro network (`bengaluru`, `pune`, future `delhi`/`mumbai`).
- **Standardization Layer:** One shared JS service (`assets/site.js`), one shared event taxonomy (`analytics/taxonomy.json`), and mandatory network envelope (`network_id`, `network_name`, `platform`, `environment`) on every event.
- **Reporting Layer:** Looker Studio (free) for both per-network dashboards and cross-network blended/BigQuery-backed executive comparisons.
- **Decision Rationale:** Preserves Pune's live production configuration (`G-M42PJPERWJ`, `GTM-KWCQT83W`, `zevz94f179`) without disruption while guaranteeing identical schemas across every city.

---

## 6. Analytics Platform Selection

| Tool | Purpose | Implementation Approach | Cost | Privacy Implications | Dependencies | Justification |
| --- | --- | --- | --- | --- | --- | --- |
| **Google Analytics 4** | Primary traffic, engagement, route planner & CTA conversion analytics | Loaded via GTM only after explicit opt-in (`analytics` consent); manual `page_view` via `pmg_event` | Free (standard tier) | `_ga`, `_ga_*` cookies (up to 13 mo), 14-mo retention, Google Signals OFF, ad storage denied | GTM container + GA4 Measurement ID | Industry-standard funnel & Search Console integration; matches Pune |
| **Google Tag Manager** | Centralized tag, trigger, variable & consent orchestration | `dataLayer`-first (`pmg_page`, `pmg_event`, `pmg_p`), generated via `analytics/gtm_container.py` | Free | No cookies itself; gated behind opt-in | GTM Container ID | Decouples frontend code from tag changes; single container template for all cities |
| **Microsoft Clarity** | Heatmaps, session replays, rage/dead clicks, UX friction | Separate opt-in (`replay` consent), `consentv2`, Balanced masking + `data-clarity-mask="true"` | Free | `_clck` (1 yr), `_clsk` (1 day); 30-day replay retention | Clarity Project ID | Identifies UX bottlenecks (e.g., combobox friction, CTA visibility) at zero cost |
| **Google Search Console** | Organic queries, impressions, indexing, sitemaps, Core Web Vitals | Domain property (`bengaluru.metroguide.app`) linked to GA4 | Free | Zero client-side scripts or cookies | DNS TXT verification | Essential for metro/station SEO monitoring across EN and KN pages |
| **Looker Studio** | Executive, Bengaluru-specific, and cross-network BI dashboards | Connects to GA4 + Search Console (+ optional BigQuery export) | Free | Read-only aggregated reporting; no PII | Google account access | Zero maintenance cost; supports multi-property reporting |
| **Google Ads / Server-side GTM / Paid APM** | — | **Not recommended now** | Paid / unnecessary | Extra surface area | — | Organic utility product with no paid campaigns; static GitHub Pages architecture requires no server-side proxy |
