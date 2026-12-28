// The 3D scene: three machines, one floor per layer. No page text lives here.
import * as THREE from './vendor/three.module.js';
import { OrbitControls } from './vendor/OrbitControls.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';

export const COLORS = {
  machine: '#5b6168', os: '#cf5a2e', runtime: '#6f8096', control: '#2f6fe4',
  network: '#12998a', storage: '#dc9c00', platform: '#8a57cf', apps: '#e0484f', place: '#7a7467',
};
const FLOOR_Y = { machine: 0, os: 3.5, runtime: 3.75, control: 6.9, network: 10, storage: 13.1, platform: 16.2, apps: 19.3 };
const NODE_X = { 'k3s-1': -12, 'k3s-2': 0, 'k3s-3': 12 };
const COLS = 4, CW = 2.1, CD = 2, SLAB = { w: 9, d: 6.8 };

export function createScene(canvas, labelBox, model, onPick) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const darkMode = matchMedia('(prefers-color-scheme: dark)');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 1, 400);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: !calm.matches, dampingFactor: 0.12, minDistance: 8, maxDistance: 170, maxPolarAngle: 1.54 });

  const sky = new THREE.HemisphereLight('#ffffff', '#b9b09c', 1.7);
  const sun = new THREE.DirectionalLight('#fff4e0', 2.3);
  sun.position.set(-26, 44, 34);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -34, right: 42, top: 36, bottom: -30, near: 1, far: 130 });
  sun.shadow.normalBias = 0.06;
  scene.add(sky, sun);

  // ---- helpers
  const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.02, ...extra });
  const box = (w, h, d, r = 0.09) => new RoundedBoxGeometry(w, h, d, 3, r);
  function mesh(geo, material, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
  const geoBox = box(1.6, 0.9, 1.25), geoCyl = new THREE.CylinderGeometry(0.68, 0.68, 1.05, 32);

  // things: every clickable object, by id ("etcd@k3s-1" or a place id)
  const things = new Map();
  function addThing(id, data) {
    data.mats = [];
    data.group.traverse((o) => {
      if (!o.isMesh) return;
      o.userData.id = id;
      if (!data.mats.includes(o.material)) data.mats.push(o.material);
    });
    data.mats.forEach((m) => { m.userData.color = m.color.clone(); });
    Object.assign(data, { id, home: data.group.position.clone(), shown: false, dim: 0, drop: 0 });
    scene.add(data.group);
    things.set(id, data);
  }

  // ---- shapes for machines and places
  const shapes = {
    laptop(c) {
      const g = new THREE.Group(), body = mat(c), dark = mat('#23272b');
      g.add(mesh(box(3.4, 0.22, 2.3, 0.08), body, 0, 0.12, 0));
      g.add(mesh(box(2.9, 0.03, 1.1, 0.01), dark, 0, 0.25, -0.35));
      const lid = new THREE.Group();
      lid.add(mesh(box(3.4, 2.1, 0.13, 0.06), body, 0, 1.05, 0), mesh(box(3.05, 1.75, 0.03, 0.01), dark, 0, 1.06, 0.07));
      lid.position.set(0, 0.2, -1.1);
      lid.rotation.x = -0.24;
      g.add(lid);
      return g;
    },
    minipc(c) {
      const g = new THREE.Group(), body = mat(c), dark = mat('#23272b');
      g.add(mesh(box(3.3, 0.85, 3.1, 0.07), body, 0, 0.43, 0), mesh(box(3.05, 0.6, 0.05, 0.02), dark, 0, 0.43, 1.55));
      const led = mat('#e0484f', { emissive: '#e0484f', emissiveIntensity: 0.6 });
      g.add(mesh(new THREE.SphereGeometry(0.08, 12, 12), led, 1.3, 0.43, 1.6));
      return g;
    },
    router(c) {
      const g = new THREE.Group(), body = mat('#f0eee8'), dark = mat(c);
      g.add(mesh(box(3, 0.5, 1.8, 0.12), body, 0, 0.27, 0));
      for (const x of [-1.2, 1.2]) g.add(mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.7, 12), dark, x, 1.15, -0.75));
      for (let i = 0; i < 5; i++) g.add(mesh(new THREE.SphereGeometry(0.06, 10, 10), mat('#12998a'), -0.7 + i * 0.35, 0.36, 0.89));
      return g;
    },
    phone(c) {
      const g = new THREE.Group();
      g.add(mesh(box(1.15, 2.2, 0.16, 0.08), mat(c), 0, 1.15, 0), mesh(box(0.98, 1.85, 0.03, 0.01), mat('#23272b'), 0, 1.17, 0.08));
      g.rotation.x = -0.16;
      return g;
    },
    person(c) {
      const g = new THREE.Group(), m = mat(c);
      g.add(mesh(new THREE.CapsuleGeometry(0.62, 1.1, 8, 20), m, 0, 1.15, 0), mesh(new THREE.SphereGeometry(0.52, 24, 18), m, 0, 2.75, 0));
      return g;
    },
    cloud() {
      const g = new THREE.Group(), m = mat('#f4f2ec');
      for (const [x, y, z, r] of [[0, 0.5, 0, 1.45], [-1.6, 0, 0.1, 1.05], [1.6, 0.05, 0.1, 1.1], [0.8, -0.15, 0.6, 1], [-0.7, -0.15, 0.6, 1]]) {
        g.add(mesh(new THREE.SphereGeometry(r, 28, 20), m, x, y, z));
      }
      return g;
    },
    box(c) {
      const g = new THREE.Group();
      g.add(mesh(box(2.7, 1.8, 1.5, 0.14), mat(c)));
      for (let i = 0; i < 3; i++) g.add(mesh(box(1.9 - i * 0.4, 0.14, 0.05, 0.02), mat('#f4f2ec'), -0.1 - i * 0.2, 0.42 - i * 0.4, 0.76));
      return g;
    },
    ring(c) {
      const g = new THREE.Group();
      g.add(mesh(new THREE.TorusGeometry(0.85, 0.17, 16, 48), mat(c, { emissive: c, emissiveIntensity: 0.25 })));
      return g;
    },
  };
  const RING = { vip: COLORS.control, lbip: COLORS.network };

  // ---- ground
  const groundMat = mat('#fbfaf7', { roughness: 1 });
  const ground = mesh(box(40, 0.3, 24, 0.14), groundMat, 0, -0.16, 4.2);
  ground.castShadow = false;
  scene.add(ground);

  // ---- floors, machines, parts
  const steps = model.steps.length;
  const floors = [];
  const slots = {};
  for (const layer of model.layers) {
    const parts = model.parts.filter((p) => p.layer === layer.id && p.shape !== 'slab');
    const used = {};
    model.nodes.forEach((n) => { used[n.id] = new Set(); });
    const place = {};
    for (const p of [...parts].sort((a, b) => b.on.length - a.on.length)) {
      let i = 0;
      while (p.on.some((n) => used[n].has(i))) i++;
      p.on.forEach((n) => used[n].add(i));
      place[p.id] = i;
    }
    const max = Math.max(1, ...Object.values(used).map((s) => (s.size ? Math.max(...s) + 1 : 0)));
    slots[layer.id] = { place, used, cols: Math.min(COLS, max), rows: Math.ceil(max / COLS) };
    if (['machine', 'os', 'runtime'].includes(layer.id)) continue;
    for (const n of model.nodes) {
      const m = mat(COLORS[layer.id], { transparent: true, opacity: 0.22, depthWrite: false });
      const s = mesh(box(SLAB.w, 0.14, SLAB.d, 0.06), m, NODE_X[n.id], FLOOR_Y[layer.id] - 0.08, 0);
      s.castShadow = false;
      s.visible = false;
      s.renderOrder = -1;
      scene.add(s);
      floors.push({ mesh: s, layer, node: n.id, step: 99 });
    }
  }
  const slotPos = (layer, node, i) => {
    const { cols, rows } = slots[layer];
    return new THREE.Vector3(
      NODE_X[node] + ((i % COLS) - (Math.min(cols, COLS) - 1) / 2) * CW,
      FLOOR_Y[layer] + 0.5,
      ((Math.max(rows, 1) - 1) / 2 - Math.floor(i / COLS)) * CD,
    );
  };
  const stepFor = (p, n) => (p.cluster && n !== 'k3s-1' ? Math.max(p.step, model.joinstep) : p.step);

  for (const n of model.nodes) {
    const g = shapes[n.shape](COLORS.machine);
    g.scale.setScalar(n.shape === 'laptop' ? 1.3 : 1.7);
    g.position.set(NODE_X[n.id], 0, n.shape === 'laptop' ? 0.6 : 0);
    addThing(n.id, { group: g, name: n.id, layer: 'machine', node: n.id, step: 1, tall: n.shape === 'laptop' ? 0.9 : 1.1, big: true });
  }
  for (const p of model.parts) {
    for (const n of p.on) {
      const g = new THREE.Group();
      let tall = 0.75;
      if (p.shape === 'slab') {
        g.add(mesh(box(SLAB.w, 0.3, SLAB.d, 0.1), mat(COLORS.os)));
        g.position.set(NODE_X[n], FLOOR_Y.os, 0);
        tall = 0.3;
      } else {
        g.add(mesh(p.shape === 'cylinder' ? geoCyl : geoBox, mat(COLORS[p.layer])));
        g.position.copy(slotPos(p.layer, n, slots[p.layer].place[p.id]));
      }
      addThing(`${p.id}@${n}`, { group: g, name: p.name, layer: p.layer, node: n, part: p, step: stepFor(p, n), tall });
    }
  }
  for (const f of floors) {
    f.step = Math.min(99, ...[...things.values()].filter((t) => t.layer === f.layer.id && t.node === f.node).map((t) => t.step));
  }
  for (const p of model.places) {
    const g = shapes[p.shape](RING[p.id] || (p.id === 'github' ? '#3b4148' : p.id === 'statuspage' ? '#0b6e4f' : COLORS.place));
    g.position.set(...p.pos);
    const tall = { cloud: 2.2, person: 3.5, phone: 2.5, laptop: 2.6, router: 2.2, ring: 1.3, box: 1.2 }[p.shape];
    addThing(p.id, { group: g, name: p.name, layer: 'place', place: p, step: p.step, tall });
  }

  // ---- links, resolved from parts to the copies that really talk
  const copies = (id) => [...things.values()].filter((t) => t.id === id || (t.part && t.part.id === id));
  const links = [];
  for (const l of model.links) {
    const pairs = [];
    if (l.how === 'nodes') model.nodes.forEach((n) => pairs.push([l.from, n.id]));
    else {
      const a = copies(l.from), b = copies(l.to);
      if (l.how === 'mesh') a.forEach((x, i) => a.slice(i + 1).forEach((y) => pairs.push([x.id, y.id])));
      else if (l.how === 'any') pairs.push([a[0].id, (b.find((y) => y.node === a[0].node) || b[0]).id]);
      else if (l.how === 'all') a.forEach((x) => b.forEach((y) => pairs.push([x.id, y.id])));
      else a.forEach((x) => { const y = b.find((t) => t.node === x.node); if (y) pairs.push([x.id, y.id]); });
    }
    pairs.forEach(([a, b]) => links.push({ from: l.from, to: l.to, a, b, step: Math.max(l.step, things.get(a).step, things.get(b).step) }));
  }

  const wires = new THREE.Group();
  scene.add(wires);
  const beads = [];
  const beadGeo = new THREE.SphereGeometry(0.17, 14, 12);
  function curve(a, b) {
    const d = a.distanceTo(b), mid = a.clone().add(b).multiplyScalar(0.5);
    mid.z += 0.9 + d * 0.1;
    mid.y += Math.abs(a.y - b.y) < 1 ? 0.5 + d * 0.06 : 0;
    return new THREE.QuadraticBezierCurve3(a, mid, b);
  }
  function clearWires() {
    wires.traverse((o) => { if (o.isMesh) { if (o.geometry !== beadGeo) o.geometry.dispose(); o.material.dispose(); } });
    wires.clear();
    beads.length = 0;
  }
  function wire(aId, bId, color, opts = {}) {
    const a = things.get(aId), b = things.get(bId);
    const c = curve(a.home.clone(), b.home.clone());
    const tube = new THREE.Mesh(new THREE.TubeGeometry(c, 36, opts.r || 0.065, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: opts.opacity ?? 0.95 }));
    wires.add(tube);
    if (opts.bead && !calm.matches) {
      const m = new THREE.Mesh(beadGeo, new THREE.MeshBasicMaterial({ color }));
      wires.add(m);
      beads.push({ mesh: m, curve: c, phase: beads.length * 0.37 });
    }
    return c;
  }
  const linkColor = (l) => {
    const t = things.get(l.a).layer === 'place' ? things.get(l.b) : things.get(l.a);
    return COLORS[t.layer] || COLORS.place;
  };

  // ---- labels are HTML, so they stay sharp and readable
  const tags = [];
  function tag(text, cls, at, ok, prio) {
    const el = document.createElement('div');
    el.textContent = text;
    if (cls) el.className = cls;
    labelBox.append(el);
    tags.push({ el, at, ok, prio, w: 0, h: 0, vis: false });
  }
  const v = new THREE.Vector3();
  let wanted = new Set(), picked = null, floorOnly = null, showNames = true;
  for (const t of things.values()) {
    tag(t.name, t.big ? 'big' : '', () => v.copy(t.group.position).setY(t.group.position.y + (t.big ? -0.3 : t.tall)).setZ(t.group.position.z + (t.big ? 4.3 : 0)),
      () => t.shown && (t.big || wanted.has(t.id) || hovered === t.id), () => (hovered === t.id ? 9 : t.id === picked ? 8 : t.big ? 6 : wanted.has(t.id) ? 5 : 1));
    tags.at(-1).thing = t;
  }
  for (const f of floors.filter((x) => x.node === 'k3s-1')) {
    tag(f.layer.name, 'big', () => v.set(NODE_X['k3s-1'] - SLAB.w / 2 - 0.4, FLOOR_Y[f.layer.id] + 0.1, SLAB.d / 2), () => showNames && floors.some((x) => x.layer === f.layer && x.mesh.visible) && (!floorOnly || floorOnly === f.layer.id), () => 4);
    tags.at(-1).left = true;
  }
  function drawLabels() {
    const w = canvas.clientWidth, h = canvas.clientHeight, taken = [];
    const list = tags.map((t) => ({ t, on: t.ok() })).filter((x) => {
      if (!x.on && x.t.vis) { x.t.el.style.visibility = 'hidden'; x.t.vis = false; }
      return x.on;
    });
    for (const x of list) {
      x.t.at().project(camera);
      x.x = (v.x * 0.5 + 0.5) * w; x.y = (-v.y * 0.5 + 0.5) * h; x.z = v.z; x.p = x.t.prio();
      if (!x.t.w) { x.t.w = x.t.el.offsetWidth; x.t.h = x.t.el.offsetHeight; }
    }
    list.sort((a, b) => b.p - a.p || a.z - b.z);
    for (const x of list) {
      let left = x.x - (x.t.left ? x.t.w : x.t.w / 2);
      if (x.x > 0 && x.x < w && (x.t.left || x.p >= 5)) left = Math.min(Math.max(left, 4), w - x.t.w - 4);
      let show = false;
      for (const dy of x.t.left ? [0] : [0, x.t.h * 1.1 + 14, -x.t.h * 1.15]) {
        const top = x.y - x.t.h + dy;
        const r = [left - 2, top - 1, left + x.t.w + 2, top + x.t.h + 1];
        show = x.z < 1 && r[2] > 0 && r[0] < w && r[3] > 0 && r[1] < h && !taken.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
        if (!show) continue;
        taken.push(r);
        x.t.el.style.transform = `translate(${left.toFixed(1)}px,${top.toFixed(1)}px)`;
        break;
      }
      if (x.t.thing) x.t.el.classList.toggle('on', x.t.thing.id === picked || x.t.thing.id === hovered);
      if (show !== x.t.vis) { x.t.el.style.visibility = show ? 'visible' : 'hidden'; x.t.vis = show; }
    }
  }

  // ---- render only when something changes
  let queued = false, last = 0, busyUntil = 0, hovered = null, built = steps, fly = null, packet = null;
  const wake = (ms = 0) => {
    busyUntil = Math.max(busyUntil, performance.now() + ms);
    if (!queued) { queued = true; requestAnimationFrame(frame); }
  };
  const ease = (t) => 1 - (1 - t) ** 3;
  function frame(now) {
    queued = false;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    let more = now < busyUntil && !document.hidden;
    if (fly) {
      const t = Math.min(1, (now - fly.t0) / fly.ms), e = ease(t);
      camera.position.lerpVectors(fly.p0, fly.p1, e);
      controls.target.lerpVectors(fly.q0, fly.q1, e);
      if (t === 1) fly = null; else more = true;
    }
    for (const t of things.values()) {
      if (!t.shown) continue;
      if (t.drop > 0) { t.drop = Math.max(0, t.drop - dt * 1.7); more = true; }
      t.group.position.copy(t.home);
      t.group.position.y += (1 - ease(1 - t.drop)) * 5;
      if (t.slide) {
        t.slide.t = Math.min(1, t.slide.t + dt / 1.1);
        t.group.position.lerpVectors(t.slide.from, t.home, ease(t.slide.t));
        t.group.position.y += Math.sin(t.slide.t * Math.PI) * 2;
        if (t.slide.t === 1) t.slide = null; else more = true;
      }
    }
    for (const b of beads) b.mesh.position.copy(b.curve.getPoint((now / 2600 + b.phase) % 1));
    if (packet) {
      const t = Math.min(1, (now - packet.t0) / packet.ms);
      packet.mesh.position.copy(packet.curve.getPoint(ease(t)));
      if (t < 1) more = true;
    }
    if (controls.update()) more = true;
    renderer.render(scene, camera);
    drawLabels();
    if (more && !queued) { queued = true; requestAnimationFrame(frame); }
  }
  controls.addEventListener('change', () => wake());
  controls.addEventListener('start', () => { fly = null; });
  document.addEventListener('visibilitychange', () => wake());

  // ---- looks
  function paint() {
    for (const t of things.values()) {
      t.group.visible = t.shown;
      for (const m of t.mats) {
        const op = t.dead ? 0.22 : t.dim ? 0.13 : 1;
        m.transparent = op < 1;
        m.opacity = op;
        m.depthWrite = op === 1;
        m.needsUpdate = true;
        m.color.copy(m.userData.color);
        if (t.dead) m.color.set('#77736a');
        if (t.sick) m.color.set('#b3261e');
      }
      t.group.traverse((o) => { if (o.isMesh) o.castShadow = !t.dim && !t.dead; });
    }
    for (const f of floors) f.mesh.material.opacity = f.dead ? 0.06 : floorOnly && floorOnly !== f.layer.id ? 0.05 : 0.22;
    wake();
  }
  const theme = () => {
    const d = darkMode.matches;
    groundMat.color.set(d ? '#30342f' : '#fbfaf7');
    sky.intensity = d ? 1.9 : 2.1;
    sun.intensity = d ? 2.6 : 2.4;
    wake();
  };
  darkMode.addEventListener('change', theme);

  // ---- camera
  let lastFocus = null;
  function focus(ids, opts = {}) {
    const pts = [];
    for (const id of ids) {
      const t = things.get(id);
      if (!t) continue;
      const s = t.part && t.part.shape === 'slab' ? [SLAB.w / 2, 0.3, SLAB.d / 2] : [1.9, 1.7, 1.2];
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) pts.push(t.home.clone().add(new THREE.Vector3(x * s[0], y * s[1] + 0.4, z * s[2])));
    }
    if (!pts.length) return;
    // Leave room on the left for the floor names.
    if (showNames && ids.includes('k3s-1')) for (const f of floors) if (f.node === 'k3s-1' && f.mesh.visible) pts.push(new THREE.Vector3(NODE_X['k3s-1'] - SLAB.w / 2 - 6.5, FLOOR_Y[f.layer.id], SLAB.d / 2));
    lastFocus = [ids, opts];
    const b = new THREE.Box3().setFromPoints(pts), center = b.getCenter(new THREE.Vector3());
    const az = opts.az ?? 0.3, el = opts.el ?? 0.34;
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const right = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)), up = dir.clone().cross(right);
    const ty = Math.tan((camera.fov * Math.PI) / 360), tx = ty * camera.aspect;
    let dist = 16;
    for (let pass = 0; pass < 4; pass++) {
      dist = 16;
      for (const p of pts) {
        const q = p.clone().sub(center);
        dist = Math.max(dist, Math.max(Math.abs(q.dot(right)) / tx, Math.abs(q.dot(up)) / ty) * 1.05 + q.dot(dir));
      }
      dist = Math.min(dist, 165);
      const e = [Infinity, -Infinity, Infinity, -Infinity];
      for (const p of pts) {
        const q = p.clone().sub(center), z = dist - q.dot(dir), x = q.dot(right) / z, y = q.dot(up) / z;
        e[0] = Math.min(e[0], x); e[1] = Math.max(e[1], x); e[2] = Math.min(e[2], y); e[3] = Math.max(e[3], y);
      }
      center.addScaledVector(right, ((e[0] + e[1]) / 2) * dist).addScaledVector(up, ((e[2] + e[3]) / 2) * dist);
    }
    const p1 = center.clone().addScaledVector(dir, dist);
    if (calm.matches || opts.jump) {
      fly = null;
      camera.position.copy(p1);
      controls.target.copy(center);
    } else fly = { p0: camera.position.clone(), p1, q0: controls.target.clone(), q1: center, t0: performance.now(), ms: 900 };
    wake();
  }
  function nudge(kind) {
    fly = null;
    const off = camera.position.clone().sub(controls.target);
    if (kind === 'in' || kind === 'out') off.multiplyScalar(kind === 'in' ? 0.8 : 1.25).clampLength(controls.minDistance, controls.maxDistance);
    else off.applyAxisAngle(new THREE.Vector3(0, 1, 0), kind === 'left' ? -0.35 : 0.35);
    camera.position.copy(controls.target).add(off);
    wake();
  }

  // ---- picking
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  function hit(e) {
    const r = canvas.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const found = ray.intersectObjects([...things.values()].filter((t) => t.shown && !t.dim).map((t) => t.group), true)[0];
    return found ? found.object.userData.id : null;
  }
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const id = hit(e);
    if (id) onPick(id);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    const id = hit(e);
    if (id !== hovered) { hovered = id; canvas.style.cursor = id ? 'pointer' : ''; wake(); }
  });
  canvas.addEventListener('pointerleave', () => { hovered = null; wake(); });

  new ResizeObserver(() => {
    const w = canvas.parentElement.clientWidth, h = canvas.parentElement.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (lastFocus) focus(lastFocus[0], { ...lastFocus[1], jump: true });
    wake();
  }).observe(canvas.parentElement);
  theme();

  // ---- what the page can ask for
  const HOME = { vip: 'k3s-1', lbip: 'k3s-1' };
  function setBuilt(step, animate) {
    built = step;
    for (const t of things.values()) {
      const was = t.shown;
      t.shown = t.step <= step;
      t.drop = animate && t.shown && !was && !calm.matches && t.layer !== 'place' ? 1 + Math.random() * 0.35 : 0;
    }
    for (const f of floors) f.mesh.visible = f.step <= step;
  }
  function reset() {
    clearWires();
    packet = null;
    picked = null;
    floorOnly = null;
    showNames = true;
    wanted = new Set();
    for (const t of things.values()) {
      Object.assign(t, { dim: 0, dead: false, sick: false, slide: null });
      if (t.orig) t.home.copy(t.orig);
    }
    for (const f of floors) f.dead = false;
    holder('vip', HOME.vip);
    holder('lbip', HOME.lbip);
  }
  function holder(id, node) {
    const t = things.get(id);
    t.home.x = NODE_X[node];
    t.home.z = SLAB.d / 2 + 2.6;
  }

  return {
    links, things, wake,
    view: nudge,
    refocus: () => lastFocus && focus(...lastFocus),
    // Build mode: everything up to a step, with that step's own parts lit up.
    step(n, animate) {
      reset();
      setBuilt(n, animate);
      const now = links.filter((l) => l.step === n);
      const fresh = [...things.values()].filter((t) => t.step === n).map((t) => t.id);
      const near = new Set([...fresh, ...now.flatMap((l) => [l.a, l.b])]);
      wanted = near;
      showNames = n > 2;
      if (n > 1) for (const t of things.values()) if (!near.has(t.id) && t.layer !== 'machine' && t.layer !== 'os') t.dim = 1;
      const busy = now.length > 24;
      now.forEach((l) => wire(l.a, l.b, linkColor(l), { bead: !busy, opacity: busy ? 0.55 : 0.95, r: busy ? 0.045 : 0.065 }));
      paint();
      const hosts = new Set([...near].map((id) => things.get(id).node).filter(Boolean));
      focus([...near, ...(n < 10 ? hosts : ['k3s-1'])]);
      wake(now.length ? 20000 : 0);
    },
    explore(id, floor) {
      reset();
      setBuilt(steps);
      holder('vip', 'k3s-3');
      let ids = [...things.keys()];
      if (floor) {
        floorOnly = floor;
        ids = [...things.values()].filter((t) => t.layer === floor || (floor === 'machine' && t.id === 'router')).map((t) => t.id);
        wanted = new Set(ids);
        for (const t of things.values()) t.dim = wanted.has(t.id) ? 0 : 1;
      } else if (id) {
        const mine = copies(id).map((t) => t.id);
        const on = links.filter((l) => mine.includes(l.a) || mine.includes(l.b));
        wanted = new Set([...mine, ...on.flatMap((l) => [l.a, l.b])]);
        showNames = wanted.size > 3;
        for (const t of things.values()) t.dim = wanted.has(t.id) || t.layer === 'machine' ? 0 : 1;
        picked = mine[0];
        on.forEach((l) => wire(l.a, l.b, linkColor(l), { bead: on.length < 45 }));
        ids = [...wanted];
        wake(on.length ? 20000 : 0);
      } else {
        wanted = new Set(model.places.map((p) => p.id));
        links.filter((l) => l.a.split('@')[0] === l.b.split('@')[0]).forEach((l) => wire(l.a, l.b, linkColor(l), { opacity: 0.55, r: 0.045 }));
      }
      paint();
      focus(ids);
    },
    // Request mode: light the path, then move one packet along it.
    flow(hops, i, animate) {
      const first = !hops.lit;
      reset();
      setBuilt(steps);
      if (hops.some((h) => h.at === 'vip')) holder('vip', 'k3s-3');
      const ids = hops.map((h) => h.at);
      wanted = new Set(ids.slice(0, i + 1));
      picked = ids[i];
      const all = new Set(ids);
      for (const t of things.values()) t.dim = all.has(t.id) || t.layer === 'machine' ? 0 : 1;
      for (let k = 1; k < ids.length; k++) wire(ids[k - 1], ids[k], k <= i ? '#e0484f' : COLORS.place, { opacity: k <= i ? 0.95 : 0.35, r: k <= i ? 0.09 : 0.05 });
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.38, 24, 18), new THREE.MeshBasicMaterial({ color: '#e0484f' }));
      wires.add(m);
      const a = things.get(ids[Math.max(0, i - 1)]).home, b = things.get(ids[i]).home;
      packet = { mesh: m, curve: curve(a.clone(), b.clone()), t0: performance.now(), ms: i && animate && !calm.matches ? 1100 : 1 };
      paint();
      if (first) focus(ids);
      hops.lit = true;
      wake(1300);
    },
    // Power mode. moved: part copies that start on another node.
    power(off, quorum, moved, animate) {
      reset();
      setBuilt(steps);
      wanted = new Set(['vip', 'lbip', 'statuspage', 'telegram', 'cloudflare']);
      const alive = model.nodes.map((n) => n.id).filter((n) => !off.includes(n));
      for (const t of things.values()) {
        if (t.node && off.includes(t.node)) t.dead = true;
        else if (!quorum && t.layer === 'control') t.sick = true;
      }
      for (const f of floors) f.dead = off.includes(f.node);
      if (quorum) {
        holder('vip', alive.includes('k3s-3') ? 'k3s-3' : alive[0]);
      } else things.get('vip').dead = true;
      if (alive.length) holder('lbip', alive[0]); else things.get('lbip').dead = true;
      if (!alive.length) for (const id of ['router', 'mac', 'devices']) things.get(id).dead = id === 'router';
      const used = {};
      for (const { id, to } of moved) {
        const t = things.get(id), key = `${t.layer} ${to}`;
        used[key] ||= new Set(slots[t.layer].used[to]);
        let i = 0;
        while (used[key].has(i)) i++;
        used[key].add(i);
        t.orig ||= t.home.clone();
        const from = t.home.clone();
        t.home.copy(slotPos(t.layer, to, i));
        t.dead = false;
        wanted.add(id);
        if (animate && !calm.matches) t.slide = { from, t: 0 };
      }
      paint();
    },
    focusAll: () => focus([...things.keys()]),
    colorOf: (id) => { const t = copies(id)[0]; return RING[id] || COLORS[t ? t.layer : 'place'] || COLORS.place; },
  };
}
