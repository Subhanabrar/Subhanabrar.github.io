/* Shared hologram stage for the project pages: see-through glowing solids over a
   projector ring. Drag to turn; it only draws while it is on screen. */
import * as THREE from 'three';

export { THREE };
export const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Home page: many small holograms, one WebGL renderer. Each is drawn off screen
   and copied into its own 2D canvas, so the browser never runs out of contexts. */
let pool = null;
const shared = () => (pool ??= new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' }));

export function createHolo(canvas, { color = '#30d158', camera: cam = [0, 1.6, 9], look = [0, 0, 0], ring = 2.6, ringY = -1.5, fov = 32, close = 1, draggable = true, shared: share = false } = {}) {
  const flat = share ? canvas.getContext('2d') : null;
  const renderer = share ? shared() : new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 80);
  const root = new THREE.Group();
  scene.add(root);

  const tint = new THREE.Color(color), want = new THREE.Color(color);
  const uniforms = { uColor: { value: tint }, uTime: { value: 0 } };
  const fills = (strength = 1) => new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uK: { value: strength } },
    vertexShader: `varying vec3 vN, vV; varying float vY;
      void main() { vec4 w = modelMatrix * vec4(position, 1.); vec4 m = viewMatrix * w;
        vN = normalMatrix * normal; vV = -m.xyz; vY = w.y; gl_Position = projectionMatrix * m; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uTime, uK; varying vec3 vN, vV; varying float vY;
      void main() {
        float rim = pow(1. - abs(dot(normalize(vN), normalize(vV))), 1.8);
        float scan = .78 + .22 * sin(vY * 70. - uTime * 4.);
        float sweep = smoothstep(.12, 0., abs(vY - (mod(uTime * .7, 5.) - 2.)));
        gl_FragColor = vec4(uColor, (.07 + rim * .5 + sweep * .22) * scan * uK);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  const lineMat = (opacity = 0.85) => {
    const m = new THREE.LineBasicMaterial({ transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });
    m.color = tint;
    return m;
  };
  const solid = fills(), edge = lineMat();

  /** A glowing see-through solid with its edges drawn in. */
  function part(geo, { angle = 25, fill = solid, line = edge } = {}) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(geo, fill), new THREE.LineSegments(new THREE.EdgesGeometry(geo, angle), line));
    return g;
  }
  function lines(points, mat = edge) {
    return new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(...p))), mat);
  }

  // projector rings on the floor
  if (ring) {
    const base = new THREE.Group();
    base.position.y = ringY;
    for (const [r, o, n] of [[ring, 0.5, 96], [ring * 0.9, 0.18, 96], [ring * 1.12, 0.3, 48]]) {
      const pts = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, b = ((i + (n === 48 ? 0.5 : 1)) / n) * Math.PI * 2;
        pts.push([Math.cos(a) * r, 0, Math.sin(a) * r], [Math.cos(b) * r, 0, Math.sin(b) * r]);
      }
      base.add(lines(pts, lineMat(o)));
    }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(ring * 0.96, ring * 0.9, 1.5, 64, 1, true), new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying float h; void main() { h = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec3 uColor; varying float h; void main() { gl_FragColor = vec4(uColor, pow(1. - h, 2.) * .1); }',
    }));
    beam.position.y = 0.75;
    base.add(beam);
    scene.add(base);
  }

  const view = { x: 0, y: 0 }; // screen offset of the hologram, in fractions of the canvas
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (flat) {
      const d = Math.min(devicePixelRatio || 1, 1.5), full = renderer.domElement;
      canvas.width = Math.round(w * d); canvas.height = Math.round(h * d);
      if (canvas.width > full.width || canvas.height > full.height) renderer.setSize(Math.max(canvas.width, full.width), Math.max(canvas.height, full.height), false);
    } else {
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
    }
    camera.aspect = w / h;
    // step back on narrow screens so the whole model stays in frame
    const back = Math.max(1, 1.25 / camera.aspect) * (camera.aspect < 1.4 ? close : 1);
    camera.position.set(cam[0] * back, cam[1] * back, cam[2] * back);
    camera.lookAt(...look);
    camera.setViewOffset(w, h, -view.x * w, -view.y * h, w, h);
    camera.updateProjectionMatrix();
  }

  canvas.addEventListener('mousedown', (e) => e.preventDefault()); // dragging should not select the text
  const turn = { x: 0, y: 0, tx: 0, ty: 0 };
  let grab = null;
  if (draggable) {
    canvas.style.touchAction = 'pan-y';
    canvas.addEventListener('pointerdown', (e) => { grab = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      if (!grab) return;
      turn.ty += (e.clientX - grab[0]) * 0.008;
      turn.tx = Math.max(-0.5, Math.min(0.9, turn.tx + (e.clientY - grab[1]) * 0.005));
      grab = [e.clientX, e.clientY];
    });
    for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { grab = null; });
  }

  let after = null;
  function draw() {
    if (!flat) { renderer.render(scene, camera); return; }
    const w = canvas.width, h = canvas.height;
    renderer.setViewport(0, 0, w, h);
    renderer.setScissor(0, 0, w, h);
    renderer.setScissorTest(true);
    renderer.render(scene, camera);
    flat.clearRect(0, 0, w, h);
    flat.drawImage(renderer.domElement, 0, renderer.domElement.height - h, w, h, 0, 0, w, h);
    after?.(flat, w, h, w / canvas.clientWidth);
  }

  let seen = false, last = 0, onFrame = () => {};
  function loop(now) {
    if (!seen) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!still) uniforms.uTime.value += dt;
    tint.lerp(want, still ? 1 : 1 - Math.exp(-dt * 9));
    turn.x += (turn.tx - turn.x) * 0.15; turn.y += (turn.ty - turn.y) * 0.15;
    onFrame(dt, uniforms.uTime.value, turn);
    draw();
    requestAnimationFrame(loop);
  }
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([e]) => {
    const was = seen;
    seen = e.isIntersecting;
    if (seen && !was) { last = performance.now(); requestAnimationFrame(loop); }
  }).observe(canvas);

  return {
    scene, root, camera, part, lines, fills, lineMat, tint, turn, uniforms,
    place: (x, y) => { view.x = x; view.y = y; resize(); },
    setColor: (c) => want.set(c),
    frame: (fn) => { onFrame = fn; },
    after: (fn) => { after = fn; }, // extra 2D drawing on top (shared canvases only)
  };
}
