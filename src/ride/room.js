// How much room there is on both sides of a riding line, for the other riders (field.js). Nothing stands within 1.6 m of any of our lines (lamps, trees,
// posts, parked cars), so what counts is the road: its kerb on the left, its middle on the right, or the edge of a path.
import { STEP } from './field.js';

const FREE = 1.3;                                         // on open grass

/** -> { left, right, road }: metres from the line to where the middle of a bike may go, every STEP metres. roads: all roads and paths (a SegmentIndex);
 *  trail: a ride off the road, where a wheel on the grass does no harm; race: a closed road, all of it is theirs; road: whether most of the ride is on real roads (with cars, and a left side to keep to) */
export function roomBeside(line, roads, trail = false, race = false) {
  const n = Math.max(2, Math.floor(line.length / STEP) + 1), left = new Float32Array(n).fill(NaN), right = new Float32Array(n).fill(NaN), q = { seg: null, d: 0, t: 0, y: 0 }, p = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
  let wide = 0; line._seg = 0;
  for (let i = 0; i < n; i++) {
    const s = Math.min(i * STEP, line.length - 1e-3); line.at(s, p, true); const h = line.heading(s), tx = Math.sin(h), tz = Math.cos(h);
    const g = roads.query(p.x, p.z, 1.2, (e) => { const dx = e.bx - e.ax, dz = e.bz - e.az, l = Math.hypot(dx, dz) || 1; return Math.abs((e.ay + e.by) / 2 - p.y) < 3 && Math.abs(dx * tx + dz * tz) > 0.86 * l; }, q); if (!g) continue;
    const e = g.seg, w = e.ref._w || 0, fx = e.ax + (e.bx - e.ax) * g.t, fz = e.az + (e.bz - e.az) * g.t, off = (p.x - fx) * tz - (p.z - fz) * tx;            // (off: how far left of the middle of the road the line runs)
    if (race) { left[i] = w / 2 - off - 0.5; right[i] = w / 2 + off - 0.5; } else if (w >= 4.5) { wide++; left[i] = w / 2 - off - 0.45; right[i] = Math.max(0.95, Math.min(FREE, off + 0.3)); } else { const soft = trail ? 0.25 : -0.15; left[i] = w / 2 - off + soft; right[i] = w / 2 + off + soft; }
  }
  line._seg = 0; const tidy = (v) => { const known = (i) => { for (let k = 0; k <= 12; k++) { const a = v[i - k], b = v[i + k]; if (a === a && a !== undefined) return a; if (b === b && b !== undefined) return b; } return FREE; }; return v.map((x, i) => Math.min(race ? 5 : FREE, Math.max(0.3, x === x ? x : known(i)))); };
  return { left: tidy(left), right: tidy(right), road: wide > n / 2, race };
}
