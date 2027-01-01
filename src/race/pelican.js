// What is chased on the turquoise coast: a pelican on a little red bicycle. It pedals through the air as if that were nothing special, beats its big white wings now and then,
// looks back over its shoulder to see how far you are, and carries its lunch in the basket. (crane.js flies it; here is only what it looks like and how it moves.)
import * as THREE from 'three';
import { U } from '../world/shared.js';
import { clamp, lerp } from '../worlds/lay.js';

const FEATHER = 0, SPARK = 1, PAINTED = 2, WHEEL = 3, CRANK = 4, PEDAL = 5, LEG = 6, HEAD = 7, WING = 8, SCARF = 9, TAU = Math.PI * 2;
const WHITE = [0.80, 0.77, 0.71], CREAM = [0.74, 0.66, 0.52], INK = [0.018, 0.018, 0.024], RED = [0.46, 0.012, 0.012], BILL = [0.78, 0.36, 0.035], POUCH = [0.82, 0.48, 0.10], ORANGE = [0.74, 0.25, 0.020], STEEL = [0.55, 0.56, 0.58], RUBBER = [0.70, 0.58, 0.40], WICKER = [0.44, 0.26, 0.10], FISH = [0.40, 0.56, 0.66], GOLD = [0.74, 0.44, 0.06], SKIN = [0.80, 0.56, 0.30];
// where the bicycle has its parts: metres, its nose along +z, x to its left
const BB = [0, -0.60, -0.04], BACK = [0, -0.62, -0.42], FRONT = [0, -0.62, 0.44], R = 0.255, ARM = 0.10, NECK = [0, 0.66, 0.165], HIP = [0.072, -0.07, -0.04], LONG = 0.645, ELBOW = 0.50;

class Form {
  constructor() { this.p = []; this.n = []; this.c = []; this.k = []; this.i = []; }
  /** a shape of three.js; col: a colour or what colour a place has; kind, a, b, c: what the paint needs to know */
  add(g, col, kind = FEATHER, a = 0, b = 0, c = 0) { const P = g.attributes.position, N = g.attributes.normal, o = this.p.length / 3; for (let i = 0; i < P.count; i++) { const v = [P.getX(i), P.getY(i), P.getZ(i)]; this.p.push(...v); this.n.push(N.getX(i), N.getY(i), N.getZ(i)); this.c.push(...(typeof col === 'function' ? col(...v) : col)); this.k.push(kind, a, b, c); } for (let i = 0; i < g.index.count; i++) this.i.push(o + g.index.getX(i)); return this; }
  ball(r, [x, y, z], col, ...k) { return this.add(new THREE.SphereGeometry(1, 12, 9).scale(...(Array.isArray(r) ? r : [r, r, r])).translate(x, y, z), col, ...k); }
  rod(a, b, r, col, ...k) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), l = d.length(), g = new THREE.CylinderGeometry(r, r, l, 7); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return this.add(g, col, ...k); }
  bow(list, r, col, ...k) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(list.map((q) => new THREE.Vector3(...q))), list.length * 4, r, 6), col, ...k); }
  /** a soft thing along a line: [y, z, how wide, how high]; n: round it */
  skin(line, n, col, ...k) {
    const o = this.p.length / 3, m = line.length; line.forEach(([y, z, w, h = w], i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(m - 1, i + 1)], ty = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(ty, tz) || 1, uy = tz / l, uz = -ty / l, taper = (a[3] ?? a[2]) - (b[3] ?? b[2]); for (let j = 0; j <= n; j++) { const t = j / n * TAU, s = Math.sin(t), c = Math.cos(t), v = [s * w, y + uy * c * h, z + uz * c * h], f = taper / l, nn = [s, uy * c + ty / l * f, uz * c + tz / l * f], q = Math.hypot(...nn) || 1; this.p.push(...v); this.n.push(nn[0] / q, nn[1] / q, nn[2] / q); this.c.push(...(typeof col === 'function' ? col(...v, i / (m - 1), c) : col)); this.k.push(k[0] || 0, k[1] || 0, k[2] || 0, k[3] || 0); } });
    for (let i = 0; i < m - 1; i++) for (let j = 0; j < n; j++) { const a = o + i * (n + 1) + j, b = a + 1, c = a + n + 1, d = c + 1; this.i.push(a, c, b, b, c, d); } return this;
  }
  /** a thin leaf: rows of places, seen from both sides */
  leaf(rows, col, kind = FEATHER, a = 0, b = 0) { const o = this.p.length / 3, m = rows[0].length; rows.forEach((r, i) => r.forEach((v, j) => { const q = rows[Math.min(rows.length - 1, i + 1)][j], w = rows[Math.max(0, i - 1)][j], e = r[Math.min(m - 1, j + 1)], f = r[Math.max(0, j - 1)], A = [q[0] - w[0], q[1] - w[1], q[2] - w[2]], B = [e[0] - f[0], e[1] - f[1], e[2] - f[2]], n = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]], l = (Math.hypot(...n) || 1) * (n[1] < 0 ? -1 : 1); this.p.push(...v); this.n.push(n[0] / l, n[1] / l, n[2] / l); this.c.push(...(typeof col === 'function' ? col(i / (rows.length - 1), j / (m - 1)) : col)); this.k.push(kind, a, b, i / (rows.length - 1)); })); for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < m - 1; j++) { const a0 = o + i * m + j; this.i.push(a0, a0 + m, a0 + 1, a0 + 1, a0 + m, a0 + m + 1); } return this; }
  done() { const g = new THREE.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); f('position', this.p, 3); f('normal', this.n, 3); f('aC', this.c, 3); f('aK', this.k, 4); g.setIndex(this.i); return g; }
}

function rider() {
  const B = new Form();
  // ---- the bird: one soft line from its tail over the breast up the bent neck
  B.skin([[-0.045, -0.47, 0.02, 0.012], [-0.02, -0.41, 0.085, 0.05], [0.02, -0.31, 0.150, 0.120], [0.065, -0.16, 0.190, 0.175], [0.125, 0.00, 0.188, 0.185], [0.200, 0.115, 0.150, 0.150], [0.285, 0.190, 0.100, 0.100], [0.375, 0.222, 0.066, 0.066], [0.470, 0.205, 0.051, 0.053], [0.565, 0.172, 0.047, 0.050], [0.640, 0.162, 0.050, 0.054], [0.690, 0.172, 0.030, 0.03]], 14, (x, y, z, t) => (t > 0.50 && t < 0.64 && z > 0.10 ? CREAM : WHITE));
  for (let i = -2; i <= 2; i++) { const a = i * 0.24; B.leaf([[[-0.028 + i * 0.03, -0.015, -0.38], [0.028 + i * 0.03, -0.015, -0.38]], [[Math.sin(a) * 0.16 - 0.032, -0.040, -0.38 - Math.cos(a) * 0.17], [Math.sin(a) * 0.16 + 0.032, -0.040, -0.38 - Math.cos(a) * 0.17]], [[Math.sin(a) * 0.23 - 0.012, -0.055, -0.38 - Math.cos(a) * 0.25], [Math.sin(a) * 0.23 + 0.012, -0.055, -0.38 - Math.cos(a) * 0.25]]], (t) => WHITE.map((v) => v * (1 - 0.18 * t))); }
  for (const s of [-1, 1]) B.ball([0.062, 0.095, 0.075], [HIP[0] * s * 1.05, -0.035, -0.035], WHITE);
  // ---- its head, which turns: the long bill with the pouch under it, a helmet, of course
  const H = (g, ...a) => B[g](...a, HEAD); H('ball', [0.068, 0.070, 0.092], [0, 0.710, 0.195], WHITE); for (const s of [-1, 1]) { H('ball', [0.016, 0.026, 0.030], [0.056 * s, 0.712, 0.240], SKIN); H('ball', 0.0125, [0.067 * s, 0.715, 0.243], INK); H('ball', 0.0045, [0.0765 * s, 0.720, 0.248], [1.6, 1.6, 1.6]); H('bow', [[0.066 * s, 0.735, 0.20], [0.070 * s, 0.690, 0.205], [0.035 * s, 0.632, 0.215], [0, 0.625, 0.22]], 0.0055, INK); }
  B.skin([[0.712, 0.262, 0.034, 0.028], [0.700, 0.34, 0.032, 0.020], [0.672, 0.47, 0.029, 0.015], [0.640, 0.60, 0.028, 0.012], [0.612, 0.70, 0.026, 0.012], [0.590, 0.76, 0.018, 0.013], [0.565, 0.772, 0.004, 0.006]], 8, (x, y, z) => (z > 0.735 ? ORANGE : BILL), HEAD);
  B.skin([[0.668, 0.262, 0.036, 0.046], [0.640, 0.32, 0.041, 0.070], [0.612, 0.40, 0.040, 0.078], [0.606, 0.50, 0.034, 0.060], [0.602, 0.60, 0.025, 0.036], [0.592, 0.70, 0.014, 0.014], [0.584, 0.745, 0.003, 0.003]], 9, (x, y, z, t, c) => (c < -0.2 ? POUCH : BILL), HEAD);
  B.add(new THREE.SphereGeometry(1, 16, 7, 0, TAU, 0, Math.PI * 0.52).scale(0.086, 0.072, 0.122).rotateX(0.10).translate(0, 0.728, 0.178), (x, y) => (Math.abs(Math.abs(x) - 0.030) < 0.011 && y > 0.745 ? INK : Math.abs(x) < 0.012 ? WHITE : RED), HEAD, 1); for (const [x, a] of [[-0.02, 0.1], [0.012, -0.05], [0.03, 0.2]]) B.leaf([[[x - 0.012, 0.715, 0.105], [x + 0.012, 0.715, 0.105]], [[x * 1.6 - 0.009, 0.690 - a * 0.1, 0.045], [x * 1.6 + 0.009, 0.690 - a * 0.1, 0.045]], [[x * 2.2, 0.655 - a * 0.1, 0.005], [x * 2.2 + 0.003, 0.655 - a * 0.1, 0.005]]], CREAM, HEAD);
  // ---- a scarf: round its neck, and a long end in the wind
  B.add(new THREE.TorusGeometry(0.072, 0.027, 8, 16).rotateX(Math.PI / 2 - 0.30).translate(0, 0.365, 0.214), (x, y, z) => (Math.sin(Math.atan2(x, z - 0.214) * 5) > 0 ? RED : WHITE)); for (const s of [0, 1]) B.leaf(Array.from({ length: 15 }, (_, i) => { const t = i / 14, w = 0.036 * (1 - 0.15 * t); return [-1, 0, 1].map((k) => [0.050 - s * 0.052 + k * w, 0.370 - s * 0.012 - 0.03 * t, 0.155 - t * (0.62 - 0.13 * s)]); }), (t) => (Math.floor(t * 7.01) % 2 ? WHITE : RED), SCARF, s);
  // ---- the bicycle
  const head = [0, -0.15, 0.290], low = [0, -0.27, 0.318], seat = [0, -0.235, -0.170], P = [PAINTED]; for (const [a, b, r] of [[BB, seat, 0.017], [seat, [0, -0.185, 0.298], 0.016], [BB, low, 0.019], [head, low, 0.021]]) B.rod(a, b, r, RED, ...P); for (const s of [-1, 1]) { B.rod([0.030 * s, BACK[1], BACK[2]], [0.022 * s, BB[1], BB[2]], 0.010, RED, ...P); B.rod([0.030 * s, BACK[1], BACK[2]], [0.015 * s, seat[1], seat[2]], 0.009, RED, ...P); B.bow([[0.012 * s, low[1], low[2]], [0.032 * s, -0.36, 0.345], [0.032 * s, -0.50, 0.392], [0.032 * s, FRONT[1], FRONT[2]]], 0.010, RED, ...P); }
  B.rod(seat, [0, -0.150, -0.190], 0.012, STEEL, ...P); B.ball([0.085, 0.026, 0.120], [0, -0.130, -0.195], [0.20, 0.085, 0.030], ...P); B.rod(head, [0, -0.045, 0.262], 0.012, STEEL, ...P); B.bow([[0.235, -0.030, 0.085], [0.215, -0.028, 0.190], [0.110, -0.036, 0.262], [0, -0.045, 0.268], [-0.110, -0.036, 0.262], [-0.215, -0.028, 0.190], [-0.235, -0.030, 0.085]], 0.0095, STEEL, ...P); for (const s of [-1, 1]) B.rod([0.237 * s, -0.030, 0.06], [0.226 * s, -0.029, 0.150], 0.017, [0.20, 0.085, 0.030], ...P); B.ball(0.022, [0.10, -0.012, 0.262], GOLD, ...P);
  for (const [c, k] of [[BACK, 0], [FRONT, 1]]) { B.add(new THREE.TorusGeometry(R - 0.017, 0.0175, 8, 28).rotateY(Math.PI / 2).translate(...c), RUBBER, WHEEL, k); B.add(new THREE.TorusGeometry(R - 0.038, 0.0085, 6, 28).rotateY(Math.PI / 2).translate(...c), STEEL, WHEEL, k); B.add(new THREE.CylinderGeometry(0.016, 0.016, 0.07, 8).rotateZ(Math.PI / 2).translate(...c), STEEL, WHEEL, k); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, e = i % 2 ? 0.014 : -0.014; B.rod([e, c[1], c[2]], [0, c[1] + Math.cos(a) * (R - 0.04), c[2] + Math.sin(a) * (R - 0.04)], 0.0026, STEEL, WHEEL, k); } const arc = (f0, f1) => Array.from({ length: 8 }, (_, i) => { const a = lerp(f0, f1, i / 7); return [-0.030, 0.030].map((x) => [x, c[1] + Math.cos(a) * (R + 0.022), c[2] + Math.sin(a) * (R + 0.022)]); }); B.leaf(k ? arc(-1.5, 0.55) : arc(-2.0, 0.35), RED, PAINTED); }
  B.add(new THREE.TorusGeometry(0.056, 0.008, 6, 18).rotateY(Math.PI / 2).translate(0.040, BB[1], BB[2]), STEEL, CRANK); for (const s of [-1, 1]) { B.rod([0.052 * s, BB[1], BB[2]], [0.058 * s, BB[1] + ARM * s, BB[2]], 0.0095, STEEL, CRANK); B.add(new THREE.BoxGeometry(0.075, 0.016, 0.060).translate(0.095 * s, 0, 0), INK, PEDAL, s);
    // its legs: two bones that follow the pedal, and broad orange feet
    B.add(new THREE.CylinderGeometry(0.0165, 0.0165, 1, 7, 10, true), ORANGE, LEG, s); B.leaf([[[0.085 * s - 0.012, 0.020, -0.045], [0.085 * s + 0.012, 0.020, -0.045]], [[0.085 * s - 0.040, 0.018, 0.030], [0.085 * s + 0.040, 0.018, 0.030]], [[0.085 * s - 0.062, 0.010, 0.092], [0.085 * s + 0.062, 0.010, 0.092]]], ORANGE, PEDAL, s); }
  // ---- the basket in front, with lunch
  const b0 = [0, -0.075, 0.440]; B.add(new THREE.CylinderGeometry(0.125, 0.095, 0.150, 14, 5, true).scale(1, 1, 0.80).translate(...b0), (x, y, z) => WICKER.map((v) => v * (0.62 + 0.55 * (Math.floor((y + 1) * 33.4) % 2 === Math.floor(Math.atan2(x, z - b0[2]) * 4.46 + 20) % 2 ? 1 : 0))), PAINTED, 1); B.add(new THREE.TorusGeometry(0.125, 0.011, 6, 18).rotateX(Math.PI / 2).scale(1, 1, 0.80).translate(0, b0[1] + 0.075, b0[2]), WICKER, PAINTED, 1); B.rod([0, -0.16, 0.30], [0, -0.14, 0.36], 0.010, STEEL, ...P);
  for (const [x, z, a, h] of [[-0.045, 0.43, -0.35, 0.10], [0.04, 0.46, 0.30, 0.13], [0.005, 0.40, 0.05, 0.085]]) { const y = b0[1] + 0.05, q = [x + a * h, y + h, z]; B.skin([[y - 0.06, z, 0.013, 0.026], [y, z, 0.016, 0.030], [y + h * 0.6, z, 0.009, 0.016], [y + h * 0.82, z, 0.005, 0.008]], 7, FISH, PAINTED); B.leaf([[[q[0] - x * 0 - a * h, y + h * 0.78, z - 0.006], [q[0] - a * h, y + h * 0.78, z + 0.006]], [[q[0] - a * h * 0.6, y + h * 1.10, z - 0.036], [q[0] - a * h * 0.6, y + h * 1.10, z + 0.036]]], FISH, PAINTED); }
  return B.done();
}

/** a wing: broad, white, black where it ends in long fingers. It is turned a little, so that one sees its upper side from behind */
function wing(s) {
  const B = new Form(), rows = [[0.05, 0.19, -0.24, 0], [0.22, 0.24, -0.25, 0.030], [0.40, 0.27, -0.24, 0.046], [0.50, 0.28, -0.22, 0.050], [0.66, 0.27, -0.20, 0.046], [0.82, 0.24, -0.16, 0.036], [0.96, 0.19, -0.08, 0.022]], tilt = (z) => 0.44 * z, at = (x, z, h) => [x * s, h + tilt(z), z];
  B.leaf(rows.map(([x, a, b, h]) => [0, 0.10, 0.30, 0.55, 0.78, 1].map((k) => at(x, lerp(a, b, k), h * Math.sin(Math.PI * Math.min(1, 0.25 + k * 0.8))))), (t, k) => { const dark = clamp((k - (0.97 - 0.55 * clamp((t - 0.35) * 1.6, 0, 1))) * 9, 0, 1); return WHITE.map((v, i) => lerp(v, INK[i], dark)); }, WING, s);
  for (let i = 0; i < 6; i++) { const f = i / 5, z0 = lerp(0.175, -0.050, f), a = lerp(0.62, -0.42, f), l = lerp(0.36, 0.40, Math.sin(f * 2.4)), x0 = 0.90 - 0.02 * i, w = 0.030; B.leaf([0, 0.35, 0.7, 0.92, 1].map((t) => { const x = x0 + Math.cos(a * 0.75) * l * t, z = z0 + Math.sin(a * 0.75) * l * t, q = w * (t > 0.9 ? 0.55 * (1 - (t - 0.92) * 9) : 1), h = 0.020 + 0.075 * t * t; return [-1, 0, 1].map((k) => at(x - Math.sin(a * 0.75) * q * k, z + Math.cos(a * 0.75) * q * k, h - Math.abs(k) * 0.004)); }), (t) => WHITE.map((v, j) => lerp(v, INK[j], clamp(t * 5, 0, 1))), WING, s); }
  return B.done();
}

const n3 = (v) => `vec3(${v.map((q) => q.toFixed(4)).join(', ')})`;
const VERTEX = /* glsl */`
attribute vec3 aC; attribute vec4 aK; uniform float uTurn, uLook, uFlap, uBlow; varying vec3 vC, vN, vV; varying vec2 vK;
void turnX(inout vec3 p, inout vec3 n, vec3 c, float a) { float s = sin(a), k = cos(a); p -= c; p.yz = vec2(p.y * k - p.z * s, p.y * s + p.z * k); n.yz = vec2(n.y * k - n.z * s, n.y * s + n.z * k); p += c; }
void main() {
  vec3 p = position, n = normal; vC = aC; vK = vec2(aK.x, aK.y); float s = aK.y;
  if (aK.x > 8.5) { float t = aK.w; p += vec3(sin(uBlow * 7.0 - t * 6.5 + s * 1.9) * 0.085, sin(uBlow * 5.3 - t * 5.2 + s * 2.7) * 0.075 + 0.05 * t, 0.0) * t; n = normalize(n + vec3(cos(uBlow * 7.0 - t * 6.5) * 0.4, 0.0, cos(uBlow * 5.3 - t * 5.2) * 0.5)); }
  else if (aK.x > 7.5) { float x = p.x * s - ${ELBOW.toFixed(2)}; if (x > 0.0) { float a = uFlap * s, k = cos(a), q = sin(a); p.x -= ${ELBOW.toFixed(2)} * s; p.xy = vec2(p.x * k - p.y * q, p.x * q + p.y * k); n.xy = vec2(n.x * k - n.y * q, n.x * q + n.y * k); p.x += ${ELBOW.toFixed(2)} * s; } }
  else if (aK.x > 6.5) { vec3 c = ${n3(NECK)}; float k = cos(uLook), q = sin(uLook); p -= c; p.xz = vec2(p.x * k + p.z * q, p.z * k - p.x * q); n.xz = vec2(n.x * k + n.z * q, n.z * k - n.x * q); p += c; }
  else if (aK.x > 3.5) {
    vec3 b = ${n3(BB)}; if (aK.x < 4.5) turnX(p, n, b, uTurn); else { vec3 w = b + vec3(0.0, cos(uTurn), sin(uTurn)) * ${ARM.toFixed(3)} * s;
      if (aK.x < 5.5) { float a = 0.10 + 0.22 * sin(uTurn + (s > 0.0 ? 0.0 : 3.1416)); turnX(p, n, vec3(0.0), a); p += w; }
      else { vec3 h = ${n3(HIP)} * vec3(s, 1.0, 1.0), f = w + vec3(0.085 * s, 0.022, -0.030), d = f - h, l = normalize(d); float half_ = length(d) * 0.5, out_ = sqrt(max(0.0, ${(LONG / 2 * LONG / 2).toFixed(5)} - half_ * half_)), t = p.y + 0.5; vec3 m = h + d * 0.5 + normalize(cross(vec3(1.0, 0.0, 0.0), l)) * -out_ , a = t < 0.5 ? mix(h, m, t * 2.0) : mix(m, f, t * 2.0 - 1.0), e = normalize(t < 0.5 ? m - h : f - m), u = vec3(1.0, 0.0, 0.0), v = normalize(cross(e, u)); p = a + u * position.x + v * position.z; n = normalize(u * normal.x + v * normal.z); } } }
  else if (aK.x > 2.5) { vec3 c = s > 0.5 ? ${n3(FRONT)} : ${n3(BACK)}; turnX(p, n, c, uTurn * 1.9); }
  vN = mat3(modelMatrix) * n; vec4 w = modelMatrix * vec4(p, 1.0); vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAGMENT = /* glsl */`
uniform vec3 uSunDir; varying vec3 vC, vN, vV; varying vec2 vK;
void main() {
  vec3 n = normalize(vN), v = normalize(vV); if (dot(n, v) < 0.0) n = -n; float d = dot(n, uSunDir), e = 1.0 - max(dot(n, v), 0.0), k = vK.x; vec3 h = normalize(v + uSunDir), c;
  if (k > 0.5 && k < 1.5) c = vC * 1.9;
  else if (k > 1.5 && k < 5.5 && !(k > 1.5 && k < 2.5 && vK.y > 0.5)) c = vC * (0.42 + 0.20 * n.y + 0.85 * max(d, 0.0)) + vec3(1.0, 0.95, 0.86) * (0.55 * pow(max(dot(n, h), 0.0), 70.0) + 0.10 * pow(e, 4.0));   // paint and steel
  else { c = vC * (0.50 + 0.20 * n.y + 0.72 * max(d, 0.0) + (k > 7.5 ? 0.60 : 0.22) * max(-d, 0.0)); c += (vC * 0.5 + 0.02) * pow(e, 3.0) * 0.55; }                                                                // feathers, cloth, skin: soft, and the sun shines through the wings
  gl_FragColor = vec4(c, 0.4);
}`;

export const pelican = {
  parts: () => [rider(), wing(-1), wing(1)], hinge: 0.215,
  paint: () => new THREE.ShaderMaterial({ name: 'Pelican', side: THREE.DoubleSide, uniforms: { uSunDir: U.uSunDir, uTurn: { value: 0 }, uLook: { value: 0 }, uFlap: { value: 0 }, uBlow: { value: 0 } }, vertexShader: VERTEX, fragmentShader: FRAGMENT }),
  /** once a picture: it pedals faster the closer you are, and looks back to see where you are. q: { dt, t, beat, fast (0..1), mode } */
  move(mat, { dt, t, beat, fast, mode }) { const u = mat.uniforms; u.uTurn.value = (u.uTurn.value + dt * (5.5 + 5.5 * fast)) % (TAU * 10); u.uBlow.value = (u.uBlow.value + dt) % 1000; u.uFlap.value = -0.16 - 0.34 * Math.sin(beat - 0.85); const back = mode === 'caught' ? 1.15 : mode === 'fly' ? (Math.sin(t * 0.75 + 0.9) > -0.45 ? 2.15 : 0.35) : 0; u.uLook.value += (back - u.uLook.value) * (1 - Math.exp(-dt * 4.2)); },
  ribbon: false, halo: [1.0, 0.62, 0.30], tail: [[0.55, 0.86, 0.94], [0.84, 0.80, 0.74], [0.30, 0.78, 0.84]], tailKinds: [SPARK, FEATHER, SPARK], much: [26, 13],
  beat: [3.6, 4.6], rest: 0.20, swing: 0.46, bob: 0.075, nose: [0.16, 0.06], size: 1.22,
};
