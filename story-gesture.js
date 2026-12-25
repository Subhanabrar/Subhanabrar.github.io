/* "From webcam to action" on the Gesture Control page: the hologram acts out the step you are reading. */
import { createHolo, THREE, still } from './holo.js';
import { makeHand } from './models.js';
import { POSES, mix } from './hand.js';

const canvas = document.getElementById('story'), list = document.querySelector('.acts');
const ALL = POSES.palm.map((_, i) => i);
let step = Math.max(0, [...list.children].findIndex((li) => li.classList.contains('is-now')));
list.addEventListener('act', (e) => { step = e.detail; });

try {
  const holo = createHolo(canvas, { color: '#2dd4bf', camera: [0, 1.4, 12.5], look: [0, 0, 0], ring: 2.7, ringY: -1.95, close: 0.72, shared: true, draggable: false });
  const { root, part, lines, lineMat } = holo;
  const hand = makeHand(holo, 1), raw = makeHand(holo, 1); // raw: the shaky reading before smoothing

  // webcam looking at the hand
  const cam = new THREE.Group(), eye = [2.35, 0.3, 0.9], view = [[-0.2, 1.75, -1.2], [-0.2, 1.75, 1.2], [-0.2, -1.5, 1.2], [-0.2, -1.5, -1.2]];
  const body = part(new THREE.BoxGeometry(0.4, 0.42, 0.8)), lens = part(new THREE.CylinderGeometry(0.15, 0.15, 0.16, 20));
  body.position.set(eye[0] + 0.28, eye[1], eye[2]); lens.position.set(...eye); lens.rotation.z = Math.PI / 2;
  cam.add(body, lens, lines([...view.flatMap((p) => [eye, p]), ...view.flatMap((p, i) => [p, view[(i + 1) % 4]])], lineMat(0.45)));

  // the PC, with a volume bar that follows the pinch
  const pc = new THREE.Group(), bar = part(new THREE.BoxGeometry(1.5, 0.2, 0.08));
  const screen = part(new THREE.BoxGeometry(2.3, 1.45, 0.08)), foot = part(new THREE.BoxGeometry(0.9, 0.06, 0.5)), neck = part(new THREE.BoxGeometry(0.16, 0.5, 0.08));
  screen.position.y = 0.35; neck.position.y = -0.6; foot.position.y = -0.85; bar.position.set(0, 0.1, 0.1);
  pc.add(screen, neck, foot, bar);
  root.add(cam, pc);

  const now = { x: -1.1, cam: 1, raw: 0, pc: 0 };
  holo.frame((dt, t) => {
    const k = still ? 1 : 1 - Math.exp(-dt * 7), v = still ? 0.6 : 0.5 + Math.sin(t * 1.5) * 0.45;
    const want = { x: step === 0 || step === 4 ? -1.1 : 0, cam: +(step === 0), raw: +(step === 3), pc: +(step === 4) };
    for (const n in now) now[n] += (want[n] - now[n]) * k;
    const pose = step < 2 ? POSES.palm : mix(POSES.pinchOpen, POSES.palm, v);
    hand.update(pose, step === 0 ? [] : step === 1 ? ALL : [4, 8], k);
    raw.g.visible = now.raw > 0.05;
    if (raw.g.visible) raw.update(pose.map(([x, y]) => [x + (Math.random() - 0.5) * 34, y + (Math.random() - 0.5) * 34]), [], still ? 1 : 0.35);
    const y = 0.1 + (still ? 0 : Math.sin(t * 1.2) * 0.04);
    hand.g.position.set(now.x, y, 0); raw.g.position.set(now.x, y, -0.25);
    hand.g.rotation.y = raw.g.rotation.y = 0.25;
    cam.visible = now.cam > 0.03; cam.scale.setScalar(Math.max(0.01, now.cam));
    pc.visible = now.pc > 0.03; pc.scale.setScalar(Math.max(0.01, now.pc)); pc.position.set(1.65, 0, 0); pc.rotation.y = -0.3;
    bar.scale.x = Math.max(0.03, v); bar.position.x = -0.75 * (1 - v);
  });
} catch (err) {
  console.warn('Hologram unavailable, the steps still read on their own.', err);
  canvas.hidden = true;
}
