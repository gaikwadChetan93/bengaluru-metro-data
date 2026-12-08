#!/usr/bin/env python3
"""Applies network metadata, analytics meta tags, station direction tracking, 404 tracking,
and asset cache-busting hashes across the built Bengaluru Metro Guide website.

    python3 analytics/apply_analytics.py
    PMG_GTM_ID=GTM-XXXXXXX PMG_CLARITY_ID=abcd1234ef python3 analytics/apply_analytics.py
    python3 analytics/apply_analytics.py --no-analytics
"""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[1]
HERE = pathlib.Path(__file__).resolve().parent

ID_FORMATS = {
    "gtm_container_id": ("PMG_GTM_ID", r"GTM-[A-Z0-9]{4,12}"),
    "ga4_measurement_id": ("PMG_GA4_ID", r"G-[A-Z0-9]{4,14}"),
    "clarity_project_id": ("PMG_CLARITY_ID", r"[a-z0-9]{6,14}"),
}


def load_config(no_analytics: bool) -> dict:
    cfg = json.loads((HERE / "config.json").read_text(encoding="utf-8"))
    out = dict(cfg)
    for key, (env_var, pat) in ID_FORMATS.items():
        val = (os.environ.get(env_var) or cfg.get(key) or "").strip()
        if val and not re.fullmatch(pat, val):
            raise SystemExit(f"Invalid {key}: {val!r} (expected pattern {pat})")
        out[key] = "" if no_analytics else val
    return out


def asset_hash() -> str:
    css = (ROOT / "assets" / "site.css").read_text(encoding="utf-8")
    js = (ROOT / "assets" / "site.js").read_text(encoding="utf-8")
    netj = (ROOT / "assets" / "network.json").read_text(encoding="utf-8")
    return hashlib.sha256((css + js + netj).encode("utf-8")).hexdigest()[:10]


def upsert_meta_block(doc: str, net_meta: str, gtm: str, clarity: str) -> str:
    # Remove any existing pmg-net / pmg-gtm / pmg-clarity meta tags first (idempotent)
    doc = re.sub(r'<meta name="pmg-(?:net|gtm|clarity)" content="[^"]*">\n?', "", doc)
    insert = net_meta
    if gtm:
        insert += f'\n<meta name="pmg-gtm" content="{html.escape(gtm, quote=True)}">'
    if clarity:
        insert += f'\n<meta name="pmg-clarity" content="{html.escape(clarity, quote=True)}">'
    m = re.search(r'<meta name="pmg-app" content="[^"]*">', doc)
    if m:
        return doc[:m.end()] + "\n" + insert + doc[m.end():]
    m = re.search(r'<meta name="pmg-ctx" content="[^"]*">', doc)
    if m:
        return doc[:m.end()] + "\n" + insert + doc[m.end():]
    return doc


def update_station_masthead_tracking(doc: str, rel: str) -> str:
    # Extract station slug from stations/<slug>/index.html or kn/stations/<slug>/index.html
    m = re.match(r"^(?:kn/)?stations/([^/]+)/index\.html$", rel)
    if not m:
        return doc
    slug = html.escape(m.group(1), quote=True)
    # Match masthead Open in maps button (<a class="btn btn-ghost btn-sm" href="https://www.google.com/maps/search/..." ...>)
    pattern = re.compile(
        r'(<a class="btn btn-ghost btn-sm" href="https://www\.google\.com/maps/search/[^"]*" rel="nofollow noopener")(>)'
    )
    return pattern.sub(
        rf'\1 data-track="station_directions_click" data-track-station_id="{slug}"\2',
        doc,
    )


def update_404(cfg: dict, ver: str, net_meta: str, gtm: str, clarity: str) -> bool:
    p = ROOT / "404.html"
    if not p.exists():
        return False
    base = cfg["base_url"].rstrip("/")
    ctx_meta = '<meta name="pmg-ctx" content="{&quot;g&quot;:&quot;404&quot;}">'
    meta_lines = f"{ctx_meta}\n{net_meta}"
    if gtm:
        meta_lines += f'\n<meta name="pmg-gtm" content="{html.escape(gtm, quote=True)}">'
    if clarity:
        meta_lines += f'\n<meta name="pmg-clarity" content="{html.escape(clarity, quote=True)}">'

    doc = f"""<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Page not found | {html.escape(cfg["site_name"], quote=True)}</title>
{meta_lines}
<link rel="stylesheet" href="/assets/site.css?v={ver}"><link rel="icon" type="image/png" href="/favicon.png">
<script src="/assets/site.js?v={ver}" defer></script></head>
<body><main><section class="mast" style="min-height:100svh;display:flex;align-items:center"><div class="wrap">
<a class="brand" href="{base}/" style="color:#fff;margin-bottom:40px;display:inline-flex"><img src="{base}/assets/app/icon-96.webp" width="34" height="34" alt="" decoding="async"><span>{html.escape(cfg["site_name"], quote=True)}</span></a>
<h1>This station isn't on the map</h1><p class="lead">The page you wanted doesn't exist or has moved.</p>
<div class="mast-row"><a class="btn btn-light" href="{base}/">Home</a><a class="btn btn-ghost" href="{base}/plan/">Plan a journey</a><a class="btn btn-ghost" href="{base}/stations/">All stations</a><a class="btn btn-ghost" href="{base}/kn/" lang="kn">ಕನ್ನಡ</a></div>
</div></section></main></body></html>
"""
    p.write_text(doc, encoding="utf-8")
    return True


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--no-analytics", action="store_true", help="Strip GTM and Clarity IDs while keeping pmg-net")
    args = ap.parse_args()

    cfg = load_config(args.no_analytics)
    ver = asset_hash()
    net_payload = json.dumps(
        {
            "id": cfg["network_id"],
            "name": cfg["network_name"],
            "site": cfg["site_name"],
            "platform": cfg["platform"],
            "prod": cfg["production_host"],
            "official": cfg.get("official_domains", []),
        },
        ensure_ascii=False,
        separators=(",", ":"),
    )
    net_meta = f'<meta name="pmg-net" content="{html.escape(net_payload, quote=True)}">'
    gtm = cfg["gtm_container_id"]
    clarity = cfg["clarity_project_id"]

    pages = sorted(p for p in ROOT.rglob("*.html") if p.name not in ("404.html", "privacy.html"))
    updated = 0
    for f in pages:
        rel = f.relative_to(ROOT).as_posix()
        orig = f.read_text(encoding="utf-8")
        doc = upsert_meta_block(orig, net_meta, gtm, clarity)
        doc = update_station_masthead_tracking(doc, rel)
        doc = re.sub(
            r'(assets/(?:network\.json|site\.css|site\.js)\?v=)[0-9a-f]{10}',
            rf'\g<1>{ver}',
            doc,
        )
        if doc != orig:
            f.write_text(doc, encoding="utf-8")
            updated += 1

    update_404(cfg, ver, net_meta, gtm, clarity)
    print(
        f"Updated {updated}/{len(pages)} content pages + 404.html "
        f"(network={cfg['network_id']}, asset_ver={ver}, gtm={gtm or 'off'}, clarity={clarity or 'off'})"
    )


if __name__ == "__main__":
    main()
