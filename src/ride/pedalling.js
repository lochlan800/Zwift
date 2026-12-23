// How a rider's legs go round, as you see it from outside: the rhythm they pick for a speed and a hill, winding up, easing off,
// freewheeling with the pedals level and getting out of the saddle. It only moves the figure: the speed always comes from the
// physics or from your trainer.
// Crank angles are radians, 0 = that pedal at the top, a quarter turn = that pedal in front, pushing down.
const TAU = Math.PI * 2;
const SOFT = 18, LAND = 2;                 // how firmly the legs ease off (radians / s2), and below which rate (radians / s) they glide to a stop
const share = (x) => Math.min(1, Math.max(0, x)), ease = (dt, time) => 1 - Math.exp(-dt / time);

/** 0 on the flat .. 1 on a slope of 10 % or more */
export const hillness = (grade) => share(((grade || 0) - 0.02) / 0.08);

/** turns a minute for a speed (m/s) and a slope: around 80 when rolling along, slower on a hill, never more than the lowest gear gives */
export function easyCadence(v, grade = 0) {
  const h = hillness(grade);
  return Math.min(98, 62 + 2.6 * v - 12 * h, (Math.max(0, v) * 60) / (3 - 0.7 * h));
}

// One turn of one leg. The sizes are what measured riders do in the saddle: the ankle works through a bit less than 30 degrees, the knee comes in a
// little as it pushes and swings out as it comes up, so from in front it draws a narrow loop instead of going up and down in a slot.
/** how far the toes point down: the heel sinks as the push starts, the toes drop through the bottom and stay down while the foot comes up behind */
export const footAngle = (a) => 0.368 + 0.225 * Math.cos(a - 4.974) + 0.029 * Math.cos(2 * a + 0.464);
/** the same when freewheeling: the front foot nearly flat, the back one with its toes down */
export const restingFoot = (a) => 0.23 - 0.15 * Math.sin(a);
/** how far the knee stands out from the straight line between hip and ankle (metres) */
export const kneeOut = (a) => 0.006 + 0.016 * Math.cos(a - 4.9);
/** how far the toes point outwards: feet are never quite parallel */
export const toeOut = (a) => 0.06 + 0.02 * Math.cos(a - 4.9);

/** The cranks and the state of the rider on them. step() once a frame, then read a (angle of the right crank), drive, hill and stand (0..1). */
export class Legs {
  constructor() { this.a = 1.05; this.rate = 0; this.drive = 0; this.hill = 0; this.stand = 0; this.rest = this.a; this.steep = 0; }

  /** rpm: the turns a minute asked for; 0 = freewheel (the pedals come to rest level); null = hold everything (paused) */
  step(dt, rpm, grade = 0) {
    if (rpm == null || !(dt > 0)) return;
    const want = (rpm / 60) * TAU, on = want > 0.3;
    if (on) { this.rest = null; this.rate += (want - this.rate) * ease(dt, want > this.rate ? 0.4 : 0.3); }
    else {
      // ease off over about half a second, to where the pedals are level next, whichever foot is in front there
      if (this.rest == null) this.rest = Math.PI * (0.5 + Math.ceil((this.a + Math.max(0.3, (this.rate * (this.rate + 2 * LAND)) / (2 * SOFT))) / Math.PI - 0.5));
      const left = this.rest - this.a;
      if (this.rate < 3) this.rate += (3 - this.rate) * ease(dt, 0.3);
      this.rate = Math.min(this.rate, Math.sqrt(2 * SOFT * left + LAND * LAND) - LAND, left / dt);
      if (left < 0.004) { this.a = this.rest; this.rate = 0; }
    }
    this.hill += (hillness(grade) - this.hill) * ease(dt, 1.2);
    // the push goes in at the front, so a turn is never quite even: hardly to be seen on the flat, clear when grinding up a hill
    const uneven = on ? (0.025 + 0.085 * this.hill) * share((13 - this.rate) / 6) : 0;
    this.a += this.rate * (1 + uneven * Math.cos(2 * (this.a - 1.75))) * dt;
    this.drive += ((on ? 1 : 0) - this.drive) * ease(dt, 0.35);
    // out of the saddle for a spell on a steep climb, then sitting again
    this.steep = grade > (this.steep > 0 ? 0.055 : 0.07) ? this.steep + dt : 0;
    const up = on && this.steep > 3 && (this.steep - 3) % 40 < 8;
    this.stand += ((up ? 1 : 0) - this.stand) * ease(dt, 0.45);
  }
}

/** Riding without a trainer: when would they stop pedalling? With the brakes on for a bend, or when the bike runs faster than the legs can turn. */
export class Freewheel {
  constructor() { this.on = false; this.since = 0; this.t = 0; }
  /** slowing: how hard the brakes hold the bike back (m/s2, 0 = not at all) */
  step(dt, v, slowing) {
    const why = slowing > 0.5 || v > (this.on ? 13.4 : 14.6);
    this.since += dt; this.t = why === this.on ? 0 : this.t + dt;
    if (this.t > (this.on ? 0.35 : 0.2) && (!this.on || this.since > 1.1)) { this.on = why; this.since = 0; this.t = 0; }
    return this.on;
  }
}

/** Some trainers send power but a rhythm that is always 0. After a few seconds of that the reading is no use, until a real one comes in. */
export class DeadRhythm {
  constructor() { this.dead = false; this.t = 0; }
  /** rpm: the reading (null = none sent); watts: the rider's power. -> true: do not go by the reading */
  step(dt, rpm, watts) {
    this.t = rpm === 0 && watts > 40 ? this.t + dt : 0;
    if (rpm !== 0) this.dead = false; else if (this.t > 2.5) this.dead = true;
    return this.dead;
  }
}
