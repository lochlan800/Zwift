// The road of the heart rate ride, up and down: made up while it is being ridden (sums only, no drawing; tests/made.test.js).
//
// How steep it is stands in a list, one number for every 5 metres. What lies behind the rider and right in front of them stays; further on the
// numbers move, a little with every picture, towards the slope that is wanted now. So a hill grows out of the land ahead, or sinks back into it.
const G = 5, M = 1024, FAR = 1500, KEEP = 560;             // metres between the numbers; how many are kept (a ring); how far the hills reach; up to where they have their full height
const BEND = 0.0011;                                       // how quickly a road may get steeper, per metre
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ease = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

export class Hills {
  /** rnd: random numbers from 0 to 1. The road starts nearly level */
  constructor(rnd) {
    this.g = new Float64Array(M); this.y = new Float64Array(M); this.want = 0; this.lively = 1; this.d = 0; this.seed = Math.floor(rnd() * 1e6);
    this.a = Math.floor(-FAR / G) - 2; this.b = this.a; this._fill(0, true);
  }
  // even the most level road is never quite level: small rises and dips, the same ones wherever the plan changes its mind (at x metres from the start)
  roll(x) { return this.lively * (0.0105 * this._wave(x / 165, 1) + 0.0055 * this._wave(x / 70, 2)); }
  _wave(x, n) { const i = Math.floor(x), t = x - i, u = t * t * t * (t * (t * 6 - 15) + 10), at = (k) => { let h = Math.imul((k ^ this.seed) + n * 7919, 2654435761); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return (h >>> 0) / 2147483648 - 1; }; return at(i) + (at(i + 1) - at(i)) * u; }
  // the slope the plan asks for x metres ahead: what is wanted now, for as far as one can guess; behind that, gentle country
  _plan(x, at) { return this.want * (0.30 + 0.70 * (1 - ease(200, 480, x))) + this.roll(at); }
  _fill(d, start) { const to = Math.ceil((d + FAR) / G) + 2; while (this.b < to) { const k = this.b, x = k * G - d; this.g[k & (M - 1)] = start ? this.roll(k * G) : clamp(this._plan(x, k * G), this.g[(k - 1) & (M - 1)] - BEND * G, this.g[(k - 1) & (M - 1)] + BEND * G); this.y[(k + 1) & (M - 1)] = (k === this.a ? 0 : this.y[k & (M - 1)]) + this.g[k & (M - 1)] * G; this.b++; } this.a = Math.max(this.a, this.b - M + 4); }
  /** time goes on by dt seconds. d: metres ridden so far, v: speed (m/s) */
  step(dt, d, v) {
    this.d = d; this._fill(d, false); const { g, y } = this, held = Math.max(14, v * 2.2), from = Math.ceil((d + held) / G); let last = g[(from - 1) & (M - 1)];
    for (let k = from; k < this.b; k++) {
      const i = k & (M - 1), x = k * G - d, soft = 1 - Math.exp(-dt / (1.3 + 1.6 * ease(30, 260, x))), to = g[i] + (this._plan(x, k * G) - g[i]) * soft; g[i] = last = clamp(to, last - BEND * G, last + BEND * G);
    }
    for (let k = from - 1; k < this.b; k++) y[(k + 1) & (M - 1)] = y[k & (M - 1)] + g[k & (M - 1)] * G;
  }
  /** how high the road is d metres from the start (smooth, above where it began) */
  height(d) { const f = d / G + 0.5, k = Math.floor(f), t = f - k, { y } = this; return 0.5 * (1 - t) * (1 - t) * y[(k - 1) & (M - 1)] + (0.5 + t * (1 - t)) * y[k & (M - 1)] + 0.5 * t * t * y[(k + 1) & (M - 1)]; }
  /** how steep it is there (0.05: 5 metres up in 100) */
  slope(d) { const f = d / G + 0.5, k = Math.floor(f), t = f - k; return this.g[(k - 1) & (M - 1)] * (1 - t) + this.g[k & (M - 1)] * t; }
  /** how much higher than the rider the road is to be drawn x metres ahead of them (less than 0: behind): the hills near them as they are, further off they sink back to level, so that the way round always meets */
  shown(x) { const a = Math.abs(x); return a >= FAR ? 0 : (this.height(this.d + x) - this.height(this.d)) * (1 - ease(KEEP, FAR, a)); }
}
