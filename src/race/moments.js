// What there is to do along the road of a level, so that no minute is like the one before. A world says what comes where (its `moments`), this file runs it:
//   wake    a part of the world that is still asleep. It wakes up in front of you as fast as you push: hold the watts that are asked for and it stays ahead of you
//   crane   something flies on in front of you (every world has its own). Push for a few seconds, and it is yours: a tail wind for a while
//   sprint  a short stretch against the clock and everybody else's time; climb: the same up a hill
//   view    something worth looking at; rest: nothing at all to do, have a drink
//   last    the last kilometre; final: the gate is in sight
// Nothing in here draws or makes a sound: whoever owns it gets told what happens (say).
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
/** how fast a world wakes up, in parts of your own speed, when you push k times what is asked for: a little faster than you ride when you just do it */
export const wakes = (k) => clamp(1.12 + 2.6 * (k - 1), 0.05, 2.6);
const AHEAD = 34, GAP = 27, FAR = 46, WHILE = 28;            // metres that are awake in front of you when it begins; how far ahead the crane starts, where it has got away, and how long it can be bothered

export class Moments {
  /** list: [{ kind, s, to?, name, text, more }] in metres of the ride; need(more): the watts that are asked for, `more` times the line of the level; on: { start, step, end }(moment, …) */
  constructor(list, need, on = {}) { this.list = [...list].sort((a, b) => a.s - b.s).map((m, i) => ({ ...m, i, state: 0 })); this.need = need; this.on = on; this.reset(); }
  reset() { this.now = null; this.p = null; this.woke = 0; this.caught = 0; this.best = []; for (const m of this.list) { m.state = 0; m.front = m.s; m.done = false; } }
  /** a moment of the ride. me: { s, v, w (your watts), t (the clock of the race) } */
  step(dt, me) {
    this.p = this.p == null ? me.w : this.p + (me.w - this.p) * (1 - Math.exp(-dt / 1.6));
    for (const m of this.list) {
      if (m.state === 0 && me.s >= m.s) { m.state = 1; m.t0 = me.t; if (m.kind === 'wake') { m.need = this.need(m.more ?? 1.12); m.front = m.s + AHEAD; } if (m.kind === 'crane') { m.need = this.need(m.more ?? 1.3); m.gap = GAP; m.t = 0; } this.now = m; this.on.start?.(m); }
      if (m.state !== 1) continue;
      if (m.kind === 'wake') {
        if (m.front < m.to) { m.front = Math.min(m.to, m.front + me.v * wakes(this.p / m.need) * dt); if (m.front >= m.to) { m.done = true; this.woke++; this.on.woken?.(m); } }
        m.share = clamp((m.front - m.s) / (m.to - m.s), 0, 1); this.on.step?.(m); if (me.s >= m.to) this._end(m);
      } else if (m.kind === 'crane') {
        m.t += dt; m.gap -= clamp((this.p / m.need - 0.74) * 7, -1.6, 4.2) * dt; this.on.step?.(m); if (m.gap <= 1) { m.done = true; this.caught++; this._end(m); } else if (m.gap > FAR || m.t > WHILE) this._end(m);
      } else if (m.kind === 'sprint' || m.kind === 'climb') { this.on.step?.(m); if (me.s >= m.to) { m.time = me.t - m.t0; m.done = true; this._end(m); } } else this._end(m);
    }
  }
  _end(m) { m.state = 2; if (this.now === m) this.now = null; this.on.end?.(m); }
  get wakes() { return this.list.filter((m) => m.kind === 'wake').length; }
}
