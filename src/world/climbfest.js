import * as THREE from 'three';
import { sent } from '../render/diet.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { U, patchMaterial } from './shared.js';
import { mulberry32 } from './heightfield.js';
import { roadInfo } from './roads.js';
import { surfaceAt } from './crossings.js';
const liftOf = (r) => roadInfo(r)?.lift ?? 0.06;
import { setPose } from './lifeutil.js';
import { SegmentIndex } from './heightfield.js';

// =============================================================================================
// RACE-DAY ATMOSPHERE ON THE BIG CLIMBS
//   1. detectClimbs(): uphill stretches (avg >= 5 % over >= 150 m, riding direction) from the route.
//   2. Chalk road writing: canvas atlas of rough hand-drawn messages, baked into one draped mesh (1 draw).
//   3. Crowd barriers with made-up sponsor banners (instanced, 1 draw, only the nearby ones are uploaded).
//   4. Spectators: where they stand and which of them are on show. Bodies, movement and behaviour are in src/people
//      (humans.js draws them, crowd.js decides what they do as the rider comes by); fewer of them in rain.
//   5. Confetti bursts as the rider passes the busiest spots and each summit (GPU particles, 1 draw).
//   Everything is created at startup; per frame only a handful of uniforms are touched and the nearby
//   barrier / spectator lists are rebuilt when the camera has moved ~12 m (no allocation).
//   All draw calls are skipped (meshes hidden) when the camera is more than ~400 m from a climb.
// =============================================================================================

const FONT = '"Marker Felt","Chalkboard SE","Segoe Print","Bradley Hand","Comic Sans MS",cursive,sans-serif';
const BOLD = '"Arial Black","Impact","Helvetica Neue",Arial,sans-serif';
const DRIVE = new Set(['primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'service']);
const sm01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------------------ climb detection
export function detectClimbs(route) {
  const step = 10, n = Math.floor(route.length / step);
  const v = new THREE.Vector3(), y = new Float32Array(n + 1), ys = new Float32Array(n + 1), g = new Float32Array(n + 1);
  for (let k = 0; k <= n; k++) { route.at(k * step, v); y[k] = v.y; }
  for (let k = 0; k <= n; k++) { let a = 0, w = 0; for (let j = -2; j <= 2; j++) { const q = Math.min(n, Math.max(0, k + j)); a += y[q]; w++; } ys[k] = a / w; }
  for (let k = 0; k <= n; k++) g[k] = (ys[Math.min(n, k + 2)] - ys[Math.max(0, k - 2)]) / (step * (Math.min(n, k + 2) - Math.max(0, k - 2)));
  const runs = [];
  let a = -1, gap = 0;
  for (let k = 0; k <= n; k++) {
    if (g[k] > 0.025) { if (a < 0) a = k; gap = 0; }
    else if (a >= 0) { gap++; if (gap > 8) { runs.push([a, k - gap]); a = -1; gap = 0; } }
  }
  if (a >= 0) runs.push([a, n]);
  const out = [];
  for (const [s0, s1] of runs) {
    const len = (s1 - s0) * step, avg = (ys[s1] - ys[s0]) / Math.max(1, len);
    if (len >= 150 && avg >= 0.05) out.push({ s0: s0 * step, s1: s1 * step, len, avg, y0: ys[s0], y1: ys[s1] });
  }
  return out;
}

// ------------------------------------------------------------------------------ canvases
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function grain(ctx, x0, y0, w, h, rnd, fade) {
  const im = ctx.getImageData(x0, y0, w, h), d = im.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * h + 0) * 0 + (y * w + x) * 4 + 3;
    if (!d[i]) continue;
    const n = rnd(), smudge = 0.78 + 0.22 * Math.sin(x * 0.045 + Math.sin(y * 0.11) * 2.0);
    let a = d[i] * (0.52 + 0.48 * Math.pow(n, 0.55)) * smudge * fade;
    if (n < 0.07) a *= 0.15;           // dusty pinholes
    d[i] = a;
  }
  ctx.putImageData(im, x0, y0);
}
function chalkText(ctx, text, x0, y0, w, h, col, rnd) {
  let size = h * 0.82; ctx.font = `bold ${size}px ${FONT}`;
  const wide = () => ctx.measureText(text).width + (text.length - 1) * size * 0.10;   // with a little air between the letters: the strokes are thick
  while (wide() > w * 0.92 && size > 18) { size -= 3; ctx.font = `bold ${size}px ${FONT}`; }
  const tw = wide(), k = size / (h * 0.82);
  let x = x0 + (w - tw) / 2;
  const base = y0 + h * 0.5 + size * 0.32;
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round'; ctx.strokeStyle = col; ctx.fillStyle = col;
  for (const ch of text) {
    const cw = ctx.measureText(ch).width;
    ctx.save();
    ctx.translate(x + cw / 2 + (rnd() - 0.5) * 3 * k, base + (rnd() - 0.5) * 7 * k);
    ctx.rotate((rnd() - 0.5) * 0.16); ctx.scale(1 + (rnd() - 0.5) * 0.1, 1 + (rnd() - 0.5) * 0.16);
    for (let p = 0; p < 3; p++) {
      const jx = (rnd() - 0.5) * 3.5 * k, jy = (rnd() - 0.5) * 3.5 * k;
      ctx.globalAlpha = p === 0 ? 1.0 : 0.55; ctx.lineWidth = size * (0.075 + rnd() * 0.035);
      ctx.strokeText(ch, jx, jy); ctx.globalAlpha = 0.9; ctx.fillText(ch, jx, jy);
    }
    ctx.globalAlpha = 0.18; ctx.fillText(ch, 5 + rnd() * 3, 1);   // smear
    ctx.restore();
    x += cw + size * 0.10;
  }
  ctx.globalAlpha = 1;
}
function chalkShape(ctx, kind, x0, y0, w, h, col, rnd) {
  const cx = x0 + w / 2, cy = y0 + h / 2;
  ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const wob = (v) => v + (rnd() - 0.5) * 5;
  const line = (pts, lw) => { for (let p = 0; p < 3; p++) { ctx.globalAlpha = p ? 0.55 : 1.0; ctx.lineWidth = lw * 1.5 + rnd() * 4; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(wob(x), wob(y)) : ctx.moveTo(wob(x), wob(y)))); ctx.stroke(); } };
  if (kind === 'arrow') {
    line([[cx - 150, cy], [cx + 140, cy]], 9); line([[cx + 140, cy], [cx + 85, cy - 38]], 9); line([[cx + 140, cy], [cx + 85, cy + 38]], 9);
    ctx.globalAlpha = 1; chalkText(ctx, 'UP', x0, y0, 140, h, col, rnd);
  } else if (kind === 'heart') {
    for (let p = 0; p < 3; p++) {
      ctx.globalAlpha = p ? 0.4 : 0.9; ctx.lineWidth = 8 + rnd() * 3;
      ctx.beginPath(); ctx.moveTo(wob(cx), wob(cy + 44));
      ctx.bezierCurveTo(cx - 80, cy + 4, cx - 52, cy - 52, cx, cy - 16); ctx.bezierCurveTo(cx + 52, cy - 52, cx + 80, cy + 4, wob(cx), wob(cy + 44)); ctx.stroke();
    }
    ctx.globalAlpha = 0.25; ctx.fill();
  } else if (kind === 'skull') {
    for (let p = 0; p < 3; p++) {
      ctx.globalAlpha = p ? 0.4 : 0.9; ctx.lineWidth = 7 + rnd() * 3;
      ctx.beginPath(); ctx.arc(wob(cx), wob(cy - 8), 36, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeRect(wob(cx - 20), wob(cy + 24), 40, 20);
    }
    ctx.globalAlpha = 1; ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(cx - 14, cy - 10, 9, 0, 7); ctx.arc(cx + 14, cy - 10, 9, 0, 7); ctx.fill();
    line([[cx - 70, cy + 52], [cx + 70, cy - 40]], 8); line([[cx + 70, cy + 52], [cx - 70, cy - 40]], 8);
  }
  ctx.globalAlpha = 1;
}
const CHALK = [
  ['t', 'ALLEZ!', '#f4f6f0'], ['t', 'GO ON LAD!', '#ffe9f0'], ['t', 'UP UP UP', '#e6f4ff'], ['t', 'DIG DEEP', '#fff5c8'],
  ['t', 'HORBURY HILL', '#f4f6f0'], ['t', 'STORRS HILL KOM', '#ffe9f0'], ['t', 'NEARLY THERE', '#e6f4ff'], ['t', "YOU'VE GOT THIS", '#fff5c8'],
  ['t', 'EH UP!', '#f4f6f0'], ['t', 'NO PAIN NO GAIN', '#e8ffe6'], ['t', 'LOCHY', '#ffe9f0'], ['t', 'BIG AL', '#e6f4ff'],
  ['t', 'KEEP GOING', '#f4f6f0'], ['t', 'LEGS!', '#fff5c8'], ['s', 'arrow', '#f4f6f0'], ['s', 'heart', '#ffc8dc'], ['s', 'skull', '#f4f6f0'],
  ['t', 'COME ON!', '#e8ffe6'], ['t', 'PEDAL!', '#ffe9f0'], ['t', 'SUMMIT NEAR', '#e6f4ff'],
];
function makeChalkAtlas(rnd) {
  const c = canvas(2048, 1024), ctx = c.getContext('2d', { willReadFrequently: true });
  const CW = 512, CH = 128;
  CHALK.forEach(([kind, txt, col], i) => {
    const x0 = (i % 4) * CW, y0 = Math.floor(i / 4) * CH;
    if (kind === 't') chalkText(ctx, txt, x0, y0, CW, CH, col, rnd); else chalkShape(ctx, txt, x0, y0, CW, CH, col, rnd);
    grain(ctx, x0, y0, CW, CH, rnd, 1.12);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return sent(t);
}

const TURN = Math.PI * 2;
const SPONSORS = [
  { n: 'CALDER COLA', a: '#0a6d7c', b: '#18c0a8', f: '#fff6c8', logo: 'wave' },
  { n: 'HORBURY PIE CO.', a: '#e8a000', b: '#f6d040', f: '#3a1a0a', logo: 'pie' },
  { n: 'PENNINE POWER', a: '#1c3fc0', b: '#4f78ff', f: '#ffffff', logo: 'bolt' },
  { n: 'WAKEY WHEELS', a: '#d02a6a', b: '#ff6f9c', f: '#ffffff', logo: 'wheel' },
  { n: 'SPA STREET COFFEE', a: '#46281a', b: '#8c5a38', f: '#ffe8c8', logo: 'cup' },
  { n: 'RIDGELINE ENERGY', a: '#222833', b: '#5bd13c', f: '#eaffd8', logo: 'ridge' },
  { n: 'SUNROYD SPORTS', a: '#ff6a10', b: '#ffc21a', f: '#1a1a1a', logo: 'sun' },
  { n: 'QUARRY HILL BREWING', a: '#561828', b: '#b02c4c', f: '#ffe6b0', logo: 'hops' },
];
/** list: eight made-up sponsors (a world of the levels has its own) */
function makeBannerAtlas(list) {
  const c = canvas(2048, 512), ctx = c.getContext('2d');
  list.forEach((s, i) => {
    const x0 = (i % 4) * 512, y0 = Math.floor(i / 4) * 256, W = 512, H = 188;
    const gr = ctx.createLinearGradient(x0, y0, x0 + W, y0 + H); gr.addColorStop(0, s.a); gr.addColorStop(1, s.b);
    ctx.fillStyle = gr; ctx.fillRect(x0, y0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.beginPath(); ctx.moveTo(x0 + 170, y0); ctx.lineTo(x0 + 250, y0); ctx.lineTo(x0 + 170 - 40, y0 + H); ctx.lineTo(x0 + 90, y0 + H); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 6; ctx.strokeRect(x0 + 4, y0 + 4, W - 8, H - 8);
    // logo
    const lx = x0 + 78, ly = y0 + H / 2; ctx.fillStyle = s.f; ctx.strokeStyle = s.f; ctx.lineWidth = 9; ctx.lineCap = 'round';
    ctx.beginPath();
    if (s.logo === 'wave') { for (let k = 0; k < 3; k++) { ctx.moveTo(lx - 44, ly - 24 + k * 24); ctx.bezierCurveTo(lx - 20, ly - 44 + k * 24, lx + 6, ly - 4 + k * 24, lx + 44, ly - 24 + k * 24); } ctx.stroke(); }
    else if (s.logo === 'pie') { ctx.arc(lx, ly, 42, Math.PI, 0); ctx.lineTo(lx + 42, ly + 24); ctx.lineTo(lx - 42, ly + 24); ctx.fill(); }
    else if (s.logo === 'bolt') { ctx.moveTo(lx + 10, ly - 52); ctx.lineTo(lx - 34, ly + 8); ctx.lineTo(lx - 2, ly + 8); ctx.lineTo(lx - 14, ly + 52); ctx.lineTo(lx + 34, ly - 14); ctx.lineTo(lx + 2, ly - 14); ctx.closePath(); ctx.fill(); }
    else if (s.logo === 'wheel') { ctx.arc(lx, ly, 42, 0, 7); ctx.stroke(); ctx.lineWidth = 5; for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4; ctx.moveTo(lx + Math.cos(a) * 42, ly + Math.sin(a) * 42); ctx.lineTo(lx - Math.cos(a) * 42, ly - Math.sin(a) * 42); } ctx.stroke(); }
    else if (s.logo === 'cup') { ctx.moveTo(lx - 36, ly - 26); ctx.lineTo(lx + 30, ly - 26); ctx.lineTo(lx + 22, ly + 32); ctx.lineTo(lx - 28, ly + 32); ctx.closePath(); ctx.fill(); ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(lx + 38, ly, 14, -1.2, 1.2); ctx.stroke(); }
    else if (s.logo === 'ridge') { ctx.moveTo(lx - 52, ly + 38); ctx.lineTo(lx - 12, ly - 38); ctx.lineTo(lx + 8, ly - 4); ctx.lineTo(lx + 28, ly - 28); ctx.lineTo(lx + 56, ly + 38); ctx.closePath(); ctx.fill(); }
    else if (s.logo === 'sun') { ctx.arc(lx, ly, 24, 0, 7); ctx.fill(); ctx.lineWidth = 7; ctx.beginPath(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; ctx.moveTo(lx + Math.cos(a) * 34, ly + Math.sin(a) * 34); ctx.lineTo(lx + Math.cos(a) * 50, ly + Math.sin(a) * 50); } ctx.stroke(); }
    else if (s.logo === 'hive') { ctx.lineWidth = 7; for (const [u, v] of [[0, -25], [-24, 16], [24, 16]]) { for (let k = 0; k <= 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; ctx[k ? 'lineTo' : 'moveTo'](lx + u + Math.cos(a) * 25, ly + v + Math.sin(a) * 25); } } ctx.stroke(); }
    else if (s.logo === 'mill') { for (let k = 0; k < 4; k++) { const a = 0.35 + k * Math.PI / 2, p = (r, o) => [lx + Math.cos(a) * r - Math.sin(a) * o, ly + Math.sin(a) * r + Math.cos(a) * o]; ctx.moveTo(...p(6, 0)); ctx.lineTo(...p(52, 0)); ctx.lineTo(...p(52, 17)); ctx.lineTo(...p(16, 17)); ctx.closePath(); } ctx.fill(); }
    else if (s.logo === 'balloon') { ctx.arc(lx, ly - 14, 34, Math.PI * 0.82, Math.PI * 2.18); ctx.lineTo(lx + 9, ly + 30); ctx.lineTo(lx - 9, ly + 30); ctx.closePath(); ctx.fill(); ctx.fillRect(lx - 9, ly + 36, 18, 14); }
    else if (s.logo === 'fish') { ctx.ellipse(lx - 6, ly, 38, 20, 0, 0, 7); ctx.moveTo(lx + 24, ly); ctx.lineTo(lx + 52, ly - 22); ctx.lineTo(lx + 52, ly + 22); ctx.closePath(); ctx.fill(); }
    else if (s.logo === 'star') { for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 20 : 48; ctx[k ? 'lineTo' : 'moveTo'](lx + Math.cos(a) * r, ly + Math.sin(a) * r); } ctx.closePath(); ctx.fill(); }
    else if (s.logo === 'flower') { for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + k * TURN / 5; ctx.moveTo(lx + Math.cos(a) * 26 + 17, ly + Math.sin(a) * 26); ctx.arc(lx + Math.cos(a) * 26, ly + Math.sin(a) * 26, 17, 0, 7); } ctx.fill(); }
    else { for (let k = 0; k < 3; k++) { ctx.moveTo(lx + (k - 1) * 30 + 14, ly); ctx.ellipse(lx + (k - 1) * 30, ly + (k === 1 ? -18 : 0), 15, 30, 0, 0, 7); } ctx.fill(); }
    // name (two lines when long)
    ctx.fillStyle = s.f; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const words = s.n.split(' '), lines = words.length > 2 ? [words.slice(0, 2).join(' '), words.slice(2).join(' ')] : words.length === 2 && s.n.length > 12 ? words : [s.n];
    const maxW = W - 168; let size = lines.length > 1 ? 54 : 64;
    ctx.font = `900 ${size}px ${BOLD}`;
    while (Math.max(...lines.map((l) => ctx.measureText(l).width)) > maxW && size > 20) { size -= 2; ctx.font = `900 ${size}px ${BOLD}`; }
    lines.forEach((l, k) => ctx.fillText(l, x0 + 150, y0 + H / 2 + (k - (lines.length - 1) / 2) * size * 1.02));
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return sent(t);
}
// ------------------------------------------------------------------------------ main
export const SPECTATORS = { low: 130, medium: 300, high: 520 };     // most on show at once

export function createClimbFest(ctx) {
  const { scene, camera, route, features, hf, roadIdx, bIdx, cfg, humans, crowd } = ctx;
  const crossings = ctx.crossings || [], sponsors = ctx.sponsors || SPONSORS;
  const rnd = mulberry32(20260321);
  const tier = cfg.tier;
  const CAP = { low: { bar: 160, conf: 300, R: 150, Rf: 150 }, medium: { bar: 340, conf: 900, R: 190, Rf: 180 }, high: { bar: 700, conf: 1800, R: 260, Rf: 260 } }[tier], NSPEC = SPECTATORS[tier];

  const climbs = detectClimbs(route).filter((c) => !(ctx.quiet && ctx.quiet(c.s0, c.s1)));   // (quiet: a made-up world says where nobody can stand)
  const nameAt = (s) => { const v = new THREE.Vector3(); route.at(s, v); const q = roadIdx.query(v.x, v.z, 3); return q && q.seg.ref.n ? q.seg.ref.n : 'unnamed road'; };
  for (const c of climbs) { c.name = nameAt((c.s0 + c.s1) / 2); console.info(`climb: ${c.name} ${Math.round(c.s0)}-${Math.round(c.s1)} m, ${Math.round(c.len)} m @ ${(c.avg * 100).toFixed(1)}%`); }
  // festival zone: concentrate the party on the steep finish (grade to the summit >= 7 %), at most 560 m
  { const v = new THREE.Vector3(); const yAt = (q) => { route.at(q, v); return v.y; };
    for (const c of climbs) {
      const yE = yAt(c.s1); let z = c.s1 - 150;
      for (let q = c.s1 - 150; q >= c.s0; q -= 10) { const g = (yE - yAt(q)) / (c.s1 - q); if (g >= 0.07) z = q; else if (g < 0.055) break; }
      c.sz = Math.max(c.s0, z, c.s1 - 560);
      console.info(`climb zone: ${c.name} festival from ${Math.round(c.sz)} m`);
    } }
  // (party: where else people stand and cheer, [from, to]: no writing on the road there, and the barriers go on for 40 m as they do after a summit)
  const festive = [...climbs, ...(ctx.party || []).map(([a, b]) => ({ s0: a, sz: a, s1: b, len: b - a, avg: 0, name: 'party', party: true }))];
  const api = { climbs, spans: festive, update() {}, info: { chalk: 0, barriers: 0, spectators: 0 }, chalkS: [] };
  const stand = ctx.stand || [];                 // people already placed by the cross-country dressing (xccourse.js)
  if (!festive.length && !stand.length) return api;

  // ---- road sampling helper (same idea as roads.js / placeRider)
  const q0 = { seg: null, d: 0, t: 0, y: 0 }, qB = { seg: null, d: 0, t: 0, y: 0 };
  const R = { ok: false, cx: 0, cz: 0, cy: 0, tx: 0, tz: 1, nx: 1, nz: 0, hw: 3, pave: 0, verge: 0, side: 0, lift: 0.06, ref: null, br: false };
  function roadAt(x, z, y) {
    const q = roadIdx.query(x, z, 0.3, (s) => DRIVE.has(s.ref.k) && Math.abs((s.ay + s.by) * 0.5 - y) < 2.5, q0);
    if (!q) { R.ok = false; return R; }
    const s = q.seg, dx = s.bx - s.ax, dz = s.bz - s.az, l = Math.hypot(dx, dz) || 1;
    R.ok = true; R.ref = s.ref; R.cx = s.ax + dx * q.t; R.cz = s.az + dz * q.t; R.cy = q.y;
    R.tx = dx / l; R.tz = dz / l; R.nx = R.tz; R.nz = -R.tx;      // lateral normal (side +1 in polyline frame)
    R.hw = (s.ref._w || 5) / 2; R.pave = s.ref._pave || 0; R.verge = s.ref._verge || 0; R.side = s.ref._paveSide || 0;
    const ri = roadInfo(s.ref); R.lift = ri ? ri.lift : 0.06; R.br = !!s.ref.br;
    return R;
  }
  const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();

  // ---- 2. chalk writing (one merged, draped mesh)
  const chalkTex = makeChalkAtlas(rnd);
  {
    const pos = [], uv = [], idx = [];
    const order = CHALK.map((_, i) => i);
    let oi = 0; const shuffle = () => { for (let i = order.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [order[i], order[j]] = [order[j], order[i]]; } };
    shuffle();
    const NX = 12, NY = 3;
    for (const c of climbs) {
      for (let s = c.sz + 20 + rnd() * 20, step = 50; s < c.s1 - 8; s += step) {
        route.at(s - 10, tmpV); const yA = tmpV.y; route.at(s + 10, tmpV); const gl = (tmpV.y - yA) / 20;
        step = (40 + rnd() * 30) * (gl > 0.09 ? 0.55 : 1);
        const m = order[oi++ % order.length]; if (oi % order.length === 0) shuffle();
        route.at(s, tmpV); route.at(s + 2, tmpV2);
        const fx = tmpV2.x - tmpV.x, fz = tmpV2.z - tmpV.z;
        const centre = rnd() < 0.3, symbol = CHALK[m][0] === 's';
        roadAt(tmpV.x, tmpV.z, tmpV.y);
        if (!R.ok) continue;
        // lay the message along the road itself (not the rider's line), facing the way the rider travels
        const dir = R.tx * fx + R.tz * fz >= 0 ? 1 : -1;
        const fwdx = R.tx * dir, fwdz = R.tz * dir, rx = -fwdz, rz = fwdx;
        // fit inside the carriageway: shrink to the road width (keeping its shape), then keep the whole thing off the kerbs
        const usable = Math.max(1.6, 2 * R.hw - 0.7);
        let W = symbol ? 4.4 : 6.2, H = symbol ? 2.8 : 3.5;
        if (W > usable) { H *= usable / W; W = usable; }
        const lim = Math.max(0, R.hw - 0.35 - W / 2);
        const off = centre ? 0 : Math.max(-lim, Math.min(lim, (tmpV.x - R.cx) * rx + (tmpV.z - R.cz) * rz));
        const rcx = R.cx, rcz = R.cz, rhw = R.hw;
        let cx = rcx + rx * off, cz = rcz + rz * off;
        // every corner must still be on this road (bends, junctions, the road narrowing): otherwise shrink, or skip
        let fits = false;
        for (let tries = 0; tries < 3 && !fits; tries++) {
          fits = true;
          for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 1], [0, 0.5], [1, 0.5]]) {
            const x = cx + rx * (u - 0.5) * W + fwdx * v * H, z = cz + rz * (u - 0.5) * W + fwdz * v * H;
            roadAt(x, z, tmpV.y);
            if (!R.ok || Math.abs((x - R.cx) * R.nx + (z - R.cz) * R.nz) > R.hw - 0.2) { fits = false; break; }
          }
          if (!fits) { W *= 0.8; H *= 0.8; cx = rcx + rx * off * 0.5; cz = rcz + rz * off * 0.5; }
        }
        if (!fits || W < 1.4 || rhw < 1) continue;
        const col = m % 4, row = Math.floor(m / 4), o = pos.length / 3;
        for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
          const u = i / NX, v = j / NY;
          const x = cx + rx * (u - 0.5) * W + fwdx * v * H, z = cz + rz * (u - 0.5) * W + fwdz * v * H;
          roadAt(x, z, tmpV.y);
          const y = (surfaceAt(roadIdx, x, z, tmpV.y, liftOf) ?? (R.ok ? R.cy + R.lift : hf.sample(x, z) + 0.07)) + 0.005;   // (thin: wheels roll over it)
          pos.push(x, y, z);
          uv.push((col + u) * 0.25, 1 - (row + 1 - v) * 0.125);
        }
        for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = o + j * (NX + 1) + i, b = a + 1, c2 = a + NX + 1, d = c2 + 1; idx.push(a, b, c2, b, d, c2); }
        api.info.chalk++; api.chalkS.push(s);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const cm = new THREE.MeshStandardMaterial({ map: chalkTex, color: 0xffffff, transparent: true, depthWrite: false, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4, envMapIntensity: 0.7 });
    patchMaterial(cm, { key: 'chalk', fragmentPars: 'uniform float uWet;', fragment: { map_fragment: '$\n diffuseColor.a *= 1.0 - 0.65 * uWet;' } });
    var chalkMesh = new THREE.Mesh(g, cm);
    chalkMesh.frustumCulled = false; chalkMesh.receiveShadow = true; chalkMesh.renderOrder = 4; chalkMesh.name = 'chalk';
    scene.add(chalkMesh);
  }

  // ---- 3/4. barriers + spectators: static placement data
  const bx = [], by = [], bz = [], byaw = [], bban = [], bs = [];
  const SP = { x: [], y: [], z: [], gx: [], gz: [], yaw: [], front: [], bar: [], kid: [], hash: [], sel: [], mate: [] };
  const wallIdx = new SegmentIndex(16); for (const w of features.walls || []) for (let i = 0; i + 1 < w.p.length; i++) wallIdx.add(w.p[i][0], 0, w.p[i][2], w.p[i + 1][0], 0, w.p[i + 1][2], w.k === 'hedge' ? 0.75 : 0.4, w);
  const wq = { seg: null, d: 0, t: 0, y: 0 };
  let lastP = -1;                                   // the person placed just before: some pairs are out together and chat while they wait
  function place(x, y, z, yaw, front, bar, kid, gx, gz) {
    const i = SP.x.length; SP.x.push(x); SP.y.push(y); SP.z.push(z); SP.gx.push(gx); SP.gz.push(gz); SP.yaw.push(yaw); SP.front.push(front); SP.bar.push(bar); SP.kid.push(kid); SP.hash.push(rnd()); SP.sel.push(front ? rnd() * 0.55 : 0.25 + rnd() * 0.75); SP.mate.push(-1);      // sel: low = still there when the crowd is thinned out
    const d = lastP >= 0 ? Math.hypot(SP.x[lastP] - x, SP.z[lastP] - z) : 9;
    if (d < 0.95 && d > 0.45 && SP.mate[lastP] < 0 && rnd() < 0.42) { SP.mate[lastP] = i; SP.mate[i] = lastP; }
    lastP = i;
  }
  const slope = (x, z) => [(hf.sample(x + 0.5, z) - hf.sample(x - 0.5, z)), (hf.sample(x, z + 0.5) - hf.sample(x, z - 0.5))].map((v) => Math.max(-0.35, Math.min(0.35, v)));
  const partyPts = [];
  for (const c of festive) {
    const L = c.s1 - c.sz;
    for (let s = c.sz + 6; s < c.s1 + 40; s += 2.5) {
      route.at(s, tmpV); route.at(s + 2, tmpV2); const ty = tmpV.y;
      let fwx = tmpV2.x - tmpV.x, fwz = tmpV2.z - tmpV.z; const fwl = Math.hypot(fwx, fwz) || 1; fwx /= fwl; fwz /= fwl;
      roadAt(tmpV.x, tmpV.z, ty);
      if (!R.ok || R.br) continue;
      const rr = R.ref;
      // skip junction mouths: another road (or footway) within reach of the barrier line
      const off = R.hw + R.verge + (R.pave > 0 ? 0.35 : 0.7);
      for (const side of [-1, 1]) {
        if (R.side && side !== R.side) continue;          // footway on one side only: barrier on that side
        if (ctx.open && ctx.open(s, side)) continue;      // a made-up world keeps this side free, for the view (side 1: on the left)
        const x = R.cx + R.nx * side * off, z = R.cz + R.nz * side * off;
        const sy = R.pave > 0 ? R.cy + R.lift + (R.verge ? 0.1 : 0.12) : Math.max(R.cy, hf.sample(x, z));
        if (bIdx && bIdx.find(x, z)) continue;
        const o = roadIdx.query(x, z, 2.0, (sg) => sg.ref !== rr, qB);
        if (o) continue;
        let nearX = false;
        for (const cr of crossings) if (Math.hypot(cr.x - x, cr.z - z) < 9) { nearX = true; break; }
        if (nearX) continue;
        const yaw = Math.atan2(-R.nx * side, -R.nz * side);
        bx.push(x); by.push(sy); bz.push(z); byaw.push(yaw); bban.push(((bx.length + (c.s0 | 0)) % sponsors.length)); bs.push(s);
        // spectators behind the barrier: 2-3 rows on the steep parts, 3-4 near the summit, shoulder to shoulder
        const rowsF = 1.6 + 2.4 * sm01(c.s1 - 420, c.s1, s), rows = Math.floor(rowsF + rnd());
        const toRx = -R.nx * side, toRz = -R.nz * side, nx = R.nx * side, nz = R.nz * side, tx = R.tx, tz = R.tz, pave = R.pave;                       // towards the road
        route.at(s + 6, tmpV2); const along = (tmpV2.y - ty) / 6 * (tx * fwx + tz * fwz >= 0 ? 1 : -1);        // how the pavement climbs along the road
        for (let r = 0; r < rows && SP.x.length < 9000; r++) {
          const nP = 4; lastP = -1;
          for (let k = 0; k < nP; k++) {
            if (rnd() < 0.09) { lastP = -1; continue; }                          // the odd gap
            const sl = ((k + 0.5 + (r & 1 ? 0.5 : 0)) / nP - 0.5) * 2.5 + (rnd() - 0.5) * 0.16, back = 0.54 + r * 0.63 + (rnd() - 0.5) * 0.13;
            const sx = x + nx * back + tx * sl, sz = z + nz * back + tz * sl;
            if (bIdx && bIdx.find(sx, sz)) continue;
            if (roadIdx.query(sx, sz, 0.3, (sg) => sg.ref !== rr, qB)) continue;
            if (wallIdx.query(sx, sz, 0, null, wq)) continue;                    // nobody stands in a garden wall or a hedge
            const kid = r === 0 && rnd() < 0.17, onPave = back + 0.35 < pave, gy = hf.sample(sx, sz), py = sy + along * sl;
            const lx = toRx - fwx * (0.2 + rnd() * 0.45) + (rnd() - 0.5) * 0.5, lz = toRz - fwz * (0.2 + rnd() * 0.45) + (rnd() - 0.5) * 0.5;   // roughly at the oncoming riders
            const g = onPave ? [tx * along, tz * along] : slope(sx, sz);
            place(sx, onPave ? py : Math.abs(gy - py) < 0.12 ? Math.max(gy, py) : gy, sz, Math.atan2(lx, lz), r === 0, true, kid, g[0], g[1]);
          }
        }
      }
    }
    // confetti party points: each summit and every ~330 m of the climb
    for (let s = c.s1 - 10; s > c.sz + 100; s -= 300) { route.at(s, tmpV); partyPts.push({ s, x: tmpV.x, y: tmpV.y, z: tmpV.z, summit: s > c.s1 - 20 }); }
  }
  partyPts.sort((a, b) => a.s - b.s);
  lastP = -1;
  for (const p of stand) { const g = slope(p.x, p.z); place(p.x, p.y, p.z, Math.atan2(p.fx + (rnd() - 0.5) * 0.4, p.fz + (rnd() - 0.5) * 0.4), !!p.front, false, !!p.front && rnd() < 0.17, g[0], g[1]); }
  const NB = bx.length, NS = SP.x.length;
  api.info.barriers = NB; api.info.spectators = NS;
  console.info(`climbfest: ${api.info.chalk} chalk messages, ${NB} barrier panels, ${NS} spectators, ${partyPts.length} confetti spots`);

  // climb proximity boxes (visibility gating)
  const boxes = festive.map((c) => { const b = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 }; for (let s = c.sz - 40; s <= c.s1 + 60; s += 20) { route.at(s, tmpV); b.x0 = Math.min(b.x0, tmpV.x); b.x1 = Math.max(b.x1, tmpV.x); b.z0 = Math.min(b.z0, tmpV.z); b.z1 = Math.max(b.z1, tmpV.z); } return b; });
  if (stand.length) { const b = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 }; for (const p of stand) { b.x0 = Math.min(b.x0, p.x); b.x1 = Math.max(b.x1, p.x); b.z0 = Math.min(b.z0, p.z); b.z1 = Math.max(b.z1, p.z); } boxes.push(b); }
  const PAD = 420;
  const nearClimb = (p) => { for (const b of boxes) if (p.x > b.x0 - PAD && p.x < b.x1 + PAD && p.z > b.z0 - PAD && p.z < b.z1 + PAD) return true; return false; };

  // ---- barrier mesh (instanced)
  const banTex = makeBannerAtlas(sponsors);
  const barGeo = (() => {
    const mk = (g, kind) => { const n = g.attributes.position.count; g.setAttribute('aKind', new THREE.Float32BufferAttribute(new Float32Array(n).fill(kind), 1)); g.setAttribute('aUv', g.attributes.uv.clone()); g.deleteAttribute('uv'); return g; };
    const parts = [];
    const box = (w, h, d, x, y, z) => parts.push(mk(new THREE.BoxGeometry(w, h, d).translate(x, y, z), 0));
    box(2.3, 0.045, 0.045, 0, 1.08, 0); box(2.3, 0.035, 0.035, 0, 0.3, 0);
    for (const sx of [-1.13, 1.13]) { box(0.045, 1.1, 0.045, sx, 0.55, 0); box(0.05, 0.04, 0.8, sx * 0.93, 0.025, 0); }
    parts.push(mk(new THREE.PlaneGeometry(2.24, 0.76).translate(0, 0.69, 0.03), 1));
    parts.push(mk(new THREE.PlaneGeometry(2.24, 0.76).rotateY(Math.PI).translate(0, 0.69, -0.03), 2));
    return mergeGeometries(parts);
  })();
  barGeo.setAttribute('aBan', new THREE.InstancedBufferAttribute(new Float32Array(CAP.bar), 1));
  const barMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.35, side: THREE.DoubleSide, envMapIntensity: 0.9 });
  patchMaterial(barMat, {
    key: 'barriers', uniforms: { uBan: { value: banTex } },
    vertexPars: 'attribute float aKind; attribute vec2 aUv; attribute float aBan; varying float vKind; varying vec2 vBU;',
    vertex: { begin_vertex: '$\n vKind = aKind; vec2 cell = vec2(mod(aBan, 4.0), floor(aBan / 4.0)); vBU = vec2((cell.x * 512.0 + aUv.x * 512.0) / 2048.0, 1.0 - (cell.y * 256.0 + (1.0 - aUv.y) * 188.0) / 512.0);' },
    fragmentPars: 'uniform sampler2D uBan; varying float vKind; varying vec2 vBU;',
    fragment: { map_fragment: 'vec3 bc = vKind < 0.5 ? vec3(0.42, 0.44, 0.47) : vKind < 1.5 ? texture2D(uBan, vBU).rgb : vec3(0.82);\n diffuseColor.rgb = bc;' },
  });
  const barMesh = new THREE.InstancedMesh(barGeo, barMat, CAP.bar);
  barMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); barMesh.frustumCulled = false; barMesh.castShadow = tier !== 'low'; barMesh.receiveShadow = true; barMesh.count = 0; barMesh.name = 'barriers';
  scene.add(barMesh);

  // ---- 5. confetti: cannon bursts from the crowd + paper "showers" over the road ahead of the rider, plus streamers
  const NBUR = 8;
  const bursts = Array.from({ length: NBUR }, () => new THREE.Vector4(0, -9999, 0, -100));
  const bkind = new Array(NBUR).fill(0);
  const cT = { value: 0 };
  const confGeo = new THREE.InstancedBufferGeometry();
  { const p = new THREE.PlaneGeometry(1, 1); confGeo.setIndex(p.index); confGeo.setAttribute('position', p.attributes.position);
    const a = new Float32Array(CAP.conf * 4); for (let i = 0; i < a.length; i++) a[i] = rnd();
    confGeo.setAttribute('aS', new THREE.InstancedBufferAttribute(a, 4)); confGeo.instanceCount = CAP.conf; }
  const confMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uCT: cT, uBursts: { value: bursts }, uBK: { value: bkind }, uWind: U.uWind, uSunDir: U.uSunDir },
    vertexShader: `
      attribute vec4 aS; uniform float uCT; uniform vec4 uBursts[${NBUR}]; uniform float uBK[${NBUR}]; uniform vec2 uWind; uniform vec3 uSunDir;
      varying vec3 vC;
      vec3 pal(float h) { h = fract(h) * 8.0; return h < 1.0 ? vec3(1.0,0.12,0.1) : h < 2.0 ? vec3(1.0,0.8,0.02) : h < 3.0 ? vec3(0.05,0.45,1.0) : h < 4.0 ? vec3(0.08,0.9,0.22) : h < 5.0 ? vec3(1.0,0.25,0.75) : h < 6.0 ? vec3(1.0,1.0,1.0) : h < 7.0 ? vec3(0.65,0.25,1.0) : vec3(1.0,0.5,0.0); }
      void main() {
        int bi = int(aS.w * ${NBUR}.0 * 0.9999);
        vec4 B = uBursts[bi];
        float kind = uBK[bi];
        float h = fract(aS.x * 91.7 + aS.y * 13.3);
        bool streamer = h < 0.2;
        float age = uCT - B.w - (kind > 0.5 ? aS.y * 0.9 : 0.0);
        if (age < 0.0 || age > 7.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vec3 p;
        float ang = aS.x * 6.2831;
        if (kind < 0.5) {
          float sp = 1.5 + aS.y * 6.0, k = 1.1, f = (1.0 - exp(-k * age)) / k;
          p = B.xyz + vec3(cos(ang) * sp * f, (5.5 + aS.z * 7.0) * f - 1.1 * age, sin(ang) * sp * f);
        } else {
          float r = sqrt(aS.z) * 5.5;
          p = B.xyz + vec3(cos(ang) * r, 3.5 + aS.x * 3.0 - 1.15 * age, sin(ang) * r);
        }
        p.xz += vec2(sin(age * 3.1 + aS.x * 30.0), cos(age * 2.7 + aS.y * 30.0)) * 0.3 * min(age, 2.5) + uWind * 0.35 * age;
        p.y = max(p.y, B.y - 2.2 + 0.03);
        float fade = 1.0 - smoothstep(6.6, 7.5, age);
        float a1 = age * (5.0 + aS.y * 8.0) + aS.x * 20.0, a2 = age * (3.0 + aS.z * 7.0) + aS.y * 20.0;
        vec2 sz = streamer ? vec2(0.05, 0.85 + aS.z * 0.6) : vec2(0.22 + aS.z * 0.2);
        vec3 q = vec3(position.xy * sz * fade, 0.0);
        if (streamer) q.x += sin(position.y * 6.0 + age * 9.0 + aS.x * 10.0) * 0.07 * fade;   // wavy ribbon
        q = vec3(q.x * cos(a1) - q.z * sin(a1), q.y, q.x * sin(a1) + q.z * cos(a1));
        q = vec3(q.x, q.y * cos(a2) - q.z * sin(a2), q.y * sin(a2) + q.z * cos(a2));
        // paper catches the light: brightness follows how squarely the sheet faces the sun, plus a glint
        vec3 nrm = normalize(vec3(sin(a2) * sin(a1), cos(a2), sin(a2) * cos(a1)));
        float lit = abs(dot(nrm, uSunDir));
        vC = pal(aS.y * 7.77 + aS.z * 3.1) * (0.7 + 0.55 * lit) + vec3(1.0) * pow(lit, 24.0) * 0.9;
        gl_Position = projectionMatrix * viewMatrix * vec4(p + q, 1.0);
      }`,
    fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }',
  });
  const confMesh = new THREE.Mesh(confGeo, confMat);
  confMesh.frustumCulled = false; confMesh.visible = false; confMesh.name = 'confetti';
  scene.add(confMesh);

  // ---- selection of the nearby barriers / spectators (rebuilt only when the camera has moved)
  const act = new Int32Array(CAP.bar + 8), pk = new Float32Array(NS + 1), actor = new Array(NS).fill(null), shown = []; let clockNow = 0;
  const lastCam = new THREE.Vector3(1e9, 0, 1e9), dir = new THREE.Vector3(), lastDir = new THREE.Vector3();
  let lastRain = -1, cClock = 0, slot = 0, prevS = -1, lastBurstEnd = 0, frame = 0;
  const bArr = barMesh.instanceMatrix.array;
  const banA = barGeo.attributes.aBan.array;
  function rebuild(cam, rain) {
    // barriers
    let r2 = CAP.R * CAP.R, n = 0;
    for (let pass = 0; pass < 6; pass++) {
      n = 0;
      for (let i = 0; i < NB; i++) { const dx = bx[i] - cam.x, dz = bz[i] - cam.z; if (dx * dx + dz * dz < r2) { if (n >= CAP.bar) { n = CAP.bar + 1; break; } act[n++] = i; } }
      if (n <= CAP.bar) break; r2 *= 0.7;
    }
    n = Math.min(n, CAP.bar);
    for (let k = 0; k < n; k++) { const i = act[k]; setPose(bArr, k * 16, bx[i], by[i], bz[i], byaw[i], 0); banA[k] = bban[i]; }
    barMesh.count = n; barMesh.instanceMatrix.needsUpdate = true; barGeo.attributes.aBan.needsUpdate = true;
    // spectators: shoulder to shoulder close by; further off, where they overlap anyway, the back rows thin out (and behind the camera). Fewer in rain.
    if (!humans) return;
    const keep = 1 - 0.7 * Math.min(1, rain * 1.2), RF = CAP.Rf * CAP.Rf; let cnt = 0;
    for (let i = 0; i < NS; i++) {
      pk[i] = -1; if (SP.hash[i] > keep) continue; const dx = SP.x[i] - cam.x, dz = SP.z[i] - cam.z, d2 = dx * dx + dz * dz;
      if (d2 < RF) { pk[i] = (dx * dir.x + dz * dir.z < -4 ? 0.3 : 1) / (1 + d2 / 576); cnt++; }
    }
    let k = 1e4; if (cnt > NSPEC) { let lo = 0, hi = 200; for (let it = 0; it < 16; it++) { k = (lo + hi) * 0.5; let e = 0; for (let i = 0; i < NS; i++) if (SP.sel[i] <= k * pk[i]) e++; if (e > NSPEC * 0.92) hi = k; else lo = k; } k = lo; }
    api.dense = k;                                                          // everybody within about 24 * sqrt(k - 1) metres is there
    // whoever is already out there stays a little longer, so nobody pops in and out
    for (let j = shown.length - 1; j >= 0; j--) { const i = shown[j]; if (pk[i] < 0 || SP.sel[i] > 1.3 * k * pk[i]) { humans.release(actor[i]); actor[i] = null; shown.splice(j, 1); } }
    // (but not in the place of somebody nearer: with all the places taken, those furthest off go first)
    let over = shown.length - NSPEC; for (let i = 0; i < NS; i++) if (!actor[i] && pk[i] >= 0 && SP.sel[i] <= k * pk[i]) over++;
    if (over > 0) for (const i of shown.filter((i) => SP.sel[i] > k * pk[i]).sort((p, q) => SP.sel[q] / pk[q] - SP.sel[p] / pk[p]).slice(0, over)) { humans.release(actor[i]); actor[i] = null; shown.splice(shown.indexOf(i), 1); }
    for (let i = 0; i < NS && shown.length < NSPEC; i++) {
      if (actor[i] || pk[i] < 0 || SP.sel[i] > k * pk[i]) continue;
      const a = humans.claim(); if (!a) break; const m = SP.mate[i];
      crowd.spectator(a, { i, x: SP.x[i], y: SP.y[i], z: SP.z[i], gx: SP.gx[i], gz: SP.gz[i], yaw: SP.yaw[i], front: SP.front[i], bar: SP.bar[i], kid: SP.kid[i], mate: m < 0 || pk[m] < 0 ? null : { x: SP.x[m], z: SP.z[m], first: i < m } }, clockNow);
      actor[i] = a; shown.push(i);
    }
  }
  function clearCrowd() { for (const i of shown) { humans.release(actor[i]); actor[i] = null; } shown.length = 0; }
  function fireBurst(x, y, z, kind = 0) { const b = bursts[slot]; bkind[slot] = kind; slot = (slot + 1) % NBUR; b.set(x, y + 2.4, z, cClock); lastBurstEnd = cClock + 8.4; }
  function burstAt(pp, dir = 1) {   // dir: -1 for a rider who comes from the other side
    roadAt(pp.x, pp.z, pp.y);
    if (!R.ok) { fireBurst(pp.x, pp.y, pp.z); return; }
    const off = R.hw + R.verge + (R.pave > 0 ? 1.3 : 1.6);
    fireBurst(R.cx + R.nx * off, R.cy + R.lift + 0.1, R.cz + R.nz * off);
    fireBurst(R.cx - R.nx * off, R.cy + R.lift + 0.1, R.cz - R.nz * off);
    for (const d of [4, 14, 26]) { route.at(pp.s + d * dir, tmpV); fireBurst(tmpV.x, tmpV.y + 0.2, tmpV.z, 1); }   // paper showers over the road ahead
    route.at(pp.s + 9 * dir, tmpV); fireBurst(tmpV.x, tmpV.y + 0.3, tmpV.z, 0);                                   // popper
  }

  api.update = function update(dt, paused, riderPos, s, people = 0) {      // people: the clock everybody moves by (main.js)
    clockNow = people;
    frame++;
    if (!paused) cClock += dt;
    cT.value = cClock;
    const near = nearClimb(camera.position);
    chalkMesh.visible = near; barMesh.visible = near;
    confMesh.visible = near && cClock < lastBurstEnd;
    if (!near) { lastCam.set(1e9, 0, 1e9); prevS = s; if (shown.length) clearCrowd(); return; }
    const rain = U.uRain.value;
    camera.getWorldDirection(dir); dir.y = 0; dir.normalize();
    if (lastCam.distanceToSquared(camera.position) > 144 || lastDir.dot(dir) < 0.88 || Math.abs(rain - lastRain) > 0.08) {
      lastCam.copy(camera.position); lastDir.copy(dir); lastRain = rain; rebuild(camera.position, rain);
    }
    // confetti when the rider passes a party spot, whichever way they ride (only motion, not teleports)
    if (!paused && prevS >= 0 && s !== prevS && Math.abs(s - prevS) < 40) {
      const a = Math.min(s, prevS), b = Math.max(s, prevS); for (const pp of partyPts) if (pp.s > a && pp.s <= b) burstAt(pp, Math.sign(s - prevS));
    }
    prevS = s;
    // crowd loudness for the audio layer: nearby spectators (distance-weighted), louder around summits
    if (ctx.crowdHandle) {
      let acc = 0; const px = riderPos.x, pz = riderPos.z;
      for (const i of shown) { const dx = SP.x[i] - px, dz = SP.z[i] - pz, d2 = dx * dx + dz * dz; if (d2 < 6400) acc += Math.exp(-Math.sqrt(d2) / 16); }
      let lv = 1 - Math.exp(-acc / 2.4);
      for (const pp of partyPts) if (pp.summit && Math.abs(pp.s - s) < 140) { lv = Math.min(1, lv * 1.35 + 0.1); break; }
      ctx.crowdHandle.level = paused ? 0 : lv;
    }
  };
  api.burstHere = (x, y, z) => fireBurst(x, y, z);
  api.debugAge = (sec) => { cClock += sec; };   // test hook: advance the confetti clock
  api.bar = { x: bx, y: by, z: bz, yaw: byaw }; api.spec = SP; api.counts = () => ({ spectators: shown.length, bars: barMesh.count }); api.actorOf = (i) => actor[i];
  api.partyPts = partyPts;
  return api;
}
