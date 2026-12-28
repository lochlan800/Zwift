import { inParts } from '../render/parts.js';
import * as THREE from 'three';
import { patchMaterial } from './shared.js';
import { ghostPicture } from './ghostsigns.js';
import { shopSigns } from './shops.js';
import { MASON } from './masonry.js';
import { HOUSE_GLSL, NEAR_GLSL } from './housepaint.js';
import { Houses, partsOf } from './houses.js';
import { glassMaterial, HOLES } from './glass.js';
import { trimMaterial } from './trim.js';
import { NEAR_LITE, FAR_LITE } from './litehouse.js';
import { mulberry32 } from './heightfield.js';
import { S_WALL, S_ROOF, S_FLAT, S_CHIM, S_SHOP, S_POT, S_BAY, S_FASCIA, S_RIDGE, S_DARK, S_CAP, S_METAL, KINDS, GeoBuf, obb, obbAxis, clipHalfB, clipHalf, panelRows, triOriented, hash2b, polyArea, triangulate } from './bldgeo.js';

export const pubFronts = [];
// shop units found while building facades (used to place awnings, A-boards, the clock)
export const shopUnits = [];
export const BLD = { lite: false, level: 0, uInterior: { value: 1 } }; // level: 0 high, 1 medium, 2 low // low tier: skip small decorative geometry
const CELL = 600, NEARBY = new Set(['house', 'terrace', 'residential', 'commercial', 'retail', 'other', 'pub']);

// Split long sloping terraces into house-width units stepped to the street gradient, and add
// single-storey rear outshuts to many old terrace houses.
function expandTerraces(list, hf, roadIdx, bIdx) {
  if (!hf) return list;
  const out = [];
  const tq = { seg: null, d: 0, t: 0, y: 0 };
  for (const b of list) {
    // the shape the laser survey saw, further off as well: the house, its wings and lean-tos with roofs of their own
    if (b.q && !b._near && b.p && b.p.length >= 3 && !b.landmarkModel && !b._spire && !b._millChimney) { const T = partsOf(b, b.p); if (T) { for (const t of T) out.push({ ...b, q: undefined, p: t.p, e: t.e, h: t.h, r: t.r, _lean: t.lean, _axis: t.axis, _parent: b, _wing: !t.main }); continue; } }
    if (!b.p || b.p.length < 3 || !(b.k === 'terrace' || (b._old && b.k === 'house')) || (b.r || 'flat') === 'flat') { if (!b._near) out.push(b); continue; }
    const O = b._near && b._axis ? obbAxis(b.p, b._axis[0], b._axis[1]) : obb(b.p);
    if (b._near && (!O || O.hl < 3)) continue;
    if (!O || O.hl < 6) { if (!b._near) out.push(b); continue; }
    const P0 = [O.cx - O.ux * O.hl, O.cz - O.uz * O.hl], P1 = [O.cx + O.ux * O.hl, O.cz + O.uz * O.hl];
    const dh = hf.sample(P1[0], P1[1]) - hf.sample(P0[0], P0[1]);
    const n = Math.max(1, Math.round(O.hl * 2 / 5.4));
    // rear side: the long side away from the nearest road
    const rv = roadIdx && roadIdx.query(O.cx + O.vx * (O.hw + 6), O.cz + O.vz * (O.hw + 6), 6, null, tq) ? -1 : 1;
    const pieces = [];
    if (b._near) { /* its own houses are built already */ } else if (Math.abs(dh) > 0.7 && n > 1) {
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
    if (b._old && !BLD.lite && !(b._dr > 260)) {
      for (let k = 0; k < n; k++) {
        if (hash2b(b.p[0][0] + k * 3.1, b.p[0][1] - k) > 0.55) continue;
        const uc = -O.hl + (2 * O.hl * (k + 0.5)) / n, w = Math.min(2.6, (2 * O.hl) / n - 0.6), d = 2.8;
        const v0 = rv * O.hw, v1 = rv * (O.hw + d);
        const rect = [[uc - w / 2, v0], [uc + w / 2, v0], [uc + w / 2, v1], [uc - w / 2, v1]].map(([u, v]) => [O.cx + u * O.ux + v * O.vx, O.cz + u * O.uz + v * O.vz]);
        let base = Infinity; for (const q of rect) base = Math.min(base, hf.sample(q[0], q[1]));
        if (bIdx && rect.some((q) => { const o = bIdx.find(q[0], q[1], 0.3); return o && o !== b; })) continue;
        out.push({ p: rect, h: 3.3, e: 2.4, b: base, r: 'gabled', k: 'shed', c: b._way ? b._way.side : b.c, _old: true, _parent: b, _dr: b._dr });
      }
    }
  }
  return out;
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
  if (roof === 'lean' ? H - E < 0.25 : roof !== 'flat' && (H - E < 0.4 || O.hw < 1.2)) roof = 'flat';
  // keep pitch plausible (<= 52 deg)
  const low = roof === 'lean' ? Math.sign(b._lean[0] * O.vx + b._lean[1] * O.vz) || 1 : 0;   // a lean-to falls towards low * v
  if (roof !== 'flat' && !low) { const maxRise = O.hw * 1.28; if (H - E > maxRise) H = E + maxRise; }
  const rise = H - E;
  const s = roof === 'flat' ? 0 : rise / (low ? 2 * O.hw : O.hw);
  const k = O.hl - O.hw;
  const toUV = (x, z) => { const dx = x - O.cx, dz = z - O.cz; return [dx * O.ux + dz * O.uz, dx * O.vx + dz * O.vz]; };
  const toXZ = (u, v) => [O.cx + u * O.ux + v * O.vx, O.cz + u * O.uz + v * O.vz];
  const roofH = roof === 'gabled' ? (u, v) => E + s * (O.hw - Math.abs(v))
    : roof === 'hipped' ? (u, v) => E + s * Math.min(O.hw - Math.abs(v), O.hl - Math.abs(u))
      : low ? (u, v) => E + s * (O.hw - low * v) : () => H;
  const c = Math.min(15, b.c | 0);
  // colour, old or not, and one of eight looks (kind of brick or slate, stone or painted sills) shared by the houses of a block
  const q0 = (b._parent || b).p[0], cA = c + (b._old ? 16 : 0) + 32 * Math.floor(hash2b(Math.floor(q0[0] / 45) * 1.7 + c, Math.floor(q0[1] / 45) * 2.3) * 7.999);
  const seed = (rnd() * 255) | 0, fine = !(b._dr > 120);   // no gutters, ridge tiles and pots on houses too far off to see them
  const bottom = base - 1.5, turn = outSign > 0 ? -1 : 1;   // below 0: the metres along a wall run from right to left as seen from outside (litehouse.js)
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
      const bayOk = !b._wing && !shopEdge && roadIdx && len > 4.2 && E > 4.2 && roof !== 'flat' && (c <= 5 || c === 8 || c === 9)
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
      G.ao = turn * aoAt(x0, z0);
      const a0 = G.v(x0, bottom, z0, nx, 0, nz, t0 * len, len, base, eaveAbs, cA, kind, sw, seed);
      G.ao = turn * aoAt(x1, z1);
      const a1 = G.v(x1, bottom, z1, nx, 0, nz, t1 * len, len, base, eaveAbs, cA, kind, sw, seed);
      G.ao = turn * aoAt(x0, z0);
      const b0 = G.v(x0, y0, z0, nx, 0, nz, t0 * len, len, base, eaveAbs, cA, kind, sw, seed);
      G.ao = turn * aoAt(x1, z1);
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
  const addPlane = (pl, hfun, nrm, surf, du = 0) => {
    if (pl.length < 3) return;
    const tris = triangulate(pl);
    const ids = pl.map((q) => {
      const [x, z] = toXZ(q[0], q[1]);
      return G.v(x, base + hfun(q[0], q[1]), z, nrm[0], nrm[1], nrm[2], q[0] + du, q[1], base, eaveAbs, cA, kind, surf, seed);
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
  const sun = roof === 'flat' ? 0 : panelRows(O.hw, s, O.hl, roof !== 'gabled');
  if (roof === 'flat') {
    addPlane(uvPoly, () => H, [0, 1, 0], S_FLAT);
  } else if (low) {
    addPlane(uvPoly, roofH, planeN(0, -s * low), S_ROOF, 9999);
  } else if (roof === 'gabled') {
    addPlane(clipHalf(uvPoly, 0, 1, 0), (u, v) => E + s * (O.hw - v), planeN(0, -s), S_ROOF, sun);
    addPlane(clipHalf(uvPoly, 0, -1, 0), (u, v) => E + s * (O.hw + v), planeN(0, s), S_ROOF, sun);
  } else {
    let F = clipHalf(clipHalf(clipHalf(uvPoly, 0, 1, 0), -1, 1, -k), 1, 1, -k);
    addPlane(F, (u, v) => E + s * (O.hw - v), planeN(0, -s), S_ROOF, sun);
    F = clipHalf(clipHalf(clipHalf(uvPoly, 0, -1, 0), -1, -1, -k), 1, -1, -k);
    addPlane(F, (u, v) => E + s * (O.hw + v), planeN(0, s), S_ROOF, sun);
    F = clipHalf(clipHalf(uvPoly, 1, -1, k), 1, 1, k);
    addPlane(F, (u, v) => E + s * (O.hl - u), planeN(-s, 0), S_ROOF, 9999);
    F = clipHalf(clipHalf(uvPoly, -1, -1, k), -1, 1, k);
    addPlane(F, (u, v) => E + s * (O.hl + u), planeN(s, 0), S_ROOF, 9999);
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
        if (!BLD.lite && fine) quad(A, Bq, ya - 0.17, ya + 0.03, yb - 0.17, yb + 0.03, nx, nz, S_FASCIA);
        // gutter on horizontal eaves
        if (Math.abs(ya - yb) < 0.05 && l > 1.0 && BLD.level === 0 && fine) {
          const go = 0.08;
          const A2 = [A[0] + nx * go, A[1] + nz * go], B2 = [Bq[0] + nx * go, Bq[1] + nz * go];
          quad(A2, B2, ya - 0.3, ya - 0.14, yb - 0.3, yb - 0.14, nx, nz, S_DARK);
          if (!longest || l > longest.l) longest = { A, Bq, nx, nz, y: ya, l, ex: ex / l, ez: ez / l };
        }
      }
    }
    // downpipes at the ends of the longest eave (houses / terraces / town centre)
    if (longest && (kind <= 2 || b._tc) && !BLD.lite && fine) {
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
    if (ru > 0.3 && !low && BLD.level === 0 && fine) {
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
  if (roof !== 'flat' && !low && !b._wing && !(b._dr > 900) && (kind <= 2 || b._tc) && O.hl > 2.5 && b.k !== 'shed' && b.k !== 'garage') {
    const spots = [];
    if (kind === 1 || O.hl > 9) { const sp = b._old ? 5.2 : 6.5; for (let u = -O.hl + sp * 0.5; u < O.hl - 1.5; u += sp + rnd() * 0.6) spots.push(u); }
    else if (rnd() < (b._tc ? 1 : 0.85)) { spots.push((rnd() < 0.5 ? -1 : 1) * (O.hl - (roof === 'hipped' ? O.hw * 0.9 : 0.6))); if (rnd() < (b._tc ? 0.7 : 0.35)) spots.push(-spots[0]); }
    for (const u of spots) {
      const top = base + roofH(u, 0) + 0.6 + rnd() * 1.0;
      const yb = base + roofH(u, 0.5) - 0.6;
      prism(u, 0, 0.45, 0.7, yb, top, S_CHIM, S_FLAT);
      if (BLD.level === 0 && fine) prism(u, 0, 0.52, 0.77, top - 0.2, top + 0.02, S_CAP, S_CAP);
      const np = BLD.lite || !fine ? 0 : 2 + (rnd() < 0.4 ? 1 : 0);
      for (let k = 0; k < np; k++) prism(u, (k - (np - 1) / 2) * 0.42, 0.1, 0.1, top - 0.02, top + 0.32 + rnd() * 0.12, S_POT, S_POT);
      const ra = BLD.level > 0 || !fine ? 1 : rnd();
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
  // ---- the houses along the ride: real openings, frames, sills, shop fronts (houses.js)
  const near = new Houses({ roadIdx, tcIdx, bIdx, hf, level: BLD.level, shops: shopUnits, pubs: pubFronts }), reach = BLD.level === 0 ? 72 : BLD.level === 1 ? 56 : 38;
  if (roadIdx && bIdx && hf) for (const [i, b] of features.buildings.entries()) { if (!b._way || !(b._dr < reach) || b.landmarkModel || b._spire || b._millChimney || !NEARBY.has(b.k)) continue; try { b._near = near.build(b); } catch (e) { b._near = false; console.warn('house', e && e.message); } if ((i & 63) === 0) await slicer.tick(); }
  const list = expandTerraces(features.buildings, hf, roadIdx, bIdx);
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
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.0, envMapIntensity: 1.0 });
  const lightsBegin = THREE.ShaderChunk.lights_fragment_begin.replace(
    'getSunLightInfo( sunLight, directLight );', 'getSunLightInfo( sunLight, directLight ); directLight.color *= hbSun;');
  const paint = (m, key, near) => patchMaterial(m, {
    key, lite: near ? NEAR_LITE : FAR_LITE, uniforms: { uInterior: BLD.uInterior, ...(near ? { uGhost: { value: ghostPicture() } } : { uSigns: { value: shopSigns() } }), ...MASON },
    vertexPars: 'attribute vec4 aW; attribute vec4 aB; attribute vec4 aN4; varying vec4 vW; flat varying vec3 vWf; flat varying vec4 vB; varying float vAO;' + (near ? 'attribute vec4 aO; attribute vec4 aS; flat varying vec4 vO; varying vec4 vS;' : ''),
    vertex: { begin_vertex: '$\n vW = aW; vWf = aW.yzw; vB = aB; vAO = abs(aN4.w);' + (near ? ' vO = aO; vS = aS;' : '') },
    fragmentPars: near ? NEAR_GLSL : HOUSE_GLSL,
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
  paint(mat, 'buildings', false);
  const group = new THREE.Group();
  group.name = 'buildings';
  for (const G of cells.values()) {
    const geo = G.build();
    if (!geo) continue;
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true; m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    group.add(inParts(m, { cell: 120 })); await slicer.tick();
  }
  // for every stretch of street: walls and roofs, glass and doors, and all that stands out of the wall (only from close by)
  const wall = paint(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, envMapIntensity: 1 }), 'house-near', true), glass = glassMaterial(BLD.uInterior), trim = trimMaterial(), fine = BLD.level === 0 ? 260 : BLD.level === 1 ? 200 : 120; let nv = 0;
  for (const [B, m] of [...near.cells.values()].flatMap((c) => [[c.G, wall], [c.W, glass]]).concat([...near.trims.values()].map((J) => [J, trim]))) {
    nv += B.n; const g = B.build(); if (!g) continue; const o = new THREE.Mesh(g, m); o.castShadow = m !== glass; o.receiveShadow = true; o.matrixAutoUpdate = false; o.name = m === wall ? 'houses' : m === glass ? 'house-glass' : 'house-trim'; 
    group.add(inParts(o, m === wall ? { cell: 80, kinds: B.kinds, far: HOLES } : m === glass ? { cell: 80 } : { cell: 40, kinds: B.kinds, gone: fine, soft: true })); await slicer.tick();
  }
  console.info('houses along the ride', near.count, 'corners', nv, 'stretches', near.cells.size);
  return { group, material: mat, near: { count: near.count, corners: nv, ghosts: near.ghosts } };
}
