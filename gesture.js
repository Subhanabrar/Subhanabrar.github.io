/* Two hologram hands. The control hand picks what to change, the adjust hand sets how much. */
import { POSES, mix } from './hand.js';

const $ = (id) => document.getElementById(id);
const page = document.querySelector('.pc'), range = $('pinch'), out = $('gestureOut');
const MODES = {
  fist: { say: 'Locked. Nothing reacts until the palm opens.' },
  palm: { say: 'Unlocked and waiting for a gesture.' },
  pinchCurled: { say: 'Volume selected. Move the pinch.' },
  pinchUp: { say: 'Brightness selected. Move the pinch.' },
  three: { say: 'Scrolling. Move the hand up or down.' },
  peace: { say: 'Screenshot saved.' },
};
let mode = 'palm', shots = 0;

function apply() {
  const v = +range.value;
  if (mode === 'pinchCurled') { page.style.setProperty('--vol', v / 100); $('vol').style.transform = `scaleX(${v / 100})`; $('volN').textContent = `${v}%`; }
  if (mode === 'pinchUp') page.style.setProperty('--bright', 0.3 + (v / 100) * 1.1);
  if (mode === 'three') page.style.setProperty('--scroll', v * 1.5);
}
function pick(next) {
  mode = next;
  for (const b of document.querySelectorAll('.poses .b')) b.setAttribute('aria-pressed', b.dataset.pose === mode);
  range.disabled = !['pinchCurled', 'pinchUp', 'three'].includes(mode);
  $('pinchLabel').textContent = mode === 'three' ? 'Hand height' : 'Pinch width';
  if (mode === 'peace') {
    const f = page.querySelector('.pc-flash');
    f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
    shots += 1;
  }
  out.textContent = mode === 'peace' && shots > 1 ? `Screenshot saved. That makes ${shots}.` : MODES[mode].say;
  apply();
}
document.querySelector('.poses').addEventListener('click', (e) => { const b = e.target.closest('.b'); if (b) pick(b.dataset.pose); });
range.addEventListener('input', apply);

const canvas = $('holo');
try {
  const { createHolo, still } = await import('./holo.js');
  const { makeHand } = await import('./models.js');
  const holo = createHolo(canvas, { color: '#2dd4bf', camera: [0, 1.2, 18], look: [0, 0, 0], ring: 2.6, ringY: -1.9, close: 0.56, draggable: false });
  const wide = matchMedia('(min-width: 1001px)');
  const place = () => holo.place(wide.matches ? 0.035 : 0, 0);
  wide.addEventListener('change', place); place();

  const control = makeHand(holo, 1), adjust = makeHand(holo, -1);
  const HOT = { pinchCurled: [4, 8], pinchUp: [4, 8], three: [4, 8, 12], peace: [8, 12] };
  const look = { x: 0, y: 0 };
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { look.x = e.clientX / innerWidth * 2 - 1; look.y = e.clientY / innerHeight * 2 - 1; } }, { passive: true });

  holo.frame((dt, t) => {
    const k = still ? 1 : 1 - Math.exp(-dt * 9), v = range.value / 100;
    const setting = mode === 'pinchCurled' || mode === 'pinchUp';
    // the screenshot sign belongs to the adjust hand
    control.update(POSES[mode === 'peace' ? 'palm' : mode], mode === 'peace' ? [] : HOT[mode] ?? [], k);
    adjust.update(mode === 'peace' ? POSES.peace : setting ? mix(POSES.pinchOpen, POSES.palm, v) : POSES.palm, mode === 'peace' ? HOT.peace.slice(0, 1).concat(12, 8) : setting ? [4, 8] : [], k);
    const float = still ? 0 : Math.sin(t * 1.3) * 0.05;
    const lift = mode === 'three' ? (0.5 - v) * 1.1 : 0;
    control.g.position.set(-1.2, 0.1 + float + (control.lift = (control.lift ?? 0) + (lift - (control.lift ?? 0)) * k), 0);
    adjust.g.position.set(1.2, 0.1 - float, 0);
    control.g.rotation.set(-0.1 + look.y * 0.12, 0.3 + look.x * 0.35, 0);
    adjust.g.rotation.set(-0.1 + look.y * 0.12, -0.3 + look.x * 0.35, 0);
  });

  // drag anywhere on the hologram to open and close the pinch
  let from = null;
  canvas.style.touchAction = 'pan-y'; canvas.style.cursor = 'ew-resize';
  canvas.addEventListener('pointerdown', (e) => { if (range.disabled) pick('pinchCurled'); from = [e.clientX, +range.value]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (from) { range.value = from[1] + (e.clientX - from[0]) * 0.35; apply(); } });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { from = null; });
} catch (err) {
  console.warn('Hologram unavailable, the controls still work.', err);
  canvas.hidden = true;
}
pick('pinchCurled');
