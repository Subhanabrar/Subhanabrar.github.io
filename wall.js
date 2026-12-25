/* The room behind everything: a dark wall of cube stickers. They catch the light
   around the pointer, turn over in colour while the cube bursts, and send a ring
   of colour outward each time it is solved. One full-screen shader, no library. */
const canvas = document.getElementById('wall');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** What the rest of the page tells the wall. Positions are in CSS pixels. */
export const wall = {
  burst: 0, cube: [0, 0, 0], ringAt: -99,
  solved(x, y) { this.ringAt = performance.now(); this.from = [x, y]; },
  from: [0, 0],
};

const VERT = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';
const FRAG = `precision highp float;
uniform vec2 uRes, uMouse, uFrom; uniform vec3 uCube;
uniform float uTime, uCell, uScroll, uBurst, uRing, uHot;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 hue(float h) {
  if (h < .2) return vec3(.84, .09, .20);
  if (h < .4) return vec3(.08, .36, .92);
  if (h < .6) return vec3(1., .42, .09);
  if (h < .8) return vec3(0., .68, .42);
  return vec3(1., .80, .06);
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 g = (px + vec2(0., uScroll)) / uCell;
  vec2 id = floor(g), f = fract(g) - .5;
  float h = hash(id + 3.7), h2 = hash(id + 19.1);
  vec2 mid = (id + .5) * uCell - vec2(0., uScroll);

  // turning over during the burst: each sticker goes at its own moment
  float p = clamp(uBurst * 1.7 - h2 * .7, 0., 1.);
  float turn = max(.06, abs(cos(3.14159 * p)));
  if (h < .5) f.y /= turn; else f.x /= turn;

  // rounded sticker with a soft bevel
  vec2 q = abs(f) - .44 + .11;
  float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .11;
  float aa = 1.4 / uCell, face = smoothstep(aa, -aa, d);
  float bevel = smoothstep(-.035, 0., d) * face;

  // three lights: the pointer, the cube, and a faint one from above
  vec2 toM = uMouse - px, toC = uCube.xy - px;
  float m = exp(-dot(uMouse - mid, uMouse - mid) / pow(uCell * 2.1, 2.)) * uHot;
  float c = exp(-dot(toC, toC) / pow(max(uCube.z, 1.) * 1.25, 2.));
  float drift = .5 + .5 * sin(uTime * .35 + h * 40.);
  float sheen = .5 + .5 * dot(normalize(vec2(h - .5, h2 - .5) + .001), f * 1.6);
  vec3 col = vec3(.020, .023, .032);
  col += face * vec3(.017, .020, .029) * (.55 + sheen * .7 + drift * .35);
  col += face * vec3(.085, .10, .145) * c * (.4 + sheen * .8);
  float rimM = max(0., dot(normalize(f + .001), normalize(toM + .001)));
  float rimC = max(0., dot(normalize(f + .001), normalize(toC + .001)));
  col += bevel * (vec3(.05, .06, .085) + vec3(.55, .62, .78) * (m * rimM * .7 + c * rimC * .42));

  // colour: under the pointer, in the solve ring, and mid-turn
  vec3 k = hue(h);
  float r = length(uFrom - mid), at = uRing * 1500.;
  float ring = exp(-pow((r - at) / (uCell * 1.5), 2.)) * exp(-uRing * 1.5);
  float mid2 = sin(3.14159 * p);
  col += face * k * (m * .34 + ring * .55 + mid2 * .5) * (.75 + sheen * .4);
  // now and then one sticker glows on its own
  float solo = pow(max(0., sin(uTime * .22 + h2 * 260.)), 90.) * step(.55, h);
  col += face * k * solo * .13;

  col *= 1. - .35 * smoothstep(.45, 1.1, length(px / uRes - vec2(.55, .45)));
  col += (hash(gl_FragCoord.xy) - .5) / 255.;
  gl_FragColor = vec4(col, 1.);
}`;

const gl = canvas?.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' });
if (gl) {
  const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(prog, 'p'), 2, gl.FLOAT, false, 0, 0);
  const u = {};
  for (const n of ['uRes', 'uMouse', 'uFrom', 'uCube', 'uTime', 'uCell', 'uScroll', 'uBurst', 'uRing', 'uHot']) u[n] = gl.getUniformLocation(prog, n);

  let dpr = 1;
  const resize = () => {
    dpr = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(canvas.clientHeight * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    if (still) draw(0);
  };
  const mouse = { x: innerWidth * 0.3, y: innerHeight * 0.4, tx: innerWidth * 0.3, ty: innerHeight * 0.4, hot: 0, want: 0, at: 0 };
  const near = (e) => { mouse.tx = e.clientX; mouse.ty = e.clientY; mouse.want = 1; mouse.at = performance.now(); };
  addEventListener('pointermove', near, { passive: true });
  addEventListener('pointerdown', near, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { mouse.want = 0; });
  addEventListener('touchend', () => { mouse.want = 0; }, { passive: true });

  function draw(t) {
    mouse.x += (mouse.tx - mouse.x) * 0.14; mouse.y += (mouse.ty - mouse.y) * 0.14;
    if (performance.now() - mouse.at > 1400) mouse.want = 0; // the light fades once the pointer rests
    mouse.hot += (mouse.want - mouse.hot) * 0.06;
    gl.uniform2f(u.uRes, canvas.width, canvas.height);
    gl.uniform2f(u.uMouse, mouse.x * dpr, mouse.y * dpr);
    gl.uniform2f(u.uFrom, wall.from[0] * dpr, wall.from[1] * dpr);
    gl.uniform3f(u.uCube, wall.cube[0] * dpr, wall.cube[1] * dpr, wall.cube[2] * dpr);
    gl.uniform1f(u.uTime, t / 1000);
    gl.uniform1f(u.uCell, Math.max(58, Math.min(96, innerWidth / 15)) * dpr);
    gl.uniform1f(u.uScroll, (scrollY * 0.35 % 100000) * dpr);
    gl.uniform1f(u.uBurst, still ? 0 : wall.burst);
    gl.uniform1f(u.uRing, still ? 9 : (performance.now() - wall.ringAt) / 1000);
    gl.uniform1f(u.uHot, still ? 0 : mouse.hot);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  addEventListener('resize', resize);
  resize();
  if (!still) (function loop(t) { draw(t || 0); requestAnimationFrame(loop); })();
}
