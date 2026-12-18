/* Section titles as solid 3D letters in the cube's scene. They tumble in as you
   scroll and click upright in quarter turns, like layers of a cube.
   The real <h2> stays in the page for layout, search and screen readers. */
const Q = Math.PI / 2;
const DEPTH_Z = -2; // sits behind the cube
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (t) => t * t * (3 - 2 * t);
// n quarter turns that pause between clicks; 1 = all turns still to go, 0 = upright
const clicks = (left, n) => {
  const x = left * n, whole = Math.floor(x);
  return (whole + ease(clamp((x - whole - 0.2) / 0.8))) * Q;
};

export async function createTitles({ THREE, scene, view }, sections, reduce) {
  const font = await (await fetch('assets/fonts/title-glyphs.json')).json();

  const geos = {};
  function geometry(ch) {
    if (geos[ch]) return geos[ch];
    const path = new THREE.ShapePath(), k = 1 / font.em;
    for (const [op, ...a] of font.g[ch].p) {
      const n = a.map((v) => v * k);
      if (op === 'M') path.moveTo(...n);
      else if (op === 'L') path.lineTo(...n);
      else if (op === 'Q') path.quadraticCurveTo(...n);
      else path.bezierCurveTo(...n);
    }
    const g = new THREE.ExtrudeGeometry(path.toShapes(), {
      depth: 0.2, curveSegments: 8, bevelEnabled: true, bevelSize: 0.008, bevelOffset: -0.008, bevelThickness: 0.01, bevelSegments: 2,
    });
    // turn around the middle of the letter
    g.translate(-font.g[ch].w * k / 2, -font.cap * k / 2, -0.1);
    return (geos[ch] = g);
  }

  const mat = (color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.25 });
  const white = mat('#f7f8fa');
  const black = new THREE.MeshStandardMaterial({ color: '#0c0c0e', roughness: 0.75, envMapIntensity: 0.35 });

  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  const titles = sections.filter((s) => s.querySelector('.stage h2')).map((section) => {
    const h2 = section.querySelector('.stage h2');
    const range = document.createRange();
    range.selectNodeContents(h2);
    const lightInk = section.matches('.face-red, .face-blue');
    const group = new THREE.Group();
    group.visible = false;
    scene.add(group);
    let x = 0;
    const letters = [...h2.textContent.trim()].map((ch, i) => {
      const w = font.g[ch].w / font.em;
      const mesh = new THREE.Mesh(geometry(ch), lightInk ? [white, black] : [black, white]);
      group.add(mesh);
      const l = {
        mesh, x: x + w / 2, w, upright: i % 2 === 0, dir: rnd() < 0.5 ? -1 : 1, turns: 2 + Math.floor(rnd() * 2),
        ox: (rnd() - 0.5) * 1.2, oy: (rnd() - 0.5) * 1.6, oz: 0.6 + rnd() * 1.6, flip: 0, hot: false,
      };
      x += w;
      return l;
    });
    return { h2, range, group, letters, width: x, rect: null, left: 1 };
  });

  // passing the pointer over a letter flips it once
  function touch(e) {
    if (reduce.matches) return;
    for (const t of titles) {
      if (!t.group.visible || !t.rect) continue;
      const r = t.rect, inY = e.clientY > r.top + r.height * 0.1 && e.clientY < r.bottom - r.height * 0.1;
      const at = (e.clientX - r.left) / r.width * t.width;
      for (const l of t.letters) {
        const over = inY && Math.abs(at - l.x) < l.w / 2;
        if (over && !l.hot && l.flip < 0.05) l.flip = 1;
        l.hot = over;
      }
    }
  }
  addEventListener('pointermove', touch, { passive: true });
  addEventListener('pointerdown', touch, { passive: true });

  document.documentElement.classList.add('has-titles');

  /* end = where (in screens from the middle) the title rests when you land on it */
  return function update(dt, end, mx, my) {
    const vh = innerHeight, still = reduce.matches;
    const px = (view.halfH * 2 / vh) * ((13 - DEPTH_Z) / 13);
    for (const t of titles) {
      const r = (t.rect = t.range.getBoundingClientRect());
      const p = (r.top + r.height / 2 - vh / 2) / vh;
      t.group.visible = p > -0.95 && p < 1.1;
      if (!t.group.visible) { t.left = still ? 0 : clamp(p > 0 ? 1 : 0); continue; }

      const want = still ? 0 : clamp((p - end - 0.1) / 0.7);
      t.left += (want - t.left) * (still ? 1 : 1 - Math.exp(-dt * 10));
      const size = r.width * px / t.width;
      t.group.position.set((r.left + r.width / 2 - innerWidth / 2) * px, -p * vh * px, DEPTH_Z);
      t.group.scale.setScalar(size);

      const n = t.letters.length;
      t.letters.forEach((l, i) => {
        // each letter starts a beat after the one before it
        const late = (i / n) * 0.45;
        const left = clamp((t.left - 0.45 + late) / 0.55);
        const far = left * left;
        l.flip = Math.max(0, l.flip - dt * 1.7);
        const turn = l.dir * clicks(left, l.turns) + l.dir * ease(l.flip) * Q * 4;
        // leaving: the word rolls away over the top edge
        const leave = still ? 0 : ease(clamp((-p - 0.36 - late * 0.12) / 0.3)) * Q * 0.8;
        l.mesh.position.set(l.x - t.width / 2 + l.ox * far, l.oy * far, l.oz * far);
        l.mesh.rotation.set(
          (l.upright ? turn : 0) - leave + (still ? 0 : my * 0.12),
          (l.upright ? 0 : turn) + (still ? 0 : mx * 0.2),
          0,
        );
      });
    }
  };
}
