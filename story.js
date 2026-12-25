/* "How it works" on the Sentinel page: the hologram acts out whichever step you are reading. */
import { createHolo, THREE, still } from './holo.js';
import { makeLaptop } from './models.js';

const canvas = document.getElementById('story'), acts = [...document.querySelectorAll('.acts li')];
const BLUE = '#0a84ff', GREEN = '#30d158', RED = '#ff453a';
// one entry per step: colour, where the phone is (0 beside the laptop, 1 gone, 2 up front), lid, webcam, frames fanned out, shake
const POSE = [
  { c: BLUE, phone: 1, lid: 1, cam: 0, fan: 0, shake: 0 },
  { c: GREEN, phone: 1, lid: 1, cam: 0.35, fan: 0, shake: 0 },
  { c: GREEN, phone: 1, lid: 1, cam: 1, fan: 0, shake: 0 },
  { c: RED, phone: 1, lid: 0, cam: 0, fan: 0, shake: 1 },
  { c: RED, phone: 1, lid: 1, cam: 0, fan: 1, shake: 0.4 },
  { c: RED, phone: 2, lid: 1, cam: 0, fan: 0, shake: 0.4 },
  { c: BLUE, phone: 0, lid: 1, cam: 0, fan: 0, shake: 0 },
];

let step = 0;
function read() {
  const mid = innerHeight * (innerWidth <= 760 ? 0.68 : 0.52);
  let best = 0, gap = Infinity;
  acts.forEach((a, i) => { const r = a.getBoundingClientRect(), d = Math.abs(r.top + r.height / 2 - mid); if (d < gap) { gap = d; best = i; } });
  step = best;
  acts.forEach((a, i) => { a.classList.toggle('is-now', i === best); a.classList.toggle('is-past', i < best); });
  if (inside) document.documentElement.style.setProperty('--accent', POSE[step].c);
}
// the light in the room follows the story, then goes back to whatever the demo was showing
let inside = false, before = '';
new IntersectionObserver(([e]) => {
  if (e.isIntersecting === inside) return;
  const root = document.documentElement.style;
  if (e.isIntersecting) before = root.getPropertyValue('--accent');
  inside = e.isIntersecting;
  if (inside) read(); else root.setProperty('--accent', before);
}, { rootMargin: '-45% 0px -45% 0px' }).observe(canvas.closest('.story'));

try {
  const holo = createHolo(canvas, { color: BLUE, camera: [0, 3.6, 13], look: [0, 0.35, 0], ring: 2.9, ringY: -1.35, close: 0.68, shared: true, draggable: false });
  const { root, part } = holo, { laptop, cone, lid } = makeLaptop(holo);
  root.add(laptop); root.rotation.y = -0.35;
  const phone = part(new THREE.BoxGeometry(0.62, 1.25, 0.07));
  root.add(phone);
  const frames = Array.from({ length: 10 }, () => { const f = part(new THREE.BoxGeometry(0.5, 0.36, 0.02)); root.add(f); return f; });
  const now = { ...POSE[0], px: 1.75, py: -0.45, pz: 1.5, ps: 1 };
  const spots = [[1.75, -0.45, 1.5, 1], [6.5, 0.6, -4, 0.6], [1.35, 0.35, 3.2, 1.7]];
  document.documentElement.classList.add('has-story');
  addEventListener('scroll', read, { passive: true });
  addEventListener('resize', read);
  read();
  holo.frame((dt, t) => {
    const w = POSE[step], k = still ? 1 : 1 - Math.exp(-dt * 5), s = spots[w.phone];
    holo.setColor(w.c);
    for (const n of ['lid', 'cam', 'fan', 'shake']) now[n] += (w[n] - now[n]) * k;
    for (const [i, n] of ['px', 'py', 'pz', 'ps'].entries()) now[n] += (s[i] - now[n]) * k;
    laptop.position.set(still ? 0 : Math.sin(t * 42) * 0.014 * now.shake, -0.8 + (still ? 0 : Math.sin(t * 1.2) * 0.03), 0);
    lid(now.lid);
    cone.visible = now.cam > 0.05;
    cone.scale.setScalar(Math.max(0.05, now.cam) * (still ? 1 : 1 + Math.sin(t * 10) * 0.015 * now.cam));
    phone.position.set(now.px, now.py + (still ? 0 : Math.sin(t * 1.5) * 0.05), now.pz);
    phone.scale.setScalar(now.ps);
    phone.rotation.set(-0.12, 0.1, 0.06);
    phone.visible = now.px < 5.8;
    frames.forEach((f, i) => {
      const a = (i - 4.5) / 4.5; // the last ten frames fan out above the screen
      f.visible = now.fan > 0.03;
      f.position.set(a * 2.3 * now.fan, 0.9 + (1.15 - a * a * 0.55) * now.fan, -0.6 + (1.2 - Math.abs(a)) * now.fan);
      f.rotation.set(-0.1, -a * 0.4 * now.fan, -a * 0.22 * now.fan);
      f.scale.setScalar(Math.max(0.01, now.fan));
    });
  });
} catch (err) {
  console.warn('Hologram unavailable, the steps still read on their own.', err);
}
