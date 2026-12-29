import { SegmentIndex } from '../world/heightfield.js';

// Where the side camera drives: a track laid beside the ride the way a film crew would lay it, for a camera with a long
// lens. As far out as there is room (the further away, the bigger the trees and hills stand behind the rider), nearer
// where a house, a wall, a hedge or a parked car is in the way, between the trunks of a wood, and over to the other side
// of the rider only where that is a lot better. A few hundred metres at a time, when the rider gets there.
const ROW = 2.5, NK = 15, D0 = 2.4, DD = 0.44, ROWS = 180, EYE = 1.05;   // a row every 2.5 m of the ride, places 2.4 to 8.6 m out on either side
const SWITCH = 22, STEP = 0.12;

export class SideTrack {
  // offset(x, z): how far left of the line the rider keeps; crowd(s): people behind barriers on both sides; people(): where everybody stands ({ x: [], z: [] })
  constructor({ route, hf, bIdx, roadIdx, offset, crowd, trees, features, street, fleet, posts, lying, sun, people = null }) {
    Object.assign(this, { route, hf, bIdx, roadIdx, offset, crowd, trees, features, street, fleet, posts, lying, sun, people });
    this.s0 = 0; this.n = 0; this.d = new Float32Array(ROWS); this.sg = new Int8Array(ROWS); this.free = [new Float32Array(ROWS), new Float32Array(ROWS)]; this.out = { d: 4, side: 1 }; this.sIdx = null;
  }
  // what stands beside the roads: walls, hedges and parked cars as lines, posts as dots
  _things() {
    const I = this.sIdx = new SegmentIndex(16), W = { hedge: [0.5, 1.6], wall: [0.25, 1.15], fence: [0.05, 1.1], sandstone: [0.23, 1.34], oldfence: [0.06, 1.12] };
    for (const w of this.features.walls || []) { const [hw, h] = W[w.k] || W.fence; for (let i = 0; i + 1 < w.p.length; i++) { const a = w.p[i], b = w.p[i + 1]; if (Math.hypot(b[0] - a[0], b[2] - a[2]) < 250) I.add(a[0], a[1], a[2], b[0], b[1], b[2], hw + 0.32, { h }); } }
    const E = (this.street && this.street.edges) || { lines: [], dots: [] };
    for (const [arr, half, hw, h] of E.lines) for (let i = 0; i < arr.length; i += 10) { const dx = Math.sin(arr[i + 3]) * half, dz = Math.cos(arr[i + 3]) * half; I.add(arr[i] - dx, arr[i + 1], arr[i + 2] - dz, arr[i] + dx, arr[i + 1], arr[i + 2] + dz, hw + 0.32, { h: h * (arr[i + 5] || 1) }); }
    E.dots.forEach((arr, k) => { for (let i = 0; i < arr.length; i += 10) I.add(arr[i], arr[i + 1], arr[i + 2], arr[i], arr[i + 1], arr[i + 2], 1.7, { h: [6, 9.6, 8.6][k] || 2, dot: 1 }); });   // (the first three are lamps, tall lamps and telegraph poles)
    for (const v of (this.fleet && this.fleet.parked) || []) { const l = Math.max(0.5, v.len / 2 - 0.6), dx = Math.sin(v.yaw) * l, dz = Math.cos(v.yaw) * l; I.add(v.x - dx, v.y, v.z - dz, v.x + dx, v.y, v.z + dz, (v.half || 0.9) + 0.35, { h: v.high || 1.5 }); }
    for (const p of (this.posts && this.posts.list) || []) I.add(p.x, p.y, p.z, p.x, p.y, p.z, 1.7, { h: 1, dot: 1 });
    for (const p of this.lying || []) I.add(p.x, p.y, p.z, p.x, p.y, p.z, 1.7, { h: p.h, dot: 1 });   // trunks and boulders (trailside.js)
  }
  // everybody who stands about there: cb(x, z)
  folk(x0, z0, x1, z1, cb) {
    if (!this.pg) { this.pg = new Map(); const P = this.people && this.people(); if (P) for (let i = 0; i < P.x.length; i++) { const k = Math.floor(P.x[i] / 8) * 100003 + Math.floor(P.z[i] / 8); let l = this.pg.get(k); if (!l) this.pg.set(k, l = []); l.push(P.x[i], P.z[i]); } }
    if (!this.pg.size) return; for (let i = Math.floor(x0 / 8); i <= Math.floor(x1 / 8); i++) for (let j = Math.floor(z0 / 8); j <= Math.floor(z1 / 8); j++) { const l = this.pg.get(i * 100003 + j); if (l) for (let k = 0; k < l.length; k += 2) if (l[k] >= x0 && l[k] <= x1 && l[k + 1] >= z0 && l[k + 1] <= z1) cb(l[k], l[k + 1]); }
  }
  // what it costs to stand in each place of one row
  _row(s, C, o, row) {
    const { route, hf, bIdx, roadIdx } = this, P = this.P || (this.P = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }), h = route.heading(s), fx = Math.sin(h), fz = Math.cos(h);
    route.at(s, P); const off = this.offset(P.x, P.z), y0 = route.groundY(s), rx = -fz, rz = fx, X = P.x - rx * off, Z = P.z - rz * off, q = this.q || (this.q = { seg: null, d: 0, t: 0, y: 0 });
    // over a street with pavements, and on a bridge, the camera keeps between the kerbs
    let lim = [99, 99]; const rq = roadIdx.query(X, Z, 0.3, (g) => g.ref._w >= 2.5 && Math.abs((g.ay + g.by) * 0.5 - y0) < 3, q);
    if (rq && (rq.seg.ref._pave || rq.seg.ref.br)) { const g = rq.seg, w = g.ref._w / 2 - 0.25, cx = g.ax + (g.bx - g.ax) * rq.t - X, cz = g.az + (g.bz - g.az) * rq.t - Z, mid = cx * rx + cz * rz; lim = [mid + w, w - mid]; }
    if (this.crowd(s)) lim = [Math.min(lim[0], 4.2), 0];
    // trees round about, in the rider's frame: ahead, to the right
    const T = []; this.trees.each(X - 12, Z - 12, X + 12, Z + 12, (x, z, H, R) => { const dx = x - X, dz = z - Z, a = dx * fx + dz * fz, l = dx * rx + dz * rz; if (Math.abs(a) < 5) T.push(H < 5.6 ? [a, l, R * 0.72, 1] : [a, l, 0.035 * H + 0.06, 0]); });
    const F = []; this.folk(X - 10, Z - 10, X + 10, Z + 10, (x, z) => { const dx = x - X, dz = z - Z; if (Math.abs(dx * fx + dz * fz) < 1.5) F.push(dx * rx + dz * rz); });
    for (let i = 0; i < 2; i++) {
      const sg = i ? -1 : 1, view = -(rx * this.sun[0] + rz * this.sun[1]) * sg; let shut = 1e9, steep = -9, bank = 9;
      for (let t = 0.9, k = -Math.round((D0 - 0.9) / DD); k < NK; k++) {
        t = D0 + k * DD; if (t < 0.6) continue; const x = X + rx * sg * t, z = Z + rz * sg * t, up = hf.sample(x, z) - y0, cam = Math.max(EYE, up + 0.75); if (up > 1.25 && t < bank) bank = t;
        if (shut > t) {   // a house, a wall, a hedge, a car: nothing beyond it
          const w = this.sIdx.query(x, z, 0, (g) => !g.ref.dot && g.ay + g.ref.h - y0 > 0.35, q); if (w || bIdx.near(x, z, 0.8) || t > lim[i]) shut = t;
        }
        if (k < 0) { steep = Math.max(steep, (up - 0.12) / t); continue; }
        let c = ((8.4 - t) / 6) ** 2 - 0.22 * view; if (t >= shut) c += 200 + 30 * (t - shut);
        if (steep * t > cam) c += 5 * Math.min(1.5, (steep * t - cam) / 0.4); steep = Math.max(steep, (up - 0.12) / t);
        const dot = this.sIdx.query(x, z, 0, (g) => g.ref.dot, q); if (dot) { const a = Math.abs((dot.seg.ax - x) * fx + (dot.seg.az - z) * fz), l = Math.abs((dot.seg.ax - x) * rx + (dot.seg.az - z) * rz); if (a < 1.6 && l < 0.45) { c += 50; if (t - 0.6 < bank) bank = t - 0.6; } }
        for (const [a, l0, r, bush] of T) { const l = l0 * sg; if (l < 0) continue; if (bush) { if (Math.abs(a) < r + 0.8 && l - r < t + 0.4) c += 26; } else if (Math.abs(a) < 1.7 && Math.abs(l - t) < r + 0.45) c += 70; else if (Math.abs(a) < 1.25 && l < t) c += 0.12; }
        for (const l0 of F) if (Math.abs(l0 * sg - t) < 0.9) { c += 40; break; }
        C[o + i * NK + k] = c;
      }
      // free from the rider outwards: up to the first trunk, bush, bank or whatever shuts the way
      let fr = Math.min(shut, bank); for (const [a, l0, r, bush] of T) { const l = l0 * sg; if (l > 0.2 && Math.abs(a) < (bush ? r + 1 : 1.9)) fr = Math.min(fr, l - r - (bush ? 0.15 : 0.45)); } for (const l0 of F) if (l0 * sg > 0.6) fr = Math.min(fr, l0 * sg - 0.9); this.free[i][row] = Math.max(0, fr);
      if (this.posts && this.posts.side(s) === sg) for (let k = 0; k < NK; k++) C[o + i * NK + k] += 1.5;   // stone posts look best passing by behind the rider
    }
  }
  _lay(s, d, side) {
    if (!this.sIdx) this._things();
    const N = 2 * NK, C = this.C || (this.C = new Float32Array(ROWS * N)), B = this.B || (this.B = new Float32Array(ROWS * N)), F = this.F || (this.F = new Uint8Array(ROWS * N)); this.s0 = s;
    const n = this.n = Math.min(ROWS, this.route.closed ? ROWS : Math.max(2, Math.ceil((this.route.length - s) / ROW) + 1)); for (let i = 0; i < n; i++) this._row(s + i * ROW, C, i * N, i);
    for (let j = 0; j < N; j++) B[j] = C[j] + (side ? 3 * Math.abs(D0 + (j % NK) * DD - d) + (j < NK === side > 0 ? 0 : SWITCH) : 0);
    for (let i = 1; i < n; i++) for (let j = 0, o = i * N, p = o - N; j < N; j++) {
      const k = j % NK, other = j < NK ? j + NK : j - NK; let b = B[p + j], f = j; if (k > 0 && B[p + j - 1] + STEP < b) { b = B[p + j - 1] + STEP; f = j - 1; } if (k < NK - 1 && B[p + j + 1] + STEP < b) { b = B[p + j + 1] + STEP; f = j + 1; } if (B[p + other] + SWITCH < b) { b = B[p + other] + SWITCH; f = other; }
      B[o + j] = b + C[o + j]; F[o + j] = f;
    }
    let j = 0; for (let k = 1, o = (n - 1) * N; k < N; k++) if (B[o + k] < B[o + j]) j = k;
    for (let i = n - 1; i >= 0; i--) { this.d[i] = D0 + (j % NK) * DD; this.sg[i] = j < NK ? 1 : -1; j = F[i * N + j]; }
    // round off the steps
    const D = this.d; for (let r = 0; r < 4; r++) { let a = D[0]; for (let i = 1; i + 1 < n; i++) { const c = D[i]; if (this.sg[i - 1] === this.sg[i] && this.sg[i + 1] === this.sg[i]) D[i] = (a + 2 * c + D[i + 1]) / 4; a = c; } }
  }
  // start anew at s, with the camera d metres out on a side: it stays there unless the other is a lot better
  start(s, d, side) { this._lay(s, d, side); }
  // metres beside the line without anything in the way on a side (+1 right, -1 left): the least from s to s + len. (at() has laid the track there before)
  room(s, len, side) {
    const L = this.route.length, F = this.free[side > 0 ? 0 : 1]; let a = s - this.s0, m = 9; if (this.route.closed && a < -L / 2) a += this.route.lap || L;
    for (let i = Math.max(0, Math.floor(a / ROW)), e = Math.min(this.n - 1, Math.ceil((a + len) / ROW)); i <= e; i++) if (F[i] < m) m = F[i]; return m;
  }
  // how far out, and on which side (+1 right of the rider, -1 left), at s; fresh: start again wherever is best
  at(s, fresh) {
    const L = this.route.length, gap = () => { let u = s - this.s0; if (this.route.closed && u < -L / 2) u += this.route.lap || L; return u / ROW; }; let u = gap(); const last = this.n - 1;
    if (fresh || !this.n || u < 0 || u > last) { this._lay(s, 0, 0); u = 0; } else if (u > last - 50 && this.n === ROWS) { const i = Math.floor(u); this._lay(this.s0 + i * ROW, this.d[i], this.sg[i]); u -= i; }
    const i = Math.min(this.n - 1, Math.floor(u)), k = Math.min(this.n - 1, i + 1), o = this.out; o.side = this.sg[i]; o.d = this.sg[k] === this.sg[i] ? this.d[i] + (this.d[k] - this.d[i]) * (u - i) : this.d[i]; return o;
  }
}
