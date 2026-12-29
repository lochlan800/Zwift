// Turning round in the road to ride back the other way. The rider slows down, keeps a little to the left, swings round to the right at walking
// pace and rides off on the other side. It is a ride like any other: every metre of it counts, and who stops pedalling half way round waits there.
const PACE = 2.2, BRAKE = 3;                      // metres a second round the bend; how hard the brakes are pulled before it (m/s^2)
const TIGHT = 2.9;                                // metres across: the narrowest a bike comes round
const SHY = 5, LINE = 25, WAIT = 24;              // metres: the least way before the bend; so close to the lap line the lap is finished first; how far it may be put off for a car

// The bend, for one 1 m across: it tightens, holds and opens again, half a circle in all. x: ahead, y: to the side, a: turned by, over the way u = 0 … 1
const EASE = 0.2, N = 128, K = Math.PI / (1 - EASE), X = new Float64Array(N + 1), Y = new Float64Array(N + 1);
const angle = (u) => (u < EASE ? K * u * u / (2 * EASE) : u > 1 - EASE ? Math.PI - K * (1 - u) ** 2 / (2 * EASE) : K * (u - EASE / 2));
for (let i = 1; i <= N; i++) { const m = angle((i - 0.5) / N), a = angle((i - 1) / N), b = angle(i / N); X[i] = X[i - 1] + (Math.cos(a) + 4 * Math.cos(m) + Math.cos(b)) / 6 / N; Y[i] = Y[i - 1] + (Math.sin(a) + 4 * Math.sin(m) + Math.sin(b)) / 6 / N; }
const LONG = 1 / Y[N];                            // metres of way for every metre across
const on = (T, u) => { const f = Math.min(1, Math.max(0, u)) * N, i = Math.min(N - 1, Math.floor(f)); return T[i] + (T[i + 1] - T[i]) * (f - i); };

export class UTurn {
  /** ride: a bothWays() route (wayback.js) */
  constructor(ride) { this.ride = ride; this.phase = 0; this.left = 0; this.side = 0; this.wait = 0; this.began = this.done = false; this.at = { x: 0, z: 0, yaw: 0, ahead: 1, u: 0, k: 0 }; this.P = { set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }, x: 0, y: 0, z: 0 }; }
  /** 0: riding along, 1: slowing down for the turn, 2: on the way round */
  get busy() { return this.phase > 0; }
  /** can the ride be turned round here? */
  can(s) { return !this.phase && this.ride.across(s) != null; }
  // metres to the lap line
  _toLine(s) { const r = this.ride; return r.lap - (r.wrapS(s) - r.lead); }
  // how far to the right of the line the way back lies at s
  _gap(s) {
    const r = this.ride, P = this.P, h = r.heading(s), other = r.turned ? r.there : r.back; r.at(s, P); const x = P.x, z = P.z; other.at(r.across(s), P);
    return -(P.x - x) * Math.cos(h) + (P.z - z) * Math.sin(h);
  }
  /** turn round as soon as it can be done. v: the speed now. False where there is no way back */
  ask(s, v) {
    if (!this.can(s)) return false;
    const line = this._toLine(s); this.left = Math.max(SHY, (v * v - PACE * PACE) / (2 * BRAKE) + 1); if (line < this.left + LINE) this.left = line + 3;
    this.phase = 1; this.wait = WAIT; this.side = Math.max(0, (TIGHT - this._gap(this.ride.advance(s, this.left))) / 2); return true;
  }
  /** never mind (as long as it has not begun) */
  drop() { if (this.phase !== 1) return false; this.phase = 0; this.side = 0; return true; }
  /** the ride is over, or starts again */
  reset() { this.phase = 0; this.side = 0; this.began = this.done = false; }
  /** the highest speed now */
  get limit() { return this.phase === 0 ? Infinity : this.phase === 1 ? Math.sqrt(PACE * PACE + 2 * BRAKE * this.left) : PACE; }
  /** where the bend will be: metres on from here */
  get ahead() { return this.phase === 1 ? this.left : 0; }
  /** Ride m metres on from s; off: how far left of the line the rider is; clear(): is the road free for the turn? Gives the new place, on the way back
   *  from the moment the bend begins. began, done: whether it began or ended just now; end: how far left of the line the rider is then, and past: the metres ridden after it */
  go(s, m, off = 0, clear = null) {
    const r = this.ride; this.began = this.done = false; this.past = 0;
    while (this.phase === 1) {
      const d = Math.min(m, this.left); s = r.advance(s, d); this.left -= d; m -= d; if (this.left > 1e-9) return s;
      if (clear && this.wait > 0 && !clear(this._mid(s, off))) { this.left = 1; this.wait--; if (m > 0) continue; return s; }   // a car is just there: a little further on
      this._bend(s, off);
    }
    if (this.phase === 2) {
      const d = Math.min(m, this.len - this.m); this.m += d; m -= d; this._pose(); if (this.m < this.len - 1e-9) return r.advance(this.s1, -this.at.x0);
      this.phase = 0; this.side = 0; this.done = true; this.past = m; return r.advance(this.s1, m);
    }
    return r.advance(s, m);
  }
  // the middle of the bend, were it to begin at s
  _mid(s, off) { const h = this.ride.heading(s), w = Math.max(TIGHT, this._gap(s) + off) / 2 - off; this.ride.at(s, this.P); return { x: this.P.x - Math.cos(h) * w, z: this.P.z + Math.sin(h) * w, yaw: h }; }
  /** where the road has to be free for it, and which way it runs there: { x, z, yaw } */
  spot(s) { return this.phase === 1 ? this._mid(this.ride.advance(s, this.left), this.side) : this.phase === 2 ? { x: this.ax - Math.cos(this.h) * this.w / 2, z: this.az + Math.sin(this.h) * this.w / 2, yaw: this.h } : null; }
  _bend(s, off) {
    const r = this.ride, P = this.P, h = r.heading(s), c = Math.cos(h), n = Math.sin(h); r.at(s, P);
    this.h = h; this.ax = P.x + c * off; this.az = P.z - n * off; this.s1 = r.across(s); r.turn();
    // (the two ways are not equally long round a corner: the place on the new line is the one straight across)
    for (let i = 0; i < 2; i++) { r.at(this.s1, P); this.s1 = r.advance(this.s1, (P.x - this.ax) * n + (P.z - this.az) * c); } r.at(this.s1, P);
    const need = -(P.x - this.ax) * c + (P.z - this.az) * n; this.w = Math.max(TIGHT, need); this.end = this.w - need; this.len = this.w * LONG; this.m = 0; this.phase = 2; this.began = true;
  }
  // where the rider is on the way round: at.x, at.z, at.yaw; at.k: how tight the bend is there (1 / radius, below 0: to the right); at.ahead: 1 riding as the way there did, -1 the other way (the slope they feel goes with it)
  _pose() {
    const u = this.m / this.len, x = on(X, u) * this.len, y = on(Y, u) * this.len, a = angle(Math.min(1, u)), c = Math.cos(this.h), n = Math.sin(this.h), o = this.at;
    o.u = u; o.x0 = x; o.k = -K / this.len * Math.min(1, u / EASE, (1 - u) / EASE); o.x = this.ax + n * x - c * y; o.z = this.az + c * x + n * y; o.yaw = this.h - a; o.ahead = Math.cos(a);
  }
}
export const TURN = { PACE, TIGHT, LONG };
/** how far round, 0 … 1, at a part u of the way: gently in, even, gently out */
export const roundly = (u) => angle(Math.min(1, Math.max(0, u))) / Math.PI;
