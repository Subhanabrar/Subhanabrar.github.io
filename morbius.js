/* Morbius page: the vacuum as a hologram you can pull apart, and a room you can
   furnish to see how the column-by-column algorithm copes. */
const $ = (id) => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- exploded vacuum (simplified shapes, not the CAD files) ----------
const canvas = $('vac'), slider = $('explode');
try {
  const { createHolo, THREE } = await import('./holo.js');
  const holo = createHolo(canvas, { color: '#ffb340', camera: [3.4, 2.8, 8.2], look: [0, 0.05, 0], ring: 2.5, ringY: -1.75, fov: 34 });
  const { part, lines, root } = holo;
  const mesh = [];
  for (let i = -4; i <= 4; i++) mesh.push([i * 0.12, -0.5, 0], [i * 0.12, 0.5, 0], [-0.5, i * 0.12, 0], [0.5, i * 0.12, 0]);
  const fan = new THREE.Group();
  fan.add(part(new THREE.CylinderGeometry(0.14, 0.14, 0.3, 20)));
  for (let i = 0; i < 9; i++) {
    const arm = new THREE.Group(), blade = part(new THREE.BoxGeometry(0.34, 0.26, 0.02));
    blade.position.x = 0.3; blade.rotation.y = 0.5; arm.rotation.y = (i / 9) * Math.PI * 2; arm.add(blade); fan.add(arm);
  }
  const tube = new THREE.Shape();
  tube.absellipse(0, 0, 0.42, 0.22, 0, Math.PI * 2);
  const hole = new THREE.Path(); hole.absellipse(0, 0, 0.34, 0.15, 0, Math.PI * 2, true); tube.holes.push(hole);
  const P = [
    ['Intake tube', part(new THREE.ExtrudeGeometry(tube, { depth: 1.1, bevelEnabled: false, curveSegments: 20 })), [-0.75, -0.85, 0.35], [-0.5, -0.45, 1.1], [0.55, 0, 0]],
    ['Storage container', part(new THREE.BoxGeometry(1.25, 1.35, 1.25)), [-0.75, 0, 0], [-1.0, 0, 0], [0, 0, 0]],
    ['Mesh', lines(mesh), [-0.05, 0.25, 0], [0.05, 0.75, 0.1], [0, Math.PI / 2, 0]],
    ['Top lid', part(new THREE.BoxGeometry(2.9, 0.22, 1.35)), [0.1, 0.8, 0], [0, 1.0, 0], [0, 0, 0]],
    ['Fan cylinder', part(new THREE.CylinderGeometry(0.58, 0.58, 0.55, 36, 1, true)), [0.95, 0.38, 0], [0.75, 0.2, 0], [0, 0, 0]],
    ['Centrifugal fan', fan, [0.95, 0.36, 0], [1.35, 1.35, 0.3], [0, 0, 0]],
    ['Motor cylinder', part(new THREE.CylinderGeometry(0.46, 0.46, 0.75, 36, 1, true)), [0.95, -0.3, 0], [0.8, -0.75, 0], [0, 0, 0]],
  ].map(([name, g, at, off, rot]) => {
    g.rotation.set(...rot);
    root.add(g);
    const label = document.createElement('span');
    label.className = 'vac-label'; label.textContent = name; label.setAttribute('aria-hidden', 'true');
    canvas.parentElement.append(label);
    return { g, at: new THREE.Vector3(...at), off: new THREE.Vector3(...off), label };
  });
  const v = new THREE.Vector3();
  let open = 0;
  holo.frame((dt, t, turn) => {
    open += (slider.value / 100 - open) * (still ? 1 : 1 - Math.exp(-dt * 8));
    root.rotation.set(turn.x, turn.y + (still ? 0 : Math.sin(t * 0.4) * 0.18), 0);
    root.scale.setScalar(1 - open * 0.2);
    fan.rotation.y -= still ? 0 : dt * 3;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    root.updateMatrixWorld(true);
    for (const p of P) {
      p.g.position.copy(p.at).addScaledVector(p.off, open);
      p.g.getWorldPosition(v).project(holo.camera);
      const x = Math.max(4, Math.min(w - p.label.offsetWidth - 4, (v.x + 1) / 2 * w - p.label.offsetWidth / 2));
      p.label.style.transform = `translate(${x}px, ${(1 - v.y) / 2 * h - 14}px)`;
      p.label.style.opacity = open > 0.55 ? 1 : 0;
    }
  });
} catch (err) {
  console.warn('Hologram unavailable.', err);
  document.querySelector('.vac').hidden = true;
}

// ---------- room simulator ----------
const room = $('room'), g = room.getContext('2d'), out = $('simOut');
const C = 16, R = 9;
const PRESETS = {
  living: ['4,0,3,2', '10,6,3,3', '1,5,1,1'],
  divider: ['8,0,1,6', '7,1,1,6'],
  empty: [],
};
let blocks, path, covered, clock = 0, running = false, cursor = null, last = 0, seen = false;
const key = (x, y) => y * C + x;
const free = (x, y) => x >= 0 && y >= 0 && x < C && y < R && !blocks.has(key(x, y));

/* The team's algorithm on a grid. Sweep to the top, step right, sweep down and back
   up. Blocked on the right? Back up one and try again. Out of moves? New direction. */
function plan() {
  let x = 0, y = R - 1, fwd = [0, -1], right = [1, 0];
  const steps = [[x, y]];
  const go = ([dx, dy]) => { if (!free(x + dx, y + dy)) return false; x += dx; y += dy; steps.push([x, y]); return true; };
  if (!free(x, y)) return steps;
  for (let cycle = 0; cycle < 4; cycle++) {
    while (go(fwd));
    for (let guard = 0; guard < 400; guard++) {
      const back = [-fwd[0], -fwd[1]];
      if (go(right)) { while (go(back)); while (go(fwd)); } else if (!go(back)) break;
    }
    const f = fwd;
    if (cycle % 2 === 0) { fwd = [-f[0], -f[1]]; right = [-right[0], -right[1]]; } else { fwd = right; right = [-f[0], -f[1]]; }
  }
  // stop at the last step that reached somewhere new
  const got = new Set();
  let end = 0;
  steps.forEach(([a, b], i) => { if (!got.has(key(a, b))) { got.add(key(a, b)); end = i; } });
  return steps.slice(0, end + 1);
}
const share = () => Math.round((covered.size / (C * R - blocks.size)) * 100);
function restart() {
  blocks.delete(key(0, R - 1)); // the robot starts here
  path = plan(); covered = new Set(); clock = 0; running = true;
  if (still) { clock = path.length; path.forEach(([a, b]) => covered.add(key(a, b))); }
  draw(); report();
}
function report() {
  const done = clock >= path.length - 1;
  out.textContent = done ? `Finished: reached ${share()}% of this floor` : `Sweeping: ${share()}% of this floor so far`;
}
function load(name) {
  blocks = new Set();
  for (const s of PRESETS[name]) { const [x, y, w, h] = s.split(',').map(Number); for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) blocks.add(key(x + i, y + j)); }
  for (const b of document.querySelectorAll('[data-room]')) b.setAttribute('aria-pressed', b.dataset.room === name);
  restart();
}
function draw() {
  const W = room.width, H = room.height, s = Math.min(W / C, H / R), ox = (W - s * C) / 2, oy = (H - s * R) / 2;
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#0a0e13'; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgb(255 179 64 / .3)';
  for (const k of covered) g.fillRect(ox + (k % C) * s + 1, oy + Math.floor(k / C) * s + 1, s - 2, s - 2);
  g.strokeStyle = 'rgb(255 255 255 / .1)'; g.lineWidth = 1; g.beginPath();
  for (let i = 0; i <= C; i++) { g.moveTo(ox + i * s, oy); g.lineTo(ox + i * s, oy + R * s); }
  for (let j = 0; j <= R; j++) { g.moveTo(ox, oy + j * s); g.lineTo(ox + C * s, oy + j * s); }
  g.stroke();
  for (const k of blocks) {
    const x = ox + (k % C) * s, y = oy + Math.floor(k / C) * s;
    g.fillStyle = '#31557f'; g.fillRect(x, y, s, s);
    g.strokeStyle = '#8cc4ff'; g.lineWidth = 2; g.beginPath();
    const c = k % C, r = Math.floor(k / C);
    if (!blocks.has(key(c, r - 1)) || r === 0) { g.moveTo(x, y); g.lineTo(x + s, y); }
    if (!blocks.has(key(c, r + 1)) || r === R - 1) { g.moveTo(x, y + s); g.lineTo(x + s, y + s); }
    if (c === 0 || !blocks.has(k - 1)) { g.moveTo(x, y); g.lineTo(x, y + s); }
    if (c === C - 1 || !blocks.has(k + 1)) { g.moveTo(x + s, y); g.lineTo(x + s, y + s); }
    g.stroke();
  }
  if (cursor && document.activeElement === room) { g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(ox + cursor[0] * s + 2, oy + cursor[1] * s + 2, s - 4, s - 4); }
  const i = Math.min(path.length - 1, Math.floor(clock)), n = path[Math.min(path.length - 1, i + 1)], p = path[i], f = Math.min(1, clock - i);
  const x = ox + (p[0] + (n[0] - p[0]) * f + 0.5) * s, y = oy + (p[1] + (n[1] - p[1]) * f + 0.5) * s;
  const d = n === p || (n[0] === p[0] && n[1] === p[1]) ? [0, -1] : [n[0] - p[0], n[1] - p[1]];
  g.save(); g.translate(x, y); g.rotate(Math.atan2(d[0], -d[1]));
  g.fillStyle = '#f2f5f8'; g.beginPath(); g.roundRect(-s * 0.33, -s * 0.3, s * 0.66, s * 0.66, s * 0.1); g.fill();
  g.fillStyle = '#ff5b4a'; g.fillRect(-s * 0.4, -s * 0.42, s * 0.8, s * 0.09);
  g.fillStyle = '#ff9f0a'; for (const a of [-0.17, 0.17]) { g.beginPath(); g.arc(a * s, -s * 0.16, s * 0.09, 0, 7); g.fill(); }
  g.fillStyle = '#0b1016'; g.fillRect(-s * 0.2, s * 0.05, s * 0.4, s * 0.2);
  g.restore();
}
function tick(now) {
  if (!seen) return;
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (running) {
    const to = Math.min(path.length - 1, clock + dt * 26);
    for (let i = Math.floor(clock); i <= Math.floor(to); i++) covered.add(key(...path[i]));
    clock = to;
    if (clock >= path.length - 1) running = false;
    draw(); report();
  }
  requestAnimationFrame(tick);
}
new IntersectionObserver(([e]) => { const was = seen; seen = e.isIntersecting; if (seen && !was) { last = performance.now(); requestAnimationFrame(tick); } }, { threshold: 0.2 }).observe(room);
new ResizeObserver(() => { const k = Math.min(devicePixelRatio || 1, 2); room.width = room.clientWidth * k; room.height = room.clientHeight * k; draw(); }).observe(room);

const cell = (e) => {
  const r = room.getBoundingClientRect(), s = Math.min(r.width / C, r.height / R);
  return [Math.floor((e.clientX - r.left - (r.width - s * C) / 2) / s), Math.floor((e.clientY - r.top - (r.height - s * R) / 2) / s)];
};
const custom = () => document.querySelectorAll('[data-room]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
let paint = null;
const put = ([x, y]) => {
  if (x < 0 || y < 0 || x >= C || y >= R || (x === 0 && y === R - 1)) return;
  paint ? blocks.add(key(x, y)) : blocks.delete(key(x, y));
  custom(); restart();
};
let down = false;
room.addEventListener('pointerdown', (e) => { const c = cell(e); paint = !blocks.has(key(...c)); down = true; put(c); });
room.addEventListener('pointermove', (e) => { if (down && e.pointerType === 'mouse') { const c = cell(e); if (blocks.has(key(...c)) !== paint) put(c); } });
addEventListener('pointerup', () => { down = false; });
room.addEventListener('focus', () => { cursor ??= [8, 4]; draw(); });
room.addEventListener('blur', draw);
room.addEventListener('keydown', (e) => {
  const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (m) { cursor = [Math.max(0, Math.min(C - 1, cursor[0] + m[0])), Math.max(0, Math.min(R - 1, cursor[1] + m[1]))]; draw(); e.preventDefault(); }
  if (e.key === 'Enter' || e.key === ' ') { paint = !blocks.has(key(...cursor)); put(cursor); e.preventDefault(); }
});
for (const b of document.querySelectorAll('[data-room]')) b.addEventListener('click', () => load(b.dataset.room));
$('again').addEventListener('click', restart);
load('living');
