// A level without a trainer: nobody turns the pedals, so your rider does it on their own, as on the other rides. It is for looking round: everything along the road
// happens as it would for somebody who rides well, but there are no stars for it and nothing is written down.
export class Alone {
  constructor() { this.reset(); }
  reset(w = 0) { this.w = w; }
  /** dt: seconds; line: the watts of the tenth rider; doing: what is going on along the road (race/moments.js), or null; left: metres to the line. -> the watts of this moment */
  step(dt, line, doing, left) {
    const k = doing && doing.kind, to = k === 'wake' ? doing.need * 1.06 : k === 'crane' ? doing.need * 1.02 : k === 'steady' ? line * 1.04 : left < 400 ? line * 1.3 : line * 1.1;
    this.w += (to - this.w) * (1 - Math.exp(-dt / 1.6)); return this.w;
  }
}
