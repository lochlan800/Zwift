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

const GFX_KEY = 'hb.gfx';
export function loadGfx() {
  try {
    const j = JSON.parse(localStorage.getItem(GFX_KEY) || '{}');
    return { q: ['auto', 'low', 'medium', 'high'].includes(j.q) ? j.q : 'auto', r: j.r === 'full' ? 'full' : 'auto' };
  } catch (e) { return { q: 'auto', r: 'auto' }; }
}
export function saveGfx(g) { try { localStorage.setItem(GFX_KEY, JSON.stringify(g)); } catch (e) { /* storage blocked */ } }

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
  const gfx = loadGfx();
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
  if (gfx.q !== 'auto') { tier = gfx.q; fixed = true; }
  if (q === 'low' || q === 'medium' || q === 'high') { tier = q; fixed = true; }
  const T = {
    low: { tier: 'low', mobile, dprCap: 1.0, shadowMap: 1536, shadowFar: 130, treeNear: 90, maxNear: 900, grass: 0.45, lod: 0.7, smaa: false, fxaa: true, bloom: false, ao: 0, godrays: false, msaa: 0, grassRadius: 18, propRadius: 200 },
    medium: { tier: 'medium', mobile, dprCap: 1.5, shadowMap: 2048, shadowFar: 180, treeNear: 140, maxNear: 1800, grass: 0.55, lod: 0.9, smaa: true, fxaa: false, bloom: true, ao: 6, godrays: false, msaa: 0, grassRadius: 26, propRadius: 300 },
    high: { tier: 'high', mobile, dprCap: 2.0, shadowMap: 2048, shadowFar: 260, treeNear: 220, maxNear: 4000, grass: 1.0, lod: 1.25, smaa: true, fxaa: false, bloom: true, ao: 10, godrays: true, msaa: 0, grassRadius: 36, propRadius: 450 },
  };
  const cfg = T[tier];
  cfg.gpu = gpu; cfg.gfx = gfx;
  cfg.autoQuality = (!fixed || params.has('adapt')) && !params.has('nodyn');   // explicit quality choices are never stepped down automatically
  cfg.fullRes = gfx.r === 'full';
  cfg.sharpen = false;
  return cfg;
}

// quality ladder: level n applies steps 1..n on top of the starting configuration
export const MAX_QUALITY_LEVEL = 8;
export function applyQualityLevel(level, base, cfg, hooks) {
  cfg.godrays = level >= 1 ? false : base.godrays;
  cfg.ao = level >= 3 ? 0 : level >= 2 ? Math.min(base.ao, 6) : base.ao;
  cfg.bloom = level >= 4 ? false : base.bloom;
  cfg.smaa = level >= 7 ? false : base.smaa;
  cfg.fxaa = level >= 7 ? true : base.fxaa;
  hooks.rebuildPost();
  hooks.setShadow(level >= 5 ? Math.min(base.shadowMap, 1024) : base.shadowMap, base.shadowFar * (level >= 8 ? 0.6 : level >= 5 ? 0.8 : 1));
  const lod = level >= 8 ? 0.5 : level >= 6 ? 0.7 : 1;
  hooks.setDetail(lod, level >= 6 ? 0.8 : 1);
}

export class AdaptiveQuality {
  constructor(renderer, resize, cfg, hooks) {
    this.r = renderer; this.resize = resize; this.cfg = cfg; this.hooks = hooks;
    this.base = { godrays: cfg.godrays, ao: cfg.ao, bloom: cfg.bloom, smaa: cfg.smaa, fxaa: cfg.fxaa, shadowMap: cfg.shadowMap, shadowFar: cfg.shadowFar };
    this.level = 0; this.scale = 1;
    this.ft = 16.7; this.cool = 3000; this.bad = 0; this.good = 0; this.upWait = 10000;
    this.target = 1000 / 58;
    this.fullRes = !!cfg.fullRes;
    this.auto = !!cfg.autoQuality;
    this._active = false;
  }
  baseDpr() { return Math.min(window.devicePixelRatio || 1, this.cfg.dprCap); }
  floorScale() {
    const dpr = window.devicePixelRatio || 1;
    if (this.fullRes || (!this.cfg.mobile && dpr <= 1.25)) return 1;            // sharp displays: never reduce resolution
    const b = this.baseDpr();
    return this.cfg.mobile ? Math.max(0.7, 1 / b) : Math.max(0.85, 1 / b);       // never below 1 device pixel per CSS pixel when avoidable
  }
  current() { return this.baseDpr() * Math.max(this.scale, this.floorScale()); }
  resolutionActive() { return this.scale < 0.995 && this.floorScale() < 0.995; }
  setFullRes(v) { this.fullRes = !!v; if (v) this.scale = 1; this._sync(true); }
  _sync(force) {
    const act = this.resolutionActive();
    this.resize();
    if (act !== this._active || force) { this._active = act; this.cfg.sharpen = act; this.hooks.rebuildPost(); this.resize(); }
  }
  frame(dtMs) {
    if (dtMs > 250) return;                      // tab switch, loading hitch
    this.ft += (dtMs - this.ft) * 0.05;
    this.cool -= dtMs;
    const slow = this.ft > this.target * 1.2, fast = this.ft < this.target * 0.82;
    this.bad = slow ? this.bad + dtMs : 0;
    this.good = fast ? this.good + dtMs : 0;
    if (this.cool > 0) return;
    if (this.bad > 1500) {                       // sustained slowness: step down (quality first, resolution last)
      this.bad = 0; this.good = 0;
      if (this.auto && this.level < MAX_QUALITY_LEVEL) { this.level++; applyQualityLevel(this.level, this.base, this.cfg, this.hooks); this.resize(); }
      else if (!this.fullRes && this.scale > this.floorScale() + 1e-3) { this.scale = Math.max(this.floorScale(), this.scale - 0.05); this._sync(false); }
      else return;
      this.upWait = Math.min(40000, this.upWait * 1.5);
      this.cool = 2500;
    } else if (this.good > this.upWait) {        // sustained headroom: step back up (resolution first)
      this.good = 0;
      if (this.scale < 1) { this.scale = Math.min(1, this.scale + 0.05); this._sync(false); }
      else if (this.auto && this.level > 0) { this.level--; applyQualityLevel(this.level, this.base, this.cfg, this.hooks); this.resize(); }
      else return;
      this.cool = 4000;
    }
  }
}
