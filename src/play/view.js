import * as THREE from 'three';
import { SQUARE, GOLD, CLOUD, wattsFor } from './kite.js';
// The sky of Chocolate Kite, drawn on a clear sheet over the ride: the kite flies over the road ahead of the rider, and the chocolate comes in from the right,
// small in the distance and full size where the kite can catch it. Everything is painted once when the game starts and only put in place afterwards, so it costs a weak
// laptop next to nothing.
const TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), LEAD = 9.5, v = new THREE.Vector3(), mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k), rgb = (c, a = 1) => `rgba(${c.map((x) => Math.round(clamp(x, 0, 255))).join()},${a})`;
const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const MILK = { dark: [58, 28, 14], base: [128, 72, 40], light: [196, 128, 82], edge: 'rgba(38,17,8,0.95)', glow: 'rgba(255,236,205,0.42)' }, GOLDEN = { dark: [140, 82, 6], base: [246, 184, 52], light: [255, 246, 200], edge: 'rgba(96,52,2,0.95)', glow: 'rgba(255,221,120,0.75)' };

// one square of chocolate, turned a little round its upright: a slab with a raised middle, lit from the upper left
function square(px, yaw, pal) {
  const [c, g] = sheet(px, px), cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(0.3), st = Math.sin(0.3), S = px * 0.62, turn = ([x, y, z]) => { const X = x * cy + z * sy, Z = -x * sy + z * cy; return [X, y * ct - Z * st, y * st + Z * ct]; }, at = (p) => { const k = 1 / (1 - p[2] * 0.22); return [px / 2 + p[0] * S * k, px / 2 - p[1] * S * k]; };
  const a = 0.5, b = 0.31, F = 0.15, U = 0.27, B = -0.17, o = [[-a, a], [a, a], [a, -a], [-a, -a]], q = [[-b, b], [b, b], [b, -b], [-b, -b]], faces = [];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; faces.push([[...o[i], B], [...o[j], B], [...o[j], F], [...o[i], F]]); } for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; faces.push([[...o[i], F], [...o[j], F], [...q[j], U], [...q[i], U]]); } faces.push(q.map((p) => [...p, U]));
  const lit = faces.map((f) => { const P = f.map(turn), u = P[1].map((x, i) => x - P[0][i]), w = P[3].map((x, i) => x - P[0][i]); let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = -Math.hypot(...n) || 1; n = n.map((x) => x / l); if (n[2] < 0) n = n.map((x) => (faces.indexOf(f) < 4 ? x : -x)); return { P, n, z: P.reduce((s, p) => s + p[2], 0) / 4 }; });
  const draw = (P) => { g.beginPath(); P.forEach((p, i) => { const [x, y] = at(p); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); }; g.lineJoin = 'round';
  const halo = g.createRadialGradient(px / 2, px / 2, px * 0.2, px / 2, px / 2, px * 0.5); halo.addColorStop(0, pal.glow); halo.addColorStop(1, 'rgba(255,240,215,0)'); g.fillStyle = halo; g.fillRect(0, 0, px, px);
  const seen = lit.filter((f) => f.n[2] > 0.01).sort((x, y) => x.z - y.z); g.strokeStyle = pal.edge; g.lineWidth = px * 0.05; for (const f of seen) { draw(f.P); g.stroke(); }
  for (const f of seen) { const L = clamp(f.n[0] * -0.42 + f.n[1] * 0.62 + f.n[2] * 0.66, 0, 1), k = 0.12 + 0.88 * L, col = k < 0.62 ? mix(pal.dark, pal.base, k / 0.62) : mix(pal.base, pal.light, (k - 0.62) / 0.38 * 0.75); draw(f.P); g.fillStyle = rgb(col); g.fill(); g.strokeStyle = rgb(col); g.lineWidth = px * 0.012; g.stroke(); }
  const top = lit[8].P.map(at), [x0, y0] = top[0], [x1, y1] = top[1], [x3, y3] = top[3], sh = g.createLinearGradient(x0, y0, (x1 + x3) / 2, (y1 + y3) / 2); sh.addColorStop(0, rgb(pal.light, 0.75)); sh.addColorStop(0.45, rgb(pal.light, 0.12)); sh.addColorStop(1, rgb(pal.light, 0)); draw(lit[8].P); g.fillStyle = sh; g.fill();   // (the shine)
  return c;
}
const kiteAt = { T: [128, 14], R: [226, 122], B: [128, 306], L: [30, 122], C: [128, 122] };
function kite(wet) {
  const [c, g] = sheet(256, 320), P = kiteAt, face = (a, b, col, to) => { const G = g.createLinearGradient(...a, ...b); G.addColorStop(0, col); G.addColorStop(1, to); g.beginPath(); g.moveTo(...P.C); g.lineTo(...a); g.lineTo(...b); g.closePath(); g.fillStyle = G; g.fill(); };
  const outline = () => { g.beginPath(); g.moveTo(...P.T); g.quadraticCurveTo(184, 62, ...P.R); g.quadraticCurveTo(184, 222, ...P.B); g.quadraticCurveTo(72, 222, ...P.L); g.quadraticCurveTo(72, 62, ...P.T); g.closePath(); }; g.lineJoin = 'round';
  g.save(); g.shadowColor = 'rgba(8,14,26,0.55)'; g.shadowBlur = 12; g.shadowOffsetY = 4; outline(); g.fillStyle = '#ff8f2e'; g.fill(); g.restore(); g.save(); outline(); g.clip();
  face(P.L, P.T, '#ff9a2e', '#ffc25e'); face(P.T, P.R, '#fff2d6', '#ffd68c'); face(P.R, P.B, '#ff7d22', '#e65a12'); face(P.B, P.L, '#1f3a6e', '#33589c');
  g.globalAlpha = 0.09; g.strokeStyle = '#fff'; g.lineWidth = 1; for (let i = -320; i < 320; i += 7) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 320, 320); g.moveTo(i + 320, 0); g.lineTo(i, 320); g.stroke(); } g.globalAlpha = 1;   // (the weave)
  const s = g.createLinearGradient(40, 30, 200, 280); s.addColorStop(0, 'rgba(255,255,255,0.38)'); s.addColorStop(0.4, 'rgba(255,255,255,0)'); s.addColorStop(1, 'rgba(30,10,0,0.28)'); g.fillStyle = s; g.fillRect(0, 0, 256, 320); if (wet) { g.fillStyle = 'rgba(38,58,92,0.55)'; g.fillRect(0, 0, 256, 320); } g.restore();
  g.strokeStyle = 'rgba(66,34,14,0.9)'; g.lineWidth = 5; g.beginPath(); g.moveTo(...P.T); g.lineTo(...P.B); g.moveTo(...P.L); g.quadraticCurveTo(128, 104, ...P.R); g.stroke(); g.strokeStyle = 'rgba(255,220,170,0.6)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(126, 18); g.lineTo(126, 300); g.stroke();   // (the sticks)
  outline(); g.strokeStyle = 'rgba(48,24,10,0.9)'; g.lineWidth = 4.5; g.stroke(); return c;
}
function cloud() {
  const [c, g] = sheet(260, 180), puffs = [[70, 96, 44], [118, 70, 54], [170, 80, 48], [206, 104, 36], [100, 112, 42], [150, 114, 44]]; const halo = g.createRadialGradient(130, 92, 40, 130, 92, 128); halo.addColorStop(0, 'rgba(20,28,44,0.5)'); halo.addColorStop(1, 'rgba(20,28,44,0)'); g.fillStyle = halo; g.fillRect(0, 0, 260, 180);
  for (const [x, y, r] of puffs) { const G = g.createRadialGradient(x - r * 0.35, y - r * 0.5, r * 0.1, x, y, r); G.addColorStop(0, '#a3b0c4'); G.addColorStop(0.55, '#66758d'); G.addColorStop(1, '#3d4a61'); g.fillStyle = G; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
  for (const [x, y, r] of puffs.slice(0, 4)) { const G = g.createRadialGradient(x - r * 0.3, y - r * 0.55, 0, x - r * 0.3, y - r * 0.55, r * 0.75); G.addColorStop(0, 'rgba(214,224,238,0.55)'); G.addColorStop(1, 'rgba(214,224,238,0)'); g.fillStyle = G; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); } return c;
}
function star(size) { const [c, g] = sheet(size, size), r = size / 2; g.translate(r, r); g.fillStyle = 'rgba(255,250,225,0.95)'; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, k = i % 2 ? r * 0.13 : r * 0.96; g.lineTo(Math.cos(a) * k, Math.sin(a) * k); } g.closePath(); g.fill(); return c; }

export class KiteView {
  constructor(canvas) { this.cv = canvas; this.g = canvas.getContext('2d'); this.art = null; this.bits = []; this.words = []; this.clock = 0; this.lean = 0; this.tail = 0; this.calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches; this.dirty = false; }
  // painted when the game starts, not before: people who never play do not wait for it
  prepare() { if (this.art) return; const N = 13, look = (pal) => Array.from({ length: N }, (_, i) => square(112, (i / (N - 1) - 0.5) * 1.25, pal)); this.art = { N, [SQUARE]: look(MILK), [GOLD]: look(GOLDEN), kite: kite(false), wet: kite(true), cloud: cloud(), star: star(48) }; }
  _size() { const w = window.innerWidth, h = window.innerHeight, d = Math.min(window.devicePixelRatio || 1, 1.75), W = Math.round(w * d), H = Math.round(h * d); if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; } this.w = w; this.h = h; this.d = d; this.unit = clamp(Math.min(h * 0.9, w * 1.5), 380, 900); }
  clear() { if (!this.dirty) return; this.dirty = false; this.g.setTransform(1, 0, 0, 1, 0, 0); this.g.clearRect(0, 0, this.cv.width, this.cv.height); }
  reset() { this.bits.length = 0; this.words.length = 0; this.x0 = this.base = null; }
  // where something is to be seen that the kite meets in `soon` seconds, at height h. It comes in from the right, out of the distance: straight down the road it
  // would be hidden behind the kite just when you need to see it
  place(soon, h) { const q = clamp(soon / this.ahead, -0.25, 1.1), k = 1 - 0.42 * Math.max(0, q) + 0.5 * Math.max(0, -q); return [this.x0 + q * this.wide, this.base - (1 - 0.40 * Math.max(0, q)) * (this.low + h * this.high), k]; }
  // round: kite.js; E: { cam, route, s, y (road at the rider), back (camera to rider, m), hand: point the string starts from, speed, top: free from here (px) }
  draw(round, E, dt, ready = true) {
    this.prepare(); this._size(); const { g, unit: U, art } = this; this.clock += dt; this.E = E; this.dirty = true; g.setTransform(this.d, 0, 0, this.d, 0, 0); g.clearRect(0, 0, this.w, this.h);
    E.f = this.h / 2 / Math.tan(E.cam.fov * Math.PI / 360); const e = E.cam.matrixWorld.elements, pitch = Math.asin(clamp(-e[9], -1, 1)), sky = this.h / 2 + E.f * Math.tan(clamp(pitch, -0.6, 0.6)), r = E.route, slim = this.w < this.h * 0.8;
    // the kite is over the road some metres ahead: it goes a little with the bends and the hills. From there up to the numbers at the top is its sky
    r.at(r.closed ? r.advance(E.s, LEAD) : Math.min(r.length - 0.5, E.s + LEAD), v); const up = clamp((v.y - E.y) / (E.back + LEAD), -0.10, 0.16); v.applyMatrix4(E.cam.matrixWorldInverse); const bend = v.z < -1 ? Math.tanh(E.f * v.x / -v.z / (this.w * 0.3)) : 0, x0 = this.w * ((slim ? 0.33 : 0.42) + bend * (slim ? 0.05 : 0.07)); this.x0 = this.x0 == null ? x0 : this.x0 + (x0 - this.x0) * (1 - Math.exp(-dt * 3)); this.wide = this.w * (slim ? 0.98 : 0.95) - this.x0;
    const base = sky - E.f * up; this.base = this.base == null ? base : this.base + (base - this.base) * (1 - Math.exp(-dt * 5)); this.low = U * 0.055; this.high = Math.max(U * 0.2, this.base - this.low - E.top - U * 0.075); this.ahead = round.K.ahead * (slim ? 0.8 : 1);
    const K = round.K, big = U * 0.066, end = this.ahead, items = round.items, list = [];
    for (let i = Math.max(0, round.next - 14); i < items.length; i++) { const o = items[i], far = o.t - round.t; if (far > end) break; if (o.got != null || (o.hit != null && o.k === CLOUD && round.t - o.hit > 0.5)) continue; const past = round.t - o.t; if (past > 0.4) continue; const [x, y, k] = this.place(far, o.h); list.push([o, i, x, y, k, clamp((end - far) / end * 6, 0, 1) * (past > 0 ? 1 - past / 0.4 : 1), far]); }
    if (ready) {   // a thin thread through what comes next: the way to fly
      g.lineWidth = 1.5; g.setLineDash([2, 6]); g.lineCap = 'round'; for (let j = 1; j < list.length; j++) { const a = list[j - 1], b = list[j]; if (a[0].k === CLOUD || b[0].k === CLOUD || b[0].t - a[0].t > K.gap * 1.4 || b[0].t - a[0].t < 0.01 || b[0].t - a[0].t < K.gap * 0.7 || a[6] < 0) continue; g.strokeStyle = `rgba(255,240,210,${(0.6 * Math.min(a[5], b[5])).toFixed(2)})`; g.beginPath(); g.moveTo(a[2], a[3]); g.lineTo(b[2], b[3]); g.stroke(); } g.setLineDash([]);
      for (let j = list.length - 1; j >= 0; j--) {
        const [o, i, x, y, k, a, far] = list[j]; g.globalAlpha = a * (o.lost != null ? 0.5 : 1);
        if (o.k === CLOUD) { const w = big * 2.5 * k, h = w * 180 / 260; g.drawImage(art.cloud, x - w / 2, y - h * 0.52, w, h); g.strokeStyle = 'rgba(190,212,240,0.8)'; g.lineWidth = Math.max(1, 1.6 * k); g.beginPath(); for (let n = 0; n < 5; n++) { const q = (this.clock * 1.7 + n * 0.37) % 1, rx = x + (n - 2) * w * 0.13, ry = y + h * (0.24 + q * 0.42); g.moveTo(rx, ry); g.lineTo(rx - w * 0.02, ry + h * 0.1); } g.stroke(); continue; }
        const sway = this.calm ? 0.3 : Math.sin(this.clock * 2.1 + i * 0.55), f = Math.round((sway * 0.5 + 0.5) * (art.N - 1)), w = big * (o.k === GOLD ? 1.95 : 1.62) * k; g.drawImage(art[o.k][f], x - w / 2, y - w / 2, w, w);
        if (o.k === GOLD && !this.calm) { const q = (this.clock * 0.9 + i * 0.31) % 1, s = w * 0.42 * Math.sin(q * Math.PI); g.drawImage(art.star, x + w * 0.16 - s / 2, y - w * 0.2 - s / 2, s, s); }
      }
      g.globalAlpha = 1;
    }
    this._kite(round, E, dt, U); this._fx(dt, U);
  }
  _kite(round, E, dt, U) {
    const { g, art } = this, [x0, y] = this.place(0, round.h); const x = x0 + (this.calm ? 0 : Math.sin(this.clock * 1.3) * U * 0.008), wind = this.calm ? 0 : Math.sin(this.clock * 2.3) * 0.05 + Math.sin(this.clock * 3.9 + 1) * 0.03;
    this.lean += (0.10 + clamp(round.v * 0.16, -0.16, 0.16) + wind - this.lean) * (1 - Math.exp(-dt * 6)); const H = U * 0.132, W = H * 0.8, yy = y; this.at = [x, yy];
    // the string, from in front of the rider up to the middle of the kite
    v.copy(E.hand).applyMatrix4(E.cam.matrixWorldInverse); if (v.z < -0.5) { const hx = this.w / 2 + E.f * v.x / -v.z, hy = this.h / 2 - E.f * v.y / -v.z, mx = (hx + x) / 2 + (x - hx) * 0.1, my = (hy + yy) / 2 + U * 0.03, G = g.createLinearGradient(hx, hy, x, yy); G.addColorStop(0, 'rgba(255,255,255,0)'); G.addColorStop(0.25, 'rgba(255,255,255,0.85)'); G.addColorStop(1, 'rgba(255,255,255,0.95)'); g.strokeStyle = 'rgba(20,26,40,0.28)'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(hx, hy); g.quadraticCurveTo(mx, my, x, yy); g.stroke(); g.strokeStyle = G; g.lineWidth = 1.3; g.stroke(); }
    // the tail with its bows, always a little late
    g.save(); g.translate(x, yy); g.rotate(this.lean); const bx = 0, by = H * 0.56; g.restore(); const c = Math.cos(this.lean), s = Math.sin(this.lean), tx = x + bx * c - by * s, ty = yy + bx * s + by * c, L = H * 1.05, P = []; this.tail += (this.lean - this.tail) * (1 - Math.exp(-dt * 2.4)); for (let i = 0; i <= 12; i++) { const u = i / 12, w = this.calm ? 0 : Math.sin(this.clock * 4.6 - u * 5.5) * u * H * 0.13; P.push([tx - Math.sin(this.tail + u * (this.tail - this.lean) * 1.5) * u * L + w, ty + Math.cos(this.tail) * u * L * (0.92 - 0.25 * clamp(round.v, -0.6, 0.8))]); }
    g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = 'rgba(60,30,12,0.9)'; g.lineWidth = 2; g.beginPath(); P.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke();
    for (let i = 3; i <= 12; i += 3) { const [px, py] = P[i], [qx, qy] = P[i - 1], a = Math.atan2(py - qy, px - qx) + Math.PI / 2, b = H * 0.085; g.save(); g.translate(px, py); g.rotate(a); for (const m of [-1, 1]) { g.beginPath(); g.moveTo(0, 0); g.lineTo(m * b * 1.35, -b * 0.8); g.lineTo(m * b * 1.35, b * 0.8); g.closePath(); g.fillStyle = (i / 3) % 2 ? '#ff8f2e' : '#fff0d2'; g.fill(); g.strokeStyle = 'rgba(60,30,12,0.75)'; g.lineWidth = 1; g.stroke(); } g.restore(); }
    g.save(); g.translate(x, yy); g.rotate(this.lean); g.drawImage(round.wet > 0 ? art.wet : art.kite, -W / 2, -H * 0.44, W, H); g.restore();
    if (round.wet > 0 && !this.calm && Math.random() < dt * 22) this.bits.push({ x: x + (Math.random() - 0.5) * W * 0.7, y: yy + H * 0.2, vx: 0, vy: U * 0.1, r: U * 0.004, c: 'rgba(176,206,244,0.9)', t: 0, n: 0.6 });
  }
  // what happened in the game, for the eye
  tell(e, round) {
    const U = this.unit || 600, o = round.items[e.i], [x, y] = this.at || [this.w / 2, this.h / 2]; if (!o) return;
    if (e.k === 'got') { const yy = this.place(0, o.h)[1], n = this.calm ? 0 : e.gold ? 12 : 6; for (let i = 0; i < n; i++) { const a = Math.random() * TAU, q = U * (0.12 + Math.random() * 0.2); this.bits.push({ x, y: yy, vx: Math.cos(a) * q, vy: Math.sin(a) * q - U * 0.12, r: U * (0.003 + Math.random() * 0.005), c: e.gold ? '#ffd65a' : i % 3 ? '#7a4526' : '#c98f5e', t: 0, n: 0.55 + Math.random() * 0.25 }); } this.words.push({ x: x - U * 0.075, y: yy, s: '+' + e.pts, z: e.gold ? 22 : 16, c: e.gold ? '#ffe08a' : '#fff', t: 0, n: 0.7 }); if (e.whole) this.words.push({ x, y: y - U * 0.085, s: 'Whole bar!', z: 24, c: '#ffcf6b', t: 0, n: 1.1 }); }
    if (e.k === 'wet') { for (let i = 0; i < 16; i++) { const a = Math.random() * TAU, q = U * (0.1 + Math.random() * 0.25); this.bits.push({ x, y, vx: Math.cos(a) * q, vy: Math.sin(a) * q, r: U * 0.005, c: 'rgba(170,204,246,0.95)', t: 0, n: 0.6 }); } this.words.push({ x, y: y - U * 0.1, s: 'Wet!', z: 24, c: '#bcd6ff', t: 0, n: 1 }); }
  }
  _fx(dt, U) {
    const { g } = this; for (const b of this.bits) { b.t += dt; b.vy += U * 0.9 * dt; b.x += b.vx * dt; b.y += b.vy * dt; g.globalAlpha = clamp((b.n - b.t) / 0.25, 0, 1); g.fillStyle = b.c; g.beginPath(); g.arc(b.x, b.y, b.r, 0, TAU); g.fill(); } this.bits = this.bits.filter((b) => b.t < b.n);
    g.textAlign = 'center'; g.lineJoin = 'round'; for (const w of this.words) { w.t += dt; const k = w.t / w.n, z = w.z * (U / 640) * (0.8 + 0.2 * Math.min(1, w.t * 9)); g.globalAlpha = clamp((1 - k) * 2.5, 0, 1); g.font = `800 ${z.toFixed(1)}px ${this.font || (this.font = getComputedStyle(document.body).fontFamily)}`; g.lineWidth = z * 0.22; g.strokeStyle = 'rgba(16,22,36,0.75)'; g.strokeText(w.s, w.x, w.y - k * U * 0.05); g.fillStyle = w.c; g.fillText(w.s, w.x, w.y - k * U * 0.05); } this.words = this.words.filter((w) => w.t < w.n); g.globalAlpha = 1;
  }
}
// the next height worth flying to, as watts (for people who ride by the numbers)
export function nextWatts(round) { const o = round.items.slice(round.next, round.next + 6).find((x) => x.k !== CLOUD && x.t > round.t + 0.8); return o ? Math.round(wattsFor(o.h, round.base) / 5) * 5 : null; }
