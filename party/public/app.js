// Read-only for everyone; editable once the page has been opened with #key=<edit key>.
const app = document.getElementById("app");
const statusEl = document.getElementById("status");
const store = {
  get() { try { return localStorage.getItem("party-key"); } catch { return null; } },
  set(k) { try { k ? localStorage.setItem("party-key", k) : localStorage.removeItem("party-key"); } catch {} },
};

let key = store.get();
const fromLink = new URLSearchParams(location.hash.slice(1)).get("key");
if (fromLink) {
  key = fromLink;
  store.set(key);
  history.replaceState(null, "", location.pathname); // keep the key out of shared links
}

let party, version = 0, timer, saving = false, dirty = false;

const el = (tag, props = {}, ...kids) => {
  const { cls, ...rest } = props;
  const n = Object.assign(document.createElement(tag), rest);
  if (cls) n.className = cls;
  n.append(...kids.filter((k) => k != null));
  return n;
};
const ksh = (n) => "KSh " + n.toLocaleString("en-KE");
const clock = (t) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};
const longDate = (d) =>
  new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

const lineCost = (r) => (r.price ?? 0) * (r.qty ?? 1);
const sums = () => {
  const drinks = party.drinks.reduce((s, r) => s + lineCost(r), 0);
  const plan = party.plan.reduce((s, r) => s + (r.cost ?? 0), 0);
  const people = party.guests.filter((g) => g.trim()).length + 1; // the host pays too
  return { drinks, plan, total: drinks + plan, people };
};

// ---------- saving ----------
function changed() {
  dirty = true;
  statusEl.textContent = "Saving…";
  updateSums();
  clearTimeout(timer);
  timer = setTimeout(save, 600);
}
async function save() {
  if (saving || !dirty) return;
  saving = true;
  dirty = false;
  let retry = 0;
  try {
    const r = await fetch("/api/party", {
      method: "PUT",
      headers: { authorization: "Bearer " + key, "content-type": "application/json" },
      body: JSON.stringify({ version, data: party }),
    });
    if (r.ok) {
      version = (await r.json()).version;
      statusEl.textContent = dirty ? "Saving…" : "Saved";
      if (dirty) retry = 1;
    } else if (r.status === 401) {
      stopEditing();
      alert("That edit link isn't right, so nothing was saved. Open the correct edit link to make changes.");
    } else if (r.status === 409) {
      await load();
      statusEl.textContent = "Someone else saved first. This is the latest version; add your last change again.";
    } else throw new Error(r.status);
  } catch {
    dirty = true;
    retry = 4000;
    statusEl.textContent = "Not saved. Trying again…";
  }
  saving = false;
  if (retry) timer = setTimeout(save, retry);
}
addEventListener("beforeunload", (e) => { if (dirty || saving) e.preventDefault(); });

function stopEditing() {
  clearTimeout(timer);
  key = null;
  dirty = false;
  store.set(null);
  load();
}
document.getElementById("done").onclick = async () => {
  if (dirty) await save();
  if (dirty && !confirm("Your last change isn't saved yet. Stop editing anyway?")) return;
  stopEditing();
};

// ---------- drawing ----------
// An input while editing, plain text otherwise.
function field(obj, prop, { label, type = "text", cls = "", show, max = 80, hint = "" }) {
  if (!key) return el("span", { cls }, show ?? obj[prop] ?? "");
  const number = type === "number";
  const input = el("input", {
    type: number ? "text" : type, value: obj[prop] ?? "", cls, maxLength: number ? 9 : max, placeholder: hint,
  });
  if (number) input.inputMode = "numeric";
  input.setAttribute("aria-label", label);
  input.oninput = () => {
    if (number) {
      const digits = input.value.replace(/\D/g, "");
      if (digits !== input.value) input.value = digits;
      obj[prop] = digits === "" ? null : Number(digits);
    } else obj[prop] = input.value;
    changed();
  };
  return input;
}
const removeButton = (rows, i, name) => {
  const b = el("button", { type: "button", cls: "x", textContent: "×", onclick: () => { rows.splice(i, 1); changed(); draw(); } });
  b.setAttribute("aria-label", "Remove " + name);
  return b;
};
const addButton = (label, rows, blank, listId) =>
  el("button", {
    type: "button", cls: "add", textContent: label,
    onclick: () => {
      rows.push(blank());
      changed();
      draw();
      document.querySelector(`#${listId} > :last-child input`)?.focus();
    },
  });

function wheel() {
  const t = document.createElement("template");
  t.innerHTML = '<svg class="wheel" viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="5" aria-hidden="true"><circle cx="28" cy="28" r="23"/><circle cx="28" cy="28" r="6"/><path d="M5 25h17M34 25h17M28 34v17"/></svg>';
  return t.content;
}

function drawBus() {
  const seats = el("ul", { cls: "seats", id: "guests" }, ...party.guests.map((g, i) =>
    el("li", { cls: g || key ? "seat" : "seat open" },
      field(party.guests, i, { label: `Guest ${i + 1}`, show: g || "Open spot", hint: "Open", max: 40 }))));
  return el("section", { cls: "bus" },
    el("header", {}, el("div", {}, el("h2", { textContent: "Who's coming" }), el("p", { id: "spots" })),
      el("div", { cls: "seat host" }, wheel(),
        field(party, "host", { label: "Host's name", show: party.host || "Host", hint: "Host", max: 40 }))),
    seats,
    key ? addButton("Add a spot", party.guests, () => "", "guests") : null);
}

function drinkRow(r, i) {
  const line = el("span", { cls: "num" });
  line.dataset.line = i;
  if (key) return el("li", { cls: "row drinks" },
    field(r, "item", { label: "Drink", hint: "Drink" }),
    field(r, "qty", { label: "How many", type: "number", cls: "num", hint: "Qty" }),
    field(r, "price", { label: "Price each in shillings", type: "number", cls: "num", hint: "Price" }),
    line, removeButton(party.drinks, i, r.item || "this drink"));
  const detail = r.qty != null && r.price != null ? `${r.qty} × ${r.price.toLocaleString("en-KE")}` : r.qty != null ? `× ${r.qty}` : "";
  return el("li", { cls: "row drinks" }, el("span", {}, r.item || "Unnamed drink"), el("span", { cls: "quiet" }, detail), line);
}
function planRow(r, i) {
  const cost = field(r, "cost", {
    label: "Cost in shillings", type: "number", cls: r.cost == null && !key ? "num quiet" : "num", hint: "Cost",
    show: r.cost == null ? "No cost yet" : ksh(r.cost),
  });
  return el("li", { cls: "row plan" },
    field(r, "time", { label: "Time", type: "time", show: r.time ? clock(r.time) : "", cls: "quiet" }),
    field(r, "what", { label: "What's happening", hint: "What's happening", max: 160, show: r.what || "To be decided" }),
    cost, key ? removeButton(party.plan, i, r.what || "this step") : null);
}
function block(title, id, rows, empty, button) {
  return el("section", { cls: "block" },
    el("header", {}, el("h2", { textContent: title }), el("output", { id: id + "-sum" })),
    rows.length ? el("ul", { cls: "rows", id }, ...rows) : el("p", { cls: "empty", textContent: empty }), button);
}

function draw() {
  document.body.classList.toggle("editing", !!key);
  document.getElementById("bar").hidden = !key;
  document.title = party.title;
  app.replaceChildren(
    el("header", {},
      el("h1", {}, field(party, "title", { label: "Party name", max: 60 })),
      el("div", { cls: "when" },
        field(party, "date", { label: "Date", type: "date", show: party.date ? longDate(party.date) : "Date to be set" }),
        field(party, "time", { label: "Start time", type: "time", show: party.time ? clock(party.time) : "Time to be set" }),
        field(party, "place", { label: "Place", cls: "place", hint: "Where is it?", max: 120, show: party.place || "Place to be set" }))),
    el("div", { cls: "cols" },
      drawBus(),
      el("section", { cls: "money" },
        el("div", { cls: "total" },
          el("div", {}, el("h2", { textContent: "Budget" }), el("p", { cls: "sum", id: "total" })),
          el("dl", { cls: "facts" },
            el("dt", { textContent: "Limit" }),
            el("dd", {}, field(party, "budget", { label: "Budget limit in shillings", type: "number", cls: "num", hint: "Not set", show: party.budget == null ? "Not set" : ksh(party.budget) })),
            el("dt", { id: "left-label" }), el("dd", { id: "left" }),
            el("dt", { id: "each-label" }), el("dd", { id: "each" }))),
        block("Drinks", "drinks", party.drinks.map(drinkRow), "No drinks on the list yet.",
          key ? addButton("Add a drink", party.drinks, () => ({ item: "", qty: null, price: null }), "drinks") : null),
        block("The plan", "plan", party.plan.map(planRow), key ? "Add each part of the night, with a time and a cost." : "The plan is still being written.",
          key ? addButton("Add to the plan", party.plan, () => ({ time: "", what: "", cost: null }), "plan") : null))));
  updateSums();
}

// Everything that depends on other fields, so typing never redraws the input you're in.
function updateSums() {
  const s = sums();
  const set = (id, t) => (document.getElementById(id).textContent = t);
  set("total", ksh(s.total));
  set("drinks-sum", ksh(s.drinks));
  set("plan-sum", ksh(s.plan));
  set("each-label", `Each, split ${s.people} ways`);
  set("each", ksh(Math.ceil(s.total / s.people)));
  const left = party.budget == null ? null : party.budget - s.total;
  set("left-label", left == null ? "" : left < 0 ? "Over by" : "Left");
  set("left", left == null ? "" : ksh(Math.abs(left)));
  document.getElementById("left").classList.toggle("over", left < 0);
  const named = s.people - 1, open = party.guests.length - named;
  set("spots", `${named} ${named === 1 ? "friend" : "friends"}, ${open} ${open === 1 ? "spot" : "spots"} open`);
  document.querySelectorAll("[data-line]").forEach((n) => {
    const r = party.drinks[n.dataset.line];
    n.textContent = r.price == null ? (key ? "" : "No price yet") : ksh(lineCost(r));
    n.classList.toggle("quiet", r.price == null);
  });
}

async function load() {
  try {
    const r = await fetch("/api/party");
    if (!r.ok) throw new Error(r.status);
    const fresh = await r.json();
    if (dirty) return;
    party = fresh.data;
    version = fresh.version;
    draw();
  } catch {
    if (!party) app.replaceChildren(el("p", { cls: "loading", textContent: "The party didn't load. Check your connection and refresh the page." }));
  }
}
load();
// Viewers pick up the host's changes without refreshing.
const refresh = () => { if (!key && !document.hidden) load(); };
setInterval(refresh, 30_000);
document.addEventListener("visibilitychange", refresh);
