/* The home page's holograms. Every one reacts to where the pointer is, and plays
   by itself when nobody is touching it. They share one WebGL renderer (holo.js). */
import { createHolo, THREE, still } from './holo.js';
import { makeLaptop, makeHand } from './models.js';
import { POSES, mix } from './hand.js';

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (t) => t * t * (3 - 2 * t);
const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

/* light under the pointer, on every tile */
for (const t of document.querySelectorAll('.holo-tile, .t-code')) {
  t.addEventListener('pointermove', (e) => {
    const r = t.getBoundingClientRect();
    t.style.setProperty('--mx', `${(e.clientX - r.left).toFixed(0)}px`);
    t.style.setProperty('--my', `${(e.clientY - r.top).toFixed(0)}px`);
  }, { passive: true });
}

/* p.x and p.y run from -1 to 1 across the canvas; p.on is 1 while a pointer is there */
function stage(name, opts, build) {
  const canvas = document.querySelector(`canvas[data-holo="${name}"]`);
  if (!canvas) return;
  const host = canvas.closest('.tile, .job');
  const holo = createHolo(canvas, { shared: true, draggable: false, ring: 0, ...opts });
  const read = host.querySelector('.read'), p = { x: 0, y: 0, tx: 0, ty: 0, on: 0, over: false };
  const small = matchMedia('(max-width: 900px)');
  const place = () => holo.place(...((small.matches && opts.placeSmall) || opts.place || [0, 0]));
  small.addEventListener('change', place); place();
  const say = (s) => { if (read && read.textContent !== s) read.textContent = s; };
  const move = (e) => {
    const r = canvas.getBoundingClientRect();
    p.tx = ((e.clientX - r.left) / r.width) * 2 - 1; p.ty = 1 - ((e.clientY - r.top) / r.height) * 2; p.over = true;
  };
  host.addEventListener('pointermove', move, { passive: true });
  host.addEventListener('pointerdown', move, { passive: true });
  for (const n of ['pointerleave', 'pointercancel']) host.addEventListener(n, () => { p.over = false; });
  const update = build({ holo, host, canvas, say });
  holo.frame((dt, t) => {
    const k = still ? 1 : 1 - Math.exp(-dt * 8);
    if (!p.over && !still) { p.tx = Math.sin(t * 0.55) * 0.55; p.ty = Math.sin(t * 0.83) * 0.4; }
    p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k; p.on += ((p.over ? 1 : 0) - p.on) * k;
    update(dt, t, p, k);
  });
}
// where the pointer lands on a level floor
const near = new THREE.Vector3();
function onFloor(holo, p, y, out) {
  near.set(p.x, p.y, 0.5).unproject(holo.camera).sub(holo.camera.position);
  return out.copy(holo.camera.position).addScaledVector(near, (y - holo.camera.position.y) / near.y);
}
// a line whose points are rewritten every frame
function wire(holo, n, opacity) {
  const l = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), holo.lineMat(opacity));
  l.frustumCulled = false;
  holo.root.add(l);
  return (fn) => { const q = l.geometry.attributes.position; for (let i = 0; i < n; i++) q.setXYZ(i, ...fn(i / (n - 1), i)); q.needsUpdate = true; };
}

const SETUPS = [
  // ---------- Sentinel: reach for the laptop and the alarm goes off ----------
  () => stage('sentinel', { color: '#30d158', camera: [0, 3.4, 13.5], look: [0, 0.25, 0], ring: 2.8, ringY: -1.3, place: [0.06, 0.14], placeSmall: [0, 0.2], close: 0.8 }, ({ holo, host, say }) => {
    const { laptop, cone, lid } = makeLaptop(holo);
    holo.root.add(laptop);
    laptop.rotation.y = -0.3;
    const mid = new THREE.Vector3();
    let alarm = 0, state = '', shove = 0;
    return (dt, t, p, k) => {
      holo.root.getWorldPosition(mid).setY(0.2).project(holo.camera);
      const reach = Math.hypot((p.x - mid.x) * 1.1, p.y - mid.y);
      // on its own it stays armed, with a grab every so often
      const grabbed = p.over ? reach < 0.52 : !still && t % 9 > 7;
      alarm = grabbed ? 1 : Math.max(0, alarm - dt * 1.1);
      const now = alarm > 0 ? 'alarm' : 'armed';
      if (now !== state) {
        state = now;
        holo.setColor(now === 'alarm' ? '#ff453a' : '#30d158');
        host.style.setProperty('--accent', now === 'alarm' ? '#ff453a' : '#30d158');
        host.classList.toggle('is-alarm', now === 'alarm');
      }
      say(state === 'alarm' ? 'Alarm! Laptop moved' : p.over ? 'Armed. Try to grab it' : 'Armed');
      const pull = grabbed ? (p.x - mid.x) * 0.9 : 0;
      shove += (pull - shove) * k;
      laptop.position.set(shove + (alarm && !still ? Math.sin(t * 44) * 0.015 : 0), -0.8 + (still ? 0 : Math.sin(t * 1.2) * 0.04) + (grabbed ? 0.12 : 0), 0);
      laptop.rotation.set(0, -0.3 + p.x * 0.35, shove * -0.08);
      lid(1);
      cone.rotation.set(-p.y * 0.35, (p.x - mid.x) * 0.7, 0); // the webcam watches the pointer
    };
  }),

  // ---------- Gesture Control: left and right opens the pinch ----------
  () => stage('gesture', { color: '#5a9bff', camera: [0, 0.3, 11.5], look: [0, 0, 0], place: [0.24, 0.02], placeSmall: [0.23, 0.05] }, ({ holo, host, say }) => {
    const hand = makeHand(holo, -1);
    let level = 0.5;
    return (dt, t, p, k) => {
      level += (clamp((p.x + 0.75) / 1.5) - level) * k;
      hand.update(mix(POSES.pinchOpen, POSES.palm, level), [4, 8], k);
      hand.g.position.y = still ? 0 : Math.sin(t * 1.3) * 0.05;
      hand.g.rotation.set(-0.08 - p.y * 0.35, -0.25 + p.x * 0.4, 0);
      host.style.setProperty('--level', level.toFixed(3));
      say(`Volume ${Math.round(level * 100)}%`);
    };
  }),

  // ---------- Morbius: it drives to the pointer and sweeps what it crosses ----------
  () => stage('morbius', { color: '#ffd23a', camera: [0, 5.6, 6.6], look: [0, -0.35, 0], place: [0.23, 0.03], placeSmall: [0.22, 0.17] }, ({ holo, say }) => {
    const { root, part, lines } = holo, C = 6, R = 5, S = 0.72, Y = -0.6;
    const cells = [], quad = new THREE.PlaneGeometry(S * 0.88, S * 0.88);
    quad.rotateX(-Math.PI / 2);
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const m = new THREE.Mesh(quad, new THREE.MeshBasicMaterial({ color: '#ffd23a', transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.position.set((c - (C - 1) / 2) * S, Y, (r - (R - 1) / 2) * S);
      m.userData.dirt = 1;
      root.add(m); cells.push(m);
    }
    const bot = new THREE.Group();
    const body = part(box(0.62, 0.2, 0.74)); body.position.y = 0.2;
    const vac = part(box(0.42, 0.24, 0.32)); vac.position.set(0, 0.42, 0.14);
    const bar = part(box(0.78, 0.12, 0.07)); bar.position.set(0, 0.16, -0.46);
    bot.add(body, vac, bar);
    const wheels = [-1, 1].map((s) => { const w = part(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 18)); w.rotation.z = Math.PI / 2; w.position.set(s * 0.37, 0.16, 0.12); bot.add(w); return w; });
    const brushes = [-1, 1].map((s) => { const b = lines([[-0.17, 0, 0], [0.17, 0, 0], [0, 0, -0.17], [0, 0, 0.17]]); b.position.set(s * 0.24, 0.04, -0.3); bot.add(b); return b; });
    bot.position.y = Y; bot.scale.setScalar(1.25);
    root.add(bot);
    const goal = new THREE.Vector3(), W = (C - 1) / 2 * S, D = (R - 1) / 2 * S;
    let col = 0, way = 1, done = 0;
    return (dt, t, p, k) => {
      if (p.over) onFloor(holo, p, Y, goal);
      else { // its real habit: one column at a time
        goal.set((col - (C - 1) / 2) * S, Y, -way * D);
        if (Math.hypot(goal.x - bot.position.x, goal.z - bot.position.z) < 0.12) { way = -way; col = (col + 1) % C; }
      }
      goal.x = clamp(goal.x, -W, W); goal.z = clamp(goal.z, -D, D);
      const dx = goal.x - bot.position.x, dz = goal.z - bot.position.z, far = Math.hypot(dx, dz);
      if (far > 0.04 && !still) {
        const want = Math.atan2(-dx, -dz);
        bot.rotation.y += Math.atan2(Math.sin(want - bot.rotation.y), Math.cos(want - bot.rotation.y)) * Math.min(1, dt * 9);
        const step = Math.min(far, dt * (p.over ? 3.4 : 1.9));
        bot.position.x += dx / far * step; bot.position.z += dz / far * step;
        wheels.forEach((w) => { w.rotation.x -= step / 0.16; });
      }
      brushes.forEach((b, i) => { b.rotation.y += dt * (i ? -9 : 9); });
      let clean = 0;
      for (const m of cells) {
        const d = Math.hypot(m.position.x - bot.position.x, m.position.z - bot.position.z);
        if (d < S * 0.72) m.userData.dirt = 0; else m.userData.dirt = Math.min(1, m.userData.dirt + dt / 14);
        if (m.userData.dirt < 0.99) clean++;
        m.material.opacity += ((0.045 + 0.42 * (1 - m.userData.dirt) ** 1.5) - m.material.opacity) * k;
      }
      done += (clean / cells.length * 100 - done) * k;
      say(`Swept ${Math.round(done)}%`);
    };
  }),

  // ---------- Line follower: the pointer bends the line ----------
  () => stage('line', { color: '#ff8a3c', camera: [0, 3.5, 5.6], look: [0, 0.05, 0], place: [0.16, 0.02], placeSmall: [0, 0.16], close: 1.25 }, ({ holo }) => {
    const { root, part, lines } = holo, L = 5.2, N = 90;
    const bend = { x: 0, z: 0 }, at = new THREE.Vector3();
    const z = (x) => bend.z * Math.exp(-(((x - bend.x) / 1.15) ** 2)) + Math.sin(x * 0.9) * 0.22;
    const strip = new THREE.BufferGeometry(), pos = new Float32Array(N * 6), idx = [];
    strip.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    strip.setIndex(idx);
    const tape = new THREE.Mesh(strip, new THREE.MeshBasicMaterial({ color: '#ff8a3c', transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    tape.frustumCulled = false;
    root.add(tape);
    const car = new THREE.Group();
    const body = part(box(1.05, 0.12, 0.6)); body.position.y = 0.24;
    const board = part(box(0.46, 0.08, 0.36)); board.position.set(-0.08, 0.38, 0);
    const nose = part(box(0.1, 0.26, 0.16)); nose.position.set(0.56, 0.18, 0);
    car.add(body, board, nose, lines([[0.56, 0.05, 0], [0.56, -0.12, 0]]));
    for (const [x, s] of [[-0.3, -1], [-0.3, 1], [0.28, -1], [0.28, 1]]) { const w = part(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 18)); w.rotation.x = Math.PI / 2; w.position.set(x, 0.17, s * 0.36); car.add(w); }
    root.add(car);
    let x = -2;
    return (dt, t, p, k) => {
      onFloor(holo, p, 0, at);
      bend.x += (clamp(at.x, -L, L) - bend.x) * k * 0.6; bend.z += (clamp(at.z, -1.5, 1.5) - bend.z) * k * 0.6;
      for (let i = 0; i < N; i++) {
        const u = -L + (i / (N - 1)) * L * 2, c = z(u), s = (z(u + 0.02) - c) / 0.02, w = 0.075 / Math.hypot(1, s);
        pos.set([u + s * w, 0, c - w, u - s * w, 0, c + w], i * 6);
      }
      strip.attributes.position.needsUpdate = true;
      const slope = (z(x + 0.05) - z(x)) / 0.05;
      if (!still) x += dt * 1.25 / Math.hypot(1, slope);
      if (x > L) x = -L;
      car.position.set(x, 0.03, z(x));
      car.rotation.y = -Math.atan(slope);
    };
  }),

  // ---------- Formula Electric: bits go in over I2C, four voltages come out ----------
  () => stage('chip', { color: '#ff8a3c', camera: [0, 3, 9.6], look: [0, 0, 0], close: 0.86 }, ({ holo, host }) => {
    const { root, part, lines } = holo;
    const chip = new THREE.Group();
    chip.add(part(box(1.7, 0.36, 1.9)));
    const dot = part(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 20)); dot.position.set(-0.6, 0.2, 0.7); chip.add(dot);
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
      const pin = part(box(0.42, 0.06, 0.16)); pin.position.set(s * 1.05, -0.12, (i - 2) * 0.36); chip.add(pin);
    }
    root.add(chip, lines([[-0.55, 0.19, 0.3], [0.55, 0.19, 0.3], [0.55, 0.19, 0.3], [0.55, 0.19, -0.5]], holo.lineMat(0.25)));
    const data = [0, 1].map(() => wire(holo, 260, 0.9)), out = [0, 1, 2, 3].map(() => wire(holo, 220, 0.9));
    return (dt, t, p) => {
      const on = ease(progress(host));
      root.rotation.set(0.12 - p.y * 0.18, -0.25 + p.x * 0.35, 0);
      chip.position.y = (1 - on) * 1.6; chip.rotation.y = (1 - on) * 2;
      data.forEach((set, n) => set((u) => {
        const x = -3.6 + u * 2.35 * on, b = (x - t * 1.1) * 4.2, hi = n ? Math.floor(b * 2) % 2 !== 0 : hash(Math.floor(b)) > 0.5;
        return [x, -0.1 + (hi ? 0.2 : 0), n ? 0.42 : -0.1];
      }));
      out.forEach((set, n) => set((u) => {
        const x = 1.25 + u * 2.4 * on, levels = 3 + Math.round((p.x + 1) * 5);
        const v = Math.sin((x - t * (0.5 + n * 0.12)) * (2.2 + n * 0.5) + n * 1.7);
        return [x, -0.1 + Math.round(v * levels) / levels * (0.2 + (p.y + 1) * 0.14), (n - 1.5) * 0.62];
      }));
    };
  }),

  // ---------- bizZone: a page being put together; blocks rise under the pointer ----------
  () => stage('web', { color: '#5a9bff', camera: [0, 0.6, 10], look: [0, 0, 0], close: 0.8 }, ({ holo, host }) => {
    const { root, part, lines } = holo;
    const frame = part(box(4.6, 3.1, 0.06)); root.add(frame);
    root.add(lines([[-2.3, 1.2, 0.04], [2.3, 1.2, 0.04], [-0.9, 1.32, 0.04], [1.9, 1.32, 0.04]], holo.lineMat(0.5)));
    for (let i = 0; i < 3; i++) { const d = part(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 14)); d.rotation.x = Math.PI / 2; d.position.set(-2.08 + i * 0.17, 1.38, 0.05); root.add(d); }
    // x, y, width, height of each piece of the page
    const B = [[-1.45, 0.92, 1.3, 0.26], [1.35, 0.92, 1.4, 0.26], [-0.62, 0.12, 2.96, 1.06], [1.5, 0.12, 1.1, 1.06], [-1.44, -0.92, 1.3, 0.74], [0, -0.92, 1.3, 0.74], [1.44, -0.92, 1.3, 0.74]]
      .map(([x, y, w, h], i) => { const g = part(box(w, h, 0.09)); root.add(g); return { g, x, y, w, h, up: 0, i, from: [(hash(i + 1) - 0.5) * 7, (hash(i + 9) - 0.5) * 5, 2 + hash(i + 4) * 2] }; });
    const v = new THREE.Vector3(), c = new THREE.Vector3();
    return (dt, t, p, k) => {
      root.rotation.set(-p.y * 0.22 - 0.05, -0.38 + p.x * 0.4, 0);
      root.position.y = still ? 0 : Math.sin(t) * 0.05;
      root.updateMatrixWorld();
      // pointer position on the page itself
      v.set(p.x, p.y, 0.5).unproject(holo.camera); root.worldToLocal(v); root.worldToLocal(c.copy(holo.camera.position)); v.sub(c);
      const hx = c.x - v.x * c.z / v.z, hy = c.y - v.y * c.z / v.z, on = progress(host);
      for (const b of B) {
        const over = Math.abs(hx - b.x) < b.w / 2 && Math.abs(hy - b.y) < b.h / 2;
        b.up += ((over ? 1 : 0) - b.up) * k * 0.9;
        const e = ease(clamp(on * 1.7 - b.i * 0.1));
        b.g.position.set(b.x + b.from[0] * (1 - e), b.y + b.from[1] * (1 - e), 0.1 + b.up * 0.55 + b.from[2] * (1 - e));
        b.g.rotation.set((1 - e) * b.from[1] * 0.4, (1 - e) * b.from[0] * 0.4, 0);
      }
    };
  }),

  // ---------- Camp: a tent, a fire, twelve campers and two counsellors ----------
  () => stage('camp', { color: '#35dd8f', camera: [0, 3.6, 10.5], look: [0, 0.3, 0], close: 0.82 }, ({ holo, host }) => {
    const { root, part } = holo, Y = -0.9;
    const tri = new THREE.Shape([[-1, 0], [1, 0], [0, 1.35]].map(([a, b]) => new THREE.Vector2(a, b)));
    const tent = part(new THREE.ExtrudeGeometry(tri, { depth: 1.8, bevelEnabled: false }));
    tent.position.set(-1.9, Y, -2.4); tent.rotation.y = 0.5; root.add(tent);
    for (const [x, z, s] of [[1.9, -2, 1.25], [2.75, -1.1, 0.9], [0.7, -2.7, 1]]) for (let i = 0; i < 3; i++) {
      const c = part(new THREE.ConeGeometry((0.62 - i * 0.14) * s, 0.8 * s, 7)); c.position.set(x, Y + (0.5 + i * 0.48) * s, z); root.add(c);
    }
    const fire = [0, 1, 2].map((i) => { const f = part(new THREE.ConeGeometry(0.2 - i * 0.04, 0.6 + i * 0.12, 5)); f.position.set((i - 1) * 0.13, Y + 0.3, 0.5); root.add(f); return f; });
    const warm = new THREE.MeshBasicMaterial({ color: '#ffc46b' }), kid = new THREE.SphereGeometry(0.1, 16, 12);
    const people = Array.from({ length: 14 }, (_, i) => {
      const grown = i % 7 === 0, a = (i / 14) * Math.PI * 2 + 0.3, g = new THREE.Group();
      const bod = part(new THREE.CylinderGeometry(0.06, 0.13, grown ? 0.5 : 0.3, 10)); bod.position.y = grown ? 0.25 : 0.15;
      const head = new THREE.Mesh(kid, warm); head.position.y = grown ? 0.62 : 0.41; head.scale.setScalar(grown ? 1.15 : 0.9);
      g.add(bod, head); root.add(g);
      return { g, a, hop: 0, out: 3 + hash(i) * 3 };
    });
    const at = new THREE.Vector3(), w = new THREE.Vector3();
    return (dt, t, p, k) => {
      const on = ease(progress(host));
      root.rotation.y = p.x * 0.3;
      root.updateMatrixWorld();
      onFloor(holo, p, Y, at);
      fire.forEach((f, i) => { f.scale.y = still ? 1 : 1 + Math.sin(t * (7 + i * 2) + i) * 0.18; });
      for (const c of people) {
        const r = 1.35 + c.out * (1 - on), a = c.a + (1 - on) * 1.4;
        c.g.position.set(Math.cos(a) * r * 1.25, Y, 0.5 + Math.sin(a) * r * 0.8);
        c.g.getWorldPosition(w);
        // whoever you point at jumps
        const hit = p.over && Math.hypot(w.x - at.x, w.z - at.z) < 0.55;
        c.hop += ((hit ? 1 : 0) - c.hop) * k;
        c.g.position.y = Y + c.hop * 0.28 * Math.abs(Math.sin(t * 7 + c.a));
      }
    };
  }),

  // ---------- MTE 100: the shaft guide from his drawing, sketch on the left, solid on the right ----------
  () => stage('shaft', { color: '#9fd0ff', camera: [0, 0, 15], look: [0, 0, 0], place: [0.17, 0.02], placeSmall: [0, 0.17], close: 0.92 }, ({ holo, host, canvas, say }) => {
    const s = new THREE.Shape(), K = 0.42, tip = Math.asin(2 / Math.sqrt(40)) + Math.atan2(2, 6);
    s.moveTo(0, 0); s.lineTo(12, 0); s.lineTo(12, 3.5); s.lineTo(11, 4.5); s.lineTo(8.5, 4.5);
    s.absarc(8.5, 5, 0.5, -Math.PI / 2, -Math.PI, true);
    s.lineTo(8, 6); s.absarc(6, 6, 2, 0, Math.PI / 2 + tip, false); s.lineTo(0, 4); s.closePath();
    for (const [x, y, r] of [[6, 6, 1], [2, 2, 0.5], [10, 2, 0.5]]) { const h = new THREE.Path(); h.absarc(x, y, r, 0, Math.PI * 2, true); s.holes.push(h); }
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: false, curveSegments: 40 });
    geo.translate(-6, -4, -0.25); geo.scale(K, K, K);
    const fill = holo.fills(1.7), solid = holo.part(geo, { angle: 30, fill, line: holo.lineMat(0.95) });
    holo.root.add(solid);
    const P = (x, y) => [(x - 6) * K, (y - 4) * K, 0];
    // [from, to, text] straight off the AutoCAD sheet, in inches
    const DIMS = [[P(0, -1.1), P(12, -1.1), '12.0'], [P(0, 9), P(6, 9), '6.0'], [P(-1, 0), P(-1, 4), '4.0'], [P(13, 0), P(13, 4.5), '4.5']];
    const NOTES = [[P(7.45, 7.4), P(8.9, 8.6), 'R2.0'], [P(6.95, 6.3), P(9.6, 6.9), 'Ø2.0'], [P(11.5, 4), P(12.5, 5.6), 'CHAMF 1']];
    const v = new THREE.Vector3();
    let lift = 0, col = '';
    holo.after((g, w, h, dpr) => {
      const a = clamp(1 - lift * 2.2);
      if (a < 0.02) return;
      const to = (q) => { v.set(...q); solid.localToWorld(v).project(holo.camera); return [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]; };
      col ||= getComputedStyle(canvas).color;
      g.save(); g.globalAlpha = a; g.strokeStyle = g.fillStyle = col; g.lineWidth = dpr;
      g.font = `500 ${13 * dpr}px Figtree, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const [p1, p2, txt] of DIMS) {
        const [x1, y1] = to(p1), [x2, y2] = to(p2), n = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / n, uy = (y2 - y1) / n, gap = 20 * dpr, mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(mx - ux * gap, my - uy * gap); g.moveTo(mx + ux * gap, my + uy * gap); g.lineTo(x2, y2);
        for (const [x, y, d] of [[x1, y1, 1], [x2, y2, -1]]) { g.moveTo(x + (ux * 7 - uy * 3) * d * dpr, y + (uy * 7 + ux * 3) * d * dpr); g.lineTo(x, y); g.lineTo(x + (ux * 7 + uy * 3) * d * dpr, y + (uy * 7 - ux * 3) * d * dpr); }
        g.stroke(); g.fillText(txt, mx, my);
      }
      g.textAlign = 'left';
      for (const [p1, p2, txt] of NOTES) { const [x1, y1] = to(p1), [x2, y2] = to(p2); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x2 + 8 * dpr, y2); g.stroke(); g.fillText(txt, x2 + 12 * dpr, y2); }
      g.restore();
    });
    return (dt, t, p, k) => {
      const want = p.over ? clamp((p.x + 0.55) / 1.1) : still ? 1 : clamp(0.5 - Math.cos(t * 0.6) * 0.9);
      lift += (want - lift) * k * 0.7;
      const e = ease(lift);
      solid.scale.set(1, 1, 0.02 + e * 1.9); // thicker than the real half inch, so the solid reads
      solid.rotation.set(e * (0.42 - p.y * 0.4), e * -0.75, 0);
      fill.uniforms.uK.value = 0.15 + e * 1.8;
      say(e < 0.35 ? 'Drawing' : e < 0.8 ? 'Extruding' : 'Solid part');
    };
  }),
];

// how far a job has scrolled into place, 0 to 1
function progress(host) {
  if (still) return 1;
  const r = host.getBoundingClientRect();
  return clamp((innerHeight * 0.95 - r.top) / (innerHeight * 0.72));
}

try { for (const go of SETUPS) go(); document.documentElement.classList.add('has-holo'); } catch (err) { console.warn('Holograms unavailable, the tiles still work.', err); }

// ---------- MTE 121: the snippet runs, and the pointer decides where the wall is ----------
const run = document.querySelector('.t-code');
if (run && !still) {
  const L = [...run.querySelectorAll('.ln')], bot = run.querySelector('.bot'), wall = run.querySelector('.lane-wall'), lane = run.querySelector('.lane');
  let x = 0, w = 0.8, want = 0.8, hold = 0, seen = false, last = 0;
  run.addEventListener('pointermove', (e) => { const r = lane.getBoundingClientRect(); want = clamp((e.clientX - r.left) / r.width, 0.3, 0.94); }, { passive: true });
  run.addEventListener('pointerleave', () => { want = 0.8; });
  const lit = (...n) => L.forEach((l, i) => l.classList.toggle('is-lit', n.includes(i)));
  const loop = (now) => {
    if (!seen) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    w += (want - w) * Math.min(1, dt * 8);
    const wide = lane.clientWidth, size = bot.offsetWidth / wide;
    if (hold > 0) { hold -= dt; lit(5); if (hold <= 0) x = 0; }
    else {
      x += dt * 0.24;
      if (x < 0.06) lit(0, 1); else lit(...(Math.floor(now / 260) % 2 ? [2] : [3]));
      if (x + size >= w) hold = 1.3;
    }
    x = Math.min(x, Math.max(0, w - size));
    run.classList.toggle('is-hit', hold > 0);
    bot.style.transform = `translateX(${x * wide}px)`;
    wall.style.transform = `translateX(${w * wide}px)`;
    requestAnimationFrame(loop);
  };
  new IntersectionObserver(([e]) => { const was = seen; seen = e.isIntersecting; if (seen && !was) { last = performance.now(); requestAnimationFrame(loop); } }).observe(run);
}

// ---------- skills: stickers turn over to show where each one was used ----------
for (const b of document.querySelectorAll('.sk')) b.addEventListener('click', () => b.classList.toggle('is-over'));
const wave = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { e.target.classList.add('is-in'); wave.unobserve(e.target); } }, { rootMargin: '0px 0px -15% 0px' });
for (const g of document.querySelectorAll('.skill-row')) { if (still) g.classList.add('is-in'); else { g.classList.add('is-wait'); wave.observe(g); } }
