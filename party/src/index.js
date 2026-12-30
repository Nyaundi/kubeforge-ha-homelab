// party.njsafaris.com: a guest list, plan and budget for one party.
//
// Three levels of access:
//   nobody   the plain address: names, plan and prices. No place, no payments.
//   guest    the invite link: also sees the place and payments, can reply and offer to bring a drink.
//   host     the edit link: can change everything.
// Names and prices live in D1, never in this public repository.

const RSVP = ["yes", "maybe", "no"];

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
const fail = (error, status) => json({ error }, status);

const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const amount = (v) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(Math.round(v), 100_000_000) : null;
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const clock = (v) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : "");
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

// Keep only known fields, at known sizes. Also upgrades older saved data.
function clean(d) {
  d = d && typeof d === "object" ? d : {};
  return {
    title: text(d.title, 60) || "The party",
    host: text(d.host, 40),
    about: text(d.about, 400),
    date: /^\d{4}-\d{2}-\d{2}$/.test(d.date) && !isNaN(new Date(d.date)) ? d.date : "",
    time: clock(d.time),
    place: text(d.place, 120),
    payTo: text(d.payTo, 80),
    budget: amount(d.budget),
    guests: list(d.guests, 30).map((g) => {
      const name = text(typeof g === "string" ? g : g?.name, 40);
      return { name, rsvp: name && RSVP.includes(g?.rsvp) ? g.rsvp : "", paid: name ? amount(g?.paid) : null, free: !!name && g?.free === true };
    }),
    drinks: list(d.drinks, 60).map((r) => ({
      item: text(r?.item, 80), qty: amount(r?.qty), price: amount(r?.price), by: text(r?.by, 40),
    })),
    menu: list(d.menu, 40).map((r) => ({ dish: text(r?.dish, 60) })),
    plan: list(d.plan, 60).map((r) => ({
      time: clock(r?.time), what: text(r?.what, 160), cost: amount(r?.cost),
    })),
  };
}

async function matches(given, secret) {
  if (!secret || !given) return false;
  const hash = (s) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  const [a, b] = await Promise.all([hash(given), hash(secret.trim())]);
  return crypto.subtle.timingSafeEqual(a, b);
}
async function roleOf(request, env) {
  const given = (request.headers.get("authorization") || "").replace(/^Bearer /, "");
  if (await matches(given, env.EDIT_KEY)) return "host";
  if (await matches(given, env.GUEST_KEY)) return "guest";
  return "nobody";
}

async function load(env) {
  const row = await env.DB.prepare("SELECT version, data FROM party WHERE id = 1").first();
  return { version: row?.version ?? 0, data: clean(row ? JSON.parse(row.data) : {}) };
}
// Saves only if nobody saved since `version` was read.
async function store(env, version, data) {
  const r = await env.DB.prepare(
    `INSERT INTO party (id, version, data, updated) VALUES (1, ?1 + 1, ?2, ?3)
     ON CONFLICT (id) DO UPDATE SET version = ?1 + 1, data = ?2, updated = ?3
     WHERE party.version = ?1`
  ).bind(version, JSON.stringify(clean(data)), Date.now()).run();
  return r.meta.changes > 0;
}

function view({ version, data }, role, env) {
  if (role === "nobody") {
    data = {
      ...data, place: "", payTo: "",
      guests: data.guests.map(({ name, rsvp, free }) => ({ name, rsvp, free, paid: null })),
    };
  }
  return { version, role, data, ...(role === "host" && { invite: (env.GUEST_KEY || "").trim() }) };
}

// What an invited guest may change. Returns an error, or nothing when `data` was updated.
function guestAction(data, body) {
  const name = text(body.name, 40);
  if (!name) return ["Add your name first.", 400];
  const me = data.guests.find((g) => g.name && same(g.name, name));

  if (body.action === "rsvp") {
    if (!RSVP.includes(body.rsvp)) return ["Choose an answer.", 400];
    if (me) me.rsvp = body.rsvp;
    else {
      const open = data.guests.find((g) => !g.name);
      if (!open) return ["Every spot is taken. Ask the host to add one.", 409];
      Object.assign(open, { name, rsvp: body.rsvp, paid: null, free: false });
    }
    // Someone who can't come isn't bringing anything either.
    if (body.rsvp === "no") for (const d of data.drinks) if (d.by && same(d.by, name)) d.by = "";
    return;
  }
  if (body.action === "bring") {
    if (!me) return ["Reply to the invite first.", 409];
    const drink = data.drinks[body.index];
    if (!drink || drink.item !== body.item) return ["That drink has changed. Check the list and try again.", 409];
    if (drink.by && !same(drink.by, me.name)) return [`${drink.by} is already bringing that.`, 409];
    drink.by = body.on ? me.name : "";
    return;
  }
  return ["Bad request", 400];
}

// Nairobi is UTC+3 all year.
function calendar(d, origin) {
  const esc = (s) => s.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, " ");
  const stamp = (t) => t.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const start = d.time
    ? "DTSTART:" + stamp(new Date(`${d.date}T${d.time}:00+03:00`))
    : "DTSTART;VALUE=DATE:" + d.date.replaceAll("-", "");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//party//EN", "BEGIN:VEVENT",
    "UID:party-" + d.date + "@njsafaris.com", "DTSTAMP:" + stamp(new Date()), start,
    "SUMMARY:" + esc(d.title), "URL:" + origin, "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}

async function readBody(request) {
  const raw = await request.text();
  if (raw.length > 50_000) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

export default {
  async fetch(request, env) {
    const { pathname, origin } = new URL(request.url);

    if (pathname === "/party.ics" && request.method === "GET") {
      const { data } = await load(env);
      if (!data.date) return new Response("No date yet", { status: 404 });
      return new Response(calendar(data, origin), {
        headers: {
          "content-type": "text/calendar; charset=utf-8",
          "content-disposition": 'attachment; filename="party.ics"',
          "cache-control": "no-store",
        },
      });
    }
    if (pathname !== "/api/party") return new Response("Not found", { status: 404 });

    const role = await roleOf(request, env);
    if (request.method === "GET") return json(view(await load(env), role, env));

    if (request.method === "PUT") {
      if (role !== "host") return fail("Wrong edit key", 401);
      const body = await readBody(request);
      if (!Number.isInteger(body?.version) || !body.data) return fail("Bad request", 400);
      if (!(await store(env, body.version, body.data))) return fail("Changed somewhere else", 409);
      return json({ version: body.version + 1 });
    }

    if (request.method === "POST") {
      if (role === "nobody") return fail("Open your invite link to reply.", 401);
      const body = await readBody(request);
      if (!body || typeof body !== "object") return fail("Bad request", 400);
      // Two guests can reply at once: read again and retry instead of losing one.
      for (let i = 0; i < 20; i++) {
        if (i) await new Promise((r) => setTimeout(r, Math.random() * 60));
        const now = await load(env);
        const problem = guestAction(now.data, body);
        if (problem) return fail(...problem);
        if (await store(env, now.version, now.data)) {
          return json(view({ version: now.version + 1, data: clean(now.data) }, role, env));
        }
      }
      return fail("Lots of people are replying. Try again.", 503);
    }
    return fail("Method not allowed", 405);
  },
};
