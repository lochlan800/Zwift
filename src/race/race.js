// The race of a level: nineteen riders, a start when the lights say so, your place from moment to moment, and the order in which everybody came in.
// The riders are honest: each of them has a time of their own for this road, worked out before the start from the watts of the line (levels.js) and your weight, and
// they ride for it whatever you do. They never wait for you and never speed up because you are close.
import { Physics } from '../ride/route.js';
import { STEP } from '../ride/field.js';
import { GOES, OF, ratio, starsFor } from './levels.js';

/** the seconds from a standing start to the end of the line, at steady watts. body: { kg (with the bike), cda, crr } */
export function soloTime(lane, { kg, cda = 0.32, crr = 0.004 }, watts) {
  const p = new Physics(); p.m = kg; p.CdA = cda; p.Crr = crr; p.h = 1 / 40; p.v = 0; p.minV = 0; p.P = watts; const dt = 0.25; let s = 0, t = 0;
  for (let n = 0; n < 60000; n++) { const i = Math.min(lane.n - 1, Math.floor(s / STEP)); p.step(dt, lane.g[i]); if (p.v > lane.vm[i]) p.v = lane.vm[i]; const m = p.v * dt; if (s + m >= lane.length) return t + (lane.length - s) / p.v; s += m; t += dt; }
  return Infinity;
}
// how long one of the riders takes from where they stand now, if nobody is in their way. note: their times along the way are written down too
function runOut(field, r, w, note = false) {
  const lane = field.lane, q = { ...r, who: { ...r.who, w }, body: Object.assign(Object.create(Object.getPrototypeOf(r.body)), r.body), cap: Infinity, push: 0 }; let t = field.t; if (!field.going) { q.body.v = 0.5; q.body.P = 0; }
  while (q.d < lane.length && t < 9000) { const d0 = q.d; t += 0.25; field._ride(q, 0.25, t, lane); if (note) field._note(r.marks, d0, q.d, t - 0.25, t); } return q.d < lane.length ? Infinity : t - (q.d - lane.length) / Math.max(0.5, q.body.v);
}
/** gives every rider the watts they need to come in after exactly so many seconds; times: one for each rider, in the order of the list */
export function setTimes(field, times) {
  field.riders.forEach((r, k) => { let w = r.who.w; for (let n = 0; n < 7; n++) { const t = runOut(field, r, w), q = t / times[k]; if (Math.abs(q - 1) < 4e-4) break; w = Math.min(900, Math.max(25, w * Math.min(1.9, Math.max(0.5, q ** 2.3)))); } r.who.w = w; });
}

const WAIT = 3.99;
export class Race {
  /** field: the riders (ride/field.js), the best of them last in the list; n: the number of the level */
  constructor({ field, n }) { this.field = field; this.n = n; this.phase = 'off'; this.t = 0; this.left = 0; this.place = OF; this.best = OF; this.woke = 0; this.goal = null; this.order = null; }
  /** everybody to the start. watts: the line of this level for you; body: you and your bike; columns: where the riders stand across the road */
  line({ watts, body, columns, seed = 1 }) {
    const F = this.field, lane = F.lanes[0]; F.lineUp(seed, false, columns); this.watts = watts; this.body = body;
    const at = (k) => soloTime(lane, body, watts * ratio(this.n, k)), N = F.riders.length, times = F.riders.map((_, i) => at(N - i)); setTimes(F, times);
    this.goal = { pass: at(GOES), three: at(3), first: at(1), wThree: Math.round(watts * ratio(this.n, 3)), wFirst: Math.round(watts * ratio(this.n, 1)) };
    this.phase = 'line'; this.t = 0; this.place = this.best = OF; this.woke = 0; this.order = null; return this;
  }
  /** you are ready. waits: for your first turn of the pedals */
  begin(waits) { this.phase = waits ? 'wait' : 'count'; this.left = WAIT; }
  get waiting() { return this.phase === 'line' || this.phase === 'wait' || this.phase === 'count'; }
  get racing() { return this.phase === 'go'; }
  get total() { return this.field.riders.length + 1; }
  get through() { return this.place <= GOES; }
  /** before the physics of a moment. -> true while everybody still has to stand still. tick(3 | 2 | 1 | 0): the lights */
  hold(dt, pedalling, tick) {
    if (this.phase === 'wait' && pedalling) { this.phase = 'count'; this.left = WAIT; }
    if (this.phase === 'count') { const a = Math.ceil(this.left); this.left -= dt; const b = Math.ceil(this.left); if (this.left <= 0) { this.phase = 'go'; this.field.go(); tick?.(0); } else if (b < a || this.left + dt >= WAIT) tick?.(Math.min(3, b)); }
    return this.waiting;
  }
  /** after everybody has moved */
  step(dt) { if (this.phase !== 'go') return; this.t += dt; this.place = this.field.place; if (this.place < this.best) this.best = this.place; }
  /** the seconds between you and the rider in this place among the others (1 the first): + they are ahead */
  gapTo(place) { const R = [...this.field.riders].sort((a, b) => b.d - a.d), r = R[place - 1]; return r ? { r, s: this.field.gap(r) } : null; }
  /** your time over a stretch against everybody who has ridden it already (once you are over the line: against everybody): { time, place, of } */
  stretch(s0, s1, time) { const F = this.field, all = this.phase === 'done'; let n = 1, of = 1; for (const r of F.riders) if (all || r.d >= s1) { of++; const d = all ? Infinity : r.d; if (F._when(r.marks, s1, d) - F._when(r.marks, s0, d) < time) n++; } return { time, place: n, of }; }
  /** you have crossed the line. Those behind you ride on to the end in no time, so that the whole list is there: [{ who (null: you), time }] */
  finish() {
    const F = this.field, L = F.lanes[0].length; this.phase = 'done'; this.place = F.place; const all = F.riders.map((r) => ({ who: r.who, time: r.d >= L ? F._when(r.marks, L, r.d) : Math.max(this.t + 0.1, runOut(F, r, r.who.w, true)) }));
    all.sort((a, b) => a.time - b.time); all.splice(this.place - 1, 0, { who: null, time: this.t }); this.order = all; return { place: this.place, time: this.t, stars: starsFor(this.place), passed: this.place <= GOES, order: all, woke: this.woke };
  }
}
