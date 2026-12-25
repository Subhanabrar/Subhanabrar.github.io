/* Choreography: scroll position drives the cube; the page reads fine without it. */
import { wall } from './wall.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const canvas = document.getElementById('scene');
const sections = [...document.querySelectorAll('main .face')];
const stops = [...document.querySelectorAll('main [data-face]')];
const navLinks = [...document.querySelectorAll('.facenav a')];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- nav follows the section in view ----------
let current = '';
function markNav() {
  const line = innerHeight * 0.6;
  let s = stops[0];
  for (const x of stops) if (x.getBoundingClientRect().top <= line) s = x;
  if (s.dataset.face === current) return;
  current = s.dataset.face;
  for (const a of navLinks) {
    if (a.dataset.face === current) a.setAttribute('aria-current', 'true');
    else a.removeAttribute('aria-current');
  }
}
addEventListener('scroll', markNav, { passive: true });
markNav();

// ---------- cube ----------
let cube = null, FACES = null;
try {
  const mod = await import('./cube.js');
  FACES = mod.FACES;
  cube = mod.createCube(canvas);
  document.documentElement.classList.add('has-3d');
} catch (err) {
  console.warn('3D cube unavailable, showing the plain page.', err);
}
if (cube) start();

function start() {
  const { THREE, root, view } = cube;
  const order = sections.map((s) => s.dataset.face);
  const stages = sections.map((s) => s.querySelector('.stage'));
  const heads = sections.map((s) => s.querySelector('.stage h2'));
  // where a title rests after a jump to its section, in screens from the middle
  const bodies = sections.map((x) => x.querySelector('.body'));
  const restAt = () => (small.matches ? -0.04 : 0.13 + heads[1].offsetHeight / innerHeight / 2 - 0.5);
  const small = matchMedia('(max-width: 900px)');
  const tilt = new THREE.Quaternion(), tiltEuler = new THREE.Euler();

  // Where the cube rests beside a section's text, in fractions of half the screen.
  function dock(i) {
    const phone = small.matches;
    if (i === 0) {
      return phone
        ? { x: 0, y: 0.52, s: Math.min(view.halfW * 2 * 0.6, view.halfH * 2 * 0.33) / 4.5, ty: -0.52 }
        : { x: 0.49, y: -0.04, s: Math.min(view.halfW * 2 * 0.385, view.halfH * 2 * 0.74) / 4.5, ty: 0.5 };
    }
    return phone
      ? { x: 0, y: 1.9, s: (view.halfW * 2 * 0.56) / 4.5, ty: -0.52 }
      : { x: 0.76, y: 0, s: Math.min(view.halfW * 2 * 0.15, view.halfH * 2 * 0.25) / 4.5, ty: -0.5 };
  }

  // ---------- read scroll into a target pose ----------
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  const target = { x: 0, y: 0, s: 1, ty: 0, burst: 0, scrub: 0, face: 'U', q: new THREE.Quaternion() };
  function readScroll() {
    const vh = innerHeight;
    // the last title stage that has started to enter
    let i = 0;
    for (let k = 1; k < stages.length; k++) if (stages[k].getBoundingClientRect().top < vh * 1.1) i = k;

    const a = dock(Math.max(0, i - 1)), b = dock(i);
    const end = restAt();
    let p = -1, lift = 0; // title centre relative to screen centre, in screens
    if (i > 0) {
      const r = heads[i].getBoundingClientRect();
      p = (r.top + r.height / 2 - vh / 2) / vh;
      lift = r.height / vh + (small.matches ? 0.34 : 0.4); // clear space above the title
    }
    // the cube travels with the title and scrolls away with it: above it on phones, beside it otherwise
    if (i > 0) b.y = -2 * p + (small.matches ? lift : 0.03);
    const t = i === 0 ? 1 : 1 - smooth(p, end, end + 0.74);
    const mid = i === 0 || reduce.matches ? 0 : Math.min(1 - smooth(p, end + 0.38, end + 0.8), smooth(p, end + 0.1, end + 0.38));
    target.x = lerp(lerp(a.x, b.x, t), 0, mid);
    target.y = lerp(lerp(a.y, b.y, t), -2 * p + lift, mid);
    target.s = lerp(lerp(a.s, b.s, t), Math.min(view.halfW, view.halfH) * 0.34, mid);
    target.ty = lerp(a.ty, b.ty, t);
    target.burst = mid;
    // flying pieces would cross the new section's text, so it appears as they come together
    bodies.forEach((el, k) => {
      const o = k === i && i > 0 ? (1 - smooth(mid, 0.1, 0.7)).toFixed(3) : '1';
      if (el.style.opacity !== o) el.style.opacity = o;
    });
    target.face = order[t < 0.5 ? Math.max(0, i - 1) : i];
    qa.copy(FACES[order[Math.max(0, i - 1)]].view);
    qb.copy(FACES[order[i]].view);
    target.q.copy(qa).slerp(qb, reduce.matches ? Math.round(t) : t);

    // while reading, the top row makes four quarter turns and ends solved
    target.scrub = 0;
    if (i > 0 && p < end && !reduce.matches) {
      const body = sections[i].querySelector('.body').getBoundingClientRect();
      const turns = clamp((vh * 0.5 - body.top) / Math.max(1, body.height - vh * 0.5)) * 4;
      const n = Math.min(3, Math.floor(turns));
      target.scrub = (n + smooth(turns - n, 0.3, 0.7)) * Math.PI / 2;
    }
  }

  // ---------- drag to spin, click a sticker to travel ----------
  const spin = { x: 0, y: 0, vx: 0, vy: 0 };
  const mouse = { x: 0, y: 0 };
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (!cube.pick(e.clientX, e.clientY)) return;
    drag = { x: e.clientX, y: e.clientY, moved: 0 };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('is-dragging');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      spin.y += dx * 0.009; spin.x += dy * 0.009;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      drag.x = e.clientX; drag.y = e.clientY;
    } else if (e.pointerType === 'mouse') {
      canvas.classList.toggle('is-pointing', !!cube.pick(e.clientX, e.clientY));
    }
  });
  canvas.addEventListener('pointerup', (e) => {
    if (drag && drag.moved < 6) {
      const f = cube.pick(e.clientX, e.clientY);
      if (f) stops.find((s) => s.dataset.face === f).scrollIntoView();
    }
    endDrag();
  });
  canvas.addEventListener('pointercancel', endDrag);
  function endDrag() { drag = null; canvas.classList.remove('is-dragging'); }
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    mouse.x = (e.clientX / innerWidth) * 2 - 1;
    mouse.y = (e.clientY / innerHeight) * 2 - 1;
  }, { passive: true });

  // ---------- frame ----------
  const now = { x: 0, y: 0, s: 1, ty: 0, burst: 0, scrub: 0, mx: 0, my: 0, q: new THREE.Quaternion() };
  const intro = { zoom: 0 }; // 1 = cube fills the screen, 0 = docked
  const eu = new THREE.Euler(), qs = new THREE.Quaternion();
  let last = performance.now(), gone = false;

  function frame(t) {
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    readScroll();
    const still = reduce.matches;
    const k = still ? 1 : 1 - Math.exp(-dt * 9);
    // full turns look identical, so always take the short way between scrub angles
    now.scrub += Math.PI * 2 * Math.round((target.scrub - now.scrub) / (Math.PI * 2));
    for (const key of ['x', 'y', 's', 'ty', 'burst', 'scrub']) now[key] = lerp(now[key], target[key], k);
    now.q.slerp(target.q, k);
    now.mx = lerp(now.mx, still ? 0 : mouse.x, k * 0.5);
    now.my = lerp(now.my, still ? 0 : mouse.y, k * 0.5);

    if (!drag) { // spring back
      for (const ax of ['x', 'y']) {
        if (still) { spin[ax] = 0; continue; }
        const vk = 'v' + ax;
        spin[vk] += (-spin[ax] * 60 - spin[vk] * 9) * dt;
        spin[ax] += spin[vk] * dt;
      }
    } else { spin.vx = spin.vy = 0; }

    const z = intro.zoom;
    const bob = still ? 0 : Math.sin(t / 1400) * 0.07;
    root.position.set(lerp(now.x, small.matches ? 0 : 0.3, z) * view.halfW, lerp(now.y, 0, z) * view.halfH + bob, 0);
    root.scale.setScalar(lerp(now.s, Math.max(view.halfW, view.halfH) * 0.52, z));
    eu.set(spin.x + now.my * 0.16 + z * 0.35, spin.y + now.mx * 0.26 + z * 1.1 + (still ? 0 : Math.sin(t / 2300) * 0.05), 0);
    qs.setFromEuler(eu);
    tilt.setFromEuler(tiltEuler.set(0.4, now.ty, 0));
    root.quaternion.copy(qs).multiply(tilt).multiply(now.q);
    cube.pose({ burst: now.burst, scrub: now.scrub, scrubFace: target.face });
    const size = root.scale.x, midX = (root.position.x / view.halfW + 1) / 2 * innerWidth, midY = (1 - root.position.y / view.halfH) / 2 * innerHeight;
    wall.cube = [midX, midY, size / view.halfH * innerHeight * 1.5];
    wall.burst = z > 0.02 ? 0 : now.burst;
    // nothing to draw once the cube has scrolled away
    const away = Math.abs(root.position.y) > view.halfH + size * 3.2 && now.burst < 0.01;
    if (!away || !gone) cube.render();
    gone = away;
    requestAnimationFrame(frame);
  }

  // ---------- scramble and solve ----------
  const solver = document.querySelector('.solver');
  const btn = document.getElementById('scramble');
  const label = document.getElementById('timerLabel');
  const time = document.getElementById('timerTime');

  const tween = (ms, fn) => new Promise((res) => {
    const t0 = performance.now();
    (function step() {
      const p = clamp((performance.now() - t0) / ms);
      fn(p);
      if (p < 1) requestAnimationFrame(step); else res();
    })();
  });
  // Plays turns against the clock, so slow devices drop frames instead of running late.
  function play(seq, ms, onTick) {
    const t0 = performance.now();
    let done = 0;
    return new Promise((res) => {
      (function step() {
        const el = Math.min(performance.now() - t0, seq.length * ms);
        while (done < seq.length && el >= (done + 1) * ms) cube.commit(...seq[done++]);
        if (onTick) onTick(el);
        if (done === seq.length) { cube.setTurn(null); res(); return; }
        const [axis, sign] = seq[done];
        cube.setTurn({ axis, angle: sign * smooth(el / ms - done, 0, 1) * Math.PI / 2 });
        requestAnimationFrame(step);
      })();
    });
  }
  function makeScramble(n) {
    const seq = [];
    while (seq.length < n) {
      const axis = cube.axes[Math.floor(Math.random() * 6)];
      if (seq.length && Math.abs(seq.at(-1)[0].dot(axis)) > 0.5) continue;
      seq.push([axis, Math.random() < 0.5 ? 1 : -1]);
    }
    return seq;
  }
  async function solve(seq, ms) {
    label.textContent = 'Solving';
    const undo = [...seq].reverse().map(([axis, sign]) => [axis, -sign]);
    await play(undo, ms, (el) => { time.textContent = `${(el / 1000).toFixed(2)} s`; });
    cube.reset();
    label.textContent = 'Solved in';
    wall.solved(wall.cube[0], wall.cube[1]);
    btn.disabled = false;
  }

  btn.addEventListener('click', async () => {
    btn.disabled = true;
    label.textContent = 'Scrambling';
    time.textContent = '';
    const seq = makeScramble(16);
    await play(seq, 80);
    await wait(350);
    solve(seq, 125);
  });

  async function playIntro() {
    const seq = makeScramble(18);
    seq.forEach(([axis, sign]) => cube.commit(axis, sign));
    btn.disabled = true;
    intro.zoom = 1;
    await wait(250);
    // pull back from inside the scramble while it solves
    tween(1900, (p) => { intro.zoom = scrollY > 40 ? Math.min(intro.zoom, 1 - p) : Math.pow(1 - p, 3); });
    await solve(seq, 130);
  }

  cube.resize();
  addEventListener('resize', cube.resize);
  readScroll();
  Object.assign(now, { x: target.x, y: target.y, s: target.s, ty: target.ty, burst: target.burst });
  now.q.copy(target.q);
  if (!reduce.matches) {
    solver.hidden = false;
    if (scrollY < innerHeight * 0.5) playIntro();
    else { label.textContent = ''; time.textContent = ''; }
  }
  requestAnimationFrame(frame);
}
