// Device tiering + adaptive quality.
//
// Starting tier: phones from the user agent, desktops from the GPU string (integrated GPUs start on
// Medium, discrete / Apple silicon on High, software renderers on Low). A saved Graphics setting
// (Auto / Low / Medium / High) and the ?q= URL parameter override the detection.
//
// Adaptive quality (AdaptiveQuality): when frames are slow it goes down a ladder of small steps (STEPS below), each taking away what is
// missed least for the time it saves: first the scene is drawn with fewer pixels (the picture on the screen keeps all of them: render/temporal.js puts them
// together from several frames) and the fine things far off go, then one picture effect after the other. A very slow device goes down several steps at once.
// After a calm while it tries one step up, and tries that same step ever more seldom when it turns out too much. What a device can do is remembered for its
// next ride.

import { light } from './safestart.js';

// Old versions stored a Graphics choice; the game is fully automatic now, so drop it and never read it.
try { localStorage.removeItem('hb.gfx'); } catch (e) { /* storage blocked */ }

function gpuString() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const r = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    return r;
  } catch (e) { return ''; }
}

export function detectTier() {
  const ua = navigator.userAgent || '';
  const touch = (navigator.maxTouchPoints || 0) > 0;
  const small = Math.min(screen.width, screen.height) < 900;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (touch && small);
  const params = new URLSearchParams(location.search);
  const q = params.get('q');
  let tier = mobile ? 'medium' : 'high';
  const cores = navigator.hardwareConcurrency || 4;
  const gpu = mobile ? '' : gpuString();
  if (mobile && (cores <= 4 || (navigator.deviceMemory && navigator.deviceMemory <= 3))) tier = 'low';
  if (!mobile && gpu) {
    const slow = /SwiftShader|llvmpipe|Basic Render|Software|softpipe/i.test(gpu);
    const igpu = /Intel|UHD|Iris|HD Graphics|Radeon\(TM\) Graphics|Radeon Graphics|Radeon Vega|Vega \d|Mali|Adreno/i.test(gpu)
      && !/\bArc\b|GeForce|NVIDIA|Radeon RX|Radeon Pro|RTX|GTX/i.test(gpu);
    if (slow) tier = 'low'; else if (igpu) tier = 'medium';
  }
  const soft = /SwiftShader|llvmpipe|Basic Render|Software|softpipe/i.test(gpu); let fixed = false; if (light) tier = 'low';
  if (!light && (q === 'low' || q === 'medium' || q === 'high')) { tier = q; fixed = true; }
  const T = {
    low: { tier: 'low', mobile, dprCap: 1.0, shadowMap: 1536, shadowFar: 130, treeNear: 130, grass: 0.45, lod: 0.7, smaa: false, fxaa: true, bloom: false, ao: 0, godrays: false, msaa: 0, grassRadius: 18, propRadius: 200 },
    medium: { tier: 'medium', mobile, dprCap: 1.5, shadowMap: 2048, shadowFar: 180, treeNear: 200, grass: 0.7, lod: 0.9, smaa: true, fxaa: false, bloom: true, ao: 6, godrays: false, msaa: 0, grassRadius: 26, propRadius: 300 },
    high: { tier: 'high', mobile, dprCap: 2.0, shadowMap: 2048, shadowFar: 260, treeNear: 300, grass: 1.0, lod: 1.25, smaa: true, fxaa: false, bloom: true, ao: 10, godrays: true, msaa: 0, grassRadius: 36, propRadius: 450 },
  };
  const cfg = T[tier];
  cfg.lens = params.get('lens') === '0' || tier === 'low' ? 0 : tier === 'high' ? 26 : mobile ? 10 : 16;   // samples of the lens blur (render/lens.js)
  cfg.wet = tier === 'low' ? 0 : tier === 'high' ? 18 : 13;   // steps of the mirrored ray on wet roads (render/wet.js)
  cfg.air = tier === 'low' ? null : tier === 'high' ? { steps: 24, div: 2 } : { steps: 13, div: 3 };   // mist and sunbeams (render/air.js)
  // several frames put together into one picture of outCap pixels for each point (render/temporal.js); the scene itself is drawn with dprCap at most
  cfg.taa = params.get('taa') !== '0' && !(soft && !fixed); cfg.outCap = !cfg.taa ? cfg.dprCap : mobile ? Math.max(cfg.dprCap, 1.25) : Math.max(cfg.dprCap, 1.5);
  cfg.gpu = gpu; cfg.light = light;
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
export const MAX_QUALITY_LEVEL = STEPS.length - 1;
// (what was found out with the steps as they used to be counts as well: OLD says which of these is as much work. Nothing known: small graphics chips start a little lower)
const KEEP = 'hb.steps', OLD = [0, 1, 2, 3, 4, 4, 5, 5], stored = (key, tier) => { try { const v = JSON.parse(localStorage.getItem(key)); return v && v.t === tier && v.l >= 0 && v.l <= MAX_QUALITY_LEVEL ? v.l | 0 : -1; } catch (e) { return -1; } };
function recall(cfg) { const l = stored(cfg.taa ? KEEP : 'hb.speed', cfg.tier); if (l >= 0 || !cfg.taa) return Math.max(0, l); const o = stored('hb.speed', cfg.tier); return o >= 0 ? OLD[o] : cfg.tier === 'medium' && !cfg.mobile ? 2 : 0; }
const approach = (cur, tgt, step) => (cur < tgt ? Math.min(tgt, cur + step) : Math.max(tgt, cur - step));

export class AdaptiveQuality {
  constructor(renderer, resize, cfg, hooks) {
    this.r = renderer; this.resize = resize; this.cfg = cfg; this.hooks = hooks;
    this.base = { godrays: !!cfg.godrays, ao: cfg.ao || 0, bloom: !!cfg.bloom, shadowFar: cfg.shadowFar, treeNear: cfg.treeNear, lod: cfg.lod };
    this.steps = cfg.taa ? JOINED : STEPS; this.auto = !!cfg.autoQuality; this.level = this.auto ? recall(cfg) : 0; this.kept = this.level; this._res = this.resOf(this.level);
    this.ft = 16.7; this.dev = 0; this.cool = 3000; this.bad = 0; this.calm = 0; this.settled = 0; this.capped = 0;
    this.target = 1000 / 58;                                              // what every frame should take at most, ms
    this.wait = new Array(MAX_QUALITY_LEVEL + 1).fill(20000); this.trial = -1;   // how long it has to be calm before a step is tried again
    const S = this.steps[this.level];
    this.cur = { g: S.god, ao: S.ao, bl: S.bloom, ln: S.lens, wt: S.wet, ar: S.air, sh: S.shadow, dt: S.detail, gr: S.grass, pr: S.props, gd: S.ground };   // live eased values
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
    const S = this.steps[level], b = this.baseDpr(), T = this.cfg.taa; if (b <= 1.05) return this.cfg.mobile ? Math.max(T ? 0.7 : 0.8, S.res1) : S.res1;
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
    const S = this.steps[this.level], B = this.base, c = this.cur;
    c.g = approach(c.g, B.godrays ? S.god : 0, dt * 1.0);
    c.ao = approach(c.ao, B.ao ? S.ao : 0, dt * 1.0);
    c.bl = approach(c.bl, B.bloom ? S.bloom : 0, dt * 1.0);
    c.ln = approach(c.ln, S.lens, dt * 0.7);
    c.wt = approach(c.wt, S.wet, dt * 0.7);
    c.ar = approach(c.ar, S.air, dt * 0.7);
    c.sh = approach(c.sh, S.shadow, dt * 0.15);
    c.dt = approach(c.dt, S.detail, dt * 0.15);
    c.gr = approach(c.gr, S.grass, dt * 0.15);
    c.pr = approach(c.pr, S.props, dt * 0.15);
    c.gd = approach(c.gd, S.ground, dt * 0.15);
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
  _go(level) { this.level = level; this.bad = 0; this.calm = 0; this.settled = 0; const r = this.resOf(level); if (Math.abs(r - this._res) > 1e-3) { this._res = r; this._pendingSync = true; } }
  // called every frame with how long the last one took (ms)
  frame(dtMs) {
    if (dtMs > 250) return;                      // tab switch, loading hitch
    this.ft += (dtMs - this.ft) * 0.05; this.dev += (Math.abs(dtMs - this.ft) - this.dev) * 0.05;
    this.cool -= dtMs; if (!this.auto) return;
    const slow = this.ft > this.target * 1.2, calm = this.ft < this.target * 1.07;
    this.bad = slow ? this.bad + dtMs : 0;
    this.calm = calm ? this.calm + dtMs : 0;
    // some screens and phones on low battery are held at 30 pictures a second whatever is drawn: then that is the aim, and the looks come back
    this.capped = this.level === MAX_QUALITY_LEVEL && this.ft > 31.5 && this.ft < 35.5 && this.dev < 2.5 ? this.capped + dtMs : 0;
    if (this.capped > 8000 && this.target < 30) { this.target = 1000 / 29; this.wait.fill(4000); this.calm = 0; this.capped = 0; this.cool = 1000; return; }
    // remember what works
    this.settled += dtMs; if (this.settled > 15000 && this.level !== this.kept) { this.kept = this.level; try { localStorage.setItem(this.cfg.taa ? KEEP : 'hb.speed', JSON.stringify({ t: this.cfg.tier, l: this.level })); } catch (e) { /* storage blocked */ } }
    if (this.cool > 0) return;
    if (this.bad > 1200 && this.level < MAX_QUALITY_LEVEL) {
      if (this.trial === this.level) this.wait[this.level] = Math.min(600000, this.wait[this.level] * 3);   // (the step that was just tried is too much here)
      this.trial = -1; const r = this.ft / this.target;
      this._go(Math.min(MAX_QUALITY_LEVEL, this.level + (r > 2.3 ? 3 : r > 1.6 ? 2 : 1))); this.cool = 2500;
    } else if (this.level > 0 && this.calm > this.wait[this.level - 1]) { this.trial = this.level - 1; this._go(this.level - 1); this.cool = 2500; }
    else if (this.trial === this.level && this.calm > 12000) this.trial = -1;                              // it holds
  }
}
