/* Moving type. Without this file (or with reduced motion) every word is simply there.
   [data-letters]  letters turn upright one after another
   [data-words]    words light up as you scroll them into reading height
   [data-acts]     steps light up one at a time
   .flipper        the end of a sentence turns over like a layer of the cube */
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x) => Math.min(1, Math.max(0, x));

function split(el, by) {
  const sr = document.createElement('span');
  sr.className = 'sr'; sr.textContent = el.textContent.trim().replace(/\s+/g, ' ');
  // a word can be made of several pieces, like <code>howLong()</code> followed by a comma
  const list = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let word = null;
  while (walk.nextNode()) {
    const n = walk.currentNode, tag = n.parentElement === el ? null : n.parentElement;
    for (const bit of n.data.split(/(\s+)/)) {
      if (!bit) continue;
      if (!bit.trim()) { word = null; continue; }
      if (!word) list.push(word = []);
      word.push([bit, tag]);
    }
  }
  const show = document.createElement('span');
  show.setAttribute('aria-hidden', 'true');
  const bits = [];
  list.forEach((pieces, i) => {
    if (i) show.append(' ');
    const w = document.createElement('span');
    w.className = 'w';
    if (by === 'word') bits.push(w);
    for (const [text, tag] of pieces) {
      const box = tag ? tag.cloneNode(false) : w;
      if (tag) w.append(box);
      if (by === 'word') { box.append(text); continue; }
      for (const ch of text) { const l = document.createElement('span'); l.className = 'l'; l.textContent = ch; l.style.setProperty('--i', bits.length); box.append(l); bits.push(l); }
    }
    show.append(w);
  });
  el.replaceChildren(sr, show);
  return bits;
}

if (!still) {
  // ---------- titles ----------
  const seen = new IntersectionObserver((list) => {
    for (const e of list) if (e.isIntersecting) { e.target.classList.add('is-in'); seen.unobserve(e.target); }
  }, { rootMargin: '0px 0px -12% 0px' });
  for (const el of document.querySelectorAll('[data-letters]')) {
    const letters = split(el, 'letter');
    el.classList.add('letters');
    document.fonts.ready.then(() => seen.observe(el));
    if (matchMedia('(hover: hover)').matches) swell(el, letters);
  }

  // letters near the pointer grow heavier, like something pressing on them
  function swell(el, letters) {
    const now = letters.map(() => 0);
    let at = null, running = false;
    const step = () => {
      let busy = !!at;
      const boxes = at ? letters.map((l) => l.getBoundingClientRect()) : null;
      letters.forEach((l, i) => {
        let want = 0;
        if (at) { const r = boxes[i], d = Math.hypot(at[0] - r.left - r.width / 2, at[1] - r.top - r.height / 2); want = Math.exp(-((d / (r.height * 0.75)) ** 2)); }
        now[i] += (want - now[i]) * 0.14;
        if (now[i] > 0.004) busy = true; else now[i] = 0;
        l.style.setProperty('--press', now[i].toFixed(3));
      });
      running = busy;
      if (busy) requestAnimationFrame(step);
    };
    el.addEventListener('pointermove', (e) => { at = [e.clientX, e.clientY]; if (!running) { running = true; requestAnimationFrame(step); } });
    el.addEventListener('pointerleave', () => { at = null; });
  }

  // ---------- words that light up with the scroll ----------
  const reads = [...document.querySelectorAll('[data-words]')].map((el) => ({ el, words: split(el, 'word'), last: -1 }));
  for (const r of reads) r.el.classList.add('words');
  let queued = false;
  const light = () => {
    queued = false;
    const vh = innerHeight, end = document.documentElement.scrollHeight - vh - scrollY < 40;
    const boxes = reads.map((r) => r.el.getBoundingClientRect());
    reads.forEach((r, n) => {
      const b = boxes[n];
      const p = end ? 1 : clamp((vh * 0.96 - b.top) / (vh * 0.16 + b.height * 0.8));
      if (p === r.last) return;
      r.last = p;
      const count = r.words.length, spread = Math.min(8, count);
      r.words.forEach((w, i) => w.style.setProperty('--on', clamp((p * (count + spread) - i) / spread).toFixed(2)));
    });
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(light); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  if (reads.length) light();

  // ---------- step lists: the one you are reading is lit ----------
  const small = matchMedia('(max-width: 760px)');
  for (const acts of document.querySelectorAll('[data-acts]')) {
    const items = [...acts.children], pinned = acts.dataset.acts === 'pinned'; // a hologram sits above the text on phones
    let now = -1;
    const read = () => {
      const mid = innerHeight * (pinned && small.matches ? 0.68 : 0.52);
      const gaps = items.map((li) => { const r = li.getBoundingClientRect(); return Math.abs(r.top + r.height / 2 - mid); });
      const best = gaps.indexOf(Math.min(...gaps));
      if (best === now) return;
      now = best;
      items.forEach((li, i) => { li.classList.toggle('is-now', i === best); li.classList.toggle('is-past', i < best); });
      acts.dispatchEvent(new CustomEvent('act', { detail: best }));
    };
    document.documentElement.classList.add('has-story');
    addEventListener('scroll', read, { passive: true });
    addEventListener('resize', read);
    read();
  }

  // ---------- "I build ..." ----------
  for (const box of document.querySelectorAll('.flipper')) {
    const faces = [...box.children];
    let i = 0, hold = false, shown = true;
    box.classList.add('is-live');
    faces[0].classList.add('is-front');
    box.parentElement.addEventListener('pointerenter', () => { hold = true; });
    box.parentElement.addEventListener('pointerleave', () => { hold = false; });
    new IntersectionObserver(([e]) => { shown = e.isIntersecting; }).observe(box);
    setTimeout(() => setInterval(() => {
      if (hold || !shown || document.hidden) return;
      faces.forEach((f) => f.classList.remove('is-gone'));
      faces[i].classList.replace('is-front', 'is-gone');
      i = (i + 1) % faces.length;
      faces[i].classList.add('is-front');
    }, 2800), 2200);
  }
}
document.documentElement.classList.add('text-ready');
