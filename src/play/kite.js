// Chocolate Kite, a game to play while riding: what comes along in the sky, how the kite flies, and what a catch is worth. Nothing is drawn in
// here (view.js) and it knows nothing of the page (play.js), so it can be tested on its own.
//
// The kite's height goes from 0 (just over the road) to 1 (right up). With a trainer it follows your watts, measured against your OWN easy pace
// from the first seconds of the game, so nobody gains anything from being stronger. Without a trainer you hold the screen to rise and let go to sink.

export const HAND = { secs: 90, gap: 0.44, reach: 0.14, ahead: 4.4, slope: 0.40, row: 0.055 }, LEGS = { secs: 180, gap: 0.9, reach: 0.13, ahead: 8, slope: 0.15, row: 0.055 };   // (tried out with made-up players, quick and slow, steady and new to it, on thirty skies)
export const kind = (legs) => (legs ? LEGS : HAND);
export const SQUARE = 0, GOLD = 1, CLOUD = 2, PIECES = 8, POINTS = 10, WHOLE = 50, WET = 1.6;
const CLOUDY = 0.10, MID = 0.44, clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// always the same numbers for the same seed: everyone who plays on one day flies through the same sky
export function dice(seed) { let a = (seed ^ 0x9e3779b9) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// everything that comes along, in order of time: { t seconds, h height, k kind }
export function sky(seed, legs) {
  const K = kind(legs), R = dice(seed * 2 + (legs ? 1 : 0)), G = K.gap, out = [], end = K.secs - 1.2, from = (a, b) => a + (b - a) * R();
  let t = legs ? 3.5 : 2.6, h = legs ? 0.4 : 0.3, was = '';
  const put = (dt, y, k = SQUARE) => { if (t + dt < end) out.push({ t: t + dt, h: clamp(y, 0.05, 0.95), k }); };
  const hard = () => 0.72 + 0.5 * (t / K.secs), go = (y) => { t += Math.abs(y - h) / (K.slope * 1.5) + G * (legs ? 1 : 1.3); h = y; };   // (time to get there)
  const parts = {
    // up and down like a wave, never steeper than the kite can follow
    wave() { const A = from(0.15, 0.32), P = 2 * Math.PI * A / (K.slope * hard()), mid = clamp(h, A + 0.07, 0.93 - A), up = mid > 0.55 ? -1 : 1, n = Math.round((legs ? from(1, 1.4) : from(1.4, 2.1)) * P / G); go(mid); for (let i = 0; i <= n; i++) { h = mid + up * A * Math.sin(2 * Math.PI * i * G / P); put(i * G, h); } t += (n + 1) * G; },
    // a long way up to something golden, or down to a rest
    ramp() { const to = h < 0.5 ? from(0.74, 0.92) : from(0.08, 0.26), n = Math.max(4, Math.round(Math.abs(to - h) / (K.slope * hard() * 0.85 * G))), a = h; for (let i = 0; i <= n; i++) put(i * G, a + (to - a) * i / n, i === n && to > a ? GOLD : SQUARE); h = to; t += (n + 1) * G; },
    // low, high, low: a hard bit and a rest
    steps() { let lo = from(0.12, 0.26), hi = from(0.62, 0.8), y = h < 0.45 ? hi : lo; const n = legs ? 5 : 4; for (let j = 0; j < 3; j++) { go(y); for (let i = 0; i < n; i++) put(i * G, y, j === 1 && i === n - 1 && y === hi ? GOLD : SQUARE); t += n * G; y = y === hi ? lo : hi; } },
    // a whole bar: two rows of four, to fly right through the middle of
    bar() { const y = clamp(h + from(-0.25, 0.25), 0.14, 0.84); go(y); for (let i = 0; i < 4; i++) { put(i * G * 0.62, y + K.row); put(i * G * 0.62, y - K.row); } t += 4 * G * 0.62 + G; },
    // a rain cloud in the way, with the chocolate leading round it
    cloud() { const up = h < 0.5 ? 1 : -1, A = 0.36, T = Math.PI * A / (K.slope * Math.min(1, hard()) * 1.15), n = Math.round(T / G), a = clamp(h, 0.12, 0.88); go(a); for (let i = 0; i <= n; i++) put(i * G, a + up * A * Math.sin(Math.PI * i / n), i === Math.round(n / 2) && t > K.secs * 0.45 ? GOLD : SQUARE); put(n * G / 2 + 0.001, a - up * 0.05, CLOUD); t += (n + 1) * G; h = a; },
  };
  parts.wave(); while (t < end - 7 * G) { const names = t < K.secs * 0.2 ? ['ramp', 'bar', 'steps'] : ['wave', 'ramp', 'steps', 'bar', 'cloud', 'cloud'], can = names.filter((n) => n !== was); was = can[Math.floor(R() * can.length)]; parts[was](); }
  if (end - t > 3 * G) { const n = Math.floor((end - t) / G) - 1; for (let i = 0; i <= n; i++) put(i * G, h, i >= n - 2 ? GOLD : SQUARE); }   // the last ones are golden
  return out.sort((a, b) => a.t - b.t);
}

// a height for these watts, and the watts for a height: your own easy pace is a little under the middle of the sky
const room = (base) => Math.max(base, 80);
export const heightFor = (w, base) => clamp(w >= base ? MID + (w - base) / (0.5 * room(base)) * (1 - MID) : MID - (base - w) / (0.45 * room(base)) * MID, 0, 1);
export const wattsFor = (h, base) => Math.max(0, h >= MID ? base + (h - MID) / (1 - MID) * 0.5 * room(base) : base - (MID - h) / MID * 0.45 * room(base));

export class Round {
  constructor({ seed, legs = false, base = 0 }) {
    this.seed = seed; this.legs = legs; this.base = base; this.K = kind(legs); this.items = sky(seed, legs); this.next = 0;
    this.t = 0; this.h = 0.12; this.v = 0; this.w = base * 0.8; this.wet = 0; this.over = false;
    this.score = 0; this.run = 0; this.longest = 0; this.caught = 0; this.golds = 0; this.missed = 0; this.showers = 0; this.news = [];
  }
  get times() { return Math.min(5, 1 + Math.floor(this.run / PIECES)); }   // every eight in a row without a miss: each catch counts more
  get bars() { return Math.floor(this.caught / PIECES); }
  get left() { return Math.max(0, this.K.secs - this.t); }
  _fly(d, input) {
    if (this.wet > 0) this.wet = Math.max(0, this.wet - d);
    if (this.legs) { this.w += ((input || 0) - this.w) * (1 - Math.exp(-d / 0.6)); const to = heightFor(this.w, this.base) - (this.wet > 0 ? 0.08 : 0), o = 2.6; this.v += (o * o * (to - this.h) - 2 * o * this.v) * d; } else this.v += ((input ? 0.92 : -0.72) - (this.wet > 0 ? 0.22 : 0) - this.v) * (1 - Math.exp(-d * 6.5));
    this.h += this.v * d; if (this.h < 0) { this.h = 0; if (this.v < 0) this.v = 0; } else if (this.h > 1) { this.h = 1; if (this.v > 0) this.v = 0; }
  }
  // once a picture. input: watts with a trainer, otherwise whether the screen is held. What happened is in .news (whoever reads it empties it)
  step(dt, input) {
    if (this.over) return; const n = Math.max(1, Math.ceil(dt / 0.02 - 1e-9)), d = dt / n;
    for (let i = 0; i < n; i++) { const h0 = this.h, t0 = this.t; this._fly(d, input); this.t += d; while (this.next < this.items.length && this.items[this.next].t <= this.t) { const o = this.items[this.next]; this._pass(o, this.next++, h0 + (this.h - h0) * clamp((o.t - t0) / d, 0, 1)); } }
    if (this.t >= this.K.secs) { this.over = true; this.news.push({ k: 'over' }); }
  }
  _pass(o, i, h) {
    const off = Math.abs(h - o.h);
    if (o.k === CLOUD) { if (off <= CLOUDY) { this.run = 0; this.wet = WET; this.showers++; o.hit = this.t; this.news.push({ k: 'wet', i }); } return; }
    if (off > this.K.reach) { const m = this.times; this.missed++; this.run = Math.max(0, (m - 2) * PIECES); o.lost = this.t; this.news.push({ k: 'miss', i, down: m > 1 }); return; }   // one miss costs one step, not everything
    this.run++; this.caught++; this.longest = Math.max(this.longest, this.run); o.got = this.t; const pts = (o.k === GOLD ? 5 : 1) * POINTS * this.times, whole = this.caught % PIECES === 0; if (o.k === GOLD) this.golds++; this.score += pts + (whole ? WHOLE : 0);
    this.news.push({ k: 'got', i, gold: o.k === GOLD, pts, piece: (this.caught - 1) % PIECES, whole, times: this.times });
  }
}

// the most anyone can have from this sky, and the stars for a score
export function most(seed, legs) { let run = 0, n = 0, sum = 0; for (const o of sky(seed, legs)) { if (o.k === CLOUD) continue; run++; n++; sum += (o.k === GOLD ? 5 : 1) * POINTS * Math.min(5, 1 + Math.floor(run / PIECES)) + (n % PIECES === 0 ? WHOLE : 0); } return sum; }
export const STARS = [0.18, 0.5, 0.8];
export const starsFor = (score, top) => STARS.filter((x) => score >= x * top).length;
