import * as THREE from 'three';
import { sheetPicture } from '../render/diet.js';
import { patchMaterial, OCC_GLSL } from './shared.js';
import { kerbside, drivable as drive } from './kerbside.js';

// =====================================================================================
// Signs beside the ride: the names of the streets it passes, at their corners; give way, speed limits, bends and hills; which way the towns
// round about lie; footpath fingers, bus stops, posts along the outside of a lane's bends; and our own arrows and kilometre boards.
// Everything is drawn into one picture when the ride loads (plain shapes and words, nothing taken from anywhere) and laid out once.
// =====================================================================================
const W = 2048, H = 2048, SANS = 'Arial, Helvetica, Roboto, sans-serif', NARROW = '"Arial Narrow", "Roboto Condensed", Arial, Helvetica, sans-serif';
const PI = Math.PI, clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// ---- the picture: pieces are put on it as they are asked for, on shelves
function sheet(k) {
  const cv = document.createElement('canvas'); cv.width = W * k; cv.height = H * k; const g = cv.getContext('2d'); g.scale(k, k); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#7d8083'; g.fillRect(0, 0, W, H);
  const shelves = [], have = new Map(); let top = 0;
  const get = (key, w, h, draw) => {
    if (have.has(key)) return have.get(key); w = Math.ceil(w); let s = shelves.find((q) => q.h >= h && q.h <= h + 44 && q.x + w + 6 <= W);
    if (!s) { if (top + h + 6 > H) { have.set(key, null); return null; } s = { y: top + 3, h, x: 3 }; top += h + 6; shelves.push(s); }
    const x = s.x, y = s.y; s.x += w + 6; g.save(); g.beginPath(); g.rect(x - 2, y - 2, w + 4, h + 4); g.clip(); g.translate(x, y); draw(g, w, h); g.restore(); const r = [x / W, y / H, w / W, h / H]; have.set(key, r); return r;
  };
  const ink = (c) => { const r = get(c, 24, 24, (g) => { g.fillStyle = c; g.fillRect(-2, -2, 28, 28); }); return r && [r[0] + r[2] / 2, r[1] + r[3] / 2]; };
  const wide = (t, font) => { g.font = font; return g.measureText(t).width; };
  return { cv, get, ink, wide, used: () => top };
}

// ---- shapes (across, down; 0..1), convex, clockwise as seen on the picture
const round = (P, r) => { const o = []; P.forEach((p, i) => { const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length]; const u = (q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + (q[0] - p[0]) * r / l, p[1] + (q[1] - p[1]) * r / l]; }, s = u(a), e = u(b); for (const t of [0, 0.33, 0.67, 1]) { const m = (1 - t) ** 2, n = 2 * t * (1 - t), k = t * t; o.push([s[0] * m + p[0] * n + e[0] * k, s[1] * m + p[1] * n + e[1] * k]); } }); return o; };
const S = {
  box: [[0, 0], [1, 0], [1, 1], [0, 1]], down: round([[0, 0], [1, 0], [0.5, 1]], 0.07), up: round([[0.5, 0], [1, 1], [0, 1]], 0.07),
  disc: Array.from({ length: 28 }, (_, i) => [0.5 + 0.5 * Math.cos(i / 28 * 2 * PI), 0.5 + 0.5 * Math.sin(i / 28 * 2 * PI)]), right: [[0, 0], [0.9, 0], [1, 0.5], [0.9, 1], [0, 1]], left: [[0.1, 0], [1, 0], [1, 1], [0.1, 1], [0, 0.5]],
};
const plate = (w, h) => { const r = 0.02, a = r / w, b = r / h; return [[a, 0], [1 - a, 0], [1, b], [1, 1 - b], [1 - a, 1], [a, 1], [0, 1 - b], [0, b]]; };

// ---- everything is one mesh for each piece of land
function pile() { return { p: [], n: [], t: [] }; }
class Place {   // where a sign stands: +z looks the way it faces, +x to its left as it looks (to the right for whoever reads it is -x turned: see face())
  constructor(P, x, y, z, yaw) { this.P = P; this.x = x; this.y = y; this.z = z; this.s = Math.sin(yaw); this.c = Math.cos(yaw); }
  v(x, y, z, nx, ny, nz, u, v) { const { P, s, c } = this; P.p.push(this.x + x * c + z * s, this.y + y, this.z - x * s + z * c); P.n.push(nx * c + nz * s, ny, -nx * s + nz * c); P.t.push(u, v); }
  // a flat face w x h around (cx, cy), at depth z, looking to +z (or, dir = -1, to -z); r: its place on the picture, or a plain colour
  face(shape, r, w, h, cx, cy, z, dir = 1) {
    const f = (p) => this.v(cx + (p[0] - 0.5) * w * dir, cy + (0.5 - p[1]) * h, z, 0, 0, dir, r.length === 4 ? r[0] + p[0] * r[2] : r[0], r.length === 4 ? r[1] + p[1] * r[3] : r[1]);
    for (let i = 1; i + 1 < shape.length; i++) { f(shape[0]); f(shape[i + 1]); f(shape[i]); }
  }
  box(w, h, d, cx, cy, cz, ink) {
    const X = w / 2, Y = h / 2, Z = d / 2, q = (a, b, c, e, n) => { for (const k of [a, b, c, a, c, e]) this.v(cx + k[0] * X, cy + k[1] * Y, cz + k[2] * Z, n[0], n[1], n[2], ink[0], ink[1]); };
    q([-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], [0, 0, 1]); q([1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1], [0, 0, -1]); q([1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1], [1, 0, 0]);
    q([-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, 0, 0]); q([-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1], [0, 1, 0]);
  }
  post(cx, cz, y0, y1, r, ink, n = 8) {
    for (let i = 0; i < n; i++) { const a = i / n * 2 * PI, b = (i + 1) / n * 2 * PI, A = [Math.sin(a), Math.cos(a)], B = [Math.sin(b), Math.cos(b)], f = (k, y) => this.v(cx + k[0] * r, y, cz + k[1] * r, k[0], 0, k[1], ink[0], ink[1]);
      f(A, y0); f(B, y0); f(B, y1); f(A, y0); f(B, y1); f(A, y1); const up = (k) => this.v(cx + k[0] * r, y1, cz + k[1] * r, 0, 1, 0, ink[0], ink[1]); this.v(cx, y1, cz, 0, 1, 0, ink[0], ink[1]); up(A); up(B); }
  }
}

// ---- what is on them
const say = (g, t, x, y, px, col, font = SANS, w = 'bold') => { g.font = `${w} ${px}px ${font}`; g.fillStyle = col; g.fillText(t, x, y + px * 0.035); };
const poly = (g, w, h, P, col) => { g.fillStyle = col; g.beginPath(); P.forEach((p, i) => (i ? g.lineTo(p[0] * w, p[1] * h) : g.moveTo(p[0] * w, p[1] * h))); g.closePath(); g.fill(); };
const RED = '#c3161c', INKB = '#141516', WHT = '#eceded', GRN = '#0b6b45', YEL = '#ffc800';
const inset = (k, up) => { const c = up ? 2 / 3 : 1 / 3; return [up ? [0.5, 0] : [0, 0], up ? [1, 1] : [1, 0], up ? [0, 1] : [0.5, 1]].map((p) => [0.5 + (p[0] - 0.5) * k, c + (p[1] - c) * k]); };
const warn = (g, w, h, f) => { g.fillStyle = RED; g.fillRect(-2, -2, w + 4, h + 4); poly(g, w, h, inset(0.70, true), WHT); f(); };
// an arrow drawn with a thick line: P points of the line, the head at its end
const arrow = (g, P, w, col) => {
  g.strokeStyle = g.fillStyle = col; g.lineWidth = w; g.lineJoin = 'round'; g.lineCap = 'butt'; const a = P[P.length - 2], b = P[P.length - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, hd = w * 1.5;
  g.beginPath(); P.forEach((p, i) => (i === 0 ? g.moveTo(p[0], p[1]) : i === P.length - 1 ? g.lineTo(p[0] - dx * hd * 0.8, p[1] - dz * hd * 0.8) : g.lineTo(p[0], p[1]))); g.stroke();
  g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(b[0] - dx * hd * 1.15 - dz * hd, b[1] - dz * hd * 1.15 + dx * hd); g.lineTo(b[0] - dx * hd * 1.15 + dz * hd, b[1] - dz * hd * 1.15 - dx * hd); g.closePath(); g.fill();
};
const DRAW = {
  give: [184, 160, (g, w, h) => { g.fillStyle = RED; g.fillRect(-2, -2, w + 4, h + 4); poly(g, w, h, inset(0.68, false), WHT); say(g, 'GIVE', w / 2, h * 0.235, 26, INKB, NARROW); say(g, 'WAY', w / 2, h * 0.395, 26, INKB, NARROW); }],
  limit: (n) => [168, 168, (g, w) => { const r = w / 2; g.fillStyle = RED; g.fillRect(-2, -2, w + 4, w + 4); g.fillStyle = WHT; g.beginPath(); g.arc(r, r, r * 0.74, 0, 7); g.fill(); say(g, String(n), r, r + 2, 84, INKB, SANS); }],
  hill: (pc) => [184, 160, (g, w, h) => warn(g, w, h, () => { poly(g, w, h, [[0.27, 0.80], [0.73, 0.80], [0.73, 0.52]], INKB); say(g, pc + '%', w * 0.44, h * 0.56, 27, INKB, NARROW); })],
  bend: (d) => [184, 160, (g, w, h) => warn(g, w, h, () => arrow(g, [[0.5 - 0.055 * d, 0.84], [0.5 - 0.055 * d, 0.64], [0.5 - 0.02 * d, 0.55], [0.5 + 0.10 * d, 0.44]].map((p) => [p[0] * w, p[1] * h]), 13, INKB))],
  cycle: [184, 160, (g, w, h) => warn(g, w, h, () => { g.strokeStyle = INKB; g.lineWidth = 5; const c = [[0.36, 0.72], [0.64, 0.72]].map((p) => [p[0] * w, p[1] * h]); for (const [x, y] of c) { g.beginPath(); g.arc(x, y, 17, 0, 7); g.stroke(); }
    g.beginPath(); g.moveTo(c[0][0], c[0][1]); g.lineTo(w * 0.43, h * 0.56); g.lineTo(w * 0.585, h * 0.56); g.lineTo(w * 0.49, h * 0.72); g.closePath(); g.moveTo(w * 0.49, h * 0.72); g.lineTo(w * 0.415, h * 0.51); g.moveTo(c[1][0], c[1][1]); g.lineTo(w * 0.57, h * 0.49); g.lineTo(w * 0.62, h * 0.475); g.moveTo(w * 0.385, h * 0.505); g.lineTo(w * 0.445, h * 0.505); g.stroke(); })],
  // our own: which way the ride goes on (d: -1 left, 1 right, 0 straight on); on the road orange, off the road yellow
  turn: (d, off) => [176, 132, (g, w, h) => { g.fillStyle = off ? '#ffd21a' : '#ff6a1f'; g.fillRect(-2, -2, w + 4, h + 4); const x = (k) => w / 2 + d * k; if (d) arrow(g, [[x(-46), h * 0.86], [x(-46), h * 0.42], [x(56), h * 0.42]].map((p, i) => (off && i === 0 ? [x(-62), h * 0.42] : p)).filter((_, i) => !(off && i === 1)), off ? 34 : 24, INKB); else arrow(g, [[w / 2, h * 0.92], [w / 2, h * 0.10]], 30, INKB); }],
  km: (n) => [176, 132, (g, w, h) => { g.fillStyle = '#f3f1ec'; g.fillRect(-2, -2, w + 4, h + 4); g.fillStyle = '#ff6a1f'; g.fillRect(-2, h - 34, w + 4, 38); say(g, String(n), w * 0.40, h * 0.385, 88, INKB); say(g, 'km', w * 0.74, h * 0.49, 42, INKB); say(g, 'HORBURY RIDE', w / 2, h - 16, 19, '#ffffff', SANS); }],
  bus: [120, 150, (g, w, h) => { g.fillStyle = WHT; g.fillRect(-2, -2, w + 4, h + 4); g.fillStyle = '#c3161c'; g.fillRect(-2, h * 0.62, w + 4, h); say(g, 'BUS', w / 2, h * 0.725, 27, '#fff'); say(g, 'STOP', w / 2, h * 0.895, 27, '#fff'); g.fillStyle = INKB; const x = w * 0.2, y = h * 0.12; g.fillRect(x, y, w * 0.6, h * 0.34); g.fillStyle = WHT; for (let i = 0; i < 4; i++) g.fillRect(x + 6 + i * 16.5, y + 7, 13, 15); g.fillStyle = INKB; for (const k of [0.24, 0.76]) { g.beginPath(); g.arc(x + w * 0.6 * k, y + h * 0.34, 8, 0, 7); g.fill(); } }],
  times: [72, 104, (g, w, h) => { g.fillStyle = '#e8e8e4'; g.fillRect(-2, -2, w + 4, h + 4); g.fillStyle = '#c3161c'; g.fillRect(4, 4, w - 8, 14); g.fillStyle = '#3c3f42'; for (let r = 0; r < 11; r++) for (let c = 0; c < 5; c++) g.fillRect(6 + c * 12.4, 25 + r * 7, 8.5, 2.6); }],
};

export function createSigns({ features, route, roadIdx, bIdx, hf, pave, giveWays, cfg, course, trees, edges, renderer, off, boards = true, posts = true }) {
  const A = sheet(cfg.mobile || cfg.tier === 'low' ? 0.5 : 1), group = new THREE.Group(); group.name = 'signs'; const cells = new Map(), dots = [], count = {}, tmp = { seg: null, d: 0, t: 0, y: 0 }, Q = new THREE.Vector3();
  const GREY = A.ink('#74787b'), BACK = A.ink('#84888b'), DARK = A.ink('#1d1f21'), WOOD = A.ink('#5d4630'), WHITE = A.ink('#e4e4e0'), CASE = A.ink('#33383c'), REFL = A.ink('#d11a1a'), art = (k, ...a) => { const d = typeof DRAW[k] === 'function' ? DRAW[k](...a) : DRAW[k]; return A.get(k + a.join(), d[0], d[1], d[2]); };
  const len = route.length;
  const at = (x, y, z, yaw) => { const k = Math.floor(x / 180) * 100003 + Math.floor(z / 180); let P = cells.get(k); if (!P) cells.set(k, P = pile()); return new Place(P, x, y, z, yaw); };
  const note = (kind, x, y, z) => { count[kind] = (count[kind] || 0) + 1; dots.push(x, y, z, 0, 1, 1, 1, 1, 1, 1); };

  const { far, here, paved, ground, clear, beside } = kerbside({ route, roadIdx, bIdx, hf, pave, trees, edges, dots });
  const onRoad = (x, z, m) => !!roadIdx.query(x, z, 0.12, (g) => g.ref.k !== 'footway' && g.ref.k !== 'path' && far(g, x, z) < g.ref._w / 2 + m, tmp);   // on the carriageway itself, or nearer to it than m metres

  const single = (kind, shape, r, w, h, p, yaw, low = 2.1) => { if (!p || !r) return; const q = at(p.x, p.y, p.z, yaw); q.post(0, 0, -0.5, low + h - 0.05, 0.038, GREY); q.face(shape, r, w, h, 0, low + h / 2, 0.048); q.face(shape, BACK, w, h, 0, low + h / 2, 0.044, -1); for (const k of [0.3, 0.7]) q.box(shape === S.disc ? w * 0.7 : w * 0.42, 0.035, 0.018, 0, low + h * k, 0.033, GREY); note(kind, p.x, p.y, p.z); };
  // two posts and a board between them
  const board = (kind, r, w, h, p, yaw, low, ink = GREY) => { if (!p || !r) return; const q = at(p.x, p.y, p.z, yaw), sh = plate(w, h); for (const k of [-1, 1]) q.post(k * w * 0.36, 0, -0.5, low + h * 0.96, 0.03, ink); q.face(sh, r, w, h, 0, low + h / 2, 0.042); q.face(sh, BACK, w, h, 0, low + h / 2, 0.036, -1); note(kind, p.x, p.y, p.z); };

  // ---- the names of streets
  const name = (t) => { const T = t.toUpperCase(), f = `bold 34px ${SANS}`; return A.get('n:' + T, A.wide(T, f) + 34, 50, (g, w, h) => { g.fillStyle = '#e9e9e4'; g.fillRect(-2, -2, w + 4, h + 4); const d = g.createLinearGradient(0, 0, 0, h); d.addColorStop(0, 'rgba(90,84,70,0)'); d.addColorStop(0.6, 'rgba(90,84,70,0.03)'); d.addColorStop(1, 'rgba(84,76,58,0.20)'); g.fillStyle = d; g.fillRect(0, 0, w, h); g.strokeStyle = INKB; g.lineWidth = 2.6; g.strokeRect(4.5, 4.5, w - 9, h - 9); g.fillStyle = '#6d5a45'; for (const x of [10.5, w - 10.5]) { g.beginPath(); g.arc(x, h / 2, 1.8, 0, 7); g.fill(); } say(g, T, w / 2, h / 2, 34, INKB); }); };
  const wallAt = (x, z, nx, nz) => {   // a house close behind: the plate goes on its wall
    let b = null; for (let k = 0.2; k < 1.7 && !b; k += 0.3) b = bIdx.find(x - nx * k, z - nz * k); if (!b || !b.p) return null; let best = null, bd = 9; const R = b.p; for (let i = 0; i < R.length; i++) { const p = R[i], q = R[(i + 1) % R.length], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz); if (l < 2.2) continue; const t = clamp(((x - p[0]) * dx + (z - p[1]) * dz) / l, 0.85, l - 0.85), wx = p[0] + dx / l * t, wz = p[1] + dz / l * t, d = Math.hypot(wx - x, wz - z); let ax = dz / l, az = -dx / l; if (bIdx.find(wx + ax * 0.2, wz + az * 0.2)) { ax = -ax; az = -az; } if (ax * nx + az * nz < 0.45) continue; if (d < bd) { bd = d; best = { x: wx, z: wz, nx: ax, nz: az }; } }
    return bd < 2 ? best : null;
  };
  // garden walls and hedges, with room for the piers at their ends: a board on posts steps aside until it is clear of them and none stands before it as the rider comes
  const fences = []; if (edges && edges.lines) for (const [list, half, hw] of edges.lines.slice(0, 3)) for (let i = 0; i < list.length; i += 10) { const s = Math.sin(list[i + 3]) * (half + 0.22), c = Math.cos(list[i + 3]) * (half + 0.22); fences.push([list[i] - s, list[i + 2] - c, list[i] + s, list[i + 2] + c, hw + 0.14]); }
  const gap = (x, z, g) => { const dx = g[2] - g[0], dz = g[3] - g[1], t = clamp(((x - g[0]) * dx + (z - g[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(g[0] + dx * t - x, g[1] + dz * t - z) - g[4]; };
  const stepAside = (p, w, s) => {
    const v = Math.hypot(p.vx, p.vz) || 1, nx = p.vx / v, nz = p.vz / v, ax = nz, az = -nx, by = fences.filter((g) => Math.hypot((g[0] + g[2]) / 2 - p.x, (g[1] + g[3]) / 2 - p.z) < 6); if (!by.length) return p; let best = null, bc = 1e9; route.at(s - 9, Q); const ex = Q.x, ez = Q.z;
    for (let a = -2.4; a <= 2.41; a += 0.3) for (const f of [0, 0.25, 0.5]) { const c = Math.abs(a) + f * 1.5; if (c >= bc) continue; const x = p.x + ax * a + nx * f, z = p.z + az * a + nz * f; let ok = true; for (let k = -1; k <= 1 && ok; k += 0.25) { const qx = x + ax * w * 0.5 * k, qz = z + az * w * 0.5 * k; if (bIdx.find(qx, qz, 0.05) || roadIdx.query(qx, qz, 0.12, (g) => drive(g) && far(g, qx, qz) < g.ref._w / 2 + 0.35, tmp)) ok = false; const l = Math.hypot(ex - qx, ez - qz) || 1; for (let t = 0; t <= 4 && ok; t += 0.25) if (by.some((g) => gap(qx + (ex - qx) / l * t, qz + (ez - qz) / l * t, g) < 0)) ok = false; } if (ok) { bc = c; best = { ...p, x, z }; } }
    return best || p;
  };
  const roadSide = course === 'horbury', pts = []; if (!off) for (let s = 0; s < len; s += 3) { route.at(s, Q); pts.push(Q.x, Q.z, s); }
  if (!off) {
    const mine = []; for (let s = 0; s < len; s += 12) { route.at(s, Q); const q = roadIdx.query(Q.x, Q.z, 0.5, drive, tmp); mine.push(q ? q.seg.ref.n || '' : ''); } const on = (s) => mine[Math.floor(route.wrapS(s) / 12) % mine.length];
    const near = new Map(), key = (x, z) => Math.floor(x / 24) * 100003 + Math.floor(z / 24); for (let i = 0; i < pts.length; i += 3) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const k = key(pts[i] + a * 24, pts[i + 1] + b * 24); let l = near.get(k); if (!l) near.set(k, l = []); if (l[l.length - 1] !== i) l.push(i); }
    const done = [];
    for (const r of features.roads) if (r.n && r._w >= 3 && r.k !== 'track') for (const e of [0, r.p.length - 1]) {
      const p = r.p[e], q = r.p[e ? Math.max(0, e - 2) : Math.min(2, r.p.length - 1)], l = near.get(key(p[0], p[2])); if (!l) continue; let b = 36, bi = -1; for (const i of l) { const d = (pts[i] - p[0]) ** 2 + (pts[i + 1] - p[2]) ** 2; if (d < b) { b = d; bi = i; } } if (bi < 0) continue;
      const s = pts[bi + 2], o = here(s), L = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1, dx = (q[0] - p[0]) / L, dz = (q[2] - p[2]) / L, side = o.lx * dx + o.lz * dz; if (Math.abs(side) < 0.4 || on(s - 9) === r.n && on(s + 9) === r.n || Math.abs(p[1] - o.y) > 2.5 || done.some((d) => d[0] === r.n && Math.abs(d[1] - s) < 60)) continue;
      const m = name(r.n); if (!m) continue; const sd = Math.sign(side); let spot = null;
      // the corner behind the mouth of the street, as the rider comes; there the plate looks back across it
      let best = null, bs = -1e9; if (pave) for (const c of pave.patches) { if (!c.roads || !c.roads.includes(r)) continue; const k = c.K[c.K.length >> 1], w = c.O[c.O.length >> 1], ex = k.x - p[0], ez = k.z - p[2]; if (ex * ex + ez * ez > 260) continue; const a = ex * o.tx + ez * o.tz; if ((ex * o.lx + ez * o.lz) * sd > 0.5 && a > bs) { bs = a; best = [k, w]; } }
      if (best) { const [k, w] = best, d = Math.hypot(k.x - w.x, k.z - w.z) || 1, nx = (k.x - w.x) / d, nz = (k.z - w.z) / d, f = bs > 0 ? 0.55 : 0; let vx = nx - o.tx * f - o.lx * sd * f * 0.4, vz = nz - o.tz * f - o.lz * sd * f * 0.4; const v = Math.hypot(vx, vz); vx /= v; vz /= v; const wall = wallAt(w.x, w.z, nx, nz); spot = wall ? { wall, x: wall.x, z: wall.z } : { x: w.x + nx * 0.16, z: w.z + nz * 0.16, vx, vz }; }
      else { const hw = r._w / 2 + (r._pave || 0) + 0.55, k = o.hw + (paved(o, sd) ? o.pv + 0.1 : 1.0), x = p[0] + o.tx * hw + (o.lx * sd) * k, z = p[2] + o.tz * hw + (o.lz * sd) * k; if (!bIdx.find(x, z, 0.3) && !roadIdx.query(x, z, 0.1, drive, tmp)) { const vx = -o.tx * 0.75 - o.lx * sd * 0.66, vz = -o.tz * 0.75 - o.lz * sd * 0.66; spot = { x, z, vx, vz }; } }
      if (!spot) continue; done.push([r.n, s]); const w = m[2] * W / 195, h = 0.256; if (!spot.wall) { spot = stepAside(spot, w, s); for (let k = 0; k < 9 && onRoad(spot.x, spot.z, 0.25); k++) spot = { ...spot, x: spot.x - spot.vx * 0.3, z: spot.z - spot.vz * 0.3 }; if (onRoad(spot.x, spot.z, 0.1) || bIdx.find(spot.x, spot.z)) continue; } const y = ground(spot.x, spot.z);
      if (spot.wall) { const a = spot.wall, yy = Math.max(y, hf.sample(a.x + a.nx * 0.6, a.z + a.nz * 0.6)) + 2.72, g = at(a.x, yy, a.z, Math.atan2(a.nx, a.nz)); g.box(w, h, 0.02, 0, 0, 0.022, DARK); g.face(S.box, m, w, h, 0, 0, 0.0335); count.names = (count.names || 0) + 1; }
      else board('names', m, w, h, { x: spot.x, y, z: spot.z }, Math.atan2(spot.vx, spot.vz), 0.44, DARK);
    }
  }

  // ---- where a side street must give way. Where two roads meet at a sharp angle the corner lies on the other road: the sign moves back along its own street until it stands beside both
  if (!off) { const G = art('give'); for (const g of giveWays) { const o = g.hw + 0.5, bx = g.nz * g.dir, bz = -g.nx * g.dir; let x = 0, z = 0, k = 0; for (; k <= 12; k += 0.5) { x = g.x + g.nx * g.dir * o + bx * k; z = g.z + g.nz * g.dir * o + bz * k; if (!onRoad(x, z, 0.2) && !bIdx.find(x, z)) break; } if (k > 12) continue; let d = 1e9; for (let i = 0; i < pts.length; i += 6) d = Math.min(d, (pts[i] - x) ** 2 + (pts[i + 1] - z) ** 2); if (d < 8100) single('give', S.down, G, 0.75, 0.65, { x, y: ground(x, z), z }, Math.atan2(bx, bz)); } }

  // ---- the ride's own arrows before each turn, and on the road a board for every kilometre
  const turnAt = (s, d) => { let a = route.heading(s + d) - route.heading(s - d); while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return -a; };   // to the right: more than 0
  if (off) { let last = -99; const end = len; for (let s = 6; s < end; s += 2) { const a = turnAt(s, 9); if (Math.abs(a) < 0.95 || s - last < 34) continue; let m = s; for (let k = s; k < s + 12; k += 2) if (Math.abs(turnAt(k, 9)) > Math.abs(turnAt(m, 9))) m = k; last = m; const d = Math.sign(a), r = art('turn', d, 1); route.at(m + 1, Q); const h = route.heading(m - 7), x = Q.x + Math.sin(h) * 0.6 - Math.cos(route.heading(m)) * -d * 0, o = off(m), side = d > 0 ? 1 : -1;   // the outside of the bend
        const hm = route.heading(m), px = Q.x + Math.cos(hm) * side * (o + 0.35), pz = Q.z - Math.sin(hm) * side * (o + 0.35); if (!r || bIdx.find(px, pz, 0.5) || roadIdx.query(px, pz, 0.15, null, tmp)) continue; let ok = true; if (trees) trees(px, pz, 0.7, () => { ok = false; }); if (!ok) continue; const y = hf.sample(px, pz), g = at(px, y, pz, Math.atan2(-Math.sin(h), -Math.cos(h))); g.box(0.045, 1.55, 0.032, 0, 0.42, 0, WOOD); g.face(plate(0.56, 0.42), r, 0.56, 0.42, 0, 1.0, 0.022); g.face(plate(0.56, 0.42), WHITE, 0.56, 0.42, 0, 1.0, 0.018, -1); note('arrows', px, y, pz); } }
  else {
    const sign = (s, r, kind) => { const p = beside(s, 1, 0.06); if (!p || !r) return; const g = at(p.x, p.y, p.z, p.back + 0.12), sh = plate(0.56, 0.42); g.post(0, 0, -0.5, 2.28, 0.03, GREY); g.face(sh, r, 0.56, 0.42, 0, 2.0, 0.036); g.face(sh, WHITE, 0.56, 0.42, 0, 2.0, 0.031, -1); note(kind, p.x, p.y, p.z); };
    let last = -99; for (let s = 10; s < len - 10; s += 3) { const a = turnAt(s, 16); if (Math.abs(a) < 0.85 || s - last < 50) continue; last = s + 14; sign(s - 12, art('turn', Math.sign(a), 0), 'arrows'); }
    if (boards) for (let k = 1; k * 1000 < len - 300; k++) sign(k * 1000, art('km', k), 'km');   // (not on a road that never ends: they would come round again and again)
  }

  if (roadSide) {
    // ---- which way the towns lie (checked against the map); green: the main road
    const dirs = (s, rows) => {
      const px = 30, f = `bold ${px}px ${SANS}`, rh = 47, pad = 13, cols = rows.map(([, t, n]) => A.wide(t, f) + (n ? A.wide(n, f) + 18 : 0)), w = Math.max(...cols) + 66 + pad * 2, h = rows.length * rh + pad, r = A.get('d' + s, w, h, (g) => {
        g.fillStyle = WHT; g.fillRect(-2, -2, w + 4, h + 4); g.strokeStyle = INKB; g.lineWidth = 3.2; g.strokeRect(5, 5, w - 10, h - 10); g.textAlign = 'left';
        rows.forEach(([d, t, n], i) => { const y = pad / 2 + rh * (i + 0.5), left = d === '<', x0 = left ? pad + 49 : pad + 6, ax = left ? pad + 22 : w - pad - 24, col = n ? '#f4f4f2' : INKB; if (n) { g.fillStyle = GRN; g.beginPath(); g.roundRect(9, y - rh / 2 + 2.4, w - 18, rh - 4.8, 5); g.fill(); } g.font = f; g.fillStyle = col; g.fillText(t, x0, y + 2); if (n) { g.fillStyle = YEL; g.fillText(n, x0 + g.measureText(t).width + 16, y + 2); } arrow(g, d === '^' ? [[ax, y + 17], [ax, y - 17]] : left ? [[ax + 17, y], [ax - 17, y]] : [[ax - 17, y], [ax + 17, y]], 7, col); }); g.textAlign = 'center';
      }); if (!r) return; const p = beside(s, 1, 0.25, 0.5); board('directions', r, w / 150, h / 150, p, p && p.back + 0.06, p && p.o.pv ? 2.12 : 1.5);   // (people walk under it)
    };
    dirs(408, [['<', 'Wakefield', 'A642'], ['>', 'Huddersfield', 'A642']]); dirs(1425, [['^', 'Huddersfield', 'A642'], ['>', 'Ossett']]); dirs(3046, [['<', 'Ossett'], ['>', 'Horbury']]); dirs(3126, [['^', 'Ossett town centre'], ['>', 'South Ossett']]); dirs(3512, [['<', 'Ossett town centre'], ['>', 'Horbury']]);
    dirs(4496, [['<', 'Ossett'], ['>', 'Horbury']]); dirs(5872, [['>', 'Horbury centre']]); dirs(6286, [['<', 'Wakefield'], ['>', 'Horbury centre']]); dirs(6404, [['<', 'Wakefield'], ['>', 'Ossett']]); dirs(7186, [['^', 'Wakefield', 'A642'], ['>', 'Huddersfield', 'A642']]); dirs(8026, [['^', 'Huddersfield', 'A642'], ['>', 'Horbury centre']]);
    // ---- where a place begins
    const town = (s, t) => { const f = `bold 52px ${SANS}`, w = Math.max(A.wide(t, f), 268) + 52, r = A.get('t' + t, w, 116, (g, w, h) => { g.fillStyle = WHT; g.fillRect(-2, -2, w + 4, h + 4); g.strokeStyle = INKB; g.lineWidth = 5; g.strokeRect(7, 7, w - 14, h - 14); say(g, t, w / 2, 43, 52, INKB); say(g, 'Please drive carefully', w / 2, 88, 23, INKB); }), o = here(s), p = (paved(o, 1) && beside(s, 1, o.pv + 0.9, 0.7)) || beside(s, 1, 0.2, 0.5); board('places', r, w / 175, 116 / 175, p, p && p.back + 0.08, p && p.y - p.o.y > 0.1 && paved(o, 1) && roadIdx.query(p.x, p.z, 0, null, tmp) ? 2.12 : 0.75); };
    town(1236, 'Horbury Bridge'); town(2962, 'Ossett'); town(4966, 'Horbury');
    // ---- speed, bends and hills; the other way round for those who come towards us
    const l30 = art('limit', 30), l40 = art('limit', 40), l20 = art('limit', 20), two = (s, a, b) => { let p = beside(s, 1); single('limits', S.disc, a, 0.6, 0.6, p, p && p.back); p = beside(s, -1); single('limits', S.disc, b, 0.6, 0.6, p, p && p.on); };
    two(4058, l40, l30); two(4470, l30, l40); two(8092, l20, l30);
    let steep = 0; for (let s = 1990; s < 3050; s += 20) { route.at(s, Q); const y = Q.y; route.at(s + 60, Q); steep = Math.max(steep, (Q.y - y) / 60); } { const p = beside(1972, 1); single('warnings', S.up, art('hill', Math.round(steep * 100)), 0.78, 0.68, p, p && p.back); }
    { const p = beside(4100, 1); single('warnings', S.up, art('cycle'), 0.78, 0.68, p, p && p.back); }
    let last = -400; for (let s = 1960; s < 4500; s += 5) { const a = turnAt(s, 14), o = here(s); if (Math.abs(a) < 0.5 || s - last < 260 || (paved(o, 1) && paved(o, -1))) continue; const p = beside(s - 42, 1); if (!p) continue; last = s; single('warnings', S.up, art('bend', Math.sign(a)), 0.78, 0.68, p, p.back); }
    // ---- bus stops
    const B = art('bus'), T = art('times'); for (const s of [655, 1120, 3345, 3860, 5440, 6560, 7010, 7700]) { const p = beside(s, 1); if (!p || !paved(p.o, 1) || !B) continue; const g = at(p.x, p.y, p.z, p.back); g.post(0, 0, -0.5, 2.78, 0.042, GREY); for (const d of [1, -1]) g.face(S.box, B, 0.42, 0.525, -0.27 * 1, 2.5, 0.014 * d, d); g.box(0.42, 0.012, 0.03, -0.27, 2.768, 0, CASE); g.box(0.36, 0.52, 0.05, 0, 1.42, 0.06, CASE); if (T) g.face(S.box, T, 0.31, 0.45, 0, 1.42, 0.0865); note('buses', p.x, p.y, p.z); }
  }

  if (!off) {
    // ---- posts along the outside of the bends where there is no pavement
    if (posts) for (let s = 0; s < len; s += 9) { const a = turnAt(s, 14); if (Math.abs(a) < 0.24) continue; const o = here(s), side = a > 0 ? 1 : -1; if (!o.r || paved(o, side) || o.pv) continue; const k = o.hw + 0.62, x = o.x + o.lx * side * k, z = o.z + o.lz * side * k; if (!clear(x, z, 0.2)) continue; const y = hf.sample(x, z), g = at(x, y, z, Math.atan2(-o.tx, -o.tz)); g.box(0.105, 1.35, 0.055, 0, 0.32, 0, WHITE); g.box(0.112, 0.17, 0.062, 0, 0.86, 0, DARK); g.box(0.055, 0.115, 0.014, 0, 0.86, side > 0 ? 0.034 : -0.034, REFL); note('posts', x, y, z); }
    // ---- fingers where a footpath leaves the road
    const F = [1, -1].map((d) => A.get('f' + d, 210, 34, (g, w, h) => { g.fillStyle = '#1f5a3c'; g.fillRect(-2, -2, w + 4, h + 4); say(g, 'PUBLIC FOOTPATH', w / 2 - d * 9, h / 2, 19.5, '#eef0ea'); })), seen = [];
    if (F[0] && F[1]) for (const r of features.roads) if (r.k === 'footway' || r.k === 'path' || r.k === 'bridleway') for (const e of [0, r.p.length - 1]) {
      const p = r.p[e], q = r.p[e ? Math.max(0, e - 3) : Math.min(3, r.p.length - 1)]; if (r.p.length < 14) continue; let b = 81, bs = -1; for (let i = 0; i < pts.length; i += 3) { const d = (pts[i] - p[0]) ** 2 + (pts[i + 1] - p[2]) ** 2; if (d < b) { b = d; bs = pts[i + 2]; } } if (bs < 0 || seen.some((s) => Math.abs(s - bs) < 90)) continue;
      const o = here(bs), l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1, dx = (q[0] - p[0]) / l, dz = (q[2] - p[2]) / l, side = Math.sign(dx * o.lx + dz * o.lz); if (Math.abs(dx * o.lx + dz * o.lz) < 0.5) continue; const k = o.hw + (paved(o, side) ? o.pv + o.vg + 0.3 : 1.0), x = p[0] + (o.x - p[0]) * 0 + o.tx * 1.5 + o.lx * side * 0, z = p[2] + o.tz * 1.5, ex = o.x + (x - o.x) * 1, ez = o.z + (z - o.z) * 1, u = (ex - o.x) * o.tx + (ez - o.z) * o.tz, X = o.x + o.tx * u + o.lx * side * k, Z = o.z + o.tz * u + o.lz * side * k; if (!clear(X, Z, 0.3)) continue; seen.push(bs);
      const y = ground(X, Z), g = at(X, y, Z, Math.atan2(-dz, dx)); g.box(0.10, 2.85, 0.10, 0, 0.92, 0, WOOD);   // local +x points along the path
      g.face(S.right, F[0], 0.98, 0.16, 0.42, 2.18, 0.056); g.face(S.left, F[1], 0.98, 0.16, 0.42, 2.18, -0.056, -1); note('fingers', X, y, Z); }
  }

  // ---- built
  const tex = sheetPicture(renderer, A.cv, Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0, envMapIntensity: 0.9 }), { key: 'signs', fragmentPars: OCC_GLSL, fragment: { alphatest_fragment: '$\n if (ign(gl_FragCoord.xy) > occFade(vAerialWorld)) discard;', color_fragment: '$\n diffuseColor.rgb *= 0.88;' } }); let tris = 0;
  for (const P of cells.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(P.t, 2)); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.castShadow = cfg.tier !== 'low'; m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); tris += P.p.length / 9; }
  return { group, dots, count, tris, used: A.used(), update(cam) { for (const m of group.children) { const s = m.geometry.boundingSphere, d = Math.hypot(s.center.x - cam.x, s.center.z - cam.z) - s.radius; m.visible = d < 210; } } };
}
