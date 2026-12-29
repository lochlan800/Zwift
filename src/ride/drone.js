import { Sight } from './sight.js';

// How the drone flies: over the ride, some way behind the rider, and like a good pilot it looks ahead. Over lamp posts and roofs it climbs, in a wood it
// comes down under the crowns, and everywhere else it keeps the height from which the ride looks best. Every few metres of the ride it is worked out how well
// the rider can be seen from each height; the way through these places with the least trouble is the flight.
const ROW = 6, ROWS = 24;                         // metres between the places, and how many of them it looks ahead
const UP = [4.4, 6.6, 9, 12, 15.5, 20], BACK = [14, 19, 24, 26, 28, 30];   // the heights it can fly at, metres over the rider, and how far behind it is then
const LIKE = [1.5, 0.5, 0, 0.3, 0.8, 1.6], HOME = 2, STEP = 1.2;          // what is liked less about each height; its usual one; what a change of height costs
const N = UP.length, SOON = 1.15;                 // seconds: it wants to be up before the lamp post comes
const mix = (A, k) => { const i = Math.min(N - 2, Math.max(0, Math.floor(k))); return A[i] + (A[i + 1] - A[i]) * (k - i); };

export class Drone {
  constructor({ route, hf, bi, track }) {
    Object.assign(this, { route, hf, bi, track }); this.sight = new Sight({ hf, bi, track }); this.p = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
    this.rows = []; this.way = []; this.s0 = 0; this.k = HOME;   // the trouble at every place from s0 on, the height chosen there, and the height now
  }
  /** metres over the rider and behind them, for a height as plan() gives it */
  static up(k) { return mix(UP, k); }
  static back(k) { return mix(BACK, k); }
  // the trouble with each height, with the rider at s
  _row(s) {
    const r = this.route, S = this.sight, P = this.p, C = new Float32Array(N); r.at(s, P); const rx = P.x, ry = P.y, rz = P.z; S.gather(rx - 42, rz - 42, rx + 42, rz + 42);
    for (let i = 0; i < N; i++) {
      r.at(r.closed ? r.advance(s, -BACK[i]) : Math.max(0, s - BACK[i]), P); const x = P.x, z = P.z, y = Math.max(ry + UP[i], this.hf.sample(x, z) + 3);
      C[i] = LIKE[i] + (S.free(x, y, z, 1.8) ? 0 : 7) + (S.clear(x, y, z, rx, ry + 1, rz) ? 0 : 5) + 2.4 * S.posts(x, y, z, 8);
    }
    return C;
  }
  // the best way through all the places, starting at the height it has now (or anywhere)
  _best(k) {
    const R = this.rows, from = []; let B = R[0].map((c, i) => (k == null ? c : c + 2 * STEP * Math.abs(i - k)));
    for (let q = 1; q < R.length; q++) {
      const D = new Float32Array(N), F = new Uint8Array(N);
      for (let i = 0; i < N; i++) { let b = B[i], f = i; if (i > 0 && B[i - 1] + STEP < b) { b = B[i - 1] + STEP; f = i - 1; } if (i < N - 1 && B[i + 1] + STEP < b) { b = B[i + 1] + STEP; f = i + 1; } D[i] = b + R[q][i]; F[i] = f; }
      from.push(F); B = D;
    }
    let i = 0; for (let j = 1; j < N; j++) if (B[j] < B[i]) i = j;
    const way = new Array(R.length); way[R.length - 1] = i; for (let q = R.length - 1; q > 0; q--) way[q - 1] = i = from[q - 1][i]; return way;
  }
  /** the height to fly at (0 lowest … 5 highest, also between two) for a rider at s metres of the ride, going at v */
  plan(s, v) {
    const r = this.route, R = this.rows, gone = () => (r.closed ? ((s - this.s0) % r.lap + r.lap) % r.lap : s - this.s0); let fresh = !R.length || gone() > ROW * ROWS || gone() < 0, moved = fresh;
    if (fresh) { R.length = 0; this.s0 = s; }
    while (R.length && gone() >= ROW) { R.shift(); this.s0 = r.closed ? r.advance(this.s0, ROW) : this.s0 + ROW; moved = true; }
    if (!R.length) fresh = true;
    for (let n = fresh ? ROWS : 2; n > 0 && R.length < ROWS; n--) { const d = R.length * ROW - gone(); R.push(this._row(r.closed ? r.advance(s, d) : Math.min(r.length - 1, s + d))); moved = true; }   // one or two new places in a frame, all at once only when it starts
    if (moved) this.way = this._best(fresh ? null : this.k);
    const f = Math.min(R.length - 1.001, (gone() + v * SOON) / ROW), a = Math.max(0, Math.floor(f)), W = this.way; return (this.k = W[a] + (W[Math.min(a + 1, W.length - 1)] - W[a]) * Math.max(0, f - a));
  }
}
