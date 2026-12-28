"use strict";
const HARDWARE = {
  "k3s-1": { art: "laptop", model: "HP EliteBook 840 G5", ram: 16 },
  "k3s-2": { art: "tiny", model: "Lenovo M720q Tiny", ram: 16 },
  "k3s-3": { art: "tiny", model: "Lenovo M720q Tiny", ram: 8 },
};
// An app is up when every workload it needs has at least one ready copy.
const DNS = "kube-system/coredns", TUNNEL = "cloudflared/cloudflared", WEB = "traefik/traefik";
const APPS = {
  "Public sites": [
    ["farecheck.co.ke", [DNS, "fare-check/fare-check", "fare-check/fare-check-db", "fare-check/fare-check-tunnel"]],
    ["njsafaris.com", [DNS, TUNNEL, "landing/landing"]],
    ["blog.njsafaris.com", [DNS, TUNNEL, "blog/blog"]],
  ],
  "Home only, or over Tailscale": [
    ["Photos", [DNS, WEB, "immich/immich-server", "immich/immich-db", "immich/immich-redis"]],
    ["Movies", [DNS, WEB, "media/jellyfin"]],
    ["Music", [DNS, WEB, "media/navidrome"]],
    ["File share", [DNS, "media/samba"]],
    ["RSS reader", [DNS, WEB, "miniflux/miniflux", "miniflux/miniflux-db"]],
    ["Read later", [DNS, WEB, "wallabag/wallabag", "wallabag/wallabag-db"]],
    ["Bookmarks", [DNS, WEB, "linkding/linkding"]],
    ["Automation", [DNS, WEB, "n8n/n8n"]],
    ["Send files", [DNS, WEB, "pairdrop/pairdrop"]],
    ["Health", [DNS, WEB, "sparkyfitness/sparkyfitness-server", "sparkyfitness/sparkyfitness-web", "sparkyfitness/sparkyfitness-db"]],
    ["Remote access", [DNS, "tailscale/subnet-router"]],
    ["This dashboard", [DNS, WEB, "monitoring/prometheus-kube-prometheus-stack-prometheus", "monitoring/kube-prometheus-stack-kube-state-metrics"]],
  ],
};
const APP_COUNT = Object.values(APPS).flat().length;
const $ = (id) => document.getElementById(id);
const unplugged = new Set();
let fleet = null, stale = false;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function svg(tag, attrs) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
}
const clock = (t) => new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const percent = (v) => `${Math.round(v)}%`;
const gb = (v) => (v == null ? "No reading" : `${Math.round(v / 1e9)} GB`);
const rate = (v) => (v < 1000 ? `${Math.round(v)} B/s` : v < 1e6 ? `${(v / 1e3).toFixed(1)} kB/s` : `${(v / 1e6).toFixed(1)} MB/s`);
function age(seconds) {
  const h = Math.floor(seconds / 3600), d = Math.floor(h / 24);
  return d ? `${d}d ${h % 24}h` : h ? `${h}h ${Math.floor((seconds % 3600) / 60)}m` : `${Math.floor(seconds / 60)}m`;
}

// One line, last hour. Pointing at it shows the value at that time.
function chart(label, points, format, top) {
  const box = el("div", "chart"), name = el("span", "", label), value = el("b");
  box.append(name, value);
  if (!points.length) { value.textContent = "No data"; return box; }
  const max = top || Math.max(...points.map((p) => p[1]), 1) * 1.1;
  const t0 = points[0][0], span = points[points.length - 1][0] - t0 || 1;
  const x = (p) => ((p[0] - t0) / span) * 100, y = (p) => 33 - (Math.min(p[1], max) / max) * 32;
  const g = svg("svg", { viewBox: "0 0 100 34", preserveAspectRatio: "none", role: "img" });
  g.setAttribute("aria-label", `${label}, last hour, now ${format(points[points.length - 1][1])}`);
  const cursor = svg("line", { y1: 0, y2: 34, visibility: "hidden" });
  g.append(svg("path", { d: points.map((p, i) => `${i ? "L" : "M"}${x(p).toFixed(2)} ${y(p).toFixed(2)}`).join("") }), cursor);
  const rest = () => {
    name.textContent = label;
    value.textContent = format(points[points.length - 1][1]);
    cursor.setAttribute("visibility", "hidden");
  };
  g.addEventListener("pointermove", (e) => {
    const r = g.getBoundingClientRect(), i = Math.round(((e.clientX - r.left) / r.width) * (points.length - 1));
    const p = points[Math.max(0, Math.min(points.length - 1, i))];
    name.textContent = `${label} at ${clock(p[0])}`;
    value.textContent = format(p[1]);
    for (const k of ["x1", "x2"]) cursor.setAttribute(k, x(p));
    cursor.setAttribute("visibility", "visible");
  });
  g.addEventListener("pointerleave", rest);
  rest();
  box.append(g);
  return box;
}

const alive = (name) => !unplugged.has(name) && fleet.nodes.some((n) => n.name === name && n.ready);
const takesWork = (n) => alive(n.name) && !n.cordoned;

function drawNodes() {
  const focused = document.activeElement?.dataset?.node;
  $("nodes").replaceChildren(...fleet.nodes.map((n) => {
    const hw = HARDWARE[n.name] || { art: "tiny", model: "Unknown hardware" };
    const pulled = unplugged.has(n.name), card = el("article", `node${alive(n.name) ? "" : " dead"}`);
    const state = pulled ? ["Unplugged (simulated)", " off"] : !n.ready ? ["Offline", " off"]
      : n.cordoned ? ["On, taking no new work", " warn"] : ["On", ""];
    const charts = el("div", "charts");
    charts.append(chart("CPU", n.cpu, percent, 100), chart("RAM", n.ram, percent, 100));
    const facts = el("dl"), rows = [
      ["Pods running", pulled ? "0" : String(n.pods)],
      ["Temperature", n.temp == null ? "No reading" : `${Math.round(n.temp)} °C`],
      ["Disk free", gb(n.disk_free)],
      ["Up for", n.boot && n.ready ? age(fleet.time - n.boot) : "No reading"],
    ];
    for (const [k, v] of rows) facts.append(el("dt", "", k), el("dd", "", v));
    const button = el("button", "", pulled ? "Plug back in" : "Pull the plug");
    button.type = "button";
    button.dataset.node = n.name;
    button.disabled = !n.ready;
    button.setAttribute("aria-pressed", pulled);
    button.setAttribute("aria-label", `${button.textContent}: ${n.name}, simulated`);
    button.addEventListener("click", () => {
      pulled ? unplugged.delete(n.name) : unplugged.add(n.name);
      draw();
      // On a phone the answer is below the button, so go to it.
      if (!pulled && matchMedia("(max-width: 720px)").matches) $("impact").scrollIntoView({ block: "start" });
    });
    const specs = [hw.model, n.cores && `${n.cores} threads`, hw.ram && `${hw.ram} GB`];
    card.append(el("p", `state${state[1]}`, state[0]), $(`art-${hw.art}`).content.cloneNode(true),
      el("h2", "name", n.name), el("p", "sub", specs.filter(Boolean).join(", ")), charts, facts, button);
    return card;
  }));
  if (focused) document.querySelector(`[data-node="${CSS.escape(focused)}"]`)?.focus();
}

function drawImpact(quorum) {
  const canRestart = quorum && fleet.nodes.some(takesWork);
  let down = 0, already = 0;
  const groups = Object.entries(APPS).map(([title, apps]) => {
    const list = el("ul");
    for (const [name, needs] of apps) {
      const lost = needs.filter((w) => !(fleet.workloads[w]?.ready || []).some(alive));
      const wasDown = needs.some((w) => !(fleet.workloads[w]?.ready || []).length);
      let note = "Up";
      if (lost.length) {
        down++;
        already += wasDown;
        note = wasDown ? "Down now" : !canRestart ? "Down, nothing can restart it"
          : lost.some((w) => fleet.workloads[w].kind === "Cluster") ? "Down, no ready database copy"
          : "Down until it restarts";
      }
      const li = el("li", lost.length ? "down" : ""), left = el("span"), mark = el("span", "mark", lost.length ? "✕" : "✓");
      left.append(mark, name);
      li.append(left, el("span", "", note));
      list.append(li);
    }
    const g = el("div");
    g.append(el("h3", "", title), list);
    return g;
  });
  $("apps").replaceChildren(...groups);
  const names = [...unplugged].sort(), pulled = names.length;
  const count = down === 0 ? `all ${APP_COUNT} apps stay up` : down === APP_COUNT ? "everything goes down" : `${down} of ${APP_COUNT} apps go down`;
  $("impact-title").textContent = pulled ? `Without ${names.join(" and ")}, ${count}` : `${APP_COUNT - down} of ${APP_COUNT} apps are up`;
  $("impact-note").textContent = pulled
    ? `A prediction from where each app runs right now. Nothing was switched off.${already ? ` ${already} of these ${already > 1 ? "were" : "was"} already down.` : ""}`
    : "Pull a plug to see which apps depend on that computer.";
  $("reset").hidden = !pulled;
}

function drawQuorum() {
  const left = fleet.etcd.filter(alive).length, total = fleet.nodes.length, need = Math.floor(total / 2) + 1;
  $("votes").replaceChildren(...fleet.nodes.map((n) => {
    const votes = fleet.etcd.includes(n.name) && alive(n.name);
    return el("span", votes ? "" : "gone", `${n.name} ${votes ? "votes" : "is silent"}`);
  }));
  $("quorum-note").textContent = left >= need
    ? `${left} of ${total} vote and it needs ${need}, so Kubernetes can still move apps around.`
    : `${left} of ${total} vote and it needs ${need}. Kubernetes can't move or restart anything.`;
  return left >= need;
}

function drawTailscale() {
  const host = (fleet.workloads["tailscale/subnet-router"]?.ready || []).find(alive);
  $("ts-note").textContent = host
    ? `The router is on ${host}. It is the way in from outside the house.`
    : "The router is down, so there is no way in from outside the house.";
  $("tailscale").classList.toggle("idle", !host);
  $("ts-charts").replaceChildren(chart("Router in", fleet.tailscale.in, rate), chart("Router out", fleet.tailscale.out, rate));
}

function drawCity() {
  document.querySelectorAll(".window").forEach((w) => {
    const n = fleet.nodes[w.dataset.n % fleet.nodes.length];
    w.classList.toggle("dark", !alive(n.name));
  });
}

function draw() {
  if (!fleet) return;
  drawNodes();
  drawImpact(drawQuorum());
  drawTailscale();
  drawCity();
}

function drawStatus() {
  const old = !fleet || stale;
  $("live").className = `pill ${old ? "old" : "live"}`;
  $("live").textContent = !fleet ? "Can't reach monitoring. Retrying" : old ? `Readings stopped at ${clock(fleet.time)}` : `Live, ${clock(fleet.time)}`;
}

async function refresh() {
  try {
    const r = await fetch("/api/fleet", { signal: AbortSignal.timeout(12000) });
    const body = await r.json();
    if (body.data) fleet = body.data;
    stale = body.stale;
  } catch { stale = true; }
  drawStatus();
  // Leave the charts alone while someone is reading one.
  if (!document.querySelector(".chart svg:hover")) draw();
}

// Nairobi at dusk. Each lit window belongs to one of the three computers.
function buildCity() {
  const city = $("city");
  city.append(svg("path", { d: "M0 300V206q70-34 128-20 40-46 96-22 48-40 104-6 52-32 108 8 80-14 150 22 150-20 300 4 200-26 554 6v102z", fill: "#3b4650", opacity: ".75" }));
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const block = (x, w, h) => {
    city.append(svg("rect", { x, y: 300 - h, width: w, height: h, fill: "#0c161f" }));
    for (let wy = 300 - h + 9; wy < 290; wy += 11)
      for (let wx = x + 6; wx < x + w - 6; wx += 9)
        if (random() < .42) {
          const win = svg("rect", { x: wx, y: wy, width: 4, height: 5, class: "window" });
          win.dataset.n = Math.floor(random() * 3);
          city.append(win);
        }
  };
  for (let x = -10; x < 1440; x += 0) { const w = 34 + random() * 44; block(x, w, 34 + random() * 74); x += w + random() * 9; }
  // Placed where the cards leave the skyline clear on a laptop screen.
  block(1010, 50, 92);
  city.append(svg("path", { d: "M1010 208q25-26 50 0z", fill: "#0c161f" }));
  // KICC: round tower, saucer and mast.
  block(1118, 50, 104);
  city.append(svg("path", { d: "M1110 198h66l-11-13h-44zM1125 185q18-17 36 0zM1142 177v-32h2v32z", fill: "#0c161f" }));
}

$("reset").addEventListener("click", () => { unplugged.clear(); draw(); });
buildCity();
refresh();
setInterval(refresh, 15000);
