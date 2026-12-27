#!/usr/bin/env python3
"""Generate k8s/monitoring/dashboards/fare-check.json (Prometheus uid "prometheus", Loki uid "loki")."""
import json, pathlib

P = {"type": "prometheus", "uid": "prometheus"}
L = {"type": "loki", "uid": "loki"}
panels, y = [], 0

def add(title, typ, ds, expr, w, h, x, desc="", legend="", instant=False, **extra):
    """expr is one query, or a list of (legend, query) pairs."""
    pairs = expr if isinstance(expr, list) else [(legend, expr)]
    targets = []
    for i, (name, e) in enumerate(pairs):
        t = {"refId": "ABCDEFGH"[i], "expr": e, "datasource": ds, "legendFormat": name}
        if ds is P:
            t.update({"instant": instant, "range": not instant})
        else:
            t["queryType"] = "instant" if instant else "range"
        targets.append(t)
    p = {"id": len(panels) + 1, "title": title, "description": desc, "type": typ, "datasource": ds,
         "gridPos": {"x": x, "y": y, "w": w, "h": h}, "targets": targets,
         "options": {}, "fieldConfig": {"defaults": {}, "overrides": []}}
    p.update(extra)
    panels.append(p)

stat = {"options": {"colorMode": "value", "graphMode": "area", "textMode": "value",
                    "reduceOptions": {"calcs": ["lastNotNull"]}}}
whole = {**stat, "fieldConfig": {"defaults": {"decimals": 0}, "overrides": []}}
# Events are counted from the app's logs, not from farecheck_events_total. That counter has no series
# until the first event after a restart, so increase() misses that event and shows "No data" before it.
# "or vector(0)" turns "nothing happened" into 0.
# Limits: Loki keeps 7 days, so longer ranges undercount. A 0 can also mean the site was down.
LOG = '{namespace="fare-check", container="fare-check"} | json | msg="event"'
def ev(e, o=".*", rng="$__range"):
    return f'sum(count_over_time({LOG} | event="{e}" | outcome=~"{o}" [{rng}])) or vector(0)'

add("Page views", "stat", P, 'sum(increase(farecheck_page_views_total[$__range]))', 4, 4, 0, instant=True, **whole)
add("Verified users (OTP ok)", "stat", L, ev("otp_verify", "ok"), 4, 4, 4, instant=True, **whole)
add("Lookups", "stat", L, ev("lookup", "no_flag|flagged|under_review"), 4, 4, 8, instant=True, **whole)
add("Flagged results", "stat", L, ev("lookup", "flagged"), 4, 4, 12, instant=True, **whole)
add("Reports accepted", "stat", L, ev("report", "ok"), 4, 4, 16, instant=True, **whole)
add("Disputes opened", "stat", L, ev("dispute", "ok"), 4, 4, 20, instant=True, **whole)
y += 4
DONE = "ok|no_flag|flagged|under_review"
add("Funnel: views → verify → lookup → report", "timeseries", L,
    [(e, ev(e, DONE, "1h")) for e in ("otp_request", "otp_verify", "lookup", "report")],
    12, 8, 0, desc="Hourly counts of each step, from the app's logs.")
BAD = "bad_.*|duplicate_code|already_reported|self_report|rate_limited|not_owner|no_session"
add("Rejected actions (abuse signals)", "timeseries", L,
    [("all rejected", f'sum(count_over_time({LOG} | outcome=~"{BAD}" [1h])) or vector(0)'),
     ("{{event}} {{outcome}}", f'sum by (event, outcome) (count_over_time({LOG} | outcome=~"{BAD}" [1h]))')],
    12, 8, 12,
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
