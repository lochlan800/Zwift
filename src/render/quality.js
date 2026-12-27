// Device tiering + adaptive quality.
//
// Starting tier: phones from the user agent, desktops from the GPU string (integrated GPUs start on
// Medium, discrete / Apple silicon on High, software renderers on Low). A saved Graphics setting
// (Auto / Low / Medium / High) and the ?q= URL parameter override the detection.
//
// Adaptive quality (AdaptiveQuality): when frames are slow it first steps down settings that do NOT blur the
// image (god rays -> AO -> bloom -> shadow map -> tree/terrain LOD -> cheaper AA -> shorter shadow/tree ranges)
// and only then lowers render resolution (never below native on 1x displays, never below 0.85 on others).
// It steps back up, resolution first, when there is sustained headroom.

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
    const soft = /SwiftShader|llvmpipe|Basic Render|Software|softpipe/i.test(gpu);
    const igpu = /Intel|UHD|Iris|HD Graphics|Radeon\(TM\) Graphics|Radeon Graphics|Radeon Vega|Vega \d|Mali|Adreno/i.test(gpu)
      && !/\bArc\b|GeForce|NVIDIA|Radeon RX|Radeon Pro|RTX|GTX/i.test(gpu);
    if (soft) tier = 'low'; else if (igpu) tier = 'medium';
  }
  let fixed = false;
  if (q === 'low' || q === 'medium' || q === 'high') { tier = q; fixed = true; }
  const T = {
    low: { tier: 'low', mobile, dprCap: 1.0, shadowMap: 1536, shadowFar: 130, treeNear: 130, grass: 0.45, lod: 0.7, smaa: false, fxaa: true, bloom: false, ao: 0, godrays: false, msaa: 0, grassRadius: 18, propRadius: 200 },
    medium: { tier: 'medium', mobile, dprCap: 1.5, shadowMap: 2048, shadowFar: 180, treeNear: 200, grass: 0.7, lod: 0.9, smaa: true, fxaa: false, bloom: true, ao: 6, godrays: false, msaa: 0, grassRadius: 26, propRadius: 300 },
    high: { tier: 'high', mobile, dprCap: 2.0, shadowMap: 2048, shadowFar: 260, treeNear: 300, grass: 1.0, lod: 1.25, smaa: true, fxaa: false, bloom: true, ao: 10, godrays: true, msaa: 0, grassRadius: 36, propRadius: 450 },
  };
  const cfg = T[tier];
  cfg.lens = params.get('lens') === '0' || tier === 'low' ? 0 : tier === 'high' ? 26 : mobile ? 10 : 16;   // samples of the lens blur (render/lens.js)
  cfg.wet = tier === 'low' ? 0 : tier === 'high' ? 18 : 13;   // steps of the mirrored ray on wet roads (render/wet.js)
  cfg.air = tier === 'low' ? null : tier === 'high' ? { steps: 24, div: 2 } : { steps: 13, div: 3 };   // mist and sunbeams (render/air.js)
  cfg.gpu = gpu;
  cfg.autoQuality = (!fixed || params.has('adapt')) && !params.has('nodyn');   // explicit quality choices are never stepped down automatically
  cfg.fullRes = false;
  cfg.sharpen = false;
  return cfg;
}

// ---------------------------------------------------------------------------------------------------------
// Quality ladder (automatic, hidden). Levels only change smooth *targets*; AdaptiveQuality.update() eases the live values
// toward them (effects fade over ~1 s, ranges over ~3 s) so nothing ever pops. Render resolution is the last resort.
//   level:        0   1   2    3   4   5    6    7
const L_GOD = [1, 0, 0, 0, 0, 0, 0, 0];
const L_AO = [1, 1, 0.6, 0, 0, 0, 0, 0];
const L_BLOOM = [1, 1, 1, 1, 0, 0, 0, 0];
const L_LENS = [1, 1, 1, 0, 0, 0, 0, 0];             // blurred background and speed streaks
const L_WET = [1, 1, 1, 0, 0, 0, 0, 0];              // houses and lamps mirrored in wet roads
const L_AIR = [1, 1, 1, 1, 0, 0, 0, 0];              // mist and sunbeams
const L_SHADOW = [1, 1, 1, 1, 1, 0.85, 0.7, 0.6];   // shadow range
const L_DETAIL = [1, 1, 1, 1, 1, 0.85, 0.7, 0.55];  // tree distance + terrain LOD
export const MAX_QUALITY_LEVEL = 7;
const approach = (cur, tgt, step) => (cur < tgt ? Math.min(tgt, cur + step) : Math.max(tgt, cur - step));

export class AdaptiveQuality {
  constructor(renderer, resize, cfg, hooks) {
    this.r = renderer; this.resize = resize; this.cfg = cfg; this.hooks = hooks;
    this.base = { godrays: !!cfg.godrays, ao: cfg.ao || 0, bloom: !!cfg.bloom, shadowFar: cfg.shadowFar, treeNear: cfg.treeNear, lod: cfg.lod };
    this.level = 0; this.scale = 1;
    this.ft = 16.7; this.cool = 3000; this.bad = 0; this.good = 0; this.upWait = 12000;
    this.target = 1000 / 58;
    this.auto = !!cfg.autoQuality;
    this._active = false;
    this.cur = { g: 1, ao: 1, bl: 1, ln: 1, wt: 1, ar: 1, sh: 1, dt: 1 };          // live eased values
    this.place = { shadow: 1, ao: 1, tree: 1, view: 1, haze: 1 };  // location bias (target), set from the route profile
    this.pc = { shadow: 1, ao: 1, tree: 1, view: 1, haze: 1 };     // eased location bias
    this.viewK = 1; this.haze = 1;
    this._applied = { sh: 1, dt: 1 };
  }
  baseDpr() { return Math.min(window.devicePixelRatio || 1, this.cfg.dprCap); }
  floorScale() {
    const dpr = window.devicePixelRatio || 1;
    if (!this.cfg.mobile && dpr <= 1.25) return 1;                         // 1x desktop screens are always rendered at native resolution
    const b = this.baseDpr();
    return this.cfg.mobile ? Math.max(0.7, 1 / b) : Math.max(0.85, 1 / b);
  }
  current() { return this.baseDpr() * Math.max(this.scale, this.floorScale()); }
  resolutionActive() { return this.scale < 0.995 && this.floorScale() < 0.995; }
  setPlace(p) { Object.assign(this.place, p); }
  _muls() { return [this.cur.ao * this.pc.ao, this.cur.bl, this.cur.g]; }
  _sync() { this._pendingSync = true; }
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
    const L = this.level, B = this.base, c = this.cur;
    c.g = approach(c.g, B.godrays ? L_GOD[L] : 0, dt * 1.0);
    c.ao = approach(c.ao, B.ao ? L_AO[L] : 0, dt * 1.0);
    c.bl = approach(c.bl, B.bloom ? L_BLOOM[L] : 0, dt * 1.0);
    c.ln = approach(c.ln, L_LENS[L], dt * 0.7);
    c.wt = approach(c.wt, L_WET[L], dt * 0.7);
    c.ar = approach(c.ar, L_AIR[L], dt * 0.7);
    c.sh = approach(c.sh, L_SHADOW[L], dt * 0.15);
    c.dt = approach(c.dt, L_DETAIL[L], dt * 0.15);
    // location bias eases too (the route profile is already smoothed over ~150 m); gains above 1 need ladder headroom
    const cap = L >= 2 ? 1 : 10;
    for (const k of ['shadow', 'ao', 'tree', 'view', 'haze']) {
      const t = k === 'ao' || k === 'haze' ? this.place[k] : Math.min(this.place[k], cap);
      this.pc[k] = approach(this.pc[k], t, dt * 0.5);
    }
    // effects present in the chain only while they contribute (add/remove happens when the contribution is zero)
    const want = { ao: B.ao > 0 && (c.ao * this.pc.ao > 0.004 || (B.ao && L_AO[L] > 0)), bloom: B.bloom && (c.bl > 0.004 || L_BLOOM[L] > 0), godrays: B.godrays && (c.g > 0.004 || L_GOD[L] > 0) };
    // (the chain is built once with every base effect; effects are paused/resumed in place, never rebuilt)
    const key = (want.ao ? 1 : 0) + (want.bloom ? 2 : 0) + (want.godrays ? 4 : 0);
    if (key !== this._wantKey) { this._wantKey = key; if (this.hooks.setActive) this.hooks.setActive(want); }
    this.hooks.setMul(...this._muls());
    // ranges: quantised to 5% steps so we only touch the (slightly costly) range hooks a handful of times per transition
    const sh = Math.round(c.sh * this.pc.shadow * 20) / 20, dtl = Math.round(c.dt * this.pc.tree * 20) / 20;
    if (sh !== this._applied.sh || dtl !== this._applied.dt) {
      this._applied.sh = sh; this._applied.dt = dtl;
      this.hooks.setRanges(B.shadowFar * sh, B.treeNear * dtl, B.lod * c.dt);
    }
    this.viewK = this.pc.view * (0.5 + 0.5 * c.dt);
    this.haze = this.pc.haze;
  }
  frame(dtMs) {
    if (dtMs > 250) return;                      // tab switch, loading hitch
    this.ft += (dtMs - this.ft) * 0.05;
    this.cool -= dtMs;
    const slow = this.ft > this.target * 1.2, fast = this.ft < this.target * 0.82;
    this.bad = slow ? this.bad + dtMs : 0;
    this.good = fast ? this.good + dtMs : 0;
    if (this.cool > 0) return;
    if (this.bad > 1500) {                       // sustained slowness: one step down (effects first, resolution last)
      this.bad = 0; this.good = 0;
      if (this.auto && this.level < MAX_QUALITY_LEVEL) this.level++;
      else if (this.scale > this.floorScale() + 1e-3) { this.scale = Math.max(this.floorScale(), this.scale - 0.05); this._sync(); }
      else return;
      this.upWait = Math.min(40000, this.upWait * 1.5);
      this.cool = 3500;
    } else if (this.good > this.upWait) {        // sustained headroom: one step back up (resolution first)
      this.good = 0;
      if (this.scale < 1) { this.scale = Math.min(1, this.scale + 0.05); this._sync(); }
      else if (this.auto && this.level > 0) this.level--;
      else return;
      this.cool = 6000;
    }
  }
}
