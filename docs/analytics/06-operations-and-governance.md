# G & H. Operations Guide, Governance, and Future Network Onboarding

## 1. Operations Guide (Deliverable G)

### Debugging Live Tracking
1. Append `?pmg_debug=1` to any URL (persists in `localStorage` under `pmg-debug`; disable with `?pmg_debug=0`).
2. Open browser DevTools Console to inspect `[pmg] <event_name> <params> <context>`.
3. Inspect `window.__pmgLog`, `window.dataLayer`, and `window.PMGAnalytics.config()` / `window.PMGAnalytics.context()`.
4. Use **GTM Preview (Tag Assistant)** and **GA4 Admin › DebugView** to verify real GA4 ingestion after credentials are configured.

### Inspecting Reports & Answer Playbook
- **Daily / Weekly Traffic:** GA4 › *Reports › Engagement › Overview* (consented visitors only; never extrapolate to unconsented total).
- **Route Planner Funnel & Failures:** GA4 › *Explore › Funnel exploration*:
  1. `journey_planner_open`
  2. `station_search_result_select` (`field = from`)
  3. `station_search_result_select` (`field = to`)
  4. `journey_search` (break down by `result_status`)
  5. `journey_result_view` (Key Event)
  6. `journey_result_click` or `app_download_click`
- **Popular Stations & Lines:** GA4 › *Pages and screens* filtered by `content_group = station` or `line`, sorted by `content_id`; combine with `journey_result_view` by `origin_station` / `destination_station` / `route`.
- **App CTA Performance:** Funnel `page_view` → `app_promotion_view` → `app_download_click` broken down by `promotion_placement`, `app_platform`, and `content_group`. Compare aggregate store clicks with Play Console › *Store listing acquisition* (`utm_source=website`, `utm_medium=<page>_<placement>`).

### Adding a New Event Safely
1. Define the event and parameters in [`analytics/taxonomy.json`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/analytics/taxonomy.json) (`snake_case`, lowercase, <= 40 chars).
2. Emit via `PMGAnalytics.track("event_name", { ... })` or `data-track="event_name"` + `data-track-<param>="…"`.
3. Regenerate the GTM container (`python3 analytics/gtm_container.py`) and import with **Merge** in GTM if new parameters were added.
4. Register any new custom dimension/metric in GA4 (stay within 50-dimension quota; currently 41/50 used).
5. Run `python3 analytics/check_analytics.py`, `node --test analytics/test/analytics.unit.test.mjs`, and `node analytics/test/chrome_e2e.mjs`.

### Managing Consent
- Choice lasts 12 months (`pmg-consent` in `localStorage`) or until a new tool is added (`OFFER` mismatch prompts re-consent).
- Users can withdraw anytime via **Privacy settings** in every footer or `/privacy.html#website`.

---

## 2. Analytics Governance Document (Deliverable H)

### Taxonomy & Naming Rules
- **Event names:** lowercase `snake_case`, <= 40 characters, verb-noun or object-action (`journey_result_view`, `mobile_menu_open`). Never create duplicate events for the same user action.
- **Parameter names:** lowercase `snake_case`, <= 40 characters. Reuse GA4 built-in dimensions (`content_group`, `device_category`, `search_term`, `link_url`, `link_domain`, `link_text`, `method`, `percent_scrolled`) instead of consuming custom-dimension slots.
- **Network identity rule:** Every event must carry `network_id`, `network_name`, `platform`, and `environment` via `pmg-net` / `pmg_page`. Never hardcode network IDs in UI components.
- **PII zero-tolerance rule:** Never pass email addresses, phone numbers, names, coordinates, or raw unmatched user input. All inputs must use `data-clarity-mask="true"`.
- **Change control:** Any taxonomy or `site.js` change must pass `check_analytics.py`, unit tests, and headless Chrome E2E before deployment.

---

## 3. Future Network Onboarding Guide (Delhi, Mumbai, etc.)

Onboarding a new network requires **configuration only—no architectural rewrites**:

1. **Create network config:** Add `analytics/config.json` (and `apps/<city>/site/analytics.json` in `pune_metro`) with:
   - `network_id` (e.g. `"delhi"`), `network_name` (`"Delhi Metro"`), `site_name` (`"Delhi Metro Guide"`), `platform` (`"web"`), `production_host` (`"delhi.metroguide.app"`), `official_domains` (`["delhimetrorail.com"]`).
2. **Add banner localization (if new language script):** Add `BANNER_I18N["<code>"]` (and `AD_PREVIEW["<code>"]`) in `site.js` (e.g. `hi` for Hindi).
3. **Provision independent accounts:**
   - GA4 Property + Web Data Stream (`<city>.metroguide.app`), register the 41 custom dimensions + 5 custom metrics, mark `journey_result_view` & `app_download_click` as key events, set retention to 14 months, Google Signals OFF, disable Enhanced Measurement history/scroll/outbound/search.
   - GTM Web Container → run `python3 analytics/gtm_container.py` with the new GA4 Measurement ID → Import → Preview → Publish.
   - Microsoft Clarity project → Balanced masking.
   - Google Search Console Domain property → verify DNS TXT → submit `sitemap.xml` → link to GA4.
4. **Update `privacy.html` & `about/`:** Ensure DPDP Act 2023 disclosures name the new domain and operator.
5. **Connect to Cross-Network BI:** Add the new GA4 + GSC connectors to Looker Studio Executive & Cross-Network dashboards (segmented by `network_id`).
6. **Validate before launch:** Run `check_analytics.py`, `analytics.unit.test.mjs`, and `chrome_e2e.mjs` against the new city build.

---

## 4. Upstream Sync Notes for `pune_metro/tool/site/`

Because `bengaluru-metro-data` is built from `pune_metro/tool/site/build_site.py`, port these proven fixes into `pune_metro/tool/site/` before the next generator rebuild so future `--city bengaluru` and `--city pune` builds inherit them automatically:

1. **`tool/site/static/site.js`:** Copy the upgraded [`assets/site.js`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/assets/site.js) (`PMGAnalytics`, `pmg-net` reader, `en`/`kn`/`mr` banner i18n, config-driven `official` host matcher, `mobile_menu_open`/`mobile_menu_close`, hoisted `providers`).
2. **`tool/site/build_site.py`:** Emit `<meta name="pmg-net" ...>` inside `Site.analytics_meta()`, and include `pmg-ctx`/`pmg-net`/deferred `site.js` in `page_404`.
3. **`tool/site/analytics/taxonomy.json` & `gtm_container.py`:** Sync `network_context` + `mobile_menu_open` / `mobile_menu_close`, and pass city `name` instead of hardcoded `"Pune Metro Guide"` in `gtm_container.py`.
4. **`apps/bengaluru/site/pages.py`:** Add `data-track="station_directions_click"` to the masthead `Open in maps` button, and mirror Pune's `tracked = any(site.analytics.values())` check in `page_about()`.
5. **`tool/site/check_site.py`:** Strip any configured language prefix (`^(kn|mr|hi)/` instead of `^mr/`), localize `AD_LABELS`, and ignore comments when scanning `data-track=`.
