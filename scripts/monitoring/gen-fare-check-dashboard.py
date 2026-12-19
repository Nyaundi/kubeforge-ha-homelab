#!/usr/bin/env python3
"""Generate k8s/monitoring/dashboards/fare-check.json (Prometheus uid "prometheus", Loki uid "loki")."""
import json, pathlib

P = {"type": "prometheus", "uid": "prometheus"}
L = {"type": "loki", "uid": "loki"}
panels, y = [], 0

def add(title, typ, ds, expr, w, h, x, desc="", legend="", instant=False, **extra):
    t = {"refId": "A", "expr": expr, "datasource": ds}
    if ds is P:
        t.update({"legendFormat": legend, "instant": instant, "range": not instant})
    else:
        t["queryType"] = "range"
    p = {"id": len(panels) + 1, "title": title, "description": desc, "type": typ, "datasource": ds,
         "gridPos": {"x": x, "y": y, "w": w, "h": h}, "targets": [t],
         "options": {}, "fieldConfig": {"defaults": {}, "overrides": []}}
    p.update(extra)
    panels.append(p)

stat = {"options": {"colorMode": "value", "graphMode": "area", "textMode": "value",
                    "reduceOptions": {"calcs": ["lastNotNull"]}}}
ev = lambda e, o=".*": f'sum(increase(farecheck_events_total{{event="{e}",outcome=~"{o}"}}[$__range]))'

add("Page views", "stat", P, 'sum(increase(farecheck_page_views_total[$__range]))', 4, 4, 0, instant=True, **stat)
add("Verified users (OTP ok)", "stat", P, ev("otp_verify", "ok"), 4, 4, 4, instant=True, **stat)
add("Lookups", "stat", P, ev("lookup", "no_flag|flagged|under_review"), 4, 4, 8, instant=True, **stat)
add("Flagged results", "stat", P, ev("lookup", "flagged"), 4, 4, 12, instant=True, **stat)
add("Reports accepted", "stat", P, ev("report", "ok"), 4, 4, 16, instant=True, **stat)
add("Disputes opened", "stat", P, ev("dispute", "ok"), 4, 4, 20, instant=True, **stat)
y += 4
add("Funnel: views → verify → lookup → report", "timeseries", P,
    'sum by (event) (increase(farecheck_events_total{event=~"otp_request|otp_verify|lookup|report",outcome!~"bad_.*|no_session|rate_limited|error"}[1h]))',
    12, 8, 0, legend="{{event}}", desc="Hourly counts of each step.")
add("Rejected actions (abuse signals)", "timeseries", P,
    'sum by (event, outcome) (increase(farecheck_events_total{outcome=~"bad_.*|duplicate_code|already_reported|self_report|rate_limited|not_owner|no_session"}[1h]))',
    12, 8, 12, legend="{{event}} {{outcome}}",
    desc="Spikes in duplicate codes, self-reports or rate limits suggest someone gaming reports.")
y += 8
add("Requests per second by status", "timeseries", P,
    'sum by (status) (rate(farecheck_http_requests_total{route!~".*z"}[5m]))', 8, 8, 0, legend="{{status}}")
add("p95 latency by route", "timeseries", P,
    'histogram_quantile(0.95, sum by (le, route) (rate(farecheck_http_request_duration_seconds_bucket{route!~".*z"}[5m])))',
    8, 8, 8, legend="{{route}}", fieldConfig={"defaults": {"unit": "s"}, "overrides": []})
add("Page views by country", "piechart", P,
    'sum by (country) (increase(farecheck_page_views_total[$__range]))', 8, 8, 16, legend="{{country}}", instant=True,
    options={"reduceOptions": {"calcs": ["lastNotNull"]}, "legend": {"displayMode": "table", "placement": "right", "values": ["value"]}})
y += 8
add("Live request log (no numbers or codes are ever logged)", "logs", L,
    '{namespace="fare-check", container="fare-check"} | json | msg=~"http|event"', 24, 12, 0,
    options={"showTime": True, "wrapLogMessage": True, "sortOrder": "Descending"})

dash = {"title": "fare-check", "uid": "fare-check", "schemaVersion": 39, "editable": True,
        "time": {"from": "now-24h", "to": "now"}, "refresh": "1m", "tags": ["fare-check"], "panels": panels}
out = pathlib.Path(__file__).resolve().parents[2] / "k8s/monitoring/dashboards/fare-check.json"
out.write_text(json.dumps(dash, indent=1) + "\n")
print(out)
