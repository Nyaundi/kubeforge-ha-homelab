// FareCheck status page: status.farecheck.co.ke
//
// Two independent signal sources, so the page stays truthful when the homelab is down:
//   1. External probes (this Worker's cron, every minute, from Cloudflare's network).
//   2. Internal telemetry pushed by a CronJob in the cluster that reads Prometheus
//      (the same data Grafana shows). If pushes stop, those components go "unknown"
//      and the page says monitoring is delayed instead of showing stale green.
//
// Only operational signals are public. Business metrics (lookups, reports, flags,
// countries) stay in Grafana.

const COMPONENTS = [
  { id: "website", name: "Website", desc: "farecheck.co.ke pages", source: "probe" },
  { id: "api", name: "Lookups & reports", desc: "Application readiness", source: "probe" },
  { id: "database", name: "Database", desc: "Postgres replicas", source: "push" },
  { id: "errors", name: "Error rate", desc: "Share of requests failing (5xx)", source: "push" },
  { id: "latency", name: "Response time", desc: "p95 server latency", source: "push" },
  { id: "hosting", name: "Hosting", desc: "Nairobi Kubernetes cluster", source: "push" },
];
const PUSH_STALE_S = 300;
const DAYS = 90;
const RETAIN_S = 92 * 86400;

const minute = (t = Date.now()) => Math.floor(t / 60000) * 60;

// ---------- probes ----------
async function probe(url, timeoutMs = 10000) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "user-agent": "farecheck-status/1" },
      cf: { cacheTtl: 0 },
    });
    const ms = Date.now() - t0;
    if (r.status !== 200) return { state: "down", value: ms };
    return { state: ms > 4000 ? "degraded" : "ok", value: ms };
  } catch {
    return { state: "down", value: Date.now() - t0 };
  }
}

async function runProbes(env) {
  const ts = minute();
  // Retry once before calling something down: one dropped packet is not an outage.
  const check = async (url) => {
    let r = await probe(url);
    if (r.state === "down") r = await probe(url);
    return r;
  };
  const [web, api] = await Promise.all([check(env.SITE + "/"), check(env.SITE + "/readyz")]);
  await writeChecks(env, ts, { website: web, api });
  // Prune roughly once an hour.
  if (ts % 3600 === 0) await env.DB.prepare("DELETE FROM checks WHERE ts < ?").bind(ts - RETAIN_S).run();
}

async function writeChecks(env, ts, map) {
  const stmt = env.DB.prepare(
    "INSERT OR REPLACE INTO checks (ts, component, state, value) VALUES (?, ?, ?, ?)"
  );
  await env.DB.batch(
    Object.entries(map).map(([c, r]) => stmt.bind(ts, c, r.state, r.value ?? null))
  );
}

// ---------- push from the cluster ----------
function num(v, lo, hi) {
  const n = Number(v);
  return Number.isFinite(n) && n >= lo && n <= hi ? n : null;
}

function classify(p) {
  const out = {};
  const db = num(p.db_ready, 0, 16), dbWant = num(p.db_instances, 1, 16);
  if (db !== null && dbWant !== null)
    out.database = { state: db === 0 ? "down" : db < dbWant ? "degraded" : "ok", value: db };
  const er = num(p.error_ratio, 0, 1);
  if (er !== null) out.errors = { state: er >= 0.1 ? "down" : er >= 0.02 ? "degraded" : "ok", value: er };
  const p95 = num(p.p95_seconds, 0, 600);
  if (p95 !== null) out.latency = { state: p95 >= 3 ? "down" : p95 >= 1 ? "degraded" : "ok", value: p95 * 1000 };
  const n = num(p.nodes_ready, 0, 64), nWant = num(p.nodes_total, 1, 64);
  if (n !== null && nWant !== null)
    out.hosting = { state: n * 2 <= nWant ? "down" : n < nWant ? "degraded" : "ok", value: n };
  return out;
}

// Which machines are missing, for the Telegram alert only: snapshot() must never read this.
// Bad or absent names (an older status-push) become an empty list, and the alert falls back to a count.
const NODE_NAME = /^[a-z0-9][a-z0-9.-]{0,62}$/;
function nodeInfo(p) {
  const m = p.nodes_missing;
  const valid = Array.isArray(m) && m.length <= 16 && m.every((x) => typeof x === "string" && NODE_NAME.test(x));
  return { ready: num(p.nodes_ready, 0, 64), total: num(p.nodes_total, 1, 64), missing: valid ? m : [] };
}

async function timingSafeEqual(a, b) {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  return crypto.subtle.timingSafeEqual(ha, hb);
}

async function authed(req, secret) {
  const h = req.headers.get("authorization") || "";
  return !!secret && h.startsWith("Bearer ") && (await timingSafeEqual(h.slice(7), secret));
}

async function handlePush(req, env) {
  if (!(await authed(req, env.PUSH_TOKEN))) return new Response("unauthorized", { status: 401 });
  const body = await req.text();
  if (body.length > 4096) return new Response("too large", { status: 413 });
  let p;
  try { p = JSON.parse(body); } catch { return new Response("bad json", { status: 400 }); }
  if (!p || typeof p !== "object") return new Response("bad json", { status: 400 });
  const ts = minute();
  const map = classify(p);
  if (Object.keys(map).length) await writeChecks(env, ts, map);
  // Written only when it changes, to save D1 writes.
  await env.DB.prepare(
    "INSERT INTO meta (k, v) VALUES ('nodes', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v WHERE v <> excluded.v"
  ).bind(JSON.stringify(nodeInfo(p))).run();
  await env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('last_push', ?)").bind(String(ts)).run();
  return Response.json({ ok: true, accepted: Object.keys(map) });
}

// ---------- incidents (admin) ----------
async function handleIncident(req, env) {
  if (!(await authed(req, env.ADMIN_TOKEN))) return new Response("unauthorized", { status: 401 });
  const i = await req.json().catch(() => null);
  if (!i) return new Response("bad json", { status: 400 });
  const now = Math.floor(Date.now() / 1000);
  const statusOk = ["investigating", "identified", "monitoring", "resolved"].includes(i.status);
  if (!statusOk) return new Response("bad status", { status: 400 });
  if (i.id) {
    await env.DB.prepare(
      "UPDATE incidents SET status=?, body=COALESCE(?, body), updated=?, resolved=CASE WHEN ?='resolved' THEN ? ELSE resolved END WHERE id=?"
    ).bind(i.status, i.body ?? null, now, i.status, now, i.id).run();
    return Response.json({ ok: true, id: i.id });
  }
  if (!i.title || !["degraded", "down"].includes(i.impact)) return new Response("bad incident", { status: 400 });
  const r = await env.DB.prepare(
    "INSERT INTO incidents (title, impact, status, body, started, updated) VALUES (?, ?, ?, ?, ?, ?)"
  ).bind(String(i.title).slice(0, 200), i.impact, i.status, String(i.body || "").slice(0, 4000), now, now).run();
  return Response.json({ ok: true, id: r.meta.last_row_id });
}


// ---------- alerts ----------
// Runs every minute after the probes. This Worker lives outside the house, so it is the one
// monitor that can still speak when the homelab has no power or internet (PIR 2026-12-21).
// A condition opens after ALERT_AFTER consecutive bad minutes, re-notifies every REMIND_S while
// open, and sends a recovery message with the duration when it clears.
const ALERT_AFTER = 3;
const REMIND_S = 3600;
const CONDITIONS = [
  { key: "website", label: "farecheck.co.ke is down", ok: "farecheck.co.ke is back", component: "website" },
  { key: "api", label: "Lookups & reports are down (/readyz failing)", ok: "Lookups & reports are back", component: "api" },
  { key: "database", label: "Database is down (no ready Postgres replica)", ok: "Database is back", component: "database" },
  { key: "hosting", label: "Cluster has lost half or more of its nodes", ok: "More than half the cluster's nodes are back", component: "hosting" },
  // One machine is enough. The site usually stays up, so this warns on Telegram and doesn't page.
  // The label, the note and the recovery text are filled in by describeNodes().
  { key: "node", component: "hosting", warning: true },
  { key: "errors", label: "Error rate is at or above 10%", ok: "Error rate is back to normal", component: "errors" },
  { key: "telemetry", label: "No telemetry from the cluster (home power, internet or cluster down)",
    // Said instead when the site still answers: the house is up, only the reporting is broken.
    siteUpLabel: "Site is up, but the cluster has stopped sending telemetry (node or status-push problem)", ok: "Cluster telemetry is back" },
];

async function lastStates(env, component, n) {
  const r = await env.DB.prepare(
    "SELECT state FROM checks WHERE component = ? ORDER BY ts DESC LIMIT ?"
  ).bind(component, n).all();
  return r.results.map((x) => x.state);
}

async function failing(env, c, now) {
  if (c.key === "telemetry") {
    const last = await env.DB.prepare("SELECT v FROM meta WHERE k='last_push'").first("v");
    return !last || now - Number(last) > ALERT_AFTER * 60 + 60;
  }
  const s = await lastStates(env, c.component, ALERT_AFTER);
  // "down" counts too, so a second machine failing never reads as the first one coming back.
  if (c.key === "node") return s.length === ALERT_AFTER && s.every((x) => x === "degraded" || x === "down");
  // Internal components only count while telemetry is fresh; stale data is the telemetry alert's job.
  return s.length === ALERT_AFTER && s.every((x) => x === "down");
}

const list = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);

// `seen` is every machine missing at some point while the alert was open, for the recovery message.
function describeNodes(info, seen, siteUp) {
  const { ready, total, missing } = info;
  const gone = ready !== null && total !== null ? total - ready : null;
  const label = missing.length ? `${list(missing)} ${missing.length > 1 ? "are" : "is"} down`
    : gone > 0 ? `${gone} of ${total} machines ${gone > 1 ? "are" : "is"} down` : "A machine is down";
  const hasMajority = gone > 0 && ready * 2 > total;
  const lastSpare = hasMajority && (ready - 1) * 2 <= total;
  const up = siteUp && hasMajority ? "The site is still up" : "";
  const risk = lastSpare ? "losing one more machine would stop the cluster" : "";
  const note = up && risk ? `${up}, but ${risk}.` : up ? `${up}.` : risk ? `${risk[0].toUpperCase()}${risk.slice(1)}.` : "";
  const ok = seen.length ? `${list(seen)} ${seen.length > 1 ? "are" : "is"} back` : "All machines are back";
  return { label, note, ok };
}

const fmtDur = (s) => {
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  return h ? `${h} h ${m} min` : `${m} min`;
};
const eat = (t) => new Date(t * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" }) + " EAT";

async function notify(env, text) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return false;
  const r = await fetch(`${env.TELEGRAM_API || "https://api.telegram.org"}/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true }),
  });
  return r.ok;
}

// incident.io HTTP alert source: one alert per condition-open, resolved with the same
// deduplication_key. incident.io's on-call then pages by push, call or SMS per escalation path.
async function incidentio(env, c, status, since, now) {
  if (!env.INCIDENTIO_URL || !env.INCIDENTIO_TOKEN) return false;
  const r = await fetch(env.INCIDENTIO_URL, {
    method: "POST",
    headers: { authorization: `Bearer ${env.INCIDENTIO_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({
      title: `FareCheck: ${c.label}`,
      status,
      deduplication_key: `farecheck-${c.key}-${since}`,
      description: status === "firing"
        ? `Failing since ${eat(since)} (${ALERT_AFTER} consecutive minutes). Checked from Cloudflare, outside the homelab.`
        : `Recovered at ${eat(now)} after ${fmtDur(now - since)}.`,
      source_url: "https://status.farecheck.co.ke",
      metadata: { service: "farecheck", condition: c.key, source: "status.farecheck.co.ke" },
    }),
  });
  return r.status === 202 || r.ok;
}

async function evaluateAlerts(env) {
  const now = minute();
  const raw = await env.DB.prepare("SELECT v FROM meta WHERE k='alerts'").first("v");
  const open = raw ? JSON.parse(raw) : {}; // key -> { since, notified }
  const msgs = [];
  const pages = []; // [condition, status, since]
  const siteUp = (await lastStates(env, "website", 1))[0] === "ok";
  const rawNodes = await env.DB.prepare("SELECT v FROM meta WHERE k='nodes'").first("v");
  const nodes = rawNodes ? JSON.parse(rawNodes) : { ready: null, total: null, missing: [] };
  const telemetryStale = await failing(env, { key: "telemetry" }, now);
  for (const cond of CONDITIONS) {
    // Without fresh telemetry nobody knows which machines are up: hold this alert as it is.
    if (cond.key === "node" && telemetryStale) continue;
    let c = siteUp && cond.siteUpLabel ? { ...cond, label: cond.siteUpLabel } : cond;
    const bad = c.key === "telemetry" ? telemetryStale : await failing(env, c, now);
    const o = open[c.key];
    let seen;
    if (c.key === "node") {
      seen = [...new Set([...(o?.nodes || []), ...nodes.missing])].sort();
      if (o) o.nodes = seen;
      c = { ...c, ...describeNodes(nodes, seen, siteUp) };
    }
    const icon = c.warning ? "🟠" : "🔴";
    const note = c.note ? `. ${c.note}` : "";
    if (bad && !o) {
      const since = now - (ALERT_AFTER - 1) * 60;
      open[c.key] = { since, notified: now, ...(seen && { nodes: seen }) };
      if (!c.warning) pages.push([c, "firing", since]);
      msgs.push([c, `${icon} ${c.label}, since ${eat(since)}${note}`]);
    } else if (bad && o && now - o.notified >= REMIND_S) {
      o.notified = now;
      msgs.push([c, `${icon} Still: ${c.label}, for ${fmtDur(now - o.since)} (since ${eat(o.since)})${note}`]);
    } else if (!bad && o) {
      delete open[c.key];
      if (!c.warning) pages.push([c, "resolved", o.since]);
      msgs.push([c, `✅ ${c.ok}: down ${fmtDur(now - o.since)}, ${eat(o.since)} to ${eat(now)}`]);
    }
  }
  // Persist state before sending, so a send failure can't cause a duplicate storm next minute.
  await env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('alerts', ?)").bind(JSON.stringify(open)).run();
  await Promise.all(pages.map(([c, st, since]) => incidentio(env, c, st, since, now).catch(() => false)));
  // One message per minute, however many conditions changed: a whole-house outage is one page.
  if (msgs.length) {
    // A missing machine is not an outage, so it only sets the heading when nothing else changed.
    const has = (warning, ok) => msgs.some(([c, m]) => !!c.warning === warning && m.startsWith("✅") === ok);
    const head = has(false, false) ? "FareCheck outage"
      : has(false, true) ? "FareCheck recovered"
      : has(true, false) ? "Homelab: machine down" : "Homelab: machine back";
    await notify(env, `${head}\n\n${msgs.map(([, m]) => m).join("\n")}\n\nhttps://status.farecheck.co.ke`);
  }
  return { open: Object.keys(open), sent: msgs.length };
}

async function handleAlertTest(req, env) {
  if (!(await authed(req, env.ADMIN_TOKEN))) return new Response("unauthorized", { status: 401 });
  const target = new URL(req.url).searchParams.get("target") || "telegram";
  if (target === "incidentio") {
    // Fires and immediately resolves a test alert, so incident.io pages once and closes it.
    const c = { key: "test", label: "Test page from status.farecheck.co.ke" };
    const now = minute();
    const fired = await incidentio(env, c, "firing", now, now);
    const resolve = new URL(req.url).searchParams.get("resolve") === "1";
    const resolved = resolve ? await incidentio(env, c, "resolved", now, now) : null;
    return Response.json({ ok: fired, resolved, configured: !!(env.INCIDENTIO_URL && env.INCIDENTIO_TOKEN) }, { status: fired ? 200 : 502 });
  }
  const ok = await notify(env, "🧪 Test alert from status.farecheck.co.ke. Outage alerts reach this chat.");
  return Response.json({ ok, configured: !!(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) }, { status: ok ? 200 : 502 });
}

// ---------- read model ----------
async function snapshot(env) {
  const now = minute();
  const since = now - DAYS * 86400;
  const [latest, daily, lastPush, incidents] = await Promise.all([
    env.DB.prepare(
      "SELECT c.component, c.state, c.value, c.ts FROM checks c JOIN (SELECT component, MAX(ts) m FROM checks GROUP BY component) x ON c.component=x.component AND c.ts=x.m"
    ).all(),
    env.DB.prepare(
      `SELECT component, ts/86400 AS day,
              SUM(state='ok') ok, SUM(state='degraded') deg, SUM(state='down') down
         FROM checks WHERE ts >= ? GROUP BY component, day`
    ).bind(since).all(),
    env.DB.prepare("SELECT v FROM meta WHERE k='last_push'").first("v"),
    env.DB.prepare(
      "SELECT id, title, impact, status, body, started, updated, resolved FROM incidents WHERE started >= ? ORDER BY started DESC LIMIT 20"
    ).bind(now - 30 * 86400).all(),
  ]);
  const pushAge = lastPush ? now - Number(lastPush) : Infinity;
  const stale = pushAge > PUSH_STALE_S;
  const byComp = Object.fromEntries(latest.results.map((r) => [r.component, r]));
  const today = Math.floor(now / 86400);
  const comps = COMPONENTS.map((c) => {
    const l = byComp[c.id];
    let state = l ? l.state : "unknown";
    if (c.source === "push" && stale) state = "unknown";
    if (c.source === "probe" && l && now - l.ts > 300) state = "unknown";
    const days = [];
    let okSum = 0, total = 0;
    for (let d = today - DAYS + 1; d <= today; d++) {
      const row = daily.results.find((r) => r.component === c.id && r.day === d);
      if (!row) { days.push(null); continue; }
      const n = row.ok + row.deg + row.down;
      okSum += row.ok + row.deg * 0.5; total += n;
      days.push({ day: d, up: (row.ok + row.deg * 0.5) / n, deg: row.deg, down: row.down });
    }
    return { ...c, state, value: l?.value ?? null, uptime: total ? okSum / total : null, days };
  });
  const open = incidents.results.filter((i) => i.status !== "resolved");
  const worst = comps.some((c) => c.state === "down") || open.some((i) => i.impact === "down")
    ? "down"
    : comps.some((c) => c.state === "degraded") || open.length ? "degraded" : "ok";
  return { generated: now, overall: worst, monitoring_delayed: stale, components: comps, incidents: incidents.results };
}

// ---------- page ----------
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const LABEL = { ok: "Operational", degraded: "Degraded", down: "Outage", unknown: "No data" };
const BANNER = { ok: "All systems operational", degraded: "Some systems are degraded", down: "Service disruption" };
const fmtDay = (d) => new Date(d * 86400000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" });
const fmtTime = (t) => new Date(t * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" }) + " EAT";

function bar(d) {
  if (!d) return `<i class="b none" title="No data"></i>`;
  const cls = d.down > 2 ? "down" : d.deg > 5 || d.down > 0 ? "deg" : "ok";
  return `<i class="b ${cls}" title="${fmtDay(d.day)}: ${(d.up * 100).toFixed(2)}% up"></i>`;
}

function render(s) {
  const comps = s.components.map((c) => `
    <section class="comp">
      <div class="row"><div><h3>${esc(c.name)}</h3><p>${esc(c.desc)}</p></div>
        <span class="pill ${c.state}">${LABEL[c.state]}</span></div>
      <div class="bars" role="img" aria-label="${esc(c.name)} uptime, last ${DAYS} days">${c.days.map(bar).join("")}</div>
      <div class="foot"><span>${DAYS} days ago</span><span>${c.uptime === null ? "No data yet" : (c.uptime * 100).toFixed(2) + "% uptime"}</span><span>Today</span></div>
    </section>`).join("");
  const inc = s.incidents.length
    ? s.incidents.map((i) => `<article class="inc ${i.status === "resolved" ? "res" : i.impact}">
        <h4>${esc(i.title)}</h4><p class="meta">${esc(i.status)} · ${fmtTime(i.started)}${i.resolved ? " · resolved " + fmtTime(i.resolved) : ""}</p>
        ${i.body ? `<p>${esc(i.body)}</p>` : ""}</article>`).join("")
    : `<p class="muted">No incidents in the last 30 days.</p>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>FareCheck Status</title><meta name="description" content="Live status and uptime for FareCheck.">
<meta http-equiv="refresh" content="60">
<style>
:root{--bg:#fff;--fg:#0d0d0d;--mut:#6e6e80;--line:#ececf1;--ok:#10a37f;--deg:#f5a524;--down:#ef4444;--none:#e5e5ea}
@media(prefers-color-scheme:dark){:root{--bg:#0d0d0d;--fg:#ececf1;--mut:#9a9aa6;--line:#26262b;--none:#2a2a30}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif}
main{max-width:860px;margin:0 auto;padding:40px 20px 64px}
header{display:flex;justify-content:space-between;align-items:center;margin-bottom:32px}
header a{color:var(--fg);text-decoration:none;font-weight:600;font-size:18px}
.banner{border-radius:12px;padding:18px 20px;font-weight:600;font-size:17px;color:#fff;margin-bottom:12px}
.banner.ok{background:var(--ok)}.banner.degraded{background:var(--deg)}.banner.down{background:var(--down)}
.note{color:var(--mut);font-size:13px;margin:0 0 28px}
.comp{border:1px solid var(--line);border-radius:12px;padding:16px 18px;margin-bottom:12px}
.row{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
h3{margin:0;font-size:15px}.row p{margin:2px 0 0;color:var(--mut);font-size:13px}
.pill{font-size:12px;font-weight:600;padding:3px 10px;border-radius:999px;white-space:nowrap}
.pill.ok{color:var(--ok);background:color-mix(in srgb,var(--ok) 12%,transparent)}
.pill.degraded{color:#b7791f;background:color-mix(in srgb,var(--deg) 15%,transparent)}
.pill.down{color:var(--down);background:color-mix(in srgb,var(--down) 12%,transparent)}
.pill.unknown{color:var(--mut);background:var(--line)}
.bars{display:flex;gap:2px;margin:14px 0 6px;height:32px}
.b{flex:1;border-radius:2px;background:var(--none)}.b.ok{background:var(--ok)}.b.deg{background:var(--deg)}.b.down{background:var(--down)}
.foot{display:flex;justify-content:space-between;color:var(--mut);font-size:12px}
h2{font-size:16px;margin:36px 0 12px}
.inc{border-left:3px solid var(--deg);padding:4px 0 4px 14px;margin-bottom:16px}.inc.down{border-color:var(--down)}.inc.res{border-color:var(--line)}
.inc h4{margin:0}.meta,.muted{color:var(--mut);font-size:13px;margin:2px 0}
footer{margin-top:40px;color:var(--mut);font-size:12px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px}
footer a{color:var(--mut)}
@media(max-width:600px){.bars{gap:1px}}
</style></head><body><main>
<header><a href="https://farecheck.co.ke">FareCheck</a><span class="muted">Status</span></header>
<div class="banner ${s.overall}">${BANNER[s.overall]}</div>
<p class="note">${s.monitoring_delayed ? "Internal monitoring is delayed; website checks from outside our network are still live. " : ""}Updated ${fmtTime(s.generated)}. Checked every minute from Cloudflare's network.</p>
${comps}
<h2>Incidents</h2>${inc}
<footer><span>Hosted independently of FareCheck's servers.</span><a href="/api/status.json">JSON</a></footer>
</main></body></html>`;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "POST" && url.pathname === "/api/push") return handlePush(req, env);
    if (req.method === "POST" && url.pathname === "/api/incidents") return handleIncident(req, env);
    if (req.method === "POST" && url.pathname === "/api/alert-test") return handleAlertTest(req, env);
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("method not allowed", { status: 405 });
    const sec = {
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
      "cache-control": "public, max-age=30",
    };
    if (url.pathname === "/api/status.json")
      return Response.json(await snapshot(env), { headers: { ...sec, "access-control-allow-origin": "*" } });
    if (url.pathname === "/") return new Response(render(await snapshot(env)), { headers: { ...sec, "content-type": "text/html; charset=utf-8" } });
    if (url.pathname === "/healthz") return new Response("ok");
    return new Response("not found", { status: 404, headers: sec });
  },
  async scheduled(_ev, env, ctx) {
    ctx.waitUntil(runProbes(env).then(() => evaluateAlerts(env)));
  },
};
