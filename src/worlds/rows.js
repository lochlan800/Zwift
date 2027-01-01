// Fields with rows in them: lavender, sunflowers, vines, stubble. A field is a piece of land beside the road, the way its rows run, and what grows there.
//
// Near the road every row is there: pieces three metres long, each a handful of upright pictures of stalks that stand like a fan, so that from every side one
// looks into a round, loose row; among them, close to the camera, more of them. Further off the rows lie on the ground as its colour: what one sees of
// the soil between them depends on how steeply and from which side one looks at them, as it does outside.
import * as THREE from 'three';
import { U, AERIAL_GLSL, GRID_GLSL } from '../world/shared.js';
import { GROUND } from '../world/ground.js';
import { RES, HALF, COLS, X, clamp, ease, lerp } from './lay.js';
import { WAKE, WAKE_GLSL } from './wake.js';

export const KINDS = { lavender: 1, sunflower: 2, vine: 3, stubble: 4 }, MOST = 16, SEG = 3;
/** uRow: across the rows (x, z), 1 / distance from row to row, where the first one is; uCrop: what grows there */
export const ROWS = { uniforms: { uRow: { value: Array.from({ length: MOST }, () => new THREE.Vector4(1, 0, 1, 0)) }, uCrop: { value: new Array(MOST).fill(0) }, uRowFar: { value: 0 } } };

/** a field with what it takes to ask where it lies: cover(x, z) 0..1 */
export function fieldOf(f, i, G) {
  const { way, D } = G, px = Math.cos(f.dir), pz = -Math.sin(f.dir), m = way.at((f.s + f.to) / 2, f.side * f.o0), q = { ...f, i, k: KINDS[f.crop], across: [px, pz], along: [Math.sin(f.dir), Math.cos(f.dir)], phase: -(m.x * px + m.z * pz) / f.gap + 0.5 };
  // (along the road, between two distances from it; a straight piece in the middle says which side a place lies on)
  q.cover = (x, z) => {
    const s = G.alongRoad(x, z); if (s < f.s - 30 || s > f.to + 30) return 0; const d = G.offRoad(x, z); if (d < f.o0 - 2 || d > f.o1 + 12) return 0; const p = way.at(s, 0), side = (x - p.x) * p.tz - (z - p.z) * p.tx; if (side * f.side <= 0) return 0;
    const rag = 5 * D.n(x / 37, z / 37); return Math.min(ease(f.s - 1, f.s + 1, s), ease(f.to + 1, f.to - 1, s), ease(f.o0 - 0.6, f.o0 + 0.6, d), ease(f.o1 + rag + 2, f.o1 + rag - 2, d)) * ease(2, 7, G.far(x, z));
  };
  ROWS.uniforms.uRow.value[i].set(px / f.gap, pz / f.gap, f.gap, q.phase); ROWS.uniforms.uCrop.value[i] = q.k; return q;
}
/** all fields of a world: those by the road, and out in the plain one beside the other. kinds: [[crop, up to which number of a dice it is thrown, across or along], …];
 *  free(x, z, k): where there may be any. -> crop(x, z): { f, c } or null. G.hedges: some of the lines between them, [x0, z0, x1, z1, cypresses] */
export function layFields(G, { turn, cell: [A, B], free, kinds }) {
  const best = G.cover = new Float32Array(COLS * COLS), who = G.which = new Int8Array(COLS * COLS).fill(-1), n0 = G.fields.length, { n } = G.D, c = Math.cos(turn), s = Math.sin(turn), dice = (i, j, q) => (Math.abs(Math.sin(i * 127.1 + j * 311.7 + q * 74.7) * 43758.5453) % 1);
  for (const f of G.fields) for (let j = 0, k = 0; j < COLS; j++) for (let i = 0; i < COLS; i++, k++) { if (G.road.D[k] > f.o1 + 20) continue; const v = f.cover(X(i), X(j)); if (v > best[k]) { best[k] = v; who[k] = f.i; } }
  const near = new Uint8Array(COLS * COLS); for (let j = 3; j < COLS - 3; j++) for (let i = 3; i < COLS - 3; i++) { if (best[j * COLS + i] <= 0.02) continue; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) near[(j + b) * COLS + i + a] = 1; }
  const list = kinds.map(([crop, up, across], q) => ({ up, f: fieldOf({ crop, side: 1, s: 0, to: 1, o0: 0, o1: 0, dir: turn + (across ? Math.PI / 2 : 0), gap: { lavender: 1.8, sunflower: 1.3, stubble: 2.4, vine: 2.3 }[crop], plain: true }, n0 + q, G) })), into = (x, z) => { const u = x * c + z * s + 30 * n(z / 210, 3.3), v = -x * s + z * c + 24 * n(x / 230, 8.1); return [u / A, v / B]; };
  for (let j = 0, k = 0; j < COLS; j++) for (let i = 0; i < COLS; i++, k++) { if (near[k]) continue; const x = X(i), z = X(j), [u, v] = into(x, z), a = Math.floor(u), b = Math.floor(v), d = dice(a, b, 1), q = list.find((e) => d < e.up); if (!q) continue; const e = ease(3.0, 6.5, Math.min((u - a) * A, (1 - u + a) * A, (v - b) * B, (1 - v + b) * B)); if (e <= 0.02) continue; const m = Math.min(e, free(x, z, k)); if (m > 0.02) { best[k] = m; who[k] = q.f.i; } }
  for (const e of list) G.fields.push(e.f);
  const hedges = G.hedges = [], out = (u, v) => { let x = (u * A) * c - (v * B) * s, z = (u * A) * s + (v * B) * c; for (let t = 0; t < 6; t++) { const [p, q] = into(x, z), du = (u - p) * A, dv = (v - q) * B; x += du * c - dv * s; z += du * s + dv * c; } return [x, z]; }, far = Math.ceil(HALF * 1.5 / B); for (let a = -far; a <= far; a++) for (let b = -far; b <= far; b++) for (const q of [0, 1]) { const d = dice(a, b, 5 + q); if (d > 0.17) continue; const p0 = out(a, b), p1 = out(a + (q ? 1 : 0), b + (q ? 0 : 1)); hedges.push([...p0, ...p1, d < 0.11]); }
  return (x, z) => { const i = Math.round((x + HALF) / RES), j = Math.round((z + HALF) / RES); if (i < 0 || j < 0 || i >= COLS || j >= COLS) return null; const k = j * COLS + i; return who[k] < 0 ? null : { f: G.fields[who[k]], c: best[k] }; };
}
/** the picture of the ground: r how much of it is a field, a which one (g and b: for the world) */
export function rowMap(G) {
  const map = new Uint8Array(COLS * COLS * 4); for (let k = 0; k < COLS * COLS; k++) if (G.which[k] >= 0) { map[k * 4] = G.cover[k] * 255; map[k * 4 + 3] = G.which[k] * 16 + 8; }
  // (the number of a field reaches a little beyond it: at its edge the ground must not ask for the wrong one)
  for (let r = 0; r < 3; r++) { const a = map.slice(); for (let j = 1; j < COLS - 1; j++) for (let i = 1; i < COLS - 1; i++) { const k = j * COLS + i; if (a[k * 4 + 3]) continue; for (const o of [1, -1, COLS, -COLS, COLS + 1, COLS - 1, -COLS + 1, -COLS - 1]) if (a[(k + o) * 4 + 3]) { map[k * 4 + 3] = a[(k + o) * 4 + 3]; break; } } }
  return map;
}
// what the crops look like from further away, as the colour of the ground. so: the picture of the ground here
export const CROP = /* glsl */`
uniform vec4 uRow[${MOST}]; uniform float uCrop[${MOST}], uRowFar;
int fieldAt(vec2 p) { return int(texelFetch(uSoil, ivec2(clamp((p - uGridOrigin) / uGridRes + 0.5, vec2(0.0), uGridSize - 1.0)), 0).a * 255.0 / 16.0); }
const vec3 LAV0 = vec3(0.115, 0.066, 0.330), LAV1 = vec3(0.250, 0.150, 0.560), BUDS = vec3(0.125, 0.142, 0.100), EARTH = vec3(0.330, 0.258, 0.178);
vec4 cropGround(vec3 w, vec4 so, float px, vec4 n2, vec4 n3, vec4 n4) {
  if (so.r < 0.02) return vec4(0.0); int k = fieldAt(w.xz); if (k >= ${MOST}) return vec4(0.0); vec4 R = uRow[k]; float c = uCrop[k]; if (c < 0.5) return vec4(0.0);
  float q = dot(w.xz, R.xy) + R.w, f = abs(fract(q) - 0.5) * 2.0, fw = px / R.z * 2.2 + 0.03; vec3 v = cameraPosition - w; float flat_ = length(v.xz), up = max(v.y, 0.3) / max(flat_, 0.1), side = abs(dot(normalize(v.xz + 1e-4), R.xy * R.z)); vec3 e = EARTH * (0.72 + 0.36 * n4.a + 0.25 * n3.b), col = e;
  // how far a row hides the soil behind it: tall rows, seen flat and from the side. geo: as far as the plants themselves are drawn, and there the ground under them is only earth in their shade
  float tall = c < 1.5 ? 0.62 : c < 2.5 ? 1.5 : c < 3.5 ? 1.3 : 0.12, wide = c < 1.5 ? 0.68 : c < 2.5 ? 0.70 : c < 3.5 ? 0.38 : 0.55, geo = 1.0 - smoothstep(uRowFar * 0.70, uRowFar * 0.98 + 0.01, flat_), hid = mix(clamp(wide + tall * side / (up * R.z), 0.0, 1.0), wide, geo), near = 1.0 - smoothstep(0.25, 0.75, fw), row = mix(hid, mix(1.0 - smoothstep(wide - fw, wide + fw, f), 1.0, clamp((hid - wide) / (1.0 - wide + 1e-3), 0.0, 1.0)), near);
  if (c < 1.5) { float aw = awakeAt(w.xz, 7.0); vec3 p = mix(LAV0, LAV1, clamp(n3.g * 0.55 + n4.a * 0.5 + 0.25 * (n2.g - 0.5), 0.0, 1.0)); p = mix(BUDS * (0.7 + 0.5 * n4.g), p, aw); p = mix(p, mix(p, vec3(0.060, 0.070, 0.036), 0.55), smoothstep(0.55, 1.0, f) * near * 0.7); col = mix(e, mix(p * 0.92, e * 0.62 + p * 0.10, geo), row) + vec3(0.60, 0.34, 1.10) * 0.30 * waking(aw); }
  else if (c < 2.5) { vec3 g = vec3(0.090, 0.110, 0.030), y = vec3(0.620, 0.370, 0.020); col = mix(e * 0.7, mix(mix(g, y, smoothstep(0.30, 0.75, n4.a * 0.6 + n3.g * 0.4 + 0.10)), e * 0.50, geo), row); }
  else if (c < 3.5) col = mix(mix(e, vec3(0.170, 0.150, 0.060), 0.4 * n3.g), mix(vec3(0.050, 0.082, 0.018), vec3(0.115, 0.150, 0.034), n4.a), row);
  else col = mix(vec3(0.480, 0.345, 0.150), vec3(0.620, 0.455, 0.215), n4.a * 0.6 + n3.g * 0.4) * mix(0.80, 1.04, row);
  return vec4(col, smoothstep(0.35, 0.65, so.r));
}
`;

// ---------------------------------------------------------------- pictures of the stalks
const dice = (q) => () => ((q = (q * 16807) % 2147483647) / 2147483647);
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
/** the picture from the side goes below, what one sees from above over it: both halves are equally high */
function both(side, h, top) { const [c, g] = canvas(side.width, h * 2); g.drawImage(side, 0, 0, side.width, side.height, 0, h, side.width, h); top(g); return c; }
/** three metres of lavender from the side. red: light and dark, green: how much of a flower it is, blue: each stalk its own shade */
function lavender() {
  const [W, H] = [1024, 256], [c, g] = canvas(W, H), r = dice(77), m = W / 3, put = (x, y, w, h, a, col) => { for (const o of [-W, 0, W]) { if (x + o < -40 || x + o > W + 40) continue; g.save(); g.translate(x + o, y); g.rotate(a); g.fillStyle = col; g.beginPath(); g.ellipse(0, 0, w, h, 0, 0, 7); g.fill(); g.restore(); } }, line = (x0, y0, x1, y1, w, col) => { for (const o of [-W, 0, W]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0 + o, y0); g.quadraticCurveTo(x0 + o, (y0 + y1) / 2, x1 + o, y1); g.stroke(); } };
  for (let i = 0; i < 620; i++) { const x = r() * W, h = H * (0.18 + 0.30 * r()), a = (r() - 0.5) * 46, v = 70 + 110 * r(); line(x, H, x + a, H - h, 2.6, `rgb(${v},0,${r() * 255})`); }                       // narrow leaves
  for (let i = 0; i < 430; i++) {
    const back = i < 190, x = r() * W, lean = (r() - 0.5) * 54, h = H * (back ? 0.62 + 0.30 * r() : 0.46 + 0.42 * r()), y = H - h, t = Math.floor(r() * 255), v = (back ? 74 : 104) + 70 * r(), x1 = x + lean; line(x, H, x1, y + 6, 1.5, `rgb(${v * 0.85},0,${t})`);
    const L = m * (0.058 + 0.050 * r()), n = 6, a = lean / h * 0.9; for (let k = 0; k < n; k++) { const q = k / (n - 1), w = (3.4 + 1.5 * r()) * (1 - 0.45 * q) * (k === n - 1 ? 0.8 : 1), yy = y + L * (1 - q) - L * 0.35, xx = x1 + a * L * (q - 0.5), l = v + 46 * (r() - 0.3) + 24 * q; put(xx - w * 0.55, yy, w, L / n * 0.66, -0.5, `rgb(${l * 0.9},255,${t})`); put(xx + w * 0.55, yy + 1, w, L / n * 0.66, 0.5, `rgb(${Math.min(255, l * 1.15)},255,${t})`); }
  }
  return both(c, 256, (q) => { q.fillStyle = 'rgb(52,120,90)'; q.fillRect(0, 0, W, 256); for (let i = 0; i < 3400; i++) { const x = r() * W, y = r() * 256, k = i / 3400, v = 50 + 130 * k + 40 * r(), t = Math.floor(r() * 255), a = (r() - 0.5) * 2.4 + (y / 256 - 0.5) * 2.2, l = 7 + 8 * r(), w = 3.2 + 2 * r(); if (r() < 0.13) { q.fillStyle = `rgb(${v * 0.8},0,${t})`; } else q.fillStyle = `rgb(${v},255,${t})`; for (const o of [-W, 0, W]) { q.save(); q.translate(x + o, y); q.rotate(a); q.beginPath(); q.ellipse(0, 0, w, l, 0, 0, 7); q.fill(); q.restore(); } } });
}
/** three metres of sunflowers from the side */
function sunflowers() {
  const [W, H] = [1024, 512], [c, g] = canvas(W, H), r = dice(91); const leaf = (x, y, s, a, v) => { for (const o of [-W, 0, W]) { g.save(); g.translate(x + o, y); g.rotate(a); g.fillStyle = `rgb(${56 * v},${92 * v},${30 * v})`; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(s * 0.3, -s * 0.52, s * 0.9, -s * 0.36, s, 0.06 * s); g.bezierCurveTo(s * 0.8, s * 0.42, s * 0.3, s * 0.40, 0, 0); g.fill(); g.strokeStyle = `rgba(${120 * v},${150 * v},${70 * v},.6)`; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 0); g.lineTo(s * 0.9, 0.05 * s); g.stroke(); g.restore(); } };
  const head = (x, y, R, sq, a, back) => { for (const o of [-W, 0, W]) { if (x + o < -80 || x + o > W + 80) continue; g.save(); g.translate(x + o, y); g.rotate(a); g.scale(1, sq); for (const [n, l, col] of [[21, 1, back ? '#a8801c' : '#e0980c'], [19, 0.90, back ? '#8f9a34' : '#ffc61c']]) for (let i = 0; i < n; i++) { g.save(); g.rotate(i / n * 6.283 + n + r() * 0.1); g.fillStyle = col; g.beginPath(); g.ellipse(R * 0.68 * l, 0, R * 0.38 * l, R * 0.125, 0, 0, 7); g.fill(); g.restore(); } if (back) { g.fillStyle = '#5c7228'; g.beginPath(); g.arc(0, 0, R * 0.52, 0, 7); g.fill(); } else { g.fillStyle = '#3c2210'; g.beginPath(); g.arc(0, 0, R * 0.47, 0, 7); g.fill(); g.fillStyle = '#6a4014'; g.beginPath(); g.arc(0, 0, R * 0.33, 0, 7); g.fill(); g.fillStyle = '#2a180c'; g.beginPath(); g.arc(0, 0, R * 0.17, 0, 7); g.fill(); } g.restore(); } };
  for (let pass = 0; pass < 3; pass++) for (let i = 0; i < 11; i++) { const x = (i + pass / 3 + 0.5 * r()) / 11 * W, y = H * (0.10 + 0.20 * r() + (2 - pass) * 0.015), v = 0.62 + 0.19 * pass + 0.12 * r(); for (const o of [-W, 0, W]) { g.strokeStyle = `rgb(${66 * v},${96 * v},${36 * v})`; g.lineWidth = 6.5; g.beginPath(); g.moveTo(x + o, H); g.quadraticCurveTo(x + o + 6, H * 0.5, x + o, y); g.stroke(); } for (let k = 0; k < 7; k++) { const q = y + (H - y) * (0.12 + 0.78 * k / 7), s = (k % 2 ? 1 : -1); leaf(x, q, 62 + 34 * r(), s > 0 ? 0.25 + 0.3 * r() : Math.PI - 0.25 - 0.3 * r(), v * (0.8 + 0.4 * r())); } head(x, y, 40 + 9 * r(), 0.72 + 0.26 * r(), (r() - 0.5) * 0.7, r() < 0.22); }
  return both(c, 256, (q) => { q.save(); q.beginPath(); q.rect(0, 0, W, 252); q.clip(); for (let i = 0; i < 300; i++) { const x = r() * W, y = 20 + r() * 216, v = 0.55 + 0.5 * r(), s = 26 + 24 * r(), a = r() * 6.28; for (const o of [-W, 0, W]) { q.save(); q.translate(x + o, y); q.rotate(a); q.fillStyle = `rgb(${52 * v},${88 * v},${28 * v})`; q.beginPath(); q.moveTo(0, 0); q.bezierCurveTo(s * 0.3, -s * 0.5, s * 0.9, -s * 0.34, s, 0); q.bezierCurveTo(s * 0.9, s * 0.34, s * 0.3, s * 0.5, 0, 0); q.fill(); q.restore(); } } for (let i = 0; i < 20; i++) { const x = (i + 0.5 * r()) / 20 * W, y = 40 + r() * 176, R = 24 + 8 * r(); for (const o of [-W, 0, W]) { q.save(); q.translate(x + o, y); q.rotate(r()); q.scale(1, 0.55); for (let k = 0; k < 18; k++) { q.rotate(6.283 / 18); q.fillStyle = k % 2 ? '#e8a010' : '#ffc820'; q.beginPath(); q.ellipse(R * 0.7, 0, R * 0.36, R * 0.15, 0, 0, 7); q.fill(); } q.fillStyle = '#4a2c12'; q.beginPath(); q.arc(0, 0, R * 0.46, 0, 7); q.fill(); q.restore(); } } q.restore(); });
}
/** four sunflowers without their heads (below), and four heads: two from the front, two from behind (above) */
function flowerheads() {
  const [W, H] = [1024, 768], [c, g] = canvas(W, H), r = dice(17), C = 256;
  const leaf = (x, y, s, a, v, old) => { g.save(); g.translate(x, y); g.strokeStyle = `rgb(${86 * v},${112 * v},${46 * v})`; g.lineWidth = 3.4; g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.lineTo(s * 0.34, 0); g.stroke(); g.translate(s * 0.28, 0); const col = (k) => (old ? `rgb(${128 * v * k},${112 * v * k},${48 * v * k})` : `rgb(${70 * v * k},${100 * v * k},${32 * v * k})`), half = (sg, k) => { g.fillStyle = col(k); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-s * 0.10, sg * s * 0.34, s * 0.30, sg * s * 0.50, s * 0.56, sg * s * 0.24); g.quadraticCurveTo(s * 0.78, sg * s * 0.10, s, sg * 0.5 + s * 0.05); g.lineTo(0, 0); g.fill(); }; half(-1, 1.16); half(1, 0.80); g.strokeStyle = old ? 'rgba(190,170,90,.7)' : `rgba(${150 * v},${172 * v},${86 * v},.75)`; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s * 0.5, 0, s * 0.94, s * 0.04); for (const k of [0.18, 0.36, 0.54]) for (const sg of [-1, 1]) { g.moveTo(s * k, 0); g.lineTo(s * (k + 0.20), sg * s * 0.24 * (1 - k * 0.6)); } g.stroke(); g.restore(); };
  for (let i = 0; i < 4; i++) { const x0 = (i + 0.5) * C, lean = (r() - 0.5) * 26, X = (y) => x0 + lean * Math.sin((H - y) / 512 * 1.6) * (1 - (H - y) / 512), top = C + 12; g.save(); g.beginPath(); g.rect(i * C + 3, C + 2, C - 6, 510); g.clip();
    const L = []; for (let k = 0; k < 13; k++) L.push([top + 26 + (H - top - 70) * Math.pow((k + 0.4 * r()) / 13, 1.05), k % 2 ? 1 : -1, r()]); L.reverse(); for (const pass of [0, 1]) { if (pass === 1) { g.lineWidth = 9; g.lineCap = 'round'; for (const [w, col] of [[9, 'rgb(74,98,40)'], [3.5, 'rgb(122,146,72)']]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(X(H), H); for (let y = H; y >= top; y -= 16) g.lineTo(X(y), y); g.stroke(); } } L.forEach(([y, sg, q], k) => { if ((k % 3 === 0) !== (pass === 0)) return; const low = (y - top) / (H - top), s = (74 + 34 * q) * (low < 0.14 ? 0.62 : low > 0.82 ? 0.66 : 1), v = (0.64 + 0.5 * (1 - low)) * (0.84 + 0.34 * q); leaf(X(y), y, s, sg > 0 ? 0.10 + 0.55 * q + 0.35 * low : Math.PI - 0.10 - 0.55 * q - 0.35 * low, v, low > 0.80 && q > 0.35); }); }
    g.restore(); }
  for (let i = 0; i < 4; i++) { const back = i > 1, R = 118; g.save(); g.beginPath(); g.rect(i * C + 2, 2, C - 4, C - 4); g.clip(); g.translate((i + 0.5) * C, C / 2); for (const [n, l, w, cols] of back ? [[24, 1, 0.120, ['#c08a14', '#a9780f']], [22, 0.86, 0.13, ['#b78312', '#cf9a1e']]] : [[26, 1, 0.118, ['#dd8f08', '#c97c05']], [24, 0.92, 0.128, ['#f4b412', '#eaa20c']], [21, 0.80, 0.125, ['#ffcb26', '#fbbd18']]]) for (let k = 0; k < n; k++) { g.save(); g.rotate((k + 0.5 * r()) / n * 6.283 + l * 9); const q = R * l * (0.90 + 0.16 * r()); g.fillStyle = cols[k % 2]; g.beginPath(); g.moveTo(R * 0.30, -R * w * 0.6); g.quadraticCurveTo(q * 0.66, -R * w * 1.5, q, (r() - 0.5) * 8); g.quadraticCurveTo(q * 0.66, R * w * 1.5, R * 0.30, R * w * 0.6); g.fill(); g.strokeStyle = back ? 'rgba(96,70,10,.5)' : 'rgba(168,92,4,.55)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(R * 0.34, 0); g.lineTo(q * 0.86, 0); g.stroke(); g.restore(); }
    if (back) { for (let k = 0; k < 17; k++) { g.save(); g.rotate(k / 17 * 6.283 + r() * 0.2); g.fillStyle = k % 2 ? '#5d7c2c' : '#6f8f38'; g.beginPath(); g.moveTo(0, -R * 0.11); g.quadraticCurveTo(R * 0.44, -R * 0.13, R * (0.60 + 0.1 * r()), 0); g.quadraticCurveTo(R * 0.44, R * 0.13, 0, R * 0.11); g.fill(); g.restore(); } g.fillStyle = '#7c9a42'; g.beginPath(); g.arc(0, 0, R * 0.34, 0, 7); g.fill(); g.fillStyle = '#5b7a2c'; g.beginPath(); g.arc(0, 0, R * 0.12, 0, 7); g.fill(); }
    else { g.fillStyle = '#2b170a'; g.beginPath(); g.arc(0, 0, R * 0.47, 0, 7); g.fill(); for (let k = 0; k < 420; k++) { const f = k / 420, a = k * 2.39996, q = Math.sqrt(f) * R * 0.46; g.fillStyle = f > 0.72 ? (k % 3 ? '#8a4f12' : '#b06a18') : f > 0.34 ? (k % 3 ? '#3d2210' : '#5a3414') : k % 2 ? '#56602a' : '#3c3418'; g.beginPath(); g.arc(Math.cos(a) * q, Math.sin(a) * q, 2.7, 0, 7); g.fill(); } }
    g.restore(); }
  return c;
}
/** three metres of vines on their wires */
function vines() {
  const [W, H] = [1024, 384], [c, g] = canvas(W, H), r = dice(55); for (const x of [W * 0.17, W * 0.5, W * 0.83]) { g.strokeStyle = '#4a3a2a'; g.lineWidth = 13; g.beginPath(); g.moveTo(x, H); g.quadraticCurveTo(x + 9, H * 0.8, x - 4, H * 0.55); g.stroke(); } g.fillStyle = '#8a8072'; g.fillRect(W * 0.02, H * 0.05, 9, H);
  const edge = (x) => 0.17 + 0.055 * Math.sin(x / W * 6.283 * 3 + 1) + 0.045 * Math.sin(x / W * 6.283 * 7) + 0.03 * Math.sin(x / W * 6.283 * 13 + 2), low = (x) => 0.64 + 0.10 * Math.cos((x / W - 0.17) * 6.283 * 3); for (let i = 0; i < 26; i++) { const x = r() * W, y = H * edge(x), h = 20 + 34 * r(), l = (r() - 0.5) * 30; g.strokeStyle = '#77803a'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y + 12); g.quadraticCurveTo(x + l * 0.3, y - h * 0.5, x + l, y - h); g.stroke(); }
  for (let i = 0; i < 1050; i++) { const x = r() * W, t = i < 120 ? -0.10 * r() : r(), e = edge(x), y = H * lerp(e, low(x), t) + 14 * (r() - 0.5), s = (i < 120 ? 8 : 14) + 12 * r(), v = (0.46 + 0.62 * r()) * (1 - 0.34 * t), a = r() * 6.28, q = r(); for (const o of [-W, 0, W]) { if (x + o < -40 || x + o > W + 40) continue; g.save(); g.translate(x + o, y); g.rotate(a); g.fillStyle = q < 0.07 ? `rgb(${150 * v},${104 * v},${44 * v})` : q < 0.24 ? `rgb(${138 * v},${136 * v},${58 * v})` : `rgb(${100 * v},${114 * v},${46 * v})`; g.beginPath(); for (let k = 0; k <= 10; k++) { const b = k / 10 * 6.283, q = s * (k % 2 ? 0.62 : 1); g[k ? 'lineTo' : 'moveTo'](Math.cos(b) * q, Math.sin(b) * q); } g.fill(); g.restore(); } }
  for (let i = 0; i < 16; i++) { const x = r() * W, y = H * (0.52 + 0.14 * r()); for (let k = 0; k < 13; k++) { g.fillStyle = k % 3 ? '#3a2350' : '#5a3a70'; g.beginPath(); g.arc(x + (r() - 0.5) * 17 * (1 - k / 16), y + k * 2.6, 5, 0, 7); g.fill(); } }
  return both(c, 256, (q) => { q.save(); q.beginPath(); q.rect(0, 0, W, 252); q.clip(); for (let i = 0; i < 900; i++) { const x = r() * W, y = 24 + r() * 206, v = 0.5 + 0.7 * r(), s = 15 + 12 * r(), a = r() * 6.28; for (const o of [-W, 0, W]) { q.save(); q.translate(x + o, y); q.rotate(a); q.fillStyle = `rgb(${106 * v},${118 * v},${48 * v})`; q.beginPath(); for (let k = 0; k <= 10; k++) { const b = k / 10 * 6.283, z = s * (k % 2 ? 0.62 : 1); q[k ? 'lineTo' : 'moveTo'](Math.cos(b) * z, Math.sin(b) * z); } q.fill(); q.restore(); } } q.restore(); });
}
/** a picture with holes, made so that it does not grow thin further away */
function cutout(c, srgb) {
  const mips = [], W = c.width, H = c.height; let prev = c; const share = (d, t) => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > t) n++; return n / (d.length / 4); }, base = c.getContext('2d').getImageData(0, 0, W, H), want = share(base.data, 127);
  for (let w = W, h = H; ;) {
    const [q, g] = canvas(w, h); if (prev !== c || w !== W) { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; } g.drawImage(prev, 0, 0, w, h); const im = w === W ? base : g.getImageData(0, 0, w, h), d = im.data;
    if (w !== W && w > 3 && h > 3) { let lo = 0.5, hi = 6; for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2; if (share(d, 127 / m) < want) lo = m; else hi = m; } for (let i = 3; i < d.length; i += 4) d[i] = Math.min(255, d[i] * hi); }
    // (the empty parts take the colour of what stands next to them, or a dark seam would show round every stalk)
    let r = 0, gg = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 127) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; } if (n) for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = r / n; d[i + 1] = gg / n; d[i + 2] = b / n; }
    mips.push({ data: new Uint8Array(d.buffer.slice(0)), width: w, height: h }); prev = q; if (w === 1 && h === 1) break; w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
  }
  const t = new THREE.DataTexture(mips[0].data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType); t.mipmaps = mips; t.generateMipmaps = false; t.wrapS = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}

// ---------------------------------------------------------------- the rows themselves
/** pieces of a row, three metres long. Everything stands like the spokes of a wheel round the middle of the row, on a dome that is closed underneath. In the picture the
 *  lower half shows the stalks from the side, the upper half what one sees from above. aF: along, across, height 0..1; aU: where in the picture; aN: along, up, across */
class Row {
  constructor() { this.P = []; this.U = []; this.N = []; this.I = []; }
  quad(c) { const k = this.P.length / 4; for (const [l, a, h, u, v, nl, nu, na] of c) { this.P.push(l, a, h, 0); this.U.push(u, v); this.N.push(nl, nu, na); } this.I.push(k, k + 1, k + 2, k, k + 2, k + 3); return this; }
  side(u) { return 0.998 - 0.496 * u; }
  /** the dome: n faces round, `wide` and `high` at its top */
  dome(n, wide, high, flat = 1) { const h = SEG / 2 + 0.04; for (let i = 0; i < n; i++) { const p = (i / n - 0.5) * Math.PI, q = ((i + 1) / n - 0.5) * Math.PI, c = (t, l, u) => [l, Math.sin(t) * wide, Math.pow(Math.cos(t), flat) * high, u, 0.01 + 0.48 * (t / Math.PI + 0.5), 0, Math.cos(t), Math.sin(t)]; this.quad([c(p, -h, 0), c(p, h, 1), c(q, h, 1), c(q, -h, 0)]); } return this; }
  /** a spoke along the row: from r0 to r1, `deg` from upright; the part of the picture between v0 and the tips */
  spoke(deg, r0, r1, u, v0 = 0.25, wide = 0.62) { const h = SEG / 2 + 0.06, a = deg * Math.PI / 180, s = Math.sin(a), c = Math.cos(a); for (const [l0, l1] of [[-h, 0], [0, h]]) this.quad([[l0, s * r0 * wide, c * r0, u + l0 / SEG, this.side(v0), 0, c, s], [l1, s * r0 * wide, c * r0, u + l1 / SEG, this.side(v0), 0, c, s], [l1, s * r1 * wide, c * r1, u + l1 / SEG, this.side(1), 0, c, s], [l0, s * r1 * wide, c * r1, u + l0 / SEG, this.side(1), 0, c, s]]); return this; }
  /** a wheel across the row at `l`, n faces round */
  wheel(l, n, r0, r1, u, v0 = 0.2, wide = 0.62, skew = 0.1) { for (let i = 0; i < n; i++) { const p = (i / n - 0.5) * 2.9, q = ((i + 1) / n - 0.5) * 2.9, c = (t, r, v) => [l + Math.sin(t) * skew, Math.sin(t) * r * wide, Math.max(0, Math.cos(t)) * r, u + t * 0.24, this.side(v), 0.2, Math.cos(t), Math.sin(t)]; this.quad([c(p, r0, v0), c(q, r0, v0), c(q, r1, 1), c(p, r1, 1)]); } return this; }
  /** an upright picture from (l0, a0) to (l1, a1) */
  card(l0, a0, l1, a1, u, lean = 0) { const d = Math.hypot(l1 - l0, a1 - a0) / SEG, c = (l, a, h, x, v) => [l, a + lean * h, h, x, this.side(v), 0, 0.55 + 0.3 * h, a * 0.8 + lean]; return this.quad([c(l0, a0, 0, u, 0), c(l1, a1, 0, u + d, 0), c(l1, a1, 1, u + d, 1), c(l0, a0, 1, u, 1)]); }
  /** what one sees from above, flat at height h */
  lid(h, wide, u) { const m = SEG / 2 + 0.04, c = (l, a) => [l, a, h - 0.10 * Math.abs(a / wide), u + l / SEG, 0.25 + 0.24 * a / wide, 0, 1, a * 0.4]; return this.quad([c(-m, -wide), c(m, -wide), c(m, 0), c(-m, 0)]).quad([c(-m, 0), c(m, 0), c(m, wide), c(-m, wide)]); }
  done() { const g = new THREE.InstancedBufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); f('aF', this.P, 4); f('aU', this.U, 2); f('aN', this.N, 3); f('position', new Float32Array(this.P.length / 4 * 3), 3); g.setIndex(this.I); return g; }
}
const LAV = { near: () => { const r = new Row().dome(6, 0.43, 0.66); [-72, -44, -16, 14, 42, 74].forEach((d, i) => r.spoke(d, 0.30, 1, i * 0.37)); [-1.25, -0.75, -0.25, 0.25, 0.75, 1.25].forEach((l, i) => r.wheel(l, 5, 0.15, 1, i * 0.29, 0.2, 0.62, i % 2 ? 0.12 : -0.12)); return r.done(); }, far: () => { const r = new Row().dome(4, 0.45, 0.72); [-52, 0, 52].forEach((d, i) => r.spoke(d, 0.35, 1, i * 0.37, 0.3)); [-0.8, 0.8].forEach((l, i) => r.wheel(l, 3, 0.2, 1, i * 0.41)); return r.done(); } };
/** nine plants to three metres, each of them two pictures that cross and a head of its own. aF: where it stands along and across, height 0..1, which one; aN: out from the stalk (or from the middle of the head) in metres, and 1 if it is the head */
const PLANTS = { draw: flowerheads, near: () => { const r = new Row(), W = 0.47; for (let i = 0; i < 9; i++) { const l = -SEG / 2 + (i + 0.5) * SEG / 9, a = (i % 2 ? 0.10 : -0.10), put = (c) => { const k = r.P.length / 4; for (const [h, u, v, x, z, head] of c) { r.P.push(l, a, h, i); r.U.push(u, v); r.N.push(x, z, head); } r.I.push(k, k + 1, k + 2, k, k + 2, k + 3); }; for (const t of [0, 1]) { const u = ((i * 3 + t * 2) % 4) / 4, c = Math.cos(t * 1.5708), s = Math.sin(t * 1.5708); put([[0, u, 0.999, -W * c, -W * s, 0], [0, u + 0.25, 0.999, W * c, W * s, 0], [1, u + 0.25, 0.334, W * c, W * s, 0], [1, u, 0.334, -W * c, -W * s, 0]]); } const u = (i % 2) * 0.25, q = 0.205; put([[1, u + 0.002, 0.331, -q, -q, 1], [1, u + 0.248, 0.331, q, -q, 1], [1, u + 0.248, 0.002, q, q, 1], [1, u + 0.002, 0.002, -q, q, 1]]); } return r.done(); } };
const SUN = { near: () => { const r = new Row().lid(0.74, 0.60, 0).lid(0.50, 0.55, 0.4), h = SEG / 2; [[-0.26, -0.10], [0.02, 0.02], [0.28, 0.12]].forEach(([a, l], i) => r.card(-h, a, h, a, i * 0.37, l)); [-1.2, -0.6, 0, 0.6, 1.2].forEach((l, i) => r.card(l - 0.08, -0.62, l + 0.08, 0.62, i * 0.43)); return r.done(); }, far: () => { const r = new Row().lid(0.76, 0.62, 0), h = SEG / 2; [[-0.18, -0.1], [0.2, 0.1]].forEach(([a, l], i) => r.card(-h, a, h, a, i * 0.37, l)); r.card(-0.5, -0.62, -0.4, 0.62, 0.2); r.card(0.9, -0.62, 1, 0.62, 0.6); return r.done(); } };
const VINE = { near: () => { const r = new Row().lid(0.86, 0.42, 0), h = SEG / 2; [[-0.22, -0.08], [0, 0], [0.22, 0.08]].forEach(([a, l], i) => r.card(-h, a, h, a, i * 0.37, l)); [-1, 0, 1].forEach((l, i) => r.card(l, -0.42, l + 0.1, 0.42, i * 0.43)); return r.done(); }, far: () => { const r = new Row().lid(0.88, 0.42, 0), h = SEG / 2; r.card(-h, -0.14, h, -0.14, 0); r.card(-h, 0.16, h, 0.16, 0.5); return r.done(); } };

const VS = /* glsl */`
#include <common>
attribute vec4 aF; attribute vec2 aU; attribute vec3 aN; attribute vec4 iR; uniform highp sampler2D uHeight; uniform sampler2D uSoil, uNoise; uniform vec4 uRow[${MOST}]; uniform vec4 uSize; uniform vec2 uReach; uniform float uWxTime; uniform vec2 uWind; varying vec3 vW; varying vec4 vU; varying vec4 vL; varying vec3 vN; varying float vUp;
${GRID_GLSL}
${WAKE_GLSL}
float landAt(vec2 p) { vec2 g = clamp((p - uGridOrigin) / uGridRes, vec2(0.0), uGridSize - 1.001), i = floor(g), f = g - i; ivec2 c = ivec2(i); float a = texelFetch(uHeight, c, 0).r, b = texelFetch(uHeight, c + ivec2(1, 0), 0).r, d = texelFetch(uHeight, c + ivec2(0, 1), 0).r, e = texelFetch(uHeight, c + ivec2(1, 1), 0).r; return f.x + f.y < 1.0 ? a + (b - a) * f.x + (d - a) * f.y : e + (d - e) * (1.0 - f.x) + (b - e) * (1.0 - f.y); }
#ifdef PLANT
vec4 rowHash(vec2 p) { vec4 q = fract(vec4(p.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
#endif
void main() {
  vec4 R = uRow[int(iR.z)]; vec2 a = R.xy * R.z, l = vec2(-a.y, a.x), s = iR.xy; float own = iR.w, far = distance(s, cameraPosition.xz), aw = awakeAt(s, 6.0), turn = own > 0.5 ? 1.0 : -1.0;
  float fade = smoothstep(uReach.y, uReach.y * 0.82, far), big = uSize.x * (0.84 + 0.32 * fract(own * 7.13)) * mix(1.0, 0.70 + 0.30 * aw + 0.10 * waking(aw), uSize.w), in_ = smoothstep(uReach.x - 3.0, uReach.x + 1.0, far); big *= fade;
  // the end of a row is round, and slopes down to the ground
  float e = fract(iR.z) * 4.0, on = aF.x * turn, cap = 1.0; if (mod(floor(e), 2.0) > 0.5) cap = min(cap, clamp((1.56 - on) / 1.15, 0.0, 1.0)); if (e > 2.0) cap = min(cap, clamp((1.56 + on) / 1.15, 0.0, 1.0)); cap = sqrt(1.0 - (1.0 - cap) * (1.0 - cap)); big *= cap;
  vec2 p = s + l * aF.x * turn + a * aF.y * turn * uSize.y * mix(0.35, 1.0, cap); float y = landAt(p), up = aF.z; vec2 w = s / 9.0 - uWxTime * vec2(0.50, 0.16); float gust = textureLod(uNoise, w * 0.21, 0.0).g - 0.32, sway = (0.20 * gust * length(uWind) + 0.016 * sin(uWxTime * 3.1 + p.x * 2.1 + p.y * 1.7)) * up * up * uSize.z; p += sway * normalize(uWind + 1e-3);
  vW = vec3(p.x, y + up * big - 0.03, p.y); vU = vec4(aU.x * turn + fract(own * 3.7), aU.y, own, aw); vN = normalize(vec3(a.x * aN.z * turn + l.x * aN.x, aN.y, a.y * aN.z * turn + l.y * aN.x)); vUp = up; vL = vec4(far, texture2D(uSoil, gridUV(s)).r, fade, in_);
  #ifdef PLANT
  vec4 q = rowHash(vec2(own * 611.0, aF.w * 7.0 + 1.0)); vec2 foot = s + l * (aF.x + 0.16 * (q.z - 0.5)) + a * (aF.y + 0.22 * (q.w - 0.5)); float tall = uSize.x * (0.80 + 0.34 * q.y) * fade, c = cos(q.x * 6.2832), n_ = sin(q.x * 6.2832); p = foot + vec2(c * aN.x - n_ * aN.y, n_ * aN.x + c * aN.y) * mix(0.9, 1.1, q.z) * fade; vec3 P = vec3(p.x, landAt(foot) + up * tall - 0.03, p.y), face = vec3(c * aN.x - n_ * aN.y, 0.35, n_ * aN.x + c * aN.y);
  if (aN.z > 0.5) {   // the head looks to where the sun comes up, a little down, each its own way
    float t = 0.70 + 1.1 * (q.x - 0.5), nod = 0.16 + 0.55 * q.w; vec3 f = normalize(vec3(cos(t) * cos(nod), -sin(nod), -sin(t) * cos(nod))), side = normalize(vec3(f.z, 0.0, -f.x)), top = cross(f, side); P = vec3(foot.x, landAt(foot) + tall + 0.02, foot.y) + f * 0.07 + (side * aN.x + top * aN.y) * (0.80 + 0.42 * q.z) * fade; face = f;
  }
  P.xz += sway * normalize(uWind + 1e-3); vW = P; vU = vec4(aU, aN.z > 0.5 ? 2.0 : q.z, aw); vN = normalize(face);
  #endif
  gl_Position = (fade <= 0.0) ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
const FS = (kind) => /* glsl */`
#include <common>
uniform sampler2D uMap, uNoise; uniform float uSunI; uniform vec3 uSkyAmb; varying vec3 vW; varying vec4 vU; varying vec4 vL; varying vec3 vN; varying float vUp;
${AERIAL_GLSL}
${GRID_GLSL}
${WAKE_GLSL}
void main() {
  vec2 uv = vU.xy; bool head = vU.z > 1.5; if (head && !gl_FrontFacing) uv.x += 0.5; vec4 t = texture2D(uMap, uv); if (t.a < 0.5) discard; vec3 V = normalize(cameraPosition - vW), alb; float aw = vU.w, thr = 0.0, up = vUp, glow = 0.0; vec4 n = texture2D(uNoise, vW.xz / 7.3);
  ${kind === 'lavender' ? /* glsl */`
  float fl = smoothstep(0.35, 0.65, t.g); vec3 stalk = mix(vec3(0.070, 0.086, 0.046), vec3(0.150, 0.172, 0.100), t.r), bloom = mix(mix(vec3(0.095, 0.050, 0.300), vec3(0.300, 0.185, 0.640), smoothstep(0.18, 0.95, t.r)), vec3(0.330, 0.150, 0.560) * (0.35 + 0.9 * t.r), smoothstep(0.55, 1.0, t.b) * 0.45); bloom *= 0.84 + 0.36 * n.g;
  alb = mix(stalk, mix(vec3(0.150, 0.168, 0.118) * (0.45 + 0.9 * t.r), bloom, aw), fl); thr = mix(0.35, 0.85, fl); glow = waking(aw) * fl;`
  : kind === 'sunflower' ? 'alb = t.rgb; thr = head ? 0.80 : 0.55;' : 'alb = t.rgb; thr = 0.60;'}
  vec3 N = normalize(vN); if (head && !gl_FrontFacing) N = -N; vec4 bk = texture2D(uShadowBake, gridUV(vW.xz)); float sun = bk.r * cloudSun(vW), d = dot(N, uSunDir), face = max((d + 0.35) / 1.35, 0.0), low = mix(0.30, 1.0, smoothstep(0.0, 0.75, up)), back = pow(max(dot(-V, uSunDir), 0.0), 3.0);
  // the low sun comes through the tips of the rows; at their feet it is dark
  vec3 L = uSunColor * uSunI * RECIPROCAL_PI, col = alb * (L * sun * low * (face * 0.90 + thr * (0.20 + 1.15 * back) * smoothstep(0.25, 0.95, up)) + uSkyAmb * (0.34 + 0.66 * smoothstep(0.0, 0.9, up)) * 1.05); col += glow * vec3(0.55, 0.30, 1.0) * 0.9;
  gl_FragColor = vec4(applyAerial(col, vW), 0.4);
}`;

/** every row that stands near the road. -> update(camera), group */
export function createRows({ scene, G, cfg, heightTex }) {
  const group = new THREE.Group(), lite = cfg.lite || cfg.tier === 'low', R = cfg.lite ? { near: 9, far: 62 } : lite ? { near: 13, far: 84 } : cfg.mobile ? { near: 16, far: 110 } : cfg.tier === 'high' ? { near: 34, far: 190 } : { near: 24, far: 150 }; group.name = 'rows'; scene.add(group); ROWS.uniforms.uRowFar.value = R.far;
  const SORT = [['lavender', lavender, LAV, false, [0.66, 1, 1, 1]], ['sunflower', sunflowers, SUN, true, [1.72, 1, 0.9, 0]], ['vine', vines, VINE, true, [1.42, 1, 0.4, 0]]], all = [], CELL = 24; let count = 0;
  for (const [crop, draw, shape, srgb, size] of SORT) {
    const fields = G.fields.filter((f) => f.crop === crop && !f.plain); if (!fields.length) continue; const cells = new Map();
    for (const f of fields) { const [ax, az] = f.across, [lx, lz] = f.along; let q0 = 1e9, q1 = -1e9, p0 = 1e9, p1 = -1e9; const reach = Math.min(f.o1 + 6, R.far + 12); for (let s = f.s; s <= f.to; s += 8) for (const o of [f.o0, reach]) { const w = G.way.at(s, f.side * o), q = w.x * ax + w.z * az, p = w.x * lx + w.z * lz; q0 = Math.min(q0, q); q1 = Math.max(q1, q); p0 = Math.min(p0, p); p1 = Math.max(p1, p); }
      const grows = (x, z) => Math.abs(x) <= HALF - 4 && Math.abs(z) <= HALF - 4 && f.cover(x, z) >= 0.5 && f.cover(x + lx * 1.4, z + lz * 1.4) >= 0.3 && f.cover(x - lx * 1.4, z - lz * 1.4) >= 0.3;
      for (let k = Math.ceil(q0 / f.gap + f.phase - 0.5); k <= Math.floor(q1 / f.gap + f.phase + 0.5); k++) { const q = (k + 0.5 - f.phase) * f.gap; for (let p = p0, i = 0, was = false, here = grows(ax * q + lx * p0, az * q + lz * p0); p <= p1; p += SEG, i++) { const x = ax * q + lx * p, z = az * q + lz * p, next = grows(x + lx * SEG, z + lz * SEG), before = was, is = here; was = is; here = next; if (!is || G.offRoad(x, z) > reach) continue; const c = Math.floor(x / CELL) * 4096 + Math.floor(z / CELL); let L = cells.get(c); if (!L) cells.set(c, L = { x: (Math.floor(x / CELL) + 0.5) * CELL, z: (Math.floor(z / CELL) + 0.5) * CELL, d: [] }); L.d.push(x, z, f.i + 0.125 + (next ? 0 : 0.25) + (before ? 0 : 0.5), (Math.sin(k * 12.9898 + i * 78.233) * 43758.5453 % 1 + 1) % 1); } }
    }
    const list = [...cells.values()].map((c) => ({ x: c.x, z: c.z, d: new Float32Array(c.d) })), map = cutout(draw(), srgb), own = { uMap: { value: map }, uHeight: { value: heightTex }, uSoil: GROUND.uSoil, uSize: { value: new THREE.Vector4(...size) } }, n = list.reduce((a, c) => a + c.d.length / 4, 0); count += n;
    const mesh = (geo, most, reach, plants) => { const g = geo, b = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iR', b); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: `Rows ${crop}`, uniforms: { ...U, ...WAKE, ...ROWS.uniforms, ...own, ...(plants ? { uMap: { value: cutout(plants.draw(), true) } } : {}), uReach: { value: new THREE.Vector2(...reach) } }, defines: plants ? { PLANT: 1 } : {}, vertexShader: VS, fragmentShader: FS(crop), side: THREE.DoubleSide })); m.frustumCulled = false; m.castShadow = false; m.name = `rows ${crop}`; m.visible = false; group.add(m); return { m, b, most }; };
    const most = Math.min(n, Math.ceil(2.2 * R.far * R.far / (SEG * fields[0].gap))), few = Math.min(n, Math.ceil(4.6 * (R.near + CELL) ** 2 / (SEG * fields[0].gap))); all.push({ crop, list, near: crop === 'sunflower' && !cfg.lite ? mesh(PLANTS.near(), few, [0, R.far], PLANTS) : mesh(shape.near(), few, [0, R.far]), far: mesh(shape.far(), most, [0, R.far]) });
  }
  const V = new THREE.Vector3(), last = new THREE.Vector3(1e9, 0, 0), look = new THREE.Vector3(); console.info('rows', count, 'pieces');
  return {
    group, count,
    /** which pieces are drawn: those round the camera, in front of it, the near ones with more stalks. Asked anew once it has moved or turned a little */
    update(camera, force = false) {
      camera.getWorldDirection(V); const p = camera.position; if (!force && Math.hypot(p.x - last.x, p.z - last.z) < 2.5 && V.dot(look) > 0.995) return; last.copy(p); look.copy(V); const l = Math.hypot(V.x, V.z) || 1, dx = V.x / l, dz = V.z / l, half = Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) + 0.16, steep = Math.abs(V.y) > 0.75, c = Math.cos(Math.min(1.5, half)), r = CELL * 0.71;
      for (const q of all) { let a = 0, b = 0; const A = q.near.b.array, B = q.far.b.array; for (const e of q.list) { const x = e.x - p.x, z = e.z - p.z, d = Math.hypot(x, z); if (d > R.far + r) continue; if (!steep && d > r * 1.6) { const f = (x * dx + z * dz) / d, ang = Math.acos(clamp(f, -1, 1)) - Math.asin(Math.min(1, r / d)); if (ang > half) continue; } const near = d - r < R.near && a + e.d.length / 4 <= q.near.most; if (near) { A.set(e.d, a * 4); a += e.d.length / 4; } else if (b + e.d.length / 4 <= q.far.most) { B.set(e.d, b * 4); b += e.d.length / 4; } }
        for (const [w, n] of [[q.near, a], [q.far, b]]) { w.m.visible = n > 0; w.m.geometry.instanceCount = n; if (n) { w.b.clearUpdateRanges(); w.b.addUpdateRange(0, n * 4); w.b.needsUpdate = true; } } }
    },
  };
}
