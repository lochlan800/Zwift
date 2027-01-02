// Tools for laying out a made-up world: smooth noise, a road through a few points, water with a shore, and a land that goes with them.
// Plain sums, no drawing: everything here can be tried out in Node (tests/worlds.test.js, tools/worlds/map.mjs).
import { mulberry32 } from '../world/heightfield.js';
import { bumps } from '../made/land.js';

export const RES = 4, HALF = 1900, COLS = HALF * 2 / RES + 1, TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, ease = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const X = (i) => -HALF + i * RES;                    // where column (or row) i of the land lies

/** all the chance in a world comes from one number */
export function dice(seed) {
  const rnd = mulberry32(seed >>> 0), n = bumps(rnd);
  return {
    rnd, n,
    pick: (a, b) => a + (b - a) * rnd(), int: (a, b) => a + Math.floor(rnd() * (b - a + 1)), one: (list) => list[Math.floor(rnd() * list.length)],
    /** bumps of several sizes, each half as big and half as high as the one before, -1 .. 1 */
    fbm(x, z, octaves = 4, gain = 0.5) { let a = 1, s = 0, t = 0; for (let i = 0; i < octaves; i++) { s += a * n(x, z); t += a; a *= gain; const q = x * 1.62 + z * 1.21 + 31.7; z = z * 1.62 - x * 1.21 + 17.3; x = q; } return s / t; },
    /** sharp ridges, 0 .. 1 */
    ridge(x, z, octaves = 4) { let a = 1, s = 0, t = 0, w = 1; for (let i = 0; i < octaves; i++) { let v = 1 - Math.abs(n(x, z)); v *= v * w; w = clamp(v * 1.6, 0, 1); s += a * v; t += a; a *= 0.5; const q = x * 1.62 + z * 1.21 + 31.7; z = z * 1.62 - x * 1.21 + 17.3; x = q; } return s / t; },
  };
}

/** a smooth curve through points [x, z], in steps of `step` metres */
export function curve(P, { closed = false, step = 2, soft = 6 } = {}) {
  const n = P.length, at = (i) => (closed ? P[((i % n) + n) % n] : i < 0 ? [2 * P[0][0] - P[1][0], 2 * P[0][1] - P[1][1]] : i >= n ? [2 * P[n - 1][0] - P[n - 2][0], 2 * P[n - 1][1] - P[n - 2][1]] : P[i]), raw = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), T = (p, q) => Math.sqrt(Math.hypot(q[0] - p[0], q[1] - p[1])) || 1e-3, t1 = T(a, b), t2 = t1 + T(b, c), t3 = t2 + T(c, d), m = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let k = 0; k < m; k++) { const t = t1 + (t2 - t1) * k / m, L = (p, q, u, v) => [0, 1].map((e) => p[e] * (v - t) / (v - u) + q[e] * (t - u) / (v - u)), A1 = L(a, b, 0, t1), A2 = L(b, c, t1, t2), A3 = L(c, d, t2, t3), B1 = L(A1, A2, 0, t2), B2 = L(A2, A3, t1, t3); raw.push(L(B1, B2, t1, t2)); }   // (centripetal: no loops, no overshooting)
  }
  if (!closed) raw.push(P[n - 1].slice());
  let R = even(raw, step, closed); for (let t = 0; t < soft; t++) R = R.map((p, i) => { const a = closed ? R[(i + R.length - 1) % R.length] : R[Math.max(0, i - 1)], b = closed ? R[(i + 1) % R.length] : R[Math.min(R.length - 1, i + 1)]; return i === 0 && !closed || i === R.length - 1 && !closed ? p : [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; });
  return even(R, step, closed);
}
function even(P, step, closed) {
  const n = P.length, m0 = closed ? n : n - 1, d = [0]; for (let i = 0; i < m0; i++) { const p = P[i], q = P[(i + 1) % n]; d.push(d[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
  const m = Math.max(1, Math.round(d[m0] / step)), out = []; for (let i = 0, k = 0; i < (closed ? m : m + 1); i++) { const s = d[m0] * i / m; while (k < m0 - 1 && d[k + 1] < s) k++; const t = clamp((s - d[k]) / Math.max(1e-9, d[k + 1] - d[k]), 0, 1), p = P[k], q = P[(k + 1) % n]; out.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)]); } return out;
}

/** heights along a road from a few marks [metres, height]: no corner where two slopes meet */
export function profile(marks, soft = 45) {
  const at = (s) => { let i = 0; while (i < marks.length - 2 && marks[i + 1][0] < s) i++; const [a, h] = marks[i], [b, g] = marks[i + 1]; return lerp(h, g, clamp((s - a) / (b - a), 0, 1)); };
  return (s) => { let v = 0, w = 0; for (let k = -6; k <= 6; k++) { const q = 1 - (k / 7) ** 2, g = q * q; v += g * at(s + k / 6 * soft); w += g; } return v / w; };   // (the straight pieces, seen through a soft window)
}

/** a road of straight pieces with round corners: points [x, z, radius of the corner there], in steps of `step` metres. Where two corners are too near to each other both
 *  get tighter; soft: how many rounds of easing there are where a bend begins and ends */
export function bends(P, { step = 2, soft = 8 } = {}) {
  const n = P.length, U = [], cut = new Array(n).fill(0), tan = new Array(n).fill(0); for (let i = 0; i + 1 < n; i++) { const dx = P[i + 1][0] - P[i][0], dz = P[i + 1][1] - P[i][1], l = Math.hypot(dx, dz); U.push([dx / l, dz / l, l]); }
  for (let i = 1; i + 1 < n; i++) { tan[i] = Math.tan(Math.acos(clamp(U[i - 1][0] * U[i][0] + U[i - 1][1] * U[i][1], -0.999, 1)) / 2); cut[i] = (P[i][2] ?? 60) * tan[i]; }
  for (let r = 0; r < 4; r++) for (let i = 0; i + 1 < n; i++) { const sum = cut[i] + cut[i + 1], most = U[i][2] * 0.98; if (sum > most) { cut[i] *= most / sum; cut[i + 1] *= most / sum; } }
  const fine = [[P[0][0], P[0][1]]]; for (let i = 1; i + 1 < n; i++) {
    const a = [P[i][0] - U[i - 1][0] * cut[i], P[i][1] - U[i - 1][1] * cut[i]]; if (cut[i] < 0.01) { fine.push([P[i][0], P[i][1]]); continue; } const r = cut[i] / tan[i], side = Math.sign(U[i - 1][0] * U[i][1] - U[i - 1][1] * U[i][0]) || 1, c = [a[0] - U[i - 1][1] * r * side, a[1] + U[i - 1][0] * r * side], turn = 2 * Math.atan(tan[i]) * side, m = Math.max(2, Math.ceil(Math.abs(turn) * r / 0.7));
    for (let k = 0; k <= m; k++) { const q = turn * k / m, x = a[0] - c[0], z = a[1] - c[1]; fine.push([c[0] + x * Math.cos(q) - z * Math.sin(q), c[1] + x * Math.sin(q) + z * Math.cos(q)]); }
  } fine.push([P[n - 1][0], P[n - 1][1]]);
  let all = 0; for (let i = 1; i < fine.length; i++) all += Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]); const m = Math.round(all / step), d = all / m; let out = [fine[0].slice()], go = d; for (let i = 1; i < fine.length && out.length < m; i++) { const [x0, z0] = fine[i - 1], [x1, z1] = fine[i], l = Math.hypot(x1 - x0, z1 - z0); while (go <= l && out.length < m) { out.push([x0 + (x1 - x0) * go / l, z0 + (z1 - z0) * go / l]); go += d; } go -= l; } out.push(fine[fine.length - 1].slice());
  for (let r = 0; r < soft; r++) { const o = out.map((q) => q.slice()); for (let i = 1; i + 1 < o.length; i++) for (const e of [0, 1]) out[i][e] = (o[i - 1][e] + 2 * o[i][e] + o[i + 1][e]) / 4; } return out;
}

/** how high the land lies, when all one knows is a few places [x, z, height, how wide it reaches (1)]: smooth between them, and far from all of them the mean. Worked out every `cell` metres */
export function lie(places, cell = 32) {
  const N = Math.ceil(HALF * 2 / cell) + 3, V = new Float32Array(N * N), at = (i) => -HALF + (i - 1) * cell; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = at(i), z = at(j); let s = 0, w = 0; for (const [px, pz, y, k = 1] of places) { const d = ((px - x) ** 2 + (pz - z) ** 2) / (k * k) + 900, g = 1 / (d * d); s += g * y; w += g; } V[j * N + i] = s / w; }
  const cub = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  return (x, z) => { const fx = clamp((x + HALF) / cell + 1, 1, N - 2.001), fz = clamp((z + HALF) / cell + 1, 1, N - 2.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, row = (q) => { const k = clamp(q, 0, N - 1) * N + i; return cub(V[k - 1], V[k], V[k + 1], V[k + 2] ?? V[k + 1], u); }; return cub(row(j - 1), row(j), row(j + 1), row(j + 2), v); };
}

/** A road: points [x, y, z] every two metres, and where a place beside it lies */
export class Way {
  constructor(flat, high) {
    this.s = [0]; for (let i = 1; i < flat.length; i++) this.s.push(this.s[i - 1] + Math.hypot(flat[i][0] - flat[i - 1][0], flat[i][1] - flat[i - 1][1]));
    this.len = this.s[flat.length - 1]; this.flat = flat; this.pts = flat.map((p, i) => [p[0], high(this.s[i]), p[1]]); this.high = high;
  }
  _i(s) { const n = this.flat.length; let i = clamp(Math.floor(s / this.len * (n - 1)), 0, n - 2); while (i > 0 && this.s[i] > s) i--; while (i < n - 2 && this.s[i + 1] < s) i++; return i; }
  /** s metres along, o metres to the left of it -> { x, y, z, tx, tz, yaw } */
  at(s, o = 0) {
    const i = this._i(s), a = this.pts[i], b = this.pts[i + 1], t = (s - this.s[i]) / Math.max(1e-9, this.s[i + 1] - this.s[i]), p = this.flat[Math.max(0, i - 2)], q = this.flat[Math.min(this.flat.length - 1, i + 3)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, tx = (q[0] - p[0]) / l, tz = (q[1] - p[1]) / l;
    return { x: lerp(a[0], b[0], t) + tz * o, y: lerp(a[1], b[1], t), z: lerp(a[2], b[2], t) - tx * o, tx, tz, yaw: Math.atan2(tx, tz) };
  }
}

/** For every point of the land the distance to a line of [x, z] (up to `reach`), and which of its points is the nearest.
 *  (first the nearest point for every place, by the lower envelope of parabolas, one direction after the other; then the true distance to the line there) */
export function nearest(P, reach, closed = false) {
  const N = COLS, n = P.length, F = 1e12, seed = new Int32Array(N * N).fill(-1), D = new Float32Array(N * N).fill(reach), I = new Int32Array(N * N).fill(-1);
  for (let k = 0; k < n; k++) { const i = Math.round((P[k][0] + HALF) / RES), j = Math.round((P[k][1] + HALF) / RES); if (i >= 0 && j >= 0 && i < N && j < N) seed[j * N + i] = k; }
  const g = new Float64Array(N * N), G = new Int32Array(N * N), v = new Int32Array(N), z = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) { let last = -1e6, by = -1; for (let j = 0; j < N; j++) { const q = j * N + i; if (seed[q] >= 0) { last = j; by = seed[q]; } const d = j - last; g[q] = by < 0 ? F : d * d; G[q] = by; } last = 1e7; by = -1; for (let j = N - 1; j >= 0; j--) { const q = j * N + i; if (seed[q] >= 0) { last = j; by = seed[q]; } const d = last - j; if (by >= 0 && d * d < g[q]) { g[q] = d * d; G[q] = by; } } }
  const most = (reach / RES + 2) ** 2, near = (k, x, y) => { let m = 1e9, at = k; for (let o = -2; o < 2; o++) { let a = k + o, b = a + 1; if (closed) { a = (a + n) % n; b = (b + n) % n; } else if (a < 0 || b >= n) continue; const p = P[a], q = P[b], dx = q[0] - p[0], dz = q[1] - p[1], L = dx * dx + dz * dz || 1e-9, t = clamp(((x - p[0]) * dx + (y - p[1]) * dz) / L, 0, 1), d = Math.hypot(p[0] + dx * t - x, p[1] + dz * t - y); if (d < m) { m = d; at = t < 0.5 ? a : b; } } near.i = at; return m; };
  for (let j = 0; j < N; j++) {
    const o = j * N; let k = -1; for (let q = 0; q < N; q++) { const f = g[o + q]; if (f >= F) continue; if (k < 0) { k = 0; v[0] = q; z[0] = -1e9; z[1] = 1e9; continue; } let s; for (;;) { const r = v[k]; s = (f + q * q - g[o + r] - r * r) / (2 * q - 2 * r); if (s <= z[k]) { if (--k < 0) { k = 0; v[0] = q; z[0] = -1e9; s = null; break; } } else break; } if (s === null) { z[1] = 1e9; continue; } k++; v[k] = q; z[k] = s; z[k + 1] = 1e9; }
    if (k < 0) continue; let c = 0; for (let q = 0; q < N; q++) { while (z[c + 1] < q) c++; const r = v[c], d2 = (q - r) * (q - r) + g[o + r]; if (d2 > most) continue; const d = near(G[o + r], X(q), X(j)); if (d < reach) { D[o + q] = d; I[o + q] = near.i; } }
  }
  return { D, I };
}
/** exactly where a place lies beside a piece of a road: (x, z) -> { s, o } (metres along it, metres to its left). nearest() is quicker for the whole land, but far from a nearly straight road its s jumps a little */
export function beside(way, a, b, step = 4) {
  const P = []; for (let s = a; s <= b; s += step) { const p = way.at(s, 0); P.push([p.x, p.z, p.tx, p.tz, s]); } const n = P.length, PX = Float64Array.from(P, (p) => p[0]), PZ = Float64Array.from(P, (p) => p[1]), out = { s: 0, o: 0 };
  return (x, z) => { let m = 1e12, i = 0; for (let k = 0; k < n; k += 8) { const dx = x - PX[k], dz = z - PZ[k], d = dx * dx + dz * dz; if (d < m) { m = d; i = k; } } for (let k = Math.max(0, i - 8), e = Math.min(n - 1, i + 8); k <= e; k++) { const dx = x - PX[k], dz = z - PZ[k], d = dx * dx + dz * dz; if (d < m) { m = d; i = k; } } const p = P[i], dx = x - p[0], dz = z - p[1], t = clamp(dx * p[2] + dz * p[3], -step / 2, step / 2), left = dx * p[3] - dz * p[2]; out.s = p[4] + t; out.o = Math.hypot(dx - t * p[2], dz - t * p[3]) * (left < 0 ? -1 : 1); return out; };
}
/** the smaller of two numbers, with the corner between them rounded off over k */
export const least = (a, b, k) => { const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h); };
/** which points of the land lie inside a ring of [x, z]: 1 inside */
export function inside(ring, out = new Uint8Array(COLS * COLS), value = 1) {
  const n = ring.length; for (let j = 0; j < COLS; j++) {
    const z = X(j) + 1e-4, cut = []; for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n]; if ((a[1] > z) !== (b[1] > z)) cut.push(a[0] + (z - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); } cut.sort((a, b) => a - b);
    for (let k = 0; k + 1 < cut.length; k += 2) for (let i = Math.max(0, Math.ceil((cut[k] + HALF) / RES)); i <= Math.min(COLS - 1, Math.floor((cut[k + 1] + HALF) / RES)); i++) out[j * COLS + i] = value;
  } return out;
}
export const within = (ring, x, z) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };

/** reads the land between its points, on the same two triangles to a square as it is drawn with */
export const reader = (h) => (x, z) => {
  const fx = clamp((x + HALF) / RES, 0, COLS - 1.001), fz = clamp((z + HALF) / RES, 0, COLS - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * COLS + i; return u + v < 1 ? h[k] + (h[k + 1] - h[k]) * u + (h[k + COLS] - h[k]) * v : h[k + COLS + 1] + (h[k + COLS] - h[k + COLS + 1]) * (1 - u) + (h[k + 1] - h[k + COLS + 1]) * (1 - v);
};

/** brings the land to a road: level with it for `flat` metres to each side, then up or down to what it was, no steeper than `slope`.
 *  free(s): true where the road stands above the land on its own (a bridge) */
export function roadbed(h, way, { flat = 6, slope = 0.42, reach = 90, drop = 0.12, free = null } = {}) {
  const near = nearest(way.flat, reach); for (let k = 0; k < h.length; k++) {
    const d = near.D[k]; if (d >= reach) continue; const i = near.I[k]; if (free && free(way.s[i])) continue; const y = way.pts[i][1] - drop, off = Math.max(0, d - flat), most = off * slope * ease(-2, 10, off + 2), v = h[k], w = ease(reach, reach * 0.55, d);
    h[k] = lerp(v, clamp(v, y - most, y + most), w);
  } return near;
}

/** a level place of radius r for something to stand on, soft metres until the land is as it was; -> its height (y: as high as the land in its middle if not given) */
export function level(h, x, z, r, soft, y = reader(h)(x, z)) {
  const q = Math.ceil((r + soft) / RES) + 1, i0 = Math.round((x + HALF) / RES), j0 = Math.round((z + HALF) / RES); for (let j = Math.max(0, j0 - q); j <= Math.min(COLS - 1, j0 + q); j++) for (let i = Math.max(0, i0 - q); i <= Math.min(COLS - 1, i0 + q); i++) { const k = j * COLS + i; h[k] = lerp(h[k], y, ease(r + soft, r, Math.hypot(X(i) - x, X(j) - z))); } return y;
}

/** keeps things apart: put(x, z, r) is true if nothing else stands within r there */
export class Room {
  constructor(cell = 8) { this.c = cell; this.m = new Map(); }
  free(x, z, r) { const c = this.c, k = Math.ceil(r / c), i0 = Math.floor(x / c), j0 = Math.floor(z / c); for (let j = j0 - k; j <= j0 + k; j++) for (let i = i0 - k; i <= i0 + k; i++) { const a = this.m.get(i * 73856 + j); if (a) for (const p of a) if (Math.hypot(p[0] - x, p[1] - z) < r + p[2]) return false; } return true; }
  add(x, z, r = 0) { const k = Math.floor(x / this.c) * 73856 + Math.floor(z / this.c); let a = this.m.get(k); if (!a) this.m.set(k, a = []); a.push([x, z, r]); }
  put(x, z, r, own = 0) { if (!this.free(x, z, r)) return false; this.add(x, z, own); return true; }
}
