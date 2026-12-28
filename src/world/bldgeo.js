import * as THREE from 'three';
import { turned } from '../render/corner.js';
import { Kinds } from '../render/parts.js';

// Shared tools of buildings.js (houses further off) and houses.js (houses along the ride).
export const S_WALL = 0, S_ROOF = 1, S_FLAT = 2, S_CHIM = 3, S_SHOP = 5, S_POT = 6, S_BAY = 7, S_FASCIA = 8, S_RIDGE = 9, S_DARK = 10, S_CAP = 11, S_METAL = 12, S_PLAN = 13, S_REVEAL = 14;
export const KINDS = ['house', 'terrace', 'residential', 'commercial', 'retail', 'industrial', 'church', 'school', 'garage', 'shed', 'other', 'coop', 'pub', 'mill'];

// --- growable vertex buffers -------------------------------------------------------------
export class GeoBuf {
  // near: every corner also knows the window or door in its piece of wall (o: left, bottom, right, top in cm; s: head, sill, paint, what it is)
  constructor(near = false) { this.near = near; this.cap = 4096; this.n = 0; this.O = [0, 0, 0, 0]; this.S = [0, 0, 0, 0]; this._alloc(); this.idx = []; this.kinds = new Kinds(); }
  /** what the triangles that follow are for: 0 always there, 1 only from close by, 2 only from afar */
  only(kind) { this.kinds.set(kind, this.idx.length); }
  _alloc(old) {
    const p = new Float32Array(this.cap * 3), nr = new Int8Array(this.cap * 4), w = new Float32Array(this.cap * 4), b = new Uint8Array(this.cap * 4);
    if (this.near) { const o = new Int16Array(this.cap * 4), s = new Uint8Array(this.cap * 4); if (old) { o.set(old.o); s.set(old.s); } this.o = o; this.s = s; }
    if (old) { p.set(old.p); nr.set(old.nr); w.set(old.w); b.set(old.b); }
    this.p = p; this.nr = nr; this.w = w; this.b = b;
  }
  v(x, y, z, nx, ny, nz, w0, w1, w2, w3, b0, b1, b2, b3) {
    if (this.n >= this.cap) { const o = { p: this.p, nr: this.nr, w: this.w, b: this.b, o: this.o, s: this.s }; this.cap *= 2; this._alloc(o); }
    const i = this.n++;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.nr[i * 4] = nx * 127; this.nr[i * 4 + 1] = ny * 127; this.nr[i * 4 + 2] = nz * 127; this.nr[i * 4 + 3] = (this.ao === undefined ? 1 : this.ao) * 127;
    this.w[i * 4] = w0; this.w[i * 4 + 1] = w1; this.w[i * 4 + 2] = w2; this.w[i * 4 + 3] = w3;
    this.b[i * 4] = b0; this.b[i * 4 + 1] = b1; this.b[i * 4 + 2] = b2; this.b[i * 4 + 3] = b3;
    if (this.near) for (let k = 0; k < 4; k++) { this.o[i * 4 + k] = this.O[k]; this.s[i * 4 + k] = this.S[k]; }
    return i;
  }
  build() {
    if (this.n === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, this.n * 3), 3));
    const nrs = this.nr.slice(0, this.n * 4);
    g.setAttribute('normal', new THREE.BufferAttribute(nrs, 4, true));
    g.setAttribute('aN4', g.attributes.normal);
    g.setAttribute('aW', new THREE.BufferAttribute(this.w.slice(0, this.n * 4), 4));
    g.setAttribute('aB', new THREE.BufferAttribute(this.b.slice(0, this.n * 4), 4, false));
    if (this.near) { g.setAttribute('aO', new THREE.BufferAttribute(this.o.slice(0, this.n * 4), 4)); g.setAttribute('aS', new THREE.BufferAttribute(this.s.slice(0, this.n * 4), 4)); }
    turned(this.idx); g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

// --- geometry helpers ------------------------------------------------------------------------
export function convexHull(pts) {
  const p = pts.map((q) => [q[0], q[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  up.pop(); lo.pop();
  return lo.concat(up);
}

// minimum-area oriented bounding rectangle
export function obb(poly) {
  const h = convexHull(poly);
  let best = null;
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length];
    let ux = b[0] - a[0], uz = b[1] - a[1];
    const l = Math.hypot(ux, uz); if (l < 1e-6) continue;
    ux /= l; uz /= l;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const q of h) {
      const u = q[0] * ux + q[1] * uz, v = -q[0] * uz + q[1] * ux;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) best = { area, ux, uz, u0, u1, v0, v1 };
  }
  if (!best) return null;
  let { ux, uz, u0, u1, v0, v1 } = best;
  // make U the long axis
  if (v1 - v0 > u1 - u0) { const nux = -uz, nuz = ux; const t0 = v0, t1 = v1; v0 = -u1; v1 = -u0; u0 = t0; u1 = t1; ux = nux; uz = nuz; }
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
  return {
    ux, uz, vx: -uz, vz: ux, cx: cu * ux - cv * uz, cz: cu * uz + cv * ux, hl: (u1 - u0) / 2, hw: (v1 - v0) / 2, area: best.area,
  };
}

export function obbAxis(poly, ux, uz) {
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const q of poly) { const u = q[0] * ux + q[1] * uz, v = -q[0] * uz + q[1] * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
  return { ux, uz, vx: -uz, vz: ux, cx: cu * ux - cv * uz, cz: cu * uz + cv * ux, hl: (u1 - u0) / 2, hw: (v1 - v0) / 2, area: (u1 - u0) * (v1 - v0) };
}
export function clipHalfB(poly, a, b, c) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const P = poly[i], Q = poly[(i + 1) % poly.length];
    const dp = a * P[0] + b * P[1] - c, dq = a * Q[0] + b * Q[1] - c;
    if (dp >= 0) out.push(P);
    if ((dp >= 0) !== (dq >= 0)) { const t = dp / (dp - dq); out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]); }
  }
  return out;
}
export function triOriented(G, a, b, c, nx, ny, nz) {
  const P = G.p;
  const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
  const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
  const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
  if (cx * nx + cy * ny + cz * nz >= 0) G.idx.push(a, b, c); else G.idx.push(a, c, b);
}
export function hash2b(x, z) { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); }
export function polyArea(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; }

// Sutherland-Hodgman clip of polygon (array of [u,v]) by half-plane a*u + b*v >= c
export function clipHalf(poly, a, b, c) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const P = poly[i], Q = poly[(i + 1) % poly.length];
    const dp = a * P[0] + b * P[1] - c, dq = a * Q[0] + b * Q[1] - c;
    if (dp >= 0) out.push(P);
    if ((dp >= 0) !== (dq >= 0)) { const t = dp / (dp - dq); out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]); }
  }
  return out;
}

export function triangulate(poly2) {
  try {
    const contour = poly2.map((q) => new THREE.Vector2(q[0], q[1]));
    return THREE.ShapeUtils.triangulateShape(contour, []);
  } catch (e) { return []; }
}

// Solar panels (housepaint.js) are laid from the middle of a roof, 4.1 m wide and one or two rows high. What a roof adds to its places
// along the eaves says whether they fit. hw: from the eaves to the ridge, seen from above; s: rise per metre; hl: half the length of the eaves;
// hip: the ends slope as well. 0: two rows, 1000: one row, 9999: none
export function panelRows(hw, s, hl, hip) { const c = 1 / Math.hypot(1, s), fits = (up) => hw / c > up + 0.25 && hl - (hip ? up * c : 0) > 2.3; return fits(4.06) ? 0 : fits(2.38) ? 1000 : 9999; }

// a tiny inset for every building, so that walls that coincide with a neighbour's wall never flicker
export function insetOf(poly) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const q of poly) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ext = Math.max(x1 - x0, z1 - z0) / 2, eps = 0.02 + 0.07 * hash2b(cx * 0.37, cz * 0.53), k = Math.max(0.9, 1 - eps / Math.max(ext, 1));
  return poly.map((q) => [cx + (q[0] - cx) * k, cz + (q[1] - cz) * k]);
}
// the roof of a painted building: heights above its base. low: which way a lean-to falls (0: it is none)
export function shapeOf(b, poly) {
  let H = Math.max(2.2, b.h || 6), E = Math.min(H, Math.max(2.0, b.e || H));
  if (b._old && (b.r || 'flat') !== 'flat' && b.k !== 'church') { const j = (hash2b(b.p[0][0] * 1.3, b.p[0][1] * 0.7) - 0.5) * 0.5; E += j; H += j + (hash2b(b.p[0][1], b.p[0][0]) - 0.5) * 0.3; }
  let roof = b.r || 'flat'; const O = b._axis ? obbAxis(poly, b._axis[0], b._axis[1]) : obb(poly); if (!O) return null;
  if (roof === 'lean' ? H - E < 0.25 : roof !== 'flat' && (H - E < 0.4 || O.hw < 1.2)) roof = 'flat';
  const low = roof === 'lean' ? Math.sign(b._lean[0] * O.vx + b._lean[1] * O.vz) || 1 : 0;   // a lean-to falls towards low * v
  if (roof !== 'flat' && !low) { const most = O.hw * 1.28; if (H - E > most) H = E + most; }   // no steeper than 52 degrees
  const s = roof === 'flat' ? 0 : (H - E) / (low ? 2 * O.hw : O.hw);
  const roofH = roof === 'gabled' ? (u, v) => E + s * (O.hw - Math.abs(v)) : roof === 'hipped' ? (u, v) => E + s * Math.min(O.hw - Math.abs(v), O.hl - Math.abs(u)) : low ? (u, v) => E + s * (O.hw - low * v) : () => H;
  return { O, roof, low, H, E: roof === 'flat' ? H : E, s, k: O.hl - O.hw, roofH, toUV: (x, z) => { const dx = x - O.cx, dz = z - O.cz; return [dx * O.ux + dz * O.uz, dx * O.vx + dz * O.vz]; }, toXZ: (u, v) => [O.cx + u * O.ux + v * O.vx, O.cz + u * O.uz + v * O.vz] };
}
