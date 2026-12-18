/* Replays the robot's cleaning cycle along the path already drawn in the SVG. */
const fig = document.getElementById('sweep');
if (fig && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const track = fig.querySelector('.track'), covered = fig.querySelector('.covered');
  const bot = fig.querySelector('.bot'), bumper = fig.querySelector('.bumper');
  const brushes = [...fig.querySelectorAll('.brush path')];
  const steps = [...fig.querySelectorAll('[data-step]')];
  const btn = fig.querySelector('.sweep-toggle');

  // read "M x y V.. H.." into timed moves: turn on the spot, then drive
  const cmds = [...track.getAttribute('d').matchAll(/([MHV])([\d.]+)(?: ([\d.]+))?/g)];
  let x = +cmds[0][2], y = +cmds[0][3], head = 0, t = 0, dist = 0;
  const start = { x, y }, moves = [];
  cmds.slice(1).forEach(([, c, v], i, all) => {
    const nx = c === 'H' ? +v : x, ny = c === 'V' ? +v : y;
    const back = c === 'V' && ny > y && all[i + 1]?.[1] === 'H'; // reversing out of a dead end
    const step = back ? 'back' : c === 'H' ? 'step' : i === 0 ? 'drive' : 'sweep';
    let want = back ? head : c === 'H' ? 90 : ny > y ? 180 : 0;
    want += 360 * Math.round((head - want) / 360);
    const turn = Math.abs(want - head) * 2.6, len = Math.abs(nx - x) + Math.abs(ny - y);
    moves.push({ t, turn, run: len * (back ? 4.5 : 2.1), x, y, nx, ny, from: head, to: want, dist, len, step });
    t += turn + len * (back ? 4.5 : 2.1);
    dist += len; x = nx; y = ny; head = want;
  });
  const total = t, hold = 2600;

  function draw(ms) {
    const m = moves.findLast((q) => q.t <= ms) ?? moves[0];
    const k = ms - m.t, a = m.turn ? Math.min(1, k / m.turn) : 1, b = Math.min(1, Math.max(0, (k - m.turn) / m.run));
    const px = m.x + (m.nx - m.x) * b, py = m.y + (m.ny - m.y) * b;
    bot.setAttribute('transform', `translate(${px} ${py}) rotate(${m.from + (m.to - m.from) * a})`);
    const off = 1 - (m.dist + m.len * b) / dist;
    track.style.strokeDashoffset = covered.style.strokeDashoffset = off;
    const hit = k < 160 && m.t > 0; // bumper presses in when it meets something
    bumper.setAttribute('y', hit ? -27 : -31);
    brushes.forEach((p, i) => p.setAttribute('transform', `rotate(${ms * (i ? -0.5 : 0.5)})`));
    steps.forEach((s) => s.classList.toggle('is-on', ms < total && s.dataset.step === m.step));
  }

  let clock = 0, last = 0, seen = false, paused = false, raf = 0;
  function loop(now) {
    clock = (clock + Math.min(50, now - last)) % (total + hold);
    last = now;
    draw(clock);
    raf = requestAnimationFrame(loop);
  }
  function sync() {
    cancelAnimationFrame(raf);
    if (seen && !paused) { last = performance.now(); raf = requestAnimationFrame(loop); }
  }
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; sync(); }, { threshold: 0.25 }).observe(fig);
  btn.hidden = false;
  btn.addEventListener('click', () => { paused = !paused; btn.textContent = paused ? 'Play' : 'Pause'; sync(); });
  bot.setAttribute('transform', `translate(${start.x} ${start.y})`);
}
