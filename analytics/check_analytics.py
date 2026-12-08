#!/usr/bin/env python3
"""Validates Bengaluru Metro Guide HTML, SEO, analytics taxonomy, and GTM container integrity.

    python3 analytics/check_analytics.py
"""

from __future__ import annotations

import html.parser
import json
import pathlib
import posixpath
import re
import sys
import urllib.parse
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parents[1]
HERE = pathlib.Path(__file__).resolve().parent
VOID = {
    "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta",
    "source", "track", "wbr", "circle", "polyline", "path", "rect", "line",
}


class Page(html.parser.HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack, self.errors = [], []
        self.title = self.desc = self.canonical = None
        self.h1 = 0
        self.links, self.hreflang, self.ld, self.track = [], [], [], []
        self.metas = {}
        self.images_without_alt = 0
        self._in_title = self._in_ld = False
        self._buf = ""

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag not in VOID:
            self.stack.append(tag)
        if tag == "title" and not self.stack[:-1].count("svg"):
            self._in_title, self._buf = True, ""
        if tag == "meta" and a.get("name"):
            self.metas[a["name"]] = a.get("content", "")
            if a["name"] == "description":
                self.desc = a.get("content")
        if tag == "link" and a.get("rel") == "canonical":
            self.canonical = a.get("href")
        if tag == "link" and a.get("rel") == "alternate" and a.get("hreflang"):
            self.hreflang.append(a["hreflang"])
        if tag == "h1":
            self.h1 += 1
        if tag == "img" and "alt" not in a:
            self.images_without_alt += 1
        for k in ("href", "src"):
            if a.get(k):
                self.links.append(a[k])
        if tag == "script" and a.get("src") and urllib.parse.urlparse(a["src"]).netloc:
            parsed = urllib.parse.urlparse(a["src"])
            if parsed.netloc not in ("bengaluru.metroguide.app",):
                self.errors.append(f"third-party script in HTML: {a['src']} (must load after consent via site.js)")
        for k, v in a.items():
            if k == "data-track":
                self.track.append(("event", v))
            elif k.startswith("data-track-"):
                self.track.append(("param", k[11:].replace("-", "_")))
        if tag == "script" and a.get("type") == "application/ld+json":
            self._in_ld, self._buf = True, ""

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID and self.stack and self.stack[-1] == tag:
            self.stack.pop()

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        if not self.stack or self.stack[-1] != tag:
            self.errors.append(f"unexpected </{tag}> (open: {self.stack[-3:]})")
            return
        self.stack.pop()
        if tag == "title" and self._in_title:
            if self.title is None:
                self.title = self._buf.strip()
            self._in_title = False
        if tag == "script" and self._in_ld:
            try:
                self.ld.append(json.loads(self._buf))
            except ValueError as e:
                self.errors.append(f"bad JSON-LD: {e}")
            self._in_ld = False

    def handle_data(self, data):
        if self._in_title or self._in_ld:
            self._buf += data


def track_calls(js: str):
    """Yield (event_name, parameter_object_source) for every track(...) and track.once(...) call."""
    for m in re.finditer(r'\btrack(\.once)?\(', js):
        i = m.end()
        if m.group(1):
            depth = 0
            while i < len(js):
                c = js[i]
                if c in "([{":
                    depth += 1
                elif c in ")]}":
                    depth -= 1
                elif c == "," and depth == 0:
                    break
                i += 1
            i += 1
        n = re.match(r'\s*"([a-z_]+)"\s*,\s*\{', js[i:])
        if not n:
            continue
        j = i + n.end() - 1
        depth, k = 0, j
        while k < len(js):
            if js[k] == "{":
                depth += 1
            elif js[k] == "}":
                depth -= 1
                if depth == 0:
                    break
            k += 1
        body = js[j + 1:k]
        flat, depth = [], 0
        for c in body:
            if c in "([{":
                depth += 1
            elif c in ")]}":
                depth -= 1
            elif depth == 0:
                flat.append(c)
        yield n.group(1), "".join(flat)


def check_taxonomy_and_js(errors: list[str], warnings: list[str]) -> tuple[set[str], set[str], set[str]]:
    tax = json.loads((HERE / "taxonomy.json").read_text(encoding="utf-8"))
    events = set(tax["events"])
    params = set(tax["params"])
    dims = [k for k, v in tax["params"].items() if v["type"] == "dimension"]
    # Network + page custom dims: network_id, network_name, platform, environment, content_id, page_language
    total_dims = len(dims) + 6
    if total_dims > 50:
        errors.append(f"GA4 event-scoped custom dimension limit exceeded: {total_dims} > 50")

    js_path = ROOT / "assets" / "site.js"
    js = js_path.read_text(encoding="utf-8")
    used = set()
    for name, body in track_calls(js):
        used.add(name)
        if name not in events:
            errors.append(f"site.js sends undeclared event {name!r}")
            continue
        for k in re.findall(r"(?:^|[{,])\s*([a-z_]+)\s*:", body):
            if k not in params:
                errors.append(f"site.js: {name}.{k} isn't in taxonomy.json params")
            elif k not in tax["events"][name]["params"]:
                errors.append(f"site.js: {name}.{k} isn't declared for event {name!r}")
    for m in re.finditer(r'data-track="([a-z_]+)"', js):
        used.add(m.group(1))
        if m.group(1) not in events:
            errors.append(f"site.js dynamic data-track={m.group(1)!r} isn't in taxonomy.json")

    return events, params, used


def check_gtm_container(errors: list[str]) -> None:
    p = HERE / "gtm-container.json"
    if not p.exists():
        errors.append("analytics/gtm-container.json missing (run analytics/gtm_container.py)")
        return
    c = json.loads(p.read_text(encoding="utf-8"))
    cv = c["containerVersion"]
    names = {v["name"] for v in cv["variable"]} | {"_event"} | {b["name"] for b in cv["builtInVariable"]}
    trig = {t["triggerId"] for t in cv["trigger"]} | {"2147479573"}
    for ref in re.findall(r"\{\{([^}]+)\}\}", json.dumps(cv)):
        if ref not in names:
            errors.append(f"gtm-container.json: dangling variable reference {{{{{ref}}}}}")
    for t in cv["tag"]:
        for tid in t["firingTriggerId"]:
            if tid not in trig:
                errors.append(f"gtm-container.json: tag {t['name']!r} references missing trigger {tid}")
    for ctx_key in ("network_id", "network_name", "platform", "environment", "content_group", "content_id", "page_language"):
        if f"DLV - page.{ctx_key}" not in names:
            errors.append(f"gtm-container.json: missing DLV - page.{ctx_key}")


def main() -> int:
    errors, warnings = [], []
    cfg = json.loads((HERE / "config.json").read_text(encoding="utf-8"))
    events, params, used = check_taxonomy_and_js(errors, warnings)
    check_gtm_container(errors)

    pages = sorted(p for p in ROOT.rglob("*.html") if p.name not in ("404.html", "privacy.html"))
    canonicals = []
    for f in pages:
        rel = f.relative_to(ROOT).as_posix()
        text = f.read_text(encoding="utf-8")
        pg = Page()
        pg.feed(text)
        errors.extend(f"{rel}: {e}" for e in pg.errors)
        if pg.stack:
            errors.append(f"{rel}: unclosed tags {pg.stack}")
        if not pg.title or not pg.desc or not pg.canonical or pg.h1 != 1 or len(pg.hreflang) < 2:
            errors.append(f"{rel}: failed core SEO tags")
        else:
            canonicals.append(pg.canonical)
        if pg.images_without_alt:
            errors.append(f"{rel}: {pg.images_without_alt} images without alt")
        try:
            net = json.loads(pg.metas.get("pmg-net", "{}"))
            if net.get("id") != cfg["network_id"] or net.get("platform") != "web":
                errors.append(f"{rel}: invalid pmg-net meta {net!r}")
        except ValueError as e:
            errors.append(f"{rel}: bad pmg-net JSON ({e})")
        if "pmg-ctx" not in pg.metas:
            errors.append(f"{rel}: missing pmg-ctx meta")
        for kind, val in pg.track:
            if kind == "event":
                used.add(val)
                if val not in events:
                    errors.append(f"{rel}: data-track={val} not in taxonomy.json")
            elif val not in params:
                errors.append(f"{rel}: data-track parameter {val} not in taxonomy.json")

        here = posixpath.dirname(rel)
        for link in pg.links:
            u = urllib.parse.urlparse(link)
            if u.scheme or link.startswith(("#", "mailto:", "tel:", "//")):
                continue
            target = posixpath.normpath(posixpath.join(here, urllib.parse.unquote(u.path)))
            path = ROOT / target
            if link.endswith("/") or path.is_dir():
                path = path / "index.html"
            if not path.exists():
                errors.append(f"{rel}: broken local link {link}")

    # 404 & privacy checks
    p404 = ROOT / "404.html"
    if p404.exists():
        pg4 = Page()
        pg4.feed(p404.read_text(encoding="utf-8"))
        if '"g":"404"' not in pg4.metas.get("pmg-ctx", ""):
            errors.append("404.html: missing pmg-ctx {\"g\":\"404\"}")
        if not pg4.metas.get("pmg-net"):
            errors.append("404.html: missing pmg-net")

    priv = ROOT / "privacy.html"
    if priv.exists():
        ptxt = priv.read_text(encoding="utf-8")
        if 'id="website"' not in ptxt or 'id="reset-choice"' not in ptxt:
            errors.append("privacy.html: missing #website section or #reset-choice control")
        pg_p = Page()
        pg_p.feed(ptxt)
        if pg_p.canonical:
            canonicals.append(pg_p.canonical)

    sm = ROOT / "sitemap.xml"
    if sm.exists():
        locs = {
            e.text for e in ET.parse(sm).getroot().findall("{http://www.sitemaps.org/schemas/sitemap/0.9}url/{http://www.sitemaps.org/schemas/sitemap/0.9}loc")
            if e.text
        }
        for c in canonicals:
            if c not in locs:
                errors.append(f"sitemap.xml missing canonical: {c}")
    else:
        errors.append("sitemap.xml missing")

    tax = json.loads((HERE / "taxonomy.json").read_text(encoding="utf-8"))
    unused_common = sorted(
        e for e in events - used
        if not tax["events"][e].get("auto") and e not in ("nearby_places_click", "nearby_attraction_click", "ad_slot_status")
    )
    if unused_common:
        warnings.append(f"common events not emitted by current Bengaluru pages/JS: {unused_common}")

    for w in warnings:
        print("warning:", w)
    for e in errors[:50]:
        print("error:", e)
    print(f"Checked {len(pages)} content pages + 404 + privacy: {len(errors)} errors, {len(warnings)} warnings")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
