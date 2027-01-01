// The gorge of Lavender Evening: two walls of rock sixty metres high, bright water at their feet, the bridge one rides over and the viaduct of the railway further down, waterfalls
// that come over the edge, and, when one stands in the middle and has the sun at one's back, a rainbow. The evening sun shines right through it, from one end to the other.
import * as THREE from 'three';
import { Kit, IRON } from '../world/kit.js';
import { U, AERIAL_GLSL, GRID_GLSL } from '../world/shared.js';
import { contour, walls } from './cliffs.js';
import { createFalls } from './falls.js';
import { COLS, TAU, X, clamp, dice, ease, lerp } from './lay.js';
import { CUT, DARK, OAK, PALE, plate } from './masonry.js';
import { LIME, PAINT, SETT, STONE, WOOD, sheet } from './things.js';

const shade = (c, k) => c.map((v) => v * k);
/** a high bridge of stone on tall piers that get wider, step by step, towards their feet; from a to b along `way`. arches: how many; pier: how thick one is along the way; width: of the whole; under: how much
 *  stone there is above an arch; foot(s, o): how far down the stones go there; band: metres from one step of a pier to the next; rail: a railway runs over it -> [the stones, the iron on top: a row beside the
 *  road, so it throws no shadow] */
export function highBridge(way, a, b, { arches, pier, width, under = 1.5, foot, band = 13, lap = 2.5, rail = false, col = PALE, low = 0.50 }) {
  const K = new Kit(), I = new Kit(), t = (b - a) / arches, half = width / 2, r = (t - pier) / 2, N = Math.max(12, Math.round(r * 1.3)), P = (s, o, y) => { const q = way.at(s, o); return [q.x, y, q.z]; }, top = (s) => way.at(s, 0).y, ring = Math.min(1.25, 0.55 + r * 0.045);
  for (let i = 0; i < arches; i++) { // over every arch: the two faces, the stones round it, and what one sees from below
    const m = a + (i + 0.5) * t, spring = top(m) - under - r, X_ = []; for (let k = 0; k <= N; k++) { const q = Math.PI * k / N; X_.push([m - Math.cos(q) * r, spring + Math.sin(q) * r]); }
    for (const s of [1, -1]) {
      const face = (p, q, y0, y1, z0, z1, c = col, kind = LIME, out = 0) => { const A = P(p, s * (half + out), y0), B = P(q, s * (half + out), z0), C = P(q, s * (half + out), z1), D = P(p, s * (half + out), y1); if (s > 0) K.face(A, B, C, D, c, kind, { uv: [p, y1, q, y0] }); else K.face(B, A, D, C, c, kind, { uv: [p, y1, q, y0] }); };
      for (let k = 0; k < N; k++) face(X_[k][0], X_[k + 1][0], X_[k][1], top(X_[k][0]), X_[k + 1][1], top(X_[k + 1][0])); face(m - t / 2, m - r, spring, top(m - t / 2), spring, top(m - r)); face(m + r, m + t / 2, spring, top(m + r), spring, top(m + t / 2));
      const n = N + 5; for (let k = 0; k < n; k++) { const q = (c, g) => { const e = Math.PI * c / n; return P(m - Math.cos(e) * (r + g), s * (half + 0.07), spring + Math.sin(e) * (r + g)); }, A = q(k + 0.03, 0), B = q(k + 0.97, 0), C = q(k + 0.97, ring), D = q(k + 0.03, ring), c = shade(CUT, 0.90 + 0.22 * ((k * 0.618 + i * 0.37) % 1)); if (s > 0) K.face(A, B, C, D, c, STONE); else K.face(B, A, D, C, c, STONE); }
    }
    sheet(K, [-half, half].map((o) => X_.map(([s, y]) => P(s, o, y))), shade(col, 0.86), LIME, (k, j) => [j * width, k * (Math.PI * r / N)]);
  }
  for (let i = 0; i <= arches; i++) { // the piers
    const s = a + i * t, c = way.at(s, 0), spring = top(clamp(s, a + t / 2, b - t / 2)) - under - r, end = i === 0 || i === arches, floor = Math.min(...[-1, 0, 1].flatMap((o) => [-1, 1].map((e) => foot(s + e * pier * 0.5, o * half)))) - 1.5; let y1 = spring, k = 0;
    K.at(c.x, 0, c.z, c.yaw, () => { K.box(width + 0.5, 0.45, pier + 0.5, 0, spring - 0.05, 0, CUT, STONE);
      while (y1 > floor && k < 9) { const y0 = Math.max(floor, y1 - band), w = half + 0.34 * k, d = pier / 2 + 0.26 * k; for (let e = 0; e < 4; e++) K.at(0, 0, 0, e * Math.PI / 2, () => { const u = e % 2 ? d : w, z = e % 2 ? w : d; plate(K, -u, u, y0, y1, shade(col, 1 - 0.03 * k), LIME, z, e * 5 + i * 3); }); if (y0 > floor + 1) K.box(w * 2 + 0.95, 0.40, d * 2 + 0.80, 0, y0 - 0.05, 0, CUT, STONE); y1 = y0; k++; if (end && k > 2) break; } });
  }
  // on top: what one goes over, a low wall on both sides and the iron on it
  const L = b - a + 2 * lap, m = Math.round(L / 2.5), at = (i) => a - lap + L * i / m; { const rows = []; for (let i = 0; i <= m; i++) { const s = at(i), y = top(s) - 0.02; rows.push([half, half / 2, 0, -half / 2, -half].map((o) => P(s, o, y - (rail ? 0.34 : 0)))); } sheet(K, rows, rail ? [0.235, 0.205, 0.165] : [0.385, 0.335, 0.262], rail ? PAINT : SETT, (i, j) => [at(j), i * half / 2]); }
  for (const s of [1, -1]) {
    for (const [p, q] of [[a - lap, a], [b, b + lap]]) { const A = P(p, s * half, top(p) - 3), E = P(q, s * half, top(q) - 3), C = P(q, s * half, top(q)), D = P(p, s * half, top(p)); if (s > 0) K.face(A, E, C, D, col, LIME); else K.face(E, A, D, C, col, LIME); }
    for (let i = 0; i < m; i++) { const p = at(i), q = at(i + 1), c = way.at((p + q) / 2, s * (half - 0.16)), g = -Math.atan((top(q) - top(p)) / (q - p)), y = top((p + q) / 2); K.at(c.x, y, c.z, c.yaw, () => { K.box(0.44, low + 0.36, q - p + 0.02, 0, low / 2 - 0.18, 0, col, LIME, { rx: g }); K.box(0.60, 0.13, q - p + 0.02, 0, low + 0.06, 0, CUT, STONE, { rx: g }); K.box(0.50, 0.30, q - p + 0.02, s * 0.26, -0.42, 0, CUT, STONE, { rx: g }); }); }
    const posts = Math.round(L / 5); for (let i = 0; i <= posts; i++) { const e = a - lap + L * i / posts, p = P(e, s * (half - 0.16), top(e) + low + 0.1); I.rod(p, [p[0], p[1] + 0.58, p[2]], 0.026, DARK, IRON, 5); I.ball(0.045, p[0], p[1] + 0.60, p[2], DARK, IRON, 6, 4); if (i < posts) { const e2 = a - lap + L * (i + 1) / posts, q = P(e2, s * (half - 0.16), top(e2) + low + 0.1); for (const h of [0.26, 0.54]) I.rod([p[0], p[1] + h, p[2]], [q[0], q[1] + h, q[2]], 0.016, DARK, IRON, 4); } }
    for (const e of [a - lap + 0.5, b + lap - 0.5]) { const c = way.at(e, s * (half - 0.05)), y = top(e); K.at(c.x, y, c.z, c.yaw, () => { K.box(1.10, 2.6, 1.10, 0, 0.15, 0, col, LIME); K.box(1.34, 0.18, 1.34, 0, 1.52, 0, CUT, STONE); K.lathe([[0.02, 0.62], [0.16, 0.56], [0.34, 0.30], [0.36, 0.10], [0.22, 0]], 0, 1.60, 0, CUT, STONE, 10); }); }
  }
  return [K, I];
}
/** rails on their bed of stones from t0 to t1 along `way` (its height is the top of the rails) -> [the bed and the rails, what one sleeper looks like, where they lie] */
export function track(way, t0, t1, bed = true) {
  const K = new Kit(), n = Math.round((t1 - t0) / 4), at = (i) => t0 + (t1 - t0) * i / n, P = (s, o, y) => { const q = way.at(s, o); return [q.x, q.y + y, q.z]; }, rows = (list) => { const R = []; for (let i = 0; i <= n; i++) R.push(list.map(([o, y]) => P(at(i), o, y))); return R; };
  if (bed) sheet(K, rows([[2.3, -0.62], [1.45, -0.20], [0, -0.17], [-1.45, -0.20], [-2.3, -0.62]]), [0.235, 0.205, 0.165], PAINT, (i, j) => [at(j), i]);
  for (const s of [1, -1]) { sheet(K, rows([[s * 0.62 + 0.065, -0.15], [s * 0.62 + 0.035, -0.02], [s * 0.62 + 0.035, 0], [s * 0.62 - 0.035, 0], [s * 0.62 - 0.035, -0.02], [s * 0.62 - 0.065, -0.15]]), [0.20, 0.135, 0.095], IRON, (i, j) => [at(j), i * 0.1], { smooth: false }); }
  const tie = new Kit(); tie.box(2.05, 0.13, 0.24, 0, -0.17, 0, shade(OAK, 0.8), WOOD); const list = []; for (let s = t0 + 0.4; s < t1; s += 0.74) { const q = way.at(s, 0); list.push({ x: q.x, y: q.y, z: q.z, yaw: q.yaw }); } return [K, tie, list];
}

// ---------------------------------------------------------------- the water at the bottom
const WATER = /* glsl */`
#include <common>
uniform sampler2D uNoise; uniform float uDT, uSunI; uniform vec3 uSkyAmb, uSunDir; ${AERIAL_GLSL} ${GRID_GLSL}
varying vec4 vA; varying vec3 vW;   // which way it flows and how fast (m/s), how deep it is, how much of it is foam
vec4 stream(float k, float o) { float t = uDT * 0.33 + o, a = fract(t), b = fract(t + 0.5); vec2 d = vA.xy * 3.0; return mix(texture2D(uNoise, (vW.xz - d * (a - 0.5)) * k + o), texture2D(uNoise, (vW.xz - d * (b - 0.5)) * k + o + 0.37), abs(a - 0.5) * 2.0); }
void main() {
  vec3 V = normalize(vW - cameraPosition); float dist = distance(vW, cameraPosition), near = 1.0 - smoothstep(60.0, 260.0, dist); vec4 a = stream(0.090, 0.0), b = stream(0.31, 0.21), c = stream(0.022, 0.43); vec2 s = (a.rg - 0.5) * 0.34 + (b.gr - 0.5) * 0.30 * near; vec3 N = normalize(vec3(s.x, 1.0, s.y)), R = reflect(V, N); R.y = abs(R.y);
  float sun = bakedSun(vW), f = 0.02 + 0.98 * pow(1.0 - clamp(dot(-V, N), 0.0, 1.0), 5.0); vec3 S = uSunColor * uSunI * 0.3183, body = mix(vec3(0.150, 0.560, 0.500), vec3(0.018, 0.250, 0.270), smoothstep(0.15, 2.3, vA.z + 0.9 * (c.g - 0.5)));   // milky, as water is that has just left the mountains
  vec3 col = body * (S * (0.10 + 0.34 * sun) + uSkyAmb * 0.95), rock = vec3(0.40, 0.31, 0.21) * (S * 0.42 * sun + uSkyAmb * 0.6), sky = skyLUT(vec3(R.x, max(R.y, 0.05), R.z)); col = mix(col, mix(rock, sky, smoothstep(0.34, 0.62, R.y + 0.3 * (a.b - 0.5))), f);
  float w = a.g * 0.5 + b.g * 0.5 + 0.20 * (b.b - 0.5), foam = smoothstep(0.72 - 0.56 * vA.w, 0.94 - 0.50 * vA.w, w) * (0.35 + 0.65 * vA.w) + smoothstep(0.34, 0.06, vA.z) * smoothstep(0.40, 0.62, w) * 0.7; col = mix(col, vec3(0.93, 0.95, 0.94) * (S * (0.14 + 0.44 * sun) + uSkyAmb), clamp(foam, 0.0, 1.0) * 0.9);
  vec3 H = normalize(uSunDir - V); col += S * sun * pow(max(dot(N, H), 0.0), 420.0) * 26.0 * near; gl_FragColor = vec4(applyAerial(col, vW), 1.0);
}`;
function gorgeWater(G, uni) {
  const { gorge: C, h, DEEP } = G, A = C.axis, P = [], F = [], I = [], id = new Map(), tan = A.map((_, i) => { const a = A[clamp(i - 3, 0, A.length - 1)], b = A[clamp(i + 3, 0, A.length - 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }), foot = C.falls.map((f) => ({ x: f.x - f.u * 11, z: f.z - f.v * 11, big: f.big, w: f.w })), n = G.D.n;
  const point = (k) => { let q = id.get(k); if (q !== undefined) return q; const x = X(k % COLS), z = X(Math.floor(k / COLS)), i = Math.max(0, C.I[k]), t = tan[i]; let still = 0, foam = 0.55 * ease(0.10, 0.48, n(i / 13 + 2.2, 5.1)); for (const f of foot) { const d = Math.hypot(x - f.x, z - f.z), R = f.big ? 34 : 9; foam = Math.max(foam, ease(R, R * 0.12, d)); if (f.big) still = Math.max(still, ease(46, 20, d)); } P.push(x, DEEP, z); const v = lerp(2.3 + 2.2 * foam, 0.5, still); F.push(t[0] * v, t[1] * v, DEEP - h[k], foam); q = P.length / 3 - 1; id.set(k, q); return q; };
  for (let j = 0; j + 1 < COLS; j++) for (let i = 0; i + 1 < COLS; i++) { const k = j * COLS + i; if (C.D[k] > 60) continue; const c = [k, k + 1, k + COLS, k + COLS + 1]; if (Math.min(...c.map((q) => h[q])) > DEEP + 0.1) continue; const [a, b, d, e] = c.map(point); I.push(a, d, b, b, d, e); }
  // what comes to the edge of the two great falls: a brook between the fields
  for (const f of C.falls) { if (!f.big) continue; const o0 = P.length / 3, m = 20; for (let j = 0; j <= m; j++) for (let i = 0; i < 5; i++) { const a = -1.5 + (j / m) * 72, o = (i / 4 - 0.5) * (f.w + 1.5) * (1 - 0.45 * j / m) + 2.2 * n(a / 19, f.x) * ease(4, 20, a), x = f.x + f.u * a - f.v * o, z = f.z + f.v * a + f.u * o; P.push(x, f.y - 0.05 + a * 0.004, z); F.push(-f.u * 2.6, -f.v * 2.6, 0.5 * (1 - Math.abs(i / 2 - 1) * 0.6), 0.5 * ease(8, 0, a)); } for (let j = 0; j < m; j++) for (let i = 0; i < 4; i++) { const a = o0 + j * 5 + i; I.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aA', new THREE.Float32BufferAttribute(F, 4)); g.setIndex(I); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U, ...uni }, side: THREE.DoubleSide, vertexShader: 'attribute vec4 aA; varying vec4 vA; varying vec3 vW; void main() { vA = aA; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', fragmentShader: WATER })); m.name = 'gorge water'; return m;
}

// ---------------------------------------------------------------- the rainbow: 42 degrees round the place where your own shadow falls, and a fainter one outside it the other way round
function rainbow(G, uni) {
  const n = 96, P = [], Q = [], I = []; for (let i = 0; i <= n; i++) for (const e of [0, 1]) { const a = i / n * TAU; P.push(Math.cos(a), Math.sin(a), 0); Q.push(e, i / n); } for (let i = 0; i < n; i++) { const a = i * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(Q, 2)); g.setIndex(I);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U, ...uni, uBow: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: 'varying vec2 vQ; varying vec3 vW; uniform vec3 uSunDir; void main() { vQ = uv; vec3 d = -uSunDir, s = normalize(cross(d, vec3(0.0, 1.0, 0.0))), u = cross(s, d); float a = radians(mix(38.6, 44.4, uv.x)); vec3 w = d * cos(a) + (s * position.x + u * position.y) * sin(a); vW = cameraPosition + w * 190.0; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }',
    fragmentShader: `#include <common>\nuniform sampler2D uNoise; uniform float uBow, uSunI, uDT; uniform vec3 uSunColor; varying vec2 vQ; varying vec3 vW;
      void main() { float h = vQ.x, t = (h - 0.16) / 0.68; vec3 c = clamp(vec3(1.5 - abs(t * 4.0 - 3.9), 1.45 - abs(t * 4.0 - 2.35), 1.45 - abs(t * 4.0 - 0.9)), 0.0, 1.0); c += vec3(0.34, 0.0, 0.42) * (1.0 - smoothstep(0.0, 0.26, abs(t - 0.02))); float e = smoothstep(0.0, 0.16, h) * smoothstep(1.0, 0.84, h), mist = 0.62 + 0.38 * smoothstep(0.30, 0.72, texture2D(uNoise, vW.xz / 260.0 + vW.y / 190.0 + uDT * 0.004).g), up = smoothstep(150.0, 92.0, vW.y);
        gl_FragColor = vec4(c * e * mist * up * uBow * uSunI * 0.040, 0.0); }` })); m.name = 'rainbow'; m.frustumCulled = false; m.renderOrder = 6; m.visible = false; return m;
}

/** puts it up. Y: the yard of this world (things.js). -> { falls, step(dt), draw(camera) } */
export async function createGorge({ scene, G, cfg, Y, rest = async () => {} }) {
  const lite = !!cfg.lite || cfg.tier === 'low', { gorge: C, way, rail, S, H, h } = G, t0 = performance.now(), D = dice(5501), uni = { uDT: { value: 0 } }; let pieces = 0, faces = 0;
  // its walls: along the foot of the steep part, all round
  const v = (k) => (C.I[k] < 0 ? 90 : C.D[k] - C.wide(C.I[k])); let a0 = 0; for (const L of contour(v, -11.5)) { const [a, b] = walls({ G, Y, line: L.map(([x, z, nx, nz]) => ({ x, z, nx, nz, foot: H(x, z) - 1.6 })), sea: false, far: 410, lite, D, a0, lim: -4.5, grain: [[1.7, 1.25], [3.2, 2.6]], close: 230 }); a0 += L.length * 4 + 500; pieces += a; faces += b; await rest(); }
  const foot = (s, o) => { const p = way.at(s, o); return H(p.x, p.z); }, rfoot = (t, o) => { const p = rail.way.at(t, o); return H(p.x, p.z); };
  { const [K, I] = highBridge(way, S.gorge0, S.gorge1, { arches: 3, pier: 5.4, width: 7.9, under: 1.7, foot }); Y.put(K, { near: 1600, name: 'bridge' }); Y.put(I, { near: 240, name: 'railing', shadow: false }); } await rest();
  { const [K, I] = highBridge(rail.way, rail.over[0] + 2, rail.over[1] - 2, { arches: 7, pier: 3.3, width: 4.9, under: 1.1, foot: rfoot, band: 14, rail: true, low: 0.34 }); Y.put(K, { near: 1600, name: 'viaduct' }); Y.put(I, { near: 260, name: 'railing', shadow: false }); } await rest();
  // the water that falls: it leaves the edge, and the further down it is the further it has gone out
  const falls = createFalls({ scene, cfg, falls: C.falls.map((f) => {
    const big = f.big, n = big ? 9 : 5, rows = [], foot_ = big ? G.DEEP : Math.max(G.DEEP, H(f.x - f.u * 13, f.z - f.v * 13)), v0 = big ? 2.7 : 2.3, drop = f.y - foot_, T = Math.sqrt(2 * drop / 9.81), m = lite ? 12 : 20, at = (a, o, y) => [f.x + f.u * a - f.v * o, y, f.z + f.v * a + f.u * o];
    for (const a of [big ? 7 : 4, big ? 3.5 : 2]) rows.push(Array.from({ length: n }, (_, i) => at(a, (i / (n - 1) - 0.5) * f.w, f.y + 0.05)));
    for (let j = 0; j <= m; j++) { const t = T * (j / m) ** 0.8, y = f.y - 0.5 * 9.81 * t * t, q = (f.y - y) / drop; rows.push(Array.from({ length: n }, (_, i) => { const e = i / (n - 1) - 0.5; return at(-v0 * t - 0.5 + (big ? 1.1 : 0.4) * D.n(i * 0.9 + f.x, 3.3) * (0.3 + q), e * f.w * (1 + (big ? 0.34 : 0.9) * q) + 0.5 * D.n(j * 0.4, i + f.z) * q, y); })); } return { lines: rows, foot: { x: f.x - f.u * v0 * T, y: foot_ + 0.5, z: f.z - f.v * v0 * T, r: big ? 15 : 4 } }; }) }); await rest();
  const water = gorgeWater(G, uni), bow = rainbow(G, uni); scene.add(water, bow); const M = way.at(S.gorge, 0); console.info(`gorge: ${pieces} pieces of wall, ${Math.round(faces / 1000)} thousand faces, ${(performance.now() - t0).toFixed(0)} ms`); void h;
  return { falls, water, bow, step(dt) { uni.uDT.value = (uni.uDT.value + dt) % 3600; falls.step(dt); },
    draw(camera) { const p = camera.position, d = Math.hypot(p.x - M.x, p.z - M.z), k = ease(120, 40, d); bow.visible = k > 0.01; bow.material.uniforms.uBow.value = k; const seen = d < 900; water.visible = seen; falls.group.visible = seen; } };
}
