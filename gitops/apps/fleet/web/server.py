"""Fleet: a read-only view of the three nodes. Standard library only.

The browser never sends a query. This server asks Prometheus a fixed list of questions,
keeps the answer for a few seconds, and serves it as one JSON document.
"""
import json
import os
import re
import threading
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PROM = os.environ.get("PROMETHEUS_URL", "http://kube-prometheus-stack-prometheus.monitoring.svc:9090")
PORT = int(os.environ.get("PORT", "8080"))
WEB = Path(__file__).resolve().parent
CACHE_SECONDS = 10
HISTORY_SECONDS, STEP = 3600, 120

FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
}
CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

INSTANT = {
    "names": "node_uname_info",
    "ready": 'kube_node_status_condition{condition="Ready",status="true"}',
    "cordoned": "kube_node_spec_unschedulable",
    "boot": "node_boot_time_seconds",
    "temp": 'max by(instance)(node_hwmon_temp_celsius{chip="platform_coretemp_0"})',
    "disk_free": 'node_filesystem_avail_bytes{mountpoint="/"}',
    "cores": 'count by(instance)(node_cpu_seconds_total{mode="idle"})',
    "pods": 'kube_pod_info{created_by_kind!~"DaemonSet|Job"}',
    "pods_ready": 'kube_pod_status_ready{condition="true"} == 1',
}
HISTORY = {
    "cpu": '100 * (1 - avg by(instance)(rate(node_cpu_seconds_total{mode="idle"}[5m])))',
    "ram": "100 * (1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)",
    "ts_in": 'sum(rate(container_network_receive_bytes_total{namespace="tailscale"}[5m]))',
    "ts_out": 'sum(rate(container_network_transmit_bytes_total{namespace="tailscale"}[5m]))',
}


def ask(path, **params):
    url = f"{PROM}/api/v1/{path}?{urllib.parse.urlencode(params)}"
    with urllib.request.urlopen(url, timeout=5) as r:
        body = json.load(r)
    if body.get("status") != "success":
        raise RuntimeError("Prometheus rejected a query")
    return body["data"]["result"]


def workload(metric):
    """Name of the thing that owns a pod: a Deployment, StatefulSet or database cluster."""
    name = metric.get("created_by_name", "")
    if metric.get("created_by_kind") == "ReplicaSet":
        name = re.sub(r"-[a-z0-9]+$", "", name)
    return f'{metric["namespace"]}/{name}'


def collect():
    now = int(time.time())
    with ThreadPoolExecutor(8) as pool:
        instant = {k: pool.submit(ask, "query", query=q) for k, q in INSTANT.items()}
        history = {
            k: pool.submit(ask, "query_range", query=q, start=now - HISTORY_SECONDS, end=now, step=STEP)
            for k, q in HISTORY.items()
        }
        instant = {k: f.result() for k, f in instant.items()}
        history = {k: f.result() for k, f in history.items()}

    # Hardware metrics are labelled by address, Kubernetes ones by node name.
    names = {r["metric"]["instance"]: r["metric"]["nodename"] for r in instant["names"]}

    def by_node(rows):
        out = {}
        for r in rows:
            name = r["metric"].get("node") or names.get(r["metric"].get("instance"))
            if name:
                out[name] = float(r["value"][1])
        return out

    def series(rows):
        return [[int(t), round(float(v), 2)] for t, v in rows[0]["values"]] if rows else []

    values = {k: by_node(v) for k, v in instant.items() if k not in ("names", "pods", "pods_ready")}
    past = {
        k: {names[r["metric"]["instance"]]: series([r]) for r in history[k] if r["metric"].get("instance") in names}
        for k in ("cpu", "ram")
    }

    ready_pods = {(r["metric"]["namespace"], r["metric"]["pod"]) for r in instant["pods_ready"]}
    workloads, pod_count, etcd = {}, {}, []
    for r in instant["pods"]:
        m = r["metric"]
        node, is_ready = m.get("node", ""), (m["namespace"], m["pod"]) in ready_pods
        if m["namespace"] == "kube-system" and m["pod"] == f"etcd-{node}":
            if is_ready:
                etcd.append(node)
            continue
        if m.get("created_by_kind") not in ("ReplicaSet", "StatefulSet", "Cluster"):
            continue
        w = workloads.setdefault(workload(m), {"kind": m["created_by_kind"], "ready": []})
        if is_ready:
            w["ready"].append(node)
            pod_count[node] = pod_count.get(node, 0) + 1

    nodes = []
    for name in sorted(values["ready"]):
        node = {k: v.get(name) for k, v in values.items()}
        node.update(
            name=name,
            ready=values["ready"][name] == 1,
            cordoned=values["cordoned"].get(name) == 1,
            pods=pod_count.get(name, 0),
            cpu=past["cpu"].get(name, []),
            ram=past["ram"].get(name, []),
        )
        nodes.append(node)
    if not nodes:
        raise RuntimeError("Prometheus returned no nodes")
    return {
        "time": now,
        "nodes": nodes,
        "etcd": sorted(etcd),
        "workloads": workloads,
        "tailscale": {"in": series(history["ts_in"]), "out": series(history["ts_out"])},
    }


class Snapshot:
    """One shared answer, so many open tabs cost Prometheus the same as one."""

    def __init__(self):
        self.lock, self.data, self.tried, self.failed = threading.Lock(), None, 0.0, False

    def get(self):
        with self.lock:
            if time.monotonic() - self.tried > CACHE_SECONDS or not self.tried:
                try:
                    self.data, self.failed = collect(), False
                except Exception as e:  # keep the last good answer and say it is old
                    self.failed = True
                    print(f"collect failed: {type(e).__name__}: {e}", flush=True)
                self.tried = time.monotonic()
            return self.data, self.failed


SNAPSHOT = Snapshot()


class Handler(BaseHTTPRequestHandler):
    server_version, sys_version = "fleet", ""
    timeout = 15

    def reply(self, code, kind, body):
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/healthz":  # says this process is up, not that Prometheus is
            self.reply(200, "text/plain", b"ok")
        elif path == "/api/fleet":
            data, failed = SNAPSHOT.get()
            body = json.dumps({"stale": failed, "data": data}, separators=(",", ":")).encode()
            self.reply(200 if data else 503, "application/json", body)
        elif path in FILES:
            name, kind = FILES[path]
            self.reply(200, kind, (WEB / name).read_bytes())
        else:
            self.reply(404, "text/plain", b"not found")

    do_HEAD = do_GET

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    print(f"listening on {PORT}, reading {PROM}", flush=True)
    ThreadingHTTPServer(("", PORT), Handler).serve_forever()
