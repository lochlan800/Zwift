// Riding a level without a trainer: you hold a button and the rider pushes, as long as there is breath left. Let go and it comes back. Push on the hills and in the
// stretches that count, rest on the way down: that is the whole art of it, as on a real bike.
const REST = 105, FULL = 320, SPENT = 70, LASTS = 26, BACK = 40, AGAIN = 0.5;      // watts at rest, pushing, and out of breath; seconds a full breath lasts, and takes to come back; how much of it has to be back before one can push again after it ran out
export class Push {
  constructor() { this.reset(); }
  reset() { this.air = 1; this.held = false; this.spent = false; this.w = 0; this.pushing = false; }
  /** dt seconds; slope: where the road goes down one gets one's breath back sooner. -> the watts of this moment */
  step(dt, slope = 0) {
    if (this.held && !this.spent && this.air > 0) { this.pushing = true; this.air -= dt / LASTS; if (this.air <= 0) { this.air = 0; this.spent = true; } }
    else { this.pushing = false; this.air = Math.min(1, this.air + dt / BACK * (slope < -0.02 ? 1.35 : 1)); if (this.spent && this.air >= AGAIN) this.spent = false; }
    this.w += ((this.pushing ? FULL : this.spent ? SPENT : REST) - this.w) * (1 - Math.exp(-dt / 0.7)); return this.w;
  }
}
