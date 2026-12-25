/* Hologram models used in more than one place. */
import { THREE } from './holo.js';
import { POSES, BONES } from './hand.js';

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const loop = (...p) => p.flatMap((a, i) => [a, p[(i + 1) % p.length]]);

/** Laptop with a hinged lid and a webcam whose view shows as a cone. */
export function makeLaptop({ part, lines, lineMat }) {
  const laptop = new THREE.Group(), faint = lineMat(0.35);
  laptop.add(part(box(3.3, 0.14, 2.15)));
  const keys = [];
  for (let r = 0; r < 5; r++) for (let k = 0; k < 13; k++) {
    const x = -1.42 + k * 0.22, z = -0.78 + r * 0.22, w = 0.17;
    keys.push(...loop([x, 0.08, z], [x + w, 0.08, z], [x + w, 0.08, z + w], [x, 0.08, z + w]));
  }
  laptop.add(lines(keys, faint), lines(loop([-0.5, 0.08, 0.45], [0.5, 0.08, 0.45], [0.5, 0.08, 0.98], [-0.5, 0.08, 0.98]), faint));
  const hinge = new THREE.Group();
  hinge.position.set(0, 0.09, -1.05);
  laptop.add(hinge);
  const lid = part(box(3.3, 2.1, 0.08));
  lid.position.y = 1.05;
  hinge.add(lid, lines(loop([-1.52, 0.14, 0.05], [1.52, 0.14, 0.05], [1.52, 1.93, 0.05], [-1.52, 1.93, 0.05]), faint));
  const lens = part(new THREE.SphereGeometry(0.05, 12, 8), { angle: 90 });
  lens.position.set(0, 2.02, 0.06);
  hinge.add(lens);
  const [x, y, z] = [1.5, 0.95, 2.6], c = [[x, y, z], [-x, y, z], [-x, -y, z], [x, -y, z]];
  const cone = new THREE.Group();
  cone.add(lines([...c.flatMap((p) => [[0, 0, 0], p]), ...loop(...c)], lineMat(0.45)));
  cone.position.copy(lens.position);
  hinge.add(cone);
  return { laptop, hinge, cone, lid: (open) => { hinge.rotation.x = -0.28 + (1 - open) * 1.84; } };
}

/** One hand made of the 21 landmarks the camera tracks. */
export function makeHand(holo, mirror = 1) {
  const amber = new THREE.Color('#ffb340'), PALM = [0, 1, 5, 9, 13, 17];
  const joint = new THREE.SphereGeometry(0.052, 14, 10), bone = new THREE.CylinderGeometry(0.03, 0.03, 1, 8, 1, true);
  const skin = holo.fills(1.9), dot = new THREE.MeshBasicMaterial({ color: '#f2fbff' }), tip = new THREE.MeshBasicMaterial({ color: amber });
  const up = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
  const g = new THREE.Group();
  const bones = BONES.map(() => { const m = new THREE.Mesh(bone, skin); g.add(m); return m; });
  const dots = POSES.palm.map(() => { const m = new THREE.Mesh(joint, dot); g.add(m); return m; });
  const geo = new THREE.BufferGeometry(); // palm outline drawn as see-through glass
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PALM.length * 3), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]);
  g.add(new THREE.Mesh(geo, holo.fills(1.5)));
  const link = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)), new THREE.LineBasicMaterial({ color: amber }));
  for (const o of [link, ...bones, ...dots]) o.frustumCulled = false;
  g.add(link);
  holo.root.add(g);
  const now = POSES.palm.map(([x, y]) => [x, y, 0]);
  return {
    g,
    update(target, hot, k) {
      now.forEach((p, i) => {
        const f = Math.floor((i - 1) / 4), base = target[f * 4 + 1], len = i ? Math.hypot(target[i][0] - base[0], target[i][1] - base[1]) : 0;
        // curled fingers come forward, open ones lie nearly flat
        const curl = i > 4 && target[f * 4 + 4][1] > target[f * 4 + 2][1] ? 1 : 0;
        const z = i === 0 ? 0 : f === 0 ? 22 + ((i - 1) % 4) * 5 : curl ? [4, 26, 40, 34][(i - 1) % 4] : Math.sin(len / 40) * 5;
        p[0] += (target[i][0] - p[0]) * k; p[1] += (target[i][1] - p[1]) * k; p[2] += (z - p[2]) * k;
      });
      const at = (i, v) => v.set((now[i][0] - 100) / 62 * mirror, (120 - now[i][1]) / 62, now[i][2] / 62);
      dots.forEach((m, i) => { at(i, m.position); const h = hot.includes(i); m.material = h ? tip : dot; m.scale.setScalar(h ? 1.7 : 1); });
      BONES.forEach(([i, j], n) => {
        at(i, a); at(j, b); d.subVectors(b, a);
        const m = bones[n], L = d.length();
        m.position.copy(a).addScaledVector(d, 0.5); m.scale.set(1, L, 1);
        if (L > 1e-4) m.quaternion.setFromUnitVectors(up, d.divideScalar(L));
      });
      PALM.forEach((i, n) => { at(i, a); geo.attributes.position.setXYZ(n, a.x, a.y, a.z); });
      geo.attributes.position.needsUpdate = true; geo.computeVertexNormals();
      link.visible = hot.length === 2;
      if (link.visible) { const q = link.geometry.attributes.position; hot.forEach((i, n) => { at(i, a); q.setXYZ(n, a.x, a.y, a.z); }); q.needsUpdate = true; }
    },
  };
}
