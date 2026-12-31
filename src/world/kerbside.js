import * as THREE from 'three';

// =====================================================================================
// Finding a place beside the road for something that stands there (a sign, a bench, a post box): on the pavement if there is one,
// never on a road, in a house, in a tree or on top of something else that is there already.
// =====================================================================================
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const drivable = (g) => g.ref._w >= 3.5 && g.ref.k !== 'footway' && g.ref.k !== 'path';
/** metres from a point to the middle of a road's piece (roadIdx) */
export const offAxis = (g, x, z) => { const dx = g.bx - g.ax, dz = g.bz - g.az, t = clamp(((x - g.ax) * dx + (z - g.az) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(g.ax + dx * t - x, g.az + dz * t - z); };

/** dots: flat lists of ten numbers per thing (x, y, z first), here those already placed; more can be pushed on as we go */
export function kerbside({ route, roadIdx, bIdx, hf, pave, trees, edges, dots = [] }) {
  const tmp = { seg: null, d: 0, t: 0, y: 0 }, Q = new THREE.Vector3();
  // the ride at s: the middle of its road, the way it goes, its left
  const here = (s) => {
    route.at(s, Q); const h = route.heading(s), tx = Math.sin(h), tz = Math.cos(h), q = roadIdx.query(Q.x, Q.z, 1.5, drivable, tmp), r = q && q.seg.ref, o = { s, x: Q.x, z: Q.z, y: Q.y, h, tx, tz, lx: tz, lz: -tx, r, hw: r ? r._w / 2 : 2.5, pv: 0, vg: 0, sd: 1 };
    if (r) { const g = q.seg, l = Math.hypot(g.bx - g.ax, g.bz - g.az) || 1, dx = (g.bx - g.ax) / l, dz = (g.bz - g.az) / l; o.x = g.ax + (g.bx - g.ax) * q.t; o.z = g.az + (g.bz - g.az) * q.t; o.y = q.y; o.sd = dx * tx + dz * tz > 0 ? 1 : -1; o.pv = r._pave || 0; o.vg = r._verge || 0; } return o;
  };
  const paved = (o, side) => o.pv > 0 && !(o.r._paveSide && o.r._paveSide !== side * o.sd);
  const ground = (x, z) => { const c = pave && pave.corner(x, z); if (c != null) return c; const q = roadIdx.query(x, z, 2.2, (g) => g.ref._pave > 0, tmp); return q ? q.y + 0.17 : hf.sample(x, z); };
  /** nothing in the way within m metres (roads: the carriageway itself) */
  const clear = (x, z, m) => {
    if (bIdx.near(x, z, m)) return false; if (roadIdx.query(x, z, 0.12, (g) => g.ref.k !== 'footway' && g.ref.k !== 'path' && offAxis(g, x, z) < g.ref._w / 2 + 0.2, tmp)) return false; let ok = true; if (trees) trees(x, z, 0.8 + m, () => { ok = false; });
    if (ok && edges) for (const d of edges.dots) for (let i = 0; i < d.length && ok; i += 10) if ((d[i] - x) ** 2 + (d[i + 2] - z) ** 2 < 0.36) ok = false; for (let i = 0; i < dots.length && ok; i += 10) if ((dots[i] - x) ** 2 + (dots[i + 2] - z) ** 2 < 1.4) ok = false; return ok;
  };
  /** a place on the side of the road (side 1: the rider's left) near s; back: looking at whoever comes, on: the way the ride goes, road: facing the road */
  const beside = (s, side, extra = 0, m = 0.35) => { for (const d of [0, -2, 2, -4, 4, -7, 7, -10, 10]) { const o = here(s + d), k = o.hw + (paved(o, side) ? (o.vg ? o.vg * 0.5 : 0.42) : 0.95) + extra, x = o.x + o.lx * side * k, z = o.z + o.lz * side * k; if (clear(x, z, m)) return { x, z, y: ground(x, z), o, side, back: Math.atan2(-o.tx, -o.tz), on: Math.atan2(o.tx, o.tz), road: Math.atan2(-o.lx * side, -o.lz * side) }; } return null; };
  /** the same against the back of the pavement: a house wall, a garden wall or the open ground behind it */
  const behind = (s, side, deep = 0.3, m = 0.2) => { const o = here(s); if (!paved(o, side)) return null; const k = o.hw + o.vg + o.pv - deep, x = o.x + o.lx * side * k, z = o.z + o.lz * side * k; return clear(x, z, m) ? { x, z, y: ground(x, z), o, side, back: Math.atan2(-o.tx, -o.tz), on: Math.atan2(o.tx, o.tz), road: Math.atan2(-o.lx * side, -o.lz * side) } : null; };
  return { far: offAxis, here, paved, ground, clear, beside, behind };
}
