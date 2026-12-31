// Both wheels on the ground.
//
// The ground under a ride has small steps in it: a path laid on the mud, one road running into another. A bike put down by its middle alone
// cuts into such a step with the front wheel and hangs in the air with the back one. Here each wheel has a height of its own and climbs a
// step as a round wheel does: it touches the edge a hand's width before it gets there, and is never in the ground.
export const REAR = -0.505, FRONT = 0.515, RADIUS = 0.336;      // where the wheels touch the ground, metres from the middle of the bike
const R = RADIUS, REACH = 0.24, CELL = 0.06, N = 64;    // the wheel, how far to its sides the ground can touch it, and how close together the places are that are looked at (N of them are remembered)
const STEEP = 0.2, FINE = 4;                           // where the ground is steeper than this from one place to the next there may be an edge: that piece is looked at in quarters
// the highest that a straight piece of ground pushes the wheel: it begins u0 metres ahead of the wheel at height a and is at b after L metres. The tyre
// stands u^2 / 2R clear of the ground u metres ahead
const push = (u0, a, b, L) => { const m = (b - a) / L, u = Math.min(Math.max(m * R, u0), u0 + L); return a + m * (u - u0) - u * u / (2 * R); };

export class Wheels {
  constructor() { this.h = new Float32Array(N); this.k = new Int32Array(N); this.o = new Float32Array(N); this.f = new Float32Array(N * (FINE - 1)); this.front = 0; this.rear = 0; this.lf = this.lr = null; this.reset(); }
  /** forget what was looked at (another line, or the ground has changed) */
  reset() { this.k.fill(0x7fffffff); }
  /** The middle of the bike is s metres along its line and off metres beside it; under(s, off) tells how high the ground is there; grade: its slope.
   *  Sets front and rear, how high the two wheels stand; returns how high the middle of the bike does. */
  place(s, off, under, grade = 0) {
    this.rear = this._wheel(s + REAR, off, under, grade); this.front = this._wheel(s + FRONT, off, under, grade);
    return this.rear + (this.front - this.rear) * (-REAR / (FRONT - REAR));
  }
  /** the same away from any line, on the way round when the rider turns back: the middle of the bike is at (x, z) and points to yaw; under(x, z): the ground */
  stand(x, z, yaw, under) {
    const c = Math.cos(yaw), n = Math.sin(yaw), one = (w) => { let best = -Infinity; for (let i = -8; i <= 8; i++) { const u = i * REACH / 8, y = under(x + n * (w + u), z + c * (w + u)) - u * u / (2 * R); if (y > best) best = y; } return best; };
    this.reset(); this.rear = one(REAR); this.front = one(FRONT); return this.rear + (this.front - this.rear) * (-REAR / (FRONT - REAR));
  }
  /** Takes the jerk out of a step: a wheel is up it within two or three pictures, and drops off one about as fast as things fall. y and grade: how
   *  high the ride itself lies here and how steep it is, which both wheels follow at once; dt 0: no hurry, they stand where they are. -> the middle */
  settle(dt, y, grade) {
    const f = this.front - y - grade * FRONT, r = this.rear - y - grade * REAR, go = (l, t) => (dt > 0 && l !== null ? l + (t - l) * (1 - Math.exp(-dt / (t > l ? 0.014 : 0.045))) : t);
    this.lf = go(this.lf, f); this.lr = go(this.lr, r); this.front = y + grade * FRONT + this.lf; this.rear = y + grade * REAR + this.lr; return this.rear + (this.front - this.rear) * (-REAR / (FRONT - REAR));
  }
  get tilt() { return (this.front - this.rear) / (FRONT - REAR); }
  _at(k, off, under) { const i = k & (N - 1); if (this.k[i] !== k || Math.abs(this.o[i] - off) > 0.02) { this.k[i] = k; this.o[i] = off; this.h[i] = under(k * CELL, off); this.f[i * (FINE - 1)] = this.f[((k - 1) & (N - 1)) * (FINE - 1)] = NaN; } return this.h[i]; }
  // The highest the ground pushes the wheel at c. Between two places the ground is taken as straight, so the wheel moves evenly from one to the next.
  _wheel(c, off, under, grade) {
    const k1 = Math.ceil((c + REACH) / CELL); let k = Math.floor((c - REACH) / CELL), a = this._at(k, off, under), best = -Infinity;
    for (; k < k1; k++) {
      const b = this._at(k + 1, off, under), u = k * CELL - c;
      if (Math.abs(b - a) < STEEP * CELL) best = Math.max(best, push(u, a, b, CELL));
      else {
        const i = (k & (N - 1)) * (FINE - 1), L = CELL / FINE; if (Number.isNaN(this.f[i])) for (let n = 1; n < FINE; n++) this.f[i + n - 1] = under((k + n / FINE) * CELL, off);
        for (let n = 0, y = a; n < FINE; n++) { const z = n < FINE - 1 ? this.f[i + n] : b; best = Math.max(best, push(u + n * L, y, z, L)); y = z; }
      }
      a = b;
    }
    return best - grade * grade * R / 2;   // (on an even slope the wheel stands on it square, not straight down)
  }
}
