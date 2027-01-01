// The village of Lavender Evening, where everything stands: lanes so narrow that you never see more than the next corner, house beside house, and where there is none a
// high wall of cobbles. Only numbers here (lavender.js lays the land with them, village.js draws it).
import { HOUSES } from './lavender-things.js';

export const LANE = 4.5, FRONT = LANE / 2 + 0.55;             // the lane: how wide it is, and how far from its middle the houses begin
const box = (x, z, yaw, w, d) => ({ x, z, c: Math.cos(yaw), s: Math.sin(yaw), w: w / 2, d: d / 2 });   // (its width along the left of `yaw`, its depth along it)
const corners = (b, more = 0) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([p, q]) => { const u = p * (b.w + more), v = q * (b.d + more); return [b.x + b.c * u + b.s * v, b.z - b.s * u + b.c * v]; });
/** do two of them touch? (with `gap` metres of air between them they do not) */
export function touch(a, b, gap = 0.02) {
  const A = corners(a), B = corners(b); for (const q of [a, b]) for (const [x, z] of [[q.c, -q.s], [q.s, q.c]]) { const p = A.map((v) => v[0] * x + v[1] * z), r = B.map((v) => v[0] * x + v[1] * z); if (Math.max(...p) + gap <= Math.min(...r) || Math.max(...r) + gap <= Math.min(...p)) return false; } return true;
}
const holds = (b, x, z, more = 0) => { const dx = x - b.x, dz = z - b.z; return Math.abs(dx * b.c - dz * b.s) < b.w + more && Math.abs(dx * b.s + dz * b.c) < b.d + more; };

/** way, S: the road and its marks (gate, lanes, square, top); D: the dice of this world; church: { x, z, r }. -> { houses, walls, over, ribs, steps, lamps, lines, pots, boxes } */
export function planVillage({ way, S, D, blocks = [] }) {
  const { pick, int, rnd } = D, houses = [], boxes = [], pts = []; for (let s = S.gate - 30; s < S.top + 90; s += 1.5) { const p = way.at(s, 0); pts.push([p.x, p.z]); }
  const off = (x, z) => { let m = 1e9; for (const [a, b] of pts) m = Math.min(m, (a - x) ** 2 + (b - z) ** 2); return Math.sqrt(m); };
  const clear = (b, least) => { const C = corners(b); for (let i = 0; i < 4; i++) { const p = C[i], q = C[(i + 1) % 4]; for (let k = 0; k < 4; k++) if (off(p[0] + (q[0] - p[0]) * k / 4, p[1] + (q[1] - p[1]) * k / 4) < least) return false; } return !blocks.some(([x, z, r]) => C.some(([a, c]) => Math.hypot(a - x, c - z) < r) || Math.hypot(b.x - x, b.z - z) < r); };
  const open = (s) => { const m = (S.square0 + S.square1) / 2, h = (S.square1 - S.square0) / 2; return Math.abs(s - m) < h ? 1 : 0; };   // (1 where the square is)
  const front = (s, side) => (open(s) ? (side > 0 ? 9.6 : 26) : FRONT);
  // the house that stands over the lane, and the thin arches from wall to wall
  const over = [{ s: S.arch, deep: 8.4 }], ribs = S.ribs.map((s, i) => ({ s, deep: 0.85 + 0.25 * (i % 2), spring: 2.9 + 0.35 * (i % 3) }));
  for (const q of over) { const p = way.at(q.s, 0); Object.assign(q, { x: p.x, y: p.y, z: p.z, yaw: p.yaw }); boxes.push(box(p.x, p.z, p.yaw, FRONT * 2 + 7.4, q.deep)); }
  // house beside house, on both sides; where a view opens (S.looks) none
  let last = -1; for (const side of [1, -1]) for (let s = S.gate + 7; s < S.top - 16;) {
    let kind = int(0, 7); if (kind === last) kind = (kind + 3) % 8; let done = false; for (let t = 0; t < 8 && !done; t++) {
      const k = (kind + t) % 8, { w, d } = HOUSES[k], m = s + w / 2, f = front(m, side); if (S.looks.some(([a, b, e]) => e === side && s + w > a && s < b)) break; if (open(m) !== open(s) || open(m) !== open(s + w)) break;
      const p = way.at(m, side * (f + d / 2)), q = way.at(m, 0), yaw = Math.atan2(q.x - p.x, q.z - p.z), b = box(p.x, p.z, yaw, w + 0.04, d); if (!clear(b, LANE / 2 + 0.42) || boxes.some((o) => touch(o, b))) continue;
      boxes.push(b); houses.push({ x: p.x, z: p.z, yaw, base: q.y, kind: k, key: s + (side > 0 ? 0 : 1000), side, s: m, street: 1 }); last = k; s += w + (rnd() < 0.14 ? pick(0.9, 1.6) : 0.05); done = true;
    } if (!done) s += 0.7;
  }
  // where no house stands a wall of cobbles runs along the lane, low where one is meant to look out
  const walls = [], seen = (s, side) => { const o = front(s, side) + 0.5, p = way.at(s, side * o); return boxes.some((b) => holds(b, p.x, p.z, 0.25)); };
  for (const side of [1, -1]) { let a = null; const end = S.top + 64; for (let s = S.gate + 3.2; s <= end; s += 0.5) { const bare = s < end - 0.6 && !seen(s, side) && !open(s), low = S.looks.some(([p, q, e]) => e === side && s >= p && s < q) || s > S.top - 16; if (a && (!bare || a.low !== low)) { if (s - a.s > 0.9) walls.push({ ...a, to: s }); a = null; } if (bare && !a) a = { s, side, low, h: low ? 0.98 : pick(2.5, 4.3), o: FRONT }; } }
  // the square: walls round its corners, between the houses
  const lamps = [], lines = [], steps = []; for (const q of walls) { const l = q.to - q.s; if (!q.low && l > 5) { lamps.push({ s: (q.s + q.to) / 2, side: q.side, y: Math.min(3.1, q.h - 0.3) }); if (l > 9 && rnd() < 0.6) steps.push({ s: q.s + l * pick(0.3, 0.7), side: q.side }); } }
  for (const h of houses) if (rnd() < 0.55) lamps.push({ s: h.s + HOUSES[h.kind].w * 0.46, side: h.side, y: 3.2 });
  for (let s = S.gate + 26; s < S.top - 30; s += pick(13, 24)) { if (open(s) || [...over, ...ribs].some((q) => Math.abs(q.s - s) < 7)) continue; const A = way.at(s, FRONT + 0.3), B = way.at(s + 1.5, -FRONT - 0.3), on = (p) => boxes.some((b) => holds(b, p.x, p.z, 0.35)); if (on(A) && on(B)) lines.push({ s, y: pick(5.6, 7.0), wash: rnd() < 0.55 }); }
  return { houses, walls, over, ribs, steps, lamps, lines, boxes };
}
