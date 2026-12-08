import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const SITE_JS = fs.readFileSync(path.join(ROOT, "assets/site.js"), "utf8");
const TAXONOMY = JSON.parse(fs.readFileSync(path.join(ROOT, "analytics/taxonomy.json"), "utf8"));
const CONFIG = JSON.parse(fs.readFileSync(path.join(ROOT, "analytics/config.json"), "utf8"));

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); },
  };
}

class MockElement {
  constructor(tagName, doc, attrs = {}) {
    this.tagName = tagName.toUpperCase();
    this._doc = doc;
    this._attrs = { ...attrs };
    this._classes = new Set();
    this._listeners = {};
    this._children = [];
    this.parentNode = null;
    this.hidden = false;
    this.checked = false;
    this.value = "";
    this.textContent = "";
    this._innerHTML = "";
    this.open = false;
  }
  get className() { return Array.from(this._classes).join(" "); }
  set className(v) { this._classes = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get classList() {
    const self = this;
    return {
      add(...xs) { xs.forEach((x) => self._classes.add(x)); },
      remove(...xs) { xs.forEach((x) => self._classes.delete(x)); },
      toggle(x, force) {
        if (force === undefined) {
          if (self._classes.has(x)) { self._classes.delete(x); return false; }
          self._classes.add(x); return true;
        }
        if (force) self._classes.add(x); else self._classes.delete(x);
        return !!force;
      },
      contains(x) { return self._classes.has(x); },
    };
  }
  get attributes() {
    return Object.entries(this._attrs).map(([name, value]) => ({ name, value: String(value) }));
  }
  setAttribute(k, v) { this._attrs[k] = String(v); }
  get src() { return this._attrs.src || ""; }
  set src(v) { this._attrs.src = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this._attrs, k) ? this._attrs[k] : null; }
  hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this._attrs, k); }
  removeAttribute(k) { delete this._attrs[k]; }
  appendChild(el) {
    el.parentNode = this;
    this._children.push(el);
    if (this.tagName === "HEAD" && el.tagName === "SCRIPT" && el._attrs.src) {
      this._doc._scriptLoads.push(el._attrs.src);
    }
    return el;
  }
  insertBefore(el, ref) {
    return this.appendChild(el);
  }
  remove() {
    if (this.parentNode) {
      this.parentNode._children = this.parentNode._children.filter((c) => c !== this);
      this.parentNode = null;
    }
  }
  addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); }
  dispatchEvent(ev) {
    ev.target = ev.target || this;
    let cur = this;
    while (cur) {
      if (cur._listeners && cur._listeners[ev.type]) {
        cur._listeners[ev.type].forEach((fn) => fn(ev));
      }
      cur = cur.parentNode;
    }
  }
  click() { this.dispatchEvent({ type: "click", target: this, preventDefault() {} }); }
  focus() { this._doc.activeElement = this; }
  matches(sel) {
    if (sel.startsWith(".")) return this._classes.has(sel.slice(1));
    if (sel === "[data-consent-open]") return this.hasAttribute("data-consent-open");
    if (sel === "[data-cc]") return this.hasAttribute("data-cc");
    if (sel === "[data-cc-k]") return this.hasAttribute("data-cc-k");
    if (sel === "a[href]") return this.tagName === "A" && this.hasAttribute("href");
    if (sel === "[data-track]") return this.hasAttribute("data-track");
    if (sel === "details.acc") return this.tagName === "DETAILS" && this._classes.has("acc");
    return false;
  }
  closest(sel) {
    let cur = this;
    while (cur) {
      if (cur.matches && cur.matches(sel)) return cur;
      cur = cur.parentNode;
    }
    return null;
  }
    set innerHTML(htmlStr) {
    this._innerHTML = htmlStr;
    this._children = [];
    // Parse simple interactive elements generated for the consent banner
    for (const m of htmlStr.matchAll(/<input type="checkbox" data-cc-k="([a-z]+)"([^>]*)>/g)) {
      const inp = new MockElement("input", this._doc, { type: "checkbox", "data-cc-k": m[1] });
      inp.checked = /\bchecked\b/.test(m[2]);
      this.appendChild(inp);
    }
    for (const m of htmlStr.matchAll(/<button[^>]*data-cc="([a-z]+)"[^>]*>([^<]*)<\/button>/g)) {
      const btn = new MockElement("button", this._doc, { "data-cc": m[1] });
      btn.textContent = m[2];
      this.appendChild(btn);
    }
  }
  get innerHTML() { return this._innerHTML; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  querySelectorAll(sel) {
    const out = [];
    const walk = (n) => {
      for (const c of n._children) {
        if (sel === ".cc-opts" && c._classes.has("cc-opts")) out.push(c);
        else if (sel === "input" && c.tagName === "INPUT") out.push(c);
        else if (sel === "[data-cc-k]" && c.hasAttribute("data-cc-k")) out.push(c);
        else if (sel === "[data-cc]" && c.hasAttribute("data-cc")) out.push(c);
        else if (sel === "[data-close]" && c.hasAttribute("data-close")) out.push(c);
        walk(c);
      }
    };
    walk(this);
    if (sel === ".cc-opts" && out.length === 0 && this._innerHTML.includes('class="cc-opts"')) {
      const opts = new MockElement("div", this._doc);
      opts._classes.add("cc-opts");
      opts.hidden = true;
      this.appendChild(opts);
      out.push(opts);
    }
    return out;
  }
}

function createBrowserEnv({
  href = "https://bengaluru.metroguide.app/",
  referrer = "",
  lang = "en-IN",
  userAgent = "Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36",
  gtm = "",
  clarity = "",
  ctx = { g: "home" },
  net = {
    id: CONFIG.network_id,
    name: CONFIG.network_name,
    site: CONFIG.site_name,
    platform: CONFIG.platform,
    prod: CONFIG.production_host,
    official: CONFIG.official_domains,
  },
  localInit = {},
  sessionInit = {},
  cookies = "",
} = {}) {
  const urlObj = new URL(href);
  let reloaded = false;
  let cookieJar = cookies;

  const doc = {
    _scriptLoads: [],
    _listeners: {},
    referrer,
    title: net.site || "Bengaluru Metro Guide",
    hidden: false,
    documentElement: null,
    head: null,
    body: null,
    activeElement: null,
    createElement(tag) { return new MockElement(tag, doc); },
    getElementsByTagName(tag) {
      if (tag === "script") return [doc._firstScript];
      return [];
    },
    addEventListener(type, fn) { (doc._listeners[type] = doc._listeners[type] || []).push(fn); },
    dispatchEvent(ev) { (doc._listeners[ev.type] || []).forEach((fn) => fn(ev)); },
    get cookie() { return cookieJar; },
    set cookie(v) {
      const [nv] = v.split(";");
      const [name] = nv.split("=");
      if (/Max-Age=0/i.test(v)) {
        cookieJar = cookieJar.split(";").map((x) => x.trim()).filter((x) => x && !x.startsWith(name + "=")).join("; ");
      } else {
        cookieJar = (cookieJar ? cookieJar + "; " : "") + nv;
      }
    },
    querySelector(sel) {
      const m = /^meta\[name="([^"]+)"\]$/.exec(sel);
      if (m) return doc._metas[m[1]] || null;
      if (sel === ".brand span") return doc._brandSpan;
      if (sel === ".cc") return doc.body._children.find((c) => c._classes.has("cc")) || null;
      if (sel === "#menu") return doc._menu;
      if (sel === ".menu-btn") return doc._menuBtn;
      if (sel === "[data-consent-open]") return doc._consentBtn;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === "[data-consent-open]") return [doc._consentBtn];
      if (sel === "[data-close]") return [doc._menuCloseBtn];
      return [];
    },
  };

  doc.documentElement = new MockElement("html", doc);
  doc.documentElement.lang = lang;
  doc.head = new MockElement("head", doc);
  doc.body = new MockElement("body", doc);
  doc._firstScript = new MockElement("script", doc);
  doc.head.appendChild(doc._firstScript);

  doc._consentBtn = new MockElement("button", doc, { "data-consent-open": "" });
  doc._consentBtn.hidden = true;
  doc._brandSpan = new MockElement("span", doc);
  doc._brandSpan.textContent = lang.startsWith("kn") ? "ಬೆಂಗಳೂರು ಮೆಟ್ರೋ ಮಾರ್ಗದರ್ಶಿ" : (net.site || "Bengaluru Metro Guide");
  doc._menu = new MockElement("div", doc, { id: "menu", "aria-hidden": "true" });
  doc._menuBtn = new MockElement("button", doc, { class: "menu-btn", "aria-expanded": "false" });
  doc._menuBtn._classes.add("menu-btn");
  doc._menuCloseBtn = new MockElement("button", doc, { "data-close": "" });
  doc._menu.appendChild(doc._menuCloseBtn);

  doc._metas = {
    "pmg-root": { content: "./" },
    "pmg-data": { content: "assets/network.json" },
    "pmg-ctx": { content: JSON.stringify(ctx) },
    "pmg-net": { content: JSON.stringify(net) },
    "pmg-app": { content: JSON.stringify({ xp: "", v: [], ios: "", play: "https://play.google.com/store/apps/details?id=app.metroguide.bengaluru" }) },
  };
  if (gtm) doc._metas["pmg-gtm"] = { content: gtm };
  if (clarity) doc._metas["pmg-clarity"] = { content: clarity };

  const localStorage = makeStorage(localInit);
  const sessionStorage = makeStorage(sessionInit);
  const win = {
    document: doc,
    location: {
      href: urlObj.href,
      origin: urlObj.origin,
      protocol: urlObj.protocol,
      hostname: urlObj.hostname,
      host: urlObj.host,
      pathname: urlObj.pathname,
      search: urlObj.search,
      hash: urlObj.hash,
      reload() { reloaded = true; },
      replace(dest) { win._replacedUrl = dest; },
    },
    navigator: { userAgent, maxTouchPoints: 0 },
    localStorage,
    sessionStorage,
    URL,
    URLSearchParams,
    innerHeight: 860,
    scrollY: 0,
    matchMedia: () => ({ matches: false }),
    addEventListener: () => {},
    performance: { now: () => Date.now() },
    setTimeout,
    clearTimeout,
    console,
  };
  win.window = win;

  vm.runInNewContext(SITE_JS, win, { filename: "site.js" });

  return {
    win,
    doc,
    localStorage,
    sessionStorage,
    get reloaded() { return reloaded; },
    get cookies() { return cookieJar; },
    dataLayer() { return win.dataLayer || []; },
    pmgEvents() { return (win.dataLayer || []).filter((x) => x && x.event === "pmg_event"); },
    gtagCalls() { return (win.dataLayer || []).filter((x) => x && typeof x.length === "number" && !x.event).map((x) => Array.from(x)); },
  };
}

test("No-config mode: no banner, settings hidden, zero third-party loads, network context set", () => {
  const env = createBrowserEnv();
  const cfg = env.win.PMGAnalytics.config();
  const ctx = env.win.PMGAnalytics.context();
  assert.equal(cfg.network_id, "bengaluru");
  assert.equal(cfg.network_name, "Bengaluru Metro");
  assert.equal(cfg.platform, "web");
  assert.equal(cfg.environment, "production");
  assert.equal(ctx.network_id, "bengaluru");
  assert.equal(env.doc.querySelector(".cc"), null);
  assert.equal(env.doc._consentBtn.hidden, true);
  assert.equal(env.doc._scriptLoads.length, 0);

  env.win.PMGAnalytics.track("theme_change", { theme: "dark" });
  assert.equal(env.win.__pmgLog.length, 1);
  assert.equal(env.win.__pmgLog[0].ga, false);
  assert.equal(env.win.__pmgLog[0].context.network_id, "bengaluru");
  assert.equal(env.dataLayer().length, 0);
});

test("Environment classification: production, development, and staging", () => {
  const prod = createBrowserEnv({ href: "https://bengaluru.metroguide.app/plan/" });
  assert.equal(prod.win.PMGAnalytics.config().environment, "production");

  const dev = createBrowserEnv({ href: "http://localhost:8000/plan/" });
  assert.equal(dev.win.PMGAnalytics.config().environment, "development");

  const stg = createBrowserEnv({ href: "https://staging.bengaluru.metroguide.app/plan/" });
  assert.equal(stg.win.PMGAnalytics.config().environment, "staging");
});

test("Consent banner localization: English and Kannada use Bengaluru Metro Guide (no Pune/Marathi leak)", () => {
  const enEnv = createBrowserEnv({ gtm: "GTM-TESTBLR", clarity: "clr12345", lang: "en-IN" });
  const enBanner = enEnv.doc.querySelector(".cc");
  assert.ok(enBanner, "English banner should render");
  assert.match(enBanner.innerHTML, /Help improve Bengaluru Metro Guide/);
  assert.doesNotMatch(enBanner.innerHTML, /Pune Metro Guide/);

  const knEnv = createBrowserEnv({ gtm: "GTM-TESTBLR", clarity: "clr12345", lang: "kn-IN" });
  const knBanner = knEnv.doc.querySelector(".cc");
  assert.ok(knBanner, "Kannada banner should render");
  assert.match(knBanner.innerHTML, /ಬೆಂಗಳೂರು ಮೆಟ್ರೋ ಮಾರ್ಗದರ್ಶಿ/);
  assert.doesNotMatch(knBanner.innerHTML, /पुणे/);
  assert.doesNotMatch(knBanner.innerHTML, /Pune Metro Guide/);
  assert.equal(knEnv.doc._scriptLoads.length, 0, "Zero third-party scripts before consent");
});

test("Reject consent: zero third-party requests, pre-consent events never dispatched", () => {
  const env = createBrowserEnv({ gtm: "GTM-TESTBLR", clarity: "clr12345" });
  env.win.PMGAnalytics.track("theme_change", { theme: "dark" });
  assert.equal(env.pmgEvents().length, 0);

  const banner = env.doc.querySelector(".cc");
  const rejectBtn = banner.querySelectorAll("[data-cc]").find((b) => b.getAttribute("data-cc") === "none");
  rejectBtn.click();

  assert.equal(env.doc.querySelector(".cc"), null);
  assert.equal(env.doc._scriptLoads.length, 0);
  const stored = JSON.parse(env.localStorage.getItem("pmg-consent"));
  assert.equal(stored.a, false);
  assert.equal(stored.r, false);
});

test("Accept all: Consent Mode v2 order, network context in pmg_page, single page_view, Clarity tags", () => {
  const env = createBrowserEnv({
    href: "https://bengaluru.metroguide.app/stations/indiranagar/?utm_source=whatsapp&utm_medium=social&utm_campaign=launch",
    referrer: "https://www.google.com/",
    gtm: "GTM-TESTBLR",
    clarity: "clr12345",
    ctx: { g: "station", id: "indiranagar" },
  });
  const banner = env.doc.querySelector(".cc");
  const allowBtn = banner.querySelectorAll("[data-cc]").find((b) => b.getAttribute("data-cc") === "all");
  allowBtn.click();

  assert.equal(env.doc._scriptLoads.filter((s) => s.includes("gtm.js?id=GTM-TESTBLR")).length, 1);
  assert.equal(env.doc._scriptLoads.filter((s) => s.includes("clarity.ms/tag/clr12345")).length, 1);

  const gt = env.gtagCalls();
  const defIdx = gt.findIndex((g) => g[0] === "consent" && g[1] === "default");
  const updIdx = gt.findIndex((g) => g[0] === "consent" && g[1] === "update");
  assert.ok(defIdx > -1 && updIdx > defIdx, "Consent default must precede update");
  assert.equal(gt[defIdx][2].analytics_storage, "denied");
  assert.equal(gt[defIdx][2].ad_storage, "denied");
  assert.equal(gt[updIdx][2].analytics_storage, "granted");
  assert.equal(gt[updIdx][2].ad_storage, undefined, "ad_storage must remain denied");

  const setCall = gt.find((g) => g[0] === "set" && g[1] && g[1].send_page_view === false);
  assert.ok(setCall, "Automatic page_view disabled via gtag set");

  const pmgPage = env.dataLayer().find((x) => x.pmg_page).pmg_page;
  assert.equal(pmgPage.network_id, "bengaluru");
  assert.equal(pmgPage.network_name, "Bengaluru Metro");
  assert.equal(pmgPage.platform, "web");
  assert.equal(pmgPage.environment, "production");
  assert.equal(pmgPage.content_group, "station");
  assert.equal(pmgPage.content_id, "indiranagar");
  assert.equal(pmgPage.page_language, "en");
  assert.match(pmgPage.page_location, /utm_source=whatsapp/);
  assert.equal(pmgPage.page_referrer, "https://www.google.com/");

  const pv = env.pmgEvents().filter((e) => e.pmg_name === "page_view");
  assert.equal(pv.length, 1);

  const clrQ = env.win.clarity.q.map((a) => Array.from(a));
  assert.ok(clrQ.some((a) => a[0] === "set" && a[1] === "network_id" && a[2] === "bengaluru"));
  assert.ok(clrQ.some((a) => a[0] === "set" && a[1] === "content_group" && a[2] === "station"));
});

test("Consent withdrawal: deletes cookies and triggers reload", () => {
  const env = createBrowserEnv({
    gtm: "GTM-TESTBLR",
    clarity: "clr12345",
    cookies: "_ga=GA1.1.111.222; _clck=abc; _clsk=def",
    localInit: { "pmg-consent": JSON.stringify({ v: 1, a: true, r: true, p: false, o: "ar", t: Date.now() }) },
  });
  env.win.PMGAnalytics.openSettings();
  const banner = env.doc.querySelector(".cc");
  banner.querySelectorAll("[data-cc-k]").forEach((cb) => { cb.checked = false; });
  const saveBtn = banner.querySelectorAll("[data-cc]").find((b) => b.getAttribute("data-cc") === "save");
  saveBtn.click();

  assert.equal(env.reloaded, true);
  assert.equal(env.cookies, "");
});

test("Provider abstraction, parameter reset, deduplication, PII scrubbing, and error isolation", () => {
  const env = createBrowserEnv({
    gtm: "GTM-TESTBLR",
    localInit: { "pmg-consent": JSON.stringify({ v: 1, a: true, r: false, p: false, o: "a", t: Date.now() }) },
  });
  const received = [];
  env.win.PMGAnalytics.registerProvider("failing_provider", () => { throw new Error("boom"); });
  env.win.PMGAnalytics.registerProvider("capture", (evt) => received.push(evt));

  // PII scrubbing (distinct counts so dedupe doesn't collapse distinct test cases)
  env.win.PMGAnalytics.track("search", { search_type: "station_list", search_term: "user@example.com", search_result_count: 1 });
  env.win.PMGAnalytics.track("search", { search_type: "station_list", search_term: "+91 9876543210", search_result_count: 2 });
  env.win.PMGAnalytics.track("search", { search_type: "station_list", search_term: "1234 5678 9012", search_result_count: 3 });

  // Duplicate suppression within 700ms
  env.win.PMGAnalytics.track("theme_change", { theme: "dark" });
  env.win.PMGAnalytics.track("theme_change", { theme: "dark" });

  // Invalid event name rejected
  env.win.PMGAnalytics.track("INVALID EVENT", { foo: "bar" });

  const searchEvents = env.pmgEvents().filter((e) => e.pmg_name === "search");
  assert.equal(searchEvents.length, 3);
  searchEvents.forEach((e) => assert.equal(e.pmg_p.search_term, "(redacted)"));
  assert.equal(env.pmgEvents().filter((e) => e.pmg_name === "theme_change").length, 1);
  assert.equal(received.length, 4, "3 search + 1 theme_change despite failing_provider throwing");

  // Every pmg_event must be immediately preceded by pmg_p: null
  const dl = env.dataLayer();
  dl.forEach((entry, i) => {
    if (entry && entry.event === "pmg_event") {
      assert.ok(dl[i - 1] && "pmg_p" in dl[i - 1] && dl[i - 1].pmg_p === null);
    }
  });
});

test("Official link classification, mobile menu open/close, and app QR redirect", () => {
  const env = createBrowserEnv({
    gtm: "GTM-TESTBLR",
    localInit: { "pmg-consent": JSON.stringify({ v: 1, a: true, r: false, p: false, o: "a", t: Date.now() }) },
  });

  // Mobile menu open & close
  env.doc._menuBtn.click();
  env.doc._menuCloseBtn.click();
  assert.equal(env.pmgEvents().filter((e) => e.pmg_name === "mobile_menu_open").length, 1);
  const closeEvt = env.pmgEvents().find((e) => e.pmg_name === "mobile_menu_close");
  assert.equal(closeEvt.pmg_p.action, "button");

  // Outbound click to bmrc.co.in -> link_type = "official"
  const link = env.doc.createElement("a");
  link.setAttribute("href", "https://www.bmrc.co.in/timetable?foo=1");
  env.doc.dispatchEvent({ type: "click", target: link });
  const ob = env.pmgEvents().find((e) => e.pmg_name === "outbound_link_click");
  assert.equal(ob.pmg_p.link_type, "official");
  assert.equal(ob.pmg_p.link_url, "https://www.bmrc.co.in/timetable");

  // Contact click -> no raw email/phone
  const mail = env.doc.createElement("a");
  mail.setAttribute("href", "mailto:care.mobileutility@gmail.com");
  env.doc.dispatchEvent({ type: "click", target: mail });
  const cc = env.pmgEvents().find((e) => e.pmg_name === "contact_click");
  assert.equal(cc.pmg_p.method, "email");
  assert.doesNotMatch(JSON.stringify(cc), /care\.mobileutility/);

  // Taxonomy validation on all emitted events
  for (const e of env.pmgEvents()) {
    assert.ok(TAXONOMY.events[e.pmg_name], `Event ${e.pmg_name} missing from taxonomy`);
    for (const k of Object.keys(e.pmg_p)) {
      assert.ok(TAXONOMY.events[e.pmg_name].params.includes(k), `Param ${e.pmg_name}.${k} missing from taxonomy`);
    }
  }
});

test("App QR redirect, 300-event cap, and multi-network portability (Delhi)", () => {
  // App QR redirect (/app/?get=qr) on Android
  const qrEnv = createBrowserEnv({
    href: "https://bengaluru.metroguide.app/app/?get=qr",
    userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36",
    ctx: { g: "app" },
    gtm: "GTM-TESTBLR",
    localInit: { "pmg-consent": JSON.stringify({ v: 1, a: true, r: false, p: false, o: "a", t: Date.now() }) },
  });
  const dlClick = qrEnv.pmgEvents().find((e) => e.pmg_name === "app_download_click");
  assert.ok(dlClick, "QR scan on Android should emit app_download_click");
  assert.equal(dlClick.pmg_p.promotion_placement, "qr");
  assert.equal(dlClick.pmg_p.app_platform, "android");
  assert.match(qrEnv.win._replacedUrl || "", /play\.google\.com.*utm_medium%3Ddesktop_qr/);

  // 300-event hard cap per page view
  const capEnv = createBrowserEnv({
    gtm: "GTM-TESTBLR",
    localInit: { "pmg-consent": JSON.stringify({ v: 1, a: true, r: false, p: false, o: "a", t: Date.now() }) },
  });
  for (let i = 0; i < 350; i++) {
    capEnv.win.PMGAnalytics.track("faq_expand", { faq_question: "Q" + i, faq_index: i + 1 });
  }
  assert.ok(capEnv.pmgEvents().length <= 301, "Cap of 300 track() events + 1 page_view enforced");

  // Multi-network portability: Delhi config
  const delhi = createBrowserEnv({
    href: "https://delhi.metroguide.app/stations/rajiv-chowk/",
    lang: "hi-IN",
    ctx: { g: "station", id: "rajiv-chowk" },
    net: {
      id: "delhi",
      name: "Delhi Metro",
      site: "Delhi Metro Guide",
      platform: "web",
      prod: "delhi.metroguide.app",
      official: ["delhimetrorail.com"],
    },
    gtm: "GTM-DELHI1",
    localInit: { "pmg-consent": JSON.stringify({ v: 1, a: true, r: false, p: false, o: "a", t: Date.now() }) },
  });
  const cfg = delhi.win.PMGAnalytics.config();
  assert.equal(cfg.network_id, "delhi");
  assert.equal(cfg.network_name, "Delhi Metro");
  assert.equal(cfg.environment, "production");
  assert.equal(delhi.win.PMGAnalytics.isOfficialHost("www.delhimetrorail.com"), true);
  assert.equal(delhi.win.PMGAnalytics.isOfficialHost("bmrc.co.in"), false);
});
