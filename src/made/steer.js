// The heart steers the road (sums only; tests/made.test.js).
//
// Every second or so a number comes from the strap or watch. From it comes how steep the road ahead is to be: a heart that is too slow gets a
// hill, one that is too fast gets a road that levels out or drops. A heart answers late (it needs half a minute to a minute to follow the legs),
// so what counts is not where it is but where it is going to be; and the slope that keeps it where it should be is learnt while riding, because
// that is a different one for everybody.

export const NEAR = 5;                                     // so many beats either side of the number is "perfect"
export const TARGET = [80, 190];                           // what can be asked for (beats per minute)
const LATE = 22, GAIN = 0.0011, LEARN = 0.0011 / 48;       // seconds looked ahead; slope per beat; slope per beat and second
const STEEP = 0.09, DROP = -0.05;                          // the steepest road up and down
const WARM = 60, WARM_TOP = 0.022, GROW = 200;             // the first minute is gentle, after that the hills may get higher bit by bit (s)
const GONE = 8;                                            // so long nothing may come from the strap before the road goes level (s)
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class Steer {
  constructor(target) { this.target = target; this.reset(); }
  reset() {
    this.t = 0; this.fast = this.slow = null; this.gone = 0; this.lost = false; this.base = 0.008; this.want = 0; this.word = 'wait'; this.since = 0; this.next = null; this.wait = 0;
    this.time = { perfect: 0, faster: 0, slower: 0, warm: 0, lost: 0 };   // how long each word stood there
  }
  /** beats a second it is rising (less than 0: falling) */
  get trend() { return this.fast == null ? 0 : (this.fast - this.slow) / 16; }
  /** the heart as it is, without the small jumps of the strap */
  get now() { return this.fast; }
  /** dt seconds later. hr: beats per minute, or null when nothing was heard; riding: false while the rider stands and waits. -> how steep the road ahead is to be */
  step(dt, hr, riding = true) {
    if (!(dt > 0)) return this.want;
    if (hr > 0) { if (this.fast == null || this.gone > GONE) this.fast = this.slow = hr; this.gone = 0; this.fast += (hr - this.fast) * (1 - Math.exp(-dt / 3)); this.slow += (hr - this.slow) * (1 - Math.exp(-dt / 19)); } else this.gone += dt;
    this.lost = this.fast == null ? this.gone > 2 : this.gone > GONE;
    if (riding) { this.t += dt; this._learn(dt); }
    this._say(dt, riding); return this.want;
  }
  _learn(dt) {
    let to = 0;
    if (!this.lost && this.fast != null) {
      const { trend } = this, e = this.target - (this.fast + clamp(trend * LATE, -15, 15)), over = this.fast - this.target;
      // (a heart that is on its way teaches nothing yet, and a cold one neither)
      if (this.t > 45 && !(e > 12 && trend > 0.10) && !(e < -12 && trend < -0.10)) this.base = clamp(this.base + LEARN * clamp(e, -12, 12) * dt, -0.02, 0.07);
      to = this.base + GAIN * clamp(e, -45, 45);
      if (over > 8) to = Math.min(to, 0.004 - (over - 8) * 0.004);   // much too fast: never uphill, whatever was learnt
      to = clamp(to, DROP, WARM_TOP + (STEEP - WARM_TOP) * clamp((this.t - WARM) / GROW, 0, 1));
    }
    this.want += clamp(to - this.want, -0.006 * dt, 0.003 * dt);
  }
  // the word for the rider. It changes only when it has been true for a moment, or it would flicker on the edge
  _say(dt, riding) {
    const d = this.fast == null ? 0 : this.fast - this.target, was = this.word, edge = was === 'perfect' ? NEAR + 1 : NEAR - 0.5;
    const now = this.lost ? 'lost' : this.fast == null || !riding ? 'wait' : Math.abs(d) <= edge ? 'perfect' : d > 0 ? 'slower' : this.t < WARM + 15 ? 'warm' : 'faster';
    if (now !== this.next) { this.next = now; this.wait = 0; } else this.wait += dt;
    if (now !== was && (this.wait >= 2.5 || was === 'wait' || now === 'wait' || now === 'lost')) { this.word = now; this.since = 0; } else this.since += dt;
    if (riding && this.time[this.word] != null) this.time[this.word] += dt;
  }
  /** what stands under the word: what the road is doing about it */
  get why() {
    const { word, trend, fast, target } = this, soon = fast == null ? 0 : fast + trend * 25;
    switch (word) {
      case 'faster': return trend > 0.08 && soon > target - NEAR ? 'Nearly there, keep going' : this.want > 0.025 ? 'A hill is growing to help you' : 'Push a little harder';
      case 'slower': return trend < -0.08 && soon < target + NEAR ? 'Nearly there, stay easy' : 'The road gets easier for you';
      case 'perfect': return 'Keep it just like this';
      case 'warm': return 'Pedal gently, the hills start soon';
      case 'lost': return 'Check your strap or watch. The road stays flat until it is back';
      default: return '';
    }
  }
}

/** A rider and a heart that are not there, to try the ride without a strap: the legs push harder up a hill, the heart follows them late.
 *  at: the watts at which this heart beats as fast as it is asked to */
export class Pretend {
  constructor(target, at = 200, rnd = Math.random) { this.target = target; this.at = at; this.rnd = rnd; this.hr = Math.min(92, target - 12); this.w = at * 0.6; this.mood = 0; this.to = 0; this.left = 40; }
  /** dt seconds later on a road this steep. watts: real ones, when a trainer is connected. -> beats per minute */
  step(dt, slope, watts = null) {
    if ((this.left -= dt) <= 0) { this.left = 70 + this.rnd() * 60; this.to = (this.rnd() * 2 - 1) * 0.22; } this.mood += (this.to - this.mood) * (1 - Math.exp(-dt / 12));   // (fresh for a while, then tired, as it goes)
    const push = watts == null ? clamp(this.at * (0.78 + this.mood + slope * 11), this.at * 0.3, this.at * 1.7) : watts; this.w = watts == null ? this.w + (push - this.w) * (1 - Math.exp(-dt / 4)) : watts;
    const rest = 68, goal = clamp(rest + (this.target - rest) * this.w / this.at, rest, this.target + 32); this.hr += (goal - this.hr) * (1 - Math.exp(-dt / (goal > this.hr ? 34 : 46))); return Math.round(this.hr);
  }
}
