import { inParts } from '../render/parts.js';
import * as THREE from 'three';
import { layPavements } from './pavements.js';
import { SegmentIndex, pointInPoly, splitByCell } from './heightfield.js';
import { Grow, takeIndex } from './grow.js';
import { patchMaterial, GRID_GLSL, WET_GLSL, SKYLINE_GLSL } from './shared.js';
import { GROUND, GROUND_GLSL } from './ground.js';
import { endDip, rampOf, RIM, tiltAt } from './crossings.js';

// type codes used by the road shader
export const RT = { MAJOR: 0, MAJOR_DASH: 1, MINOR: 2, SERVICE: 3, TRACK: 4, FOOT: 5, PATH: 6, PAVE: 7, KERB: 8, BALLAST: 9, RAIL: 10, PARAPET: 11, CYCLE: 12, TOWN: 13, BLOCK: 14, XC: 15, STONE: 16, BANK: 17, TACT: 18 };

const KIND = {
  primary: { t: RT.MAJOR, w: 7.3, lift: 0.07, pave: true },
  secondary: { t: RT.MAJOR, w: 7.0, lift: 0.07, pave: true },
  tertiary: { t: RT.MAJOR_DASH, w: 6.5, lift: 0.065, pave: true },
  unclassified: { t: RT.MAJOR_DASH, w: 5.5, lift: 0.06, pave: false },
  residential: { t: RT.MINOR, w: 5.5, lift: 0.06, pave: true },
  service: { t: RT.SERVICE, w: 3.5, lift: 0.055, pave: false },
  track: { t: RT.TRACK, w: 3.0, lift: 0.04, pave: false },
  footway: { t: RT.FOOT, w: 2.0, lift: 0.045, pave: false },
  cycleway: { t: RT.CYCLE, w: 2.5, lift: 0.045, pave: false },
  path: { t: RT.PATH, w: 1.6, lift: 0.035, pave: false },
  // crushed-stone park path (a rolled buff-grey limestone top with a scatter of loose chippings)
  stone: { t: RT.STONE, w: 2.6, lift: 0.045, pave: false },
  // cross-country course across park grass (Thornes Park): a worn strip, no kerbs, follows the LiDAR ground closely
  xc: { t: RT.XC, w: 5.0, lift: 0.03, pave: false },
};
const URBAN = new Set([3, 5, 10, 6, 8, 9]);
const RANK = { primary: 5, secondary: 4, tertiary: 3, unclassified: 2, residential: 1, service: 0.5 };

// ---- photo-scanned asphalt (Poly Haven, CC0), inlined into the single-file build
import asDiffUrl from '../textures/asphalt_07_diff_1k.jpg';
import asNRUrl from '../textures/asphalt_07_nrf_1k.webp';
import { ROAD_LITE } from './litepaint.js';
/** painted chequered lines across the road (start and finish): x, z of the middle, then the way the ride goes; all 0 = none */
export const LINES = { value: [new THREE.Vector4(), new THREE.Vector4()] };
export const ASPHALT = { uAsD: { value: null }, uAsNR: { value: null }, uAsOn: { value: 0 }, uAsNormal: { value: 1 }, uAsMean: { value: new THREE.Vector3(0.2, 0.2, 0.2) } };
export function loadAsphalt(renderer, normals = true) {
  const loader = new THREE.TextureLoader();
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const setup = (t, srgb) => { t.premultiplyAlpha = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t; };
  ASPHALT.uAsNormal.value = normals ? 1 : 0;
  let n = 0;
  const done = () => { if (++n === 3) ASPHALT.uAsOn.value = 1; };
  ASPHALT.uAsD.value = loader.load(asDiffUrl, (t) => {
    setup(t, true);
    // mean linear luminance, so the photo only contributes detail around our calibrated albedo
    try {
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const g = c.getContext('2d'); g.drawImage(t.image, 0, 0, 32, 32);
      const px = g.getImageData(0, 0, 32, 32).data; const acc = [0, 0, 0], n4 = px.length / 4;
      for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k++) acc[k] += Math.pow(px[i + k] / 255, 2.2);
      ASPHALT.uAsMean.value.set(acc[0] / n4, acc[1] / n4, acc[2] / n4);
    } catch (e) { /* keep default */ }
    done();
  });
  ASPHALT.uAsNR.value = loader.load(asNRUrl, (t) => { setup(t, false); done(); });
  done();
}
export function roadInfo(r) { return KIND[r.k] || null; }
export function roadWidth(r) { const K = KIND[r.k]; return Math.max(1.2, r.w || (K ? K.w : 4)); }

function lcAt(hf, lc, x, z) {
  const i = Math.round((x - hf.x0) / hf.res), j = Math.round((z - hf.z0) / hf.res);
  if (i < 0 || j < 0 || i >= hf.cols || j >= hf.rows) return 0;
  return lc[j * hf.cols + i];
}

// Decide pavements per road (urban + suitable kind)
export function annotateRoads(features, hf, lc) {
  for (const r of features.roads) {
    if (!r.tu || !KIND[r.k] || KIND[r.k].t > RT.SERVICE || r.p.length < 2) continue; let len = 0; for (let i = 0; i + 1 < r.p.length && len < 45; i++) len += Math.hypot(r.p[i + 1][0] - r.p[i][0], r.p[i + 1][2] - r.p[i][2]);
    if (len < 45) { const a = r.p[0], b = r.p[r.p.length - 1], x = (a[0] + b[0]) / 2, z = (a[2] + b[2]) / 2; if (!features.buildings.some((h) => Math.abs(h.p[0][0] - x) < 60 && Math.abs(h.p[0][1] - z) < 60 && pointInPoly(x, z, h.p)) && !features.roads.some((q) => q !== r && !q.tu && KIND[q.k] && q.p.some((c) => Math.hypot(c[0] - x, c[2] - z) < 6 && Math.hypot(c[0] - a[0], c[2] - a[2]) > 0.6 && Math.hypot(c[0] - b[0], c[2] - b[2]) > 0.6)) && !(features.rail || []).some((q) => q.p.some((c) => Math.hypot(c[0] - x, c[2] - z) < 12))) r.tu = 0; }   // a passage through a house that is not on the map: an ordinary bit of street
  }
  for (const r of features.roads) {
    const K = KIND[r.k];
    r._w = roadWidth(r);
    r._pave = 0;
    if (!K || r.tu) continue;
    if (K.pave) {
      let urban = 0;
      for (let i = 0; i < r.p.length; i += 3) if (URBAN.has(lcAt(hf, lc, r.p[i][0], r.p[i][2]))) urban++;
      if (urban / Math.ceil(r.p.length / 3) > 0.4) r._pave = r.k === 'residential' ? 1.8 : 2.0;
    }
  }
  // a short piece of a street between two others that have pavements has them too
  const at = new Map(), k = (p) => Math.round(p[0] * 2) * 1000003 + Math.round(p[2] * 2);
  for (const r of features.roads) if (r._pave) for (const p of [r.p[0], r.p[r.p.length - 1]]) { const l = at.get(k(p)); if (l) l.push(r); else at.set(k(p), [r]); }
  for (const r of features.roads) {
    const K = KIND[r.k]; if (!K || !K.pave || r._pave || r.tu || r.p.length < 2) continue; let len = 0; for (let i = 0; i + 1 < r.p.length && len < 80; i++) len += Math.hypot(r.p[i + 1][0] - r.p[i][0], r.p[i + 1][2] - r.p[i][2]);
    const a = at.get(k(r.p[0])), b = at.get(k(r.p[r.p.length - 1])), same = (l) => l && l.some((q) => q.k === r.k && (q.n || '') === (r.n || '')); if (len < 80 && same(a) && same(b)) r._pave = r.k === 'residential' ? 1.8 : 2.0;
  }
}

export function buildRoadIndex(features) {
  const idx = new SegmentIndex(24);
  for (const r of features.roads) {
    if (r.tu || !KIND[r.k]) continue;
    const hw = r._w / 2 + (r._pave || 0) + (r._verge || 0);
    for (let i = 0; i + 1 < r.p.length; i++) {
      const a = r.p[i], b = r.p[i + 1];
      idx.add(a[0], a[1], a[2], b[0], b[1], b[2], hw, r).i = i;
    }
  }
  return idx;
}

// A path that feet have worn into the grass is nothing built: near the ride it lies on the land and follows it. wornPaths gives it a point
// every metre (before the road index is made); layWorn sets the heights once the land is ready. Where it meets the ride it keeps the ride's.
export function wornPaths(roads, near) {
  let n = 0;
  for (const r of roads) {
    if (r.k !== 'path' || r.tu || r.br || r.p.length < 2 || !r.p.some((q) => near(q[0], q[2]))) continue;
    const p = r.p, m = r._meet, P = [], tilt = [], own = [], carries = [], from = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[i + 1]; P.push(a); tilt.push(m ? m.tilt[i] : 0); own.push(m ? m.own[i] : 1); carries.push(m ? m.carries[i] : 0); from.push([i, 0]); if (!b) break;
      for (let k = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 1.1), j = 1; j < k; j++) { const t = j / k; P.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); tilt.push(m ? m.tilt[i] + (m.tilt[i + 1] - m.tilt[i]) * t : 0); own.push(0); carries.push(m && m.carries[i] && m.carries[i + 1] ? 1 : 0); from.push([i, t]); }
    }
    r.p = P; r._meet = { ground: m && m.ground, ends: m ? m.ends : [0, 0], tilt: Float32Array.from(tilt), own: Uint8Array.from(own), carries: Uint8Array.from(carries), dip: m && m.dip ? m.dip.map((D) => D && Float32Array.from(from, ([i, t]) => (t ? D[i] + (D[i + 1] - D[i]) * t : D[i]))) : null, dipE: m && m.dipE }; r._land = Float32Array.from(tilt, (t, i) => 1 - Math.max(t, carries[i])); n++;
  }
  return n;
}
export function layWorn(roads, hf, idx) {
  for (const r of roads) if (r._land) r.p.forEach((q, i) => { q[1] += (hf.sample(q[0], q[2]) - q[1]) * r._land[i]; });
  for (const s of idx.segs) if (s.ref._land) { s.ay = s.ref.p[s.i][1]; s.by = s.ref.p[s.i + 1][1]; }
}

// Carve/raise terrain so it sits just below every road (no poke-through). Under a street with kerbs that is 18 cm. Beside a path nothing
// would hide such a step, so near the ride the land comes up to a finger's width below it, and a second look (settle) takes it down
// again wherever its 4 m squares would still show through. near(x, z): is the ride close by?
const CLEAR = 0.05;
export function conformTerrain(hf, features, near = null) {
  const { cols, rows, res } = hf;
  const n = cols * rows;
  const target = new Float32Array(n);
  const weight = new Float32Array(n); // 0 = untouched, 1 = fully set to target
  const consider = (ax, ay, az, bx, by, bz, core, blend, dy = -0.18, lie = null) => {
    const R = core + blend;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - R - hf.x0) / res)), i1 = Math.min(cols - 1, Math.ceil((Math.max(ax, bx) + R - hf.x0) / res));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - R - hf.z0) / res)), j1 = Math.min(rows - 1, Math.ceil((Math.max(az, bz) + R - hf.z0) / res));
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = hf.x0 + i * res, z = hf.z0 + j * res;
      let t = L2 > 0 ? ((x - ax) * dx + (z - az) * dz) / L2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = ax + dx * t - x, pz = az + dz * t - z;
      const d = Math.sqrt(px * px + pz * pz);
      if (d > R) continue;
      let w = d <= core ? 1 : 1 - (d - core) / blend;
      w = w * w * (3 - 2 * w);
      const k = j * cols + i;
      const y = ay + (by - ay) * t + dy + (lie ? lie(t, -px, -pz) : 0);
      if (w > weight[k] + 1e-4 || (Math.abs(w - weight[k]) < 1e-4 && y < target[k])) { weight[k] = w; target[k] = y; }
    }
  };
  for (const r of features.roads) {
    if (r.tu || r.br || !KIND[r.k]) continue;
    const vg = r._verge || 0;
    const core = r._w / 2 + (r._pave || 0) + vg + 1.2;
    const blend = r._w > 4 ? 7 : 4;
    for (let i = 0; i + 1 < r.p.length; i++) {
      if (r._land && r._land[i] === 1 && r._land[i + 1] === 1) continue;
      const a = r.p[i], b = r.p[i + 1], lie = r._meet && (r._meet.tilt[i] > 0 || r._meet.tilt[i + 1] > 0) ? (t, ox, oz) => tiltAt(r, i, ox, oz) * (1 - t) + tiltAt(r, i + 1, ox, oz) * t : null;   // a crossing lies in the slope of the ride
      if (vg) {
        consider(a[0], a[1], a[2], b[0], b[1], b[2], r._w / 2 + 0.6, 0.5, -0.18, lie);
        consider(a[0], a[1], a[2], b[0], b[1], b[2], core, blend, 0.12, lie);
      } else consider(a[0], a[1], a[2], b[0], b[1], b[2], core, blend, near && !r._pave && near(a[0], a[2]) && near(b[0], b[2]) ? KIND[r.k].lift - CLEAR : -0.18, lie);
    }
  }
  for (const r of features.rail || []) {
    if (r.br || r.tu) continue;
    for (let i = 0; i + 1 < r.p.length; i++) { const a = r.p[i], b = r.p[i + 1]; consider(a[0], a[1] - 0.15, a[2], b[0], b[1] - 0.15, b[2], 3.2, 5); }
  }
  const h = hf.h;
  for (let k = 0; k < n; k++) if (weight[k] > 0) h[k] = h[k] + (target[k] - h[k]) * weight[k];
  // bridges: never let the banks/DTM poke through the deck (lower only)
  for (const r of features.roads) {
    if (!r.br || r.tu || !KIND[r.k]) continue;
    const R = r._w / 2 + (r._pave || 0.3) + 1.5;
    for (let i = 0; i + 1 < r.p.length; i++) {
      const a = r.p[i], b = r.p[i + 1];
      const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - R - hf.x0) / res)), i1 = Math.min(cols - 1, Math.ceil((Math.max(a[0], b[0]) + R - hf.x0) / res));
      const j0 = Math.max(0, Math.floor((Math.min(a[2], b[2]) - R - hf.z0) / res)), j1 = Math.min(rows - 1, Math.ceil((Math.max(a[2], b[2]) + R - hf.z0) / res));
      const dx = b[0] - a[0], dz = b[2] - a[2], L2 = dx * dx + dz * dz || 1;
      for (let j = j0; j <= j1; j++) for (let ii = i0; ii <= i1; ii++) {
        const x = hf.x0 + ii * res, z = hf.z0 + j * res;
        let t = ((x - a[0]) * dx + (z - a[2]) * dz) / L2; t = Math.max(0, Math.min(1, t));
        if (Math.hypot(a[0] + dx * t - x, a[2] + dz * t - z) > R) continue;
        const y = a[1] + (b[1] - a[1]) * t - 1.2;
        const k = j * cols + ii;
        if (h[k] > y) h[k] = y;
      }
    }
  }
  if (near) settle(hf, features, near);
}
function settle(hf, features, near) {
  const { h, cols, rows, res, x0, z0 } = hf, list = [];
  for (const r of features.roads) {
    if (r.tu || r.br || !KIND[r.k] || r.p.length < 2) continue; const F = frames(r.p), hw = r._w / 2 + (r._pave || 0) + (r._verge || 0), top = KIND[r.k].lift - CLEAR + 0.006;
    for (let i = 0; i + 1 < r.p.length; i++) if (!(r._land && r._land[i] === 1 && r._land[i + 1] === 1) && (near(r.p[i][0], r.p[i][2]) || near(r.p[i + 1][0], r.p[i + 1][2]))) list.push([r, F, i, hw, top]);
  }
  // the highest the land may be at a place: y. Its three corners go down by as little as will do
  const under = (x, z, y) => {
    const u = (x - x0) / res, v = (z - z0) / res, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i + 1 >= cols || j + 1 >= rows) return 0;
    const a = u - i, b = v - j, k = j * cols + i, low = a + b < 1, p = low ? k : k + cols + 1, q = k + 1, s = k + cols, P = low ? 1 - a - b : a + b - 1, Q = low ? a : 1 - b, S = low ? b : 1 - a, over = h[p] * P + h[q] * Q + h[s] * S - y;
    if (over <= 0) return 0; const f = over / (P * P + Q * Q + S * S); h[p] -= f * P; h[q] -= f * Q; h[s] -= f * S; return over;
  };
  for (let pass = 0, any = 1; pass < 7 && any > 0; pass++) {
    any = 0;
    for (const L of list) {
      const [r, F, i, hw, top] = L; if (L.done) continue; const a = r.p[i], b = r.p[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 1.2)), m = Math.max(2, Math.ceil(hw * 2 / 1.1)), tilted = r._meet && (r._meet.tilt[i] > 0 || r._meet.tilt[i + 1] > 0); let most = 0;
      for (let q = 0; q <= m; q++) {
        const o = -hw + 2 * hw * q / m, ax = a[0] + F.nx[i] * o, az = a[2] + F.nz[i] * o, bx = b[0] + F.nx[i + 1] * o, bz = b[2] + F.nz[i + 1] * o, ya = a[1] + top + (tilted ? tiltAt(r, i, F.nx[i] * o, F.nz[i] * o) : 0), yb = b[1] + top + (tilted ? tiltAt(r, i + 1, F.nx[i + 1] * o, F.nz[i + 1] * o) : 0);
        for (let k = 0; k <= n; k++) { const t = k / n; most = Math.max(most, under(ax + (bx - ax) * t, az + (bz - az) * t, ya + (yb - ya) * t)); }
      }
      for (const e of [0, 1]) if (i + e === (e ? r.p.length - 1 : 0)) { const c = e ? b : a; for (let k = 0; k < 8; k++) most = Math.max(most, under(c[0] + Math.cos(k * 0.785) * hw, c[2] + Math.sin(k * 0.785) * hw, c[1] + top)); }   // (its round end)
      if (most > 0.012) any++;
    }
  }
}

// ---------------------------------------------------------------------------------------------

class RibbonBuilder {
  constructor() { this.pos = new Grow(); this.nor = new Grow(); this.road = new Grow(); this.mark = new Grow(); this.idx = new Grow(Uint32Array); this.n = 0; this.gw = null; this.cross = null; }
  vert(x, y, z, nx, ny, nz, u, v, hw, t, m) {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.road.push(u, v, hw, t);
    // give-way: signed distance from the stop line, lane side, active
    let gx = 1e4, side = 0, act = 0;
    const G = this.gw;
    if (this.cross != null) { gx = u - this.cross; act = 2; }
    else if (G) {
      // linear in u so interpolation across long ribbon quads stays exact
      const useStart = G.g0 >= 0 && (G.g1 < 0 || u < G.L * 0.5);
      if (useStart) { gx = u - G.g0; side = -1; act = 1; } else if (G.g1 >= 0) { gx = (G.L - u) - G.g1; side = 1; act = 1; }
    }
    this.mark.push(m, gx, side, act);
    return this.n++;
  }
  quad(a, b, c, d) { this.idx.push(a, c, b, b, c, d); } // a,b along left edge... see usage
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.take(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.take(), 3));
    g.setAttribute('aRoad', new THREE.BufferAttribute(this.road.take(), 4));
    g.setAttribute('aMark', new THREE.BufferAttribute(this.mark.take(), 4));
    g.setIndex(new THREE.BufferAttribute(takeIndex(this.idx, this.n), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

// per-point left-normal (miter averaged) and cumulative distance
function frames(p) {
  const n = p.length, L = new Float32Array(n), nx = new Float32Array(n), nz = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[2] - a[2];
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    nx[i] = dz; nz[i] = -dx; // left of travel
    if (i > 0) L[i] = L[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
  }
  return { L, nx, nz };
}

/** Strip of constant offset range [o0,o1] (metres, +left) at height offset, flat-up normals */
function strip(B, p, F, o0, o1, dy, type, hw, markFn, keepFn) {
  let prev = null;
  for (let i = 0; i < p.length; i++) {
    const keep = keepFn ? keepFn(i) : true;
    if (!keep) { prev = null; continue; }
    const x = p[i][0], z = p[i][2];
    const ya = p[i][1] + (typeof dy === 'function' ? dy(i, o0) : dy), yb = p[i][1] + (typeof dy === 'function' ? dy(i, o1) : dy);
    const m = markFn ? markFn(i) : 1;
    const a = B.vert(x + F.nx[i] * o0, ya, z + F.nz[i] * o0, 0, 1, 0, F.L[i], o0, hw, type, m);
    const b = B.vert(x + F.nx[i] * o1, yb, z + F.nz[i] * o1, 0, 1, 0, F.L[i], o1, hw, type, m);
    if (prev) {
      // prev.a, prev.b, a, b; o1 > o0 means b is to the left
      B.idx.push(prev[0], a, prev[1], prev[1], a, b);
    }
    prev = [a, b];
  }
}
/** vertical wall along offset o from y0 to y1 facing direction sign (+1 = faces left) */
function wall(B, p, F, o, y0, y1, face, type, hw, keepFn, lie = null) {
  let prev = null;
  for (let i = 0; i < p.length; i++) {
    if (keepFn && !keepFn(i)) { prev = null; continue; }
    const x = p[i][0] + F.nx[i] * o, z = p[i][2] + F.nz[i] * o;
    const nx = F.nx[i] * face, nz = F.nz[i] * face, y = p[i][1] + (lie ? lie(i, o) : 0);
    const a = B.vert(x, y + y0, z, nx, 0, nz, F.L[i], y0, hw, type, 1);
    const b = B.vert(x, y + y1, z, nx, 0, nz, F.L[i], y1, hw, type, 1);
    if (prev) {
      if (face > 0) B.idx.push(prev[0], prev[1], a, a, prev[1], b);
      else B.idx.push(prev[0], a, prev[1], prev[1], a, b);
    }
    prev = [a, b];
  }
}

const ROAD_FRAG = /* glsl */`
varying vec4 vRoad; varying float vMark; varying vec3 vGw;
uniform sampler2D uNoise;
vec3 unpackN(vec2 xy) { vec2 n = xy * 2.0 - 1.0; return vec3(n, sqrt(max(0.0, 1.0 - dot(n, n)))); }
${GROUND_GLSL}
uniform vec3 uSkyAmb; uniform vec4 uLines[2];
uniform sampler2D uAsD; uniform sampler2D uAsNR;
uniform float uAsOn; uniform float uAsNormal; uniform vec3 uAsMean;
vec3 rNrm = vec3(0.0, 0.0, 1.0); float rPhotoF = 0.0; float rPaintAmt = 0.0;
// two decorrelated planar samples of the photo-scanned asphalt (2.7 m and 7.3 m, rotated 37 deg)
void asphaltPhoto(vec2 xz, float scl, out vec3 d, out float rough, out vec3 nrm) {
  const mat2 R = mat2(0.7986, 0.6018, -0.6018, 0.7986);
  vec2 u1 = xz / (2.7 * scl), u2 = (R * xz) / (7.3 * scl);
  vec3 d1 = texture2D(uAsD, u1).rgb, d2 = texture2D(uAsD, u2).rgb;
  d = mix(d1, d2, 0.4);
  vec4 q1 = texture2D(uAsNR, u1), q2 = texture2D(uAsNR, u2);
  rough = mix(q1.b, q2.b, 0.4);
  vec3 n1 = unpackN(q1.rg), n2 = unpackN(q2.rg);
  n2.xy = transpose(R) * n2.xy;
  nrm = normalize(vec3(n1.xy + n2.xy * 0.6, n1.z));
}
vec3 rAlb; float rRough; float rBump;
float rVeg = 0.0, rPud = 0.0, rOwn = 0.0, rMud = 0.0; vec3 rNw = vec3(0.0, 1.0, 0.0), hbSunC = vec3(0.0);   // how much of it is grass, standing water, own normal
uniform sampler2D uLandN;
vec3 landN(vec3 w, vec2 slope) { vec3 n = texture2D(uLandN, gridUV(w.xz)).xyz * 2.0 - 1.0; return normalize(normalize(n) + vec3(slope.x, 0.0, slope.y)); }
// what a puddle shows: the sky above, and near the edge of view the dark line of the trees
vec3 puddle(vec3 w, vec3 n) {
  vec3 rd = normalize(w - cameraPosition), r = reflect(rd, n); float f = 0.02 + 0.98 * pow(1.0 - clamp(dot(-rd, n), 0.0, 1.0), 5.0);
  vec3 sky = skyLUT(r); sky = mix(vec3(dot(sky, vec3(0.2126, 0.7152, 0.0722))), sky, 0.40) * vec3(1.04, 1.0, 0.94);   // cloud and haze mixed in: never a pure blue
  return mix(uSkyAmb * vec3(0.030, 0.042, 0.018), sky, smoothstep(0.10, 0.24, r.y + (texture2D(uNoise, r.xz * 1.7).g - 0.5) * 0.16)) * f;
}
vec3 naturalGreen(vec3 c) { return mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 0.74) * vec3(1.07, 0.98, 0.98); }   // as in terrain.js
vec3 lin3(vec3 c) { return pow(c, vec3(2.2)); }
float lineAA(float d, float w) { float fw = max(fwidth(d), 1e-3); return 1.0 - smoothstep(w - fw, w + fw, abs(d)); }
float h1(float x) { return fract(sin(x * 12.9898 + 4.1) * 43758.5453); }
// a soft-edged box: 1 inside. d: distance to its middle on both axes, h: half its size, f: width of a pixel
float boxAt(vec2 d, vec2 h, vec2 f) { vec2 q = 1.0 - smoothstep(h - f, h + f, abs(d)); return q.x * q.y; }
const vec3 G_TAR = vec3(0.1138), G_ROAD = vec3(0.1338);
float rEdgeW = 0.0, rDry = 0.0;   // where water gathers, and what soaks it up instead of shining
// kerbstones, a yard long each: gritstone and concrete by turns, worn, with a dark joint. along: metres along the road, side: which side of it
vec3 kerbstone(float along, float side, vec4 n1, out float joint) {
  float k = along / 0.915, id = floor(k), h = h1(id + side * 37.0), h2 = fract(h * 57.3), fw = fwidth(along) / 0.915, f = min(fract(k), 1.0 - fract(k)); joint = mix(1.0 - smoothstep(0.004, 0.012 + fw, f), 0.03, clamp(fw * 4.0, 0.0, 1.0));
  vec3 c = mix(vec3(0.170, 0.150, 0.118), vec3(0.225, 0.218, 0.200), smoothstep(0.30, 0.55, h2)) * (0.72 + 0.50 * h); return c * (0.78 + 0.44 * n1.a) * (0.86 + 0.28 * n1.g) * (1.0 - 0.72 * joint);
}
// leaves that have come down: single ones where there are few, a drift of them where there are many. much: 0..1
void fallen(vec2 xz, float much, vec2 gx, vec2 gy, float ph, inout vec3 alb, inout float rough) {
  if (much < 0.02) return; if (ph <= 0.0) { alb = mix(alb, G_LEAF * 1.15, much * 0.55); return; }
  vec2 s; vec4 l = gPhoto(xz, 3.0, 1.25, gx, gy, s); float m = smoothstep(0.0, 0.10, l.a - mix(0.93, 0.18, sqrt(much))); vec3 c = l.rgb * mix(vec3(1.45, 1.20, 0.80), vec3(1.15, 1.25, 0.95), texture2D(uNoise, xz / 0.9).r); alb = mix(alb, mix(G_LEAF * 1.15, c, ph), m * mix(0.55, 0.95, ph)); rough = mix(rough, 0.72, m);
}
float nw(float u) { return texture2D(uNoise, vec2(u / 61.0, 0.41)).g; }
void roadSurface(vec3 w) {
  float u = vRoad.x, v = vRoad.y, hw = vRoad.z; int t = int(vRoad.w + 0.5);
  bool rural = t >= 20;
  if (rural) t -= 20;
  bool town = t == ${RT.TOWN};
  if (town) t = 1;
  bool xing = vGw.z > 1.5;
  float gxc = xing ? vGw.x : 1e4;
  vec4 n2 = texture2D(uNoise, w.xz / 23.0);
  vec4 n3 = texture2D(uNoise, w.xz / 3.1);
  vec4 n4 = texture2D(uNoise, w.xz / 1.9);
  float dist = distance(w, cameraPosition);
  vec4 n5 = texture2D(uNoise, w.xz / 0.37);
  float fa = 1.0 - smoothstep(8.0, 40.0, dist);
  // neutral warm-grey asphalt, fine aggregate
  vec3 asph = lin3(vec3(0.27, 0.268, 0.265)) * (1.0 + (n5.a - 0.5) * 0.28 * fa + (n4.b - 0.5) * 0.1) * (0.95 + 0.1 * n2.g);
  float photoRough = 0.9;
  if (uAsOn > 0.5 && (t <= 3 || t == ${RT.TOWN} || t == ${RT.FOOT} || t == ${RT.CYCLE} || t == ${RT.XC})) {
    vec3 pd; vec3 pn;
    asphaltPhoto(w.xz, (t == ${RT.FOOT} || t == ${RT.CYCLE} || t == ${RT.XC}) ? 0.55 : 1.0, pd, photoRough, pn);
    rPhotoF = 1.0 - smoothstep(35.0, 60.0, dist);
    // photo detail replaces the procedural fine aggregate; macro variation stays on top
    vec3 base = lin3(vec3(0.27, 0.268, 0.265)) * (0.95 + 0.1 * n2.g);
    asph = mix(asph, base * mix(vec3(1.0), pd / max(uAsMean, vec3(1e-3)), 0.90), rPhotoF);
    rNrm = pn;
  }
  // on the ground: the way u and v grow, how much ground a pixel covers, how much of the photographs shows there
  vec2 wx = dFdx(w.xz), wy = dFdy(w.xz), acr = vec2(1.0, 0.0), alo = vec2(0.0, 1.0); float px = length(wx) + length(wy), phG = gFade(px), side = v < 0.0 ? -1.0 : 1.0;
  { float det = wx.x * wy.y - wx.y * wy.x; if (abs(det) > 1e-12) { vec2 dv = vec2(dFdx(v), dFdy(v)), du = vec2(dFdx(u), dFdy(u)); acr = vec2(dv.x * wy.y - dv.y * wx.y, dv.y * wx.x - dv.x * wy.x) / det; alo = vec2(du.x * wy.y - du.y * wx.y, du.y * wx.x - du.x * wy.x) / det; } }
  bool drive = t <= 3; vec2 rSl = vec2(0.0); float age = smoothstep(0.34, 0.62, texture2D(uNoise, w.xz / 410.0 + 0.17).r * 0.7 + texture2D(uNoise, vec2(u / 160.0, hw)).g * 0.3), lay = smoothstep(0.0, 0.8, vMark);   // old roads and newer ones; nothing that follows the road where two of them cross
  if (drive && uGOn > 0.5) {
    // seams, stains and tyre marks of a worn road, thirty metres of it at a time, and closer up its cracks and stones, both laid along the road
    vec2 s, ga = vec2(dFdx(u), dFdx(v)), gb = vec2(dFdy(u), dFdy(v)); float turn = floor(u / 180.0); vec4 m = gPhoto(vec2(u, v + 6.7 * turn + hw), 8.0, 30.0, ga, gb, s); asph *= mix(1.0, clamp(m.g / G_ROAD.g, 0.45, 1.6), 0.85 * lay);
    if (phG > 0.0) {
      float wob = (texture2D(uNoise, vec2(u / 27.0, hw * 0.37 + side * 0.2)).r - 0.5) * 2.2; vec4 c = gPhoto(vec2(v + wob + hw, u * 0.94 + (side > 0.0 ? 1.37 : 0.0)), 7.0, 3.1, ga.yx, gb.yx, s);
      float ck = phG * lay * mix(0.25, 1.0, age) * smoothstep(0.30, 0.58, texture2D(uNoise, w.xz / 29.0).g); asph *= mix(1.0, clamp(c.g / G_TAR.g, 0.12, 2.0), ck * 0.85); rSl = (s.x * acr + s.y * alo) * ck * 1.1;
    }
  } else if (drive) {
    float cn = texture2D(uNoise, w.xz / 4.7).g, cw = fwidth(cn) * 1.2 + 1e-4, frag = smoothstep(0.55, 0.75, texture2D(uNoise, w.xz / 1.3).r);
    asph *= 1.0 - 0.11 * (1.0 - smoothstep(0.0, cw * 0.7, abs(cn - 0.5))) * smoothstep(0.66, 0.82, n2.r) * fa * frag;
  }
  // joints and cracks run full of tar: thin black lines that wander along the road
  float tar = 0.0;
  if (drive && hw > 1.7) {
    vec4 a1 = texture2D(uNoise, vec2(u / 47.0, 0.13 + hw * 0.61 + side * 0.23)), a2 = texture2D(uNoise, vec2(u / 6.5, 0.71 + side * 0.31)); float at = hw * 0.52 + (a1.g - 0.5) * 1.3 + (a2.r - 0.5) * 0.10, tw = 0.016 + 0.022 * a2.b, f = fwidth(v) * 0.75;
    float on = smoothstep(0.50, 0.58, texture2D(uNoise, vec2(u / 73.0 + side * 0.37, hw * 0.29)).r) * age * lay; tar = (1.0 - smoothstep(tw - f, tw + f, abs(abs(v) - at))) * on * min(1.0, tw / max(f, 1e-4));
    float cu = u / 41.0 + 0.3 * side, ci = floor(cu), cx = (cu - ci - 0.2 - 0.6 * h1(ci)) * 41.0 + (texture2D(uNoise, vec2(v / 5.0, ci * 0.17)).g - 0.5) * 0.7; f = fwidth(u) * 1.35; tar = max(tar, (1.0 - smoothstep(0.0, 0.02 + f, abs(cx))) * step(0.45, h1(ci + 7.0)) * lay * min(1.0, 0.024 / max(f, 1e-4)));   // and now and then one across it
  }
  // small rectangular patch repairs (low contrast)
  vec2 pc = floor(vec2(u / 3.5, (v + hw) / 2.2));
  float ph = fract(sin(dot(pc, vec2(12.9898, 78.233)) + floor(w.x * 0.003)) * 43758.5453);
  asph *= mix(1.0, ph > 0.975 ? 0.92 : 1.04, step(0.955, ph) * vMark * (t <= 3 ? 1.0 : 0.0));
  // where the wheels run: two ways in each lane, worn smooth
  float tq = (abs(abs(v) - (hw > 2.3 ? hw * 0.5 : 0.0) + (nw(u) - 0.5) * 0.5) - 0.72) / 0.27, track = drive ? exp(-tq * tq) * lay : 0.0; asph *= 1.0 + 0.10 * track;
  // macro mottling at 2-10 m
  vec4 nm = texture2D(uNoise, w.xz / 17.0);
  asph *= 0.9 + 0.2 * nm.g;
  // utility trench reinstatements: long strips of newer, darker tarmac with sealed edges
  {
    float cellU = floor(u / 26.0);
    float th = fract(sin(cellU * 47.13 + hw * 3.7) * 43758.5453);
    float tl = 4.0 + 14.0 * fract(th * 7.1), tw = 0.6 + 0.6 * fract(th * 13.7);
    float tu0 = cellU * 26.0 + fract(th * 3.3) * (26.0 - tl), tv0 = (fract(th * 5.9) - 0.5) * (2.0 * hw - tw - 0.4);
    vec2 tfw = vec2(fwidth(u), fwidth(v)) + 1e-4;
    float inT = smoothstep(tu0 - tfw.x, tu0 + tfw.x, u) * (1.0 - smoothstep(tu0 + tl - tfw.x, tu0 + tl + tfw.x, u))
              * (1.0 - smoothstep(tw * 0.5 - tfw.y, tw * 0.5 + tfw.y, abs(v - tv0))) * step(0.72, th) * vMark * (t <= 3 ? 1.0 : 0.0);
    float edge = inT * (1.0 - smoothstep(0.0, 0.06 + tfw.y, tw * 0.5 - abs(v - tv0)));
    asph = mix(asph, asph * (0.82 + 0.1 * n5.a), inT * (0.75 + 0.25 * n3.g));
    asph *= 1.0 - 0.15 * edge;
  }
  // what washes to the side of the road and stays there: silt, grit, and the leaves of the trees above
  float in_ = hw - abs(v);
  if (drive) {
    asph = mix(asph, vec3(0.0105), tar * 0.9);
    float lump = texture2D(uNoise, vec2(u / 4.1, side * 0.31 + hw)).g * 0.55 + texture2D(uNoise, w.xz / 0.83).g * 0.45, some = 0.30 + 0.70 * smoothstep(0.35, 0.65, texture2D(uNoise, vec2(u / 23.0, side * 0.23)).r);
    float silt = smoothstep(0.55, 0.02, in_ - 0.9 * (lump - 0.45)) * some * lay, gr = smoothstep(0.40, 0.70, n5.a) * fa; asph = mix(asph, vec3(0.118, 0.096, 0.066) * (0.72 + 0.6 * n5.a), silt * mix(0.55, 0.85, gr)); rDry = silt * 0.7;
    fallen(w.xz, lay * clamp(smoothstep(0.75, 0.05, in_ + 0.7 * (0.5 - lump)) * smoothstep(0.44, 0.74, n2.g) * 0.55 + 0.02 * smoothstep(0.55, 0.8, n2.g), 0.0, 1.0), wx, wy, phG, asph, photoRough);
    rEdgeW = 1.3 * smoothstep(0.75, 0.1, in_) + 0.55 * track - 0.55 * (1.0 - smoothstep(0.0, 0.8, abs(v)));
  }
  // oil drips / tar bleed along the lane centres
  float lq = (abs(v) - hw * 0.5) / 0.45; float lane = exp(-lq * lq) * (0.5 + 0.5 * vMark);
  float oil = smoothstep(0.72, 0.9, n3.r) * lane;
  asph *= 1.0 - 0.22 * oil;
  rAlb = asph; rRough = mix(0.9, 0.7 + 0.3 * photoRough, rPhotoF) - 0.10 * track - 0.04 * oil; if (drive) { rNrm = normalize(rNrm + vec3(rSl, 0.0)); rRough = mix(rRough, 0.94, tar); } rBump = n5.a * 0.5 + n4.a * 0.3;
  // gully grates at the kerb every ~32 m, manhole covers in the lane every ~73 m
  if (vRoad.w < 3.5 && vMark > 0.5 && hw > 2.0) {
    float gu = abs(fract(u / 32.0 + 0.37) - 0.5) * 32.0;
    vec2 gfw = vec2(fwidth(u), fwidth(v)) * 0.75 + 1e-4;
    float gx = 1.0 - smoothstep(0.32 - gfw.x, 0.32 + gfw.x, gu);
    float gy = (1.0 - smoothstep(0.5 - gfw.y, 0.5 + gfw.y, hw - abs(v))) * smoothstep(0.08 - gfw.y, 0.08 + gfw.y, hw - abs(v));
    float g = gx * gy;
    float bars = step(0.5, fract(gu / 0.05));
    rAlb = mix(rAlb, lin3(vec3(0.10, 0.10, 0.10)) * (0.4 + 0.6 * bars), g);
    rRough = mix(rRough, 0.55, g); rBump = mix(rBump, bars, g);
    // one manhole cover per ~110 m cell, in one lane centre only (never paired), 0.6 m round
    float cell = floor(u / 110.0);
    float ch = fract(sin(cell * 91.7 + hw * 13.1) * 43758.5453);
    float mu = u - (cell + 0.2 + 0.6 * ch) * 110.0;
    float side = ch < 0.5 ? -1.0 : 1.0;
    float md = length(vec2(mu, v - side * hw * 0.5));
    float m = (1.0 - smoothstep(0.3 - gfw.x, 0.3 + gfw.x, md)) * step(0.35, fract(ch * 7.3));
    float ring = smoothstep(0.25, 0.27, md) * m;
    float pat = step(0.5, fract((mu + v) / 0.05)) * step(0.5, fract((mu - v) / 0.05));
    rAlb = mix(rAlb, lin3(vec3(0.30, 0.295, 0.285)) * (0.88 + 0.12 * pat) * (1.0 - 0.15 * ring), m);
    rRough = mix(rRough, 0.5, m); rBump = mix(rBump, pat, m);
  }
  if (t <= 3) {
    float paint = 0.0;
    float m = step(0.75, vMark);
    if (t <= 1 && abs(gxc) > 14.0) {
      float dash = step(fract(u / 9.0), t == 0 ? 0.5 : 0.33);
      paint = max(paint, lineAA(v, 0.06) * dash * m);
    }
    if (xing) {
      float ax = abs(gxc);
      // zebra bars (parallel to traffic), give-way dashes, zig-zags on approach
      float bars = step(ax, 1.5) * step(0.5, fract((v + hw) / 1.0)) * step(abs(v), hw - 0.1);
      float gwl = (1.0 - smoothstep(0.0, 0.03, abs(ax - 2.5) - 0.1)) * step(fract(v / 0.9), 0.55) * step(abs(v), hw - 0.15);
      float zz = 0.0;
      if (ax > 3.0 && ax < 14.0) {
        // sharp zig-zags: triangle wave, thickness measured perpendicular to each leg
        float P = 1.8, A = 0.15;
        float ph = fract((ax - 3.0) / P);
        float tri = abs(ph - 0.5) * 2.0;             // 1 -> 0 -> 1
        float slope = 4.0 * A / P;
        float k = 1.0 / sqrt(1.0 + slope * slope);
        float kk = 1.0 / sqrt(1.0 + pow(8.0 * A / P, 2.0));
        float dK = abs(abs(v) - (hw - 0.2 - 2.0 * A * tri)) * kk;   // swings 0.2-0.5 m from the kerb // kerb-side zig-zag, 0.15-0.65 m off the kerb
        float dC = abs(v - A * (tri - 0.5) * 2.0) * k;        // centre zig-zag (+-0.15 m)
        float fwz = fwidth(v) * 0.7 + 0.005;
        zz = max(1.0 - smoothstep(0.045 - fwz, 0.045 + fwz, dK), 1.0 - smoothstep(0.045 - fwz, 0.045 + fwz, dC));
      }
      paint = max(paint, max(bars, max(gwl, zz)));
    }
    if (t == 0 && !town) paint = max(paint, lineAA(abs(v) - (hw - 0.35), 0.05) * m);
    // give-way: double broken transverse line across the approach lane
    if (vGw.z > 0.5 && vGw.x > -0.5 && vGw.x < 1.2) {
      float gx = vGw.x;
      float lane = step(0.0, v * vGw.y) * step(abs(v), hw - 0.15);
      float dash = step(fract(v / 0.9), 0.6);
      float l1 = 1.0 - smoothstep(0.0, 0.03, abs(gx - 0.1) - 0.1);
      float l2 = 1.0 - smoothstep(0.0, 0.03, abs(gx - 0.5) - 0.1);
      paint = max(paint, (l1 + l2) * dash * lane);
    }
    paint *= 0.75 + 0.25 * n4.b;
    paint *= 1.0 - smoothstep(0.62, 0.75, n3.r) * 0.5; // worn
    paint *= 0.8 - 0.25 * smoothstep(0.4, 0.8, n2.b); // faded
    paint *= 1.0 - step(0.82, texture2D(uNoise, vec2(u / 6.0, v)).r) * 0.8; // broken / worn-through sections
    // lanes with no kerb: the edge of the tarmac has broken away in bites; loose stones and soil, and the grass comes in over them
    if (rural && vMark > 0.5 && hw > 1.6) {
      float e1 = texture2D(uNoise, w.xz / 2.7).g * 0.55 + texture2D(uNoise, w.xz / 0.71).r * 0.45, brk = in_ - mix(0.05, 0.62, smoothstep(0.32, 0.72, e1)), f = fwidth(brk) * 0.7, sh = 1.0 - smoothstep(-0.008 - f, 0.008 + f, brk); vec2 s1 = vec2(0.0), s2;
      vec3 st = vec3(0.150, 0.122, 0.086) * (0.8 + 0.4 * n4.b), so = G_MUD * 0.95; if (phG > 0.0) { vec4 g = gPhoto2(w.xz, 1.0, 1.05, n4.g, wx, wy, s1), m = gPhoto2(w.xz, 0.0, 1.3, n3.g, wx, wy, s2); st *= mix(vec3(1.0), g.rgb / G_PATH, phG); so *= mix(vec3(1.0), m.rgb / G_MUD, phG); s1 = mix(s1, s2, 0.5) * phG; }
      float out_ = smoothstep(0.30, 0.02, in_ + (n3.b - 0.5) * 0.30); if (in_ < 0.02 + 0.05 * smoothstep(0.40, 0.70, n4.b)) discard;
      vec3 c = mix(st, so, smoothstep(0.35, 0.65, n3.r * 0.6 + n4.g * 0.4) * 0.75); c = mix(c, vec3(0.050, 0.062, 0.022) * (0.7 + 0.6 * n5.a), out_ * 0.75);
      c *= mix(1.0, 0.45, (1.0 - smoothstep(0.0, 0.035 + f, -brk)) * sh);   // the step down from the tarmac lies in its own shade
      rAlb = mix(rAlb, c, sh); rRough = mix(rRough, 0.95, sh); rBump = mix(rBump, n5.a, sh); rNrm = normalize(mix(rNrm, vec3(s1, 1.0), sh)); rDry = max(rDry, sh * 0.8); paint *= 1.0 - sh;
      // moss and grit down the middle of a narrow one
      if (hw < 2.7) { float mid = exp(-v * v / 0.16) * smoothstep(0.42, 0.62, n3.g * 0.5 + n4.r * 0.5) * (1.0 - sh); rAlb = mix(rAlb, mix(vec3(0.085, 0.070, 0.046), vec3(0.046, 0.058, 0.020), smoothstep(0.4, 0.6, n2.b)) * (0.7 + 0.6 * n5.a), mid * 0.75); rDry = max(rDry, mid * 0.7); }
    }
    rAlb = mix(rAlb, vec3(0.66, 0.66, 0.63) * (0.80 + 0.20 * n5.a), paint); rRough = mix(rRough, 0.55, paint);
    rPaintAmt = paint;
    // the chequered line of a start or finish across the road (LINES), white with a black board pattern, worn like the rest
    for (int i = 0; i < 2; i++) { vec4 L = uLines[i]; if (dot(L.zw, L.zw) < 0.5) continue; vec2 d = w.xz - L.xy; float a = dot(d, L.zw), c = d.x * L.w - d.y * L.z; if (abs(a) > 0.7 || abs(c) > 9.0) continue;
      float fa1 = fwidth(a) + 1e-4, fc1 = fwidth(c) + 1e-4, band = (1.0 - smoothstep(0.30 - fa1, 0.30 + fa1, abs(a))) * (1.0 - smoothstep(hw - 0.16, hw - 0.14, abs(v))), rim = (1.0 - smoothstep(0.03 - fa1 * 0.7, 0.03 + fa1 * 0.7, abs(abs(a) - 0.40))) * (1.0 - smoothstep(hw - 0.16, hw - 0.14, abs(v)));
      float sq = sin(15.708 * (a + 0.1)) * sin(15.708 * c), q = clamp(sq / (15.708 * max(fa1, fc1)) + 0.5, 0.0, 1.0); q = mix(q, 0.5, smoothstep(0.05, 0.20, max(fa1, fc1))); float worn = (0.80 + 0.20 * n4.b) * (1.0 - 0.55 * smoothstep(0.60, 0.74, n3.r));
      float on = max(band, rim) * worn; rAlb = mix(rAlb, mix(vec3(0.030, 0.031, 0.034), vec3(0.66, 0.66, 0.63), max(q * band, rim)) * (0.80 + 0.20 * n5.a), on); rRough = mix(rRough, 0.55, on); rPaintAmt = max(rPaintAmt, on); }
    if (town && abs(gxc) > 14.5) {
      // double yellow lines along both kerbs
      float yl = max(lineAA(abs(v) - (hw - 0.22), 0.05), lineAA(abs(v) - (hw - 0.42), 0.05)) * m;
      yl *= 0.8 + 0.2 * n4.b;
      rAlb = mix(rAlb, lin3(vec3(0.80, 0.62, 0.16)), yl * 0.9);
      rRough = mix(rRough, 0.6, yl);
    }
  } else if (t == ${RT.TRACK}) {
    // farm and park tracks: two wheel ways of stone, grass left standing between them and at the sides
    vec2 gx = dFdx(w.xz), gy = dFdy(w.xz), sg, ss = vec2(0.0); float fw = length(gx) + length(gy), hg; vec4 a = texture2D(uNoise, w.xz / 260.0), b = texture2D(uNoise, w.xz / 41.0), c = texture2D(uNoise, w.xz / 7.3), d = texture2D(uNoise, w.xz / 1.7);
    if (abs(v) / hw > max(0.95, 0.84 + 0.36 * (d.r * 0.6 + n4.b * 0.4))) discard;
    float ph = gFade(fw); vec3 grav = G_PATH * 0.33 * (0.8 + 0.35 * c.g); if (ph > 0.0) { vec4 g = gPhoto2(w.xz, 1.0, 2.0, d.g, gx, gy, ss); grav *= mix(vec3(1.0), g.rgb / G_PATH, ph); ss *= ph; } { vec2 s; grav *= mix(1.0, gFar(w.xz, fw, gx, gy, s), 0.6); }
    vec3 turf = turfGround(w.xz, a, b, c, d, 0.25, 0.0, gx, gy, sg, hg); float rq = (abs(v) - 0.8) / 0.42, m = smoothstep(0.30, 0.62, exp(-rq * rq) * 1.1 + (d.b - 0.5) * 0.7 + (c.r - 0.5) * 0.5);
    rAlb = mix(turf * vec3(1.06, 1.0, 0.95), grav, m); rRough = 0.94; rVeg = 1.0 - m; rOwn = 1.0; rNw = landN(w, mix(sg, ss * 0.9, m));
  } else if (t == ${RT.FOOT} && abs(v) > hw) {
    // a pavement of tarmac beside the road (vMark: 1 + how wide it is), laid and mended in pieces: a stone kerb first, then lengths of different age
    float e = abs(v) - hw, far = vMark - 1.0 - e, cu = u / 13.0 + side * 0.37, ci = floor(cu), h = h1(ci + side * 11.0), h2 = fract(h * 91.7), h3 = fract(h * 517.3), lx = (cu - ci) * 13.0; vec2 f = vec2(fwidth(u), fwidth(v)) * 0.75 + 1e-4;
    vec3 c = asph * mix(vec3(0.86, 0.87, 0.89), vec3(1.42, 1.38, 1.30), h) * (0.90 + 0.2 * n3.g); float seam = 1.0 - smoothstep(0.012, 0.012 + f.x, min(lx, 13.0 - lx));
    vec2 d = vec2(lx - 3.0 - 7.0 * h2, e - (vMark - 1.0) * mix(0.35, 0.65, h3)), hs = vec2(0.45 + 0.9 * h3, 0.30 + 0.35 * h); float mend = boxAt(d, hs, f) * step(0.45, h2), rim = mend - boxAt(d, hs - 0.022, f) * step(0.45, h2); c = mix(c, asph * 0.72, mend); seam = max(seam, rim);
    // small iron and concrete covers over taps and wires
    vec2 q = vec2(lx - 1.6 - 9.0 * h3, e - 0.42 - 0.5 * h2), qs = h2 > 0.5 ? vec2(0.225, 0.15) : vec2(0.10, 0.10); float lid = boxAt(q, qs, f) * step(0.35, h), rimL = lid - boxAt(q, qs - 0.014, f) * step(0.35, h), stud = step(0.5, fract(q.x / 0.036)) * step(0.5, fract(q.y / 0.036)); c = mix(c, (h3 > 0.5 ? vec3(0.150, 0.146, 0.135) : vec3(0.052, 0.050, 0.049)) * (0.80 + 0.35 * stud * fa), lid); c *= 1.0 - 0.55 * rimL;
    c = mix(c, vec3(0.012), seam * 0.75);
    // moss and soil along the wall at the back, dust along the kerb, leaves lying about
    float moss = smoothstep(0.34, 0.0, far + (n4.g - 0.5) * 0.34) * (0.35 + 0.65 * smoothstep(0.35, 0.6, n3.b)); c = mix(c, mix(vec3(0.062, 0.050, 0.034), vec3(0.046, 0.060, 0.020), smoothstep(0.4, 0.6, n3.b)) * (0.75 + 0.5 * n5.a), moss * 0.85);
    float r0 = 0.92; fallen(w.xz, clamp(smoothstep(0.7, 0.0, min(far, e)) * 0.30 * smoothstep(0.46, 0.72, n2.g) + 0.05 * smoothstep(0.5, 0.75, n2.g), 0.0, 1.0), wx, wy, phG, c, r0);
    float jt; vec3 ks = kerbstone(u, side, n4, jt); float top = 1.0 - smoothstep(0.125 - f.y, 0.125 + f.y, e), gap = (1.0 - smoothstep(0.008, 0.008 + f.y, abs(e - 0.129))); rAlb = mix(c, ks * 1.12, top) * (1.0 - 0.6 * gap); rRough = mix(r0, 0.86, top); rBump = mix(n5.a * 0.5, 0.6 - jt * 0.5, top); rDry = max(moss * 0.8, top * 0.45); rEdgeW = 0.5 * mend - 0.9 * top;
  } else if (t == ${RT.FOOT} || t == ${RT.CYCLE}) {
    rAlb = asph * (t == ${RT.CYCLE} ? vec3(1.35, 0.85, 0.8) : vec3(1.1));
    if (vRoad.w == vRoad.w && abs(v) <= hw) {
      float wob = n4.b * 0.6 + texture2D(uNoise, w.xz / 0.83).r * 0.4; if (in_ < 0.012 + 0.028 * smoothstep(0.35, 0.75, wob)) discard;
      float crept = 1.0 - smoothstep(0.02, 0.34, in_ + (n4.g - 0.5) * 0.22); vec3 mossy = mix(vec3(0.062, 0.050, 0.034), vec3(0.052, 0.066, 0.024), smoothstep(0.4, 0.6, n3.b)) * (0.8 + 0.4 * n5.a);
      rAlb = mix(rAlb, mossy, crept * 0.85); rRough = mix(rRough, 0.95, crept);
      rDry = crept * 0.8; fallen(w.xz, clamp(smoothstep(0.45, 0.0, in_) * 0.35 * smoothstep(0.42, 0.70, n2.g) + 0.05 * smoothstep(0.45, 0.7, n2.b), 0.0, 1.0), wx, wy, phG, rAlb, rRough);
    }
  } else if (t == ${RT.PATH}) {
    // a path that feet have made: worn turf, soil in the middle of it, grass coming in from both sides
    vec2 gx = dFdx(w.xz), gy = dFdy(w.xz), sg, sw = vec2(0.0), sm = vec2(0.0); float av = abs(v) / hw, fw = length(gx) + length(gy), hg; vec4 a = texture2D(uNoise, w.xz / 260.0), b = texture2D(uNoise, w.xz / 41.0), c = texture2D(uNoise, w.xz / 7.3), d = texture2D(uNoise, w.xz / 1.7);
    float edge = av + (texture2D(uNoise, w.xz / 5.3).g - 0.5) * 0.5; if (edge > 0.92) discard; vec4 here = turfAt(w.xz); float hk = turfHere(w.xz);
    vec3 turf = turfGround(w.xz, a, b, c, d, here.z * hk, 1.0, gx, gy, sg, hg) * (1.0 - bladeShade(here, hk, dist) * 0.8) * vec3(0.92, 0.88, 0.91), worn = mix(turf * vec3(1.06, 0.88, 0.84), G_WORN * vec3(0.58, 0.58, 0.66), 0.72) * 0.94, soil = G_MUD * vec3(0.98, 0.93, 0.88); float ph = gFade(fw);
    if (ph > 0.0) { vec4 g = gPhoto2(w.xz, 2.0, 2.51, d.g, gx, gy, sw), m = gPhoto2(w.xz, 0.0, 1.3, c.r, gx, gy, sm); worn *= mix(vec3(1.0), g.rgb / G_WORN, 0.72 * ph); soil *= mix(vec3(1.0), m.rgb / G_MUD, ph); sw *= ph; sm *= ph; }
    { vec2 s; float f = gFar(w.xz, fw, gx, gy, s); worn *= f; soil *= f; sw += s; sm += s; }
    float mid = 1.0 - smoothstep(0.15, 0.75, av + (c.b - 0.5) * 0.6), bare = mid * smoothstep(0.42, 0.62, c.g * 0.6 + d.b * 0.4);
    vec2 sl = mix(mix(sg, sw, 0.7), sm, bare); rAlb = mix(mix(turf, worn, smoothstep(1.05, 0.50, edge)), soil, bare);
    float lv = smoothstep(0.25, 0.75, vMark + (c.g - 0.5) * 0.5) * smoothstep(0.42, 0.60, c.b * 0.35 + d.g * 0.40 + 0.25 * (1.0 - mid)) * smoothstep(1.0, 0.8, edge) * 0.9; if (lv > 0.01) { vec2 s = vec2(0.0); vec3 l = G_LEAF * mix(vec3(0.80, 0.90, 1.02), vec3(1.10, 1.02, 0.98), c.g); if (ph > 0.0) l *= mix(vec3(1.0), gPhoto2(w.xz, 3.0, 2.3, d.g, gx, gy, s).rgb / G_LEAF, ph); rAlb = mix(rAlb, l, lv); sl = mix(sl, s * ph, lv); }
    rRough = 0.95; rVeg = (1.0 - bare) * (1.0 - lv); rOwn = 1.0; rNw = landN(w, sl);
  } else if (t == ${RT.STONE}) {
    // rolled limestone fines: pale and compact where feet and wheels go, darker and looser at the edges, a few damp hollows,
    // soil and grass creeping in over the last hand's width
    vec2 gx = dFdx(w.xz), gy = dFdy(w.xz), ss = vec2(0.0); float av = abs(v) / hw, fw = length(gx) + length(gy); vec4 nB = texture2D(uNoise, w.xz / 1.3), c = texture2D(uNoise, w.xz / 7.3), d = texture2D(uNoise, w.xz / 1.7);
    float gone = smoothstep(-0.015, 0.015, av - 0.80 - 0.40 * (nB.r * 0.6 + n4.b * 0.4)); if (gone > 0.5 && av > 0.955) discard;   // ragged edge into the grass: soil has come over the stone (cut out only at the very edge, or one looks down into dark holes)
    float tread = 1.0 - smoothstep(0.30, 0.85, av + (nB.g - 0.5) * 0.35), verge = smoothstep(0.70, 1.02, av + (nB.b - 0.5) * 0.5);
    vec3 fines = mix(vec3(0.165, 0.138, 0.103), vec3(0.235, 0.200, 0.152), tread) * (0.88 + 0.2 * n4.b + 0.08 * n2.g);
    float ph = gFade(fw); if (ph > 0.0) { vec4 g = gPhoto2(w.xz, 1.0, 2.0, d.g * 0.5 + c.a * 0.5, gx, gy, ss); fines *= mix(vec3(1.0), g.rgb / G_PATH, 1.15 * ph); ss *= ph; }
    { vec2 s; fines *= mix(1.0, gFar(w.xz, fw, gx, gy, s), 0.6); }
    fines *= 1.0 - 0.30 * smoothstep(0.60, 0.80, c.r + 0.12 * n4.r);            // damp
    fines *= 1.0 - 0.10 * exp(-pow((abs(v) - 0.55) / 0.30, 2.0)) * smoothstep(0.35, 0.6, c.g);   // where most wheels run
    vec3 soil = vec3(0.092, 0.070, 0.046) * (0.8 + 0.4 * d.a); if (ph > 0.0) { vec2 s; soil *= mix(vec3(1.0), gPhoto(w.xz, 0.0, 1.3, gx, gy, s).rgb / G_MUD, ph); ss = mix(ss, s * ph, verge); }
    rAlb = mix(fines, soil, max(verge * 0.8, gone * 0.92)); rRough = 0.95; rOwn = 1.0; rNw = landN(w, ss * 0.9);
  } else if (t == ${RT.XC}) {
    // cross-country course on park grass: trodden turf that fades into the sward at the edges, and a muddy racing line that
    // wanders across the width the way riders cut the corners, with the grooves of their tyres in it and water in the hollows
    vec2 gx = dFdx(w.xz), gy = dFdy(w.xz), sg, sw = vec2(0.0), sm = vec2(0.0); float av = abs(v) / hw, fw = length(gx) + length(gy), hg, hm = 0.5, line, farM = 1.0;
    vec4 a = texture2D(uNoise, w.xz / 260.0), b = texture2D(uNoise, w.xz / 41.0), c = texture2D(uNoise, w.xz / 7.3), d = texture2D(uNoise, w.xz / 1.7), e = texture2D(uNoise, w.xz / 5.3);
    float trod = 1.0 - smoothstep(0.66, 1.06, av + (e.g - 0.5) * 0.44); if (trod < 0.05 + 0.04 * d.g && av > 0.93 + 0.05 * d.r) discard;   // only at the very edge, which lies on the land: a hole further in would look down on dark ground
   
    float mud = mudLine(w.xz, v, hw, line); vec4 here = turfAt(w.xz); float hk = turfHere(w.xz);
    vec3 turf = turfGround(w.xz, a, b, c, d, here.z * hk, 1.0, gx, gy, sg, hg), worn = mix(turf * vec3(1.12, 0.92, 0.88), G_WORN * vec3(0.60, 0.60, 0.68), 0.72), soil = G_MUD * vec3(1.02, 0.96, 0.90); float ph = gFade(fw);
    turf *= (1.0 - bladeShade(here, hk, dist) * 0.8) * vec3(0.90, 0.86, 0.90); worn *= 0.92;
    if (ph > 0.0) { vec4 g = gPhoto2(w.xz, 2.0, 2.51, d.g, gx, gy, sw), m = gPhoto2(w.xz, 0.0, 1.3, e.g * 0.6 + c.a * 0.4, gx, gy, sm); worn *= mix(vec3(1.0), g.rgb / G_WORN, 0.72 * ph); soil *= mix(vec3(1.0), m.rgb / G_MUD, ph); hm = mix(0.5, m.a, ph); sw *= ph; sm *= ph; }
    { vec2 s; float f = gFar(w.xz, fw, gx, gy, s); worn *= f; soil *= f; sw += s; sm += s; farM = f; }
    float close = 1.0 - smoothstep(0.2, 1.0, abs(v - line) / (0.7 + hw * 0.45)), wear = smoothstep(0.05, 0.9, trod) * (0.35 + 0.65 * close);   // most worn along the racing line
    float m = smoothstep(0.30, 0.56, mud * 1.12 + (d.g - 0.5) * 0.35 + (0.5 - hg) * 0.22 + (0.5 - hm) * 0.12);
    // under the trees hardly any grass grows: a line of packed earth and stones, with old leaves beside it and on it
    float wood = smoothstep(0.25, 0.75, vMark + (c.g - 0.5) * 0.5), lv = 0.0, stony = 0.0; vec2 sf = vec2(0.0), sq = vec2(0.0); vec3 fallenC = G_LEAF * farM, grit = G_PATH * farM;
    if (wood > 0.01) {
      float lane = 1.0 - smoothstep(0.62, 1.45, abs(v - line * 0.7) + (e.g - 0.5) * 1.0 + (d.b - 0.5) * 0.45), hl = 0.5, hq = 0.5; fallenC *= mix(vec3(0.80, 0.90, 1.02), vec3(1.10, 1.02, 0.98), c.g);
      if (ph > 0.0) { vec4 q = gPhoto2(w.xz, 3.0, 2.3, d.g * 0.7 + c.r * 0.3, gx, gy, sf), g = gPhoto2(w.xz, 1.0, 1.7, d.a, gx, gy, sq); fallenC *= mix(vec3(1.0), q.rgb / G_LEAF, ph); grit *= mix(vec3(1.0), g.rgb / G_PATH, ph); hl = mix(0.5, q.a, ph); hq = mix(0.5, g.a, ph); sf *= ph; sq *= ph; }
      stony = lane * wood * smoothstep(0.44, 0.60, e.b * 0.45 + c.r * 0.55 + (hq - 0.5) * 0.5); m = max(m, lane * wood);
      lv = wood * mix(smoothstep(0.40, 0.56, hl * 0.22 + c.b * 0.33 + e.r * 0.45 + 0.05 * wood) * smoothstep(0.04, 0.50, trod), smoothstep(0.52, 0.74, hl * 0.5 + d.a * 0.3 + e.g * 0.2) * 0.75, lane);
    }
    // tyre grooves: each wanders its own way and comes and goes
    float groove = 0.0, rs = 0.0;
    if (fw < 0.030) for (int k = 0; k < 6; k++) {
      float fk = float(k), at = line + (fk - 2.5) * 0.20 + (texture2D(uNoise, vec2(u / 19.0 + fk * 0.37, fk * 0.213)).r - 0.5) * 1.1, q = (v - at) / 0.027;
      if (abs(q) < 3.2) { float on = smoothstep(0.38, 0.56, texture2D(uNoise, vec2(u / 31.0 + fk * 0.61, fk * 0.37 + 0.5)).g), g = exp(-0.5 * q * q * q * q), rim = exp(-3.0 * (abs(q) - 1.75) * (abs(q) - 1.75));
        float knob = smoothstep(0.35, 0.5, abs(fract(u / 0.036 + abs(v - at) / 0.045) - 0.5) * 2.0); groove = max(groove, g * on * (0.70 + 0.30 * knob)); rs += on * (q * q * q * g * 1.5 - sign(q) * (abs(q) - 1.75) * rim * 1.6); }
    }
    float fine = 1.0 - smoothstep(0.012, 0.030, fw), mid = 1.0 - smoothstep(0.03, 0.10, fw); groove *= fine; rs *= fine;
    vec3 dirt = soil * (1.0 - 0.34 * groove); float wet = m * smoothstep(0.36, 0.66, b.a * 0.35 + c.r * 0.65), film = wet * smoothstep(0.52, 0.30, hm) * mid;   // damp mud is dark; only the water lying in its hollows shines
    float pud = smoothstep(0.55, 0.92, m * mud) * smoothstep(0.605, 0.650, texture2D(uNoise, w.xz / 11.0 + 0.4).g * 0.60 + d.b * 0.24 + (0.5 - hm) * 0.36 + 0.10) * mid;
    rAlb = mix(mix(turf, worn, wear * 0.85) * (1.0 + 0.14 * groove), dirt * mix(1.0, 0.50, wet), m); rAlb = mix(rAlb, mix(dirt * 0.5, vec3(0.074, 0.054, 0.034), 0.65), pud);   // (standing water here is brown, not clear)
    rAlb = mix(rAlb, grit * vec3(0.44, 0.45, 0.48) * mix(1.0, 0.72, wet), stony * (1.0 - pud)); rAlb = mix(rAlb, fallenC, lv * (1.0 - pud)); rRough = mix(0.96, mix(0.94, 0.42, film * (1.0 - lv)), m); rRough = mix(rRough, 0.05, pud); rVeg = (1.0 - m) * (1.0 - 0.75 * wear); rPud = pud; rOwn = 1.0; rMud = m * (1.0 - pud); rVeg *= 1.0 - wood;
    // across the trail, on the ground: the way v grows
    float det = gx.x * gy.y - gx.y * gy.x; vec2 dv = vec2(dFdx(v), dFdy(v)), across = abs(det) > 1e-12 ? vec2(dv.x * gy.y - dv.y * gx.y, dv.y * gx.x - dv.x * gy.x) / det : vec2(0.0);
    vec2 sl = mix(mix(mix(mix(sg, sw, wear), sm * 1.25, m), sq, stony), sf, lv) - (1.0 - lv) * across * clamp(rs, -1.6, 1.6) * mix(0.10, 0.55, m); rNw = landN(w, sl * (1.0 - pud));
    // where the course runs over a hard path the path shows, with mud and bits of grass carried on to it (ground.js: what the path is made of)
    float hard = here.y < 0.032 ? hk * (1.0 - smoothstep(-0.14, 0.02, here.x + (d.r - 0.5) * 0.12)) : 0.0;
    if (hard > 0.001) {
      vec3 top = asph * 1.1; if (here.y > 0.012) { vec2 s; top = vec3(0.222, 0.188, 0.142) * (0.88 + 0.2 * n4.b); if (ph > 0.0) top *= mix(vec3(1.0), gPhoto2(w.xz, 1.0, 2.0, d.g * 0.5 + c.a * 0.5, gx, gy, s).rgb / G_PATH, 1.15 * ph); }
      float smear = clamp(m * 0.55 + smoothstep(0.52, 0.80, d.b * 0.5 + e.g * 0.5) * 0.30 * trod, 0.0, 0.75); top = mix(top, soil * 1.25, smear);
      rAlb = mix(rAlb, top, hard); rRough = mix(rRough, 0.9, hard); rVeg *= 1.0 - hard; rPud *= 1.0 - hard; rMud *= 1.0 - hard * 0.7; rNw = normalize(mix(rNw, landN(w, vec2(0.0)), hard * 0.8));
    }
  } else if (t == ${RT.BANK}) {
    // the edge of a beck or the river (water.js). v: height above the water, hw: metres from its edge. Wet stones and gravel first, then a
    // bank of bare earth, then turf that hangs over it
    vec2 gx = dFdx(w.xz), gy = dFdy(w.xz), sg, sm = vec2(0.0), ss = vec2(0.0); float fw = length(gx) + length(gy), hg, ph = gFade(fw);
    vec4 a = texture2D(uNoise, w.xz / 260.0), b = texture2D(uNoise, w.xz / 41.0), c = texture2D(uNoise, w.xz / 7.3), d = texture2D(uNoise, w.xz / 1.7), e = texture2D(uNoise, w.xz / 0.7);
    vec4 here = turfAt(w.xz); float hk = turfHere(w.xz); vec3 turf = turfGround(w.xz, a, b, c, d, here.z * hk, 0.0, gx, gy, sg, hg) * (1.0 - bladeShade(here, hk, dist)), soil = G_MUD * 0.88, stone = vec3(0.150, 0.130, 0.098);
    turf = mix(turf, mix(G_LEAF * vec3(0.75, 0.85, 0.95), turf * 0.75, smoothstep(0.35, 0.65, d.b * 0.5 + c.g * 0.5)), vMark);   // vMark: under trees
    if (ph > 0.0) { vec2 k = vec2(u, hw + v * 1.4), kx = dFdx(k), ky = dFdy(k); vec4 m = gPhoto2(k, 0.0, 1.3, c.r, kx, ky, sm), g = gPhoto2(k, 1.0, 1.3, d.g, kx, ky, ss); soil *= mix(vec3(1.0), m.rgb / G_MUD, ph); stone *= mix(vec3(1.0), g.rgb / G_PATH, ph); sm *= ph; ss *= ph; }   // (laid along the slope, so that it does not stretch)
    float q = v + (d.r - 0.5) * 0.20 + (e.g - 0.5) * 0.08, grown = max(smoothstep(0.13, 0.25, q), smoothstep(0.55, 0.95, hw + (d.b - 0.5) * 0.5)), bar = (0.25 + 0.75 * smoothstep(0.42, 0.58, c.b)) * (1.0 - smoothstep(0.04, 0.17, q)), damp = 1.0 - smoothstep(0.015, 0.10, v + (e.b - 0.5) * 0.04);
    rAlb = mix(mix(soil, stone, bar) * mix(1.0, 0.44, damp), turf, grown); rRough = mix(mix(0.95, 0.36, damp), 0.95, grown); rVeg = grown; rMud = (1.0 - grown) * 0.5; rOwn = 2.0; rBump = 0.5; vec2 sl = mix(mix(sm * 1.2, ss, bar), sg, grown); rNw = vec3(sl.x, 0.0, sl.y);
  } else if (t == ${RT.PAVE}) {
    // paving slabs 0.6 x 0.6, every other row set over by half a slab; each is one of the nine in the photo, with a tone of its own
    vec2 q = vec2(u, abs(v) - hw), gu = vec2(dFdx(u), dFdx(abs(v))), gv = vec2(dFdy(u), dFdy(abs(v))); q.x += 0.3 * mod(floor(q.y / 0.6), 2.0);
    vec2 id = floor(q / 0.6), f = abs(q / 0.6 - id - 0.5), pw = (abs(gu) + abs(gv)) / 0.6; float fh = fract(sin(dot(id, vec2(41.3, 289.1))) * 43758.5453), fh2 = fract(fh * 91.7);
    float jv = 1.0 - max(smoothstep(0.482 - pw.x, 0.492 + pw.x, f.x), smoothstep(0.482 - pw.y, 0.492 + pw.y, f.y)); jv = mix(jv, 0.93, clamp(max(pw.x, pw.y) * 1.6, 0.0, 1.0));
    vec3 c = vec3(0.262, 0.254, 0.232); rBump = jv * 0.4 + n4.a * 0.15; rRough = 0.92;
    if (uGOn > 0.5) { vec2 s; vec4 t = gPhoto(q + 0.6 * vec2(floor(fh * 3.0), floor(fh2 * 3.0)), 5.0, 1.8, gu, gv, s); c *= t.rgb / G_FLAG; rBump = t.a * 0.5; } else c *= 0.72 + 0.28 * jv;
    c *= (0.56 + 0.44 * fh) * mix(vec3(1.05, 1.0, 0.92), vec3(0.96, 1.0, 1.05), fh2); rAlb = c;
    if (fh2 > 0.985) { rAlb = vec3(0.045, 0.044, 0.043) * (0.8 + 0.5 * n4.a); rBump = n4.a * 0.3; jv = 1.0; }   // a hole filled with tarmac
    float edgeD = abs(v) - hw;
    { float jt, fv = fwidth(v) * 0.75, top = 1.0 - smoothstep(0.125 - fv, 0.125 + fv, edgeD); vec3 ks = kerbstone(u, side, n4, jt); rAlb = mix(rAlb * mix(0.8, 1.0, smoothstep(0.12, 0.34, edgeD)), ks * 1.12, top) * (1.0 - 0.6 * (1.0 - smoothstep(0.008, 0.008 + fv, abs(edgeD - 0.129)))); rRough = mix(rRough, 0.86, top); rEdgeW = -0.9 * top; }
    rAlb *= 1.0 - 0.30 * smoothstep(0.50, 0.80, n2.r * 0.6 + n3.g * 0.4);     // staining
    float wj = (1.0 - jv) * step(0.93, fh) * (1.0 - smoothstep(10.0, 30.0, dist));
    rAlb = mix(rAlb, lin3(vec3(0.22, 0.32, 0.11)), wj * 0.7);             // weeds in a few joints
    if (xing && abs(gxc) < 1.8) {
      float edge = abs(v) - hw;
      vec2 dp = fract(vec2(u, abs(v)) / 0.067) - 0.5;
      float blister = 1.0 - smoothstep(0.18, 0.3, length(dp));
      vec3 red = lin3(vec3(0.62, 0.30, 0.28)) * (0.9 + 0.1 * n4.a);
      if (edge < 1.2) { rAlb = red * (0.85 + 0.2 * blister); rBump = blister; }
      else rAlb = lin3(vec3(0.50, 0.26, 0.22)) * (0.82 + 0.18 * jv);   // red block paving
    }
  } else if (t == ${RT.BLOCK}) {
    // block paving, herringbone-ish 0.2 x 0.1 m, warm grey/brindle
    vec2 bq = vec2(w.x / 0.2, w.z / 0.1);
    float rowb = floor(bq.y);
    bq.x += mod(rowb, 2.0) * 0.5;
    vec2 bf = fract(bq); vec2 bfw = fwidth(bq);
    float bj = min(smoothstep(0.0, 0.08 + bfw.x, min(bf.x, 1.0 - bf.x)), smoothstep(0.0, 0.12 + bfw.y, min(bf.y, 1.0 - bf.y)));
    bj = mix(bj, 1.0, smoothstep(0.3, 0.8, max(bfw.x, bfw.y)));
    float bh = fract(sin(dot(floor(bq), vec2(12.9898, 78.233))) * 43758.5453);
    vec3 bc = mix(lin3(vec3(0.52, 0.46, 0.40)), lin3(vec3(0.44, 0.34, 0.28)), step(0.6, bh)) * (0.88 + 0.18 * bh);
    rAlb = bc * (0.72 + 0.28 * bj) * (0.9 + 0.12 * n2.g); rRough = 0.88; rBump = bj * 0.6;
  } else if (t == ${RT.KERB}) {
    // the face of the kerb: the same stones as on top; dirt splashed up from the gutter, black scuffs of tyres, moss in the joints
    float jt; vec4 k1 = texture2D(uNoise, vec2(u / 1.9, v * 1.3)), k2 = texture2D(uNoise, vec2(u / 0.45, v * 3.0)); rAlb = kerbstone(u, side, k1, jt); float up = clamp(v / 0.12, 0.0, 1.0);
    rAlb *= mix(0.42, 1.0, smoothstep(0.0, 0.55, up + (k1.g - 0.5) * 0.5)); rAlb *= 1.0 + 0.25 * smoothstep(0.80, 1.0, up + (k2.r - 0.5) * 0.3); rAlb *= 1.0 - 0.45 * smoothstep(0.60, 0.80, texture2D(uNoise, vec2(u / 2.3, v * 0.9 + 0.3)).r) * smoothstep(0.2, 0.6, up);
    rAlb = mix(rAlb, vec3(0.040, 0.052, 0.018), smoothstep(0.52, 0.74, k1.b * 0.5 + texture2D(uNoise, vec2(u / 11.0, 0.7)).g * 0.5) * smoothstep(0.75, 0.0, up) * 0.7); rRough = 0.9; rBump = k1.a * 0.4 - jt * 0.5; rDry = 0.35;
  } else if (t == ${RT.TACT}) {
    // buff slabs of 40 cm with rows of small domes, where people cross (u, v: metres from the corner of the patch)
    vec2 sl = vec2(u, v - 0.13) / 0.4, sc = floor(sl), sf = fract(sl), fs = fwidth(sl) + 1e-4, b = (fract(vec2(u, v - 0.13) / 0.0667) - 0.5) * 0.0667; float h = h1(sc.x + sc.y * 7.0 + floor(w.x * 0.2)), jo = 1.0 - min(smoothstep(0.004, 0.010 + fs.x, min(sf.x, 1.0 - sf.x)), smoothstep(0.004, 0.010 + fs.y, min(sf.y, 1.0 - sf.y)));
    float r = length(b) / 0.0135, vis = clamp(1.6 - (fs.x + fs.y) * 40.0, 0.0, 1.0), dome = smoothstep(1.0, 0.72, r) * vis; vec4 n4 = texture2D(uNoise, w.xz / 1.9), n5 = texture2D(uNoise, w.xz / 0.37);
    rAlb = vec3(0.335, 0.240, 0.130) * (0.72 + 0.36 * h) * (0.82 + 0.36 * n4.g) * (0.90 + 0.2 * n5.a); rAlb *= 1.0 - 0.18 * smoothstep(0.9, 1.4, r) * vis; rAlb *= 1.0 + 0.16 * dome; rAlb *= 1.0 - 0.6 * jo; rRough = 0.85; rBump = n5.a * 0.4;
    float rim = smoothstep(0.60, 0.80, r) * smoothstep(1.05, 0.85, r) * vis; rNrm = normalize(vec3(acr * (b.y / 0.0135) * side + alo * (b.x / 0.0135), 1.35) * vec3(rim, rim, 1.0)); rDry = 0.35;
  } else if (t == ${RT.BALLAST}) {
    float sl = step(0.62, fract(u / 0.65)) * step(abs(v), 1.3);
    rAlb = mix(lin3(vec3(0.40, 0.37, 0.34)) * (0.6 + 0.6 * n4.a), lin3(vec3(0.26, 0.22, 0.18)), sl * (1.0 - smoothstep(30.0, 80.0, dist)));
    rRough = 0.95; rBump = n4.a;
  } else if (t == ${RT.RAIL}) {
    rAlb = lin3(vec3(0.42, 0.36, 0.30)); rRough = 0.45;
  } else if (t == ${RT.PARAPET}) {
    vec2 st = vec2(u / 0.45, v / 0.25);
    vec2 f = fract(st + vec2(step(1.0, mod(floor(st.y), 2.0)) * 0.5, 0.0));
    float j = smoothstep(0.0, 0.08, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) * 2.0);
    rAlb = lin3(vec3(0.52, 0.46, 0.37)) * (0.75 + 0.3 * n3.g) * (0.75 + 0.25 * j); rRough = 0.9;
  }
}
`;

export async function createRoads(features, hf, lc, roadIdx, slicer, bIdx = null, heightTex = null, near = null) {
  const giveWays = [];
  const B = new RibbonBuilder();
  const tmp = { seg: null, d: 0, t: 0, y: 0 };
  for (const r of features.roads) {
    const K = KIND[r.k];
    if (!K || r.tu || r._own || r.p.length < 2) continue;   // (_own: drawn by the world it belongs to)
    const p = r.p, F = frames(p), hw = r._w / 2; if (r.u0) for (let i = 0; i < p.length; i++) F.L[i] += r.u0;   // (u0: a made-up road counts its metres on from one piece to the next)
    const lift = K.lift;
    // where the road crosses the ride it lies in the slope of the ride (crossings.js): how much higher it is o metres to the left of point i
    const land = r._land ? (i, ox, oz) => (hf.sample(p[i][0] + ox, p[i][2] + oz) - p[i][1]) * r._land[i] : null;   // (a worn path follows the land from side to side as well)
    const lie = r._meet ? (i, o) => tiltAt(r, i, F.nx[i] * o, F.nz[i] * o) + (land ? land(i, F.nx[i] * o, F.nz[i] * o) : 0) : null, laid = (dy) => (!lie ? dy : typeof dy === 'function' ? (i, o) => dy(i, o) + lie(i, o) : (i, o) => dy + lie(i, o));
    // markings/pavements suppressed where another road crosses
    const other = (i, extra) => {
      const q = roadIdx.query(p[i][0], p[i][2], extra, (s) => s.ref !== r && s.ref._w >= 2.5 && s.ref.k !== 'xc', tmp);   // (a grass trail is no junction)
      return q !== null;
    };
    const markFn = r._wood ? (i) => r._wood[i] : (i) => (other(i, 1.0) ? 0 : 1); // plain asphalt near junctions -> overlapping ribbons look identical (off the road: how wooded it is beside it)
    // UK practice: no centre line on narrow lanes
    const tt = r._forceT !== undefined ? r._forceT : ((K.t <= 1 && (r._w < 6.0 || (!r._pave && r._w < 6.6 && (r.k === 'tertiary' || r.k === 'unclassified')))) ? RT.MINOR : K.t);
    // give-way where this (minor) road ends on a road of higher rank
    const rk = RANK[r.k] || 0;
    const gwEnd = (pt, fromEnd) => {
      if (rk <= 0 || rk >= 4) return -1;
      const flt = (s) => s.ref !== r && (RANK[s.ref.k] || 0) > rk;
      if (!roadIdx.query(pt[0], pt[2], 0.5, flt, tmp)) return -1;
      // walk back along this road until we leave the major carriageway
      const pts = fromEnd ? [...p].reverse() : p;
      let acc = 0;
      for (let i = 0; i + 1 < pts.length && acc < 25; i++) {
        const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]);
        for (let t = 0; t < L; t += 0.25) {
          const x = a[0] + (b[0] - a[0]) * t / L, z = a[2] + (b[2] - a[2]) * t / L;
          const q = roadIdx.query(x, z, 0.5, flt, tmp);
          if (!q || q.d > q.seg.ref._w / 2) return acc + t + 0.35;
        }
        acc += L;
      }
      return -1;
    };
    const L = F.L[p.length - 1];
    const g0 = gwEnd(p[0], false), g1 = gwEnd(p[p.length - 1], true);
    if ((g0 >= 0 || g1 >= 0) && L > 15) {
      B.gw = { g0, g1, L };
      const addSign = (u, g, dir) => {
        // sign on the approach lane's left verge, at the road's point nearest to u metres along it
        let k = 0; while (k + 1 < p.length && Math.abs(F.L[k + 1] - u) <= Math.abs(F.L[k] - u)) k++;
        giveWays.push({ x: p[k][0], y: p[k][1], z: p[k][2], nx: F.nx[k], nz: F.nz[k], dir, hw: hw + (r._pave || 0), g });
      };
      if (g0 >= 0) addSign(g0 + 1.5, g0, -1);
      if (g1 >= 0) addSign(L - g1 - 1.5, g1, 1);
    } else B.gw = null;
    B.cross = r._cross != null ? r._cross : null;
    // footways / paths / cycleways that run inside a wider carriageway are not drawn there (they showed as pale strips)
    // (r._gone: which of its points; crossings.js leaves those pieces out as well when it asks what a wheel stands on)
    const inRoad = (q) => q.ref !== r && q.ref._w >= 4 && (KIND[q.ref.k] || {}).t <= 3; let some = 0; const gone = K.t >= RT.FOOT && K.t !== RT.TRACK ? Uint8Array.from(p, (q) => { const g = roadIdx.query(q[0], q[2], -0.4, inRoad, tmp) ? 1 : 0; some += g; return g; }) : null;
    r._gone = some ? gone : null; const onCarriage = some ? (i) => !gone[i] : null;
    const top = laid(lift), kindOf = ((r._tc || r._dyl) && K.t <= 1 ? RT.TOWN : tt) + (!r._pave && !r.br && tt <= 3 ? 20 : 0);
    // a grass course has no edge to stand on: its last stride's width comes down to the land beside it
    const rim = r.k === 'xc' ? RIM : 0;
    const dip = r._meet && r._meet.dip && !rim ? r._meet.dip : null, sl = rampOf(r);
    if (dip && (dip[0] || dip[1])) {   // where the ride rolls on to it, its edge slopes down to what it lies on (crossings.js: rampEdges)
      const at = (i, o) => (typeof top === 'function' ? top(i, o) : top), edge = (i, o) => { const D = Math.abs(o) > hw - 0.01 ? dip[o > 0 ? 1 : 0] : null; return at(i, o) - (D ? D[i] : 0); }, a = dip[0] ? sl - hw : -hw, b = dip[1] ? hw - sl : hw;
      if (dip[0]) strip(B, p, F, -hw, a, edge, kindOf, hw, markFn, onCarriage); strip(B, p, F, a, b, top, kindOf, hw, markFn, onCarriage); if (dip[1]) strip(B, p, F, b, hw, edge, kindOf, hw, markFn, onCarriage);
    } else if (!rim) strip(B, p, F, -hw, hw, top, kindOf, hw, markFn, onCarriage);
    else {
      // its outer edge: as low as the land, but nowhere so low that the land in between would show through
      const at = (i, o) => (typeof top === 'function' ? top(i, o) : top), edge = new Map();
      const down = (i, o) => {
        const h = at(i, o); if (Math.abs(o) < hw - 0.01) return h; const key = i * 2 + (o > 0 ? 1 : 0); if (edge.has(key)) return edge.get(key);
        const s = Math.sign(o), P = p[i]; let y = -1;
        for (const [k, t] of [[i, 0], [i - 1, 0.25], [i - 1, 0.5], [i + 1, 0.25], [i + 1, 0.5]]) { const Q = p[k]; if (!Q) continue; const x = P[0] + (Q[0] - P[0]) * t, z = P[2] + (Q[2] - P[2]) * t, g = P[1] + (Q[1] - P[1]) * t; for (const f of [0.3, 0.55, 0.8, 1]) { const d = s * (hw - rim + rim * f); y = Math.max(y, (hf.sample(x + F.nx[i] * d, z + F.nz[i] * d) + 0.014 - g - h * (1 - f)) / f); } }
        y = Math.max(h - 0.3, Math.min(h, y)); edge.set(key, y); return y;
      };
      strip(B, p, F, -hw, rim - hw, down, kindOf, hw, markFn, onCarriage); strip(B, p, F, rim - hw, hw - rim, top, kindOf, hw, markFn, onCarriage); strip(B, p, F, hw - rim, hw, down, kindOf, hw, markFn, onCarriage);
    }
    B.gw = null;
    // round caps at both ends: fill junction corners / dead ends seamlessly
    for (const e of [0, p.length - 1]) {
      if (some && gone[e]) continue;   // (it ends in the middle of a road, where it is not drawn)
      const c = p[e], seg = 14, y = c[1] + lift - 0.004;
      const mk = r._wood ? r._wood[e] : 0.5, ci = B.vert(c[0], y, c[2], 0, 1, 0, F.L[e], 0, hw, K.t, mk);
      const ringAt = (R) => { const ring = []; for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2;
        const ox = Math.cos(a) * R, oz = Math.sin(a) * R; ring.push(B.vert(c[0] + ox, y - endDip(r, e ? 1 : 0, ox, oz) + (r._meet ? tiltAt(r, e, ox, oz, true) : 0) + (land ? land(e, ox, oz) : 0), c[2] + oz, 0, 1, 0, F.L[e] - ox * F.nz[e] + oz * F.nx[e], ox * F.nx[e] + oz * F.nz[e], hw, K.t, mk));   // (measured along and across the road, as beside it)
      } return ring; };
      const down = dip ? r._meet.dipE[e ? 1 : 0] : 0, ring = ringAt(down > 0 ? hw - sl : hw), out = down > 0 ? ringAt(hw) : null;
      // cos/sin in (x,z): increasing angle is clockwise seen from above -> (ci, k+1, k) faces up
      for (let k = 0; k < seg; k++) { B.idx.push(ci, ring[k + 1], ring[k]); if (out) B.idx.push(ring[k], ring[k + 1], out[k], ring[k + 1], out[k + 1], out[k]); }
    }
    B.cross = null;
    if (r.br) {
      const ow = hw + (r._pave || 0.3);
      // underside (the walls along both edges are stone like the garden walls: walls.js)
      const Bu = B; const pr = p.map((q) => [q[0], q[1] - 1.0, q[2]]);
      const F2 = frames(pr);
      let prev = null;
      for (let i = 0; i < pr.length; i++) {
        const x = pr[i][0], y = pr[i][1] + lift, z = pr[i][2];
        const a = Bu.vert(x - F2.nx[i] * ow, y, z - F2.nz[i] * ow, 0, -1, 0, F2.L[i], 0, hw, RT.PARAPET, 1);
        const b = Bu.vert(x + F2.nx[i] * ow, y, z + F2.nz[i] * ow, 0, -1, 0, F2.L[i], 1, hw, RT.PARAPET, 1);
        if (prev) Bu.idx.push(prev[0], prev[1], a, prev[1], b, a);
        prev = [a, b];
      }
    }
    await slicer.tick();
  }
  // the pavements beside the streets, with their kerbs and corners
  const typeOf = (r) => { const mid = r.p[r.p.length >> 1], dCore = Math.hypot(mid[0] + 100, mid[2] - 150); return r._paveTarmac ? RT.FOOT : (r._tc || dCore < 750 || r._qh) ? RT.PAVE : RT.FOOT; };
  const pave = await layPavements({ B, roads: features.roads, KIND, RT, roadIdx, bIdx, near, frames, typeOf, slicer });
  // town centre: pave forecourts right up to the building line
  if (bIdx) for (const r of features.roads) {
    if (!r._tc || !r._pave || r.tu || r.p.length < 2 || !KIND[r.k]) continue;
    const p = r.p, F = frames(p), hw = r._w / 2, pw = r._pave, lift = KIND[r.k].lift, lie = r._meet ? (i, o) => tiltAt(r, i, F.nx[i] * o, F.nz[i] * o) : null;
    for (const side of [-1, 1]) {
      const kept = r._kept[side]; if (!kept) continue; let prev = null;
      for (let i = 0; i < p.length; i++) {
        let d = -1;
        for (let s = 0.3; s <= 7.5; s += 0.4) {
          const x = p[i][0] + F.nx[i] * side * (hw + pw + s), z = p[i][2] + F.nz[i] * side * (hw + pw + s);
          if (bIdx.find(x, z)) { d = s + 0.25; break; }
          if (roadIdx.query(x, z, 0, (q) => q.ref !== r, tmp)) break;
        }
        if (d < 0 || !kept[i]) { prev = null; continue; }
        const y0 = p[i][1] + lift + 0.12 + (lie ? lie(i, side * (hw + pw)) : 0);
        const ox = p[i][0] + F.nx[i] * side * (hw + pw + d), oz = p[i][2] + F.nz[i] * side * (hw + pw + d);
        const y1 = Math.max(y0, hf.sample(ox, oz) + 0.06);
        const inner = B.vert(p[i][0] + F.nx[i] * side * (hw + pw), y0, p[i][2] + F.nz[i] * side * (hw + pw), 0, 1, 0, F.L[i], side * (hw + pw), hw, RT.BLOCK, 1);
        const outer = B.vert(ox, y1, oz, 0, 1, 0, F.L[i], side * (hw + pw + d), hw, RT.BLOCK, 1);
        const a = side > 0 ? inner : outer, b = side > 0 ? outer : inner;
        if (prev) B.idx.push(prev[0], a, prev[1], prev[1], a, b);
        prev = [a, b];
      }
    }
    await slicer.tick();
  }
  for (const r of features.rail || []) {
    if (r.tu || r.p.length < 2) continue;
    const p = r.p, F = frames(p);
    strip(B, p, F, -1.9, 1.9, 0.05, RT.BALLAST, 1.9, null, null);
    for (const o of [-0.75, 0.72]) {
      strip(B, p, F, o, o + 0.07, 0.22, RT.RAIL, 1, null, null);
      wall(B, p, F, o, 0.05, 0.22, -1, RT.RAIL, 1, null);
      wall(B, p, F, o + 0.07, 0.05, 0.22, 1, RT.RAIL, 1, null);
    }
    await slicer.tick();
  }
  const geo = B.build();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, envMapIntensity: 0.8 });
  patchMaterial(mat, {
    key: 'roads', lite: ROAD_LITE,
    vertexPars: 'attribute vec4 aRoad; attribute vec4 aMark; varying vec4 vRoad; varying float vMark; varying vec3 vGw;',
    vertex: { begin_vertex: '$\n vRoad = aRoad; vMark = aMark.x; vGw = aMark.yzw;' },
    // shadow hook (sky/lighting): long-range baked sun shadow (terrain + buildings + trees) beyond the realtime cascades
    fragmentPars: 'uniform highp sampler2D uHeight;\n' + GRID_GLSL + SKYLINE_GLSL + '\nfloat hbSun;\nvec3 hbNw;\n' + ROAD_FRAG + WET_GLSL, // WEATHER: wet GLSL appended
    fragment: {
      lights_fragment_begin: THREE.ShaderChunk.lights_fragment_begin.replace('getSunLightInfo( sunLight, directLight );', 'getSunLightInfo( sunLight, directLight ); directLight.color *= hbSun;').replace(/(getSunShadow\([^;]*;\s*#endif)/, '$1\n hbSunC += directLight.color;'),
      // WEATHER: wetness (darker, glossy, puddles in gutters/dips).
      map_fragment: 'hbSun = bakedSun(vAerialWorld); roadSurface(vAerialWorld); hbApplyWet(vAerialWorld, rAlb, rRough, rBump, rEdgeW, 1.0 - 0.25 * rDry, 1.0 - 0.6 * rDry); hbWetAmt *= (1.0 - rVeg) * (1.0 - 0.7 * rDry); hbPud *= 1.0 - 0.7 * rVeg; if (vRoad.w > 16.5) { hbWetAmt *= 0.15; hbPud = 0.0; } diffuseColor.rgb = rAlb;',
      roughnessmap_fragment: 'float roughnessFactor = rRough;',
      normal_fragment_begin: `$
        {
          vec3 dpdx = dFdx(vAerialWorld), dpdy = dFdy(vAerialWorld);
          vec3 Nw = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          float bx = dFdx(rBump), by = dFdy(rBump);
          vec3 r1 = cross(dpdy, Nw), r2 = cross(Nw, dpdx);
          float det = dot(dpdx, r1);
          vec3 grad = sign(det) * (bx * r1 + by * r2);
          float fade = 1.0 - smoothstep(20.0, 90.0, distance(vAerialWorld, cameraPosition));
          vec3 Nb = abs(det) * Nw - grad * 0.015 * fade * (1.0 - rPhotoF);
          if (dot(Nb, Nb) > 1e-24) Nw = normalize(Nb);   // surfaces seen exactly edge-on have no slope to read (0/0 made black squares)
          if (uAsNormal > 0.5 && rPhotoF > 0.0) {
            vec3 pn = rNrm;
            float k = rPhotoF * (1.0 - 0.6 * rPaintAmt);
            vec3 Np = normalize(vec3(pn.x, 0.0, pn.y) * 1.4 + Nw * pn.z);
            Nw = normalize(mix(Nw, Np, k));
          }
          if (rOwn > 1.5) Nw = normalize(Nw + rNw); else if (rOwn > 0.5) Nw = rNw;
          Nw = hbWetNormal(Nw); // WEATHER: puddle ripples
          { vec3 a = dFdx(Nw), b = dFdy(Nw); float r2 = roughnessFactor * roughnessFactor; roughnessFactor = sqrt(sqrt(min(r2 * r2 + min(0.5 * (dot(a, a) + dot(b, b)), 0.18), 1.0))); }   // stones finer than a pixel spread the shine; one by one they would only glitter
          normal = normalize((viewMatrix * vec4(Nw, 0.0)).xyz);
          hbNw = Nw;
        }`,
      aomap_fragment: `$
        if (rVeg > 0.0) reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, hbSunC * RECIPROCAL_PI * grassFar(rAlb, hbNw, normalize(vAerialWorld - cameraPosition), uSunDir), rVeg);   // grass, as beside the trail (terrain.js)
        reflectedLight.indirectDiffuse *= mix(vec3(1.24, 1.19, 1.08), vec3(1.45 * (rVeg > 0.0 ? texture2D(uLandN, gridUV(vAerialWorld.xz)).a : 1.0)), rVeg);   // (under trees the turf of a path or a bank is as dark as the land beside it)
        reflectedLight.indirectSpecular *= mix(1.0, 0.2, hbPud) * mix(1.0, 0.4, hbWetAmt); // WEATHER: replace sunny-sky IBL with graded sky reflection
        { float matt = max(rVeg, min(rOwn, 1.0) * smoothstep(0.80, 0.92, rRough)); reflectedLight.directSpecular = min(reflectedLight.directSpecular * (1.0 - uGrey) * (1.0 - 0.90 * matt) * (1.0 - 0.78 * rMud), vec3(5.0)); reflectedLight.indirectSpecular *= (1.0 - 0.7 * matt) * (1.0 - rPud) * (1.0 - 0.72 * rMud); }`,
      emissivemap_fragment: '$\n totalEmissiveRadiance += hbWetRefl(vAerialWorld, hbNw); if (rPud > 0.0) totalEmissiveRadiance += puddle(vAerialWorld, hbNw) * rPud; // WEATHER: sky reflection in wet road / puddles',
      dithering_fragment: '$\n if (hbFilm > 0.0) gl_FragColor.a = 1.0 - 0.45 * hbFilm;',   // (render/wet.js)
    },
    uniforms: { ...ASPHALT, ...GROUND, uHeight: { value: heightTex }, uLines: LINES },
  });
  const mesh = new THREE.Group();
  mesh.name = 'roads';
  for (const g of splitByCell(geo, 1500) /* perf: fewer, larger road meshes (draw calls) */) {
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true; m.castShadow = false; m.matrixAutoUpdate = false;
    { const R = g.attributes.aRoad.array; inParts(m, { cell: 150, kinds: (t, c) => (R[c * 4 + 3] === RT.KERB || R[c * 4 + 3] === RT.RAIL ? 1 : 0) }); }   // (kerbs and rails are thinner than a point of the picture from 300 m on)
    mesh.add(m);
  }
  geo.dispose();
  return { mesh, giveWays, material: mat, pave };
}
