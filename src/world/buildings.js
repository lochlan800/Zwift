import * as THREE from 'three';
import { patchMaterial } from './shared.js';
import { shopSigns } from './shops.js';
import { MASON } from './masonry.js';
import { HOUSE_GLSL } from './housepaint.js';
import { mulberry32 } from './heightfield.js';

const KINDS = ['house', 'terrace', 'residential', 'commercial', 'retail', 'industrial', 'church', 'school', 'garage', 'shed', 'other', 'coop', 'pub', 'mill'];
export const frontEnds = []; // front-edge endpoints of town-centre buildings (for gap filling)
export const pubFronts = [];
// shop units found while building facades (used to place awnings, A-boards, the clock)
export const shopUnits = [];
export const BLD = { lite: false, level: 0, uInterior: { value: 1 } }; // level: 0 high, 1 medium, 2 low // low tier: skip small decorative geometry
const S_WALL = 0, S_ROOF = 1, S_FLAT = 2, S_CHIM = 3, S_SHOP = 5, S_POT = 6, S_BAY = 7, S_FASCIA = 8, S_RIDGE = 9, S_DARK = 10, S_CAP = 11, S_METAL = 12;
const CELL = 600;

// --- growable vertex buffers -------------------------------------------------------------
class GeoBuf {
  constructor() { this.cap = 4096; this.n = 0; this._alloc(); this.idx = []; }
  _alloc(old) {
    const p = new Float32Array(this.cap * 3), nr = new Int8Array(this.cap * 4), w = new Float32Array(this.cap * 4), b = new Uint8Array(this.cap * 4);
    if (old) { p.set(old.p); nr.set(old.nr); w.set(old.w); b.set(old.b); }
    this.p = p; this.nr = nr; this.w = w; this.b = b;
  }
  v(x, y, z, nx, ny, nz, w0, w1, w2, w3, b0, b1, b2, b3) {
    if (this.n >= this.cap) { const o = { p: this.p, nr: this.nr, w: this.w, b: this.b }; this.cap *= 2; this._alloc(o); }
    const i = this.n++;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.nr[i * 4] = nx * 127; this.nr[i * 4 + 1] = ny * 127; this.nr[i * 4 + 2] = nz * 127; this.nr[i * 4 + 3] = (this.ao === undefined ? 1 : this.ao) * 127;
    this.w[i * 4] = w0; this.w[i * 4 + 1] = w1; this.w[i * 4 + 2] = w2; this.w[i * 4 + 3] = w3;
    this.b[i * 4] = b0; this.b[i * 4 + 1] = b1; this.b[i * 4 + 2] = b2; this.b[i * 4 + 3] = b3;
    return i;
  }
  build() {
    if (this.n === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, this.n * 3), 3));
    const nrs = this.nr.slice(0, this.n * 4);
    g.setAttribute('normal', new THREE.BufferAttribute(nrs, 4, true));
    g.setAttribute('aN4', new THREE.BufferAttribute(nrs, 4, true));
    g.setAttribute('aW', new THREE.BufferAttribute(this.w.slice(0, this.n * 4), 4));
    g.setAttribute('aB', new THREE.BufferAttribute(this.b.slice(0, this.n * 4), 4, false));
    g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

// --- geometry helpers ------------------------------------------------------------------------
function convexHull(pts) {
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
function obb(poly) {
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

function obbAxis(poly, ux, uz) {
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const q of poly) { const u = q[0] * ux + q[1] * uz, v = -q[0] * uz + q[1] * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
  return { ux, uz, vx: -uz, vz: ux, cx: cu * ux - cv * uz, cz: cu * uz + cv * ux, hl: (u1 - u0) / 2, hw: (v1 - v0) / 2, area: (u1 - u0) * (v1 - v0) };
}
function clipHalfB(poly, a, b, c) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const P = poly[i], Q = poly[(i + 1) % poly.length];
    const dp = a * P[0] + b * P[1] - c, dq = a * Q[0] + b * Q[1] - c;
    if (dp >= 0) out.push(P);
    if ((dp >= 0) !== (dq >= 0)) { const t = dp / (dp - dq); out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]); }
  }
  return out;
}
// Split long sloping terraces into house-width units stepped to the street gradient, and add
// single-storey rear outshuts to many old terrace houses.
function expandTerraces(list, hf, roadIdx) {
  if (!hf) return list;
  const out = [];
  const tq = { seg: null, d: 0, t: 0, y: 0 };
  for (const b of list) {
    if (!b.p || b.p.length < 3 || !(b.k === 'terrace' || (b._old && b.k === 'house')) || (b.r || 'flat') === 'flat') { out.push(b); continue; }
    const O = obb(b.p);
    if (!O || O.hl < 6) { out.push(b); continue; }
    const P0 = [O.cx - O.ux * O.hl, O.cz - O.uz * O.hl], P1 = [O.cx + O.ux * O.hl, O.cz + O.uz * O.hl];
    const dh = hf.sample(P1[0], P1[1]) - hf.sample(P0[0], P0[1]);
    const n = Math.max(1, Math.round(O.hl * 2 / 5.4));
    // rear side: the long side away from the nearest road
    const rv = roadIdx && roadIdx.query(O.cx + O.vx * (O.hw + 6), O.cz + O.vz * (O.hw + 6), 6, null, tq) ? -1 : 1;
    const pieces = [];
    if (Math.abs(dh) > 0.7 && n > 1) {
      const uvp = b.p.map((q) => { const dx = q[0] - O.cx, dz = q[1] - O.cz; return [dx * O.ux + dz * O.uz, dx * O.vx + dz * O.vz]; });
      for (let k = 0; k < n; k++) {
        const u0 = -O.hl + (2 * O.hl * k) / n, u1 = -O.hl + (2 * O.hl * (k + 1)) / n;
        let pc = clipHalfB(clipHalfB(uvp, 1, 0, u0), -1, 0, -u1);
        if (pc.length < 3) continue;
        const pxz = pc.map(([u, v]) => [O.cx + u * O.ux + v * O.vx, O.cz + u * O.uz + v * O.vz]);
        let base = Infinity; for (const q of pxz) base = Math.min(base, hf.sample(q[0], q[1]));
        pieces.push({ ...b, p: pxz, b: base, r: 'gabled', _axis: [O.ux, O.uz], _parent: b, _uc: (u0 + u1) / 2, _uw: u1 - u0 });
      }
    } else pieces.push(b);
    for (const pc of pieces) out.push(pc);
    // rear outshuts
    if (b._old && !BLD.lite) {
      for (let k = 0; k < n; k++) {
        if (hash2b(b.p[0][0] + k * 3.1, b.p[0][1] - k) > 0.55) continue;
        const uc = -O.hl + (2 * O.hl * (k + 0.5)) / n, w = Math.min(2.6, (2 * O.hl) / n - 0.6), d = 2.8;
        const v0 = rv * O.hw, v1 = rv * (O.hw + d);
        const rect = [[uc - w / 2, v0], [uc + w / 2, v0], [uc + w / 2, v1], [uc - w / 2, v1]].map(([u, v]) => [O.cx + u * O.ux + v * O.vx, O.cz + u * O.uz + v * O.vz]);
        let base = Infinity; for (const q of rect) base = Math.min(base, hf.sample(q[0], q[1]));
        out.push({ p: rect, h: 3.3, e: 2.4, b: base, r: 'gabled', k: 'shed', c: b.c, _old: true, _parent: b });
      }
    }
  }
  return out;
}
function triOriented(G, a, b, c, nx, ny, nz) {
  const P = G.p;
  const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
  const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
  const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
  if (cx * nx + cy * ny + cz * nz >= 0) G.idx.push(a, b, c); else G.idx.push(a, c, b);
}
function hash2b(x, z) { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); }
function polyArea(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; }

// Sutherland-Hodgman clip of polygon (array of [u,v]) by half-plane a*u + b*v >= c
function clipHalf(poly, a, b, c) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const P = poly[i], Q = poly[(i + 1) % poly.length];
    const dp = a * P[0] + b * P[1] - c, dq = a * Q[0] + b * Q[1] - c;
    if (dp >= 0) out.push(P);
    if ((dp >= 0) !== (dq >= 0)) { const t = dp / (dp - dq); out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]); }
  }
  return out;
}

function triangulate(poly2) {
  try {
    const contour = poly2.map((q) => new THREE.Vector2(q[0], q[1]));
    return THREE.ShapeUtils.triangulateShape(contour, []);
  } catch (e) { return []; }
}

// --- building generation -----------------------------------------------------------------------
function addBuilding(G, b, rnd, tcIdx, roadIdx, bIdx) {
  const tq = { seg: null, d: 0, t: 0, y: 0 };
  let poly = b.p;
  if (!poly || poly.length < 3) return;
  // drop duplicate consecutive points
  poly = poly.filter((q, i) => { const r = poly[(i + 1) % poly.length]; return Math.hypot(q[0] - r[0], q[1] - r[1]) > 0.05; });
  if (poly.length < 3) return;
  const A = polyArea(poly);
  if (Math.abs(A) < 4) return;
  {
    // tiny per-building inset so walls that coincide with a neighbour's wall never z-fight
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const q of poly) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ext = Math.max(x1 - x0, z1 - z0) / 2;
    const eps = 0.02 + 0.07 * hash2b(cx * 0.37, cz * 0.53);
    const k = Math.max(0.9, 1 - eps / Math.max(ext, 1));
    poly = poly.map((q) => [cx + (q[0] - cx) * k, cz + (q[1] - cz) * k]);
  }
  const outSign = A > 0 ? 1 : -1; // see notes: A>0 => clockwise from above => outward = (dz,-dx)
  const kind = Math.max(0, KINDS.indexOf(b.k));
  const base = b.b;
  let H = Math.max(2.2, b.h || 6), E = Math.min(H, Math.max(2.0, b.e || H));
  if (b._old && (b.r || 'flat') !== 'flat' && b.k !== 'church') { const j = (hash2b(b.p[0][0] * 1.3, b.p[0][1] * 0.7) - 0.5) * 0.5; E += j; H += j + (hash2b(b.p[0][1], b.p[0][0]) - 0.5) * 0.3; }
  let roof = b.r || 'flat';
  const O = b._axis ? obbAxis(poly, b._axis[0], b._axis[1]) : obb(poly);
  if (!O) return;
  if (roof !== 'flat' && (H - E < 0.4 || O.hw < 1.2)) roof = 'flat';
  // keep pitch plausible (<= 52 deg)
  if (roof !== 'flat') { const maxRise = O.hw * 1.28; if (H - E > maxRise) H = E + maxRise; }
  const rise = H - E;
  const s = roof === 'flat' ? 0 : rise / O.hw;
  const k = O.hl - O.hw;
  const toUV = (x, z) => { const dx = x - O.cx, dz = z - O.cz; return [dx * O.ux + dz * O.uz, dx * O.vx + dz * O.vz]; };
  const toXZ = (u, v) => [O.cx + u * O.ux + v * O.vx, O.cz + u * O.uz + v * O.vz];
  const roofH = roof === 'gabled' ? (u, v) => E + s * (O.hw - Math.abs(v))
    : roof === 'hipped' ? (u, v) => E + s * Math.min(O.hw - Math.abs(v), O.hl - Math.abs(u))
      : () => H;
  const c = Math.min(15, b.c | 0);
  // colour, old or not, and one of eight looks (kind of brick or slate, stone or painted sills) shared by the houses of a block
  const q0 = (b._parent || b).p[0], cA = c + (b._old ? 16 : 0) + 32 * Math.floor(hash2b(Math.floor(q0[0] / 45) * 1.7 + c, Math.floor(q0[1] / 45) * 2.3) * 7.999);
  const seed = (rnd() * 255) | 0;
  const bottom = base - 1.5;
  const eaveAbs = base + E;

  // ---- baked AO helpers: concave corners and contact with neighbouring buildings
  const concave = poly.map((q, i) => {
    const a = poly[(i + poly.length - 1) % poly.length], c2 = poly[(i + 1) % poly.length];
    const cr = (q[0] - a[0]) * (c2[1] - q[1]) - (q[1] - a[1]) * (c2[0] - q[0]);
    return cr * outSign > 0; // turning against the outward orientation
  });
  const aoAt = (x, z) => {
    let ao = 1;
    for (let i = 0; i < poly.length; i++) if (concave[i]) { const d = Math.hypot(x - poly[i][0], z - poly[i][1]); if (d < 1.6) ao = Math.min(ao, 0.45 + 0.55 * d / 1.6); }
    if (bIdx) {
      const nb = bIdx.find(x + 0.01, z + 0.01, 0.7);
      if (nb && nb !== (b._parent || b)) ao = Math.min(ao, 0.55);
    }
    return ao;
  };
  // ---- walls (edges split where the roof function changes slope)
  const lines = roof === 'gabled' ? [[0, 1, 0]] : roof === 'hipped' ? [[0, 1, 0], [1, -1, k], [1, 1, k], [-1, -1, k], [-1, 1, k]] : [];
  for (let i = 0; i < poly.length; i++) {
    const P = poly[i], Q = poly[(i + 1) % poly.length];
    const ex = Q[0] - P[0], ez = Q[1] - P[1], len = Math.hypot(ex, ez);
    if (len < 0.05) continue;
    const nx = outSign * ez / len, nz = -outSign * ex / len;
    // split points (t along edge)
    const ts = [0, 1];
    const pu = toUV(P[0], P[1]), qu = toUV(Q[0], Q[1]);
    for (const [a, bb, cc] of lines) {
      const dp = a * pu[0] + bb * pu[1] - cc, dq = a * qu[0] + bb * qu[1] - cc;
      if ((dp > 0) !== (dq > 0) && Math.abs(dp - dq) > 1e-9) ts.push(dp / (dp - dq));
    }
    ts.sort((x, y) => x - y);
    // town-centre shopfront: wall faces a centre street within a few metres
    let shopEdge = false;
    if (b._tc && tcIdx && len > 3 && E > 4.5 && b.k !== 'shed' && b.k !== 'garage') {
      const mx = (P[0] + Q[0]) / 2, mz = (P[1] + Q[1]) / 2;
      const h = tcIdx.query(mx + nx * 2, mz + nz * 2, 5, null, tq);
      if (h) {
        const s = h.seg, px = s.ax + (s.bx - s.ax) * h.t, pz = s.az + (s.bz - s.az) * h.t;
        shopEdge = (px - mx) * nx + (pz - mz) * nz > 0;
      }
    }
    {
      // Victorian bay windows on road-facing long walls of terraces (and some houses)
      const bayOk = !shopEdge && roadIdx && len > 4.2 && E > 4.2 && roof !== 'flat' && (c <= 5 || c === 8 || c === 9)
        && (b.k === 'terrace' || (b.k === 'house' && hash2b(b.p[0][0], b.p[0][1]) < 0.45))
        && Math.abs((ex * O.ux + ez * O.uz) / len) > 0.85;
      if (bayOk && roadIdx.query((P[0] + Q[0]) / 2 + nx * 9, (P[1] + Q[1]) / 2 + nz * 9, 8, null, tq)) {
        const nb = Math.max(1, Math.floor(len / 4.8)), uw = len / nb;
        const dx = ex / len, dz = ez / len;
        for (let k = 0; k < nb; k++) {
          const cu = (k + 0.5) * uw + (uw > 3.6 ? uw * 0.18 : 0);
          const pts = [[cu - 1.15, 0], [cu - 0.8, 0.62], [cu + 0.8, 0.62], [cu + 1.15, 0]].map(([s, o]) => [P[0] + dx * s + nx * o, P[1] + dz * s + nz * o]);
          const yb = base - 0.5, yt = base + 2.95;
          let acc = 0;
          for (let f = 0; f < 3; f++) {
            const A = pts[f], Bq = pts[f + 1];
            const fx = Bq[0] - A[0], fz = Bq[1] - A[1], fl = Math.hypot(fx, fz);
            let fnx = fz / fl, fnz = -fx / fl;
            if (fnx * nx + fnz * nz < 0) { fnx = -fnx; fnz = -fnz; }
            const a0 = G.v(A[0], yb, A[1], fnx, 0, fnz, 0, fl, base, base + 3.2, cA, kind, S_BAY, seed);
            const a1 = G.v(Bq[0], yb, Bq[1], fnx, 0, fnz, fl, fl, base, base + 3.2, cA, kind, S_BAY, seed);
            const b0 = G.v(A[0], yt, A[1], fnx, 0, fnz, 0, fl, base, base + 3.2, cA, kind, S_BAY, seed);
            const b1 = G.v(Bq[0], yt, Bq[1], fnx, 0, fnz, fl, fl, base, base + 3.2, cA, kind, S_BAY, seed);
            if (fx * fnz - fz * fnx > 0) G.idx.push(a0, a1, b0, b0, a1, b1); else G.idx.push(a0, b0, a1, a1, b0, b1);
            acc += fl;
          }
          // small slate lid sloping back to the wall
          const lid = pts.map((q, i) => G.v(q[0], yt + (i === 0 || i === 3 ? 0.45 : 0), q[1], nx * 0.5, 0.87, nz * 0.5, 0, 0, base, base + 3.2, cA, kind, S_ROOF, seed));
          const ny = (pts[1][1] - pts[0][1]) * (pts[2][0] - pts[0][0]) - (pts[1][0] - pts[0][0]) * (pts[2][1] - pts[0][1]);
          if (ny > 0) G.idx.push(lid[0], lid[1], lid[2], lid[0], lid[2], lid[3]); else G.idx.push(lid[0], lid[2], lid[1], lid[0], lid[3], lid[2]);
        }
      }
    }
    if (b._tc && tcIdx) {
      if (shopEdge) frontEnds.push({ b, P, Q, nx, nz, base, E, cA, kind, seed, G });
      if (shopEdge && (b.k === 'coop' || b.k === 'pub')) {
        if (b.k === 'pub') pubFronts.push({ x: (P[0] + Q[0]) / 2, z: (P[1] + Q[1]) / 2, y: base, nx, nz, tx: ex / len, tz: ez / len, w: len, E, qinn: !!b._qinn });
        shopEdge = false;
      }
      if (shopEdge) {
        const nu = Math.max(1, Math.floor(len / 5.5 + 0.5)), uw = len / nu;
        for (let k = 0; k < nu; k++) {
          const f = (k + 0.5) * uw / len;
          shopUnits.push({ x: P[0] + ex * f, z: P[1] + ez * f, y: base, nx, nz, tx: ex / len, tz: ez / len, w: uw, c, k, eave: E, id: shopUnits.length });
        }
      }
    }
    for (let t = 0; t + 1 < ts.length; t++) {
      const t0 = ts[t], t1 = ts[t + 1];
      if (t1 - t0 < 1e-4) continue;
      const x0 = P[0] + ex * t0, z0 = P[1] + ez * t0, x1 = P[0] + ex * t1, z1 = P[1] + ez * t1;
      const uv0 = toUV(x0, z0), uv1 = toUV(x1, z1);
      const y0 = base + roofH(uv0[0], uv0[1]), y1 = base + roofH(uv1[0], uv1[1]);
      const sw = shopEdge ? S_SHOP : S_WALL;
      G.ao = aoAt(x0, z0);
      const a0 = G.v(x0, bottom, z0, nx, 0, nz, t0 * len, len, base, eaveAbs, cA, kind, sw, seed);
      G.ao = aoAt(x1, z1);
      const a1 = G.v(x1, bottom, z1, nx, 0, nz, t1 * len, len, base, eaveAbs, cA, kind, sw, seed);
      G.ao = aoAt(x0, z0);
      const b0 = G.v(x0, y0, z0, nx, 0, nz, t0 * len, len, base, eaveAbs, cA, kind, sw, seed);
      G.ao = aoAt(x1, z1);
      const b1 = G.v(x1, y1, z1, nx, 0, nz, t1 * len, len, base, eaveAbs, cA, kind, sw, seed);
      G.ao = 1;
      // (a1-a0)x(b0-a0) = (-ez, 0, ex)*h : front-facing when it agrees with the outward normal
      if (ex * nz - ez * nx > 0) G.idx.push(a0, a1, b0, b0, a1, b1); else G.idx.push(a0, b0, a1, a1, b0, b1);
    }
  }

  // ---- roof
  const uvPoly0 = poly.map((q) => toUV(q[0], q[1]));
  // eaves / verge overhang for pitched roofs (approximated by scaling about the OBB centre)
  const OH = roof === 'flat' ? 0 : (b._old ? 0.25 : 0.35);
  const uvPoly = OH ? uvPoly0.map((q) => [q[0] * (O.hl + (roof === 'hipped' ? OH : OH * 0.8)) / O.hl, q[1] * (O.hw + OH) / O.hw]) : uvPoly0;
  const addPlane = (pl, hfun, nrm, surf) => {
    if (pl.length < 3) return;
    const tris = triangulate(pl);
    const ids = pl.map((q) => {
      const [x, z] = toXZ(q[0], q[1]);
      return G.v(x, base + hfun(q[0], q[1]), z, nrm[0], nrm[1], nrm[2], q[0], q[1], base, eaveAbs, cA, kind, surf, seed);
    });
    // underside (soffit) only where the roof overhangs: cheap full duplicate, slightly lowered
    const sid = false && OH && surf === S_ROOF ? pl.map((q) => {
      const [x, z] = toXZ(q[0], q[1]);
      return G.v(x, base + hfun(q[0], q[1]) - 0.06, z, -nrm[0], -nrm[1], -nrm[2], q[0], q[1], base, eaveAbs, cA, kind, 4, seed);
    }) : null;
    for (const t of tris) {
      const p0 = pl[t[0]], p1 = pl[t[1]], p2 = pl[t[2]];
      // orientation in xz (via uv->xz is a rotation, keeps handedness): want +y facing
      const [x0, z0] = toXZ(p0[0], p0[1]), [x1, z1] = toXZ(p1[0], p1[1]), [x2, z2] = toXZ(p2[0], p2[1]);
      const ny = (z1 - z0) * (x2 - x0) - (x1 - x0) * (z2 - z0);
      if (ny > 0) G.idx.push(ids[t[0]], ids[t[1]], ids[t[2]]); else G.idx.push(ids[t[0]], ids[t[2]], ids[t[1]]);
      if (sid) { if (ny > 0) G.idx.push(sid[t[0]], sid[t[2]], sid[t[1]]); else G.idx.push(sid[t[0]], sid[t[1]], sid[t[2]]); }
    }
  };
  const planeN = (gu, gv) => { // gradient of h wrt (u,v) -> world normal
    const gx = gu * O.ux + gv * O.vx, gz = gu * O.uz + gv * O.vz;
    const l = Math.hypot(gx, 1, gz); return [-gx / l, 1 / l, -gz / l];
  };
  if (roof === 'flat') {
    addPlane(uvPoly, () => H, [0, 1, 0], S_FLAT);
  } else if (roof === 'gabled') {
    addPlane(clipHalf(uvPoly, 0, 1, 0), (u, v) => E + s * (O.hw - v), planeN(0, -s), S_ROOF);
    addPlane(clipHalf(uvPoly, 0, -1, 0), (u, v) => E + s * (O.hw + v), planeN(0, s), S_ROOF);
  } else {
    let F = clipHalf(clipHalf(clipHalf(uvPoly, 0, 1, 0), -1, 1, -k), 1, 1, -k);
    addPlane(F, (u, v) => E + s * (O.hw - v), planeN(0, -s), S_ROOF);
    F = clipHalf(clipHalf(clipHalf(uvPoly, 0, -1, 0), -1, -1, -k), 1, -1, -k);
    addPlane(F, (u, v) => E + s * (O.hw + v), planeN(0, s), S_ROOF);
    F = clipHalf(clipHalf(uvPoly, 1, -1, k), 1, 1, k);
    addPlane(F, (u, v) => E + s * (O.hl - u), planeN(-s, 0), S_ROOF);
    F = clipHalf(clipHalf(uvPoly, -1, -1, k), -1, 1, k);
    addPlane(F, (u, v) => E + s * (O.hl + u), planeN(s, 0), S_ROOF);
  }

  // ---- fascia / bargeboards along the overhanging roof edge, gutters + downpipes on eaves, ridge tiles
  const quad = (A, Bq, ya0, ya1, yb0, yb1, nx, nz, surf) => {
    const ids = [G.v(A[0], ya0, A[1], nx, 0, nz, 0, 1, base, eaveAbs, cA, kind, surf, seed), G.v(Bq[0], yb0, Bq[1], nx, 0, nz, 1, 1, base, eaveAbs, cA, kind, surf, seed),
      G.v(A[0], ya1, A[1], nx, 0, nz, 0, 1, base, eaveAbs, cA, kind, surf, seed), G.v(Bq[0], yb1, Bq[1], nx, 0, nz, 1, 1, base, eaveAbs, cA, kind, surf, seed)];
    const ex = Bq[0] - A[0], ez = Bq[1] - A[1];
    if (ex * nz - ez * nx > 0) G.idx.push(ids[0], ids[1], ids[2], ids[2], ids[1], ids[3]); else G.idx.push(ids[0], ids[2], ids[1], ids[1], ids[2], ids[3]);
  };
  if (roof !== 'flat') {
    let longest = null;
    for (let i = 0; i < uvPoly.length; i++) {
      const p0 = uvPoly[i], p1 = uvPoly[(i + 1) % uvPoly.length];
      const ts = [0, 1];
      for (const [a, bb, cc] of lines) {
        const dp = a * p0[0] + bb * p0[1] - cc, dq = a * p1[0] + bb * p1[1] - cc;
        if ((dp > 0) !== (dq > 0) && Math.abs(dp - dq) > 1e-9) ts.push(dp / (dp - dq));
      }
      ts.sort((x, y) => x - y);
      for (let t = 0; t + 1 < ts.length; t++) {
        const ua = [p0[0] + (p1[0] - p0[0]) * ts[t], p0[1] + (p1[1] - p0[1]) * ts[t]], ub = [p0[0] + (p1[0] - p0[0]) * ts[t + 1], p0[1] + (p1[1] - p0[1]) * ts[t + 1]];
        const A = toXZ(ua[0], ua[1]), Bq = toXZ(ub[0], ub[1]);
        const ex = Bq[0] - A[0], ez = Bq[1] - A[1], l = Math.hypot(ex, ez);
        if (l < 0.05) continue;
        const nx = outSign * ez / l, nz = -outSign * ex / l;
        const ya = base + roofH(ua[0], ua[1]), yb = base + roofH(ub[0], ub[1]);
        if (!BLD.lite) quad(A, Bq, ya - 0.17, ya + 0.03, yb - 0.17, yb + 0.03, nx, nz, S_FASCIA);
        // gutter on horizontal eaves
        if (Math.abs(ya - yb) < 0.05 && l > 1.0 && BLD.level === 0) {
          const go = 0.08;
          const A2 = [A[0] + nx * go, A[1] + nz * go], B2 = [Bq[0] + nx * go, Bq[1] + nz * go];
          quad(A2, B2, ya - 0.3, ya - 0.14, yb - 0.3, yb - 0.14, nx, nz, S_DARK);
          if (!longest || l > longest.l) longest = { A, Bq, nx, nz, y: ya, l, ex: ex / l, ez: ez / l };
        }
      }
    }
    // downpipes at the ends of the longest eave (houses / terraces / town centre)
    if (longest && (kind <= 2 || b._tc) && !BLD.lite) {
      for (const end of [0.25, longest.l - 0.25]) {
        const px = longest.A[0] + longest.ex * end - longest.nx * (OH - 0.07), pz = longest.A[1] + longest.ez * end - longest.nz * (OH - 0.07);
        const w = 0.045, P0 = [px - longest.ex * w, pz - longest.ez * w], P1 = [px + longest.ex * w, pz + longest.ez * w];
        quad(P0, P1, base - 0.3, longest.y - 0.2, base - 0.3, longest.y - 0.2, longest.nx, longest.nz, S_DARK);
        const Q0 = [P0[0] + longest.nx * 0.08, P0[1] + longest.nz * 0.08], Q1 = [P1[0] + longest.nx * 0.08, P1[1] + longest.nz * 0.08];
        quad(Q0, Q1, base - 0.3, longest.y - 0.2, base - 0.3, longest.y - 0.2, longest.nx, longest.nz, S_DARK);
        quad(P0, Q0, base - 0.3, longest.y - 0.2, base - 0.3, longest.y - 0.2, -longest.ex, -longest.ez, S_DARK);
        quad(Q1, P1, base - 0.3, longest.y - 0.2, base - 0.3, longest.y - 0.2, longest.ex, longest.ez, S_DARK);
      }
    }
    // ridge tiles
    const ru = roof === 'gabled' ? O.hl + OH * 0.8 : Math.max(0, O.hl - O.hw);
    if (ru > 0.3 && BLD.level === 0) {
      const yr = base + H, yLap = base + roofH(0, 0.12) - 0.03;   // ridge tiles lap down on to the slates: no daylight under them
      const L0 = toXZ(-ru, 0), L1 = toXZ(ru, 0);
      for (const sd of [-1, 1]) {
        const A = [L0[0] + O.vx * sd * 0.12, L0[1] + O.vz * sd * 0.12], Bq = [L1[0] + O.vx * sd * 0.12, L1[1] + O.vz * sd * 0.12];
        const ids = [G.v(L0[0], yr + 0.08, L0[1], O.vx * sd * 0.7, 0.7, O.vz * sd * 0.7, -ru, 0, base, eaveAbs, cA, kind, S_RIDGE, seed),
          G.v(L1[0], yr + 0.08, L1[1], O.vx * sd * 0.7, 0.7, O.vz * sd * 0.7, ru, 0, base, eaveAbs, cA, kind, S_RIDGE, seed),
          G.v(A[0], yLap, A[1], O.vx * sd * 0.7, 0.7, O.vz * sd * 0.7, -ru, 1, base, eaveAbs, cA, kind, S_RIDGE, seed),
          G.v(Bq[0], yLap, Bq[1], O.vx * sd * 0.7, 0.7, O.vz * sd * 0.7, ru, 1, base, eaveAbs, cA, kind, S_RIDGE, seed)];
        triOriented(G, ids[0], ids[1], ids[3], O.vx * sd, 1, O.vz * sd);
        triOriented(G, ids[0], ids[3], ids[2], O.vx * sd, 1, O.vz * sd);
      }
    }
  }

  // ---- chimneys (with pots) on houses / terraces / town-centre buildings
  const prism = (u, v, w, d, yb, top, surfSide, surfTop) => {
    const corners = [[u - w, v - d], [u + w, v - d], [u + w, v + d], [u - w, v + d]].map((q) => toXZ(q[0], q[1]));
    const fn = [[-O.vx, -O.vz], [O.ux, O.uz], [O.vx, O.vz], [-O.ux, -O.uz]];
    for (let e = 0; e < 4; e++) {
      const P = corners[e], Q = corners[(e + 1) % 4];
      const [nx, nz] = fn[e];
      const el = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
      const ids = [G.v(P[0], yb, P[1], nx, 0, nz, 0, el, yb, top + 1, cA, kind, surfSide, seed),
        G.v(Q[0], yb, Q[1], nx, 0, nz, el, el, yb, top + 1, cA, kind, surfSide, seed),
        G.v(P[0], top, P[1], nx, 0, nz, 0, el, yb, top + 1, cA, kind, surfSide, seed),
        G.v(Q[0], top, Q[1], nx, 0, nz, el, el, yb, top + 1, cA, kind, surfSide, seed)];
      const ex = Q[0] - P[0], ez = Q[1] - P[1];
      if (ex * nz - ez * nx > 0) G.idx.push(ids[0], ids[1], ids[2], ids[2], ids[1], ids[3]); else G.idx.push(ids[0], ids[2], ids[1], ids[1], ids[2], ids[3]);
    }
    const tids = corners.map((q) => G.v(q[0], top, q[1], 0, 1, 0, 0, 0, base, eaveAbs, cA, kind, surfTop, seed));
    const ny = (corners[1][1] - corners[0][1]) * (corners[2][0] - corners[0][0]) - (corners[1][0] - corners[0][0]) * (corners[2][1] - corners[0][1]);
    if (ny > 0) G.idx.push(tids[0], tids[1], tids[2], tids[0], tids[2], tids[3]); else G.idx.push(tids[0], tids[2], tids[1], tids[0], tids[3], tids[2]);
  };
  if (roof !== 'flat' && (kind <= 2 || b._tc) && O.hl > 2.5 && b.k !== 'shed' && b.k !== 'garage') {
    const spots = [];
    if (kind === 1 || O.hl > 9) { const sp = b._old ? 5.2 : 6.5; for (let u = -O.hl + sp * 0.5; u < O.hl - 1.5; u += sp + rnd() * 0.6) spots.push(u); }
    else if (rnd() < (b._tc ? 1 : 0.85)) { spots.push((rnd() < 0.5 ? -1 : 1) * (O.hl - (roof === 'hipped' ? O.hw * 0.9 : 0.6))); if (rnd() < (b._tc ? 0.7 : 0.35)) spots.push(-spots[0]); }
    for (const u of spots) {
      const top = base + roofH(u, 0) + 0.6 + rnd() * 1.0;
      const yb = base + roofH(u, 0.5) - 0.6;
      prism(u, 0, 0.45, 0.7, yb, top, S_CHIM, S_FLAT);
      if (BLD.level === 0) prism(u, 0, 0.52, 0.77, top - 0.2, top + 0.02, S_CAP, S_CAP);
      const np = BLD.lite ? 0 : 2 + (rnd() < 0.4 ? 1 : 0);
      for (let k = 0; k < np; k++) prism(u, (k - (np - 1) / 2) * 0.42, 0.1, 0.1, top - 0.02, top + 0.32 + rnd() * 0.12, S_POT, S_POT);
      const ra = BLD.level > 0 ? 1 : rnd();
      if (ra < 0.3) { // TV aerial strapped to the stack
        prism(u + 0.35, 0.5, 0.02, 0.02, top - 0.6, top + 1.7, S_DARK, S_DARK);
        prism(u + 0.35, 0.5, 0.5, 0.012, top + 1.45, top + 1.48, S_DARK, S_DARK);
        prism(u + 0.35, 0.5, 0.35, 0.012, top + 1.2, top + 1.23, S_DARK, S_DARK);
      } else if (ra < 0.45) { // satellite dish on the stack
        prism(u + 0.5, -0.2, 0.03, 0.28, top - 0.85, top - 0.3, S_METAL, S_METAL);
      }
    }
  }
  // ---- St Peter's: west tower with spire; mills: tall chimney
  if (b._spire) {
    const uw = toXZ(-O.hl, 0)[0] < toXZ(O.hl, 0)[0] ? -O.hl : O.hl; // west end
    const tc = toXZ(uw + Math.sign(-uw) * 2.4, 0), hw = 2.6, top = base + Math.max(H + 9, 22);
    const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, bb]) => [tc[0] + (O.ux * a + O.vx * bb) * hw, tc[1] + (O.uz * a + O.vz * bb) * hw]);
    const towerEave = top - 0.6;
    for (let e = 0; e < 4; e++) {
      const P = cs[e], Q = cs[(e + 1) % 4], ex = Q[0] - P[0], ez = Q[1] - P[1], el = Math.hypot(ex, ez);
      const mx = (P[0] + Q[0]) / 2 - tc[0], mz = (P[1] + Q[1]) / 2 - tc[1], ml = Math.hypot(mx, mz), nx = mx / ml, nz = mz / ml;
      const ids = [G.v(P[0], base - 1, P[1], nx, 0, nz, 0, el, base, towerEave, cA, 6, S_WALL, seed), G.v(Q[0], base - 1, Q[1], nx, 0, nz, el, el, base, towerEave, cA, 6, S_WALL, seed),
        G.v(P[0], top, P[1], nx, 0, nz, 0, el, base, towerEave, cA, 6, S_WALL, seed), G.v(Q[0], top, Q[1], nx, 0, nz, el, el, base, towerEave, cA, 6, S_WALL, seed)];
      if (ex * nz - ez * nx > 0) G.idx.push(ids[0], ids[1], ids[2], ids[2], ids[1], ids[3]); else G.idx.push(ids[0], ids[2], ids[1], ids[1], ids[2], ids[3]);
      // spire face
      const apex = [tc[0], top + 20, tc[1]];
      const P2 = [tc[0] + (P[0] - tc[0]) * 0.8, tc[1] + (P[1] - tc[1]) * 0.8], Q2 = [tc[0] + (Q[0] - tc[0]) * 0.8, tc[1] + (Q[1] - tc[1]) * 0.8];
      const sl = Math.hypot(20, hw * 0.8), ny = hw * 0.8 / sl, nh = 20 / sl;
      const s0 = G.v(P2[0], top, P2[1], nx * nh, ny, nz * nh, 0, 0, base, top, cA, 6, S_CAP, seed), s1 = G.v(Q2[0], top, Q2[1], nx * nh, ny, nz * nh, 0, 0, base, top, cA, 6, S_CAP, seed), s2 = G.v(apex[0], apex[1], apex[2], nx * nh, ny, nz * nh, 0, 0, base, top, cA, 6, S_CAP, seed);
      triOriented(G, s0, s1, s2, nx, 0.2, nz);
    }
    // parapet cap
    const capIds = cs.map((q) => G.v(q[0], top, q[1], 0, 1, 0, 0, 0, base, top, cA, 6, S_CAP, seed));
    triOriented(G, capIds[0], capIds[1], capIds[2], 0, 1, 0); triOriented(G, capIds[0], capIds[2], capIds[3], 0, 1, 0);
  }
  if (b._millChimney) {
    const u = O.hl + 3.2;
    prism(u, 0, 1.1, 1.1, base - 0.5, base + 28, S_CHIM, S_CAP);
    prism(u, 0, 1.35, 1.35, base - 0.5, base + 3, S_CHIM, S_CAP);
    prism(u, 0, 1.25, 1.25, base + 27, base + 28.6, S_CAP, S_CAP);
  }
}

// --- material: see housepaint.js -------------------------------------------------------------------
export async function createBuildings(features, slicer, onProgress, tcIdx = null, roadIdx = null, bIdx = null, hf = null) {
  const cells = new Map();
  const rnd = mulberry32(1234);
  const list = expandTerraces(features.buildings, hf, roadIdx);
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    const q = b.p[0];
    if (!q || b.landmarkModel) continue;
    const key = Math.floor(q[0] / CELL) + ',' + Math.floor(q[1] / CELL);
    let G = cells.get(key);
    if (!G) { G = new GeoBuf(); cells.set(key, G); }
    try { addBuilding(G, b, rnd, tcIdx, roadIdx, bIdx); G.ao = 1; } catch (e) { /* skip broken footprint */ }
    if ((i & 63) === 0) { await slicer.tick(); onProgress && onProgress(i / list.length); }
  }
  // fill small (<2 m) gaps between adjacent town-centre frontages with a short wall
  let fills = 0;
  for (let i = 0; i < 0 * frontEnds.length; i++) {
    const A = frontEnds[i];
    for (const pa of [A.P, A.Q]) {
      let best = null, bd = 2.0;
      for (const B of frontEnds) {
        if (B.b === A.b) continue;
        for (const pb of [B.P, B.Q]) { const d = Math.hypot(pa[0] - pb[0], pa[1] - pb[1]); if (d > 0.25 && d < bd) { bd = d; best = { B, pb }; } }
      }
      if (!best || best.B.b._filled === A.b) continue;
      {
        // skip if the gap is already covered by a building (would z-fight with its wall)
        const mx = (pa[0] + best.pb[0]) / 2, mz = (pa[1] + best.pb[1]) / 2;
        if (bIdx && (bIdx.find(mx - A.nx * 0.3, mz - A.nz * 0.3) || bIdx.find(mx + A.nx * 0.05, mz + A.nz * 0.05))) continue;
      }
      A.b._filled = best.B.b;
      const G = A.G, pb = best.pb;
      const ex = pb[0] - pa[0], ez = pb[1] - pa[1];
      let nx = A.nx + best.B.nx, nz = A.nz + best.B.nz; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
      const yb = Math.min(A.base, best.B.base) - 1.5, yt = Math.min(A.base + A.E, best.B.base + best.B.E);
      const L = Math.hypot(ex, ez);
      const v = (x, z, y, u) => G.v(x, y, z, nx, 0, nz, u, 1.0, Math.min(A.base, best.B.base), yt, A.c, A.kind, S_WALL, A.seed);
      const a0 = v(pa[0], pa[1], yb, 0), a1 = v(pb[0], pb[1], yb, L), b0 = v(pa[0], pa[1], yt, 0), b1 = v(pb[0], pb[1], yt, L);
      if (ex * nz - ez * nx > 0) G.idx.push(a0, a1, b0, b0, a1, b1); else G.idx.push(a0, b0, a1, a1, b0, b1);
      fills++;
    }
  }
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.0, envMapIntensity: 1.0 });
  const lightsBegin = THREE.ShaderChunk.lights_fragment_begin.replace(
    'getSunLightInfo( sunLight, directLight );', 'getSunLightInfo( sunLight, directLight ); directLight.color *= hbSun;');
  patchMaterial(mat, {
    key: 'buildings', uniforms: { uInterior: BLD.uInterior, uSigns: { value: shopSigns() }, ...MASON },
    vertexPars: 'attribute vec4 aW; attribute vec4 aB; attribute vec4 aN4; varying vec4 vW; flat varying vec3 vWf; flat varying vec4 vB; varying float vAO;',
    vertex: { begin_vertex: '$\n vW = aW; vWf = aW.yzw; vB = aB; vAO = aN4.w;' },
    fragmentPars: HOUSE_GLSL,
    fragment: {
      map_fragment: `
        vec3 bNw = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
        buildingSurface(vAerialWorld, bNw); diffuseColor.rgb = bAlb;`,
      roughnessmap_fragment: 'float roughnessFactor = bRough;',
      metalnessmap_fragment: 'float metalnessFactor = bMetal;',
      normal_fragment_begin: '$\n normal = normalize((viewMatrix * vec4(bN, 0.0)).xyz);',
      lights_fragment_begin: lightsBegin,
      aomap_fragment: 'reflectedLight.indirectDiffuse *= bAO; reflectedLight.indirectSpecular *= bAO; reflectedLight.directSpecular *= 1.0 - 0.6 * smoothstep(0.45, 0.70, bRough);',
      emissivemap_fragment: '$\n totalEmissiveRadiance += bEmis;',
    },
  });
  const group = new THREE.Group();
  group.name = 'buildings';
  for (const G of cells.values()) {
    const geo = G.build();
    if (!geo) continue;
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true; m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    group.add(m);
  }
  return { group, material: mat, fills };
}
