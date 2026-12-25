/* The 3D cube. Knows how to turn layers, burst apart and face a side;
   main.js decides when. World axes: x right, y up, z toward the viewer. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from './assets/vendor/RoundedBoxGeometry.js';
import { RoomEnvironment } from './assets/vendor/RoomEnvironment.js';

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const euler = (x, y) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, 0));

// view = rotation that brings this face to the front, label upright
export const FACES = {
  U: { n: Y.clone(),          view: euler(Math.PI / 2, 0),  color: '#f3f4f6', ink: '#121214', label: 'Home' },
  R: { n: X.clone(),          view: euler(0, -Math.PI / 2), color: '#b90f2b', ink: '#ffffff', label: 'Coursework' },
  B: { n: Z.clone().negate(), view: euler(0, Math.PI),      color: '#0b4fc0', ink: '#ffffff', label: 'Projects' },
  L: { n: X.clone().negate(), view: euler(0, Math.PI / 2),  color: '#ff6a13', ink: '#121214', label: 'Experience' },
  F: { n: Z.clone(),          view: euler(0, 0),            color: '#00a564', ink: '#121214', label: 'Skills' },
  D: { n: Y.clone().negate(), view: euler(-Math.PI / 2, 0), color: '#ffd500', ink: '#121214', label: 'Contact' },
};

function roundedSquare(size, r) {
  const h = size / 2, s = new THREE.Shape();
  s.moveTo(-h + r, -h);
  s.lineTo(h - r, -h); s.quadraticCurveTo(h, -h, h, -h + r);
  s.lineTo(h, h - r);  s.quadraticCurveTo(h, h, h - r, h);
  s.lineTo(-h + r, h); s.quadraticCurveTo(-h, h, -h, h - r);
  s.lineTo(-h, -h + r); s.quadraticCurveTo(-h, -h, -h + r, -h);
  return s;
}

function labelTexture(text, ink) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fontStretch = 'expanded'; let px = 120;
  do { g.font = `600 ${px}px Saira, sans-serif`; px -= 4; } while (g.measureText(text).width > 440);
  g.fillText(text, 256, 262);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function createCube(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 60);
  camera.position.z = 13;

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.7;
  const key = new THREE.DirectionalLight('#ffffff', 2.4);
  key.position.set(-3, 5, 8);
  scene.add(key);
  // cool light from behind, so the black plastic stands off the dark wall
  const rim = new THREE.DirectionalLight('#a9c4ff', 3.2);
  rim.position.set(6, 3, -6);
  scene.add(rim);

  // ---------- 26 cubies ----------
  const root = new THREE.Group();
  scene.add(root);
  const bodyGeo = new RoundedBoxGeometry(0.985, 0.985, 0.985, 4, 0.1);
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#1a1b20', roughness: 0.3 });
  const stickerGeo = new THREE.ExtrudeGeometry(roundedSquare(0.8, 0.13), {
    depth: 0.012, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.012, bevelSegments: 3, curveSegments: 8,
  });
  const labelGeo = new THREE.PlaneGeometry(0.8, 0.8);
  const stickerMats = {};
  for (const [k, f] of Object.entries(FACES)) {
    stickerMats[k] = new THREE.MeshPhysicalMaterial({ color: f.color, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.2 });
  }

  // fixed seed, so every burst has the same composed scatter
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  const cubies = [];
  const labels = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    if (!x && !y && !z) continue;
    const g = new THREE.Group();
    g.add(new THREE.Mesh(bodyGeo, bodyMat));
    const pos = new THREE.Vector3(x, y, z);
    for (const [k, f] of Object.entries(FACES)) {
      if (pos.dot(f.n) < 0.5) continue;
      const turn = f.view.clone().invert();
      const st = new THREE.Mesh(stickerGeo, stickerMats[k]);
      st.quaternion.copy(turn);
      st.position.copy(f.n).multiplyScalar(0.482);
      st.userData.face = k;
      g.add(st);
      if (pos.lengthSq() === 1) {
        const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
        const lb = new THREE.Mesh(labelGeo, mat);
        lb.quaternion.copy(turn);
        lb.position.copy(f.n).multiplyScalar(0.512);
        lb.visible = false;
        g.add(lb);
        labels.push([mat, f, lb]);
      }
    }
    root.add(g);
    cubies.push({
      g, pos, quat: new THREE.Quaternion(),
      reach: 0.75 + rnd() * 0.9,
      spinAxis: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(),
      spin: (rnd() < 0.5 ? -1 : 1) * (1.5 + rnd() * 3),
    });
  }
  document.fonts.load('600 100px Saira').catch(() => {}).then(() => {
    for (const [mat, f, lb] of labels) { mat.map = labelTexture(f.label, f.ink); mat.needsUpdate = true; lb.visible = true; }
  });

  // ---------- layer turns ----------
  const inLayer = (c, axis) => c.pos.dot(axis) > 0.5;
  let turning = null; // { axis, angle }

  function commit(axis, sign) {
    const q = new THREE.Quaternion().setFromAxisAngle(axis, sign * Math.PI / 2);
    for (const c of cubies) {
      if (!inLayer(c, axis)) continue;
      c.pos.applyQuaternion(q).round();
      c.quat.premultiply(q).normalize();
    }
  }
  function reset() {
    let i = 0;
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      if (!x && !y && !z) continue;
      cubies[i].pos.set(x, y, z);
      cubies[i++].quat.identity();
    }
  }

  // ---------- per-frame pose ----------
  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v = new THREE.Vector3(), axis2 = new THREE.Vector3();

  /* burst 0..1 scatters the cubies; scrub turns the top row of the face in view */
  function pose({ burst, scrub, scrubFace }) {
    const layer = turning ? turning.axis : axis2.copy(Y).applyQuaternion(q2.copy(FACES[scrubFace].view).invert()).round();
    const angle = turning ? turning.angle : scrub;
    q1.setFromAxisAngle(layer, angle);
    for (const c of cubies) {
      const moves = angle !== 0 && inLayer(c, layer);
      c.g.position.copy(c.pos);
      c.g.quaternion.copy(c.quat);
      if (moves) { c.g.position.applyQuaternion(q1); c.g.quaternion.premultiply(q1); }
      if (burst > 0.0005) {
        v.copy(c.g.position).normalize().multiplyScalar(burst * c.reach * 3.4);
        c.g.position.add(v);
        q2.setFromAxisAngle(c.spinAxis, burst * c.spin);
        c.g.quaternion.premultiply(q2);
      }
    }
  }

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(clientX, clientY) {
    ndc.set((clientX / innerWidth) * 2 - 1, -(clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(root, true)[0];
    if (!hit) return null;
    const st = hit.object.parent.children.filter((o) => o.userData.face)
      .sort((a, b) => a.getWorldPosition(new THREE.Vector3()).distanceToSquared(hit.point) - b.getWorldPosition(new THREE.Vector3()).distanceToSquared(hit.point))[0];
    return st ? st.userData.face : null;
  }

  const view = { halfW: 1, halfH: 1 };
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    view.halfH = Math.tan(THREE.MathUtils.degToRad(17.5)) * camera.position.z;
    view.halfW = view.halfH * camera.aspect;
  }

  return {
    THREE, scene, root, view, resize, pose, pick, commit, reset,
    axes: Object.values(FACES).map((f) => f.n),
    setTurn: (t) => { turning = t; },
    render: () => renderer.render(scene, camera),
  };
}
