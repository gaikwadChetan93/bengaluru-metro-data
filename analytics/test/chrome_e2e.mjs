import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const CHROME_BIN = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".xml": "application/xml",
  ".txt": "text/plain",
};

function startStaticServer(dir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, "http://127.0.0.1");
      let p = path.join(dir, decodeURIComponent(u.pathname));
      if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, "index.html");
      if (!fs.existsSync(p)) {
        res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
        res.end(fs.readFileSync(path.join(dir, "404.html")));
        return;
      }
      const ext = path.extname(p);
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(p).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, base: `http://127.0.0.1:${port}` });
    });
  });
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener("open", res);
      this.ws.addEventListener("error", rej);
    });
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method) {
        const cbs = this.listeners.get(msg.method) || [];
        cbs.forEach((fn) => fn(msg.params));
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }
  async eval(expr) {
    const res = await this.send("Runtime.evaluate", {
      expression: expr,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error("JS exception: " + (res.exceptionDetails.exception?.description || res.exceptionDetails.text));
    }
    return res.result?.value;
  }
  close() {
    try { this.ws.close(); } catch {}
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, timeoutMs = 6000, msg = "condition") {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = await fn();
    if (val) return val;
    await sleep(50);
  }
  throw new Error(`Timed out waiting for ${msg}`);
}

async function launchChrome(userDataDir) {
  const proc = spawn(CHROME_BIN, [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--remote-debugging-port=0",
    `--user-data-dir=${userDataDir}`,
    "--window-size=1280,860",
    "about:blank",
  ], { stdio: ["ignore", "pipe", "pipe"] });

  const wsUrl = await new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("Chrome startup timeout: " + buf)), 10000);
    proc.stderr.on("data", (d) => {
      buf += d.toString();
      const m = /DevTools listening on (ws:\/\/[^\s]+)/.exec(buf);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    proc.on("exit", (code) => { clearTimeout(timer); reject(new Error(`Chrome exited ${code}: ${buf}`)); });
  });
  return { proc, wsUrl };
}

async function openTab(browserWs) {
  const port = new URL(browserWs).port;
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = targets.find((t) => t.type === "page") || await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  const cdp = new CDPClient(page.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Network.enable");
  await cdp.send("DOM.enable");
  return cdp;
}

function buildNoAnalyticsCopy(tmpDir) {
  fs.cpSync(ROOT, tmpDir, { recursive: true, filter: (src) => !src.includes(".git") });
  execFileSync("python3", ["analytics/apply_analytics.py", "--no-analytics"], {
    cwd: tmpDir,
    stdio: "pipe",
  });
}

(async () => {
  if (!fs.existsSync(CHROME_BIN)) {
    console.error("Chrome binary not found at", CHROME_BIN);
    process.exit(2);
  }

  const results = [];
  const check = (name, cond, detail = "") => {
    results.push({ name, pass: !!cond, detail });
    console.log((cond ? "PASS " : "FAIL ") + name + (cond || !detail ? "" : " -> " + detail));
  };

  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "blr-e2e-"));
  const noAnalyticsDir = path.join(tmpBase, "plain");
  const profile1 = path.join(tmpBase, "prof1");
  const profile2 = path.join(tmpBase, "prof2");
  buildNoAnalyticsCopy(noAnalyticsDir);

  const plainSrv = await startStaticServer(noAnalyticsDir);
  const liveCfgSrv = await startStaticServer(ROOT);
  const chrome1 = await launchChrome(profile1);
  const chrome2 = await launchChrome(profile2);

  try {
    // --- PART A: --no-analytics build check ---
    {
      const cdp = await openTab(chrome1.wsUrl);
      const pageErrors = [];
      const thirdParty = [];
      cdp.on("Runtime.exceptionThrown", (e) => pageErrors.push(e.exceptionDetails?.text || "exception"));
      cdp.on("Network.requestWillBeSent", (req) => {
        const u = new URL(req.request.url);
        if (!["127.0.0.1", "localhost"].includes(u.hostname) && u.protocol.startsWith("http")) {
          thirdParty.push(u.href);
        }
      });

      const goto = async (url) => {
        const loaded = new Promise((r) => {
          const h = () => r();
          cdp.on("Page.loadEventFired", h);
        });
        await cdp.send("Page.navigate", { url });
        await loaded;
        await sleep(300);
      };

      await goto(plainSrv.base + "/");
      const bannerCount = await cdp.eval(`document.querySelectorAll('.cc').length`);
      check("no-analytics: no consent banner when IDs empty", bannerCount === 0);
      check("no-analytics: zero third-party requests", thirdParty.length === 0, thirdParty.join(", "));
      const cfg = await cdp.eval(`window.PMGAnalytics && window.PMGAnalytics.config()`);
      check("no-analytics: PMGAnalytics config network=bengaluru", cfg && cfg.network_id === "bengaluru" && cfg.platform === "web", JSON.stringify(cfg));

      // Real planner test: Majestic -> Whitefield
      await cdp.eval(`document.querySelector('[data-quick]').click()`);
      await waitFor(() => cdp.eval(`document.querySelector('.result.show') !== null`), 4000, "planner result");
      const fareText = await cdp.eval(`document.querySelector('.result .kpi.fare b')?.textContent`);
      check("no-analytics: real planner renders fare", /₹\d+/.test(fareText || ""), fareText);

      // Real interactive map test
      await cdp.eval(`document.querySelector('[data-map]')?.scrollIntoView({ block: 'center' })`);
      await sleep(500);
      await cdp.eval(`document.querySelector('[data-map] svg .st[data-id="majestic"] circle.hit')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))`);
      await waitFor(() => cdp.eval(`document.querySelector('.map-panel h3') !== null`), 4000, "map panel");
      const mapTitle = await cdp.eval(`document.querySelector('.map-panel h3')?.textContent`);
      check("no-analytics: map station panel works", (mapTitle || "").length > 0, mapTitle);

      const cls = await cdp.eval(`(() => {
        let s = 0;
        for (const e of performance.getEntriesByType('layout-shift')) if (!e.hadRecentInput) s += e.value;
        return s;
      })()`);
      check("no-analytics: zero CLS", cls === 0, String(cls));
      check("no-analytics: zero JS exceptions", pageErrors.length === 0, pageErrors.join("; "));
      cdp.close();
    }

    // --- PART B: Actual Configured Build (GTM-WK33B9XB + zpqhkgrupz) with Stubbed Network ---
    {
      const cdp = await openTab(chrome2.wsUrl);
      const pageErrors = [];
      const thirdParty = [];
      cdp.on("Runtime.exceptionThrown", (e) => pageErrors.push(e.exceptionDetails?.text || "exception"));

      await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "https://*" }] });
      cdp.on("Fetch.requestPaused", async (ev) => {
        const url = ev.request.url;
        thirdParty.push(url);
        if (url.includes("www.googletagmanager.com/gtm.js")) {
          const body = Buffer.from("window.__gtmLoads=(window.__gtmLoads||0)+1;").toString("base64");
          await cdp.send("Fetch.fulfillRequest", {
            requestId: ev.requestId,
            responseCode: 200,
            responseHeaders: [{ name: "Content-Type", value: "application/javascript" }],
            body,
          });
        } else if (url.includes("www.clarity.ms/tag/")) {
          const body = Buffer.from("window.__clrLoads=(window.__clrLoads||0)+1;").toString("base64");
          await cdp.send("Fetch.fulfillRequest", {
            requestId: ev.requestId,
            responseCode: 200,
            responseHeaders: [{ name: "Content-Type", value: "application/javascript" }],
            body,
          });
        } else {
          await cdp.send("Fetch.failRequest", { requestId: ev.requestId, errorReason: "Aborted" });
        }
      });

      const goto = async (url, referrer) => {
        const loaded = new Promise((r) => {
          const h = () => r();
          cdp.on("Page.loadEventFired", h);
        });
        await cdp.send("Page.navigate", referrer ? { url, referrer } : { url });
        await loaded;
        await sleep(350);
      };

      // 1. Kannada banner check (no Pune/Marathi leak)
      await goto(liveCfgSrv.base + "/kn/");
      const knBanner = await cdp.eval(`document.querySelector('.cc-t')?.textContent`);
      check("live-cfg: Kannada consent banner localized for Bengaluru", /ಬೆಂಗಳೂರು ಮೆಟ್ರೋ ಮಾರ್ಗದರ್ಶಿ/.test(knBanner || "") && !/पुणे|Pune/.test(knBanner || ""), knBanner);
      check("live-cfg: zero third-party requests before consent", thirdParty.length === 0, thirdParty.join(", "));

      // 2. Reject flow
      await cdp.eval(`document.querySelector('[data-cc="none"]').click()`);
      await sleep(150);
      await goto(liveCfgSrv.base + "/stations/indiranagar/");
      check("live-cfg: reject persists across navigation with 0 requests", thirdParty.length === 0 && (await cdp.eval(`document.querySelector('.cc') === null`)));

      // Reset storage for accept + UTM carry-over flow
      await cdp.eval(`localStorage.clear(); sessionStorage.clear();`);
      await goto(liveCfgSrv.base + "/stations/indiranagar/?utm_source=whatsapp&utm_medium=social&utm_campaign=blr_launch", "http://www.google.com/");
      await goto(liveCfgSrv.base + "/plan/");
      check("live-cfg: nothing loaded before consent on second page", thirdParty.length === 0);

      await cdp.eval(`document.querySelector('[data-cc="all"]').click()`);
      await sleep(300);
      check("live-cfg: GTM-WK33B9XB and Clarity zpqhkgrupz requested once on accept",
        thirdParty.filter((u) => u.includes("gtm.js?id=GTM-WK33B9XB")).length === 1 &&
        thirdParty.filter((u) => u.includes("clarity.ms/tag/zpqhkgrupz")).length === 1, thirdParty.join(", "));

      const pmgPage = await cdp.eval(`(window.dataLayer || []).find(x => x && x.pmg_page)?.pmg_page`);
      check("live-cfg: pmg_page has network_id, network_name, platform, environment, UTM & referrer",
        pmgPage && pmgPage.network_id === "bengaluru" && pmgPage.network_name === "Bengaluru Metro" && pmgPage.platform === "web" &&
        pmgPage.environment === "development" && pmgPage.content_group === "planner" &&
        /utm_source=whatsapp/.test(pmgPage.page_location || "") && pmgPage.page_referrer === "http://www.google.com/",
        JSON.stringify(pmgPage));

      // 3. Planner flow on /
      await goto(liveCfgSrv.base + "/");
      await cdp.eval(`(() => {
        window.addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); });
      })()`);
      await cdp.eval(`document.querySelector('[data-quick]').click()`);
      await waitFor(() => cdp.eval(`document.querySelector('.result.show') !== null`), 4000, "live-cfg quick route");
      await cdp.eval(`document.querySelector('[data-back]')?.click()`);
      await sleep(200);
      await cdp.eval(`document.querySelector('.swap')?.click()`);
      await sleep(200);
      const evNames = await cdp.eval(`(window.dataLayer || []).filter(x => x && x.event === 'pmg_event').map(x => x.pmg_name)`);
      check("live-cfg: planner events fire (open, search, result_view, swap, result_click)",
        ["page_view", "journey_planner_open", "journey_search", "journey_result_view", "journey_result_click", "journey_station_swap"].every((n) => evNames.includes(n)),
        evNames.join(", "));

      // 4. Mobile menu open/close + FAQ + BMRC official outbound link
      await cdp.eval(`document.querySelector('.menu-btn').click()`);
      await sleep(100);
      await cdp.eval(`document.querySelector('#menu [data-close]').click()`);
      await sleep(100);
      await cdp.eval(`document.querySelector('details.acc:not([open]) summary')?.click()`);
      await sleep(100);
      await cdp.eval(`document.querySelector('.ft a[href*="bmrc.co.in"]')?.click()`);
      await sleep(100);

      const evs = await cdp.eval(`(window.dataLayer || []).filter(x => x && x.event === 'pmg_event')`);
      check("live-cfg: mobile_menu_open & mobile_menu_close fired",
        evs.some((e) => e.pmg_name === "mobile_menu_open") && evs.some((e) => e.pmg_name === "mobile_menu_close" && e.pmg_p.action === "button"));
      check("live-cfg: faq_expand fired", evs.some((e) => e.pmg_name === "faq_expand"));
      check("live-cfg: bmrc.co.in tracked as official outbound link",
        evs.some((e) => e.pmg_name === "outbound_link_click" && e.pmg_p.link_type === "official" && e.pmg_p.link_domain === "www.bmrc.co.in"));

      // 5. Station page masthead Open in maps tracking
      await goto(liveCfgSrv.base + "/stations/nadaprabhu-kempegowda-station-majestic/");
      await cdp.eval(`window.addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); })`);
      await cdp.eval(`document.querySelector('.mast a[data-track="station_directions_click"]').click()`);
      await sleep(100);
      const stEvs = await cdp.eval(`(window.dataLayer || []).filter(x => x && x.event === 'pmg_event')`);
      check("live-cfg: masthead station_directions_click tracked",
        stEvs.some((e) => e.pmg_name === "station_directions_click" && e.pmg_p.station_id === "nadaprabhu-kempegowda-station-majestic"));

      // 6. 404 tracking check
      await goto(liveCfgSrv.base + "/missing-test-page");
      const p404 = await cdp.eval(`(window.dataLayer || []).find(x => x && x.pmg_page)?.pmg_page`);
      check("live-cfg: 404 page tracked with content_group=404", p404 && p404.content_group === "404" && p404.network_id === "bengaluru", JSON.stringify(p404));

      // 7. Consent withdrawal reload check
      await goto(liveCfgSrv.base + "/");
      const beforeWithdraw = thirdParty.length;
      await cdp.eval(`document.querySelector('.ft [data-consent-open]').click()`);
      await sleep(100);
      await cdp.eval(`document.querySelectorAll('[data-cc-k]').forEach(c => c.checked = false)`);
      const reloaded = new Promise((r) => { cdp.on("Page.loadEventFired", r); });
      await cdp.eval(`document.querySelector('[data-cc="save"]').click()`);
      await reloaded;
      await sleep(300);
      check("live-cfg: withdrawal reloads with 0 new third-party loads", thirdParty.length === beforeWithdraw && !(await cdp.eval(`window.__gtmLoads`)));

      const cls = await cdp.eval(`(() => {
        let s = 0;
        for (const e of performance.getEntriesByType('layout-shift')) if (!e.hadRecentInput) s += e.value;
        return s;
      })()`);
      check("live-cfg: zero CLS with consent banner", cls === 0, String(cls));
      check("live-cfg: zero JS exceptions", pageErrors.length === 0, pageErrors.join("; "));
      cdp.close();
    }
  } finally {
    chrome1.proc.kill("SIGKILL");
    chrome2.proc.kill("SIGKILL");
    plainSrv.server.close();
    liveCfgSrv.server.close();
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }

  const passed = results.filter((r) => r.pass).length;
  console.log(`\nChrome E2E summary: ${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
