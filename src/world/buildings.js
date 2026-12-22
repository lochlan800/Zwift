import * as THREE from 'three';
import { patchMaterial, GRID_GLSL } from './shared.js';
import { PHOTO, PHOTO_GLSL } from './phototex.js';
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
  const cA = c + (b._old ? 16 : 0);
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

// --- material ------------------------------------------------------------------------------------
const BLD_FRAG = /* glsl */`
${GRID_GLSL}
${PHOTO_GLSL}
varying vec4 vW; flat varying vec3 vWf; flat varying vec4 vB; varying float vAO;
uniform sampler2D uNoise;
vec3 bAlb; float bRough; float bMetal; float bBump; float bAO; float hbSun; vec3 bEmis; uniform float uInterior;
vec3 bPN = vec3(0.0, 0.0, 1.0); float bPF = 0.0; int bPK = 0;
// photo layer from the packed atlas: ch selects brick(0)/stone(1)/slate(2); luminance detail + packed normal
float photoLayer(int ch, vec2 uv, float tile, out vec3 nrm, out float rough) {
  vec4 a = texture2D(uDet, uv / tile), b = texture2D(uDet, mat2(0.8, 0.6, -0.6, 0.8) * uv / (tile * 3.7) + 0.31);
  float d = ch == 0 ? a.r : ch == 1 ? a.g : a.b;
  float db = ch == 0 ? b.r : ch == 1 ? b.g : b.b;
  float m = ch == 0 ? uDetMean.x : ch == 1 ? uDetMean.y : uDetMean.z;
  float l = pow(d, 2.2) / max(m, 1e-3), big = pow(db, 2.2) / max(m, 1e-3);
  // slate has no normal sample (keeps the wall shader at <= 8 texture units)
  vec4 nn = texture2D(uNrmA, uv / tile);
  nrm = ch == 2 ? vec3(0.0, 0.0, 1.0) : unpackN(ch == 1 ? nn.ba : nn.rg);
  rough = clamp(0.95 - 0.35 * l, 0.4, 1.0);
  return l * mix(1.0, clamp(big, 0.6, 1.5), 0.35);
}

vec3 lin3(vec3 c) { return pow(c, vec3(2.2)); }
float hb(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float boxAA(vec2 p, vec2 lo, vec2 hi, vec2 fw) {
  fw = max(fw, vec2(1e-4));
  vec2 a = smoothstep(lo - fw, lo + fw, p) * (1.0 - smoothstep(hi - fw, hi + fw, p));
  return a.x * a.y;
}
vec3 brickCol(int c) {
  if (c == 0) return lin3(vec3(0.47, 0.28, 0.22));   // common Yorkshire brick ~#7a4535
  if (c == 1) return lin3(vec3(0.45, 0.29, 0.23));
  if (c == 2) return lin3(vec3(0.38, 0.23, 0.19));   // dark ~#613b30
  if (c == 3) return lin3(vec3(0.52, 0.36, 0.28));   // buff-red
  if (c == 4) return lin3(vec3(0.55, 0.52, 0.46));   // weathered buff-grey gritstone
  if (c == 5) return lin3(vec3(0.44, 0.42, 0.38));   // sooty grey-brown gritstone
  if (c == 8) return lin3(vec3(0.48, 0.27, 0.21));   // Victorian red brick
  if (c == 9) return lin3(vec3(0.60, 0.56, 0.48));   // weathered buff sandstone
  if (c == 10) return lin3(vec3(0.76, 0.74, 0.68));  // limewash / render
  if (c == 11) return lin3(vec3(0.52, 0.54, 0.55));  // painted grey render
  if (c == 6) return lin3(vec3(0.70, 0.68, 0.62));   // roughcast
  return lin3(vec3(0.66, 0.65, 0.62));
}
vec3 accentFrame(float s) { float h = hb(s * 3.17 + 1.0); return h < 0.62 ? lin3(vec3(0.84, 0.84, 0.82)) : h < 0.86 ? lin3(vec3(0.80, 0.77, 0.68)) : lin3(vec3(0.12, 0.12, 0.12)); }
vec3 accentDoor(float s) { float h = hb(s * 5.31 + 2.0);
  return h < 0.2 ? lin3(vec3(0.14, 0.17, 0.26)) : h < 0.38 ? lin3(vec3(0.15, 0.24, 0.18)) : h < 0.56 ? lin3(vec3(0.34, 0.12, 0.12)) : h < 0.72 ? lin3(vec3(0.10, 0.10, 0.11)) : h < 0.86 ? lin3(vec3(0.42, 0.33, 0.24)) : lin3(vec3(0.80, 0.80, 0.77)); }
vec3 accentFascia(float s) { float h = hb(s * 7.7 + 3.0); return h < 0.45 ? lin3(vec3(0.80, 0.80, 0.78)) : h < 0.65 ? lin3(vec3(0.62, 0.58, 0.50)) : lin3(vec3(0.14, 0.14, 0.14)); }
void buildingSurface(vec3 w, vec3 Nw) {
  int craw = int(vB.x + 0.5), kind = int(vB.y + 0.5), surf = int(vB.z + 0.5);
  bool old = craw >= 16; int c = old ? craw - 16 : craw;
  bool mill = kind == 13;
  float seed = vB.w;
  vec4 n3 = texture2D(uNoise, w.xz / 5.0 + w.y / 9.0);
  vec4 n4 = texture2D(uNoise, vec2(w.x + w.z, w.y) / 1.1);
  float dist = distance(w, cameraPosition);
  bRough = 0.85; bMetal = 0.0; bBump = 0.0; bAO = 1.0; bEmis = vec3(0.0); bPF = 0.0; bPK = 0;
  bool industrial = (kind == 3 || kind == 4 || kind == 5);
  if (surf == 0 || surf == 3 || surf == 5 || surf == 7) {
    bool shop = surf == 5, bayW = surf == 7;
    // per-wall constants come through flat varyings: interpolating a 'constant' gives tiny per-pixel differences on some
    // GPUs, and the hashes below turn those into per-pixel window/door/brick flips (crawling speckle)
    float hgt = w.y - vWf.y;          // above base
    float eave = vWf.z - vWf.y;
    float u = vW.x, L = vWf.x;
    vec3 base = brickCol(c);
    bool brick = c <= 3 || c == 8 || (surf == 3);
    bool stone = (c == 4 || c == 5 || c == 9 || kind == 6) && surf != 3;
    bool dress = (c == 8 || c == 9) && surf != 3;
    vec3 dressCol = c == 8 ? lin3(vec3(0.80, 0.79, 0.76)) : lin3(vec3(0.68, 0.64, 0.56));
    if (kind == 6) base = lin3(vec3(0.50, 0.44, 0.34));
    vec3 col = base;
    if (industrial && surf == 0 && !shop) {
      // profiled metal cladding above brick plinth
      vec3 clad = c < 3 ? lin3(vec3(0.42, 0.47, 0.46)) : c < 6 ? lin3(vec3(0.36, 0.41, 0.50)) : lin3(vec3(0.66, 0.63, 0.55));
      float rib = 0.5 + 0.5 * sin(u / 0.25 * 6.2831);
      float fwr = fwidth(u / 0.25);
      rib = mix(rib, 0.5, clamp(fwr, 0.0, 1.0));
      col = hgt < 1.8 ? lin3(vec3(0.45, 0.24, 0.17)) : clad * (0.85 + 0.2 * rib);
      bBump = hgt < 1.8 ? 0.0 : rib * 0.4;
      bMetal = hgt < 1.8 ? 0.0 : 0.3; bRough = hgt < 1.8 ? 0.85 : 0.5;
    } else if (brick) {
      vec2 bp = vec2(u / 0.225, hgt / 0.075);
      float row = floor(bp.y);
      bp.x += mod(row, 2.0) * 0.5;
      vec2 f = fract(bp); vec2 fw = fwidth(bp);
      float mortar = (1.0 - smoothstep(0.0, 0.06 + fw.x, min(f.x, 1.0 - f.x) * 1.0)) ;
      mortar = max(mortar, 1.0 - smoothstep(0.0, 0.14 + fw.y, min(f.y, 1.0 - f.y)));
      float aa = smoothstep(0.3, 0.9, max(fw.x, fw.y));
      float bh = hb(floor(bp.x) + row * 31.7 + seed);
      vec3 bc = base * (0.8 + 0.28 * bh) * mix(vec3(1.0), vec3(0.72, 0.72, 0.82), step(0.84, bh)) * mix(1.0, 0.68, step(0.93, hb(bh * 7.7))) * (0.9 + 0.16 * n4.r);
      vec3 mc = lin3(vec3(0.62, 0.58, 0.52));
      // keep a faint coursing even when individual bricks are sub-pixel
      float course = 0.5 + 0.5 * sin(hgt / 0.075 * 6.2831);
      col = mix(mix(bc, mc, mortar * 0.85), mix(base, mc, 0.18) * (0.94 + 0.08 * course * (1.0 - smoothstep(1.2, 2.5, fw.y))), aa);
      bBump = (1.0 - mortar) * (1.0 - aa);
      if (uPhotoOn > 0.5 && surf != 3) {
        float pf = 1.0 - smoothstep(30.0, 55.0, dist);
        if (pf > 0.0) {
          vec3 pn; float pr;
          float pd = photoLayer(0, vec2(u + seed * 0.37, hgt), 1.5, pn, pr);
          col = mix(col, base * pd * 0.95, pf);
          bRough = mix(bRough, 0.6 + 0.4 * pr, pf);
          bBump *= 1.0 - pf; bPN = pn; bPF = pf; bPK = 1;
        }
      }
    } else if (stone) {
      // coursed sandstone: course heights 0.20-0.30 m, random block lengths 0.4-0.9 m
      float cH = 0.22;
      float rowF = hgt / cH;
      float row = floor(rowF);
      float rh = hb(row * 1.3 + seed);
      float unitL = 0.26 + 0.1 * rh;
      float ux = u / unitL + hb(row + seed * 3.1) * 7.0;
      float cell = floor(ux);
      // a joint at the left of a cell is omitted with some probability (merging cells into longer blocks)
      float jl = step(0.45, hb(cell * 0.71 + row * 9.3 + seed));
      float jlPrev = step(0.45, hb((cell - 1.0) * 0.71 + row * 9.3 + seed));
      float blockId = jl > 0.5 ? cell : (jlPrev > 0.5 ? cell - 1.0 : cell - 2.0);
      vec2 f = vec2(fract(ux), fract(rowF)); vec2 fw = vec2(fwidth(ux), fwidth(rowF));
      float jx = jl * (1.0 - smoothstep(0.0, 0.035 + fw.x, f.x)) + (1.0 - smoothstep(0.0, 0.035 + fw.x, 1.0 - f.x)) * step(0.45, hb((cell + 1.0) * 0.71 + row * 9.3 + seed));
      float jy = 1.0 - smoothstep(0.0, 0.05 + fw.y, min(f.y, 1.0 - f.y));
      float j = max(jx, jy);
      float aa = smoothstep(0.35, 1.0, max(fw.x, fw.y));
      float sh = hb(blockId * 1.37 + row * 17.3 + seed);
      float sh2 = hb(blockId * 5.1 + row * 3.7);
      vec3 sc = base * (0.84 + 0.26 * sh) * mix(vec3(1.0), vec3(1.04, 0.98, 0.9), sh2) * (0.9 + 0.18 * n4.g);
      // sooty weathering patches (whole blocks darkened)
      float soot = smoothstep(0.55, 0.8, n3.r * 0.7 + hb(blockId + row * 2.0) * 0.45);
      sc *= 1.0 - 0.18 * smoothstep(0.5, 0.9, texture2D(uNoise, vec2(u * 0.35, hgt * 0.04) + seed * 0.01).b);
      sc *= mix(1.0, 0.7, soot * 0.45);
      vec3 mortar = base * 0.62;
      col = mix(mix(sc, mortar, j * 0.8), base * 0.9, aa);
      bBump = (1.0 - j) * (1.0 - aa) * (0.7 + 0.3 * sh);
      if (uPhotoOn > 0.5) {
        float pf = 1.0 - smoothstep(30.0, 55.0, dist);
        if (pf > 0.0) {
          vec3 pn; float pr;
          float pd = photoLayer(1, vec2(u + seed * 0.53, hgt), 1.2, pn, pr);
          col = mix(col, base * pd * mix(1.0, 0.7, soot * 0.45), pf);
          bRough = mix(bRough, 0.7 + 0.3 * pr, pf);
          bBump *= 1.0 - pf; bPN = pn; bPF = pf; bPK = 1;
        }
      }
    } else {
      vec4 n5 = texture2D(uNoise, vec2(w.x + w.z, w.y) / 0.21);
      float pebble = n5.a * 0.6 + n4.b * 0.4;
      col = base * (0.86 + 0.22 * pebble) * (1.0 - 0.12 * smoothstep(0.6, 0.9, n3.r));
      bRough = 0.95; bBump = pebble * 1.4;
    }
    // grime: darker near ground, streaks under windows
    col *= 0.88 + 0.12 * smoothstep(0.0, 1.2, hgt);
    float underEave = smoothstep(eave - 0.9, eave - 0.05, hgt) * (1.0 - smoothstep(eave, eave + 0.3, hgt));
    col *= 1.0 - 0.14 * underEave;
    col *= 1.0 - 0.06 * smoothstep(0.55, 0.85, n3.r) * (1.0 - smoothstep(0.0, 1.5, hgt));
    bAO = (0.65 + 0.35 * smoothstep(0.0, 1.5, hgt)) * (1.0 - 0.35 * underEave);
    // stone plinth / base course
    if (!shop && !industrial) {
      float pfw = fwidth(hgt);
      float plinth = (1.0 - smoothstep(0.5 - pfw, 0.5 + pfw, hgt)) * smoothstep(-pfw, pfw, hgt);   // below floor level (sloping ground) the wall itself carries on down
      vec3 pc = (c == 10 || c == 11 || c >= 6 && c <= 7) ? lin3(vec3(0.30, 0.30, 0.31)) : (stone ? base * 0.62 : lin3(vec3(0.48, 0.40, 0.30)));
      float pj = smoothstep(0.0, 0.05 + fwidth(u / 0.9), min(fract(u / 0.9), 1.0 - fract(u / 0.9)));
      col = mix(col, pc * (0.85 + 0.15 * pj) * (0.9 + 0.15 * n4.g), plinth);
      col = mix(col, pc * 1.35, (1.0 - smoothstep(0.0, 0.04 + pfw, abs(hgt - 0.52))) * 0.8); // weathered top edge
      bBump = mix(bBump, pj * 0.5, plinth);
    }
    // date-stone plaque on some old terraces
    if (old && kind == 1 && surf == 0 && L > 8.0 && hb(seed * 1.7 + L) < 0.3) {
      vec2 fwp = vec2(fwidth(u), fwidth(hgt));
      vec2 pc = vec2(L * 0.5, eave - 0.75);
      float pl = boxAA(vec2(u, hgt), pc - vec2(0.42, 0.24), pc + vec2(0.42, 0.24), fwp);
      float digits = step(0.45, fract((u - pc.x + 0.3) / 0.15)) * step(abs(u - pc.x), 0.3) * step(abs(hgt - pc.y), 0.08);
      col = mix(col, mix(lin3(vec3(0.78, 0.70, 0.55)), lin3(vec3(0.25, 0.22, 0.18)), digits), pl);
    }
    // age: soot-darkened gritstone (stronger on gables and stacks), dirtier brick
    if (old && !shop) {
      float gable = smoothstep(eave - 0.3, eave + 0.8, hgt);
      float sootN = smoothstep(0.35, 0.85, n3.r * 0.6 + texture2D(uNoise, vec2(u * 0.13, hgt * 0.11) + seed * 0.01).g * 0.6);
      float k = stone ? (0.25 + 0.35 * gable + 0.25 * sootN) : (0.1 + 0.15 * gable + 0.12 * sootN);
      if (surf == 3) k += 0.2;
      col *= 1.0 - clamp(k, 0.0, 0.62) * (c == 9 ? 0.55 : 1.0);
    }
    // weathering (all ages): rain streaks, north-face algae, rising damp, efflorescence
    if (!shop) {
      vec4 wn = texture2D(uNoise, vec2(u * 0.6, hgt * 0.08) + seed * 0.013);
      float streak = smoothstep(0.55, 0.95, wn.b) * smoothstep(0.62, 0.9, texture2D(uNoise, vec2(u * 0.09, 0.3) + seed * 0.02).r);
      col *= 1.0 - 0.18 * streak;
      float north = clamp(-Nw.z, 0.0, 1.0);
      float damp = (1.0 - smoothstep(0.0, 1.1 + 0.6 * n3.g, abs(hgt)));
      col = mix(col, col * vec3(0.78, 0.86, 0.72), clamp(north * 0.45 * smoothstep(0.45, 0.8, n3.g) + damp * 0.35 * smoothstep(0.4, 0.75, n4.g), 0.0, 0.6));
      col = mix(col, lin3(vec3(0.78, 0.77, 0.72)), (brick ? 0.18 : 0.0) * damp * smoothstep(0.7, 0.9, wn.a));
      bRough = clamp(bRough + 0.05 * streak, 0.0, 1.0);
    }
    // ground contact: damp band and a thin strip of dirt / weeds at the foot of the wall
    if (!shop) {
      float gc = 1.0 - smoothstep(0.0, 0.4, abs(hgt));
      col *= 1.0 - 0.28 * gc;
      float wd = (1.0 - smoothstep(0.0, 0.1, abs(hgt))) * smoothstep(0.55, 0.8, texture2D(uNoise, vec2(u / 0.4, 0.5)).g);
      col = mix(col, lin3(vec3(0.20, 0.24, 0.12)), wd * 0.7);
    }
    // baked AO (inside corners, neighbours)
    col *= mix(0.8, 1.0, vAO);
    bAO *= mix(0.6, 1.0, vAO);
    if (dress && hgt > (shop ? 3.55 : 0.3)) {
      // dressed quoins on the corners, alternating long/short
      float qd = min(u, L - u);
      float qr = floor(hgt / 0.32);
      float qw = mod(qr, 2.0) < 0.5 ? 0.55 : 0.3;
      vec2 fwq = vec2(fwidth(u), fwidth(hgt));
      float quoin = (1.0 - smoothstep(qw - fwq.x, qw + fwq.x, qd)) * (1.0 - smoothstep(0.0, 0.03 + fwq.y, 0.015 - min(fract(hgt / 0.32), 1.0 - fract(hgt / 0.32)) + 0.015));
      quoin = (1.0 - smoothstep(qw - fwq.x, qw + fwq.x, qd)) * smoothstep(0.0, 0.025 + fwq.y, min(fract(hgt / 0.32), 1.0 - fract(hgt / 0.32)));
      col = mix(col, dressCol * (0.92 + 0.1 * n4.g), quoin * (1.0 - smoothstep(300.0, 600.0, dist)));
      // string course between floors (stone only)
      if (c == 9) col = mix(col, dressCol, boxAA(vec2(0.5, hgt), vec2(0.0, eave - 0.35), vec2(1.0, eave - 0.2), fwq) * 0.8);
    }
    if (shop && hgt < 3.55) {
      // ---- ground-floor shopfronts (units of ~5.5 m)
      float nu = max(1.0, floor(L / 5.5 + 0.5));
      float uw = L / nu;
      float unit = floor(u / uw);
      float lu = u - unit * uw;
      float uh = hb(unit * 5.31 + seed * 0.71 + floor(L));
      float uh2 = hb(unit * 2.17 + seed * 1.37 + 3.0);
      vec2 fw = vec2(fwidth(u), fwidth(hgt)) * 0.75;
      vec3 fasc = uh < 0.18 ? lin3(vec3(0.05, 0.06, 0.16)) : uh < 0.34 ? lin3(vec3(0.04, 0.04, 0.045)) : uh < 0.48 ? lin3(vec3(0.30, 0.05, 0.08))
                : uh < 0.62 ? lin3(vec3(0.07, 0.22, 0.14)) : uh < 0.74 ? lin3(vec3(0.06, 0.22, 0.58)) : uh < 0.86 ? lin3(vec3(0.42, 0.06, 0.08)) : lin3(vec3(0.80, 0.79, 0.74));
      vec3 letter = uh < 0.86 ? lin3(vec3(0.88, 0.85, 0.75)) : lin3(vec3(0.07, 0.08, 0.10));
      vec3 pil = dress ? dressCol : (c == 10 || c == 11 ? lin3(vec3(0.62, 0.61, 0.58)) : lin3(vec3(0.20, 0.20, 0.21)));
      float pw = 0.32;
      vec3 sc = pil;
      float fas = boxAA(vec2(lu, hgt), vec2(pw, 2.95), vec2(uw - pw, 3.45), fw);
      // either a light plaque panel or a thin pinstripe border
      float pin = clamp(boxAA(vec2(lu, hgt), vec2(pw + 0.08, 3.0), vec2(uw - pw - 0.08, 3.4), fw) - boxAA(vec2(lu, hgt), vec2(pw + 0.11, 3.03), vec2(uw - pw - 0.11, 3.37), fw), 0.0, 1.0);
      float plq = boxAA(vec2(lu, hgt), vec2(uw * 0.3, 3.08), vec2(uw * 0.7, 3.32), fw);
      vec3 fcol = mix(fasc, letter, (uh2 < 0.45 ? plq * 0.85 : pin) * (1.0 - smoothstep(80.0, 200.0, dist)));
      // door at one side, display window across the rest
      bool doorLeft = uh2 < 0.5;
      float dx0 = doorLeft ? pw + 0.15 : uw - pw - 1.15, dx1 = dx0 + 1.0;
      float doorM = boxAA(vec2(lu, hgt), vec2(dx0, 0.0), vec2(dx1, 2.35), fw);
      float wx0 = doorLeft ? dx1 + 0.12 : pw + 0.12, wx1 = doorLeft ? uw - pw - 0.12 : dx0 - 0.12;
      float win = boxAA(vec2(lu, hgt), vec2(wx0, 0.6), vec2(wx1, 2.8), fw);
      float riser = boxAA(vec2(lu, hgt), vec2(wx0, 0.0), vec2(wx1, 0.6), fw);
      float nm = max(1.0, floor((wx1 - wx0) / 1.7 + 0.5));
      float mw = (wx1 - wx0) / nm;
      float mull = (1.0 - smoothstep(0.025, 0.025 + fw.x, abs(fract((lu - wx0) / mw + 0.5) - 0.5) * mw)) * win;
      float transom = (1.0 - smoothstep(0.025, 0.025 + fw.y, abs(hgt - 2.35))) * win;
      float frameW = clamp(win - boxAA(vec2(lu, hgt), vec2(wx0 + 0.05, 0.65), vec2(wx1 - 0.05, 2.75), fw), 0.0, 1.0);
      bool shutter = uh2 > 0.86;
      vec3 glassC = lin3(vec3(0.03, 0.035, 0.045)) + lin3(vec3(0.22, 0.2, 0.17)) * smoothstep(0.4, 1.0, hb(floor(lu / 0.4) + unit)) * 0.25 * step(hgt, 1.6);
      if (shutter) glassC = lin3(vec3(0.42, 0.43, 0.44)) * (0.85 + 0.15 * step(0.5, fract(hgt / 0.08)));
      sc = mix(sc, fasc * 1.1, riser);
      sc = mix(sc, glassC, win);
      sc = mix(sc, lin3(vec3(0.06, 0.06, 0.07)), max(max(mull, transom), frameW) * (shutter ? 0.0 : 1.0));
      sc = mix(sc, mix(fasc * 0.8, glassC, boxAA(vec2(lu, hgt), vec2(dx0 + 0.15, 0.9), vec2(dx1 - 0.15, 2.1), fw)) * 0.8, doorM);
      sc = mix(sc, fcol, fas);
      // cornice above fascia
      sc = mix(sc, pil * 0.9, boxAA(vec2(lu, hgt), vec2(0.0, 3.45), vec2(uw, 3.55), fw));
      col = mix(sc, col, 0.0);
      bRough = mix(0.6, 0.16, win * (shutter ? 0.0 : 1.0));
      bMetal = 0.0; bBump = 0.0;
      bAO = mix(1.0, 0.7, doorM) * mix(1.0, 0.4, win);
    }
    if (bayW) {
      // bay window: glazing band across each face, white frames, stone sill & head
      vec2 fw = vec2(fwidth(u), fwidth(hgt)) * 0.75;
      float m = L < 0.6 ? 0.08 : 0.12;
      float glass = boxAA(vec2(u, hgt), vec2(m, 0.8), vec2(L - m, 2.45), fw);
      float frame = boxAA(vec2(u, hgt), vec2(m - 0.07, 0.73), vec2(L - m + 0.07, 2.52), fw);
      float tr = (1.0 - smoothstep(0.025, 0.025 + fw.y, abs(hgt - 2.0))) * glass;
      float ml = L > 1.0 ? (1.0 - smoothstep(0.025, 0.025 + fw.x, abs(u - L * 0.5))) * glass : 0.0;
      if (old) {
        // sash glazing bars on Victorian bays
        float hy = abs(fract((hgt - 0.8) / 0.41 + 0.5) - 0.5) * 0.41;
        ml = max(ml, (1.0 - smoothstep(0.018, 0.018 + fw.y, hy)) * glass * step(hgt, 2.0));
      }
      float sill = boxAA(vec2(u, hgt), vec2(-0.1, 0.6), vec2(L + 0.1, 0.73), fw);
      float head = boxAA(vec2(u, hgt), vec2(-0.1, 2.52), vec2(L + 0.1, 2.95), fw);
      vec3 white = lin3(vec3(0.86, 0.86, 0.84));
      float wh = hb(seed + floor(w.x * 0.3) + floor(w.z * 0.3));
      vec3 gl = lin3(vec3(0.10, 0.11, 0.12));
      if (wh < 0.5) gl = mix(gl, lin3(vec3(0.62, 0.62, 0.6)), smoothstep(1.6, 1.5, hgt) * 0.8);
      col = mix(col, white, frame);
      col = mix(col, gl * 0.85, glass);
      col = mix(col, white, max(tr, ml));
      col = mix(col, dress || stone ? (dress ? dressCol : base * 1.15) : lin3(vec3(0.62, 0.58, 0.5)), max(sill, head * 0.9));
      bRough = mix(bRough, 0.12, glass * (1.0 - max(tr, ml)));
      bBump = mix(bBump, 0.0, max(frame, max(sill, head)));
    }
    if ((surf == 0 || (shop && hgt > 3.6)) && L > 1.8 && hgt < eave - 0.25 && hgt > 0.0) {
      float hOff = shop ? 3.6 : 0.0;
      bool arched = kind == 6 || kind == 11;
      float fh = industrial ? 4.2 : (arched ? 7.0 : (mill ? 3.5 : 2.75));
      float nb = max(1.0, floor(L / (industrial ? 5.5 : (mill ? 2.6 : 3.1)) + 0.5));
      float bw = L / nb;
      float bay = floor(u / bw);
      float lu = u - bay * bw;
      float fl = shop ? 1.0 + floor((hgt - hOff) / fh) : floor(hgt / fh);
      float lh = shop ? (hgt - hOff) - (fl - 1.0) * fh : hgt - fl * fh;
      float bayH = hb(bay * 3.7 + seed * 1.3 + L);
      vec2 fw = vec2(fwidth(u), fwidth(hgt)) * 0.75;
      bool mullioned = old && stone && !shop && !arched && !mill && hb(seed * 0.71) < 0.55;
      float winW = industrial ? min(bw * 0.7, 3.5) : (arched ? 1.1 : (mill ? 1.3 : (mullioned ? min(bw * 0.62, 1.9) : min(bw * 0.48, 1.35))));
      float winB = industrial ? 2.2 : (arched ? 1.2 : 0.85), winT = industrial ? 3.4 : (arched ? max(3.2, eave - 1.0) : 2.2);
      if (fl == 0.0 && !industrial && !arched) { winB = 0.9; winT = 2.15; }
      float topLimit = eave - 0.2 - (shop ? hOff + (fl - 1.0) * fh : fl * fh);
      winT = min(winT, topLimit - 0.25);
      bool door = (fl == 0.0) && (bayH < (industrial ? 0.2 : 0.33)) && L > 4.0;
      vec2 lo = vec2(bw * 0.5 - winW * 0.5, winB), hi = vec2(bw * 0.5 + winW * 0.5, winT);
      if (door) { lo = vec2(bw * 0.5 - (industrial ? 1.8 : 0.48), 0.02); hi = vec2(bw * 0.5 + (industrial ? 1.8 : 0.48), industrial ? 3.6 : 2.05); }
      bool skip = (industrial && fl > 0.0) || (!door && bayH > 0.93 && !industrial);
      if (!skip && winT > winB + 0.4) {
        vec2 lp = vec2(lu, lh);
        // --- recessed opening via parallax: look through the wall plane to the frame plane behind it
        float depth = door ? 0.2 : 0.15;
        vec3 dpdx = dFdx(w), dpdy = dFdy(w);
        float dux = dFdx(vW.x), duy = dFdy(vW.x);
        vec3 r1 = cross(dpdy, Nw), r2 = cross(Nw, dpdx);
        float det = dot(dpdx, r1);
        vec3 T = sign(det) * (dux * r1 + duy * r2);
        T = normalize(T - Nw * dot(T, Nw) + vec3(1e-6));
        vec3 vv = normalize(cameraPosition - w);
        float ndv = max(dot(vv, Nw), 0.5);
        vec2 lp2 = lp - vec2(dot(vv, T), vv.y) * depth / ndv;
        float open = boxAA(lp, lo, hi, fw);                 // hole in the wall face
        float back = boxAA(lp2, lo, hi, fw);                // frame plane seen through the hole
        float frameIn = clamp(back - boxAA(lp2, lo + 0.055, hi - 0.055, fw), 0.0, 1.0);
        float glass = boxAA(lp2, lo + 0.055, hi - 0.055, fw);
        if (arched && !door) {
          float ar = (hi.x - lo.x) * 0.5;
          vec2 ac = vec2((lo.x + hi.x) * 0.5, hi.y - ar);
          float m1 = mix(1.0, 1.0 - smoothstep(ar - fw.x, ar + fw.x, length(lp - ac)), step(ac.y, lh));
          float m2 = mix(1.0, 1.0 - smoothstep(ar - 0.075 - fw.x, ar - 0.075 + fw.x, length(lp2 - ac)), step(ac.y, lp2.y));
          open *= m1; glass *= m2 * m1; frameIn *= m1;
        }
        float revealM = clamp(open - back, 0.0, 1.0) + open * (1.0 - step(0.5, back));
        revealM = clamp(revealM, 0.0, 1.0);
        float sill = boxAA(lp, vec2(lo.x - 0.13, lo.y - 0.16), vec2(hi.x + 0.13, lo.y), fw) * (door ? 0.0 : 1.0);
        float lintel = boxAA(lp, vec2(lo.x - 0.15, hi.y), vec2(hi.x + 0.15, hi.y + 0.24), fw) * ((stone || brick) && !industrial ? 1.0 : 0.0);
        float step0 = door ? boxAA(lp, vec2(lo.x - 0.1, -0.2), vec2(hi.x + 0.1, 0.12), fw) : 0.0;
        // glazing bars (at the frame plane)
        float gb = door ? 0.0 : (1.0 - smoothstep(0.022, 0.022 + fw.x, abs(lp2.x - bw * 0.5))) * glass;
        if (!door && !industrial) gb = max(gb, (1.0 - smoothstep(0.03, 0.03 + fw.y, abs(lp2.y - (lo.y + hi.y) * 0.5))) * glass);
        if (!door && (old || mill) && !industrial) {
          // small-pane timber sashes / mill glazing
          float wq = hi.x - lo.x, hq = hi.y - lo.y;
          float nx = mill ? 4.0 : (mullioned ? 2.0 : 3.0) * max(1.0, floor(wq / 1.0 + 0.5)) / (mullioned ? 1.0 : 1.0);
          float ny = mill ? 4.0 : 4.0;
          vec2 pq = vec2((lp2.x - lo.x) / wq * nx, (lp2.y - lo.y) / hq * ny);
          vec2 fq = abs(fract(pq) - 0.5) * vec2(wq / nx, hq / ny);
          vec2 fwq = fwidth(pq) * vec2(wq / nx, hq / ny);
          // fq runs from 0 in the middle of a pane to half a pane at its edge: the bars are the edges
          float bars = max(smoothstep(wq / nx * 0.5 - 0.016 - fwq.x, wq / nx * 0.5 - 0.016 + fwq.x, fq.x), smoothstep(hq / ny * 0.5 - 0.016 - fwq.y, hq / ny * 0.5 - 0.016 + fwq.y, fq.y));
          gb = max(gb, bars * glass * (1.0 - smoothstep(0.3, 0.8, max(fwq.x, fwq.y) * 10.0)));
        }
        float fade = 1.0 - smoothstep(250.0, 700.0, dist);
        vec3 frameCol = shop ? lin3(vec3(0.93, 0.93, 0.9)) : accentFrame(seed + (c >= 6 ? 0.5 : 0.0));
        float wh = hb(bay * 1.9 + fl * 7.0 + seed);
        float wy = (lp2.y - lo.y) / max(hi.y - lo.y, 0.1), wxr = (lp2.x - lo.x) / max(hi.x - lo.x, 0.1);
        // glass: sky reflection grows at grazing angles, interior darkness otherwise
        vec3 refl = skyLUT(reflect(-vv, Nw)) * 0.14;
        float fres = 0.1 + 0.25 * pow(1.0 - ndv, 3.0);
        vec3 inner = lin3(vec3(0.035, 0.04, 0.045));
        if (wh < 0.35) inner = mix(inner, lin3(vec3(0.42, 0.42, 0.40)), smoothstep(0.6, 0.5, wy) * 0.55);            // net curtain
        else if (wh < 0.6) inner = mix(inner, lin3(vec3(0.38, 0.34, 0.28)), (1.0 - smoothstep(0.3 + 0.4 * hb(wh * 9.0) - 0.02, 0.3 + 0.4 * hb(wh * 9.0), 1.0 - wy)) * 0.6); // blind
        else if (wh < 0.78) inner = mix(inner, accentDoor(wh * 13.0) * 0.8, smoothstep(0.32, 0.38, abs(wxr - 0.5)) * 0.7); // curtains
        vec3 glassCol = mix(inner, refl, fres);
        vec3 roomE = vec3(0.0);
        if (uInterior > 0.5 && !door) {
          // ---- interior mapping: ray into a virtual room behind the glass
          vec3 rd = -vv;
          vec3 rl = vec3(dot(rd, T), rd.y, max(-dot(rd, Nw), 0.05));     // x along wall, y up, z into room
          float Wr = max(3.2, (hi.x - lo.x) * 2.2), Hr = 2.6, Dr = 3.0 + 2.0 * hb(seed + bay * 1.3 + fl);
          float floorY = lo.y - 0.9;
          vec3 ro = vec3(lp2.x - (lo.x + hi.x) * 0.5, lp2.y - floorY, 0.0);
          float tx = ((rl.x > 0.0 ? Wr * 0.5 : -Wr * 0.5) - ro.x) / (abs(rl.x) < 1e-4 ? 1e-4 : rl.x);
          float ty = ((rl.y > 0.0 ? Hr : 0.0) - ro.y) / (abs(rl.y) < 1e-4 ? 1e-4 : rl.y);
          float tz = Dr / rl.z;
          float tm = min(tx, min(ty, tz));
          vec3 hp = ro + rl * tm;
          float rh = hb(seed * 3.3 + bay * 7.1 + fl * 1.9);
          vec3 wallC = rh < 0.3 ? lin3(vec3(0.78, 0.72, 0.62)) : rh < 0.55 ? lin3(vec3(0.70, 0.74, 0.76)) : rh < 0.75 ? lin3(vec3(0.74, 0.66, 0.58)) : lin3(vec3(0.62, 0.66, 0.58));
          vec3 rc;
          if (tm == ty && rl.y < 0.0) rc = (rh < 0.5 ? lin3(vec3(0.36, 0.24, 0.15)) : lin3(vec3(0.32, 0.30, 0.34))) * (0.8 + 0.2 * step(0.5, fract(hp.x * 3.0)));  // floor
          else if (tm == ty) rc = lin3(vec3(0.85, 0.84, 0.80));                       // ceiling
          else if (tm == tz) {                                                          // back wall + furniture / picture / door
            rc = wallC;
            float fx = hb(rh * 13.0);
            if (fx < 0.55 && hp.y < 0.85 && abs(hp.x - (fx - 0.27) * Wr) < 0.9) rc = lin3(vec3(0.18, 0.14, 0.12)) * (0.7 + 0.6 * fx);   // sofa / sideboard
            if (fx > 0.6 && abs(hp.x) < 0.45 && hp.y < 2.05) rc = lin3(vec3(0.42, 0.34, 0.26));                                 // door
            if (abs(hp.x + 0.6 * (fx - 0.5)) < 0.3 && abs(hp.y - 1.6) < 0.22) rc = lin3(vec3(0.25, 0.3, 0.4)) * (0.6 + fx);    // picture
          } else rc = wallC * 0.82;                                                      // side walls
          // light falls off into the room; warm/cool tint
          float lit = mix(1.0, 0.45, clamp(hp.z / Dr, 0.0, 1.0)) * (0.75 + 0.5 * hb(rh * 5.0));
          vec3 tint = rh < 0.5 ? vec3(1.05, 0.98, 0.9) : vec3(0.95, 1.0, 1.05);
          roomE = rc * tint * lit * 0.16;
          // curtains / nets / blinds stay in front of the room
          float cov = 0.0; vec3 covC = vec3(0.0);
          if (wh < 0.35) { cov = smoothstep(0.6, 0.5, wy) * 0.65; covC = lin3(vec3(0.85, 0.85, 0.82)); }
          else if (wh < 0.6) { cov = (1.0 - smoothstep(0.3 + 0.4 * hb(wh * 9.0) - 0.02, 0.3 + 0.4 * hb(wh * 9.0), 1.0 - wy)); covC = lin3(vec3(0.75, 0.68, 0.55)); }
          else if (wh < 0.78) { cov = smoothstep(0.32, 0.38, abs(wxr - 0.5)); covC = accentDoor(wh * 13.0) * 1.3; }
          roomE = mix(roomE, covC * 0.16, cov);
          float ndvR = clamp(dot(vv, Nw), 0.0, 1.0);
          float fr = min(0.6, 0.04 + 0.96 * pow(1.0 - ndvR, 5.0));
          roomE *= 1.0 - fr;
          glassCol = lin3(vec3(0.015, 0.016, 0.018));
        }
        vec3 doorCol = industrial ? lin3(vec3(0.45, 0.47, 0.48)) : accentDoor(seed + bay * 0.37);
        vec3 revCol = (dress || stone ? (dress ? dressCol : base) : col) * 0.55;
        // shade the reveals: top in shadow, sides mid, bottom lit
        float topRev = smoothstep(hi.y - 0.02, hi.y + 0.02, lp2.y);
        revCol *= mix(1.0, 0.45, topRev);
        col = mix(col, revCol, revealM * fade);
        col = mix(col, frameCol, frameIn * fade);
        if (door) {
          float panel = boxAA(lp2, lo + vec2(0.18, 0.25), vec2(hi.x - 0.18, 1.0), fw) + boxAA(lp2, vec2(lo.x + 0.18, 1.15), vec2(hi.x - 0.18, hi.y - 0.45), fw);
          vec3 dc = mix(doorCol, doorCol * 0.75, clamp(panel, 0.0, 1.0));
          float fan = boxAA(lp2, vec2(lo.x + 0.12, hi.y - 0.38), vec2(hi.x - 0.12, hi.y - 0.12), fw);
          dc = mix(dc, glassCol, fan);
          col = mix(col, dc, glass * fade);
          bRough = mix(bRough, 0.35, glass * fade);
        } else {
          col = mix(col, glassCol, glass * fade);
          bEmis += roomE * glass * fade * (1.0 - gb);
          col = mix(col, frameCol, gb * fade);
          bRough = mix(bRough, 0.18, glass * fade * (1.0 - gb));
          bMetal = mix(bMetal, 0.0, glass * fade);
          bAO *= mix(1.0, 0.12, glass * fade); // windows mostly reflect the street opposite, not open sky
        }
        // protruding sill / lintel / step (lighter, with a dark underside line)
        vec3 dressing = dress ? dressCol : (stone ? base * 1.12 : lin3(vec3(0.82, 0.80, 0.75)));
        col = mix(col, dressing * (0.95 + 0.08 * n4.r), max(max(sill, lintel), step0) * fade);
        float underSill = boxAA(lp, vec2(lo.x - 0.13, lo.y - 0.24), vec2(hi.x + 0.13, lo.y - 0.16), fw) * (door ? 0.0 : 1.0);
        col *= 1.0 - 0.45 * underSill * fade;
        if (mullioned && !door) {
          float wq = hi.x - lo.x; float nl = max(2.0, floor(wq / 0.6 + 0.5));
          float mp = abs(fract((lp.x - lo.x) / wq * nl + 0.5) - 0.5) * wq / nl;
          float mul = (1.0 - smoothstep(0.06 - fw.x, 0.06 + fw.x, mp)) * open * step(lo.x + 0.1, lp.x) * step(lp.x, hi.x - 0.1);
          col = mix(col, dressing * 0.85, mul * fade);
        }
        if (door && old && (stone || brick) && !industrial) {
          float sur = clamp(boxAA(lp, vec2(lo.x - 0.2, lo.y), vec2(hi.x + 0.2, hi.y + 0.3), fw) - open, 0.0, 1.0);
          float key = boxAA(lp, vec2((lo.x + hi.x) * 0.5 - 0.11, hi.y), vec2((lo.x + hi.x) * 0.5 + 0.11, hi.y + 0.38), fw);
          col = mix(col, dressing * (stone ? 0.95 : 1.0), max(sur, key) * fade);
        }
        float surround = dress && c == 9 ? clamp(boxAA(lp, lo - 0.2, hi + 0.2, fw) - open, 0.0, 1.0) : 0.0;
        col = mix(col, dressCol, surround * fade);
        bBump = mix(bBump, 0.0, open);
        bAO *= mix(1.0, 0.75, revealM);
        // far: simple darker band suggestion
        float far = smoothstep(250.0, 700.0, dist);
        col = mix(col, col * 0.9, far * 0.3);
      }
    }
    bAlb = col;
  } else if (surf == 1) {
    // pitched roof tiles / slates: courses on constant height lines
    vec3 along = normalize(cross(Nw, vec3(0.0, 1.0, 0.0)) + vec3(1e-5));
    float slope = sqrt(max(1.0 - Nw.y * Nw.y, 0.05));
    float down = w.y / slope; // distance along slope
    float ac = dot(w, along);
    bool slate = (c == 4 || c == 5 || kind == 1 || c == 2 || kind == 6 || c >= 8);
    vec3 rc = slate ? lin3(vec3(0.25, 0.26, 0.28)) : (c == 0 || c == 3) ? lin3(vec3(0.46, 0.28, 0.22)) : (c == 6) ? lin3(vec3(0.38, 0.30, 0.25)) : lin3(vec3(0.33, 0.33, 0.33));
    if (industrial) rc = lin3(vec3(0.42, 0.43, 0.44));
    vec2 tp = slate ? vec2(ac / 0.5, down / 0.25) : vec2(ac / 0.27, down / 0.17);
    float row = floor(tp.y);
    tp.x += mod(row, 2.0) * 0.5;
    vec2 f = fract(tp); vec2 fw = fwidth(tp);
    float aa = smoothstep(0.15, 0.5, max(fw.x, fw.y));
    float shadow = mix(smoothstep(0.0, 0.3, f.y) * 0.22 + 0.78, 0.88, aa);
    float gap = mix(smoothstep(0.0, 0.06 + fw.x, min(f.x, 1.0 - f.x)), 1.0, aa);
    float th = hb(floor(tp.x) + row * 13.1 + seed);
    float th2 = hb(floor(tp.x) * 3.1 + row * 7.7 + seed * 0.3);
    vec3 col = rc * (0.9 + 0.18 * th * (1.0 - aa)) * mix(vec3(1.0), slate ? vec3(0.9, 0.9, 0.92) : vec3(1.08, 0.95, 0.9), th2 * (1.0 - aa)) * shadow * (0.7 + 0.3 * gap);
    // darker weathering towards the gutters
    col *= mix(0.72, 1.0, smoothstep(0.0, 1.2, w.y - vWf.z + 0.5));
    col = mix(col, lin3(vec3(0.30, 0.33, 0.16)), smoothstep(0.58, 0.85, n3.g) * (old ? 0.4 : 0.12)); // moss / lichen
    if (old) col *= 0.88 + 0.12 * n4.r;
    bAlb = col * (0.9 + 0.15 * n4.b);
    if (uPhotoOn > 0.5 && slate) {
      float pf = 1.0 - smoothstep(35.0, 60.0, dist);
      if (pf > 0.0) {
        vec3 pn; float pr;
        float pd = photoLayer(2, vec2(ac, -down), 4.5, pn, pr);
        bAlb = mix(bAlb, rc * pd * mix(0.72, 1.0, smoothstep(0.0, 1.2, w.y - vWf.z + 0.5)), pf);
        bPN = pn; bPF = pf; bPK = 2;
      }
    }
    bRough = slate ? 0.72 : 0.8;
    // occasional roof-lights
    {
      float cellA = floor(ac / 6.5);
      float hs = hb(cellA * 3.1 + seed * 0.37);
      float up = (w.y - vWf.z) / slope;
      vec2 fwr = vec2(fwidth(ac), fwidth(up)) + 1e-4;
      float c0 = cellA * 6.5 + 3.25;
      float sky = boxAA(vec2(ac, up), vec2(c0 - 0.3, 1.0), vec2(c0 + 0.3, 1.9), fwr) * step(hs, 0.18);
      float skyF = clamp(sky - boxAA(vec2(ac, up), vec2(c0 - 0.25, 1.05), vec2(c0 + 0.25, 1.85), fwr), 0.0, 1.0);
      bAlb = mix(bAlb, lin3(vec3(0.05, 0.06, 0.07)), sky); bAlb = mix(bAlb, lin3(vec3(0.2, 0.2, 0.21)), skyF);
      bRough = mix(bRough, 0.12, sky - skyF);
    }
    bBump = shadow * 0.8 + (1.0 - gap) * 0.3;
  } else if (surf == 8) {
    vec3 fc = accentFascia(seed);
    if (old) fc = (c == 4 || c == 5 || c == 9) ? brickCol(c) * 0.82 : lin3(vec3(0.06, 0.06, 0.065));
    float fj = smoothstep(0.0, 0.03 + fwidth(vW.x), min(fract(vW.x * 0.0 + (w.x + w.z) / 2.4), 1.0 - fract((w.x + w.z) / 2.4)));
    bAlb = fc * (0.92 + 0.08 * fj); bRough = 0.45; bAO = 1.0;
  } else if (surf == 9) {
    float rj = fract(vW.x / 0.45);
    vec3 rcol = (c == 0 || c == 3 || c == 6) ? lin3(vec3(0.42, 0.26, 0.20)) : lin3(vec3(0.24, 0.25, 0.26));
    bAlb = rcol * (0.75 + 0.35 * smoothstep(0.0, 0.25, rj)); bRough = 0.6; bBump = rj;
  } else if (surf == 12) {
    bAlb = lin3(vec3(0.62, 0.63, 0.64)); bRough = 0.4; bMetal = 0.3;
  } else if (surf == 10) {
    bAlb = lin3(vec3(0.05, 0.05, 0.055)); bRough = 0.35; bMetal = 0.0;
  } else if (surf == 11) {
    vec3 sc0 = (c == 9 || c == 4 || c == 5) ? brickCol(c) * 0.88 : lin3(vec3(0.62, 0.60, 0.56));
    float crs = smoothstep(0.0, 0.06 + fwidth(w.y / 0.35), min(fract(w.y / 0.35), 1.0 - fract(w.y / 0.35)));
    float st = smoothstep(0.4, 0.85, texture2D(uNoise, vec2(w.x + w.z, w.y) / 3.0).r);
    bAlb = sc0 * (0.8 + 0.2 * crs) * (1.0 - 0.3 * st) * (0.9 + 0.15 * n4.g); bRough = 0.85; bBump = crs;
  } else if (surf == 6) {
    bAlb = lin3(vec3(0.52, 0.28, 0.18)) * (0.8 + 0.3 * n4.r); bRough = 0.85;
  } else if (surf == 4) {
    bAlb = lin3(vec3(0.16, 0.15, 0.14)); bRough = 0.9; bAO = 0.6;
  } else {
    // flat roof: felt / gravel / metal
    // bitumen felt / grey membrane / weathered profiled sheet, ponding stains, rooflight strips
    float rt = hb(seed * 2.3);
    vec3 col = industrial ? (rt < 0.5 ? lin3(vec3(0.50, 0.51, 0.51)) : lin3(vec3(0.44, 0.45, 0.45))) : (rt < 0.6 ? lin3(vec3(0.32, 0.32, 0.33)) : lin3(vec3(0.44, 0.44, 0.45)));
    col *= 0.85 + 0.25 * n4.r;
    vec4 rs = texture2D(uNoise, w.xz / 23.0);
    col = mix(col, col * 0.7, smoothstep(0.55, 0.8, rs.r) * 0.6);                  // ponding / dirt
    { float rl2 = step(0.88, fract(w.z / 6.0)) * step(0.35, fract(w.x / 7.5)) * step(0.85, hb(floor(w.x / 7.5) + floor(w.z / 6.0) * 3.1 + seed)) * step(0.5, hb(seed * 5.3)); col = mix(col, lin3(vec3(0.5, 0.53, 0.55)), rl2 * 0.6); } // occasional rooflights
    col = mix(col, col * vec3(0.8, 0.9, 0.75), smoothstep(0.65, 0.85, rs.g) * 0.4);   // algae
    bRough = 0.85; bMetal = 0.0;
    if (industrial) {
      float rib = 0.5 + 0.5 * sin(w.x * 6.2831 / 0.3); col *= 0.94 + 0.06 * mix(rib, 0.5, clamp(fwidth(w.x / 0.3), 0.0, 1.0));
      float rl = step(0.86, fract(w.z / 7.0)) * step(0.3, fract(w.x / 9.0));
      col = mix(col, lin3(vec3(0.42, 0.44, 0.45)), rl * 0.8); bRough = mix(0.6, 0.3, rl);
    }
    bAlb = col;
  }
  hbSun = bakedSun(w);
}
`;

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
    key: 'buildings', uniforms: { uInterior: BLD.uInterior, ...PHOTO },
    vertexPars: 'attribute vec4 aW; attribute vec4 aB; attribute vec4 aN4; varying vec4 vW; flat varying vec3 vWf; flat varying vec4 vB; varying float vAO;',
    vertex: { begin_vertex: '$\n vW = aW; vWf = aW.yzw; vB = aB; vAO = aN4.w;' },
    fragmentPars: BLD_FRAG,
    fragment: {
      map_fragment: `
        vec3 bNw = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
        buildingSurface(vAerialWorld, bNw); diffuseColor.rgb = bAlb;`,
      roughnessmap_fragment: 'float roughnessFactor = bRough;',
      metalnessmap_fragment: 'float metalnessFactor = bMetal;',
      normal_fragment_begin: `$
        {
          vec3 dpdx = dFdx(vAerialWorld), dpdy = dFdy(vAerialWorld);
          float bx = dFdx(bBump), by = dFdy(bBump);
          vec3 r1 = cross(dpdy, bNw), r2 = cross(bNw, dpdx);
          float det = dot(dpdx, r1);
          vec3 grad = sign(det) * (bx * r1 + by * r2);
          float fade = 1.0 - smoothstep(15.0, 60.0, distance(vAerialWorld, cameraPosition));
          vec3 Nw2 = abs(det) * bNw - grad * 0.02 * fade; Nw2 = dot(Nw2, Nw2) > 1e-24 ? normalize(Nw2) : bNw;
          if (uPhotoNrm > 0.5 && bPF > 0.0) {
            vec3 Tt = bPK == 2 ? normalize(cross(bNw, vec3(0.0, 1.0, 0.0)) + 1e-5) : normalize(cross(vec3(0.0, 1.0, 0.0), bNw) + 1e-5);
            vec3 Bt = normalize(cross(bNw, Tt));
            if (bPK != 2) Bt = vec3(0.0, 1.0, 0.0);
            vec3 Np = normalize(Tt * bPN.x * 1.3 + Bt * bPN.y * 1.3 + Nw2 * bPN.z);
            Nw2 = normalize(mix(Nw2, Np, bPF));
          }
          normal = normalize((viewMatrix * vec4(Nw2, 0.0)).xyz);
        }`,
      lights_fragment_begin: lightsBegin,
      aomap_fragment: 'reflectedLight.indirectDiffuse *= bAO; reflectedLight.indirectSpecular *= bAO;',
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
