// party.njsafaris.com: a guest list and budget for one party.
// Anyone with the address can read it. Saving needs the edit key.
// Names and prices live in D1, never in this public repository.

const EMPTY = {
  title: "The party", host: "", date: "", time: "", place: "", budget: null,
  guests: [], drinks: [], plan: [],
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });

const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const amount = (v) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(Math.round(v), 100_000_000) : null;
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);

// Keep only known fields, at known sizes.
export function clean(d) {
  d = d && typeof d === "object" ? d : {};
  return {
    title: text(d.title, 60) || EMPTY.title,
    host: text(d.host, 40),
    date: /^\d{4}-\d{2}-\d{2}$/.test(d.date) ? d.date : "",
    time: /^\d{2}:\d{2}$/.test(d.time) ? d.time : "",
    place: text(d.place, 120),
    budget: amount(d.budget),
    guests: list(d.guests, 30).map((g) => text(g, 40)),
    drinks: list(d.drinks, 60).map((r) => ({
      item: text(r?.item, 80), qty: amount(r?.qty), price: amount(r?.price),
    })),
    plan: list(d.plan, 60).map((r) => ({
      time: /^\d{2}:\d{2}$/.test(r?.time) ? r.time : "", what: text(r?.what, 160), cost: amount(r?.cost),
    })),
  };
}

async function allowed(request, env) {
  const given = (request.headers.get("authorization") || "").replace(/^Bearer /, "");
  if (!env.EDIT_KEY || !given) return false;
  const hash = (s) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  const [a, b] = await Promise.all([hash(given), hash(env.EDIT_KEY.trim())]);
  return crypto.subtle.timingSafeEqual(a, b);
}

async function load(env) {
  const row = await env.DB.prepare("SELECT version, data FROM party WHERE id = 1").first();
  return row ? { version: row.version, data: JSON.parse(row.data) } : { version: 0, data: EMPTY };
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname !== "/api/party") return new Response("Not found", { status: 404 });

    if (request.method === "GET") return json(await load(env));
    if (request.method !== "PUT") return json({ error: "Method not allowed" }, 405);
    if (!(await allowed(request, env))) return json({ error: "Wrong edit key" }, 401);

    const raw = await request.text();
    if (raw.length > 50_000) return json({ error: "Too large" }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: "Bad JSON" }, 400); }
    if (!Number.isInteger(body?.version) || !body.data) return json({ error: "Bad request" }, 400);

    const result = await env.DB.prepare(
      `INSERT INTO party (id, version, data, updated) VALUES (1, ?1 + 1, ?2, ?3)
       ON CONFLICT (id) DO UPDATE SET version = ?1 + 1, data = ?2, updated = ?3
       WHERE party.version = ?1`
    ).bind(body.version, JSON.stringify(clean(body.data)), Date.now()).run();
    if (!result.meta.changes) return json({ error: "Changed somewhere else" }, 409);
    return json({ version: body.version + 1 });
  },
};
