/* Section colours change hands tile by tile: stickers flip from the last
   section's colour to the next one's, driven by scroll. */
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (t) => t * t * (3 - 2 * t);
const PLASTIC = '#121214';

const faces = [...document.querySelectorAll('main .face')];
const colour = (el) => getComputedStyle(el).getPropertyValue('--c').trim();
// resolve var() and friends to a plain colour the canvas understands
const probe = document.createElement('i');
const solid = (el) => { probe.style.color = colour(el); el.append(probe); const c = getComputedStyle(probe).color; probe.remove(); return c; };

const bands = faces.slice(1).map((face, i) => {
  const canvas = document.createElement('canvas');
  canvas.className = 'blend';
  canvas.setAttribute('aria-hidden', 'true');
  face.querySelector('.stage').prepend(canvas);
  return { canvas, g: canvas.getContext('2d'), from: solid(faces[i]), to: solid(face), seed: 31 + i * 97, tiles: [], drawn: '' };
});

function layout() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  for (const b of bands) {
    const w = b.canvas.clientWidth, h = b.canvas.clientHeight;
    if (!w || !h) continue;
    b.w = b.canvas.width = Math.round(w * dpr);
    b.h = b.canvas.height = Math.round(h * dpr);
    const cols = Math.max(6, Math.round(w / 112)), rows = Math.max(3, Math.round(h / (w / cols)));
    let s = b.seed;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    rnd(); rnd();
    b.tiles = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = Math.round(c * b.w / cols), y = Math.round(r * b.h / rows);
      b.tiles.push({
        x, y, w: Math.round((c + 1) * b.w / cols) - x, h: Math.round((r + 1) * b.h / rows) - y,
        u: r / (rows - 1), v: (r + 0.5) / rows, j: rnd() - 0.5, sideways: rnd() < 0.5,
      });
    }
    b.drawn = '';
  }
}

function sticker(g, t, sx, sy, r, fill) {
  const w = t.w * sx, h = t.h * sy;
  if (w < 1 || h < 1) return;
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(t.x + (t.w - w) / 2, t.y + (t.h - h) / 2, w, h, Math.min(r, w / 2, h / 2));
  g.fill();
}

function draw() {
  const vh = innerHeight;
  const lead = innerWidth <= 900 ? 0.22 : 0; // phones rest with more of the band in view
  for (const b of bands) {
    if (!b.tiles.length) continue;
    const box = b.canvas.getBoundingClientRect();
    if (box.bottom < -40 || box.top > vh + 40) continue;
    const key = reduce.matches ? 'still' : box.top.toFixed(1);
    if (key === b.drawn) continue;
    b.drawn = key;
    const { g } = b;
    for (const t of b.tiles) {
      // lower tiles flip first, the top row last, just before it leaves the screen
      const y = (box.top + t.u * box.height) / vh;
      const p = reduce.matches
        ? (t.v + t.j * 0.9 > 0.5 ? 1 : 0)
        : clamp((0.14 + lead + t.u * 1.08 + t.j * (0.2 + 0.6 * Math.sin(Math.PI * t.u)) - y) / 0.2);
      const now = p < 0.5 ? b.from : b.to;
      const moving = p > 0 && p < 1;
      g.fillStyle = moving ? PLASTIC : now;
      g.fillRect(t.x, t.y, t.w, t.h);
      if (!moving) continue;
      // shrink from a flush tile to a sticker, turn over, then grow flush again
      const open = Math.min(1, Math.sin(Math.PI * p) * 1.8);
      const turn = Math.abs(Math.cos(Math.PI * ease(p)));
      const s = 1 - 0.14 * open;
      sticker(g, t, t.sideways ? s * turn : s, t.sideways ? s : s * turn, t.w * 0.15 * open, now);
    }
  }
}

let queued = false;
const queue = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); } };
const relayout = () => { layout(); queue(); };
new ResizeObserver(relayout).observe(document.querySelector('main'));
addEventListener('resize', relayout);
addEventListener('scroll', queue, { passive: true });
reduce.addEventListener('change', relayout);
relayout();
