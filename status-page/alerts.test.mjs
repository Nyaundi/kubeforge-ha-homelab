// Runs the real Worker against SQLite with a fake clock, website and Telegram.
//   node --test status-page/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { timingSafeEqual } from "node:crypto";
import worker from "./src/index.js";

// Cloudflare's runtime has this; Node keeps it elsewhere.
crypto.subtle.timingSafeEqual ??= (a, b) => timingSafeEqual(Buffer.from(a), Buffer.from(b));

const schema = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");
const START = Date.UTC(2026, 11, 28, 4, 46) / 1000; // 07:46 EAT

function d1() {
  const db = new DatabaseSync(":memory:");
  db.exec(schema);
  const prepare = (sql, args = []) => ({
    bind: (...a) => prepare(sql, a),
    first: async (col) => { const r = db.prepare(sql).get(...args); return r ? (col ? r[col] : r) : null; },
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => db.prepare(sql).run(...args),
  });
  return { prepare, batch: (stmts) => Promise.all(stmts.map((s) => s.run())) };
}

function lab(t) {
  const sent = [], paged = [];
  const s = { now: START, siteUp: true, sent, paged };
  const env = {
    DB: d1(), SITE: "https://site.test", PUSH_TOKEN: "test", TELEGRAM_API: "https://telegram.test",
    TELEGRAM_BOT_TOKEN: "test", TELEGRAM_CHAT_ID: "1", INCIDENTIO_URL: "https://incidentio.test/", INCIDENTIO_TOKEN: "test",
  };
  t.mock.method(Date, "now", () => s.now * 1000);
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (String(url).startsWith(env.TELEGRAM_API)) sent.push(JSON.parse(init.body).text);
    else if (String(url).startsWith(env.INCIDENTIO_URL)) paged.push(JSON.parse(init.body));
    else return new Response("", { status: s.siteUp ? 200 : 530 });
    return new Response("{}", { status: 200 });
  });
  s.push = (body) => worker.fetch(new Request("https://status.test/api/push", {
    method: "POST", headers: { authorization: "Bearer test" }, body: JSON.stringify(body),
  }), env);
  // One minute: the cluster pushes (unless payload is null), then the Worker's cron runs.
  s.minute = async (payload, times = 1) => {
    for (let i = 0; i < times; i++) {
      if (payload) assert.equal((await s.push(payload)).status, 200);
      const waits = [];
      await worker.scheduled({}, env, { waitUntil: (p) => waits.push(p) });
      await Promise.all(waits);
      s.now += 60;
    }
  };
  s.get = async (path) => (await worker.fetch(new Request("https://status.test" + path), env)).text();
  return s;
}

const base = { db_ready: 2, db_instances: 2, error_ratio: 0, p95_seconds: 0.1, nodes_total: 3 };
const all = { ...base, nodes_ready: 3, nodes_missing: [] };
const without = (...names) => ({ ...base, nodes_ready: 3 - names.length, nodes_missing: names });

test("one machine down: named after 3 minutes, once, then a recovery message", async (t) => {
  const s = lab(t);
  await s.minute(without("k3s-1"), 2);
  assert.deepEqual(s.sent, []);
  await s.minute(without("k3s-1"), 10);
  assert.equal(s.sent.length, 1);
  assert.equal(s.sent[0], "Homelab: machine down\n\n🟠 k3s-1 is down, since 07:46 EAT. The site is still up, but losing one more machine would stop the cluster.\n\nhttps://status.farecheck.co.ke");
  await s.minute(all, 5);
  assert.equal(s.sent.length, 2);
  assert.match(s.sent[1], /^Homelab: machine back\n\n✅ k3s-1 is back: down 12 min, 07:46 EAT to 07:58 EAT/);
  assert.deepEqual(s.paged, []);
});

test("a stop shorter than 3 minutes sends nothing", async (t) => {
  const s = lab(t);
  await s.minute(all, 3);
  await s.minute(without("k3s-1"), 2);
  await s.minute(all, 3);
  assert.deepEqual(s.sent, []);
});

test("reminds once an hour", async (t) => {
  const s = lab(t);
  await s.minute(without("k3s-1"), 62);
  assert.equal(s.sent.length, 1);
  await s.minute(without("k3s-1"), 1);
  assert.equal(s.sent.length, 2);
  assert.match(s.sent[1], /🟠 Still: k3s-1 is down, for 1 h 2 min/);
});

test("a second machine down is an outage, and the first is never reported back early", async (t) => {
  const s = lab(t);
  await s.minute(without("k3s-1"), 5);
  s.siteUp = false;
  await s.minute(without("k3s-1", "k3s-3"), 5);
  assert.ok(s.sent.slice(1).every((m) => m.startsWith("FareCheck outage")), s.sent.join("\n---\n"));
  assert.ok(!s.sent.join().includes("✅"));
  s.siteUp = true;
  await s.minute(without("k3s-1"), 5);
  assert.ok(!s.sent.join().includes("k3s-3 is back") && !s.sent.join().includes("k3s-3 are back"));
  await s.minute(all, 1);
  assert.match(s.sent.at(-1), /✅ k3s-1 and k3s-3 are back/);
  assert.ok(s.paged.some((p) => p.metadata.condition === "hosting"));
  assert.ok(!s.paged.some((p) => p.metadata.condition === "node"));
});

test("two machines down at once doesn't claim the site or cluster is fine", async (t) => {
  const s = lab(t);
  await s.minute(without("k3s-1", "k3s-3"), 3);
  assert.equal(s.sent.length, 1);
  assert.match(s.sent[0], /^FareCheck outage\n\n🔴 Cluster has lost half or more.*\n🟠 k3s-1 and k3s-3 are down, since 07:46 EAT\n/);
});

test("doesn't say the site is up when it isn't", async (t) => {
  const s = lab(t);
  s.siteUp = false;
  await s.minute(without("k3s-1"), 3);
  assert.match(s.sent[0], /^FareCheck outage/);
  assert.match(s.sent[0], /k3s-1 is down, since 07:46 EAT\. Losing one more machine would stop the cluster\./);
  assert.ok(!s.sent[0].includes("still up"));
});

test("without telemetry the alert is held: no reminder, no false recovery", async (t) => {
  const s = lab(t);
  await s.minute(without("k3s-1"), 5);
  await s.minute(null, 90);
  const later = s.sent.slice(1).join("\n");
  assert.match(later, /stopped sending telemetry/);
  assert.ok(!later.includes("k3s-1"));
  await s.minute(all, 1);
  assert.match(s.sent.at(-1), /✅ k3s-1 is back/);
});

test("an older status-push without names still alerts, with a count", async (t) => {
  const s = lab(t);
  await s.minute({ ...base, nodes_ready: 2 }, 3);
  assert.match(s.sent[0], /🟠 1 of 3 machines is down/);
  await s.minute({ ...base, nodes_ready: 3 }, 1);
  assert.match(s.sent[1], /✅ All machines are back/);
});

for (const bad of ["k3s-1", ["<b>x</b>"], [{}], [1], ["a\nb"], Array(17).fill("k3s-1"), null, { 0: "k3s-1" }]) {
  test(`bad names are ignored: ${JSON.stringify(bad).slice(0, 40)}`, async (t) => {
    const s = lab(t);
    await s.minute({ ...base, nodes_ready: 2, nodes_missing: bad }, 3);
    assert.match(s.sent[0], /🟠 1 of 3 machines is down/);
  });
}

test("a push that isn't a JSON object is refused", async (t) => {
  const s = lab(t);
  assert.equal((await s.push(null)).status, 400);
  assert.equal((await s.push("x")).status, 400);
});

test("machine names never reach the public page or its JSON", async (t) => {
  const s = lab(t);
  await s.minute(without("k3s-1"), 5);
  for (const path of ["/", "/api/status.json"]) assert.ok(!(await s.get(path)).includes("k3s"), path);
});
