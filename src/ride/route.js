import * as THREE from 'three';

// Route with arc-length parameterisation: a loop (closed) or a start-to-finish line (open, point to point).
// opts.closed comes from the course spec; without it a line whose ends are within 25 m counts as a loop.
// A loop can have a lead-in: a start section ridden once (def.lead = index of the first point of the loop proper). The
// line is then start -> lap line -> round the loop -> lap line, and riding on wraps to the lap line, never to the start.
//   length = everything drawn (lead-in + one lap), lead = metres of lead-in (0 without one), lap = metres of one lap.
// Positions along such a line are kept by advance(): from the second lap on they run one lap further on
// [lead + lap, lead + 2 lap), so looking back from the lap line sees the end of the loop and not the lead-in.
export class Route {
  constructor(route, opts = {}) {
    const leadAt = Number.isInteger(route.lead) && route.lead > 0 && route.lead < route.pts.length - 2 ? route.lead : 0;
    let pts = [], i0 = 0;
    route.pts.forEach((p, i, a) => {
      if (i === 0 || Math.hypot(p[0] - a[i - 1][0], p[2] - a[i - 1][2]) > 0.05) pts.push(p);
      if (i === leadAt) i0 = pts.length - 1;
    });
    const first = pts[i0], lastP = pts[pts.length - 1];
    const closed = typeof opts.closed === 'boolean' ? opts.closed : Math.hypot(first[0] - lastP[0], first[2] - lastP[2]) < 25;
    if (closed && Math.hypot(first[0] - lastP[0], first[2] - lastP[2]) < 0.05) pts = pts.slice(0, -1);
    this.closed = closed;
    if (!closed) i0 = 0;
    this.i0 = i0;
    const n = pts.length;
    this.n = n;
    this.x = new Float64Array(n); this.y = new Float64Array(n); this.z = new Float64Array(n); this.s = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) { this.x[i] = pts[i][0]; this.y[i] = pts[i][1]; this.z[i] = pts[i][2]; }
    for (let i = 1; i <= n; i++) {
      const j = i === n ? i0 : i;
      if (i === n && !closed) { this.s[n] = this.s[n - 1]; break; }
      this.s[i] = this.s[i - 1] + Math.hypot(this.x[j] - this.x[i - 1], this.y[j] - this.y[i - 1], this.z[j] - this.z[i - 1]);
    }
    if (route.keep) {                                  // a smoothed line (smoothline.js) keeps the distances of the traced one
      const S0 = this.s[i0], a = S0 > 0 ? route.keep.lead / S0 : 1, b = route.keep.lap / (this.s[n] - S0);
      for (let i = 0; i <= n; i++) this.s[i] = i <= i0 ? this.s[i] * a : route.keep.lead + (this.s[i] - S0) * b;
      if (this.i0) this.s[i0] = route.keep.lead;
    }
    this.length = closed ? this.s[n] : this.s[n - 1];
    this.lead = this.s[i0]; this.lap = this.length - this.lead;
    this._look();
  }
  // what follows from the points of the line and their distances
  _look() {
    const n = this.n, i0 = this.i0;
    // smoothed elevation for gradient display (+-12 m)
    this.ys = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let acc = 0, w = 0;
      for (let k = -6; k <= 6; k++) { const j = this._wrap(i + k); const ww = 7 - Math.abs(k); acc += this.y[j] * ww; w += ww; }
      this.ys[i] = acc / w;
    }
    // which way the line points at each of its points, and how tightly it turns there (1 / radius, + = to the left)
    this.tx = new Float64Array(n); this.tz = new Float64Array(n); this.k = new Float64Array(n);
    const len = (i, j) => Math.hypot(this.x[j] - this.x[i], this.z[j] - this.z[i]) || 1;
    for (let i = 0; i < n; i++) {
      const a = this._wrap(i - 1), b = this._wrap(i + 1), ab = len(a, b);
      this.tx[i] = (this.x[b] - this.x[a]) / ab; this.tz[i] = (this.z[b] - this.z[a]) / ab;
    }
    for (let i = 0; i < n; i++) {
      const a = this._wrap(i - 1), b = this._wrap(i + 1), c = this.tz[a] * this.tx[b] - this.tx[a] * this.tz[b], d = this.tx[a] * this.tx[b] + this.tz[a] * this.tz[b];
      this.k[i] = Math.atan2(c, d) / (len(a, i) + len(i, b));
    }
    // the height of the ground under the wheels: the line's own, or that of the road it runs on (world/crossings.js sets that).
    // What is ridden (distance, climbing, gradient) always comes from the line itself
    this.ry = this.y;
    this._seg = 0;
    let mn = Infinity, mx = -Infinity; for (const v of this.y) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
    this.minY = mn; this.maxY = mx;
    const up = (a, b) => { let c = 0; for (let i = a + 1; i < b; i++) c += Math.max(0, this.ys[i] - this.ys[i - 1]); return c; };
    this.climb = up(i0, n); this.leadClimb = up(0, i0 + 1);   // climbing in one lap, and in the lead-in
  }
  _wrap(i) {
    const n = this.n, k = this.i0;
    if (this.closed && k) return i < 0 ? 0 : i < n ? i : k + (i - k) % (n - k);
    return this.closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i));
  }
  // any position -> the place on the line it stands for, [0, length)
  wrapS(s) {
    const L = this.length, k = this.lead;
    if (this.closed && k) return s < 0 ? 0 : s < L ? s : k + (s - k) % this.lap;
    return this.closed ? ((s % L) + L) % L : Math.max(0, Math.min(L - 1e-6, s));
  }
  // ride ds further on from s (see the note on lead-ins above)
  advance(s, ds) {
    if (!(this.closed && this.lead)) return this.wrapS(s + ds);
    s += ds;
    const end = this.lead + 2 * this.lap;
    return s < end ? Math.max(0, s) : this.lead + this.lap + (s - end) % this.lap;
  }
  // whole laps done after riding dist metres from the start, and the distance into the current lap (negative = still
  // on the lead-in)
  lapsAt(dist) { return Math.max(0, Math.floor((dist - this.lead) / this.lap)); }
  _find(s) {
    // monotone search starting from cached segment
    const S = this.s, n = this.n;
    let i = this._seg;
    if (!(S[i] <= s && s < S[i + 1])) {
      if (s >= S[i + 1]) { while (i < n - 1 && s >= S[i + 1]) i++; }
      else { while (i > 0 && s < S[i]) i--; }
      if (!(S[i] <= s && s <= S[i + 1])) { // binary fallback
        let lo = 0, hi = n - 1;
        while (lo < hi) { const m = (lo + hi + 1) >> 1; if (S[m] <= s) lo = m; else hi = m - 1; }
        i = lo;
      }
    }
    return i;
  }
  // position at distance s -> out (Vector3); returns segment index
  at(s, out, cacheSeg = false) {
    s = this.wrapS(s);
    const i = this._find(s);
    if (cacheSeg) this._seg = i;
    const j = this._wrap(i + 1);
    const t = (s - this.s[i]) / Math.max(1e-6, this.s[i + 1] - this.s[i]);
    out.set(this.x[i] + (this.x[j] - this.x[i]) * t, this.y[i] + (this.y[j] - this.y[i]) * t, this.z[i] + (this.z[j] - this.z[i]) * t);
    return i;
  }
  // the place d metres before s -> out. A ride that begins with a start section has nothing behind its first metre: there the line is carried on straight backwards
  before(s, d, out) {
    const b = s - d; if ((this.closed && !this.lead) || b >= 0) { this.at(b, out); return out; }
    this.at(0, out); const h = this.heading(0); out.x += Math.sin(h) * b; out.z += Math.cos(h) * b; return out;
  }
  // the direction of the line at s (radians, 0 = +z, + = to the left) and its bend (1 / radius, + = to the left)
  heading(s) { const [i, j, t] = this._part(s); return Math.atan2(this.tx[i] + (this.tx[j] - this.tx[i]) * t, this.tz[i] + (this.tz[j] - this.tz[i]) * t); }
  bend(s) { const [i, j, t] = this._part(s); return this.k[i] + (this.k[j] - this.k[i]) * t; }
  groundY(s) { const [i, j, t] = this._part(s); return this.ry[i] + (this.ry[j] - this.ry[i]) * t; }
  // the slope of the ground right under a bike at s, so that both wheels stay on it (gradient() is what the legs feel: the average of a longer stretch)
  tilt(s) {
    const a = this.closed && !this.lead ? s - 2.5 : Math.max(0, s - 2.5), b = this.closed ? s + 2.5 : Math.min(this.length, s + 2.5);
    return (this.groundY(b) - this.groundY(a)) / Math.max(1, b - a);
  }
  _part(s) { s = this.wrapS(s); const i = this._find(s); return [i, this._wrap(i + 1), (s - this.s[i]) / Math.max(1e-6, this.s[i + 1] - this.s[i])]; }
  smoothY(s) {
    s = this.wrapS(s);
    const i = this._find(s), j = this._wrap(i + 1);
    const t = (s - this.s[i]) / Math.max(1e-6, this.s[i + 1] - this.s[i]);
    return this.ys[i] + (this.ys[j] - this.ys[i]) * t;
  }
  gradient(s) {
    // measured over +-10 m, less at the ends of a line that has ends
    const a = this.closed && !this.lead ? s - 10 : Math.max(0, s - 10), b = this.closed ? s + 10 : Math.min(this.length, s + 10);
    return (this.smoothY(b) - this.smoothY(a)) / Math.max(1, b - a);
  }
  // Cornering: the fastest you can take each bend on this surface (v = sqrt(mu g r)), with the braking needed to get
  // down to it beforehand (2.5 m/s^2, a firm but controlled brake on grass). Used by the off-road course; roads keep
  // no limit (vmax = Infinity).
  buildCornerLimits(mu = 0.55, step = 2) {
    const n = Math.max(4, Math.ceil(this.length / step)), vm = new Float32Array(n);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const one = (s) => {
      this.at(s - 5, a); this.at(s, b); this.at(s + 5, c);
      let dh = Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z);
      if (dh > Math.PI) dh -= Math.PI * 2; if (dh < -Math.PI) dh += Math.PI * 2;
      const k = Math.abs(dh) / 5;                       // curvature (1 / radius)
      return k > 1e-4 ? Math.min(30, Math.sqrt(mu * 9.81 / k)) : 30;
    };
    // (just past the lap line of a course with a lead-in, take the tighter of arriving from the lead-in or off the loop)
    for (let i = 0; i < n; i++) { const s = i * step; vm[i] = this.lead && s >= this.lead && s < this.lead + 8 ? Math.min(one(s), one(s + this.lap)) : one(s); }
    this._vmLoop = Math.ceil(this.lead / step) % n;   // where the end of the line carries on (0 without a lead-in)
    for (let pass = 0; pass < 2; pass++) for (let i = n - 1; i >= 0; i--) { const j = this.closed ? (i + 1 < n ? i + 1 : this._vmLoop) : Math.min(n - 1, i + 1); vm[i] = Math.min(vm[i], Math.sqrt(vm[j] * vm[j] + 2 * 2.5 * step)); }
    this._vm = vm; this._vmStep = step;
  }
  vmax(s) {
    if (!this._vm) return Infinity;
    const n = this._vm.length, f = this.wrapS(s) / this._vmStep, i = Math.floor(f) % n, t = f - Math.floor(f);
    return this._vm[i] + (this._vm[this.closed ? (i + 1 < n ? i + 1 : this._vmLoop) : Math.min(n - 1, i + 1)] - this._vm[i]) * t;
  }
}

// part of a line (world.from / world.to, metres along it), for a course that rides only a stretch of a longer one
export function sliceLine(def, from, to) {
  if (!from && to == null) return def;
  const out = []; let d = 0;
  def.pts.forEach((p, i) => { if (i) d += Math.hypot(p[0] - def.pts[i - 1][0], p[2] - def.pts[i - 1][2]); if (d >= from && (to == null || d <= to)) out.push(p); });
  return { ...def, pts: out, marks: undefined, lead: undefined, keep: undefined };
}

// Constant-power cyclist physics (SPEC): 220 W, 83 kg system, CdA 0.32, Crr 0.004
export class Physics {
  constructor() { this.P = 220; this.m = 83; this.CdA = 0.32; this.Crr = 0.004; this.rho = 1.225; this.v = 0.0; this.minV = 0.5; this.h = 1 / 120; }   // (h: how finely the time is cut)
  step(dt, grade) {
    const g = 9.81, th = Math.atan(grade);
    // "lowest gear": below this speed the pedal force stops growing (P / v would be unbounded at a standstill). It eases
    // from 1.5 m/s on the flat and gentle climbs down to 0.5 m/s from 12 % up, as a rider shifts down, so a pedalling
    // rider always keeps crawling up a steep hill instead of stalling in place (the lap test checks a heavy rider at
    // 150 W on every course). It only matters below walking pace: above 1.5 m/s the drive is simply P / v.
    const vF = Math.min(1.5, Math.max(0.5, 1.5 - (grade - 0.04) * 12));
    let t = dt;
    while (t > 0) {
      const h = Math.min(t, this.h); t -= h;
      const v = this.v;
      const F = 0.5 * this.rho * this.CdA * v * v + this.Crr * this.m * g * Math.cos(th) + this.m * g * Math.sin(th);
      const drive = this.P / Math.max(v, vF);
      this.v = Math.max(this.minV, v + ((drive - F) / (this.m + 1.2)) * h);
    }
    return this.v;
  }
}

// the short way round from one direction to another, however many turns are between them. (Taking off a single turn at most
// is not enough: a bike that follows the line has made a whole turn more on every lap, and from lap 2 it span round once.)
export const turnBy = (e) => e - Math.PI * 2 * Math.round(e / (Math.PI * 2));

export const tmpV = new THREE.Vector3();
