import { SegmentIndex } from './heightfield.js';

// Where people can walk: the pavements beside the streets and the paving round their corners, joined to one another, and the places where the
// kerb is dropped on both sides of a side street, so that it can be crossed there. People keep to these ways (people.js): nobody gets onto a
// road by any other route.
//
// A way is { q: strip of pavement } or { C: corner }, with len (metres), ends: [what follows before its start, after its end] as { way, at } (at: 0
// its start, 1 its end), spots: [{ s, to, s2, x, z, tx, tz, w }] where the street can be crossed to another way, gates: [[s0, s1], ...] where the ride
// itself goes over the pavement, and left: 1 if the houses are on the left when s grows, -1 if on the right. Places on it are given as s (metres from its start) and lat (metres from its middle, + = away from the road).
const MIN = 6;

export function createFootways(pave, route) {
  const ways = [], of = new Map(), byRoad = new Map();
  for (const q of pave.strips) {
    if (q.vg || q.b - q.a < 0.4) continue;                                           // (not behind a strip of grass)
    const w = { id: ways.length, q, C: null, len: q.b - q.a, w: q.pw, ends: [null, null], spots: [], gates: [], left: q.side, tc: !!q.r._tc }; ways.push(w); of.set(q, w); let l = byRoad.get(q.r); if (!l) byRoad.set(q.r, l = []); l.push(w);
  }
  // round the corners
  for (const C of pave.patches) {
    if (!C.to) continue; const a = of.get(C.from.q), b = of.get(C.to.q); if (!a || !b || a === b) continue;
    const m = C.K.map((k, i) => ({ x: (k.x + C.O[i].x) / 2, z: (k.z + C.O[i].z) / 2, y: k.y + C.lift + pave.UP, nx: k.nx, nz: k.nz, d: k.d, s: 0 })); for (let i = 1; i < m.length; i++) m[i].s = m[i - 1].s + Math.hypot(m[i].x - m[i - 1].x, m[i].z - m[i - 1].z);
    const i = C.from.last ? 1 : 0, j = C.to.last ? 1 : 0; if (a.ends[i] || b.ends[j]) continue;
    const w = { id: ways.length, q: null, C, m, len: m[m.length - 1].s, w: Math.min(...m.map((k) => k.d)), ends: [{ way: a, at: i }, { way: b, at: j }], spots: [], gates: [], left: C.sg, tc: a.tc || b.tc };
    if (w.len < 0.02) { a.ends[i] = { way: b, at: j }; b.ends[j] = { way: a, at: i }; continue; } ways.push(w); a.ends[i] = { way: w, at: 0 }; b.ends[j] = { way: w, at: 1 };
  }

  /** the place at s, lat on a way: { x, y, z, tx, tz (the way of growing s), w } */
  const P = {};
  function place(way, s, lat, out) {
    if (way.q) {
      const q = way.q; pave.spot(q, q.a + s, q.pw / 2 + lat, P); const l = Math.hypot(P.nx, P.nz) || 1; out.x = P.x; out.y = P.y; out.z = P.z; out.tx = -P.nz / l; out.tz = P.nx / l; out.w = q.pw; return out;
    }
    const m = way.m; let i = 0; while (i < m.length - 2 && m[i + 1].s <= s) i++; const a = m[i], b = m[i + 1], l = b.s - a.s || 1, t = Math.min(1, Math.max(0, (s - a.s) / l)), nx = a.nx + (b.nx - a.nx) * t, nz = a.nz + (b.nz - a.nz) * t, n = Math.hypot(nx, nz) || 1;
    out.x = a.x + (b.x - a.x) * t + nx / n * lat; out.z = a.z + (b.z - a.z) * t + nz / n * lat; out.y = a.y + (b.y - a.y) * t; out.tx = (b.x - a.x) / l; out.tz = (b.z - a.z) / l; out.w = a.d + (b.d - a.d) * t; return out;
  }

  // where side streets are crossed: a dropped kerb with bobbled slabs on either side
  const A = {}, B = {}, crossings = [];
  for (const l of byRoad.values()) {
    const drops = []; for (const w of l) for (const d of w.q.drops) if (d[2] === 1) drops.push({ w, u: (d[0] + d[1]) / 2 });
    for (const a of drops) if (a.w.q.side > 0) { let b = null; for (const c of drops) if (c.w.q.side < 0 && Math.abs(c.u - a.u) < 4 && (!b || Math.abs(c.u - a.u) < Math.abs(b.u - a.u))) b = c; if (!b) continue;
      place(a.w, a.u - a.w.q.a, 0, A); place(b.w, b.u - b.w.q.a, 0, B); if (Math.abs(A.y - B.y) > 0.6) continue; const x = (A.x + B.x) / 2, z = (A.z + B.z) / 2, c = { id: crossings.length, x, z, tx: A.tx, tz: A.tz, w: a.w.q.r._w, users: 0, road: a.w.q.r }; crossings.push(c);
      a.w.spots.push({ s: a.u - a.w.q.a, to: b.w, s2: b.u - b.w.q.a, c }); b.w.spots.push({ s: b.u - b.w.q.a, to: a.w, s2: a.u - a.w.q.a, c }); }
  }

  // where the ride goes over a pavement: people let the rider pass before they walk on there
  if (route) {
    const idx = new SegmentIndex(16), n = route.n; for (let i = 0; i + 1 < n + (route.closed ? 1 : 0); i++) { const j = i + 1 < n ? i + 1 : route.i0; idx.add(route.x[i], route.y[i], route.z[i], route.x[j], route.y[j], route.z[j], 3, i); }
    const hit = { seg: null, d: 0, t: 0, y: 0 }, O = {}; let gates = 0;
    for (const w of ways) { let from = null; for (let s = 0; s <= w.len + 0.49; s += 0.5) { const k = Math.min(s, w.len); place(w, k, 0, O); const on = !!idx.query(O.x, O.z, O.w / 2 + 0.55 - 3, (g) => Math.abs((g.ay + g.by) / 2 - O.y) < 2, hit); if (on && from == null) from = k; if (from != null && (!on || k === w.len)) { w.gates.push([from, k]); gates++; from = null; } } }
    ways.gates = gates;
  }

  // the long ways in pieces, for finding one near a place
  const G = 60, grid = new Map(), gk = (i, j) => i * 10007 + j, O = {};
  for (const w of ways) { if (!w.q || w.len < MIN) continue; const n = Math.max(1, Math.round(w.len / 40)); for (let i = 0; i < n; i++) { const s0 = w.len * i / n, s1 = w.len * (i + 1) / n; place(w, (s0 + s1) / 2, 0, O); const k = gk(Math.floor(O.x / G), Math.floor(O.z / G)); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push({ w, s0, s1, x: O.x, z: O.z, k: (w.tc ? 4 : 1) * Math.min(1, (s1 - s0) / 25) }); } }
  /** a piece of pavement between r0 and r1 metres from (x, z), town centre first; null if there is none */
  function find(x, z, r0, r1, rnd) {
    const n = Math.ceil(r1 / G), gx = Math.floor(x / G), gz = Math.floor(z / G); let pick = null, sum = 0;
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const c of grid.get(gk(gx + i, gz + j)) || []) { const d = Math.hypot(c.x - x, c.z - z); if (d < r0 - 15 || d > r1 + 10) continue; sum += c.k; if (rnd() * sum < c.k) pick = c; }
    return pick;
  }
  return { ways, place, find, crossings, gates: ways.gates || 0 };
}
