// A lap as the ghost rides it: { pts: lap distance in decimetres every dt seconds of lap time, the last point at the finish; dt; lapTime }

// lap distance (m) at lap time t. The points are half a second apart and rounded to 10 cm: a curve through them rides smoothly, straight
// pieces would make the ghost tremble beside a steady rider
export function ghostDist(g, t) {
  const p = g.pts, n = p.length, dt = g.dt, m = n - 2;   // m: the last of the regular points
  if (t <= 0) return p[0] / 10;
  if (t >= g.lapTime) return p[n - 1] / 10;
  const tLast = m * dt; if (t >= tLast) return (p[m] + (p[n - 1] - p[m]) * (t - tLast) / Math.max(1e-3, g.lapTime - tLast)) / 10;
  const i = Math.min(m - 1, Math.floor(t / dt)), a = t / dt - i, p1 = p[i], p2 = p[i + 1], p0 = i > 0 ? p[i - 1] : 2 * p1 - p2, p3 = i + 2 <= m ? p[i + 2] : 2 * p2 - p1, b = 1 - a;
  return (b * b * b * p0 + (3 * a * a * a - 6 * a * a + 4) * p1 + (3 * b * b * b - 6 * b * b + 4) * p2 + a * a * a * p3) / 60;
}
// lap time (s) at which the ghost reached lap distance d, or null past its finish
export function ghostTime(g, d) {
  const n = g.pts.length, dm = d * 10;
  if (dm > g.pts[n - 1]) return null;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (g.pts[m] < dm) lo = m; else hi = m; }
  const tl = lo * g.dt, th = hi === n - 1 ? g.lapTime : hi * g.dt;
  const span = g.pts[hi] - g.pts[lo];
  return span > 0 ? tl + (th - tl) * (dm - g.pts[lo]) / span : tl;
}

// The lap being ridden, written down for the next ghost: where the rider was every dt seconds of lap time. Frames come when they like and a
// slow one can span several of those moments: they are read off between two frames.
export class LapTrace {
  constructor(dt = 0.5) { this.dt = dt; this.start(); }
  // a lap begins now; whole = false: it was not ridden from its line (nothing to keep)
  start(whole = true) { this.pts = []; this.t = 0; this.d = 0; this.whole = whole; }
  // the lap is t seconds old, and d metres of it are ridden
  add(t, d) {
    if (t < this.t || d < this.d - 1 || d - this.d > 80 || t - this.t > 6) this.whole = false;   // (put somewhere else along the way)
    while (this.pts.length * this.dt <= t) { const u = this.pts.length * this.dt, a = t > this.t ? Math.max(0, Math.min(1, (u - this.t) / (t - this.t))) : 1; this.pts.push(Math.max(this.pts.length ? this.pts[this.pts.length - 1] : 0, this.d + (d - this.d) * a)); }
    this.t = t; this.d = d;
  }
  // the lap is over after lapTime seconds and lap metres: its points in metres, or null when it was not ridden in one go
  end(lapTime, lap) { this.add(lapTime, lap); if (!this.whole) return null; const pts = this.pts.slice(0, Math.max(1, Math.ceil(lapTime / this.dt))); pts.push(lap); return pts; }
}
