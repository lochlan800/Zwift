// Device tiering + adaptive quality.
//
// The best a device can get: phones from the user agent, desktops from the GPU string (integrated GPUs Medium, discrete / Apple silicon High).
// What it does get is timed (fit.js): a chip that cannot manage that draws the light way (lite.js). The ?q= URL parameter overrides it all.
//
// Adaptive quality (AdaptiveQuality): when frames are slow, or when every now and then one comes too late (houses close by then go past in jerks,
// although the average is fine), it goes down a ladder of small steps (STEPS below), each taking away what is
// missed least for the time it saves: first the scene is drawn with fewer pixels (the picture on the screen keeps all of them: render/temporal.js puts them
// together from several frames) and the fine things far off go, then one picture effect after the other. A very slow device goes down several steps at once.
// There are two places on the ladder: one for how the picture is made (pixels and effects), one for the distances (how much there is to draw). They go down
// together. When several steps have not made the pictures come any sooner, the pixels are not what holds this device up and the picture gets them back; when
// shorter distances do not help either, it is something else and everything comes back. After a calm while one step up is tried, first for the picture, then
// for the distances, and that same step ever more seldom when it turns out too much. What a device can do is remembered for its next ride.

import { light } from './safestart.js';
import { chip, choose, goLight, wish } from './fit.js';

// Old versions stored a Graphics choice; the game is fully automatic now, so drop it and never read it.
try { localStorage.removeItem('hb.gfx'); } catch (e) { /* storage blocked */ }

export function detectTier() {
  const ua = navigator.userAgent || '';
  const touch = (navigator.maxTouchPoints || 0) > 0;
  const small = Math.min(screen.width, screen.height) < 900;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (touch && small);
  const params = new URLSearchParams(location.search);
  const q = params.get('q');
  let tier = mobile ? 'medium' : 'high';
  const cores = navigator.hardwareConcurrency || 4;
  const { gpu, soft } = chip(false);
  if (mobile && (cores <= 4 || (navigator.deviceMemory && navigator.deviceMemory <= 3))) tier = 'low';
  if (!mobile && gpu) {
    const igpu = /Intel|UHD|Iris|HD Graphics|Radeon\(TM\) Graphics|Radeon Graphics|Radeon Vega|Vega \d|Mali|Adreno/i.test(gpu)
      && !/\bArc\b|GeForce|NVIDIA|Radeon RX|Radeon Pro|RTX|GTX/i.test(gpu);
    if (igpu) tier = 'medium';
  }
  const fixed = !light && ['lite', 'low', 'medium', 'high'].includes(q); tier = light ? 'lite' : fixed ? q : choose(tier, { mobile });
  const lite = tier === 'lite'; if (lite) tier = 'low';   // the light way of drawing (render/lite.js)
  const T = {
    low: { tier: 'low', mobile, dprCap: 1.0, shadowMap: 1536, shadowFar: 130, treeNear: 130, grass: 0.45, lod: 0.7, smaa: false, fxaa: true, bloom: false, ao: 0, godrays: false, msaa: 0, grassRadius: 18, propRadius: 200 },
    medium: { tier: 'medium', mobile, dprCap: 1.5, shadowMap: 2048, shadowFar: 180, treeNear: 200, grass: 0.7, lod: 0.9, smaa: true, fxaa: false, bloom: true, ao: 6, godrays: false, msaa: 0, grassRadius: 26, propRadius: 300 },
    high: { tier: 'high', mobile, dprCap: 2.0, shadowMap: 2048, shadowFar: 260, treeNear: 300, grass: 1.0, lod: 1.25, smaa: true, fxaa: false, bloom: true, ao: 10, godrays: true, msaa: 0, grassRadius: 36, propRadius: 450 },
  };
  const cfg = T[tier];
  cfg.lite = lite; cfg.way = lite ? 'lite' : tier;
  cfg.lens = params.get('lens') === '0' || tier === 'low' ? 0 : tier === 'high' ? 26 : mobile ? 10 : 16;   // samples of the lens blur (render/lens.js)
  cfg.wet = tier === 'low' ? 0 : tier === 'high' ? 18 : 13;   // steps of the mirrored ray on wet roads (render/wet.js)
  cfg.air = tier === 'low' ? null : tier === 'high' ? { steps: 24, div: 2 } : { steps: 13, div: 3 };   // mist and sunbeams (render/air.js)
  // several frames put together into one picture of outCap pixels for each point (render/temporal.js); the scene itself is drawn with dprCap at most
  cfg.taa = !cfg.lite && params.get('taa') !== '0' && !(soft && !fixed); cfg.outCap = !cfg.taa ? cfg.dprCap : mobile ? Math.max(cfg.dprCap, 1.25) : Math.max(cfg.dprCap, 1.5);
  if (cfg.lite) { cfg.dprCap = cfg.outCap = 1.5; cfg.shadowMap = 1536; cfg.shadowFar = 64; cfg.treeNear = 60; cfg.lod = 0.5; }
  cfg.gpu = mobile ? '' : gpu; cfg.light = light;
  cfg.autoQuality = (!fixed || params.has('adapt')) && !params.has('nodyn');   // explicit quality choices are never stepped down automatically
  cfg.fullRes = false;
  cfg.sharpen = false;
  return cfg;
}

// ---------------------------------------------------------------------------------------------------------
// The ladder (automatic, hidden). Its steps only change smooth *targets*; AdaptiveQuality.update() eases the live values
// toward them (effects fade over ~1 s, ranges over ~3 s) so nothing ever pops.
//   res: share of the pixels in each direction, on screens with more than one pixel to a point (res1: on the others) · god: light shafts round
//   the sun · ao: shade in corners · bloom: glow · lens: blurred background and speed streaks · wet: houses mirrored in wet roads · air: mist and
//   sunbeams · grass: how far out blades of grass stand · props: how far off small things are drawn · ground: how far off the ground
//   has its fine pictures · shadow: range of the moving shadows · detail: distance of the full trees and of the fine land
const STEPS = [
  { res: 1.00, res1: 1.00, god: 1, ao: 1, bloom: 1, lens: 1, wet: 1, air: 1, grass: 1.00, props: 1.00, ground: 1.0, shadow: 1.00, detail: 1.00 },
  { res: 0.87, res1: 1.00, god: 1, ao: 1, bloom: 1, lens: 1, wet: 1, air: 1, grass: 0.90, props: 0.90, ground: 0.8, shadow: 1.00, detail: 0.95 },
  { res: 0.80, res1: 1.00, god: 0, ao: 1, bloom: 1, lens: 1, wet: 1, air: 1, grass: 0.80, props: 0.80, ground: 0.7, shadow: 0.90, detail: 0.90 },
  { res: 0.74, res1: 0.92, god: 0, ao: 1, bloom: 1, lens: 1, wet: 1, air: 1, grass: 0.70, props: 0.70, ground: 0.6, shadow: 0.85, detail: 0.80 },
  { res: 0.74, res1: 0.92, god: 0, ao: 0, bloom: 1, lens: 1, wet: 0, air: 1, grass: 0.62, props: 0.65, ground: 0.6, shadow: 0.80, detail: 0.75 },
  { res: 0.68, res1: 0.85, god: 0, ao: 0, bloom: 1, lens: 0, wet: 0, air: 1, grass: 0.55, props: 0.60, ground: 0.5, shadow: 0.75, detail: 0.70 },
  { res: 0.68, res1: 0.85, god: 0, ao: 0, bloom: 0, lens: 0, wet: 0, air: 0, grass: 0.45, props: 0.50, ground: 0.4, shadow: 0.65, detail: 0.60 },
  { res: 0.60, res1: 0.75, god: 0, ao: 0, bloom: 0, lens: 0, wet: 0, air: 0, grass: 0.35, props: 0.45, ground: 0.3, shadow: 0.55, detail: 0.50 },
];
// the same steps where frames are put together: the share of the pixels drawn goes down further, and the effects may stay for longer
const JOINED = [
  { res: 1.00, res1: 1.00, god: 1, ao: 1, bloom: 1, lens: 1, wet: 1, air: 1, grass: 1.00, props: 1.00, ground: 1.0, shadow: 1.00, detail: 1.00 },
  { res: 0.87, res1: 0.92, god: 1, ao: 1, bloom: 1, lens: 1, wet: 1, air: 1, grass: 0.95, props: 0.95, ground: 0.9, shadow: 1.00, detail: 0.95 },
  { res: 0.80, res1: 0.87, god: 1, ao: 1, bloom: 1, lens: 1, wet: 1, air: 1, grass: 0.90, props: 0.90, ground: 0.8, shadow: 0.95, detail: 0.95 },
  { res: 0.74, res1: 0.82, god: 0, ao: 1, bloom: 1, lens: 1, wet: 1, air: 1, grass: 0.80, props: 0.80, ground: 0.7, shadow: 0.90, detail: 0.90 },
  { res: 0.67, res1: 0.76, god: 0, ao: 1, bloom: 1, lens: 1, wet: 1, air: 1, grass: 0.70, props: 0.70, ground: 0.6, shadow: 0.85, detail: 0.80 },
  { res: 0.62, res1: 0.70, god: 0, ao: 0, bloom: 1, lens: 1, wet: 0, air: 1, grass: 0.60, props: 0.65, ground: 0.6, shadow: 0.80, detail: 0.75 },
  { res: 0.56, res1: 0.65, god: 0, ao: 0, bloom: 1, lens: 0, wet: 0, air: 1, grass: 0.48, props: 0.55, ground: 0.5, shadow: 0.70, detail: 0.65 },
  { res: 0.50, res1: 0.60, god: 0, ao: 0, bloom: 0, lens: 0, wet: 0, air: 0, grass: 0.35, props: 0.45, ground: 0.3, shadow: 0.55, detail: 0.50 },
];
// and in the light way of drawing, which has no picture effects: sharpness, and how much stands around
const LIGHT = [[1.00, 1.00, 1.00, 1.00, 1.0, 1.00, 1.00], [0.90, 1.00, 0.90, 0.90, 0.9, 1.00, 0.92], [0.82, 0.96, 0.78, 0.82, 0.8, 0.92, 0.84], [0.75, 0.92, 0.64, 0.74, 0.7, 0.84, 0.76], [0.69, 0.87, 0.50, 0.66, 0.6, 0.76, 0.68], [0.64, 0.82, 0.38, 0.58, 0.5, 0.68, 0.60], [0.59, 0.77, 0.26, 0.52, 0.4, 0.60, 0.52], [0.54, 0.72, 0.16, 0.46, 0.3, 0.52, 0.45]]
  .map(([res, res1, grass, props, ground, shadow, detail]) => ({ res, res1, god: 0, ao: 0, bloom: 0, lens: 0, wet: 0, air: 0, grass, props, ground, shadow, detail }));
export const MAX_QUALITY_LEVEL = STEPS.length - 1;
// (what was found out with the steps as they used to be counts as well: OLD says which of these is as much work. Nothing known: small graphics chips start a little lower)
const KEEP = 'hb.steps', kind = (cfg) => cfg.way || cfg.tier, slot = (cfg) => (cfg.lite ? 'hb.lite' : cfg.taa ? KEEP : 'hb.speed'), OLD = [0, 1, 2, 3, 4, 4, 5, 5], good = (l) => l >= 0 && l <= MAX_QUALITY_LEVEL, stored = (key, tier) => { try { const v = JSON.parse(localStorage.getItem(key)); return v && v.t === tier && good(v.l) ? [v.l | 0, good(v.d) ? v.d | 0 : v.l | 0] : null; } catch (e) { return null; } };
function recall(cfg) { const l = stored(slot(cfg), kind(cfg)); if (l || !cfg.taa) return l || [0, 0]; const o = stored('hb.speed', cfg.tier), k = o ? OLD[o[0]] : cfg.tier === 'medium' && !cfg.mobile ? 2 : 0; return [k, k]; }   // [picture, distances]
const approach = (cur, tgt, step) => (cur < tgt ? Math.min(tgt, cur + step) : Math.max(tgt, cur - step));

export class AdaptiveQuality {
  constructor(renderer, resize, cfg, hooks) {
    this.r = renderer; this.resize = resize; this.cfg = cfg; this.hooks = hooks;
    this.base = { godrays: !!cfg.godrays, ao: cfg.ao || 0, bloom: !!cfg.bloom, shadowFar: cfg.shadowFar, treeNear: cfg.treeNear, lod: cfg.lod };
    this.steps = cfg.lite ? LIGHT : cfg.taa ? JOINED : STEPS; this.auto = !!cfg.autoQuality; [this.look, this.level] = this.auto ? recall(cfg) : [0, 0]; this.kept = this.look * 10 + this.level; this._res = this.resOf(this.look);   // look: the step of the picture, level: of the distances
    this.ft = 16.7; this.avg = 16.7; this.seen = 0; this.dev = 0; this.late = 0; this.often = 0;   // ms a picture takes: about the last third of a second, about the last two seconds; how uneven; the share that came too late: the last second or two, the last eight
    this.cool = 3000; this.bad = 0; this.calm = 0; this.settled = 0; this.quick = 0; this.other = 0; this.deaf = 0; this.sleep = 120000;
    this.target = 1000 / 58;                                              // what every frame should take at most, ms
    const w = () => new Array(MAX_QUALITY_LEVEL + 1).fill(10000); this.wait = { look: w(), level: w() }; this.trial = null; this.row = null;   // how long it has to be calm before a step is tried again · the step being tried · how it was before a row of steps down
    const S = this.steps[this.look], R = this.steps[this.level];
    this.cur = { g: S.god, ao: S.ao, bl: S.bloom, ln: S.lens, wt: S.wet, ar: S.air, sh: R.shadow, dt: R.detail, gr: R.grass, pr: R.props, gd: R.ground };   // live eased values
    this.place = { shadow: 1, ao: 1, tree: 1, view: 1, haze: 1 };  // location bias (target), set from the route profile
    this.pc = { shadow: 1, ao: 1, tree: 1, view: 1, haze: 1 };     // eased location bias
    this.viewK = 1; this.haze = 1;
    this._applied = { sh: 1, dt: 1, gr: 1, pr: 1, gd: 1 }; this._active = false;
    if (this.resolutionActive()) this._pendingSync = true;
  }
  baseDpr() { return Math.min(window.devicePixelRatio || 1, this.cfg.dprCap); }
  // the share of the screen's own pixels that is drawn at a step: never fewer than one for each point of a phone, nor three for every four of a computer
  // (where frames are put together: four for every five of a phone, three for every four of a computer)
  resOf(level) {
    const S = this.steps[level], b = this.baseDpr(), T = this.cfg.taa; if (this.cfg.lite) return b <= 1.05 ? S.res1 : Math.min(1, Math.max(S.res, 0.72 / b)); if (b <= 1.05) return this.cfg.mobile ? Math.max(T ? 0.7 : 0.8, S.res1) : S.res1;
    return Math.min(1, Math.max(S.res, (this.cfg.mobile ? T ? 0.8 : 1 : T ? 0.75 : 0.95) / b));
  }
  current() { return this.baseDpr() * this._res; }
  resolutionActive() { return this._res < 0.995; }
  setPlace(p) { Object.assign(this.place, p); }
  _muls() { return [this.cur.ao * this.pc.ao, this.cur.bl, this.cur.g]; }
  // called by the main loop before rendering
  applyPending() {
    if (!this._pendingSync) return;
    this._pendingSync = false;
    const act = this.resolutionActive();
    this.resize();
    if (act !== this._active) { this._active = act; this.cfg.sharpen = act; if (this.hooks.setSharpen) this.hooks.setSharpen(act); }
  }
  // called every frame with the frame delta (seconds): eases everything toward the current targets
  update(dt) {
    dt = Math.min(dt, 0.1);
    const R = this.steps[this.level], S = this.steps[this.look], B = this.base, c = this.cur;
    c.g = approach(c.g, B.godrays ? S.god : 0, dt * 1.0);
    c.ao = approach(c.ao, B.ao ? S.ao : 0, dt * 1.0);
    c.bl = approach(c.bl, B.bloom ? S.bloom : 0, dt * 1.0);
    c.ln = approach(c.ln, S.lens, dt * 0.7);
    c.wt = approach(c.wt, S.wet, dt * 0.7);
    c.ar = approach(c.ar, S.air, dt * 0.7);
    c.sh = approach(c.sh, R.shadow, dt * 0.15);
    c.dt = approach(c.dt, R.detail, dt * 0.15);
    c.gr = approach(c.gr, R.grass, dt * 0.15);
    c.pr = approach(c.pr, R.props, dt * 0.15);
    c.gd = approach(c.gd, R.ground, dt * 0.15);
    // location bias eases too (the route profile is already smoothed over ~150 m); gains above 1 need ladder headroom
    const cap = this.level >= 2 ? 1 : 10;
    for (const k of ['shadow', 'ao', 'tree', 'view', 'haze']) {
      const t = k === 'ao' || k === 'haze' ? this.place[k] : Math.min(this.place[k], cap);
      this.pc[k] = approach(this.pc[k], t, dt * 0.5);
    }
    // effects present in the chain only while they contribute (add/remove happens when the contribution is zero)
    const want = { ao: B.ao > 0 && (c.ao * this.pc.ao > 0.004 || S.ao > 0), bloom: B.bloom && (c.bl > 0.004 || S.bloom > 0), godrays: B.godrays && (c.g > 0.004 || S.god > 0) };
    // (the chain is built once with every base effect; effects are paused/resumed in place, never rebuilt)
    const key = (want.ao ? 1 : 0) + (want.bloom ? 2 : 0) + (want.godrays ? 4 : 0);
    if (key !== this._wantKey) { this._wantKey = key; if (this.hooks.setActive) this.hooks.setActive(want); }
    this.hooks.setMul(...this._muls());
    // ranges: quantised to 5% steps so we only touch the (slightly costly) range hooks a handful of times per transition
    const q = (v) => Math.round(v * 20) / 20, A = this._applied, sh = q(c.sh * this.pc.shadow), dtl = q(c.dt * this.pc.tree), gr = q(c.gr), pr = q(c.pr), gd = q(c.gd);
    if (gr !== A.gr || gd !== A.gd) { A.gr = gr; A.gd = gd; if (this.hooks.setGround) this.hooks.setGround(gr, gd); }
    if (sh !== A.sh || dtl !== A.dt || pr !== A.pr) { A.sh = sh; A.dt = dtl; A.pr = pr; this.hooks.setRanges(B.shadowFar * sh, B.treeNear * dtl, B.lod * c.dt, pr); }
    this.viewK = this.pc.view * (0.5 + 0.5 * c.dt);
    this.haze = this.pc.haze;
  }
  _save() { try { localStorage.setItem(slot(this.cfg), JSON.stringify({ t: kind(this.cfg), l: this.look, d: this.level })); } catch (e) { /* storage blocked */ } }
  /** straight to a step, without easing (fit.js) */
  set(look, level) {
    this._go(look, level); const S = this.steps[this.look], R = this.steps[this.level], B = this.base; Object.assign(this.cur, { g: B.godrays ? S.god : 0, ao: B.ao ? S.ao : 0, bl: B.bloom ? S.bloom : 0, ln: S.lens, wt: S.wet, ar: S.air, sh: R.shadow, dt: R.detail, gr: R.grass, pr: R.props, gd: R.ground });
    this.update(0); this.applyPending();
  }
  /** this is where the ride starts from */
  keep() { this.kept = this.look * 10 + this.level; this._save(); this.ft = this.avg = 16.7; this.seen = 0; this.dev = this.late = this.often = 0; this.cool = 3000; this.row = null; }
  _go(look, level) {
    this.look = Math.min(MAX_QUALITY_LEVEL, look); this.level = Math.min(MAX_QUALITY_LEVEL, level); this.bad = 0; this.calm = 0; this.settled = 0; this.late = this.often = 0; this.cool = 2500;
    const r = this.resOf(this.look); if (Math.abs(r - this._res) > 1e-3) { this._res = r; this._pendingSync = true; }
  }
  // called every frame with how long the last one took (ms)
  frame(dtMs) {
    if (dtMs > 900) return; dtMs = Math.min(dtMs, 250);   // (longer: another tab, or the loading)
    const tardy = dtMs > this.target * 1.42; this.ft += (dtMs - this.ft) * 0.05; this.avg += (dtMs - this.avg) * Math.max(dtMs / 2000, 1 / ++this.seen); this.dev += (Math.abs(dtMs - this.ft) - this.dev) * 0.05; this.late += ((tardy ? 1 : 0) - this.late) * 0.012; this.often += ((tardy ? 1 : 0) - this.often) * 0.002;
    this.cool -= dtMs; if (!this.auto) return;
    const under = this.ft > this.target * 1.2, slow = under || this.late > (this.cfg.mobile ? 0.08 : 0.05) || this.often > (this.cfg.mobile ? 0.05 : 0.033);
    this.bad = slow ? this.bad + (under ? dtMs : dtMs * 0.6) : 0; this.settled += dtMs;
    this.calm = this.ft < this.target * 1.07 && this.late < 0.02 ? this.calm + dtMs : 0;
    // a screen that shows 48 or 50 pictures a second would never be quick enough
    if (dtMs < 17.3) this.quick++; this.other = this.quick < 10 && this.dev < 0.35 && (Math.abs(this.ft - 20) < 0.25 || Math.abs(this.ft - 20.83) < 0.25) ? this.other + dtMs : 0;
    if (this.other > 1000 && this.target < 18) { this.target = this.ft * 1.03; this.bad = 0; this.late = 0; this.row = null; }
    // remember what works
    if (this.settled > 15000 && this.look * 10 + this.level !== this.kept) { this.kept = this.look * 10 + this.level; this._save(); }
    if (this.calm > 12000 || this.settled > 240000) this.row = null;
    if (this.deaf > 0) { this.deaf -= dtMs; this.bad = 0; }
    // a step up is only tried: when the pictures start to come late it is taken back at once
    const T = this.trial; if (T) {
      T.t += dtMs; T.n++; if (tardy && T.t > 300) T.late++;
      if (T.late > 4 && T.late > T.n * 0.05) { this.trial = null; const w = this.wait[T.what]; w[T.step] = Math.min(600000, w[T.step] * 3); this._go(...T.back); this.cool = 1500; return; }
      if (T.t > 12000) this.trial = null;                                                                   // it holds
    }
    if (this.cool > 0) return;
    if (this.bad > 1200) {
      const M = MAX_QUALITY_LEVEL, q = this.row ||= { look: this.look, level: this.level, avg: this.avg, n: 0, far: false }; this.trial = null;
      if (q.n >= 3 && this.ft < 34 && this.avg > q.avg * (1 - 0.02 * q.n)) {                                                // several steps and next to nothing gained
        if (!q.far) { q.far = true; q.n = 0; q.avg = this.avg; this._go(q.look, this.level); return; }        // so it is not the pixels
        // nor the distances. When the pace is even it is the screen or the system that holds it (30 pictures a second on low battery): then that is the aim; or else something in between: leave it for a while
        if (this.dev < (this.ft > 30 ? 2.5 : 0.8)) { this.target = Math.max(this.target, this.ft * 1.03); this.wait.look.fill(4000); this.wait.level.fill(4000); } else { this.deaf = this.sleep; this.sleep = Math.min(1200000, this.sleep * 3); }
        this._go(q.look, q.level); this.row = null; return;
      }
      if (this.level >= M && (q.far || this.look >= M)) {
        if (q.far && q.n < 3) q.n = 3; if (!this.cfg.lite && !wish() && this.look >= M && this.ft > 27 && (this.low = (this.low || 0) + dtMs) > 10000) { this.low = -1e9; goLight('ride'); if (this.hooks.tooMuch) this.hooks.tooMuch(); }   // the lowest step for some ten seconds and still not smooth: the light way from the next start on
        return;
      }
      const r = this.ft / this.target, n = r > 2.3 ? 3 : r > 1.6 ? 2 : 1; q.n += n; this._go(q.far ? this.look : this.look + n, this.level + n);
    } else for (const what of ['look', 'level']) {
      const k = this[what]; if (!(k > 0 && this.calm > this.wait[what][k - 1])) continue;
      this.trial = { what, step: k - 1, back: [this.look, this.level], t: 0, n: 0, late: 0 }; if (what === 'look') this._go(k - 1, this.level); else this._go(this.look, k - 1); return;
    }
  }
}
