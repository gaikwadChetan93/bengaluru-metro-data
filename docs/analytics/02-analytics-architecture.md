# B. Analytics Architecture Document — Metro Guide Ecosystem

## 1. System Architecture & Data Flow

```mermaid
flowchart TD
    Visitor["Website Visitor (EN / KN / MR)"] --> Page["Static HTML + Meta Tags<br/>pmg-net · pmg-ctx · pmg-app · pmg-gtm · pmg-clarity"]
    Page --> Service["window.PMGAnalytics (assets/site.js)<br/>Config · Env Detection · PII Guard · Dedupe · Cap (300/pv)"]
    Service --> Consent{"Consent Choice<br/>(localStorage: pmg-consent)"}

    Consent -- "No choice yet" --> Banner["Localized Non-Modal Banner (en / kn / mr)<br/>0 Third-Party Requests"]
    Consent -- "Reject all" --> LocalOnly["Local Debug Log (__pmgLog)<br/>0 Cookies · 0 Requests"]
    Consent -- "Allow Analytics (a)" --> ConsentMode["Consent Mode v2: default(all denied)<br/>update(analytics_storage: granted)"]
    Consent -- "Allow Replay (r)" --> ClarityInit["Microsoft Clarity (consentv2)<br/>data-clarity-mask='true' on inputs"]

    ConsentMode --> DL["window.dataLayer<br/>pmg_page (network + page ctx)<br/>pmg_p: null -> pmg_event"]
    DL --> GTM["Google Tag Manager (GTM-*)<br/>GA4 Google tag (send_page_view: false)<br/>GA4 pmg_event tag"]
    GTM --> GA4["Independent City GA4 Property<br/>(Bengaluru / Pune / Delhi / Mumbai)"]

    Service --> Adapters["Custom Provider Adapters<br/>PMGAnalytics.registerProvider()"]
    ClarityInit --> Clarity["Independent City Clarity Project"]
    GA4 --> BI["Looker Studio / BigQuery Union<br/>City Dashboards + Cross-Network Executive View"]
    GSC["Google Search Console<br/>(per domain)"] --> GA4
    GSC --> BI
```

---

## 2. Multi-Network Strategy

Every city deployment injects a single `<meta name="pmg-net">` tag generated from `analytics/config.json`:

```json
{
  "id": "bengaluru",
  "name": "Bengaluru Metro",
  "site": "Bengaluru Metro Guide",
  "platform": "web",
  "prod": "bengaluru.metroguide.app",
  "official": ["bmrc.co.in", "english.bmrc.co.in"]
}
```

At runtime, `assets/site.js` derives:
- `network_id`: `"bengaluru"` (or `"pune"`, `"delhi"`, `"mumbai"`)
- `network_name`: `"Bengaluru Metro"`
- `platform`: `"web"`
- `environment`: `"production"` (when `location.hostname` matches `prod` or `www.<prod>`), `"development"` (`localhost`, `127.0.0.1`, `[::1]`, `file:`), or `"staging"` (any preview hostname).
- `official_domains`: used by `outbound_link_click` to tag `link_type = "official"` without hardcoding city operator names in JS.

Every `pmg_page` payload and every `PMGAnalytics` provider envelope carries all four network dimensions plus `content_group`, `content_id`, and `page_language`.

---

## 3. GTM & GA4 Architecture

- **DataLayer-first contract:** Components never call `gtag()` directly. Everything flows through `PMGAnalytics.track(name, params)` (`track()` internally).
- **Single-parameter-reset guarantee:** Every `pmg_event` push is preceded by `dataLayer.push({ pmg_p: null })` so GTM's object merging never leaks parameters from a prior event onto the next event.
- **SPA / `replaceState` protection:** `send_page_view` is disabled in `gtag('set', { send_page_view: false })` and GA4 Enhanced Measurement history-change page views are turned off, so `/plan/?from=...&to=...` `history.replaceState` updates never fabricate extra `page_view`s. Instead, `loadGTM()` emits one explicit `page_view` through `pmg_event` with full network & page context.
- **Automated container generation:** `analytics/gtm_container.py` reads `analytics/config.json` and `analytics/taxonomy.json` to emit `analytics/gtm-container.json` containing 2 tags, 1 custom event trigger (`CE - pmg_event`), and 57 variables (including `network_id`, `network_name`, `platform`, `environment`).

---

## 4. Privacy & Consent Flow (DPDP Act 2023 Alignment)

1. **Pre-consent isolation (Basic Consent Mode):** Zero scripts or pixels are requested from Google or Microsoft until the user clicks **Allow all** or saves an opt-in selection under **Choose**.
2. **Granular, equal-weight choices:** *Analytics* (`a`) and *Session replay and heatmaps* (`r`) are separate toggles, both unticked by default when opening *Choose*. *Allow all* and *Reject all* have equal button weight.
3. **DPDP Act 2023 compliance posture:** Free, specific, informed, unambiguous, and withdrawable consent; English (`en`) and Kannada (`kn`) banner copy; explicit 14-month GA4 / 30-day Clarity retention disclosures in [`privacy.html`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/privacy.html); cross-border processing disclosure; under-18 notice; and grievance contact (`care.mobileutility@gmail.com`).
4. **PII scrubbing:** `track()` restricts keys to `^[a-z][a-z0-9_]{0,39}$`, truncates strings to 100 chars, redacts email addresses, phone numbers, and 12-digit numeric sequences to `"(redacted)"`, and sends search queries only when they match public station/list data (otherwise `"(no match)"`).
5. **Withdrawal:** Footer *Privacy settings* and `/privacy.html#website` *Reset my choice* delete `_ga*`, `_gid`, `_gat`, `_clck`, `_clsk` cookies across domain levels, update Consent Mode to `denied`, and reload cleanly.
6. **Campaign attribution carry-over:** Landing UTM parameters and external referrer are stored in `sessionStorage` (`pmg-land`) for the visit and attached once if consent is granted on a later page.

---

## 5. Search Console & SEO Architecture

- Independent Domain property for `bengaluru.metroguide.app` (via DNS TXT).
- `sitemap.xml` lists all 205 canonical URLs (EN + KN + `privacy.html`) with `xhtml:link` `hreflang` (`en-IN`, `kn-IN`, `x-default`).
- `404.html` emits `content_group: "404"` (when consented) so broken URLs and referral 404s surface in GA4.
- Recommended GA4 ↔ Search Console product link enables organic landing page & query analysis inside GA4.

---

## 6. Dashboards & Business Intelligence Blueprint

### 6.1 Key Events & Conversion Funnel
Recommended GA4 Key Events (2):
1. `journey_result_view` (core utility completion: user obtained route, fare, and duration)
2. `app_download_click` (core acquisition conversion: store badge / CTA / QR click)

*(Supporting discovery events like `page_view` on stations/fares/timings remain standard engagement dimensions so key event rates aren't inflated.)*

Primary Funnel (GA4 Explore › Funnel Exploration):
`page_view` → `journey_planner_open` → `journey_search` → `journey_result_view` → `app_promotion_view` → `app_download_click`

### 6.2 Looker Studio Reporting Architecture

| Dashboard View | Data Sources | Core Widgets & Breakdowns |
| --- | --- | --- |
| **1. Executive Overview** | Blended / BigQuery GA4 Union + GSC | Total & active users, new vs returning, sessions, engagement rate, organic clicks/impressions, `journey_result_view` count, `app_download_click` count, top `network_id` split |
| **2. Bengaluru Dedicated** | Bengaluru GA4 + `bengaluru.metroguide.app` GSC | Traffic & organic landing pages (`en` vs `/kn/`), top stations (`content_id` where `content_group="station"`), top routes (`route`), planner failure reasons (`result_status`), app promo performance by `promotion_placement`, device category & browser |
| **3. Cross-Network Comparison** | Multi-property GA4 connectors (or BigQuery `events_*` union view grouped by `network_id`) | Pune vs Bengaluru vs future networks: sessions, organic traffic, planner completion rate (`journey_result_view / journey_planner_open`), top pages, app CTA CTR (`app_download_click / app_promotion_view`), broken down by `network_id`, `platform`, `device_category` |

---

## 7. Performance & UX Optimization Workflow

- **Zero pre-consent overhead:** No GTM or Clarity network requests before opt-in.
- **Post-consent overhead:** GTM and Clarity load `async`; consent banner uses fixed positioning (`CLS = 0`); map zoom and search inputs are debounced (`1000ms` / `1500ms`) and capped (`<= 10` zoom events, `<= 300` total events per page view).
- **Clarity UX Review Cadence (Monthly / Post-Release):**
  1. Inspect **Dead clicks** & **Rage clicks** on `/`, `/plan/`, `/map/`, and `/stations/<slug>/` (minimum sample ≥ 50 sessions per page type before acting).
  2. Cross-check Clarity friction segments with GA4 `journey_search` (`result_status != "ok"`) and `app_download_click` drop-offs.
  3. Validate any UI hypothesis with quantitative GA4 conversion metrics after release.
