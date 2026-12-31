// Where roads and paths meet the ride.
//
// The ride has its own line, with a height every 2 m. The roads and paths of the map have theirs, straight between points up to
// 10 m apart, so where a path crosses the ride the two could be more than half a metre apart, and the path was drawn over the
// rider's wheels and legs. meetRide() brings every surface the ride passes over to the height and the slope of the ride and lets
// it ease back to its own height on either side. The ride's line itself never changes, so neither do distances, climbs or speeds.
import { SegmentIndex } from './heightfield.js';

const LEVEL = 1.5;                       // metres: anything further above or below is a bridge or an underpass, not a crossing
const HOLD = 10;                         // how far to its sides the ride's line can be asked for its height
const CARRY = 20;                        // a road that lies under the ride for this long carries it (one that crosses at a small angle does not)
const JOIN = 0.6;                        // two roads this close to each other are joined
const STEP = 1, FINE = 0.006;            // places looked at along a road; points are only added where straight lines would miss by more than FINE
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** The ground the ride is on: its height at the point of the line nearest to a place. */
export class RideGround {
  /** route: see ride/route.js. Of it: n points x, z with the height ry; closed, i0: where a loop carries on after its last point */
  constructor(route) {
    const { n, x, z, ry, closed, i0 } = route; this.route = route; this.n = n; this.idx = new SegmentIndex(24);
    for (let i = 0; i < (closed ? n : n - 1); i++) { const j = i + 1 < n ? i + 1 : i0; this.idx.add(x[i], ry[i], z[i], x[j], ry[j], z[j], HOLD, i); }
  }
  /** For a course on roads: ride at the height of the road under the line (the line's own heights come in steps of 10 cm),
   *  smoothly from one road to the next. Off the road the line is the better measure: it was laid on the scanned ground */
  follow(roads) {
    const { route, n } = this, { x, y, z, tx, tz, i0, closed } = route, under = new SegmentIndex(24), off = new Float64Array(n), known = [], q = { seg: null, d: 0, t: 0, y: 0 };
    for (const r of roads) if (!r.tu && r._w > 0) for (let i = 0; i + 1 < r.p.length; i++) { const a = r.p[i], b = r.p[i + 1]; if (this.passes(a, b)) under.add(a[0], a[1], a[2], b[0], b[1], b[2], r._w / 2, Math.hypot(b[0] - a[0], b[2] - a[2]) || 1); }
    for (let i = 0; i < n; i++) {
      const g = under.query(x[i], z[i], 0, (s) => Math.abs((s.ay + s.by) / 2 - y[i]) < LEVEL && Math.abs((s.bx - s.ax) * tx[i] + (s.bz - s.az) * tz[i]) > 0.9 * s.ref, q);
      if (g) { off[i] = g.y - y[i]; known.push(i); }
    }
    if (!known.length) return;
    for (let k = -1; k < known.length; k++) { const a = known[Math.max(0, k)], b = known[Math.min(known.length - 1, k + 1)], i1 = k + 1 < known.length ? b : n; for (let i = k < 0 ? 0 : a + 1; i < i1; i++) off[i] = off[a] + (off[b] - off[a]) * (b > a && k >= 0 ? (i - a) / (b - a) : 0); }
    const ry = new Float64Array(n); for (let i = 0; i < n; i++) { let acc = 0, w = 0; const K = Math.min(3, closed && !i0 ? 3 : i, closed ? 3 : n - 1 - i); for (let k = -K; k <= K; k++) { const j = route._wrap(i + k), ww = 4 - Math.abs(k); acc += (y[j] + off[j]) * ww; w += ww; } ry[i] = acc / w; }
    route.ry = ry; for (const s of this.idx.segs) { s.ay = ry[s.ref]; s.by = ry[s.ref + 1 < n ? s.ref + 1 : i0]; }
  }
  /** can the ride be near this stretch at all? (quick) */
  passes(a, b) {
    const { idx } = this, c = idx.cell, n = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 12) || 1;
    for (let k = 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[2] + (b[2] - a[2]) * k / n; if (idx.map.has(idx._key(Math.floor(x / c), Math.floor(z / c)))) return true; }
    return false;
  }
  /** -> { y, d, t, seg } of the ride next to (x, z), if it is within HOLD metres and on the same level as y; else null */
  at(x, z, y, out = { seg: null, d: 0, t: 0, y: 0 }) { return this.idx.query(x, z, 0, (s) => Math.abs((s.ay + s.by) / 2 - y) < LEVEL, out); }
}

const q0 = { seg: null, d: 0, t: 0, y: 0 }, q1 = { seg: null, d: 0, t: 0, y: 0 };
// how much higher the ride is at a place (ox, oz) metres from (x, z) than at (x, z) itself
function slopeOf(ground, x, z, y, ox, oz) {
  const a = ground.at(x, z, y, q0), b = a && ground.at(x + ox, z + oz, y, q1); if (!b) return 0;
  const most = 0.3 * Math.hypot(ox, oz); return Math.max(-most, Math.min(most, b.y - a.y));
}

/** For a road that meets the ride: how much higher than its middle its surface lies (ox, oz) metres beside point i. end: at a round end of the road. */
export function tiltAt(r, i, ox, oz, end = false) {
  const m = r._meet; if (!m) return 0;
  const w = end ? m.ends[i === 0 ? 0 : 1] : m.tilt[i]; if (!(w > 0)) return 0;
  const p = r.p[i]; return slopeOf(m.ground, p[0], p[2], p[1], ox, oz) * w;
}

/** On the map a side path often stops at the edge of the path it leads to, and a strip of grass was left between the two. Here such
 *  an end is carried on into that path. soft(r): is it a path (no kerb, no pavement)? reach: the widest strip that is closed. */
export function joinEnds(roads, soft, reach = 2.6) {
  const idx = new SegmentIndex(24); let done = 0;
  for (const r of roads) if (!r.tu && !r.br && r._w > 0 && soft(r)) for (let i = 0; i + 1 < r.p.length; i++) { const a = r.p[i], b = r.p[i + 1]; idx.add(a[0], a[1], a[2], b[0], b[1], b[2], r._w / 2 + reach, r); }
  for (const r of roads) {
    if (r.tu || r.br || !(r._w > 0) || r._w > 4 || r.p.length < 2 || !soft(r)) continue;
    for (const first of [true, false]) {
      const p = first ? r.p[0] : r.p[r.p.length - 1]; let best = null, d0 = Infinity;
      for (const s of idx.map.get(idx._key(Math.floor(p[0] / idx.cell), Math.floor(p[2] / idx.cell))) || []) {
        if (s.ref === r) continue; const dx = s.bx - s.ax, dz = s.bz - s.az, t = Math.max(0, Math.min(1, ((p[0] - s.ax) * dx + (p[2] - s.az) * dz) / (dx * dx + dz * dz || 1))), x = s.ax + dx * t, z = s.az + dz * t, d = Math.hypot(x - p[0], z - p[2]);
        if (d < d0) { d0 = d; best = { r: s.ref, x, z, y: s.ay + (s.by - s.ay) * t }; }
      }
      if (!best || d0 < JOIN || d0 > best.r._w / 2 + reach || Math.abs(best.y - p[1]) > 0.6) continue;
      const k = Math.max(0, best.r._w / 2 - 0.5) / d0; if (k >= 1) continue;
      const q = [best.x + (p[0] - best.x) * k, best.y, best.z + (p[2] - best.z) * k]; if (first) r.p.unshift(q); else r.p.push(q); done++;
    }
  }
  return done;
}

/** The points a road came with, without those that were added where it meets the ride: for whatever is planted or put up point by point. */
export const ownPoints = (r) => (r._meet ? r.p.filter((_, i) => r._meet.own[i] === 1) : r.p);

/** The highest road surface at (x, z) that lies within 0.5 m of height y, as it is drawn; null where there is none. idx: see buildRoadIndex.
 *  Every road counts with the piece that is nearest: its next piece, a step further up the hill, covers the place as well, but lies higher. */
const here = [], C = { t: 0, o: 0, turn: 0 };
export function surfaceAt(idx, x, z, y, lift, not = null) {
  const a = idx.map.get(idx._key(Math.floor(x / idx.cell), Math.floor(z / idx.cell))); if (!a) return null;
  const n = near(a, x, z, y, not); let top = null;
  for (let k = 0; k < n; k++) { const h = heightOn(here[k], x, z, lift); here[k].s = null; if (Math.abs(h - y) < 0.5 && (top === null || h > top)) top = h; }
  return top;
}
// the roads that cover a place, each with its nearest piece: here[0 .. n - 1]
function near(a, x, z, y, not) {
  let n = 0;
  for (const s of a) {
    const r = s.ref; if (r === not || (r._gone && (r._gone[s.i] || r._gone[s.i + 1]))) continue; const dx = s.bx - s.ax, dz = s.bz - s.az, t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1))), ox = x - s.ax - dx * t, oz = z - s.az - dz * t, d = ox * ox + oz * oz;
    if (d > r._w * r._w / 4 || Math.abs(s.ay + (s.by - s.ay) * t - y) > 1) continue;
    let k = 0; while (k < n && here[k].s.ref !== r) k++;
    if (k === n) { if (!here[n]) here.push({ s: null, d: 0, t: 0 }); n++; } else if (here[k].d <= d) continue;
    here[k].s = s; here[k].d = d; here[k].t = t;
  }
  return n;
}
// how high it is there: on the piece s of a road, or on the round end of one
function heightOn({ s, t }, x, z, lift) {
  const r = s.ref, p = r.p, n = p.length - 2, end = t === 0 && s.i === 0 ? 0 : t === 1 && s.i === n ? n + 1 : -1;
  if (end >= 0) return s.ay + (s.by - s.ay) * t + lift(r) + tiltAt(r, end, x - p[end][0], z - p[end][2], true) - endDip(r, end ? 1 : 0, x - p[end][0], z - p[end][2]);
  // In a bend the lines across the road are not square to its pieces: the place may lie on the next piece or on the one before instead, or on both
  // (inside a sharp bend they overlap, and the higher one is seen)
  let h = pieceAt(r, s.i, x, z, t), on = C.t > 0 && C.t < 1; const k = t < 0.5 ? s.i - 1 : s.i + 1;
  if (k >= 0 && k <= n && (!on || t < 0.3 || t > 0.7)) { const q = pieceAt(r, k, x, z, t < 0.5 ? 1 : 0); if (C.t > 0 && C.t < 1 && Math.abs(C.o) <= r._w / 2) h = on ? Math.max(h, q) : q; }
  return h + lift(r);
}
// the height of piece i of a road at a place; C tells where on it that is
function pieceAt(r, i, x, z, t) {
  const p = r.p, a = p[i], b = p[i + 1], m = r._meet; across(p, i, x, z, t);
  const leans = m && (m.tilt[i] > 0 || m.tilt[i + 1] > 0), D0 = m && m.dip && m.dip[0], D1 = m && m.dip && m.dip[1]; if (!leans && !D0 && !D1 && C.turn < 0.02) return a[1] + (b[1] - a[1]) * C.t;
  // as it is drawn: the strip between two lines across the road is two flat triangles, not a smoothly twisted sheet
  const hw = r._w / 2, { o, ax, az, bx, bz } = C, inner = hw - rampOf(r), rim = r.k === 'xc' && Math.abs(o) < hw - RIM ? RIM : 0; let o0 = rim - hw, o1 = hw - rim, d0 = D0, d1 = D1;
  if (D0) { if (o < -inner) { o1 = -inner; d1 = null; } else { o0 = -inner; d0 = null; } } if (D1 && o1 === hw) { if (o > inner) { o0 = inner; d0 = null; } else { o1 = inner; d1 = null; } }
  const lean = (j, nx, nz, q) => (leans ? tiltAt(r, j, nx * q, nz * q) : 0);
  const h00 = a[1] + lean(i, ax, az, o0) - (d0 ? d0[i] : 0), h01 = a[1] + lean(i, ax, az, o1) - (d1 ? d1[i] : 0), h10 = b[1] + lean(i + 1, bx, bz, o0) - (d0 ? d0[i + 1] : 0), h11 = b[1] + lean(i + 1, bx, bz, o1) - (d1 ? d1[i + 1] : 0);
  // the line from the left edge at a to the right edge at b parts them
  const px = a[0] + ax * o1, pz = a[2] + az * o1, qx = b[0] + bx * o0, qz = b[2] + bz * o0, first = C.t + (o - o0) / (o1 - o0) <= 1, cx = first ? a[0] + ax * o0 : b[0] + bx * o1, cz = first ? a[2] + az * o0 : b[2] + bz * o1, hc = first ? h00 : h11;
  const ux = px - cx, uz = pz - cz, vx = qx - cx, vz = qz - cz, wx = x - cx, wz = z - cz, det = ux * vz - uz * vx; if (Math.abs(det) < 1e-3) return a[1] + (b[1] - a[1]) * C.t + (h00 + h01 + h10 + h11 - 2 * a[1] - 2 * b[1]) / 4;
  const f = (wx * vz - wz * vx) / det, g = (ux * wz - uz * wx) / det;
  return hc + f * (h01 - hc) + g * (h10 - hc);
}
// Where a place lies on piece i of a road as it is drawn (frames and strip in roads.js): the lines across it turn evenly from one point to the next.
// C.t: how far along the piece, C.o: how far to the left of its middle; ax, az and bx, bz: the lines across at both of its ends; C.turn: how much they turn
function across(p, i, x, z, t) {
  const a = p[i], b = p[i + 1], A = p[i - 1] || a, B = p[i + 2] || b, l0 = Math.hypot(b[0] - A[0], b[2] - A[2]) || 1, l1 = Math.hypot(B[0] - a[0], B[2] - a[2]) || 1, L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1e-6, dx = (b[0] - a[0]) / L, dz = (b[2] - a[2]) / L;
  C.ax = (b[2] - A[2]) / l0; C.az = -(b[0] - A[0]) / l0; C.bx = (B[2] - a[2]) / l1; C.bz = -(B[0] - a[0]) / l1;
  const u = (x - a[0]) * dx + (z - a[2]) * dz, w = (x - a[0]) * dz - (z - a[2]) * dx; let o = w;
  for (let k = 0; k < 3; k++) { const nx = C.ax + (C.bx - C.ax) * t, nz = C.az + (C.bz - C.az) * t, m = nx * dz - nz * dx; o = w / (m > 0.2 ? m : 0.2); t = Math.max(0, Math.min(1, (u - o * (nx * dx + nz * dz)) / L)); }
  C.t = t; C.o = o; C.turn = Math.abs(C.ax * C.bz - C.az * C.bx);
}
/** how wide the outer strips of a grass course are, which come down to the land beside it (metres) */
export const RIM = 0.7;
// 0 on a road .. 1 at its edge, over the strip that may slope down
const rampAt = (r, d) => { const w = rampOf(r); return Math.max(0, Math.min(1, (d - r._w / 2 + w) / w)); };
/** The round end e (0 first, 1 last) of a road slopes down at its rim to what it ends on: how much lower it is dx, dz from its middle. Between kerbs
 *  only ahead, not at the feet of the kerbs. */
export function endDip(r, e, dx, dz) {
  const m = r._meet, D = m && m.dipE ? m.dipE[e] : 0; if (!D) return 0; const d = Math.hypot(dx, dz), k = D * rampAt(r, d); if (!k || !r._pave) return k;
  const p = r.p, a = p[e ? p.length - 1 : 0], b = p[e ? p.length - 2 : 1], L = Math.hypot(a[0] - b[0], a[2] - b[2]) || 1; return k * Math.max(0, ((a[0] - b[0]) * dx + (a[2] - b[2]) * dz) / (L * d));
}
/** how wide the sloping edge of a road is: a hand's width of worn earth beside a path, further on tarmac, where nobody would see it */
export const rampOf = (r) => Math.min(r._w >= 4.5 ? 1.3 : 0.5, r._w * 0.25);

/** Where the ride comes on to a surface that lies on another one (a path laid on the mud, a road that runs into the next), its edge is a step of a few
 *  centimetres. There the outer strip of the upper one slopes down to the lower one, so that a wheel rolls on to it. After meetRide(). -> places
 *  (Not along a kerb, which stands on the edge, nor along the sides of a bridge, where its walls stand. A grass course comes down to the land anyway.) */
export function rampEdges(roads, route, lift) {
  const idx = new SegmentIndex(24), P = { set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, found = new Map(), LANES = [-1.3, -0.65, 0, 0.65, 1.3], GO = 0.2; let n = 0;
  for (const r of roads) if (r._meet && !r.tu) for (let i = 0; i + 1 < r.p.length; i++) { const a = r.p[i], b = r.p[i + 1]; idx.add(a[0], a[1], a[2], b[0], b[1], b[2], r._w / 2, r).i = i; }
  const cell = (x, z) => idx.map.get(idx._key(Math.floor(x / 24), Math.floor(z / 24))) || [], along = (r) => { const L = [0]; for (let i = 1; i < r.p.length; i++) L.push(L[i - 1] + Math.hypot(r.p[i][0] - r.p[i - 1][0], r.p[i][2] - r.p[i - 1][2])); return L; };
  const was = LANES.map(() => ({ on: new Map(), x: 0, z: 0 }));
  for (let s = 0; s <= route.length; s += GO) {
    route.at(s, P); const y = route.groundY(s), h = route.heading(s), px = P.x, pz = P.z;
    LANES.forEach((o, l) => {
      const x = px + Math.cos(h) * o, z = pz - Math.sin(h) * o, on = new Map(), W = was[l], k = near(cell(x, z), x, z, y, null);
      for (let i = 0; i < k; i++) { const q = here[i], e = q.t === 0 && q.s.i === 0 ? 0 : q.t === 1 && q.s.i === q.s.ref.p.length - 2 ? 1 : -1; const top = heightOn(q, x, z, lift); if (e < 0) across(q.s.ref.p, q.s.i, x, z, q.t); on.set(q.s.ref, { h: top, i: q.s.i, t: e < 0 ? C.t : e, o: e < 0 ? C.o : 0, e }); }
      // a road that has just begun or ended under this lane: how much higher is it than what lies beside it?
      const step = (r, q, X, Z) => { const under = surfaceAt(idx, X, Z, y, lift, r), d = under == null ? 0 : q.h - under; if (d < 0.006 || d > 0.1 || r.k === 'xc' || ((r._pave || r.br) && q.e < 0)) return; let f = found.get(r); if (!f) found.set(r, (f = [])); f.push({ i: q.i, t: q.t, side: q.e >= 0 ? 2 + q.e : q.o > 0 ? 1 : 0, d }); };
      if (s > 0) { for (const [r, q] of on) if (!W.on.has(r)) step(r, q, W.x, W.z); for (const [r, q] of W.on) if (!on.has(r)) step(r, q, x, z); }
      W.on = on; W.x = x; W.z = z;
    });
  }
  const HOLD = 1.1, FADE = 1.3;
  for (const [r, list] of found) {
    const L = along(r), N = L.length, end = L[N - 1], m = r._meet, E = [0, 0], S = [[], []];
    for (const f of list) { const D = Math.min(0.045, f.d - 0.003); if (f.side > 1) { E[f.side - 2] = Math.max(E[f.side - 2], D); const u = f.side === 2 ? 0 : end; if (!r.br && !r._pave) for (const k of [0, 1]) S[k].push([u, u, D]); } else { const u = L[f.i] + (L[f.i + 1] - L[f.i]) * f.t; S[f.side].push([u, u, D]); } }
    const dipAt = (k, u) => { let D = 0; for (const [a, b, d] of S[k]) D = Math.max(D, d * (1 - ease((Math.max(a - u, u - b, 0) - HOLD) / FADE))); return D; };
    // places that need a point of their own, so that the edge can bend there
    const want = new Set(); for (const k of [0, 1]) { for (const [a, b] of S[k]) for (const u of [a - HOLD - FADE, a - HOLD - FADE / 2, a - HOLD, b + HOLD, b + HOLD + FADE / 2, b + HOLD + FADE]) if (u > 0.05 && u < end - 0.05) want.add(Math.round(u * 5) / 5); }
    const add = [...want].filter((u) => L.every((v) => Math.abs(v - u) > 0.15)).sort((a, b) => a - b), Q = [], U = [], src = []; let j = 0;
    for (let i = 0; i < N; i++) { Q.push(r.p[i]); U.push(L[i]); src.push([i, 0]); while (j < add.length && i + 1 < N && add[j] < L[i + 1]) { const t = (add[j] - L[i]) / (L[i + 1] - L[i]), a = r.p[i], b = r.p[i + 1]; Q.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); U.push(add[j]); src.push([i, t]); j++; } }
    const mix = (A) => Float32Array.from(src, ([i, t]) => (t ? A[i] + (A[i + 1] - A[i]) * t : A[i])); r.p = Q;
    r._meet = { ...m, tilt: mix(m.tilt), own: Uint8Array.from(src, ([i, t]) => (t ? 0 : m.own[i])), carries: Uint8Array.from(src, ([i, t]) => (t ? m.carries[i] & m.carries[i + 1] : m.carries[i])), dip: [0, 1].map((k) => (S[k].length ? Float32Array.from(U, (u) => dipAt(k, u)) : null)), dipE: E }; n += list.length;
  }
  return n;
}

/** roads: r.p = [x, y, z] points, r._w = width. half: half the width of the ridden surface where no road runs along under the ride.
 *  lift(r): the layer a road is drawn in (metres above its height); of two roads the one with the higher lift shows. */
export function meetRide(roads, ground, { half = 2.5, lift = null } = {}) {
  const done = { roads: 0, points: 0, most: 0 }, q = { seg: null, d: 0, t: 0, y: 0 }, list = [];
  // places along every road near the ride: its own points, and one every metre in between
  for (const r of roads) {
    const p = r.p, n = p.length; if (r.tu || !(r._w > 0) || n < 2) continue;
    const near = []; let any = false; for (let i = 0; i + 1 < n; i++) any = (near[i] = ground.passes(p[i], p[i + 1])) || any; if (!any) continue;
    const P = []; let u = 0, met = false;
    const place = (x, y, z, at, i, tx, tz) => {
      const o = { x, y, z, u: at, i, tx, tz, seg: null, h: 0, side: 0, along: 0, on: false, fix: false, up: 0, y2: y, tilt: 0, top: 0, carries: false, l: y, r: y }, h = ground.at(x, z, y, q); P.push(o); if (!h) return;
      const s = h.seg, dx = s.bx - s.ax, dz = s.bz - s.az, L = Math.hypot(dx, dz) || 1; met = true;
      o.seg = s; o.h = h.y; o.side = ((x - s.ax) * dz - (z - s.az) * dx) / L; o.along = Math.abs(dx * tx + dz * tz) / L;      // side: metres to the left of the ride; along: 1 = runs along with it, 0 = straight across
    };
    for (let i = 0; i < n; i++) {
      const a = p[i], b = p[Math.min(i + 1, n - 1)], a0 = i + 1 < n ? a : p[n - 2], L = Math.hypot(b[0] - a[0], b[2] - a[2]), l = Math.hypot(b[0] - a0[0], b[2] - a0[2]) || 1, tx = (b[0] - a0[0]) / l, tz = (b[2] - a0[2]) / l;
      place(a[0], a[1], a[2], u, i, tx, tz);
      if (i + 1 < n && near[i]) { const m = Math.ceil(L / STEP); for (let k = 1; k < m; k++) { const t = k / m; place(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, u + L * t, -1, tx, tz); } }
      u += L;
    }
    if (met || P.length > n) list.push({ r, P });
  }
  // how far the surface under the ride reaches to the left and to the right of its line
  const left = new Float32Array(ground.n), right = new Float32Array(ground.n), layer = new Float64Array(ground.n).fill(Infinity);
  for (const { r, P } of list) { const hw = r._w / 2; for (const o of P) if (o.seg && o.along > 0.9 && Math.abs(o.side) <= hw) { const i = o.seg.ref; left[i] = Math.max(left[i], hw + o.side); right[i] = Math.max(right[i], hw - o.side); } }
  const wide = (a, i) => { let w = 0; for (let k = -2; k <= 2; k++) w = Math.max(w, a[(i + k + ground.n) % ground.n]); return w || half; };
  // which stretches of a road lie on that surface: they take its height and its slope
  for (const { r, P } of list) {
    const hw = r._w / 2, n = P.length;
    for (const o of P) if (o.seg) { const m = 0.3 + hw * o.along, i = o.seg.ref; o.on = o.side <= wide(left, i) + m && -o.side <= wide(right, i) + m; }
    for (let a = 0; a < n; a++) if (P[a].on) {
      let b = a, need = false; while (b + 1 < n && P[b + 1].on) b++;
      // a lane that only runs alongside, lower down, keeps its own height; one that crosses, carries the ride or stands up out of it does not
      for (let k = a; k <= b; k++) { const o = P[k]; if (o.along < 0.9 || Math.abs(o.side) <= hw + 0.3 || o.y > o.h - 0.05) need = true; }
      for (let k = a; k <= b; k++) { const o = P[k]; o.on = need; if (need) { o.up = o.h - o.y; o.tilt = 1; } }
      a = b;
    }
    // the road that carries the ride is level from side to side, as it always was
    for (let a = 0; a < n; a++) if (P[a].on && P[a].along > 0.9 && Math.abs(P[a].side) <= hw) {
      let b = a; while (b + 1 < n && P[b + 1].on && P[b + 1].along > 0.9 && Math.abs(P[b + 1].side) <= hw) b++;
      if (P[b].u - P[a].u >= Math.min(CARRY, 0.7 * P[n - 1].u)) for (let k = a; k <= b; k++) { const o = P[k], i = o.seg.ref; o.tilt = 1 - ease((o.along - 0.9) / 0.08); o.carries = true; if (lift) layer[i] = Math.min(layer[i], lift(r)); }
      a = b;
    }
  }
  // all these surfaces are the same now, so they are laid a little apart, in the order of their layers: neither shows through the other
  if (lift) for (const { r, P } of list) for (const o of P) if (o.on) {
    let w = Infinity; for (let k = -2; k <= 2; k++) w = Math.min(w, layer[(o.seg.ref + k + ground.n) % ground.n]); if (w === Infinity) continue;
    const d = lift(r) - w; o.top = d ? Math.sign(d) * Math.min(0.03, Math.max(0.016, 2 * Math.abs(d))) : o.carries ? 0 : 0.016;
  }
  // beside it: the difference fades out along the road, over a longer way the bigger it is
  const spread = (P) => {
    const n = P.length, prev = new Int32Array(n), next = new Int32Array(n), set = (o) => o.on || o.fix; let k0 = -1;
    for (let k = 0; k < n; k++) { if (set(P[k])) k0 = k; prev[k] = k0; } k0 = -1; for (let k = n - 1; k >= 0; k--) { if (set(P[k])) k0 = k; next[k] = k0; }
    for (let k = 0; k < n; k++) {
      const o = P[k]; if (set(o)) continue; o.up = 0; o.tilt = 0; o.top = 0;
      const A = prev[k] < 0 ? null : P[prev[k]], B = next[k] < 0 ? null : P[next[k]], da = A ? o.u - A.u : Infinity, db = B ? B.u - o.u : Infinity;
      for (const [e, d] of [[A, da], [B, db]]) if (e) { o.up += e.up * (1 - ease(d / Math.min(da + db, Math.max(4, Math.min(16, 14 * Math.abs(e.up)))))); const w = 1 - ease(d / 4); o.tilt = Math.max(o.tilt, e.tilt * w); o.top += e.top * w; }
    }
  };
  for (const { P } of list) spread(P);
  // roads that join each other beside the ride stay joined: the one on the ride, or the one that moved more, sets the height
  const lines = new SegmentIndex(24), pairs = []; list.forEach(({ P }, k) => { let a = null; for (const o of P) if (o.i >= 0) { if (a) lines.add(a.x, a.y, a.z, o.x, o.y, o.z, JOIN, { k, a, l: o.u - a.u }); a = o; } });
  list.forEach(({ P }, k) => { for (const o of P) if (o.i >= 0 && ground.passes([o.x, o.y, o.z], [o.x, o.y, o.z])) for (const s of lines.map.get(lines._key(Math.floor(o.x / 24), Math.floor(o.z / 24))) || []) {
    if (s.ref.k === k) continue; const dx = s.bx - s.ax, dz = s.bz - s.az, t = Math.max(0, Math.min(1, ((o.x - s.ax) * dx + (o.z - s.az) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(s.ax + dx * t - o.x, s.az + dz * t - o.z) > JOIN || Math.abs(s.ay + (s.by - s.ay) * t - o.y) > 0.35) continue;
    const u = s.ref.a.u + s.ref.l * t; let w = null; for (const v of list[s.ref.k].P) if (!w || Math.abs(v.u - u) < Math.abs(w.u - u)) w = v; pairs.push([k, o, s.ref.k, w]);
  } });
  for (let pass = 0, again = null; pass < 5 && (!again || again.size); pass++) {
    again = new Set();
    for (const [k, o, m, w] of pairs) {
      if (o.on && w.on) continue; const first = o.on || (!w.on && Math.abs(o.up) >= Math.abs(w.up)), a = first ? o : w, b = first ? w : o, up = a.y + a.up - b.y;
      if (Math.abs(a.up) > FINE && Math.abs(up - b.up) > FINE) { b.fix = true; b.up = up; again.add(first ? m : k); }
    }
    for (const k of again) spread(list[k].P);
  }
  for (const { r, P } of list) {
    const hw = r._w / 2; let most = 0; if (!P.some((o) => o.on || o.fix)) continue;
    for (const o of P) {
      o.y2 = o.y + o.up + o.top; most = Math.max(most, Math.abs(o.up));
      // both edges of the road here, for choosing the points
      const ex = o.tz * hw, ez = -o.tx * hw; o.l = o.y2; o.r = o.y2; if (o.tilt > 0) { o.l += slopeOf(ground, o.x, o.z, o.y2, ex, ez) * o.tilt; o.r += slopeOf(ground, o.x, o.z, o.y2, -ex, -ez) * o.tilt; }
    }
    // keep the road's own points and add the few in between that are needed
    const keep = P.map((o) => o.i >= 0), split = (a, b) => {
      let w = FINE, at = -1; const A = P[a], B = P[b], L = B.u - A.u || 1;
      for (let k = a + 1; k < b; k++) { const o = P[k], t = (o.u - A.u) / L, e = Math.max(Math.abs(A.y2 + (B.y2 - A.y2) * t - o.y2), Math.abs(A.l + (B.l - A.l) * t - o.l), Math.abs(A.r + (B.r - A.r) * t - o.r)); if (e > w) { w = e; at = k; } }
      if (at >= 0) { keep[at] = true; split(a, at); split(at, b); }
    };
    let from = 0; for (let k = 1; k < P.length; k++) if (P[k].i >= 0) { split(from, k); from = k; }
    const Q = P.filter((_, k) => keep[k]), p = r.p; r.p = Q.map((o) => (o.i >= 0 ? [o.x, o.y2, o.z, ...p[o.i].slice(3)] : [o.x, o.y2, o.z]));
    // own: which points the road had itself (the others lie on straight stretches between them); carries: where it lies under the ride
    r._meet = { ground, tilt: Float32Array.from(Q, (o) => o.tilt), ends: [P[0].on ? 1 : 0, P[P.length - 1].on ? 1 : 0], own: Uint8Array.from(Q, (o) => (o.i >= 0 ? 1 : 0)), carries: Uint8Array.from(Q, (o) => (o.carries ? 1 : 0)) };
    done.roads++; done.points += Q.length - p.length; done.most = Math.max(done.most, most);
  }
  return done;
}
