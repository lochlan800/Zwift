import { Route } from './route.js';

// Riding the other way round. Places keep their distance from the lap line, so that a lap is as long as ever and hills are as high; what was
// up is down. On roads the way back keeps to the other lane.

// How far to the right of each point of a ride on roads the way back runs: as far from the middle of the road as the way there, on its other
// side. Where the ride follows no road, or a narrow path, both ways share the line.
export function otherLane(there, roads, { least = 3.4 } = {}) {
  const { n, x, y, z, tx, tz, s } = there, o = new Float64Array(n).fill(NaN), q = { seg: null, d: 0, t: 0, y: 0 }, at = (i) => ((i % n) + n) % n;
  for (let i = 0; i < n; i++) {
    const g = roads.query(x[i], z[i], 1.2, (e) => { const dx = e.bx - e.ax, dz = e.bz - e.az, l = Math.hypot(dx, dz) || 1; return Math.abs((e.ay + e.by) / 2 - y[i]) < 3 && Math.abs(dx * tx[i] + dz * tz[i]) > 0.86 * l; }, q); if (!g) continue;
    const e = g.seg, w = e.ref._w || 0, fx = e.ax + (e.bx - e.ax) * g.t, fz = e.az + (e.bz - e.az) * g.t, left = (x[i] - fx) * tz[i] - (z[i] - fz) * tx[i]; o[i] = w < least ? 0 : Math.max(0, Math.min(w / 2 - 0.7, left));
  }
  const known = []; for (let i = 0; i < n; i++) if (!Number.isNaN(o[i])) known.push(i); if (!known.length) return o.fill(0);
  known.forEach((a, k) => { const b = known[(k + 1) % known.length], len = b > a ? b - a : b + n - a; for (let j = 1; j < len; j++) o[at(a + j)] = o[a] + (o[b] - o[a]) * j / len; });
  // the middle one of nine (a side road that is nearer for a moment does not count), then gently from one lane to the next: never more than 7 cm a metre
  const mid = Float64Array.from({ length: n }, (_, i) => { const w = []; for (let k = -4; k <= 4; k++) w.push(o[at(i + k)]); return w.sort((a, b) => a - b)[4]; }), gap = (i) => Math.max(0.2, (s[at(i) + 1] ?? 0) - s[at(i)]);
  for (let turn = 0; turn < 2; turn++) { for (let i = 0; i < n; i++) mid[at(i + 1)] = Math.min(mid[at(i + 1)], mid[i] + 0.07 * gap(i)); for (let i = n - 1; i >= 0; i--) mid[i] = Math.min(mid[i], mid[at(i + 1)] + 0.07 * gap(i)); }
  const K = 6; return Float64Array.from({ length: n }, (_, i) => { let a = 0, w = 0; for (let k = -K; k <= K; k++) { const v = K + 1 - Math.abs(k); a += mid[at(i + k)] * v; w += v; } return 2 * a / w; });
}

// The way back: the loop of a ride the other way round, without a start section. Every place keeps its distance from the lap line: what is
// s metres after it on the way there is lap - s on the way back. beside(i): how far to the right of point i the way back runs (on a road it
// keeps to the other lane); even(pts): a smoother line through the points, if wanted.
export function wayBack(there, beside = null, even = null) {
  const { n, i0, lead, lap } = there, m = n - i0, r = Object.create(Route.prototype), of = (j) => (j ? n - j : i0);
  let P = Array.from({ length: m }, (_, j) => { const i = of(j), o = beside ? beside[i] : 0; return [there.x[i] - there.tz[i] * o, there.y[i], there.z[i] + there.tx[i] * o]; }); if (even) P = even(P);
  Object.assign(r, { closed: true, n: m, i0: 0, lead: 0, lap, length: lap, _seg: 0, x: Float64Array.from(P, (p) => p[0]), y: Float64Array.from(P, (p) => p[1]), z: Float64Array.from(P, (p) => p[2]), s: new Float64Array(m + 1) });
  for (let j = 1; j < m; j++) r.s[j] = lap - (there.s[of(j)] - lead); r.s[m] = lap;
  r._look(); r.ry = Float64Array.from({ length: m }, (_, j) => there.ry[of(j)]); return r;
}
/** A ride that can be turned round: a Route which is `there` at first and `back` after turn(). Whoever holds on to it sees the change at once.
 *  back: null for a ride with a finish, which goes one way only. */
export function bothWays(there, back = null) {
  return Object.assign(Object.create(Route.prototype), there, {
    there, back, turned: false,
    turn(to = !this.turned) { if (back && to !== this.turned) { Object.assign(this, to ? back : there); this._seg = 0; this.turned = to; } return this; },
    // the same place in metres of the way there, however it is ridden now
    own(s) { return this.turned ? there.lead + there.lap - back.wrapS(s) : s; },
    // the place next to s once the ride has been turned round, or null where it can't be (a start section leads nowhere the other way)
    across(s) {
      if (!back) return null; if (this.turned) { const u = (there.lap - back.wrapS(s)) % there.lap; return there.lead ? there.lead + there.lap + u : u; }
      const u = there.wrapS(s) - there.lead; return u < 0 ? null : (there.lap - u) % there.lap;
    },
  });
}
