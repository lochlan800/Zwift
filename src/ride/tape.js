// A ride as it was, second by second: how hard, how far, how high, how steep, the heart and the legs, and where. The page after the ride
// (ui/report.js) is made of it; ui/tapes.js keeps it on this device. One row stands for one second of ride time, the clock that waits
// while you stand still, whatever the pace of the screen: an hour is 3,600 rows, about 80 kB.
//
// Row i covers the time from i to i + 1 seconds: w is the average over that second, everything else is how it stood at the end of it.
const COLS = {
  w: Uint16Array,      // watts
  d: Float32Array,     // metres from the start
  y: Float32Array,     // height, metres
  x: Float32Array, z: Float32Array,   // where on the map, metres
  g: Int16Array,       // steepness, tenths of a per cent
  hr: Uint8Array,      // heart beats a minute, 0 = no strap
  cad: Uint8Array,     // turns of the pedals a minute, 255 = not known
  src: Uint8Array,     // whose watts: 0 = the game rider's, 1 = measured by the trainer, 2 = worked out from the trainer's speed
};
export const GAME = 0, MEASURED = 1, FROM_SPEED = 2, NO_CAD = 255;
const MOST = 24 * 3600, BREAK = 5;   // rows; and how many seconds of standing still are a break

export class Tape {
  // info: { id, course, layout, start, kg, lap, lead, closed, streets, climbs } (places.js), and once it goes the other way round climbsBack: the climbs of the way back
  constructor(info = {}) { this.info = info; this.n = 0; this.laps = []; this.stops = []; this.turns = []; this.from = null; this.end = 0; this._t = 0; this._j = 0; this._p = null; this._wall = 0; this._room(1024); }
  _room(n) { for (const k in COLS) { const a = new COLS[k](n); if (this[k]) a.set(this[k].subarray(0, this.n)); this[k] = a; } this.room = n; }
  // t: the ride clock now; s: { w, d, y, x, z, g, hr, cad, src } now, where w is what was pedalled since the last call; wall: the time of day (ms)
  add(t, s, wall = Date.now()) {
    const p = this._p || s, t0 = this._t; this.end = wall;
    if (!(t > t0)) { if (!this._p) { this._p = { ...s }; this._wall = wall; } return; }
    const still = (wall - this._wall) / 1000 - (t - t0); if (this._p && still > BREAK) this.stops.push([Math.round(t0 * 10) / 10, Math.round(still)]); this._wall = wall;
    for (let k = Math.floor(t0) + 1; k <= t && this.n < MOST; k++) {
      const a = (k - t0) / (t - t0), mix = (q) => p[q] + (s[q] - p[q]) * a, i = this.n;
      if (i >= this.room) this._room(this.room * 2);
      this.w[i] = Math.min(65535, Math.max(0, Math.round(this._j + s.w * (k - Math.max(t0, k - 1))))); this._j = 0;
      for (const q of ['d', 'y', 'x', 'z']) this[q][i] = mix(q);
      this.g[i] = Math.round(mix('g') * 1000); this.hr[i] = s.hr > 0 ? Math.min(255, Math.round(s.hr)) : 0; this.cad[i] = s.cad == null ? NO_CAD : Math.min(254, Math.round(s.cad)); this.src[i] = s.src || 0;
      this.n++;
    }
    this._j += s.w * (t - Math.max(t0, Math.floor(t))); this._t = t; this._p = { ...s };
  }
  // the lap line was crossed: the ride clock, the time of that lap and the metres ridden
  lap(t, time, d) { this.laps.push([t, time, d]); }
  // laps begin only now (a course with a start section that is ridden once)
  begin(t, d) { this.from = [t, d]; }
  // from the metre d ridden on the ride goes one way (0: the way there, 1: the way back) and is u metres after the lap line, in the direction it goes
  turn(t, d, u, way) { this.turns.push([t, d, u, way]); }
  // as it is kept: only the rows there are
  pack() { const cols = {}; for (const k in COLS) cols[k] = this[k].slice(0, this.n); return { v: 1, ...this.info, n: this.n, end: this.end, laps: this.laps.map((l) => [...l]), stops: this.stops.map((l) => [...l]), from: this.from && [...this.from], ...(this.turns.length ? { turns: this.turns.map((l) => [...l]) } : {}), cols }; }
}

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d), text = (v) => String(v == null ? '' : v).slice(0, 80);
const triples = (a, n) => (Array.isArray(a) ? a.filter((l) => Array.isArray(l) && l.length === n && l.every(Number.isFinite)).slice(0, 5000) : []);
// what was kept, made ready to be read: { n, w, d, y, x, z, g, hr, cad, src, laps, stops, … }, or null when it is not whole (it comes from storage, so it is checked)
export function read(o) {
  if (!o || typeof o !== 'object' || !o.cols || !(o.n >= 1 && o.n <= MOST)) return null;
  const T = { n: Math.floor(o.n) }; for (const k in COLS) { const a = o.cols[k]; if (!(a instanceof COLS[k]) || a.length !== T.n) return null; T[k] = a; }
  for (let i = 0, last = 0; i < T.n; i++) { if (!(T.d[i] >= last - 0.01) || !Number.isFinite(T.y[i] + T.x[i] + T.z[i])) return null; last = T.d[i]; }
  T.id = text(o.id); T.course = text(o.course); T.layout = num(o.layout, 1); T.start = num(o.start); T.end = Math.max(T.start, num(o.end)); T.kg = num(o.kg) >= 30 && num(o.kg) <= 200 ? num(o.kg) : null;
  T.lap = Math.max(0, num(o.lap)); T.lead = Math.max(0, num(o.lead)); T.closed = !!o.closed; T.laps = triples(o.laps, 3); T.stops = triples(o.stops, 2); T.from = triples([o.from], 2)[0] || null;
  T.streets = Array.isArray(o.streets) ? o.streets.filter((s) => Array.isArray(s) && Number.isFinite(s[0])).map((s) => [s[0], text(s[1])]).slice(0, 2000) : [];
  T.turns = triples(o.turns, 4).filter((q) => q[1] >= 0 && (q[3] === 0 || q[3] === 1)).sort((a, b) => a[1] - b[1]);
  T.field = Array.isArray(o.field) ? o.field.slice(0, 300) : null;   // (the other riders at the end of the ride: ui/placing.js reads it)
  const climbs = (a, way) => (Array.isArray(a) ? a.filter((c) => c && c.b > c.a && c.a >= 0 && Number.isFinite(c.up)).map((c) => ({ a: c.a, b: c.b, up: c.up, name: text(c.name), ...(way ? { way } : {}) })).slice(0, 60) : []);
  T.climbs = [...climbs(o.climbs, 0), ...(T.turns.length ? climbs(o.climbsBack, 1) : [])];
  return T;
}
