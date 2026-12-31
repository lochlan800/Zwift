import { Vector3 } from 'three';

// The cinematic camera: one long, slow flight round the rider, like a quiet drone that has all the time in the world. It rests at one view,
// drifts to the next one, rests again; it never swings round, cuts, shakes or follows a bump.
// The camera flies on a rail beside the ride: u metres ahead of the rider along the line (behind: below 0) and w metres to the right of it
// (left: below 0). What stands beside the line (sidetrack.js knows) and cars that come along narrow the rail well before the camera gets there.
//   h: height over the rider's ground; ty, ahead: what it looks at, metres up and in front of the rider; tall: metres of picture from top to bottom at the rider
//   room: metres it needs beside the line; next: the views it can drift to from there, with how much it likes to
const VIEWS = {
  behind: { u: -7.0, w: 0.7, h: 2.35, ty: 1.10, ahead: 4.0, tall: 6.9, room: 0, next: { quarter: 3, high: 1.4 } },
  high: { u: -8.4, w: 1.6, h: 5.6, ty: 0.90, ahead: 3.4, tall: 9.4, room: 0, open: true, next: { behind: 1.4, quarter: 1.6 } },
  quarter: { u: -4.3, w: 2.9, h: 1.65, ty: 1.02, ahead: 1.5, tall: 4.7, room: 1.7, next: { side: 3, behind: 1, high: 0.6 } },
  side: { u: 0.4, w: 4.8, h: 1.25, ty: 0.95, ahead: 0.5, tall: 3.9, room: 3.1, next: { face: 2.2, quarter: 1.4 } },
  face: { u: 4.6, w: 3.1, h: 1.35, ty: 1.05, ahead: 0, tall: 4.2, room: 1.9, next: { side: 1.6, front: 1.0, quarter: 1.2 } },
  front: { u: 7.0, w: 0.9, h: 1.55, ty: 1.10, ahead: 0, tall: 4.7, room: 0, next: { face: 1.4, quarter: 1 } },
};
const AHEAD = { side: 1, face: 1, front: 1 }, LONG = 26;   // views that look back at the rider: not for longer than this many seconds at a time, one wants to see where the ride goes
const BACK = 13, PACE = 0.60, LEAST = 6, KEYS = ['u', 'w', 'h', 'ty', 'ahead', 'tall'];   // how far behind the rider the rail is known; metres a second on the way from one view to the next, and the shortest a way may take (s)
const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10), ease = (dt, tau) => 1 - Math.exp(-dt / tau), away = (a, b) => Math.hypot(a.u - b.u, a.w - b.w, 1.3 * (a.h - b.h));

export class Flight {
  // track: a SideTrack; cars(): the cars that are about; calm: for people who ask their device for less movement
  constructor({ route, hf, bi, track, cars = null, calm = false, rnd = Math.random }) {
    Object.assign(this, { route, hf, bi, track, cars, calm, rnd }); this.pos = new Vector3(); this.look = new Vector3(); this.fov = 50; this.side = 0; this.on = false; this.view = 'behind'; this.trip = []; this.clock = 0;
    this.A = new Vector3(); this.B = new Vector3(); this.at = {}; this.from = {}; this.rel = new Vector3(); this.relV = new Vector3(); this.aim = new Vector3(); this.aimV = new Vector3(); this.t2 = new Vector3();
  }
  // a place beside the line: o.set(x, y of the ground, z); right is to the right of the ride
  _beside(s, w, o) { const { route, A, B } = this; route.at(s + 3.5, A); route.at(s - 3.5, B); let fx = A.x - B.x, fz = A.z - B.z; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l; route.at(s, A); this.fx = fx; this.fz = fz; return o.set(A.x - fz * w, A.y, A.z + fx * w); }
  _spring(p, v, x, y, z, om, dt) { const k = om * om, c = 2 * om; v.x += (k * (x - p.x) - c * v.x) * dt; v.y += (k * (y - p.y) - c * v.y) * dt; v.z += (k * (z - p.z) - c * v.z) * dt; p.addScaledVector(v, dt); }
  _room(s, len, side) { return this.track ? this.track.room(s, len, side) : 6; }
  // is there open sky over the way of a high camera?
  _open(s, len) { const T = this.track && this.track.trees; if (!T) return true; let n = 0; for (let d = -9; d <= len; d += 7) { this.route.at(s + d, this.A); const a = this.A; T.each(a.x - 6, a.z - 6, a.x + 6, a.z + 6, (x, z, H) => { if (H > 4.5) n++; }); if (n > 0) return false; } return true; }
  _fits(name, s, v, side, secs) { const V = VIEWS[name], len = Math.min(110, v * secs + 6); if (AHEAD[this.view] && name === 'quarter' && this._room(s - 6, Math.min(110, v * 14 + 12), side) < 1.3) return false; return (!V.room || this._room(s + Math.min(0, V.u) - 2, len + Math.abs(V.u), side) >= V.room) && (!V.open || this._open(s, len)); }
  _go(name, side, quick = 1) { const V = VIEWS[name]; for (const k of KEYS) this.from[k] = this.at[k]; this.to = { ...V, w: V.w * side }; this.view = name; this.side = side; this.T = Math.max(LEAST * quick, away(this.from, this.to) / PACE * quick) * (this.calm ? 1.5 : 1); this.t = 0; this.rest = (8 + this.rnd() * 5) * (this.calm ? 2 : 1); }
  start(s, v) {
    if (this.track) this.track.at(s - BACK, true); this.on = true; this.side = this._room(s, 40, 1) >= this._room(s, 40, -1) ? 1 : -1; const n = !this.calm && this._fits('quarter', s, v, this.side, 9) ? 'quarter' : 'behind', V = VIEWS[n]; for (const k of KEYS) this.at[k] = V[k]; this.at.w *= this.side; this.view = n; this.to = { ...this.at }; this.from = { ...this.at }; this.T = this.t = 1; this.rest = 6; this.lim = 9; this.fresh = true; this.was = ''; this.ahead = 0; this.tired = false;
  }
  // where to next
  _next(s, v) {
    const V = VIEWS[this.view], L = []; let sum = 0;
    for (const n in V.next) for (const side of [this.side, -this.side]) {
      if (side !== this.side && !((this.view === 'behind' || this.view === 'high') && n === 'quarter') && !(this.view === 'front' && n === 'face')) continue;   // it changes sides only straight behind or straight ahead
      if (this.calm && AHEAD[n]) continue; if (this.ahead > LONG && (n === 'front' || n === 'face')) continue; if (!this._fits(n, s, v, side, 15)) continue; const k = V.next[n] * (n === this.was ? 0.3 : 1) * (side === this.side ? 1 : 0.6); L.push([n, side, k]); sum += k;
    }
    let r = this.rnd() * sum; for (const [n, side, k] of L) { r -= k; if (r <= 0) { this.was = this.view; this._go(n, side); return; } } this.rest = 2; if (this.ahead > LONG + 8) this.tired = true;   // no way back past the rider here: the picture goes dark for a moment (camera.js) and starts again from behind
  }
  /** once a frame. rp: where the rider is; s, v: metres along the ride and speed; aspect: of the picture */
  update(dt, rp, s, v, aspect) {
    if (!this.on) this.start(s, v); else if (this.track) this.track.at(s - BACK); this.clock += dt; const at = this.at, { hf } = this;
    // on the way to the next view, or resting
    if (this.t < this.T) { this.t = Math.min(this.T, this.t + dt); const e = smoother(this.t / this.T); for (const k of KEYS) at[k] = this.from[k] + (this.to[k] - this.from[k]) * e; } else if ((this.rest -= dt) <= 0) this._next(s, v);
    const V = VIEWS[this.view]; this.ahead = AHEAD[this.view] ? this.ahead + dt : 0;
    if (V.room && this.t > this.T * 0.5 && dt > 0 && (this.look1 = (this.look1 || 0) - dt) < 0) { this.look1 = 0.5; if (this._room(s + at.u, Math.min(110, v * 6.5 + 4), this.side) < V.room * 0.75) { this.was = this.view; this._go(this.view === 'face' ? 'front' : 'behind', this.side, 0.8); } }   // the room ends soon: back over the line in good time
    // the rail: how far out it may be here and over the next seconds
    const sd = at.w < 0 ? -1 : 1; let lim = this._room(s + at.u - 1.5, Math.max(4, v * 2.2), sd) - 0.25; const want = Math.abs(at.w);
    if (this.cars && want > 1) for (const c of this.cars()) {   // a car that is about to pass where the camera is: make room for it, as a camera on a motorbike would
      if (!c.on) continue; this._beside(s, 0, this.t2); const dx = c.x - this.t2.x, dz = c.z - this.t2.z, a = dx * this.fx + dz * this.fz - at.u, l = (-dx * this.fz + dz * this.fx) * sd; if (l < 0 || Math.abs(a) > 60) continue;
      const rate = (Math.sin(c.yaw) * this.fx + Math.cos(c.yaw) * this.fz) * c.v - v, when = -a / (Math.abs(rate) < 0.5 ? 0.5 * Math.sign(rate || 1) : rate), half = (c.half || 0.9) + 0.75; if ((when > -0.6 && when < 3.2) || Math.abs(a) < 6) { if (want > l - half && want < l + half) lim = Math.min(lim, Math.max(0.3, l - half)); }
    }
    lim = Math.max(0, lim); this.lim = this.fresh ? lim : this.lim + (Math.min(lim, 9) - this.lim) * ease(dt, lim < this.lim ? 0.55 : 2.4);
    const drift = this.calm ? 0 : 1, w = sd * Math.min(want + drift * 0.18 * Math.sin(this.clock * 0.13 + 1), this.lim), u = at.u + drift * 0.35 * Math.sin(this.clock * 0.17);
    // the rider, without the bumps and the quick moves to the side
    const rise = (this.route.groundY(s + 3) - this.route.groundY(s - 3)) / 6 * v;   // on a hill the camera climbs along with the ride and does not hang behind (or over the rider's head on the way down)
    this._beside(s, 0, this.t2); const off = -(rp.x - this.t2.x) * this.fz + (rp.z - this.t2.z) * this.fx; if (this.fresh) { this.off = off; this.offV = 0; this.y = rp.y; this.yV = rise; }
    { const o = 1.6, n = Math.max(1, Math.ceil(dt / 0.05)), d = dt / n; for (let i = 0; i < n; i++) { this.offV += (o * o * (off - this.off) - 2 * o * this.offV) * d; this.off += this.offV * d; this.yV += (4 * (rp.y - this.y) - 4 * (this.yV - rise)) * d; this.y += this.yV * d; } if (Math.abs(this.y - rp.y) > 1.2) this.y = rp.y + 1.2 * Math.sign(this.y - rp.y); }
    const ax = this.t2.x - this.fz * this.off, az = this.t2.z + this.fx * this.off, ay = this.y;
    // where the camera is to be: beside the line, over the ground there and a little further on
    const c = this._beside(s + u, this.off + w, this.t2), cx = c.x, cz = c.z; let y = ay * 0.6 + (c.y + (ay - this.route.groundY(s))) * 0.4 + at.h; for (const d of [0, v * 0.6, v * 1.3]) { this._beside(s + u + d, this.off + w, this.t2); y = Math.max(y, hf.sample(this.t2.x, this.t2.z) + 0.6); }
    // the picture at the rider: metres from top to bottom, and how far ahead of the rider it may look before the wheels leave it at the side (a phone held upright is narrow)
    const across = Math.abs(w) / Math.max(0.5, Math.hypot(u, w)), tall = Math.max(at.tall, (1.75 + 1.05 * across * across) / aspect), ahead = Math.min(at.ahead, Math.max(0, tall * aspect / 2 - 0.9 * across - 0.35) / Math.max(0.2, across));
    this._beside(s + ahead, this.off, this.t2); const lx = this.t2.x, lz = this.t2.z, ly = ay + at.ty + 0.35 * (this.route.groundY(s + ahead) - this.route.groundY(s));
    if (this.fresh) { this.rel.set(cx - ax, y - ay, cz - az); this.relV.set(0, 0, 0); this.aim.set(lx - ax, ly - ay, lz - az); this.aimV.set(0, 0, 0); }
    { const n = Math.max(1, Math.ceil(dt / 0.04)), d = dt / n; for (let i = 0; i < n; i++) { this._spring(this.rel, this.relV, cx - ax, y - ay, cz - az, 2.6, d); this._spring(this.aim, this.aimV, lx - ax, ly - ay, lz - az, 3.0, d); } }
    const p = this.pos.set(ax + this.rel.x, ay + this.rel.y, az + this.rel.z); this.look.set(ax + this.aim.x, ay + this.aim.y, az + this.aim.z);
    const g = hf.sample(p.x, p.z) + 0.4; if (p.y < g) p.y = g; const b = this.bi && this.bi.find(p.x, p.z); if (b && p.y < b.b + b.h + 0.8) p.y = b.b + b.h + 0.8;
    // the lens: the rider stays about the same size, however far away the camera has to be
    const D = Math.hypot(p.x - ax, p.y - ay - 1, p.z - az), fov = Math.min(74, Math.max(26, 2 * Math.atan(tall / 2 / Math.max(1.5, D)) * 180 / Math.PI)); this.fov = this.fresh ? fov : this.fov + (fov - this.fov) * ease(dt, 0.8); this.across = across; this.fresh = false;
  }
}
export { VIEWS };
