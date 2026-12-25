/* A working model of Sentinel's logic on a hologram laptop: same states, same two
   measurements, same "two moved checks or three frozen ones" rule, five checks a second. */
const COLORS = { off: '#0a84ff', arming: '#ff9f0a', armed: '#30d158', alarm: '#ff453a', stopped: '#0a84ff' };
const COPY = {
  off: ['Off', 'Walk away to arm it'],
  arming: ['Arming', 'Laptop locked, getting ready'],
  armed: ['Armed', 'Now try to take the laptop'],
  alarm: ['Alarm!', 'Siren on, photos sent to my phone'],
  stopped: ['Stopped', 'The alarm was turned off'],
};
const ICONS = {
  off: '<path d="M7 11V7a5 5 0 0 1 9.6-2M5 11h14v10H5z"/>',
  arming: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  armed: '<path d="M12 2.5 20 6v6c0 5-3.5 8-8 9.5C7.500 20 4 17 4 12V6zM8.500 12l2.500 2.500 4.500-5"/>',
  alarm: '<path d="M12 3 22 20.500H2zM12 9.500v5M12 17.600v.1"/>',
  stopped: '<path d="M12 2.5 20 6v6c0 5-3.5 8-8 9.500C7.500 20 4 17 4 12V6zM9 9.500h6v5H9z"/>',
};
const $ = (id) => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const CUTOFF = 0.35;

// ---------- the model ----------
const sim = { state: 'off', x: 0, light: 1, lid: 1, person: 0, moved: 0, frozen: 0, frames: [], prev: null, change: 0, slide: 0 };
let timers = [];
const later = (ms, fn) => timers.push(setTimeout(fn, ms));
const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };

function set(state) {
  sim.state = state;
  sim.moved = sim.frozen = 0;
  document.documentElement.style.setProperty('--accent', COLORS[state]);
  $('stateName').textContent = COPY[state][0];
  $('stateLine').textContent = COPY[state][1];
  $('stateIcon').innerHTML = ICONS[state];
  const watching = state === 'armed';
  $('walk').disabled = !(state === 'off' || state === 'stopped');
  $('grab').disabled = $('lights').disabled = $('lid').disabled = !watching;
  $('stop').disabled = !(state === 'alarm' || state === 'armed');
  $('stop').textContent = state === 'armed' ? 'Come back' : 'Stop alarm';
  $('walk').classList.toggle('go', !$('walk').disabled);
  $('stop').classList.toggle('go', state === 'alarm');
  holo?.setColor(COLORS[state]);
}

function check() {
  const live = sim.state === 'armed' || sim.state === 'alarm';
  const now = { x: sim.x, light: sim.light, person: sim.person, shut: sim.lid < 0.05 };
  const p = sim.prev ?? now;
  if (live) {
    // a shut lid freezes the camera on one image, so the difference is exactly zero
    const froze = now.shut && p.shut;
    sim.change = froze ? 0 : Math.min(1, 0.03 + Math.random() * 0.03 + Math.abs(now.light - p.light) * 1.1 + Math.abs(now.x - p.x) * 1.6 + Math.abs(now.person - p.person) * 0.2 + (now.shut !== p.shut ? 0.5 : 0));
    sim.slide = froze ? 0 : Math.min(1, Math.random() * 0.02 + Math.abs(now.x - p.x) * 1.8);
    if (sim.state === 'armed') {
      sim.frozen = sim.change === 0 ? sim.frozen + 1 : 0;
      sim.moved = sim.change > CUTOFF && sim.slide > CUTOFF ? sim.moved + 1 : 0;
      if (sim.moved >= 2 || sim.frozen >= 3) set('alarm');
      else if (sim.change > CUTOFF && sim.slide < CUTOFF && !now.shut) $('stateLine').textContent = 'Picture changed but did not slide: ignored';
      sim.frames.push(now);
      if (sim.frames.length > 10) sim.frames.shift();
      film();
    }
  } else { sim.change = sim.slide = 0; }
  sim.prev = now;
  $('mChange').style.transform = `scaleX(${sim.change})`;
  $('mSlide').style.transform = `scaleX(${sim.slide})`;
  $('cMoved').textContent = sim.state === 'alarm' ? '' : `${sim.moved} of 2 checks`;
  $('cFrozen').textContent = sim.state === 'alarm' ? '' : `frozen ${sim.frozen} of 3`;
}

/* the last ten frames, drawn like the illustrated photos in the app */
function film() {
  const c = $('film'), g = c.getContext('2d'), w = c.width / 10, h = c.height;
  g.clearRect(0, 0, c.width, h);
  sim.frames.forEach((f, i) => {
    g.save();
    g.beginPath(); g.rect(i * w + 2, 0, w - 4, h); g.clip();
    g.translate(i * w, 0);
    g.fillStyle = f.shut ? '#0a0c10' : `rgb(${40 + 45 * f.light} ${50 + 48 * f.light} ${62 + 55 * f.light})`;
    g.fillRect(0, 0, w, h);
    if (!f.shut) {
      const s = -f.x * w * 0.7;
      g.fillStyle = `rgb(255 255 255 / ${0.12 + 0.2 * f.light})`;
      for (const x of [-0.75, 0.1, 0.72, 1.4]) g.fillRect(x * w + s, h * 0.14, w * 0.3, h * 0.42);
      if (f.person > 0.1) {
        g.fillStyle = '#0c1016'; g.globalAlpha = f.person;
        g.beginPath(); g.arc(w / 2, h * 0.42, w * 0.13, 0, 7); g.fill();
        g.beginPath(); g.ellipse(w / 2, h * 1.05, w * 0.28, h * 0.42, 0, 0, 7); g.fill();
      }
    }
    g.restore();
  });
}

// ---------- the hologram ----------
let holo = null;
const canvas = $('holo');
const goal = { x: 0, lift: 0, tilt: 0, lid: 1, light: 1, phone: 0 };
const pose = { ...goal };
let held = false;
try {
  const { createHolo, THREE } = await import('./holo.js');
  const { makeLaptop } = await import('./models.js');
  holo = createHolo(canvas, { color: COLORS.off, camera: [0, 3.9, 15.5], look: [0, 0.1, 0], ring: 2.9, ringY: -1.35, close: 0.62, draggable: false });
  const wide = matchMedia('(min-width: 1001px)');
  const place = () => holo.place(wide.matches ? 0.04 : 0, 0);
  wide.addEventListener('change', place); place();

  const { part, root } = holo;
  const { laptop, cone, lid } = makeLaptop(holo);
  root.add(laptop);
  // the phone, and the edge of its Bluetooth range
  const phone = part(new THREE.BoxGeometry(0.62, 1.25, 0.07));
  root.add(phone);

  root.rotation.y = -0.35;
  holo.frame((dt, t) => {
    const k = still ? 1 : 1 - Math.exp(-dt * 7);
    for (const n of Object.keys(goal)) pose[n] += (goal[n] - pose[n]) * k;
    sim.x = pose.x; sim.lid = pose.lid; sim.light = pose.light;
    const shake = sim.state === 'alarm' && !still ? Math.sin(t * 42) * 0.012 : 0;
    laptop.position.set(pose.x * 1.6 + shake, -0.75 + pose.lift + (still ? 0 : Math.sin(t * 1.2) * 0.03), pose.lift * 0.6);
    laptop.rotation.z = pose.tilt;
    lid(pose.lid);
    cone.visible = (sim.state === 'armed' || sim.state === 'alarm') && pose.lid > 0.5;
    phone.position.set(1.75 + pose.phone * 3.6, -0.45 + (still ? 0 : Math.sin(t * 1.5) * 0.06), 1.5 - pose.phone * 5);
    phone.rotation.set(-0.12, -0.35 + pose.phone * 0.5, 0.06);
    phone.visible = pose.phone < 0.93;
    holo.uniforms.uTime.value += sim.state === 'alarm' && !still ? dt * 1.5 : 0;
  });

  // take hold of the laptop itself
  let from = 0;
  canvas.style.touchAction = 'pan-y';
  canvas.addEventListener('pointerdown', (e) => { held = true; from = e.clientX - goal.x * 160; sim.person = sim.state === 'armed' ? 1 : 0; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!held) return;
    goal.x = Math.max(-1.1, Math.min(1.1, (e.clientX - from) / 160));
    goal.lift = 0.3; goal.tilt = -goal.x * 0.12;
  });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { held = false; goal.lift = goal.tilt = 0; later(600, () => { if (!held) { goal.x = 0; } }); });
} catch (err) {
  console.warn('Hologram unavailable, the controls still work.', err);
  canvas.hidden = true;
  setInterval(() => Object.keys(goal).forEach((n) => { pose[n] += (goal[n] - pose[n]) * 0.4; sim.x = pose.x; sim.lid = pose.lid; sim.light = pose.light; }), 50);
}

// ---------- controls ----------
$('walk').addEventListener('click', () => {
  clearTimers();
  sim.frames = []; film(); goal.phone = 1; goal.lid = 1; goal.x = 0; goal.light = 1; sim.person = 0;
  later(900, () => set('arming'));
  later(2300, () => set('armed'));
  $('walk').disabled = true;
});
$('grab').addEventListener('click', () => {
  $('grab').disabled = true;
  sim.person = 1; goal.lift = 0.35;
  later(250, () => { goal.x = 0.95; goal.tilt = -0.12; });
  later(900, () => { goal.x = -0.8; goal.tilt = 0.1; });
  later(1700, () => { goal.x = goal.lift = goal.tilt = 0; });
  later(2600, () => { if (sim.state === 'armed') $('grab').disabled = false; });
});
$('lights').addEventListener('click', () => { goal.light = pose.light > 0.5 ? 0.1 : 1; });
$('lid').addEventListener('click', () => { goal.lid = 0; });
$('stop').addEventListener('click', () => {
  clearTimers();
  goal.phone = goal.x = goal.lift = goal.tilt = 0; goal.lid = 1; goal.light = 1; sim.person = 0;
  set(sim.state === 'alarm' ? 'stopped' : 'off');
});
set('off');
film();
setInterval(() => { if (!document.hidden) check(); }, 200);

// ---------- the real test log ----------
const CHANGE = [84.5, 10.4, 22, 11.1, 7.4, 4.6, 3.6, 3.5, 3.4, 3.3, 3.2, 3.3, 3, 2.8, 3.1, 2.8, 2.8, 2.6, 2.5, 2.4, 124.5, 29, 5.9, 16.1, 20.4, 16.1, 11, 3.7, 1.8, 2, 1.7, 1.5, 37.1, 42, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const SLIDE = CHANGE.map((_, i) => ({ 1: 0.5, 2: 0.3, 32: 0.2, 33: 208 })[i] ?? 0);
const svg = $('log');
if (svg) {
  const L = 44, R = 592, X = (i) => L + (i / 47) * (R - L);
  const panels = [{ d: CHANGE, top: 70, bot: 210, max: 150, step: 50, t: 'Brightness change between frames (0 to 255)' }, { d: SLIDE, top: 275, bot: 415, max: 240, step: 80, t: 'How far the picture slid (pixels)' }];
  const Y = (p, v) => p.bot - (v / p.max) * (p.bot - p.top);
  let h = '';
  [['Lights off', -0.5, 19.5], ['Lights on', 19.5, 31.5], ['Lid closing, then shut', 31.5, 47]].forEach(([n, a, b], i) => {
    const x0 = Math.max(L, X(a)), x1 = X(b);
    if (i % 2) h += `<rect class="band" x="${x0}" y="34" width="${x1 - x0}" height="381"/>`;
    h += `<text x="${(x0 + x1) / 2}" y="22" text-anchor="middle">${n}</text>`;
  });
  for (const p of panels) {
    for (let v = 0; v <= p.max; v += p.step) h += `<line class="grid" x1="${L}" x2="${R}" y1="${Y(p, v)}" y2="${Y(p, v)}"/><text x="${L - 8}" y="${Y(p, v) + 4}" text-anchor="end">${v}</text>`;
    h += `<text class="title" x="${L}" y="${p.top - 14}">${p.t}</text><polyline class="data" points="${p.d.map((v, i) => `${X(i).toFixed(1)},${Y(p, v).toFixed(1)}`).join(' ')}"/>`;
  }
  svg.innerHTML = `${h}<g class="at" visibility="hidden"><line class="hair" y1="34" y2="415"/><circle class="dot" r="4.5"/><circle class="dot" r="4.5"/></g>`;
  const at = svg.querySelector('.at'), hair = at.firstChild, dots = at.querySelectorAll('circle'), out = $('readout');
  const idle = out.textContent;
  svg.addEventListener('pointermove', (e) => {
    const r = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(47, Math.round(((e.clientX - r.left) / r.width * 600 - L) / (R - L) * 47)));
    at.setAttribute('visibility', 'visible');
    hair.setAttribute('x1', X(i)); hair.setAttribute('x2', X(i));
    panels.forEach((p, k) => { dots[k].setAttribute('cx', X(i)); dots[k].setAttribute('cy', Y(p, p.d[i])); });
    out.textContent = `Check ${i + 1}: brightness change ${CHANGE[i].toFixed(1)}, slide ${SLIDE[i] < 1 ? 'under 1' : SLIDE[i]} px`;
  });
  svg.addEventListener('pointerleave', () => { at.setAttribute('visibility', 'hidden'); out.textContent = idle; });
}
