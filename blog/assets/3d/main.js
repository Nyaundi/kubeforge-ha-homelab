// The page around the scene: steps, explore, requests and power. All text comes from model.yaml.
import { model } from '@params';
import { createScene, COLORS } from './scene.js';

const $ = (id) => document.getElementById(id);
const body = $('body'), bar = $('bar');
const partOf = new Map([...model.parts, ...model.places].map((p) => [p.id, p]));
const nodeOf = new Map(model.nodes.map((n) => [n.id, n]));
const N = model.steps.length;

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, val] of Object.entries(props)) {
    if (k === 'on') el.addEventListener('click', val);
    else if (k === 'color') el.style.setProperty('--c', val);
    else if (val !== false && val != null) el.setAttribute(k, val);
  }
  el.append(...kids.flat().filter((x) => x != null && x !== false));
  return el;
}

let scene = null;
try {
  scene = createScene($('scene'), $('labels'), model, pick);
  $('msg').hidden = true;
} catch (e) {
  $('msg').textContent = "This browser can't draw 3D graphics. The text still covers every step.";
  $('view').hidden = true;
  console.warn(e);
}
const color = (id) => (scene ? scene.colorOf(id) : COLORS.place);

const chip = (id) => h('button', { class: 'chip', type: 'button', on: () => go({ mode: 'explore', id }) }, h('i', { color: color(id) }), partOf.get(id).name);
const chips = (ids) => h('ul', { class: 'chips' }, ids.map((id) => h('li', {}, chip(id))));
const doc = (path, text) => path && h('p', {}, h('a', { href: model.repo + path }, text));
const nameOf = (id) => (id === 'node' ? 'Each machine' : partOf.get(id).name);
const wires = (list) => h('ul', { class: 'wires' }, list.map((l) => h('li', {},
  l.from === l.to ? `${nameOf(l.from)}, between nodes` : [
    linkName(l.from), ' to ', linkName(l.to)], h('span', {}, l.say))));
const linkName = (id) => (id === 'node' ? 'each machine' : h('button', { type: 'button', on: () => go({ mode: 'explore', id }) }, nameOf(id)));

let state = { mode: 'build', step: 1 };
let query = '';

// ---- Build
function drawBuild(animate) {
  const n = state.step, s = model.steps[n - 1];
  const fresh = [...model.parts, ...model.places].filter((p) => p.step === n).map((p) => p.id);
  body.replaceChildren(
    h('p', { class: 'count' }, `Step ${n} of ${N}`),
    h('h2', { tabindex: '-1' }, s.title),
    ...s.text.map((t) => h('p', {}, t)),
    ...(s.cmd ? [h('pre', { tabindex: '0', 'aria-label': 'Commands' }, s.cmd.trim())] : []),
    h('div', { class: 'learn' }, h('strong', {}, 'Worth remembering'), s.learn),
    ...(fresh.length ? [h('h3', {}, 'New in this step'), chips(fresh)] : []),
    ...(model.links.some((l) => l.step === n) ? [h('h3', {}, 'How it connects'), wires(model.links.filter((l) => l.step === n))] : []),
    h('h3', {}, 'Source'),
    doc(s.doc, 'Read the file in the repository'),
  );
  const jump = h('select', { id: 'jump', 'aria-label': 'Go to step' }, model.steps.map((x, i) => h('option', { value: i + 1 }, `${i + 1}. ${x.title}`)));
  jump.value = n;
  jump.addEventListener('change', () => go({ mode: 'build', step: +jump.value }));
  const next = n < N ? h('button', { class: 'btn main', type: 'button', id: 'next', on: () => go({ mode: 'build', step: n + 1 }) }, 'Next')
    : h('button', { class: 'btn main', type: 'button', id: 'next', on: () => go({ mode: 'explore' }) }, 'Explore');
  bar.replaceChildren(h('button', { class: 'btn', type: 'button', id: 'back', disabled: n === 1 ? '' : false, on: () => go({ mode: 'build', step: n - 1 }) }, 'Back'), jump, next);
  bar.hidden = false;
  scene?.step(n, animate);
}

// ---- Explore
function drawExplore() {
  bar.hidden = true;
  if (state.id) return drawPart(state.id);
  const list = h('div', {});
  const search = h('input', { type: 'search', id: 'search', placeholder: 'Search parts', 'aria-label': 'Search parts', autocomplete: 'off' });
  search.value = query;
  const fill = () => {
    const q = query.trim().toLowerCase();
    const match = (p) => !q || `${p.name} ${p.what}`.toLowerCase().includes(q);
    const groups = [...model.layers].reverse().map((l) => ({ l, ids: model.parts.filter((p) => p.layer === l.id && match(p)).map((p) => p.id) }));
    const outside = model.places.filter(match).map((p) => p.id);
    list.replaceChildren(
      ...groups.filter((g) => g.ids.length).flatMap(({ l, ids }) => [
        h('button', { class: 'floor', type: 'button', 'aria-pressed': String(state.floor === l.id), on: () => go({ mode: 'explore', floor: state.floor === l.id ? null : l.id }) },
          h('i', { class: 'key', color: COLORS[l.id] }), l.name, h('em', {}, state.floor === l.id ? 'Show all floors' : 'Show this floor')),
        chips(ids)]),
      ...(outside.length ? [h('h3', {}, 'Outside the nodes'), chips(outside)] : []),
      ...(!outside.length && !groups.some((g) => g.ids.length) ? [h('p', {}, 'Nothing matches that.')] : []),
    );
  };
  search.addEventListener('input', () => { query = search.value; fill(); });
  fill();
  body.replaceChildren(
    h('h2', { tabindex: '-1' }, 'The finished cluster'),
    h('p', {}, 'Each column is a machine and each floor is a layer. Click any part, here or in the model, to see what it does and what it talks to.'),
    h('p', { class: 'note' }, `Pods are shown where they ran on ${model.snapshot}. Kubernetes moves them.`),
    h('h3', {}, 'Parts'), search, list,
  );
  scene?.explore(null, state.floor);
}
const DOWN = {
  agent: 'Every node runs its own copy, so the other nodes carry on.',
  copies: 'A second copy on another node keeps working.',
  db: 'There are two copies. If the primary is lost, the standby is promoted.',
  moves: 'There is one copy. Kubernetes starts it on another node after about five minutes.',
  pinned: 'It is tied to this node, so it waits for the node to come back.',
};
function drawPart(id) {
  const p = partOf.get(id), mine = model.links.filter((l) => l.from === id || l.to === id);
  const layer = p.layer && model.layers.find((l) => l.id === p.layer).name;
  body.replaceChildren(
    h('button', { class: 'plain', type: 'button', on: () => go({ mode: 'explore' }) }, 'All parts'),
    h('h2', { tabindex: '-1' }, p.name),
    h('p', {}, p.what),
    h('dl', { class: 'facts' },
      ...(layer ? [h('dt', {}, 'Layer'), h('dd', {}, layer), h('dt', {}, 'Runs on'), h('dd', {}, p.on.join(', '))] : []),
      h('dt', {}, 'Added in'), h('dd', {}, h('a', { href: `#step-${p.step}` }, `Step ${p.step}`))),
    ...(p.down ? [h('h3', {}, 'If its node dies'), h('p', {}, DOWN[p.down])] : []),
    ...(p.try ? [h('h3', {}, 'See it yourself'), h('pre', { tabindex: '0', 'aria-label': 'Command' }, p.try)] : []),
    ...(mine.length ? [h('h3', {}, 'Connected to'), wires(mine)] : []),
    ...(p.doc ? [h('h3', {}, 'Source'), doc(p.doc, 'Read the file in the repository')] : []),
  );
  scene?.explore(id);
}

// ---- Follow a request
let timer = 0;
function drawFlow(animate) {
  clearTimeout(timer);
  if (!state.flow) {
    bar.hidden = true;
    body.replaceChildren(
      h('h2', { tabindex: '-1' }, 'Follow a request'),
      h('p', {}, 'Pick something that really happens here and watch it travel, one stop at a time.'),
      ...model.flows.map((f) => h('button', { class: 'pick', type: 'button', on: () => go({ mode: 'request', flow: f.id, hop: 0 }) }, f.title)),
    );
    scene?.explore();
    return;
  }
  const f = model.flows.find((x) => x.id === state.flow), i = state.hop, end = f.hops.length - 1;
  const where = (at) => { const [p, n] = at.split('@'); return partOf.get(p).name + (n ? ` on ${n}` : ''); };
  const move = (to, play) => go({ mode: 'request', flow: f.id, hop: to, play }, { quiet: true });
  body.replaceChildren(
    h('button', { class: 'plain', type: 'button', on: () => go({ mode: 'request' }) }, 'All requests'),
    h('h2', { tabindex: '-1' }, f.title),
    h('ol', { class: 'hops' }, f.hops.map((x, k) => h('li', { 'aria-current': k === i ? 'step' : false },
      h('button', { type: 'button', on: () => move(k) }, where(x.at)), k <= i && h('p', {}, x.say)))),
  );
  bar.replaceChildren(
    h('button', { class: 'btn', type: 'button', id: 'back', disabled: i === 0 ? '' : false, on: () => move(i - 1) }, 'Back'),
    h('button', { class: 'btn', type: 'button', id: 'play', on: () => (state.play ? move(i) : move(i === end ? 0 : i + 1, true)) }, state.play ? 'Pause' : i === end ? 'Play again' : 'Play'),
    h('button', { class: 'btn main', type: 'button', id: 'next', disabled: i === end ? '' : false, on: () => move(i + 1) }, 'Next'),
  );
  bar.hidden = false;
  body.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  scene?.flow(f.hops, i, animate);
  if (state.play) {
    if (i < end) timer = setTimeout(() => move(i + 1, i + 1 < end), 2200 + f.hops[i].say.length * 45);
    else state.play = false;
  }
}

// ---- Power cut
const SEEN = {
  'k3s-1': ['On 18 December k3s-1 lost power for real, and the public site kept answering.', 'docs/build-log.md'],
  all: ['On 24 December the whole house lost power. The public sites were down for 3 hours and 4 minutes.', 'docs/incidents/2026-12-24-midday-power-cut.md'],
};
function plan(off, later) {
  const alive = model.nodes.map((n) => n.id).filter((n) => !off.includes(n)), quorum = alive.length >= 2;
  const out = { alive, quorum, moved: [], keep: [], wait: [], stop: [], promoted: [] };
  const load = {};
  for (const p of model.parts) {
    const dead = p.on.filter((n) => off.includes(n)), left = p.on.filter((n) => !off.includes(n));
    if (p.down === 'agent') continue;
    if (!dead.length) { out.keep.push(p.id); continue; }
    // The first node listed for a database holds its primary.
    if (p.down === 'db' && left.length && off.includes(p.on[0])) out.promoted.push(p.id);
    else if (left.length) out.keep.push(p.id);
    if (p.down === 'pinned') { out.wait.push(p.id); continue; }
    if (p.down === 'db' && left.length) continue;
    if (!quorum) { if (!left.length) out.stop.push(p.id); continue; }
    if (!left.length) out.stop.push(p.id);
    const free = alive.filter((n) => !left.includes(n) && !(p.avoid || []).includes(n));
    if (!free.length) { if (!left.length) out.wait.push(p.id); continue; }
    const to = free.sort((a, b) => (load[a] || 0) - (load[b] || 0))[0];
    load[to] = (load[to] || 0) + 1;
    if (later) out.moved.push({ id: `${p.id}@${dead[0]}`, to });
  }
  out.web = ['cloudflared', 'coredns', 'blog'].every((id) => partOf.get(id).on.some((n) => alive.includes(n)));
  return out;
}
function drawPower(animate) {
  bar.hidden = true;
  const off = state.off || [], later = !!state.later, r = plan(off, later);
  const set = (next, l) => go({ mode: 'power', off: next, later: l }, { quiet: true });
  const seen = off.length === 3 ? SEEN.all : off.length === 1 ? SEEN[off[0]] : null;
  const fact = (k, text, bad) => [h('dt', {}, k), h('dd', bad ? { class: 'bad' } : {}, text)];
  const group = (title, ids) => (ids.length ? [h('h3', {}, title), chips(ids)] : []);
  body.replaceChildren(
    h('h2', { tabindex: '-1' }, 'Switch a machine off'),
    h('p', {}, 'Turn off one node, then a second, and watch where the line is.'),
    h('div', { class: 'switches' }, model.nodes.map((n) => {
      const isOff = off.includes(n.id);
      return h('button', { class: 'switch', type: 'button', id: `sw-${n.id}`, 'aria-pressed': String(isOff), 'aria-label': `${n.id}, switched off`, on: () => set(isOff ? off.filter((x) => x !== n.id) : [...off, n.id], false) },
        h('span', {}, n.id, h('span', { class: 'note' }, ` ${nodeOf.get(n.id).name}`)), h('b', {}, isOff ? 'Off' : 'On'));
    })),
    h('dl', { class: 'facts' },
      ...fact('etcd copies', `${r.alive.length} of 3${r.quorum ? '' : ', needs 2'}`, !r.quorum),
      ...fact('Kubernetes API', r.quorum ? 'Working' : 'Down', !r.quorum),
      ...fact('Public sites', !r.web ? 'Down' : r.quorum ? 'Up' : 'May still answer', !r.web),
      ...fact('Status page', 'Up, on Cloudflare')),
    ...(off.length === 0 ? [h('p', { class: 'note', id: 'say' }, 'Everything is on.')] : []),
    ...(off.length && r.quorum ? [
      h('h3', {}, later ? 'After about five minutes' : 'Right away'),
      h('p', { id: 'say' }, later
        ? 'Kubernetes has given up on the missing node and started those pods on the other two, if they have enough memory. Look for the labelled parts that moved.'
        : 'Two of three etcd copies still agree, so the cluster keeps working. If the lost node held an address, another node takes it over. Pods with only one copy are down until Kubernetes is sure the node is gone.'),
      h('button', { class: 'btn', type: 'button', id: 'later', on: () => set(off, !later) }, later ? 'Back to the first minute' : 'Wait five minutes'),
      ...group(later ? 'Started again elsewhere' : 'Down for now', r.stop.filter((id) => !r.wait.includes(id))),
      ...group('Waiting for that node', r.wait),
      ...group('The standby takes over', r.promoted),
      ...group('Still running', r.keep),
      h('p', { class: 'note' }, 'Running is not always usable: an app whose database is down has to wait for it.')] : []),
    ...(off.length === 2 ? [h('p', { id: 'say' }, "One etcd copy can't make a majority, so the API stops. Pods on the last node keep running, but nothing can be repaired, moved or changed until a second node returns.")] : []),
    ...(off.length === 3 ? [h('p', { id: 'say' }, 'Nothing in the house works. The status page notices from outside and sends the alert.')] : []),
    ...(seen ? [h('div', { class: 'learn' }, h('strong', {}, 'This has happened'), seen[0], ' ', h('a', { href: model.repo + seen[1] }, 'Read the record'))] : []),
    h('p', { class: 'note' }, "This is a model of how the cluster is set up, not a live view. Real recoveries have been messier: twice, databases waited for a dead node."),
    doc('docs/incidents/2026-12-25-two-power-cuts-database-stall.md', 'What went wrong on 25 December'),
  );
  scene?.power(off, r.quorum, r.moved, animate && later);
}

// ---- moving between views, kept in the address so any view can be linked
function pick(id) {
  if (state.mode === 'power') return;
  const base = id.split('@')[0];
  if (partOf.has(base)) go({ mode: 'explore', id: base });
}
const toHash = (s) => (s.mode === 'build' ? `#step-${s.step}`
  : s.mode === 'explore' ? `#explore${s.id ? `-${s.id}` : ''}`
    : s.mode === 'request' ? `#request${s.flow ? `-${s.flow}` : ''}` : '#power');
function fromHash() {
  const [mode, rest] = [location.hash.slice(1).split('-')[0], location.hash.slice(1).split('-').slice(1).join('-')];
  if (mode === 'explore') return { mode, id: partOf.has(rest) ? rest : null };
  if (mode === 'request') return { mode, flow: model.flows.some((f) => f.id === rest) ? rest : null, hop: 0 };
  if (mode === 'power') return { mode };
  return { mode: 'build', step: Math.min(N, Math.max(1, parseInt(rest, 10) || 1)) };
}
function draw(prev, opts = {}) {
  clearTimeout(timer);
  const active = document.activeElement?.id;
  for (const b of document.querySelectorAll('.modes button')) b.setAttribute('aria-pressed', String(b.dataset.mode === state.mode));
  const same = prev && prev.mode === state.mode;
  if (state.mode === 'build') drawBuild(same && state.step === prev.step + 1);
  else if (state.mode === 'explore') drawExplore();
  else if (state.mode === 'request') {
    if (!same || prev.flow !== state.flow) model.flows.forEach((f) => { f.hops.lit = false; });
    drawFlow(same);
  } else {
    drawPower(same);
    if (!same) scene?.focusAll();
  }
  if (!opts.quiet) body.scrollTop = 0;
  // Redrawing removes the button that was pressed, so put the keyboard back where it was.
  const again = active && $(active);
  if (again && !again.disabled) again.focus({ preventScroll: true });
  else if (prev && document.activeElement === document.body) body.querySelector('h2')?.focus({ preventScroll: true });
}
function go(next, opts) {
  const prev = state;
  state = next;
  const hash = toHash(next);
  if (hash !== location.hash) history.pushState(null, '', hash);
  draw(prev, opts);
}
addEventListener('popstate', () => { const prev = state; state = fromHash(); draw(prev); });
for (const b of document.querySelectorAll('.modes button')) b.addEventListener('click', () => go(b.dataset.mode === 'build' ? { mode: 'build', step: 1 } : { mode: b.dataset.mode }));
for (const b of document.querySelectorAll('#view button')) b.addEventListener('click', () => (b.dataset.view === 'reset' ? scene.refocus() : scene.view(b.dataset.view)));
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|SELECT|PRE/.test(e.target.tagName)) return;
  if (e.key === 'ArrowRight') $('next')?.click();
  if (e.key === 'ArrowLeft') $('back')?.click();
});
state = fromHash();
draw(null);
