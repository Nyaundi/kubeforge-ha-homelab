// The plain address is read-only. #invite=<key> lets a guest reply; #key=<key> lets the host edit.
const app = document.getElementById("app");
const statusEl = document.getElementById("status");
const undoEl = document.getElementById("undo");
const modeEl = document.getElementById("mode");
const memory = {
  get(k) { try { return localStorage.getItem("party-" + k); } catch { return null; } },
  set(k, v) { try { v ? localStorage.setItem("party-" + k, v) : localStorage.removeItem("party-" + k); } catch {} },
};

// Take keys out of the address bar, so sharing the page doesn't share them.
const link = new URLSearchParams(location.hash.slice(1));
for (const k of ["key", "invite"]) if (link.get(k)) memory.set(k, link.get(k));
const linked = { key: link.get("key"), invite: link.get("invite") };
if (linked.key || linked.invite) history.replaceState(null, "", location.pathname);
// A link pasted into a tab already on this page only changes the part after #, so load it properly.
addEventListener("hashchange", () => { if (/[#&](key|invite)=/.test(location.hash)) location.reload(); });
const credential = () => linked.key || memory.get("key") || linked.invite || memory.get("invite") || "";
const auth = () => (credential() ? { authorization: "Bearer " + credential() } : {});

let party, base, role = "nobody", invite = "", version = -1;
let editing = false, timer, saving = false, dirty = false, removed = null;
// The reply form, kept outside the page so a redraw doesn't lose it.
const reply = { who: memory.get("me") || "", other: "", note: "", bad: false, busy: false };

// ---------- helpers ----------
const copy = (o) => JSON.parse(JSON.stringify(o));
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const el = (tag, props = {}, ...kids) => {
  const { cls, attrs, ...rest } = props;
  const n = Object.assign(document.createElement(tag), rest);
  if (cls) n.className = cls;
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
  n.append(...kids.flat().filter((k) => k != null && k !== false));
  return n;
};
const PATHS = {
  yes: "M5 12.5l4.5 4.5L19 7.5", maybe: "M5 12h14", no: "M6.5 6.5l11 11M17.5 6.5l-11 11",
  calendar: "M5 6h14v14H5zM5 10.5h14M9 3.5v4M15 3.5v4", map: "M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
};
function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(ns, "svg"), p = document.createElementNS(ns, "path");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("class", "icon " + name);
  s.setAttribute("aria-hidden", "true");
  p.setAttribute("d", PATHS[name]);
  s.append(p);
  return s;
}
const ksh = (n) => "KSh " + n.toLocaleString("en-KE");
const clock = (t) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};
const longDate = (d) =>
  new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
const sameName = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const RSVP = { yes: "Going", maybe: "Maybe", no: "Can't go" };

// "Tomorrow", "In 3 days": counted in Nairobi, wherever the phone thinks it is.
function until() {
  if (!party.date) return "";
  const today = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
  const days = Math.round((Date.parse(party.date) - Date.parse(today)) / 864e5);
  if (days === 0 && party.time) {
    const mins = Math.round((Date.parse(`${party.date}T${party.time}:00+03:00`) - Date.now()) / 6e4);
    if (mins > 90) return `Today, in ${Math.round(mins / 60)} hours`;
    if (mins > 0) return `Today, in ${mins} min`;
    return "It's on now";
  }
  return days === 0 ? "Today" : days === 1 ? "Tomorrow" : days > 1 ? `In ${days} days` : "It's over. Thanks for coming!";
}

// A drink someone is bringing costs the shared budget nothing.
const lineCost = (r) => (r.by ? 0 : (r.price ?? 0) * (r.qty ?? 1));
function sums() {
  const drinks = party.drinks.reduce((s, r) => s + lineCost(r), 0);
  const plan = party.plan.reduce((s, r) => s + (r.cost ?? 0), 0);
  const payers = party.guests.filter((g) => g.name.trim() && g.rsvp !== "no" && !g.free);
  const people = payers.length + 1; // the host pays too
  const total = drinks + plan;
  return {
    drinks, plan, total, payers, people,
    each: Math.ceil(total / people),
    paid: party.guests.reduce((s, g) => s + (g.paid ?? 0), 0),
  };
}

// ---------- saving (host) ----------
// Three-way merge: keep the host's edits and take in what guests changed meanwhile.
const rowKey = (r) => (r && typeof r === "object" ? r.name || r.item || r.what || r.dish : r) || "";
function merge(was, mine, theirs) {
  if (equal(was, mine)) return theirs;
  if (equal(was, theirs) || was == null || theirs == null) return mine;
  if (Array.isArray(mine)) {
    if (mine.length >= was.length && theirs.length === was.length)
      return mine.map((m, i) => (i < was.length ? merge(was[i], m, theirs[i]) : m));
    const find = (rows, m) => rowKey(m) && rows.find((r) => rowKey(r) === rowKey(m));
    return mine.map((m) => (find(was, m) && find(theirs, m) ? merge(find(was, m), m, find(theirs, m)) : m));
  }
  if (typeof mine === "object")
    return Object.fromEntries(Object.keys(mine).map((k) => [k, merge(was[k], mine[k], theirs[k])]));
  return mine;
}
function say(message, undo) {
  statusEl.textContent = message;
  undoEl.hidden = !undo;
}
function changed(message = "Saving…") {
  dirty = true;
  say(message, removed);
  updateSums();
  clearTimeout(timer);
  timer = setTimeout(save, 600);
}
async function save() {
  if (saving || !dirty) return;
  saving = true;
  dirty = false;
  let again = 0;
  const sent = copy(party);
  try {
    const r = await fetch("/api/party", {
      method: "PUT",
      headers: { ...auth(), "content-type": "application/json" },
      body: JSON.stringify({ version, data: sent }),
    });
    if (r.ok) {
      version = (await r.json()).version;
      base = sent;
      if (dirty) again = 1;
      else say(removed ? `Removed ${removed.name}. Saved.` : "Saved", removed);
    } else if (r.status === 409) {
      const fresh = await fetchParty();
      party = merge(base, party, fresh.data);
      base = fresh.data;
      version = fresh.version;
      dirty = true;
      again = 1;
      draw();
    } else throw new Error(r.status);
  } catch {
    dirty = true;
    again = 4000;
    say("Not saved. Trying again…", removed);
  }
  saving = false;
  if (again) timer = setTimeout(save, again);
}
addEventListener("beforeunload", (e) => { if (dirty || saving) e.preventDefault(); });
undoEl.onclick = () => {
  if (!removed) return;
  const { list, index, row } = removed;
  party[list].splice(index, 0, row);
  removed = null;
  draw();
  changed("Put back. Saving…");
};
modeEl.onclick = () => { editing = !editing; draw(); scrollTo(0, 0); };
// Several ways to send the invite, because phones and in-app browsers block different ones.
const panel = document.getElementById("invite");
const inviteLink = document.getElementById("invite-link");
const inviteSay = (t) => { document.getElementById("invite-status").textContent = t; };
const inviteText = () =>
  `${party.title}${party.date ? `, ${longDate(party.date)}` : ""}. Tell me if you're coming: ${inviteLink.value}`;
document.getElementById("share").onclick = () => {
  inviteLink.value = `${location.origin}/#invite=${invite}`;
  document.getElementById("whatsapp").href = "whatsapp://send?text=" + encodeURIComponent(inviteText());
  document.getElementById("more").hidden = !navigator.share;
  inviteSay("");
  panel.showModal();
};
document.getElementById("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(inviteLink.value);
  } catch {
    inviteLink.focus();
    inviteLink.setSelectionRange(0, inviteLink.value.length);
    if (!document.execCommand("copy")) return inviteSay("Your browser blocked copying. Press and hold the link above, then choose Copy.");
  }
  inviteSay("Copied. Paste it in your group chat.");
};
document.getElementById("more").onclick = async () => {
  try {
    await navigator.share({ text: inviteText() }); // the link is in the text: some apps drop a separate one
  } catch (e) {
    if (e.name !== "AbortError") inviteSay("Your browser blocked sharing. Use Copy link instead.");
  }
};
document.getElementById("close").onclick = () => panel.close();
panel.onclick = (e) => { if (e.target === panel) panel.close(); };

// The host's own link, to open once on another device.
document.getElementById("phone").onclick = async () => {
  const url = `${location.origin}/#key=${credential()}`;
  try {
    await navigator.clipboard.writeText(url);
    say("Edit link copied. Send it only to yourself: anyone who has it can change everything.");
  } catch {
    prompt("Copy this link and send it only to yourself. Anyone who has it can change everything:", url);
  }
};

// ---------- replying (guest) ----------
async function act(body, done) {
  reply.busy = true;
  reply.bad = false;
  reply.note = "Sending…";
  draw();
  try {
    const r = await fetch("/api/party", {
      method: "POST", headers: { ...auth(), "content-type": "application/json" }, body: JSON.stringify(body),
    });
    const out = await r.json();
    if (r.ok) {
      take(out);
      reply.note = done;
    } else {
      reply.bad = true;
      reply.note = out.error;
      if (r.status === 409) take(await fetchParty());
    }
  } catch {
    reply.bad = true;
    reply.note = "That didn't send. Check your connection and try again.";
  }
  reply.busy = false;
  draw();
  clearTimeout(noteTimer);
  if (!reply.bad) noteTimer = setTimeout(() => { reply.note = ""; note.hidden = true; }, 6000);
}
let noteTimer;
const myName = () => (reply.who === "+" ? reply.other.trim() : reply.who);
async function answer(rsvp) {
  const name = myName();
  if (!name) {
    reply.bad = true;
    reply.note = reply.who === "+" ? "Type your name first." : "Pick your name first.";
    draw();
    document.getElementById(reply.who === "+" ? "other" : "who")?.focus();
    return;
  }
  await act({ action: "rsvp", name, rsvp },
    { yes: `You're in, ${name}. See you there!`, maybe: `Marked as maybe, ${name}.`, no: `Sorry you'll miss it, ${name}.` }[rsvp]);
  const saved = party.guests.find((g) => sameName(g.name, name));
  if (!reply.bad && saved) {
    reply.who = saved.name;
    reply.other = "";
    memory.set("me", saved.name);
    draw();
    if (rsvp === "yes") celebrate();
  }
}

// ---------- drawing ----------
// An input with a visible label while editing, plain text otherwise.
function field(obj, prop, { id, label, type = "text", cls = "", show, max = 80, hideLabel, hint = "" }) {
  if (!editing) return el("span", { cls }, show ?? obj[prop] ?? "");
  const number = type === "number";
  const input = el("input", {
    id: "f-" + id, type: number ? "text" : type, value: obj[prop] ?? "", cls, maxLength: number ? 9 : max, placeholder: hint, autocomplete: "off",
  });
  if (number) input.inputMode = "numeric";
  input.oninput = () => {
    if (number) {
      const digits = input.value.replace(/\D/g, "");
      if (digits !== input.value) input.value = digits;
      obj[prop] = digits === "" ? null : Number(digits);
    } else obj[prop] = input.value;
    changed();
  };
  return el("label", { cls: "f" }, el("span", { cls: hideLabel ? "sr" : "", textContent: label }), input);
}
function choice(obj, prop, { id, label, options, hideLabel }) {
  const s = el("select", { id: "f-" + id }, options.map(([v, t]) => el("option", { value: v, textContent: t })));
  s.value = obj[prop];
  s.onchange = () => { obj[prop] = s.value; changed(); draw(); };
  return el("label", { cls: "f" }, el("span", { cls: hideLabel ? "sr" : "", textContent: label }), s);
}
const removeButton = (list, index, name) =>
  el("button", {
    type: "button", cls: "x", attrs: { "aria-label": "Remove " + name },
    onclick: () => {
      const [row] = party[list].splice(index, 1);
      removed = { list, index, row, name };
      draw(); // first: changed() reads the rows on screen
      changed(`Removed ${name}.`);
      undoEl.focus();
    },
  }, icon("no"));
const addButton = (label, list, blank) =>
  el("button", {
    type: "button", cls: "add", textContent: label,
    onclick: () => {
      party[list].push(blank());
      draw();
      changed();
      document.querySelector(`#${list} > :last-child input`)?.focus();
    },
  });

const EMOJI = { yes: "👍", maybe: "🤔", no: "😢" };
const emoji = (e) => el("span", { cls: "emoji", textContent: e, attrs: { "aria-hidden": "true" } });
// A round "face": the first letter on a colour picked from the name.
function face(name, cls = "") {
  const hue = [...name].reduce((n, c) => (n * 31 + c.codePointAt(0)) % 6, 7);
  return el("span", { cls: `face c${hue} ${cls}`, textContent: name ? [...name][0].toUpperCase() : "+", attrs: { "aria-hidden": "true" } });
}

function drawWhen() {
  const soon = until();
  if (editing) return el("div", { cls: "when" },
    field(party, "date", { id: "date", label: "Date", type: "date" }),
    field(party, "time", { id: "time", label: "Start time", type: "time" }),
    field(party, "place", { id: "place", label: "Place (only people with the invite link see this)", max: 120 }),
    field(party, "host", { id: "host", label: "Host's name", max: 40 }));
  return el("div", { cls: "when" },
    el("p", { cls: "day", textContent: party.date ? longDate(party.date) : "Date to be set" }),
    el("p", { cls: "hour" }, party.time ? clock(party.time) : "Time to be set", soon && el("span", { cls: "soon", textContent: soon })),
    el("p", { cls: "line" }, face(party.host || "Host"), el("span", {}, "Hosted by ", el("strong", { textContent: party.host || "the host" }))),
    el("p", { cls: "line" }, el("span", { cls: "face pin" }, icon("map")),
      el("span", {}, party.place ? el("strong", { textContent: party.place }) : role === "nobody" ? "Place is on your invite link" : "Place to be set")),
    el("div", { cls: "links" },
      party.date && el("a", { cls: "btn soft", href: "/party.ics" }, icon("calendar"), "Add to calendar"),
      party.place && el("a", {
        cls: "btn soft", target: "_blank", rel: "noreferrer",
        href: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(party.place),
      }, icon("map"), "Directions")));
}

function drawPoster() {
  const d = party.date && new Date(party.date + "T12:00:00");
  return el("div", { cls: "poster", attrs: { "aria-hidden": "true" } },
    el("span", { textContent: d ? d.getDate() : "Party" }),
    d && el("span", { textContent: d.toLocaleDateString("en-GB", { month: "short" }).slice(0, 3) }));
}

function drawReply() {
  if (editing) return null;
  if (role === "nobody")
    return el("section", { cls: "card reply" },
      el("h2", { textContent: "Are you coming?" }),
      el("p", { textContent: "Open the invite link from the group chat to reply and see the place." }));

  const named = party.guests.filter((g) => g.name);
  if (reply.who && reply.who !== "+" && !named.some((g) => g.name === reply.who)) reply.who = "";
  const mine = named.find((g) => g.name === reply.who);
  const who = el("select", { id: "who" },
    el("option", { value: "", textContent: "Pick your name" }),
    named.map((g) => el("option", { value: g.name, textContent: g.name })),
    party.guests.some((g) => !g.name) ? el("option", { value: "+", textContent: "I'm not on the list" }) : null);
  who.value = reply.who;
  who.onchange = () => {
    reply.who = who.value;
    reply.note = "";
    reply.bad = false;
    memory.set("me", who.value === "+" ? "" : who.value);
    draw();
    if (who.value === "+") document.getElementById("other").focus();
  };
  const other = el("input", { id: "other", value: reply.other, maxLength: 40, autocomplete: "given-name" });
  other.oninput = () => { reply.other = other.value; };

  return el("section", { cls: "card reply" },
    el("h2", { textContent: "Are you coming?" }),
    el("label", { cls: "f" }, el("span", { textContent: "Your name" }), who),
    reply.who === "+" ? el("label", { cls: "f" }, el("span", { textContent: "Type your name" }), other) : null,
    el("div", { cls: "answers", attrs: { role: "group", "aria-label": "Your answer" } },
      Object.entries(RSVP).map(([v, t]) =>
        el("button", {
          type: "button", id: "a-" + v, cls: "answer", disabled: reply.busy, onclick: () => answer(v),
          attrs: { "aria-pressed": String(mine?.rsvp === v) },
        }, el("span", { cls: "ring" }, emoji(EMOJI[v])), t))));
}

// Free guests stay on the list but aren't counted when the cost is split.
function freeBox(g, i) {
  const box = el("input", { type: "checkbox", id: `f-g${i}-free`, checked: !!g.free });
  box.onchange = () => { g.free = box.checked; draw(); changed(); };
  return el("label", { cls: "free" }, box, "Doesn't pay", el("span", { cls: "sr", textContent: ` (guest ${i + 1})` }));
}

function drawGuests() {
  const guest = (g, i) => {
    if (editing) return el("li", { cls: "guest" },
      field(g, "name", { id: `g${i}-name`, label: `Guest ${i + 1}`, hideLabel: true, hint: "Open spot", max: 40 }),
      choice(g, "rsvp", { id: `g${i}-rsvp`, label: `Guest ${i + 1}'s answer`, hideLabel: true, options: [["", "No reply"], ...Object.entries(RSVP)] }),
      freeBox(g, i));
    if (!g.name) return el("li", { cls: "guest open" }, face(""), el("span", { cls: "state", textContent: "Open spot" }));
    return el("li", { cls: "guest " + (g.rsvp || "waiting") },
      el("span", { cls: "badge" }, face(g.name), g.rsvp ? emoji(EMOJI[g.rsvp]) : null),
      el("strong", { textContent: g.name }), el("span", { cls: "state", textContent: RSVP[g.rsvp] || "No reply" }));
  };
  return el("section", { cls: "card" },
    el("header", { cls: "head" }, el("h2", { textContent: "Guest list" }), el("p", { id: "spots" })),
    el("ul", { cls: "guests", id: "guests" }, party.guests.map(guest)),
    editing && addButton("Add a spot", "guests", () => ({ name: "", rsvp: "", paid: null, free: false })));
}

function drawHost() {
  if (editing) {
    const box = el("textarea", { id: "f-about", rows: 6, maxLength: 400, value: party.about || "" });
    box.oninput = () => { party.about = box.value; changed(); };
    return el("section", { cls: "about" },
      el("label", { cls: "f" }, el("span", { textContent: "A few words about the host" }), box));
  }
  if (!party.about) return null;
  return el("section", { cls: "about" },
    el("h2", { textContent: party.host ? `Meet ${party.host}` : "Your host" }),
    el("p", { textContent: party.about }));
}

// Photos ship with the site. A dish without one gets a plain tile with its first letter.
function drawMenu() {
  if (!party.menu.length && !editing) return null;
  const slug = (s) => s.toLowerCase().trim().replace(/[^a-z]+/g, "-");
  const dish = (r, i) => {
    const photo = PHOTOS[slug(r.dish)];
    const picture = photo
      ? el("img", { src: `/food/${slug(r.dish)}.jpg`, alt: "", width: 480, height: 480, loading: "lazy", decoding: "async" })
      : el("span", { cls: "no-photo", textContent: r.dish.trim()[0]?.toUpperCase() || "?", attrs: { "aria-hidden": "true" } });
    return el("li", { cls: "dish" }, picture,
      editing
        ? el("div", { cls: "dish-edit" }, field(r, "dish", { id: `m${i}-dish`, label: `Dish ${i + 1}`, hideLabel: true, max: 60 }), removeButton("menu", i, r.dish || "this dish"))
        : el("strong", { textContent: r.dish || "Surprise dish" }));
  };
  const credits = party.menu.map((r) => [r.dish, PHOTOS[slug(r.dish)]]).filter(([, p]) => p);
  return el("section", { cls: "card" },
    el("header", { cls: "head" }, el("h2", { textContent: "On the menu" })),
    party.menu.length ? el("ul", { cls: "menu", id: "menu" }, party.menu.map(dish)) : el("p", { cls: "empty", textContent: "Add what you're cooking." }),
    editing && addButton("Add a dish", "menu", () => ({ dish: "" })),
    credits.length && !editing ? el("details", { cls: "credits" }, el("summary", { textContent: "Photo credits" }),
      el("ul", {}, credits.map(([name, [by, licence, licenceUrl, page]]) => el("li", {}, `${name}: `,
        el("a", { href: page, target: "_blank", rel: "noreferrer", textContent: by || "photo" }), ", ",
        el("a", { href: licenceUrl, target: "_blank", rel: "noreferrer", textContent: licence }), ", cropped")))) : null);
}

// A short confetti burst when someone says they're coming.
function celebrate() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const from = document.getElementById("a-yes")?.getBoundingClientRect();
  if (!from) return;
  const colours = ["#ffc822", "#ff7fb0", "#12b5a0", "#fff2d9", "#1d0d1f"];
  for (let i = 0; i < 44; i++) {
    const bit = el("span", { cls: "bit", attrs: { "aria-hidden": "true" } });
    bit.style.left = from.left + from.width / 2 + "px";
    bit.style.top = from.top + "px";
    bit.style.background = colours[i % colours.length];
    document.body.append(bit);
    const x = (Math.random() - .5) * 420, y = -80 - Math.random() * 260, turn = Math.random() * 900;
    bit.animate([
      { transform: "none", opacity: 1 },
      { transform: `translate(${x * .8}px, ${y}px) rotate(${turn / 2}deg)`, opacity: 1, offset: .4, easing: "ease-in" },
      { transform: `translate(${x}px, ${y + 480}px) rotate(${turn}deg)`, opacity: 0 },
    ], { duration: 1500 + Math.random() * 700, easing: "ease-out" }).onfinish = () => bit.remove();
  }
}

function drinkRow(r, i) {
  const line = el("span", { cls: "num", attrs: { "data-line": i } });
  if (editing) {
    const names = party.guests.map((g) => g.name).filter(Boolean);
    if (r.by && !names.includes(r.by)) names.push(r.by);
    return el("li", { cls: "row drinks" },
      field(r, "item", { id: `d${i}-item`, label: "Drink" }),
      field(r, "qty", { id: `d${i}-qty`, label: "How many", type: "number", cls: "num" }),
      field(r, "price", { id: `d${i}-price`, label: "Price each", type: "number", cls: "num" }),
      choice(r, "by", { id: `d${i}-by`, label: "Who gets it", options: [["", "Budget"], ...names.map((n) => [n, n])] }),
      line, removeButton("drinks", i, r.item || "this drink"));
  }
  const me = party.guests.find((g) => g.name && g.name === reply.who && g.rsvp && g.rsvp !== "no");
  const mine = me && sameName(r.by, me.name);
  const bits = [];
  if (r.qty != null) bits.push(r.price != null && !r.by ? `${r.qty} × ${r.price.toLocaleString("en-KE")}` : `× ${r.qty}`);
  if (r.by) bits.push(mine ? "You've got this" : `${r.by} has this`);
  return el("li", { cls: "row drinks" },
    el("span", { cls: "item" }, el("span", { textContent: r.item || "Unnamed drink" }), el("span", { cls: "quiet", textContent: bits.join(" · ") })),
    role !== "nobody" && me && (!r.by || mine)
      ? el("button", {
        type: "button", id: `b-${i}`, cls: "bring", disabled: reply.busy, textContent: mine ? "Can't bring it" : "I'll bring it",
        attrs: { "aria-label": (mine ? "I can't bring " : "I'll bring ") + r.item },
        onclick: () => act({ action: "bring", name: me.name, index: i, item: r.item, on: !mine },
          mine ? `${r.item} is back on the shared budget.` : `Thanks! You're bringing ${r.item}.`),
      })
      : el("span"),
    line);
}
const planRow = (r, i) => el("li", { cls: "row plan" },
  field(r, "time", { id: `p${i}-time`, label: "Time", type: "time", show: r.time ? clock(r.time) : "", cls: "quiet" }),
  field(r, "what", { id: `p${i}-what`, label: "What's happening", max: 160, show: r.what || "To be decided" }),
  field(r, "cost", {
    id: `p${i}-cost`, label: "Cost", type: "number", cls: r.cost == null && !editing ? "num quiet" : "num",
    show: r.cost == null ? "No cost yet" : ksh(r.cost),
  }),
  editing && removeButton("plan", i, r.what || "this step"));

const block = (title, id, rows, empty, extra) => el("section", { cls: "block" },
  el("header", {}, el("h2", { textContent: title }), el("span", { cls: "sub", id: id + "-sum" })),
  rows.length ? el("ul", { cls: "rows", id }, rows) : el("p", { cls: "empty", textContent: empty }), extra);

function drawPaid() {
  if (role === "nobody") return null;
  const rows = party.guests.map((g, i) => !g.name || ((g.rsvp === "no" || g.free) && !g.paid) ? null :
    el("li", { cls: "row paid" }, el("span", { textContent: g.name }), el("span", { cls: "quiet", attrs: { "data-owes": i } }),
      field(g, "paid", { id: `g${i}-paid`, label: `Paid by ${g.name}`, hideLabel: true, type: "number", cls: "num", show: g.paid ? ksh(g.paid) : ksh(0) })))
    .filter(Boolean);
  const payTo = editing
    ? field(party, "payTo", { id: "payTo", label: "Send money to (only people with the invite link see this)" })
    : party.payTo ? el("p", { cls: "pay-to" }, "Send your share to ", el("strong", { textContent: party.payTo })) : null;
  return block("Who's paid", "paid", rows, "Nobody to collect from yet.", payTo);
}

function draw() {
  const active = document.activeElement, id = app.contains(active) && active.id;
  let caret = null;
  try { caret = id ? [active.selectionStart, active.selectionEnd] : null; } catch {}

  document.body.classList.toggle("editing", editing);
  document.getElementById("bar").hidden = role !== "host";
  document.getElementById("share").hidden = !invite;
  modeEl.textContent = editing ? "See it as a guest" : "Edit";
  document.title = party.title;
  // The reply note is one lasting live region, so screen readers hear it change.
  note.textContent = reply.note;
  note.className = "note" + (reply.bad ? " bad" : "");
  note.hidden = !reply.note || editing;

  app.replaceChildren(...[
    el("h1", {}, field(party, "title", { id: "title", label: "Party name", hideLabel: true, max: 60 })),
    drawWhen(),
    el("div", { cls: "side" }, drawPoster(), drawReply()),
    el("div", { cls: "rest" },
      drawHost(),
      drawGuests(),
      drawMenu(),
      el("section", { cls: "card" },
        block("The plan", "plan", party.plan.map((r, i) => (editing || r.what || r.cost != null ? planRow(r, i) : null)).filter(Boolean), editing ? "Add each part of the night, with a time and a cost." : "The plan is still being written.",
          editing && addButton("Add to the plan", "plan", () => ({ time: "", what: "", cost: null })))),
      el("div", { cls: "card" },
        el("section", { cls: "total" },
          el("div", {}, el("h2", { textContent: "Budget" }), el("p", { cls: "sum", id: "total" }), el("p", { id: "each" }),
            el("p", { textContent: "Alcohol is separate and not counted here." })),
          el("div", { cls: "limit" },
            editing ? field(party, "budget", { id: "budget", label: "Limit", type: "number", cls: "num" }) : null,
            el("div", { cls: "meter", id: "meter", attrs: { "aria-hidden": "true" } }, el("span")),
            el("p", { id: "left" }))),
        el("p", { cls: "links" },
          el("a", { cls: "btn soft", href: "/budget", textContent: "Food budget" }),
          el("a", { cls: "btn soft", href: "/alcohol", textContent: "Alcohol budget" })),
        block("Drinks", "drinks", party.drinks.map(drinkRow), "No drinks on the list yet.",
          editing && addButton("Add a drink", "drinks", () => ({ item: "", qty: null, price: null, by: "" }))),
        drawPaid())),
  ].filter(Boolean));
  updateSums();

  const back = id && document.getElementById(id);
  if (back) {
    back.focus({ preventScroll: true });
    try { if (caret && caret[0] != null) back.setSelectionRange(...caret); } catch {}
  }
}

// Everything that depends on other fields, so typing never redraws the input you're in.
function updateSums() {
  const s = sums();
  const set = (id, t) => { const n = document.getElementById(id); if (n) n.textContent = t; };
  set("total", ksh(s.total));
  set("each", s.total ? `${ksh(s.each)} each, split ${s.people} ways` : "Add prices to see each person's share");
  if (!editing && !s.total) set("each", "No prices yet");
  set("drinks-sum", ksh(s.drinks));
  set("plan-sum", ksh(s.plan));
  set("paid-sum", ksh(s.paid));

  const limit = party.budget, over = limit != null && s.total > limit;
  set("left", limit == null ? "No limit set" : over ? `${ksh(s.total - limit)} over the ${ksh(limit)} limit` : `${ksh(limit - s.total)} left of ${ksh(limit)}`);
  document.getElementById("left").classList.toggle("over", over);
  const meter = document.getElementById("meter");
  meter.hidden = !limit;
  meter.classList.toggle("over", over);
  meter.firstChild.style.width = limit ? Math.min(100, (s.total / limit) * 100) + "%" : "0";

  const named = party.guests.filter((g) => g.name.trim());
  const count = (v) => named.filter((g) => g.rsvp === v).length;
  const open = party.guests.length - named.length;
  set("spots", [
    `${count("yes")} going`, count("maybe") && `${count("maybe")} maybe`, count("") && `${count("")} to reply`,
    open ? `${open} ${open === 1 ? "spot" : "spots"} open` : "no spots left"].filter(Boolean).join(", "));

  document.querySelectorAll("[data-line]").forEach((n) => {
    const r = party.drinks[n.dataset.line];
    n.textContent = r.by ? "Covered" : r.price == null ? (editing ? "" : "No price yet") : ksh(lineCost(r));
    n.classList.toggle("quiet", !!r.by || r.price == null);
  });
  document.querySelectorAll("[data-owes]").forEach((n) => {
    const g = party.guests[n.dataset.owes], owes = (g.rsvp === "no" || g.free ? 0 : s.each) - (g.paid ?? 0);
    n.textContent = !s.total && !g.paid ? "" : owes > 0 ? `${ksh(owes)} to go` : owes < 0 ? `${ksh(-owes)} extra` : "Paid up";
  });
}

// ---------- loading ----------
async function fetchParty() {
  const r = await fetch("/api/party", { headers: auth() });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
function take(fresh) {
  party = fresh.data;
  base = copy(fresh.data);
  version = fresh.version;
  role = fresh.role;
  invite = fresh.invite || "";
}
async function load(first) {
  try {
    const fresh = await fetchParty();
    if (dirty || saving || reply.busy) return;
    // <= : a slow refresh can arrive after a newer reply or save. Never go back in time.
    if (!first && fresh.version <= version && fresh.role === role) return;
    take(fresh);
    if (first) editing = role === "host";
    if (first && role === "nobody" && (linked.key || linked.invite)) {
      reply.bad = true;
      reply.note = "That link isn't right, so this is the public page. Ask the host for a new one.";
    }
    draw();
  } catch {
    if (!party) app.replaceChildren(el("p", { cls: "loading", textContent: "The party didn't load. Check your connection and refresh the page." }));
  }
}
const note = document.getElementById("note");
load(true);
const refresh = () => { if (party && !document.hidden) load(); };
setInterval(refresh, 20_000);
document.addEventListener("visibilitychange", refresh);
