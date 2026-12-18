#!/usr/bin/env python3
"""Generate k8s/monitoring/dashboards/blog-visitors.json (Grafana, Loki datasource uid "loki")."""
import json, pathlib

SEL = '{namespace="blog", app="blog"}'
RX = (r'^\S+ - \S+ \[[^\]]+\] "(?P<method>\S+) (?P<path>\S+)[^"]*" (?P<status>\d{3}) (?P<bytes>\d+) '
      r'"(?P<referer>[^"]*)" "(?P<ua>[^"]*)" "(?P<ip>[^",]*)[^"]*"(?: "(?P<country>[^"]*)")?')
BOT = r'(?i).*(bot|crawl|spider|slurp|preview|wordpress|curl|wget|python|go-http|scan|headless).*'
BASE = f'{SEL} != "/healthz" | regexp `{RX}`'
HUMAN = (BASE + ' | status=~"2..|304"'
         r' | path!~`.*\.(css|js|ico|png|jpg|svg|xml|txt|php|env)(\?.*)?$`'
         r' | path!~`/(wp-|xmlrpc|\.git|admin).*`'
         f' | ua!~`{BOT}`')
BOTS = BASE + f' | ua=~`{BOT}`'
DS = {"type": "loki", "uid": "loki"}

panels, y = [], 0
def add(title, typ, expr, w, h, x=0, instant=True, desc="", **extra):
    t = {"refId": "A", "expr": expr, "queryType": "instant" if instant else "range", "datasource": DS}
    p = {"id": len(panels) + 1, "title": title, "description": desc, "type": typ, "datasource": DS,
         "gridPos": {"x": x, "y": y, "w": w, "h": h}, "targets": [t],
         "options": {}, "fieldConfig": {"defaults": {}, "overrides": []}}
    p.update(extra); panels.append(p)

def table(title, label, header, expr, w, x, desc=""):
    add(title, "table", expr, w, 10, x, desc=desc,
        transformations=[
            {"id": "reduce", "options": {"reducers": ["lastNotNull"], "labelsToFields": True}},
            {"id": "organize", "options": {"excludeByName": {"Field": True},
                                           "renameByName": {label: header, "Last *": "Views", "Last": "Views"}}},
            {"id": "sortBy", "options": {"sort": [{"field": "Views", "desc": True}]}}],
        options={"showHeader": True, "cellHeight": "sm"})

stat = {"options": {"colorMode": "value", "graphMode": "none", "textMode": "value"}}
add("Page views", "stat", f'sum(count_over_time({HUMAN} [$__range]))', 6, 4, 0,
    desc="Pages opened by people (assets, scanners and bots excluded). Estimate.", **stat)
add("Visitors", "stat", f'count(sum by (ip) (count_over_time({HUMAN} [$__range])))', 6, 4, 6,
    desc="Distinct visitor IPs. Several people behind one IP count once.", **stat)
add("Countries", "stat", f'count(sum by (country) (count_over_time({HUMAN} | country!="" [$__range])))', 6, 4, 12, **stat)
add("Bot / scanner requests", "stat", f'sum(count_over_time({BOTS} [$__range]))', 6, 4, 18, **stat)
y = 4
add("Page views over time", "timeseries", f'sum(count_over_time({HUMAN} [$__interval]))', 24, 7, instant=False,
    fieldConfig={"defaults": {"custom": {"drawStyle": "bars", "fillOpacity": 60}, "displayName": "Page views"}, "overrides": []})
y = 11
table("What they read", "path", "Page", f'sum by (path) (count_over_time({HUMAN} [$__range]))', 8, 0)
table("Where they are", "country", "Country", f'sum by (country) (count_over_time({HUMAN} | country!="" [$__range]))', 8, 8,
      desc="Cloudflare's country of the visitor IP. Logged from 2026-12-17 22:07 UTC.")
table("How they found you", "referer", "Referrer",
      f'sum by (referer) (count_over_time({HUMAN} | referer!="-" | referer!~`https?://(www\\.)?njsafaris\\.com.*` [$__range]))', 8, 16,
      desc="t.co = X/Twitter. Direct visits have no referrer and are not listed.")
y = 21
add("Recent visits", "logs",
    f'{HUMAN} | line_format `{{{{.country | default "??"}}}}  {{{{.path}}}}  ← {{{{.referer}}}}`', 24, 12, instant=False,
    desc="One line per page view: country, page, referrer.",
    options={"showTime": True, "wrapLogMessage": True, "sortOrder": "Descending", "enableLogDetails": True})
y = 33
add("Bots and scanners (raw)", "logs", BOTS + ' | line_format `{{.status}} {{.path}}  {{.ua}}`', 24, 8, instant=False)

d = {"title": "Blog visitors", "uid": "blog-visitors", "schemaVersion": 39, "editable": True,
     "time": {"from": "now-7d", "to": "now"}, "refresh": "1m", "tags": ["blog", "loki"],
     "timezone": "browser", "panels": panels}
out = pathlib.Path(__file__).resolve().parents[2] / "k8s/monitoring/dashboards/blog-visitors.json"
out.write_text(json.dumps(d, indent=1) + "\n")
print("wrote", out)
