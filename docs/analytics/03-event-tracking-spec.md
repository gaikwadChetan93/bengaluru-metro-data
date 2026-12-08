# C. Event Tracking Specification — Metro Guide Ecosystem

Source of truth: [`analytics/taxonomy.json`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/analytics/taxonomy.json) (enforced by [`analytics/check_analytics.py`](file:///Users/chetangaikwad/AndroidStudioProjects/bengaluru-metro-data/bengaluru-metro-data/analytics/check_analytics.py)).

## 1. Global Context Dimensions (Sent on Every Event via `pmg_page` / Provider Context)

| Parameter | GA4 Mapping | Example Values | Purpose |
| --- | --- | --- | --- |
| `network_id` | Custom dimension (Event) | `bengaluru`, `pune`, `delhi`, `mumbai` | Identifies the metro network |
| `network_name` | Custom dimension (Event) | `Bengaluru Metro`, `Pune Metro` | Human-readable network label |
| `platform` | Custom dimension (Event) | `web` | Distinguishes web from future platforms |
| `environment` | Custom dimension (Event) | `production`, `staging`, `development` | Separates live traffic from previews/local dev |
| `content_group` | Built-in (`Content group`) | `home`, `planner`, `map`, `line_list`, `line`, `station_list`, `station`, `fares`, `timings`, `tickets`, `app`, `about`, `404` | Page category (`page_type`) |
| `content_id` | Custom dimension (Event) | `indiranagar`, `purple-line` | Page entity slug |
| `page_language` | Custom dimension (Event) | `en`, `kn`, `mr` | Rendered page language |

*(Note: `device_category` is collected automatically by GA4 built-in dimensions and must NOT be registered as a duplicate custom dimension.)*

---

## 2. Event Dictionary

### General & Navigation

| Event Name | Purpose | Trigger | Parameters | Network | GA4 Mapping | Validation |
| --- | --- | --- | --- | --- | --- | --- |
| `page_view` | Measure page impressions with network & page context | Once per page load when GTM initializes (`send_page_view: false` on Google tag) | Context only | Common | Recommended | `chrome_e2e.mjs` + GTM Preview |
| `scroll_depth` | Measure reading depth | Real scroll crosses 25, 50, 75, 90% (once each per page) | `percent_scrolled` | Common | Custom | `chrome_e2e.mjs` / DebugView |
| `navigation_click` | Measure internal navigation & breadcrumbs | Click on internal link (not language switch or promo) | `nav_area`, `link_url`, `link_text` | Common | Custom | `analytics.unit.test.mjs` |
| `mobile_menu_open` | Measure mobile drawer discovery | Header `.menu-btn` click opens `#menu` | Context only | Common | Custom | `analytics.unit.test.mjs` + `chrome_e2e.mjs` |
| `mobile_menu_close` | Measure mobile drawer dismissal method | Close button, `Escape`, or drawer link click | `action` (`button`, `escape`, `link`) | Common | Custom | `analytics.unit.test.mjs` + `chrome_e2e.mjs` |
| `outbound_link_click` | Measure external exits (BMRCL, Maps, news) | Click on external `http(s)` link (not app stores) | `link_url`, `link_domain`, `link_type`, `nav_area` | Common | Custom | `analytics.unit.test.mjs` + `chrome_e2e.mjs` |
| `contact_click` | Measure support email/helpline clicks safely | Click on `mailto:` or `tel:` (address/number omitted) | `method`, `nav_area` | Common | Custom | `analytics.unit.test.mjs` |
| `search` | Measure station list & fare table filtering | 1.5 s debounce after >=2 chars typed | `search_type`, `search_term`, `search_result_count` | Common | Recommended | `analytics.unit.test.mjs` |
| `station_list_filter` | Measure line filtering on `/stations/` | Line filter chip clicked | `metro_line` | Common | Custom | `check_analytics.py` |
| `faq_expand` | Measure FAQ engagement | `<details class="acc">` opened (once per question) | `faq_question`, `faq_index` | Common | Custom | `chrome_e2e.mjs` |
| `theme_change` | Measure dark/light preference switches | Theme toggle clicked | `theme` | Common | Custom | `analytics.unit.test.mjs` |
| `language_change` | Measure EN ↔ KN / MR switches | `[hreflang]` language link clicked | `from_language`, `to_language` | Common | Custom | `check_analytics.py` |

### Journey Planner & Stations

| Event Name | Purpose | Trigger | Parameters | Network | GA4 Mapping | Validation |
| --- | --- | --- | --- | --- | --- | --- |
| `journey_planner_open` | Funnel top for route/fare planning | First focus, swap, or quick route on planner | `planner_location` | Common | Custom | `chrome_e2e.mjs` |
| `station_search` | Measure station typing & zero-match rate | 1.5 s debounce in From/To combobox | `field`, `search_term`, `search_result_count`, `planner_location` | Common | Custom | `check_analytics.py` |
| `station_search_result_select` | Measure station selection method | Combobox suggestion clicked, Enter, or exact blur | `field`, `station_id`, `station_name`, `selection_method`, `planner_location` | Common | Custom | `check_analytics.py` |
| `journey_search` | Measure all route attempts & failures | Form submit, quick route, swap, return trip, map panel, shared link | `planner_location`, `trigger`, `origin_station`, `destination_station`, `result_status` | Common | Custom | `chrome_e2e.mjs` |
| `journey_result_view` | **Key event:** route & fare shown | Successful route computation | `planner_location`, `trigger`, `origin_station`, `destination_station`, `route`, `total_stops`, `interchange_count`, `metro_line`, `estimated_fare`, `estimated_fare_max`, `estimated_duration`, `ticket_count` | Common | Custom (**Key Event**) | `chrome_e2e.mjs` |
| `journey_station_swap` | Measure origin/destination swaps | Swap button clicked | `planner_location` | Common | Custom | `chrome_e2e.mjs` |
| `journey_result_click` | Measure post-result actions | Open station, return trip, copy link, share, show stops | `action`, `planner_location`, `route` | Common | Custom | `chrome_e2e.mjs` |
| `station_directions_click` | Measure map directions intent on station pages | Masthead or Quick facts "Open in maps" clicked | `station_id` | Common | Custom | `chrome_e2e.mjs` |
| `nearby_places_click` | Measure station-nearby walking links | Nearby place clicked (cities with places data) | `station_id`, `place_name`, `place_kind` | Common (optional) | Custom | `check_analytics.py` |

### Interactive Map, App Promotion & Ads

| Event Name | Purpose | Trigger | Parameters | Network | GA4 Mapping | Validation |
| --- | --- | --- | --- | --- | --- | --- |
| `metro_map_view` | Measure interactive map visibility | Map scrolled >= 40% into view (once/page) | `map_location` | Common | Custom | `chrome_e2e.mjs` |
| `metro_map_zoom` | Measure zoom interactions | 1 s after wheel/pinch/button/reset (max 10/page) | `zoom_method`, `zoom_level`, `map_location` | Common | Custom | `check_analytics.py` |
| `metro_map_station_select` | Measure station taps on map | Station circle clicked | `station_id`, `station_name`, `metro_line`, `is_interchange`, `station_status`, `map_location` | Common | Custom | `chrome_e2e.mjs` |
| `metro_map_line_select` | Measure legend line toggles | Legend chip clicked | `metro_line`, `selected`, `map_location` | Common | Custom | `check_analytics.py` |
| `metro_map_panel_action` | Measure map panel CTAs | `plan_from`, `plan_to`, or `station_details` clicked | `action`, `station_id`, `map_location` | Common | Custom | `check_analytics.py` |
| `app_promotion_view` | Measure app CTA impressions | `[data-promo]` >= 50% visible for 1 s (or sticky banner shown) | `promotion_placement`, `promotion_variant`, `app_platform` | Common | Custom | `check_analytics.py` |
| `app_download_click` | **Key event:** store badge / CTA click | Click on `play.google.com`, `apps.apple.com`, or `/app/?get=qr` | `promotion_placement`, `promotion_variant`, `app_platform`, `link_domain` | Common | Custom (**Key Event**) | `analytics.unit.test.mjs` |
| `app_promotion_click` | Measure internal funnel clicks to `/app/` | Click inside `[data-promo]` to `/app/` | `promotion_placement`, `promotion_variant`, `link_url` | Common | Custom | `check_analytics.py` |
| `sticky_banner_dismiss` | Measure banner dismissal rate | Mobile sticky banner `×` clicked | `promotion_variant` | Common | Custom | `check_analytics.py` |
| `nearby_attraction_click` | Measure attraction links | Places page link clicked (cities with places data) | `station_id`, `place_name`, `place_kind` | Common (optional) | Custom | `check_analytics.py` |
| `ad_slot_status` | Monitor ad fill/block rates | Live ad slot settles (when ads enabled) | `ad_placement`, `ad_status` | Common (optional) | Custom | `check_analytics.py` |

---

## 3. Prompt Alias Reconciliation (Zero-Duplicate Mapping)

To preserve full compatibility with Pune's existing live GA4 property (`G-M42PJPERWJ`), the ecosystem uses Pune's proven event names as the canonical standard and maps requested concept names cleanly without double-firing:

| Requested Concept | Canonical Ecosystem Event / Parameter |
| --- | --- |
| `route_planner_open` | `journey_planner_open` |
| `route_search` / `route_search_failed` | `journey_search` (`result_status`: `ok` vs error status) |
| `route_search_completed` | `journey_result_view` |
| `route_details_viewed` / `route_shared` | `journey_result_click` (`action`: `show_stops` / `share` / `copy_link`) |
| `station_selected` | `station_search_result_select` or `metro_map_station_select` |
| `station_details_viewed` | `page_view` (`content_group="station"`, `content_id=<slug>`) |
| `search_no_results` | `search` / `station_search` (`search_result_count=0`, `search_term="(no match)"`) |
| `fare_information_viewed` / `timetable_viewed` / `metro_line_viewed` / `route_map_viewed` | `page_view` with corresponding `content_group` + `content_id` |
| `internal_navigation` / `breadcrumb_click` | `navigation_click` (`nav_area="breadcrumb"` for breadcrumbs) |
| `external_link_click` | `outbound_link_click` |
| `app_download_cta_view` | `app_promotion_view` |
| `app_store_redirect` | `app_download_click` (`promotion_placement="qr"`) |

---

## 4. GA4 Custom Definitions Budget

- **Event-scoped Custom Dimensions:** **41 of 50 used** (35 in `params` + 6 in `pmg_page`: `network_id`, `network_name`, `platform`, `environment`, `content_id`, `page_language`).
- **Event-scoped Custom Metrics:** **5 of 50 used** (`total_stops`, `interchange_count`, `estimated_fare`, `estimated_fare_max`, `estimated_duration`).
- **Built-in GA4 Dimensions Used Directly:** `content_group`, `device_category`, `search_term`, `percent_scrolled`, `link_url`, `link_domain`, `link_text`, `method`.
