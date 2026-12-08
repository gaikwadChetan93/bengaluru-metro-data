#!/usr/bin/env python3
"""Builds a Google Tag Manager container JSON from analytics/config.json and analytics/taxonomy.json.

    python3 analytics/gtm_container.py
    python3 analytics/gtm_container.py --ga4 G-XXXXXXXXXX --gtm GTM-XXXXXXX

Import in GTM: Admin > Import container > choose analytics/gtm-container.json >
workspace: Default > Merge (or Overwrite on an empty container) > Preview > Submit.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
ACC, CON = "0", "0"
INIT_ALL_PAGES = "2147479573"  # GTM's built-in "Initialization - All Pages" trigger


def tpl(key: str, value: str) -> dict:
    return {"type": "TEMPLATE", "key": key, "value": value}


def table(key: str, rows: list[tuple[str, str]]) -> dict:
    return {
        "type": "LIST",
        "key": key,
        "list": [{"type": "MAP", "map": [tpl("parameter", k), tpl("parameterValue", v)]} for k, v in rows],
    }


def dlv(vid: int, name: str, path: str) -> dict:
    return {
        "accountId": ACC,
        "containerId": CON,
        "variableId": str(vid),
        "name": name,
        "type": "v",
        "parameter": [
            {"type": "INTEGER", "key": "dataLayerVersion", "value": "2"},
            {"type": "BOOLEAN", "key": "setDefaultValue", "value": "false"},
            tpl("name", path),
        ],
        "fingerprint": "0",
        "formatValue": {},
    }


def build(ga4: str, gtm: str, site_name: str) -> dict:
    tax = json.loads((HERE / "taxonomy.json").read_text(encoding="utf-8"))
    variables, vid = [], 10
    variables.append({
        "accountId": ACC,
        "containerId": CON,
        "variableId": str(vid),
        "name": "Const - GA4 Measurement ID",
        "type": "c",
        "parameter": [tpl("value", ga4 or "G-REPLACE_ME")],
        "fingerprint": "0",
        "formatValue": {},
    })
    vid += 1
    variables.append(dlv(vid, "DLV - pmg_name", "pmg_name"))
    vid += 1

    page_fields = [
        "network_id",
        "network_name",
        "platform",
        "environment",
        "content_group",
        "content_id",
        "page_language",
        "page_location",
        "page_referrer",
    ]
    for k in page_fields:
        variables.append(dlv(vid, f"DLV - page.{k}", f"pmg_page.{k}"))
        vid += 1

    params = list(tax["params"])
    for k in params:
        variables.append(dlv(vid, f"DLV - p.{k}", f"pmg_p.{k}"))
        vid += 1

    triggers = [{
        "accountId": ACC,
        "containerId": CON,
        "triggerId": "5",
        "name": "CE - pmg_event",
        "type": "CUSTOM_EVENT",
        "customEventFilter": [{
            "type": "EQUALS",
            "parameter": [tpl("arg0", "{{_event}}"), tpl("arg1", "pmg_event")],
        }],
        "fingerprint": "0",
    }]

    context_keys = (
        "network_id",
        "network_name",
        "platform",
        "environment",
        "content_group",
        "content_id",
        "page_language",
    )
    page_ctx = [(k, "{{DLV - page.%s}}" % k) for k in context_keys]

    google_tag = {
        "accountId": ACC,
        "containerId": CON,
        "tagId": "1",
        "name": "GA4 - Google tag",
        "type": "googtag",
        "priority": {"type": "INTEGER", "value": "10"},
        "parameter": [
            tpl("tagId", "{{Const - GA4 Measurement ID}}"),
            table("configSettingsTable", [
                ("send_page_view", "false"),
                ("page_location", "{{DLV - page.page_location}}"),
                ("page_referrer", "{{DLV - page.page_referrer}}"),
                ("cookie_expires", "34128000"),
            ] + page_ctx),
        ],
        "fingerprint": "0",
        "firingTriggerId": [INIT_ALL_PAGES],
        "tagFiringOption": "ONCE_PER_EVENT",
        "monitoringMetadata": {"type": "MAP"},
        "consentSettings": {"consentStatus": "NOT_SET"},
    }

    event_tag = {
        "accountId": ACC,
        "containerId": CON,
        "tagId": "2",
        "name": "GA4 - pmg_event (all custom events)",
        "type": "gaawe",
        "parameter": [
            {"type": "BOOLEAN", "key": "sendEcommerceData", "value": "false"},
            {"type": "BOOLEAN", "key": "enhancedUserId", "value": "false"},
            tpl("eventName", "{{DLV - pmg_name}}"),
            tpl("measurementIdOverride", "{{Const - GA4 Measurement ID}}"),
            table("eventSettingsTable", page_ctx + [(k, "{{DLV - p.%s}}" % k) for k in params]),
        ],
        "fingerprint": "0",
        "firingTriggerId": ["5"],
        "tagFiringOption": "ONCE_PER_EVENT",
        "monitoringMetadata": {"type": "MAP"},
        "consentSettings": {"consentStatus": "NOT_SET"},
    }

    builtins = [
        {"accountId": ACC, "containerId": CON, "type": t, "name": n}
        for t, n in (
            ("PAGE_URL", "Page URL"),
            ("PAGE_HOSTNAME", "Page Hostname"),
            ("PAGE_PATH", "Page Path"),
            ("REFERRER", "Referrer"),
            ("EVENT", "Event"),
        )
    ]
    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    return {
        "exportFormatVersion": 2,
        "exportTime": now,
        "containerVersion": {
            "path": f"accounts/{ACC}/containers/{CON}/versions/0",
            "accountId": ACC,
            "containerId": CON,
            "containerVersionId": "0",
            "container": {
                "path": f"accounts/{ACC}/containers/{CON}",
                "accountId": ACC,
                "containerId": CON,
                "name": site_name,
                "publicId": gtm or "GTM-XXXXXXX",
                "usageContext": ["WEB"],
            },
            "tag": [google_tag, event_tag],
            "trigger": triggers,
            "variable": variables,
            "builtInVariable": builtins,
            "fingerprint": "0",
        },
    }


def check(container: dict) -> list[str]:
    """Validate internal variable, trigger, and row limits before export."""
    cv = container["containerVersion"]
    names = {v["name"] for v in cv["variable"]} | {"_event"} | {b["name"] for b in cv["builtInVariable"]}
    trig = {t["triggerId"] for t in cv["trigger"]} | {INIT_ALL_PAGES}
    errs = []
    for ref in re.findall(r"\{\{([^}]+)\}\}", json.dumps(cv)):
        if ref not in names:
            errs.append(f"unknown variable {{{{{ref}}}}}")
    for t in cv["tag"]:
        errs += [f"tag {t['name']}: unknown trigger {x}" for x in t["firingTriggerId"] if x not in trig]
        n = next((p for p in t["parameter"] if p["key"] == "eventSettingsTable"), None)
        if n and len(n["list"]) > 100:
            errs.append(f"tag {t['name']}: too many parameters ({len(n['list'])})")
    ids = [v["variableId"] for v in cv["variable"]]
    if len(ids) != len(set(ids)):
        errs.append("duplicate variable IDs")
    return errs


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--config", default=str(HERE / "config.json"), help="Path to network analytics config.json")
    ap.add_argument("--ga4", help="Override GA4 Measurement ID (G-XXXXXXXXXX)")
    ap.add_argument("--gtm", help="Override GTM Container ID (GTM-XXXXXXX)")
    ap.add_argument("--out", default=str(HERE / "gtm-container.json"), help="Output container JSON path")
    args = ap.parse_args()

    cfg = json.loads(pathlib.Path(args.config).read_text(encoding="utf-8"))
    ga4 = (args.ga4 or os.environ.get("PMG_GA4_ID") or cfg.get("ga4_measurement_id") or "").strip()
    if ga4 and not re.fullmatch(r"G-[A-Z0-9]{4,14}", ga4):
        raise SystemExit(f"Invalid GA4 Measurement ID: {ga4!r}")
    gtm = (args.gtm or os.environ.get("PMG_GTM_ID") or cfg.get("gtm_container_id") or "").strip()
    if gtm and not re.fullmatch(r"GTM-[A-Z0-9]{4,12}", gtm):
        raise SystemExit(f"Invalid GTM Container ID: {gtm!r}")

    site_name = cfg.get("site_name") or "Metro Guide"
    container = build(ga4, gtm, site_name)
    errs = check(container)
    if errs:
        raise SystemExit("\n".join(errs))

    out_path = pathlib.Path(args.out)
    out_path.write_text(json.dumps(container, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    n_vars = len(container["containerVersion"]["variable"])
    print(f"Wrote {out_path}: 2 tags, 1 trigger, {n_vars} variables, site={site_name!r}, GA4={ga4 or 'G-REPLACE_ME'}")


if __name__ == "__main__":
    main()
