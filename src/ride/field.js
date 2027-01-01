// The other riders of a ride: where each of them is, how fast they go and which side they keep to. They are made up (club.js), each with a strength
// of their own, and ride by the same physics as you do. Everybody sets off when you do and rides on when you stop; only a pause holds them.
// They make room for you: your own speed and your own line are never touched by any of them.
// Nothing in here draws anything: fieldview.js does.
import { Physics } from './route.js';
import { CLUB } from './club.js';

export const BIKE_KG = 9, STEP = 2, MARK = 20;            // metres between the places of the tables; and between the places where everybody's time is noted (the gaps in seconds come from that)
const NEAR = 90;                                          // within this many metres of you they watch each other (further off nobody can see whether they do)
const YOU_WIDE = 0.92, WIDE = 0.74, LONG = 2.1;           // how far to the side of you, and of each other, the middle of a bike has to be to go past, and how long a bike with its rider is
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (dt, time) => 1 - Math.exp(-dt / time);
export const dice = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/** What the riders need to know of a line, every STEP metres: how steep it is, how fast its bends can be taken, which way they go, and how much
 *  room there is beside it. room: { left, right } (room.js), or a number of metres for both */
export class Lane {
  constructor(line, room = 1.3) {
    const n = this.n = Math.max(2, Math.floor(line.length / STEP) + 1), a = () => new Float32Array(n), still = { set() { return this; } };
    this.line = line; this.lead = line.lead || 0; this.lap = line.lap; this.closed = line.closed; this.length = line.length; this.g = a(); this.vm = a(); this.k = a();
    // (walked along from the start, or each place would be looked for from the beginning)
    line._seg = 0; for (let i = 0; i < n; i++) { const s = Math.min(i * STEP, line.length - 1e-3); line.at(s, still, true); this.g[i] = line.gradient(s) + (line.drag ? line.drag(s) : 0); this.vm[i] = line.vmax(s); this.k[i] = line.bend(s); } line._seg = 0;
    const next = (i) => (i + 1 < n ? i + 1 : this.closed ? Math.ceil(this.lead / STEP) % n : n - 1);
    // the least there is over the next 24 m: nobody goes to a side that is about to end
    const least = (v) => { const o = a(); for (let i = 0; i < n; i++) { let m = Infinity, j = i; for (let k = 0; k < 24 / STEP; k++) { m = Math.min(m, typeof v === 'number' ? v : v[Math.min(j, v.length - 1)]); j = next(j); } o[i] = m; } return o; };
    this.left = least(typeof room === 'number' ? room : room.left); this.right = least(typeof room === 'number' ? room : room.right); this.road = !!room.road; this.race = !!room.race;
  }
  /** the place in the tables of s metres along the line */
  i(s) { return Math.min(this.n - 1, Math.floor(this.line.wrapS(s) / STEP)); }
}

/** how hard somebody pushes on a slope and at a speed, as a share of what they usually do: more uphill, less downhill, nothing once the bike runs faster than the legs */
export function effort(grade, v) { return (1 + 0.28 * clamp(grade / 0.06, 0, 1)) * (1 - 0.94 * clamp((-grade - 0.01) / 0.06, 0, 1)) * clamp((15.5 - v) / 1.5, 0, 1); }

const bodyOf = (who, crr) => { const p = new Physics(); p.m = who.kg + BIKE_KG; p.CdA = who.cda; p.Crr = crr; p.P = 0; p.v = 0; p.h = 1 / 40; return p; };

/** the seconds one lap takes, already rolling when it begins. body: a Physics; push(grade, speed): the watts at every moment */
export function lapTime(lane, body, push) {
  const p = body, from = lane.lead, dt = 0.2; let s = Math.max(from, from + lane.lap - 400), d = s - from - lane.lap, t = 0; p.v = 5; p.P = push(0, 5);
  for (let n = 0; n < 60000; n++) {
    const i = lane.i(s), g = lane.g[i]; p.P += (push(g, p.v) - p.P) * ease(dt, 1.6); p.step(dt, g); if (p.v > lane.vm[i]) p.v = lane.vm[i];
    const m = p.v * dt; if (d < 0 && d + m >= 0) t = d / p.v; if (d + m >= lane.lap) return t + (lane.lap - d) / p.v; t += dt; d += m; s = lane.line.wrapS(s + m);
  }
  return Infinity;
}
/** the seconds somebody needs for one lap at their best: 3 % above their usual power */
export const bestLap = (lane, who, crr) => lapTime(lane, bodyOf(who, crr), (g, v) => who.w * 1.03 * effort(g, v));
/** the steady watts that bring `body` round in that many seconds (in steps of 5), or null when 700 are not enough */
export function wattsFor(lane, body, time) {
  let lo = 30, hi = 700; if (lapTime(lane, body, () => hi) > time) return null;
  while (hi - lo > 2) { const m = (lo + hi) / 2; if (lapTime(lane, body, () => m) > time) lo = m; else hi = m; } return Math.ceil(hi / 5) * 5;
}

export class Field {
  /** there, back: the Lanes of the ride both ways (back: a function that makes it the first time somebody turns round, or null); crr: the surface */
  constructor({ there, back = null, who = CLUB, crr = 0.004 }) {
    this.lanes = [there, null]; this._back = back; this.crr = crr; this.on = true; this.t = 0; this.going = false; this.turned = false; this.mine = []; this.dist = 0; this._near = []; this._who = []; this._gap = [];
    this.you = { you: true, rel: 0, o: 0, to: 0, v: 0, id: -1 };
    this.riders = who.map((w, n) => ({ n, who: w, body: bodyOf(w, crr), d: 0, s: 0, i: 0, rel: 0, off: true, o: 0, ov: 0, to: 0, side: 0, form: 1, wave: [0, 0, 60, 200], tired: 0.05, cap: Infinity, push: 0, show: 0, thin: 0, marks: [], slow: Infinity, least: -Infinity, hit: false, cars: [] }));
  }
  /** the line of a way round: 0 there, 1 back; null when it cannot be ridden that way */
  way(k) { return this.lanes[k] || (this.lanes[k] = typeof this._back === 'function' ? this._back() : this._back) || null; }
  get lane() { return this.way(this.turned ? 1 : 0) || this.lanes[0]; }

  /** Lined up for the start: two rows, left and right of you, the strong and the weak mixed, some in front of you and some behind. A ride that begins somewhere (it has a start section, or an end) has nothing behind its start: there they all stand in front.
   *  seed: another day, another order and other legs. columns: a race: everybody in rows in front of you, in these places across the road (metres to the left of the line) */
  lineUp(seed = 1, turned = false, columns = null) {
    const rnd = dice(seed), R = [...this.riders]; this.turned = turned; this.t = 0; this.going = false; this.dist = 0; this.mine = [0]; for (let i = R.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [R[i], R[j]] = [R[j], R[i]]; }
    const lane = this.lane, ahead = lane.closed && !lane.lead ? Math.ceil(R.length / 2) : R.length;
    R.forEach((r, j) => {
      const front = j < ahead, k = front ? j : j - ahead, side = k & 1 ? -1 : 1, wide = 0.95 + 0.1 * rnd();
      r.d = (front ? 1 : -1) * (1.35 + 2.7 * Math.floor(k / 2) + 0.7 * (rnd() - 0.5)); r.side = rnd(); if (columns) r.d = 1.2 + 2.5 * Math.floor(j / columns.length) + 0.5 * rnd(); r.form = 1 + 0.045 * (rnd() + rnd() + rnd() - 1.5) / 0.75; r.wave = [rnd() * 6.28, rnd() * 6.28, 40 + 50 * rnd(), 150 + 150 * rnd()]; r.tired = 0.02 + 0.08 * rnd();
      r.body.v = 0; r.body.P = 0; r.ov = 0; r.cap = Infinity; r.push = 0; r.thin = 0; r.show = 1; r.marks.length = 0; r.seen = 0; r.o = r.to = columns ? columns[j % columns.length] + 0.16 * (rnd() - 0.5) : side * wide;
    });
    this._place({ s: 0, dist: 0 }); if (!columns) for (const r of this.riders) r.o = r.to = clamp(r.o, -Math.max(0.95, lane.right[r.i]), Math.max(0.9, lane.left[r.i])); return this;
  }

  /** a race: they go when the lights say so, whether you do or not */
  go() { if (this.going) return; this.going = true; for (const r of this.riders) r.body.v = 0.5; }

  /** One moment of the ride, dt seconds long. me: { s, dist, v, off, to, turned, busy }: where you are along the line and how far you have come, your speed, how far left of the
   *  line you ride and are about to ride (round a car), whether you ride the other way round, and whether you are just turning */
  step(dt, me) {
    if (!(dt > 0)) { this._place(me); return; }
    if (!this.going) { if (!(me.v > 0)) { this._place(me); return; } this.going = true; for (const r of this.riders) r.body.v = Math.min(2.5, me.v); }
    if (me.turned !== this.turned) { this.turned = me.turned; this._place(me); this._settle(me); }
    const before = this.t, lane = this.lane; this.t += dt; this._note(this.mine, this.dist, me.dist, before, this.t); this.dist = me.dist;
    for (const r of this.riders) {
      const d0 = r.d; for (let left = dt; left > 1e-6;) { const h = Math.min(left, 0.25); left -= h; this._ride(r, h, before + dt - left, lane); } this._note(r.marks, d0, r.d, before, this.t);
      r.show += ((me.busy ? 0 : 1) - r.show) * ease(dt, me.busy ? 0.25 : 0.5); if (r.show < 0.02 && me.busy) r.show = 0; else if (r.show > 0.98) r.show = 1;
    }
    this._place(me); for (let left = Math.min(dt, 1); left > 1e-6 && !me.busy;) { const h = Math.min(left, 0.1); left -= h; this._sides(h, me); }
  }
  _ride(r, dt, t, lane) {
    const b = r.body, i = lane.i(r.s), g = lane.g[i], w = r.wave;
    // the power of this moment: the day's form, the hill, a start that is a bit too fast, better and worse minutes, and legs that tire
    const wish = r.who.w * r.form * effort(g, b.v) * (1 + 0.25 * clamp((60 - t) / 40, 0, 1)) * (1 + 0.03 * Math.sin(w[0] + t * 6.283 / w[2]) + 0.03 * Math.sin(w[1] + t * 6.283 / w[3])) * (1 - Math.min(0.25, r.tired * t / 3600)) * (r.who.style ? this._style(r.who.style, r.d / lane.length, g, lane.length - r.d) : 1);
    b.P += (wish - b.P) * ease(dt, 1.6); const v0 = b.v; b.step(dt, g); if (b.v > lane.vm[i]) b.v = lane.vm[i]; if (b.v > r.cap) b.v = Math.max(r.cap, Math.min(b.v, v0 - 4 * dt), 0); else if (b.v < r.push) b.v = Math.min(r.push, v0 + 3 * dt);
    const m = b.v * dt; r.d += m; r.s = lane.line.wrapS(r.s + m);
  }
  // how somebody likes to race: [a fast start (+) or a fast end (-), strong uphill, a sprint for the line], each as a share of their power. u: how much of the way is done, left: metres to go
  _style([early, climb, kick], u, g, left) { return (1 + early * (1 - 2 * clamp(u, 0, 1))) * (1 + climb * clamp((g - 0.015) / 0.04, 0, 1)) * (1 + kick * clamp((320 - left) / 80, 0, 1)) * (left < 0 ? 0.35 : 1); }
  // the times at which somebody came past every MARK metres
  _note(marks, d0, d1, t0, t1) { for (let k = Math.max(0, Math.floor(d0 / MARK) + 1); k * MARK <= d1; k++) marks[k] = t0 + (t1 - t0) * (k * MARK - d0) / Math.max(1e-6, d1 - d0); }
  _when(marks, d, now) {
    if (d >= now) return this.t; const f = d / MARK, k = Math.floor(f), a = marks[k] ?? 0, b = marks[k + 1]; if (k < 0) return 0;
    return b == null ? a + (this.t - a) * (d - k * MARK) / Math.max(1e-3, now - k * MARK) : a + (b - a) * (f - k);
  }
  /** how many seconds somebody is ahead of you (+) or behind you (-): how long ago they were where you are now, or you where they are */
  gap(r) { return r.d > this.dist ? this.t - this._when(r.marks, this.dist, r.d) : -(this.t - this._when(this.mine, r.d, this.dist)); }
  /** your place: 1 = in front of everybody */
  get place() { let n = 1; for (const r of this.riders) if (r.d > this.dist) n++; return n; }

  // Where each of them is on the line as it is ridden now, and how far ahead of you on the road. On a loop that is the shorter way round: somebody who is
  // almost a lap ahead is just behind you
  _place(me) {
    const { lead, lap, closed, length, line } = this.lane;
    for (const r of this.riders) {
      let gap = r.d - me.dist, off = false; if (closed && (!lead || (r.d >= lead && me.dist >= lead))) gap -= lap * Math.round(gap / lap);
      let s = me.s + gap; if (!closed) off = s < 0 || s > length; else if (lead) { if (s < 0) off = true; else if (s < lead && r.d >= lead) s += lap; }
      r.rel = gap; r.off = off; r.s = off ? Math.max(0, r.d) : line.wrapS(s); r.i = this.lane.i(r.s);
    }
    const y = this.you; y.o = me.off || 0; y.to = me.to ?? y.o; y.v = me.v || 0; y.rel = 0;
  }
  // where somebody likes to ride when they are alone: on a road nearer to the kerb than you, so that you can go past on the right as you should; on a trail anywhere
  _likes(r) { const l = this.lane, L = l.left[r.i]; return l.race ? L - (L + l.right[r.i]) * (0.05 + 0.9 * r.side) : l.road ? Math.min(L, 0.1 + r.side * 0.95) : clamp((r.side * 2 - 1) * 0.6, -l.right[r.i], L); }
  // laid out afresh (you have just turned round): nobody where you are
  _settle(me) { for (const r of this.riders) { let o = this._likes(r); if (Math.abs(r.rel) < 5 && Math.abs(o - (me.off || 0)) < YOU_WIDE) o = (me.off || 0) + (r.n & 1 ? -1 : 1) * 0.98; r.o = r.to = o; r.ov = 0; r.cap = Infinity; r.push = r.thin = 0; } }

  // Who goes past whom on which side. From the front to the back everybody looks for the place that suits them best among all that are free: free of whoever they
  // will have caught within a few seconds, of whoever is next to them, and always of you. Who finds none stays behind
  _sides(dt, me) {
    const near = this._near, U = this.you, lane = this.lane; near.length = 0;
    for (const r of this.riders) { r.cap = Infinity; r.push = 0; if (!r.off && Math.abs(r.rel) < NEAR) near.push(r); else { r.thin = 0; r.to = this._likes(r); this._steer(r, dt, 0.5); } }
    near.push(U); near.sort((a, b) => b.rel - a.rel); const from = Math.min(U.o, U.to) - YOU_WIDE, upto = Math.max(U.o, U.to) + YOU_WIDE;   // the part of the road that you take up, or are about to
    for (let i = 0; i < near.length; i++) {
      const r = near[i]; if (r === U) continue; const v = r.body.v, who = this._who, gaps = this._gap; let n = 0, hurry = false;
      for (let j = i - 1; j >= 0; j--) { const a = near[j], g = a.rel - r.rel; if (g > 40) break; const av = a === U ? U.v : a.body.v; if (g < 3.4 + Math.max(0, v - av) * (a === U ? 3 : 2.5)) { who[n] = a; gaps[n++] = g; } }
      for (let j = i + 1; j < near.length; j++) { const a = near[j], g = a.rel - r.rel; if (g < -40) break; const av = a === U ? U.v : a.body.v; if (-g < 2.4 + Math.max(0, av - v) * (a === U ? 3.2 : 1)) { who[n] = a; gaps[n++] = g; if (a === U) hurry = av - v > 1.5; } }
      const L = Math.max(0.2, lane.left[r.i]), beside = Math.abs(r.rel) < LONG + 1.4, R = Math.min(Math.max(0.2, lane.right[r.i]), beside ? Infinity : Math.max(-L + 0.1, -r.least)), like = this._likes(r), soon = LONG + 2.2 * Math.abs(U.v - v); let best = r.to, least = Infinity;   // (least: how far to the right they may go while a car is coming. Those who are next to you already stay there: the driver makes room)
      for (let c = -R, end = L + 0.3; ; c = Math.min(end, c + 0.1)) {                                                          // (to let you past they go right up to the kerb)
        let cost = 0.45 * Math.abs(c - like) + 0.8 * Math.abs(c - r.to) + 8 * Math.max(0, c - L) + (beside && c < r.least ? 20 + 30 * (r.least - c) : 0); const mine = Math.min(Math.abs(c - U.o), Math.abs(c - U.to));
        if (mine < YOU_WIDE && r.rel > 0 && r.rel < 30 && U.v > v - 0.7) cost += 0.6 + 1.6 * (YOU_WIDE - mine);                  // the road in front of you is left free, if there is anywhere else to go
        for (let k = 0; k < n; k++) {
          const a = who[k], g = gaps[k], you = a === U, need = you ? YOU_WIDE : WIDE, free = Math.min(Math.abs(c - a.o), Math.abs(c - a.to)), level = Math.abs(g) < LONG;
          if (free < need) cost += (you ? 150 * (need - free) / need + (free < 0.7 ? 50 : 0) : g > -LONG ? 12 + 40 * (need - free) / need : 2 + 6 * (need - free) / need) * (level ? 1.6 : 1);
          if ((level || (you && Math.abs(g) < soon)) && (r.o - a.o) * (c - a.o) < 0) cost += 90;                                // nobody goes through somebody next to them, or across in front of you when you are about to come past
          if (you) { if (g < 0 ? c < a.o : c > a.o) cost += 0.8; } else if (g > 0 && c > a.o) cost += 0.25;                    // you go past on their right, they go past on yours
        }
        for (const a of r.cars) { const free = Math.abs(c - a.o); if (free < a.wide) cost += 26 + 60 * (a.wide - free) / a.wide; if (Math.abs(a.rel) < a.long + 0.6 && (r.o - a.o) * (c - a.o) < 0) cost += 90; }      // a car in front of them: past it if there is room, on the side they are on
        if (cost < least - 1e-6) { least = cost; best = c; } if (c >= end) break;
      }
      r.to = best;
      for (let k = 0; k < n; k++) { const a = who[k], g = gaps[k]; if (g > 0 && g < 16 && Math.abs(r.o - a.o) < (a === U ? 0.7 : 0.62)) r.cap = Math.min(r.cap, Math.max(0, (a === U ? U.v : a.body.v) + (g - LONG - 0.4) * 0.8)); }
      for (const a of r.cars) if (a.rel > 0 && Math.abs(r.o - a.o) < a.wide - 0.12) r.cap = Math.min(r.cap, Math.max(0, a.v + (a.rel - a.long - 0.7) * 0.8)); r.cap = Math.min(r.cap, r.slow);
      // (r.hit: somebody is in a car after all, see others.js)
      // you come over to their side while they are next to you: whoever is behind you brakes, whoever is ahead of you gets a move on. And if that was too late you see right through them
      if (r.o > from && r.o < upto && Math.abs(r.rel) < LONG + 0.6 && U.to !== U.o) { hurry = true; if (r.rel < 0.3) r.cap = Math.min(r.cap, Math.max(0, U.v - 3)); else r.push = U.v + 2.5; }
      const hit = r.hit || (Math.abs(r.rel) < 2.1 && Math.abs(r.o - U.o) < 0.64); r.thin += ((hit ? 1 : 0) - r.thin) * ease(dt, hit ? 0.05 : 0.4); if (r.thin < 0.01) r.thin = 0;
      this._steer(r, dt, hurry ? 1.15 : 0.75);
    }
  }
  // to the side as a rider does it: easing into it and out of it, and never faster than the bike can be steered
  _steer(r, dt, most) {
    const w = 2.4, a = clamp(w * w * (r.to - r.o) - 2 * w * r.ov, -1.8, 1.8), top = Math.min(most, 0.35 * r.body.v + 0.3); r.ov = clamp(r.ov + a * dt, -top, top); r.o += r.ov * dt;
  }
}
