// The land of the heart rate ride. No survey behind it: every visit gets a new one, made from a number (the seed) in a blink. It hands over
// the same things as the map of a real ride (data.js): heights, what grows where, and lists of roads, walls, trees and buildings.
//
// The road goes once round the middle of the land and never crosses a line from there twice. That is what lets the hills grow while you ride
// (lift.js): a hill is lifted under the road and under everything beside it by the direction it lies in, as seen from the middle. By itself the
// road is level; only the land beside it rises and falls.
import { mulberry32 } from '../world/heightfield.js';

export const WIDE = 5.6;                                   // the road (m)
export const LEVEL = 200;                                  // its height above the sea
const RES = 4, HALF = 1900, COLS = HALF * 2 / RES + 1, TAU = Math.PI * 2, N0 = 409000, E0 = 421000;   // (the hills on the horizon are those south of Huddersfield, with the mast of Emley Moor to the north)
const MOST = 0.62;                                         // the road never points further than this away from going round the middle (radians)
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, ease = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

/** smooth noise from -1 to 1, about one bump per unit */
export function bumps(rnd) {
  const P = new Uint8Array(512), G = new Float64Array(512); { const p = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
  for (let i = 0; i < 256; i++) { const a = rnd() * TAU; G[i * 2] = Math.cos(a); G[i * 2 + 1] = Math.sin(a); }
  const dot = (i, j, x, y) => { const k = P[P[i & 255] + (j & 255)] * 2; return G[k] * x + G[k + 1] * y; };
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, fu = u * u * u * (u * (u * 6 - 15) + 10), fv = v * v * v * (v * (v * 6 - 15) + 10), a = dot(i, j, u, v), b = dot(i + 1, j, u - 1, v), c = dot(i, j + 1, u, v - 1), d = dot(i + 1, j + 1, u - 1, v - 1);
    return 1.5 * (a + (b - a) * fu + (c - a) * fv + (a - b - c + d) * fu * fv);
  };
}

// ---------------------------------------------------------------- the road
// Straights joined by bends, always onwards round the middle; at the end a last bend finds its way back to where it began.
// -> points every 2 m along the middle of the road, [x, z], the last one next to the first
export function ringRoad(rnd) {
  const STEP = 2, near = 1010, far = 1290;
  for (let go = 0; go < 400; go++) {
    let a = 0, r = lerp(1080, 1220, rnd()), f = Math.PI / 2, x = r, z = 0; const P = [[x, z]], r0 = r, f0 = f; let ok = true, aim = lerp(near, far, rnd()), left = 3, sharp = 0;
    const step = (k) => { f += k * STEP; x += Math.cos(f) * STEP; z += Math.sin(f) * STEP; P.push([x, z]); const b = Math.atan2(z, x); a += turn(b - (a % TAU)); r = Math.hypot(x, z); };
    while (a < TAU - 0.62 && ok) {
      // a few ideas for the next straight; the one that leads best to where the road is heading for is taken
      let best = null; if (--left <= 0) { aim = a > TAU - 1.7 ? r0 : lerp(near, far, rnd()); left = 2 + Math.floor(rnd() * 3); }
      for (let i = 0; i < 14; i++) {
        const long = rnd() < 0.3 ? lerp(230, 420, rnd()) : lerp(50, 230, rnd()), off = lerp(-MOST + 0.04, MOST - 0.04 - long / r, rnd()), rho = rnd() < 0.22 ? lerp(42, 60, rnd()) : lerp(65, 190, rnd());
        const to = a + Math.PI / 2 - off, d = turn(to - f), end = r + long * Math.sin(off + long / r / 2); if (Math.abs(d) < 0.16) continue;
        const score = Math.abs(end - aim) / 60 + (end < near - 20 || end > far + 20 ? 9 : 0) - Math.min(0.95, Math.abs(d)) * 2.4 + rnd() * 1.2 + (rho < 62 && sharp > 0 ? 2 : 0); if (!best || score < best.score) best = { score, long, to, d, rho };
      }
      if (!best) { ok = false; break; } sharp = best.rho < 62 ? 3 : sharp - 1;
      const n = Math.max(1, Math.round(Math.abs(best.d) * best.rho / STEP)), k = best.d / n / STEP; for (let i = 0; i < n; i++) step(k); for (let i = 0; i < best.long / STEP; i++) step(0);
      if (r < near - 70 || r > far + 70) ok = false;
    }
    if (!ok) continue;
    // back to the start: one sweeping curve from here to there
    const D = Math.hypot(P[0][0] - x, P[0][1] - z), h = D * 0.36, A = [x, z], B = [x + Math.cos(f) * h, z + Math.sin(f) * h], E = P[0], C = [E[0] - Math.cos(f0) * h, E[1] - Math.sin(f0) * h], m = Math.round(D / STEP);
    for (let i = 1; i < m; i++) { const t = i / m, s = 1 - t; P.push([0, 1].map((q) => s * s * s * A[q] + 3 * s * s * t * B[q] + 3 * s * t * t * C[q] + t * t * t * E[q])); }
    const L = even(soft(P, 26), STEP); if (fair(L)) return L;
  }
  throw new Error('no road');
}
const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// the corners between straights and bends made gentle, as a road has them
function soft(P, times) { const n = P.length; let a = P; for (let t = 0; t < times; t++) a = a.map((p, i) => { const q = a[(i + n - 1) % n], s = a[(i + 1) % n]; return [(q[0] + 2 * p[0] + s[0]) / 4, (q[1] + 2 * p[1] + s[1]) / 4]; }); return a; }
function even(P, step) {
  const n = P.length, d = [0]; for (let i = 0; i < n; i++) { const p = P[i], q = P[(i + 1) % n]; d.push(d[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
  const m = Math.round(d[n] / step), out = []; for (let i = 0, k = 0; i < m; i++) { const s = d[n] * i / m; while (d[k + 1] < s) k++; const t = (s - d[k]) / Math.max(1e-9, d[k + 1] - d[k]), p = P[k], q = P[(k + 1) % n]; out.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)]); } return out;
}
// never too far off its way round, never tighter than a bend you can ride, far enough from the edge
function fair(P) {
  const n = P.length; for (let i = 0; i < n; i++) {
    const [x, z] = P[i], q = P[(i + 1) % n], o = P[(i + n - 4) % n], s = P[(i + 4) % n], r = Math.hypot(x, z), dx = q[0] - x, dz = q[1] - z; if (r < 900 || r > 1400) return false;
    if ((x * dz - z * dx) / (r * Math.hypot(dx, dz)) < Math.cos(MOST + 0.05)) return false;
    if (Math.abs(turn(Math.atan2(s[1] - z, s[0] - x) - Math.atan2(z - o[1], x - o[0]))) / 8 > 1 / 36) return false;
  }
  return true;
}

/** The road as seen from the middle: how far off it is in each direction, how far along it that is, and how much it leans off its way round */
export class Ring {
  constructor(P) {
    const n = this.n = P.length, M = this.M = 8192; this.P = P; this.s = new Float64Array(n + 1); for (let i = 0; i < n; i++) { const p = P[i], q = P[(i + 1) % n]; this.s[i + 1] = this.s[i] + Math.hypot(q[0] - p[0], q[1] - p[1]); } this.len = this.s[n];
    this.r = new Float64Array(M + 1); this.c = new Float64Array(M + 1); this.at = new Float64Array(M + 1); const a0 = Math.atan2(P[0][1], P[0][0]); let i = 0; const ang = (k) => { const p = P[k % n], a = turn(Math.atan2(p[1], p[0]) - a0); return (a < -1e-9 ? a + TAU : Math.max(0, a)) + (k >= n ? TAU : 0); };
    for (let k = 0; k <= M; k++) {
      const a = k / M * TAU; while (i < n - 1 && ang(i + 1) <= a) i++; const b = ang(i), e = ang(i + 1), t = clamp((a - b) / Math.max(1e-9, e - b), 0, 1), p = P[i], q = P[(i + 1) % n], x = lerp(p[0], q[0], t), z = lerp(p[1], q[1], t), r = Math.hypot(x, z), dx = q[0] - p[0], dz = q[1] - p[1];
      this.r[k] = r; this.c[k] = (x * dz - z * dx) / (r * Math.hypot(dx, dz) || 1); this.at[k] = lerp(this.s[i], this.s[i + 1], t);
    }
    this.a0 = a0;
  }
  _k(x, z) { let a = Math.atan2(z, x) - this.a0; if (a < 0) a += TAU; if (a >= TAU) a -= TAU; return a / TAU * this.M; }
  _of(T, x, z) { const f = this._k(x, z), i = Math.min(this.M - 1, Math.floor(f)); return T[i] + (T[i + 1] - T[i]) * (f - i); }
  /** how far outside (+) or inside (-) the road a place is, square to it, about */
  off(x, z) { return (Math.hypot(x, z) - this._of(this.r, x, z)) * this._of(this.c, x, z); }
  /** metres along the road to where a place lies beside it */
  along(x, z) { return this._of(this.at, x, z); }
  /** the place s metres along, o metres to its left (outside; the road goes clockwise) -> [x, z, way x, way z] */
  place(s, o = 0) {
    const { n, P, len } = this; s = ((s % len) + len) % len; let i = Math.min(n - 1, Math.floor(s / len * n)); while (i > 0 && this.s[i] > s) i--; while (i < n - 1 && this.s[i + 1] < s) i++;
    const p = P[i], q = P[(i + 1) % n], t = (s - this.s[i]) / Math.max(1e-9, this.s[i + 1] - this.s[i]), a = P[(i + n - 2) % n], b = P[(i + 3) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l; return [lerp(p[0], q[0], t) + tz * o, lerp(p[1], q[1], t) - tx * o, tx, tz];
  }
}

// a row of values round the ring, each the average of those up to w places away (three times over: a soft bell)
function around(v, M, w) {
  let a = Float64Array.from(v.subarray(0, M)); for (let t = 0; t < 3; t++) { const b = new Float64Array(M); let s = 0; for (let i = -w; i <= w; i++) s += a[(i + M) % M]; for (let i = 0; i < M; i++) { b[i] = s / (2 * w + 1); s += a[(i + w + 1) % M] - a[(i - w + M) % M]; } a = b; }
  const o = new Float64Array(M + 1); o.set(a); o[M] = a[0]; return o;
}

// ---------------------------------------------------------------- the land
export function makeLand(seed) {
  const rnd = mulberry32(seed >>> 0), ring = new Ring(ringRoad(rnd)), nz = bumps(rnd), L = ring.len, ro = Array.from({ length: 8 }, () => rnd() * 900 - 450), h = new Float32Array(COLS * COLS), lc = new Uint8Array(COLS * COLS);
  const pick = (a, b) => lerp(a, b, rnd()), int = (a, b) => Math.floor(pick(a, b + 1));
  // ---- hills: broad ones, and the land as a whole falling into a valley or rising to a moor on either side of the road
  const inner = pick(-26, 52), outer = pick(8, 58), hills = (x, z) => { const r = Math.hypot(x, z); return 30 * nz(x / 640 + ro[0], z / 640) + 13 * nz(x / 290, z / 290 + ro[1]) + 5 * nz(x / 125 + ro[2], z / 125) + inner * ease(1000, 260, r) + outer * ease(1230, 1800, r); };
  // on the road's own line the hills count as nothing: it is level, and what lies beside it lies higher or lower than it
  const M = ring.M, own = new Float64Array(M + 1); let mean = 0; for (let k = 0; k <= M; k++) { const a = ring.a0 + k / M * TAU; own[k] = hills(Math.cos(a) * ring.r[k], Math.sin(a) * ring.r[k]); mean += own[k] / (M + 1); }
  // (further from it only the broad shape of that counts, or every bump on the road's line would run on as a ridge to the middle of the land)
  const broad = around(own, M, Math.round(260 / L * M));
  const tall = (x, z) => {
    const r = Math.hypot(x, z), o = Math.abs(ring.off(x, z)), base = lerp(mean, lerp(ring._of(own, x, z), ring._of(broad, x, z), ease(20, 280, o)), ease(140, 700, r)), wide = 58 + 34 * nz(x / 210 + ro[3], z / 210), k = ease(3.2, wide, o) || 0;
    return LEVEL + (hills(x, z) - base) * k + (0.55 * nz(x / 31, z / 31 + ro[4]) + 0.16 * nz(x / 9, z / 9)) * ease(4.5, 20, o);
  };
  for (let j = 0; j < COLS; j++) for (let i = 0; i < COLS; i++) h[j * COLS + i] = tall(-HALF + i * RES, -HALF + j * RES);
  const cell = (x, z) => clamp(Math.round((z + HALF) / RES), 0, COLS - 1) * COLS + clamp(Math.round((x + HALF) / RES), 0, COLS - 1), H = (x, z) => {
    const fx = clamp((x + HALF) / RES, 0, COLS - 1.001), fz = clamp((z + HALF) / RES, 0, COLS - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * COLS + i; return u + v < 1 ? h[k] + (h[k + 1] - h[k]) * u + (h[k + COLS] - h[k]) * v : h[k + COLS + 1] + (h[k + COLS] - h[k + COLS + 1]) * (1 - u) + (h[k + 1] - h[k + COLS + 1]) * (1 - v);
  };

  // ---- woods: some that the road goes through, some that lie on the hillsides
  const woods = []; { const n = 4, a = rnd() * L; for (let i = 0; i < n; i++) { const s = a + (i + pick(-0.18, 0.18)) * L / n, p = ring.place(s, pick(-60, 60)); woods.push({ x: p[0], z: p[1], tx: p[2], tz: p[3], a: pick(110, 210), b: pick(60, 115) }); } }
  for (let i = 0; i < 9; i++) { const a = rnd() * TAU, r = rnd() < 0.5 ? pick(420, 850) : pick(1380, 1740), t = rnd() * TAU; woods.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, tx: Math.cos(t), tz: Math.sin(t), a: pick(80, 210), b: pick(55, 120) }); }
  const wood = (x, z) => { let m = -1; for (const w of woods) { const dx = x - w.x, dz = z - w.z, u = (dx * w.tx + dz * w.tz) / w.a, v = (dx * w.tz - dz * w.tx) / w.b, d = 1 - Math.sqrt(u * u + v * v); if (d > m) m = d; } return m + 0.42 * nz(x / 92 + ro[1], z / 92 + ro[2]) + 0.26 * nz(x / 41 + ro[5], z / 41) + 0.12 * nz(x / 17, z / 17); };   // > 0: in one

  // ---- farms: a house, barns round a yard, a track to the road
  const farms = [], buildings = [], roads = [], walls = [], trees = [], open = [];   // open: stretches of the road where nothing may stand at its side (gates)
  { const n = 9, a = rnd() * L; for (let i = 0, t = 0; farms.length < n && t < 90; t++) { const s = a + (i + pick(-0.3, 0.3)) * L / n, side = rnd() < 0.5 ? 1 : -1, off = pick(48, 105) * side, p = ring.place(s, off); if (wood(p[0], p[1]) > -0.25 || Math.abs(Math.abs(ring.off(p[0], p[1])) - Math.abs(off)) > 14) { if (t % 6 === 5) i++; continue; } farms.push({ s, side, x: p[0], z: p[1], tx: p[2], tz: p[3] }); i++; } }
  for (const f of farms) {   // level ground for the yard
    const y = f.y = H(f.x, f.z), i0 = Math.floor((f.x + HALF - 52) / RES), j0 = Math.floor((f.z + HALF - 52) / RES);
    for (let j = j0; j < j0 + 28; j++) for (let i = i0; i < i0 + 28; i++) { if (i < 0 || j < 0 || i >= COLS || j >= COLS) continue; const x = -HALF + i * RES, z = -HALF + j * RES, d = Math.hypot(x - f.x, z - f.z), k = ease(50, 24, d) * ease(8, 26, Math.abs(ring.off(x, z))); h[j * COLS + i] = lerp(h[j * COLS + i], y, k); }
  }

  // ---- what grows where
  for (let j = 0; j < COLS; j++) for (let i = 0; i < COLS; i++) {
    const x = -HALF + i * RES, z = -HALF + j * RES, k = j * COLS + i, r = i > 0 && i < COLS - 1 ? (h[k + 1] - h[k - 1]) / 8 : 0, d = j > 0 && j < COLS - 1 ? (h[k + COLS] - h[k - COLS]) / 8 : 0, steep = Math.hypot(r, d), high = h[k] - LEVEL;
    lc[k] = wood(x, z) > 0 ? 2 : steep > 0.30 + 0.10 * nz(x / 60, z / 60) || high + 16 * nz(x / 170, z / 170 + ro[6]) > 54 ? 7 : nz(x / 420 + ro[7], z / 420) > 0.22 ? 0 : 1;
  }
  const box = (x, z, tx, tz, l, w) => [[-l, -w], [l, -w], [l, w], [-l, w]].map(([u, v]) => [x + (tx * u - tz * v) / 2, z + (tz * u + tx * v) / 2]), low = (p) => Math.min(...p.map((q) => H(q[0], q[1]))), put = (p, up, eaves, more) => { buildings.push({ p, h: up, e: eaves, b: low(p), r: 'gabled', ...more }); };
  for (const f of farms) {
    const tw = pick(-0.25, 0.25), c = Math.cos(tw), s = Math.sin(tw), tx = f.tx * c - f.tz * s, tz = f.tz * c + f.tx * s, nx = -tz * -f.side, nz_ = tx * -f.side, at = (u, v) => [f.x + tx * u + nx * v, f.z + tz * u + nz_ * v], stone = rnd() < 0.7 ? 4 : 5;   // u along the road, v away from it... v > 0: further from the road
    const v = Math.sign((nx * f.x + nz_ * f.z) * f.side) || 1, up = (a, b) => at(a, b * v), [hx, hz] = up(pick(-3, 3), -9), hl = pick(10.5, 14.5); put(box(hx, hz, tx, tz, hl, pick(6.4, 7.4)), pick(7.4, 8.4), pick(4.9, 5.4), { k: 'terrace', c: stone, _made: 1 });
    const [bx, bz] = up(pick(-19, -15), 6); put(box(bx, bz, nx, nz_, pick(16, 23), pick(7.5, 9.5)), pick(6.8, 8), pick(4, 4.8), { k: 'shed', c: stone, _made: 2 });
    if (rnd() < 0.8) { const [x, z] = up(pick(13, 20), 9); put(box(x, z, rnd() < 0.5 ? tx : nx, rnd() < 0.5 ? tz : nz_, pick(18, 27), pick(10, 13)), pick(6, 7.4), pick(4, 4.8), { k: 'industrial', c: 6, _made: 3 }); }
    if (rnd() < 0.6) { const [x, z] = up(pick(8, 12), -7); put(box(x, z, tx, tz, pick(5, 7), pick(4, 5)), pick(4, 4.8), pick(2.5, 3), { k: 'shed', c: stone, _made: 2 }); }
    for (let j = -4; j <= 4; j++) for (let i = -5; i <= 5; i++) { const [x, z] = up(i * 3, 1 + j * 2); lc[cell(x, z)] = 5; }
    // the track: from the road, square to it at first
    const s0 = f.s + pick(8, 16) * (rnd() < 0.5 ? 1 : -1), P = [], A = ring.place(s0, f.side * (WIDE / 2 - 0.3)), B = ring.place(s0, f.side * 14), D = up(pick(4, 7) * Math.sign(s0 - f.s), 0), m = 14; open.push([s0, 4.2, f.side]);
    for (let i = 0; i <= m; i++) { const t = i / m, q = 1 - t; const [x, z] = [0, 1].map((k) => q * q * A[k] + 2 * q * t * B[k] + t * t * D[k]); P.push([x, H(x, z), z]); } P[0][1] = LEVEL; roads.push({ k: 'track', w: 3, open: 1, p: P });
  }
  const near = (x, z, d) => farms.some((f) => Math.hypot(f.x - x, f.z - z) < d), gap = (s, a) => Math.abs(turn((s - a) / L * TAU)) / TAU * L;   // gap: metres along the road from one place to another
  // field barns: small, of stone, alone in a field
  for (let i = 0, t = 0; i < 16 && t < 200; t++) { const s = rnd() * L, o = pick(38, 330) * (rnd() < 0.5 ? 1 : -1), p = ring.place(s, o); if (Math.abs(ring.off(p[0], p[1])) < 34 || wood(p[0], p[1]) > -0.15 || near(p[0], p[1], 90)) continue; i++; const a = rnd() * TAU; put(box(p[0], p[1], Math.cos(a), Math.sin(a), pick(7.5, 11), pick(5.2, 6.4)), pick(5.4, 6.4), pick(3.4, 4), { k: 'shed', c: rnd() < 0.75 ? 4 : 5, _made: 2 }); }

  // ---- the road itself, in pieces, as the traffic needs it
  const road = ring.P.map(([x, z]) => [x, LEVEL, z]), n = road.length, parts = Math.round(L / 190);
  for (let i = 0; i < parts; i++) { const a = Math.round(i * n / parts), b = Math.round((i + 1) * n / parts), p = []; for (let k = a; k <= b; k += 2) p.push(road[k % n].slice()); if ((b - a) % 2) p.push(road[b % n].slice()); roads.push({ k: 'unclassified', w: WIDE, n: '', open: 1, pace: 16, p }); }   // (pace: how fast the cars go here, m/s, right through where one piece meets the next)

  // ---- animals: in fields one can look into from the road (a fence there, no wall); squirrels where it goes through a wood
  const herds = []; { const kinds = [['sheep', 16, 15, 21], ['cow', 8, 12, 17, 'red'], ['sheep', 13, 13, 18], ['horse', 4, 9, 14], ['cow', 9, 13, 18, 'pied'], ['sheep', 15, 14, 20], ['cow', 7, 11, 17, 'red'], ['sheep', 12, 12, 18]], a = rnd() * L;
    kinds.forEach(([k, n, r, o, coat], i) => { for (let t = 0; t < 40; t++) { const s = a + (i + pick(-0.4, 0.4)) * L / kinds.length, side = rnd() < 0.5 ? 1 : -1, p = ring.place(s, o * side), q = ring.place(s, (o + r) * side), y = H(p[0], p[1]) - LEVEL, y2 = H(q[0], q[1]) - LEVEL; if (wood(p[0], p[1]) > -0.3 || wood(q[0], q[1]) > -0.15 || near(p[0], p[1], 62) || y < -2.2 || y2 < -3.5 || y > 7 || open.some(([b, w, sd]) => sd === side && gap(s, b) < r + 14)) continue; herds.push({ k, s: ((s % L) + L) % L, o: o * side, r, n, coat, x: p[0], z: p[1] }); break; } });
    for (const h of herds) { const R = h.r + 66, side = Math.sign(h.o), deep = Math.abs(h.o) + h.r + 9; for (let z = h.z - R; z < h.z + R; z += RES) for (let x = h.x - R; x < h.x + R; x += RES) { const k = cell(x, z), o = ring.off(x, z) * side + 5 * nz(x / 23, z / 23); if (lc[k] !== 2 && o > -4 && o < deep && gap(ring.along(x, z), h.s) < h.r + 58) lc[k] = 0; } } }   // (their field is one piece: no hedge across it)
  const field = (s, side) => herds.some((h) => Math.sign(h.o) === side && gap(s, h.s) < h.r + 32), amid = (x, z) => herds.some((h) => Math.hypot(h.x - x, h.z - z) < h.r + 5), squirrels = woods.filter((w) => Math.abs(ring.off(w.x, w.z)) < 50).map((w) => ({ k: 'squirrel', s: ring.along(w.x, w.z) }));

  // ---- beside the road: dry-stone walls, hedges, fences, or nothing, a stretch at a time; and gaps for the tracks
  const gate = (s, side) => open.some(([a, w, sd]) => sd === side && gap(s, a) < w), foot = [];   // foot: where a wall stands beside the road
  for (const side of [1, -1]) {
    let s = 0; while (s < L - 30) {
      const long = Math.min(L - s, pick(90, 420)), u = rnd(), kind = u < 0.50 ? 'wall' : u < 0.70 ? 'hedge' : u < 0.84 ? 'oldfence' : null, o = side * (WIDE / 2 + (kind === 'hedge' ? 2.5 : pick(1.9, 2.5))); let run = [], now = kind; const end = () => { if (run.length > 2) walls.push({ k: now, p: run }); run = []; };
      for (let d = 0; d <= long; d += 4) { const p = ring.place(s + d, o), k = field(s + d, side) ? 'oldfence' : kind, q = [p[0], H(p[0], p[1]), p[1]]; if (k !== now) { if (run.length && k) run.push(q); end(); now = k; } if (!k || gate(s + d, side) || wood(p[0], p[1]) > 0.12) { end(); continue; } run.push(q); foot.push([s + d, side, o]); } end(); s += long + 1;
    }
  }

  // ---- between the fields: walls and hedges that climb away from the road, some of them joined by one across
  for (const side of [1, -1]) {
    let last = null; for (let s = rnd() * 80; s < L - 20; s += pick(120, 330)) { if (field(s, side)) { last = null; continue; }
      const by = foot.find((f) => f[1] === side && Math.abs(f[0] - s) < 5), kind = rnd() < 0.72 ? 'wall' : 'hedge', A = ring.place(s, by ? by[2] : side * 6.5), N = ring.place(s, side * 40), l = Math.hypot(N[0] - A[0], N[1] - A[1]), ux = (N[0] - A[0]) / l, uz = (N[1] - A[1]) / l, long = pick(80, 270), bend = pick(-0.16, 0.16), run = [];
      const ok = (x, z, o) => wood(x, z) < -0.02 && !near(x, z, 34) && !amid(x, z) && ring.off(x, z) * side > o && !open.some(([b, w, sd]) => sd === side && gap(ring.along(x, z), b) < w + 5 && Math.abs(ring.off(x, z)) < 105);
      for (let d = 0; d <= long; d += 5) { const u = bend * d * d / long, x = A[0] + ux * d - uz * u, z = A[1] + uz * d + ux * u; if (!ok(x, z, d * 0.55)) break; run.push([x, H(x, z), z]); }
      if (run.length < 8) { last = null; continue; } walls.push({ k: kind, p: run });
      if (last && rnd() < 0.62) { const P = last.p[Math.floor(last.p.length * pick(0.45, 0.98))], Q = run[Math.floor(run.length * pick(0.45, 0.98))], D = Math.hypot(P[0] - Q[0], P[2] - Q[2]), m = Math.round(D / 5), sag = pick(-0.06, 0.06) * D, X = []; let fine = D < 420; for (let i = 0; i <= m && fine; i++) { const t = i / m, b = sag * 4 * t * (1 - t), x = lerp(P[0], Q[0], t) - (Q[2] - P[2]) / D * b, z = lerp(P[2], Q[2], t) + (Q[0] - P[0]) / D * b; if (!ok(x, z, 24)) fine = false; X.push([x, H(x, z), z]); } if (fine) walls.push({ k: rnd() < 0.7 ? 'wall' : 'hedge', p: X }); }
      last = { p: run };
    }
  }

  // ---- trees: woods, then clumps and single ones in the fields and by the road
  const free = (x, z, m) => Math.abs(ring.off(x, z)) > m && !buildings.some((b) => Math.hypot(b.p[0][0] - x, b.p[0][1] - z) < 26 && b.p.some((q, i) => { const w = b.p[(i + 1) % 4], ex = w[0] - q[0], ez = w[1] - q[1], t = clamp(((x - q[0]) * ex + (z - q[1]) * ez) / (ex * ex + ez * ez), 0, 1); return Math.hypot(q[0] + ex * t - x, q[1] + ez * t - z) < 4.5; })) && !roads.some((r) => r.k === 'track' && r.p.some((q) => Math.hypot(q[0] - x, q[2] - z) < 4.5));
  const plant = (x, z, up, wide) => trees.push([x, H(x, z), z, up, up * wide]);
  for (const w of woods) {
    const R = Math.max(w.a, w.b) * 1.35, by = Math.abs(ring.off(w.x, w.z)) < 200, g = by ? 7.6 : 10.5; for (let z = w.z - R; z < w.z + R; z += g) for (let x = w.x - R; x < w.x + R; x += g) {
      const px = x + pick(-0.42, 0.42) * g, pz = z + pick(-0.42, 0.42) * g; if (Math.abs(px) > HALF - 12 || Math.abs(pz) > HALF - 12 || wood(px, pz) < 0.03) continue; const o = Math.abs(ring.off(px, pz)); if (o < 4.7 || !free(px, pz, 4.7)) continue;
      const edge = wood(px, pz) < 0.12 || o < 8, up = edge ? pick(6, 12) : pick(11, 19); plant(px, pz, up, pick(0.24, 0.33) + (edge ? 0.06 : 0));
    }
  }
  const lone = (x, z, m) => wood(x, z) < -0.06 && free(x, z, m);
  for (let i = 0; i < 46; i++) { const p = ring.place(rnd() * L, pick(16, 300) * (rnd() < 0.5 ? 1 : -1)), c = int(2, 7); for (let q = 0; q < c; q++) { const x = p[0] + pick(-11, 11), z = p[1] + pick(-11, 11); if (lone(x, z, 7)) plant(x, z, pick(7, 15), pick(0.28, 0.42)); } }
  for (const side of [1, -1]) for (let s = rnd() * 60; s < L; s += pick(28, 120)) { const p = ring.place(s, side * pick(6.4, 10)); if (lone(p[0], p[1], 5.6) && !gate(s, side)) plant(p[0], p[1], pick(6.5, 14.5), pick(0.30, 0.42)); }
  for (const f of farms) for (let i = 0; i < 7; i++) { const a = rnd() * TAU, d = pick(24, 40), x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d; if (lone(x, z, 8)) plant(x, z, pick(7, 14), pick(0.3, 0.42)); }

  // ---- the line the rider keeps to: left of the middle
  const line = Array.from({ length: n }, (_, i) => { const p = ring.place(L * i / n, 1.35); return [p[0], LEVEL, p[1]]; });
  let lo = 1e9, hi = -1e9; for (const v of h) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const meta = { E0, N0, Emin: E0 - HALF, Emax: E0 + HALF, Nmin: N0 - HALF, Nmax: N0 + HALF, res: RES, cols: COLS, rows: COLS, hMin: lo, hScale: 0.01, attribution: 'The land of this ride is made up by the game, a new one every time.' };
  return { seed: seed >>> 0, ring, meta, height: h, landcover: lc, woods, farms, herds: [...herds, ...squirrels],
    features: { buildings, roads, rail: [], water: [], waterways: [], trees, walls, courses: { heart: { name: 'Heart rate ride', len: L, side: 'left', surface: 'road', closed: true, pts: line } } } };
}
