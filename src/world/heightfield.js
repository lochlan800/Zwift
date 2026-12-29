// Terrain height grid + spatial helpers in the local scene frame (SPEC):
// node (i,j): x = x0 + i*res, z = z0 + j*res

export class HeightField {
  constructor(meta, height) {
    this.cols = meta.cols;
    this.rows = meta.rows;
    this.res = meta.res;
    this.x0 = meta.Emin - meta.E0;
    this.z0 = meta.N0 - meta.Nmax;
    this.h = height;
    this.width = (this.cols - 1) * this.res;
    this.depth = (this.rows - 1) * this.res;
    let mn = Infinity, mx = -Infinity;
    for (let i = 0; i < height.length; i++) { const v = height[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
    this.minH = mn; this.maxH = mx;
  }

  at(i, j) {
    i = i < 0 ? 0 : i >= this.cols ? this.cols - 1 : i;
    j = j < 0 ? 0 : j >= this.rows ? this.rows - 1 : j;
    return this.h[j * this.cols + i];
  }

  // Height matching the full-resolution mesh triangulation
  // (quad split along the (i+1,j)-(i,j+1) diagonal).
  sample(x, z) {
    let fx = (x - this.x0) / this.res, fz = (z - this.z0) / this.res;
    fx = Math.min(Math.max(fx, 0), this.cols - 1.0001);
    fz = Math.min(Math.max(fz, 0), this.rows - 1.0001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, v = fz - j;
    const c = this.cols, h = this.h, k = j * c + i;
    const h00 = h[k], h10 = h[k + 1], h01 = h[k + c], h11 = h[k + c + 1];
    if (u + v < 1) return h00 + (h10 - h00) * u + (h01 - h00) * v;
    return h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
  }
}

// Uniform grid hash of 2D line segments (x,z) with a half-width.
export class SegmentIndex {
  constructor(cell = 32) {
    this.cell = cell;
    this.map = new Map();
    this.segs = []; // {ax,az,ay,bx,bz,by,hw,road}
  }
  _key(cx, cz) { return cx * 73856093 ^ cz * 19349663; }
  add(ax, ay, az, bx, by, bz, hw, ref) {
    const s = { ax, ay, az, bx, by, bz, hw, ref, id: this.segs.length };
    this.segs.push(s);
    const c = this.cell;
    const x0 = Math.floor((Math.min(ax, bx) - hw) / c), x1 = Math.floor((Math.max(ax, bx) + hw) / c);
    const z0 = Math.floor((Math.min(az, bz) - hw) / c), z1 = Math.floor((Math.max(az, bz) + hw) / c);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const k = this._key(cx, cz);
      let a = this.map.get(k);
      if (!a) { a = []; this.map.set(k, a); }
      a.push(s);
    }
    return s;
  }
  // every segment that starts in the box, once
  each(x0, z0, x1, z1, cb) {
    const c = this.cell; for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++) {
      const a = this.map.get(this._key(i, j)); if (a) for (const s of a) if (Math.floor(s.ax / c) === i && Math.floor(s.az / c) === j && s.ax >= x0 && s.ax <= x1 && s.az >= z0 && s.az <= z1) cb(s);
    }
  }
  // Nearest segment covering (x,z) with distance <= hw + margin. Returns {seg,d,t,y} or null.
  query(x, z, margin = 0, filter = null, out = { seg: null, d: 0, t: 0, y: 0 }) {
    const a = this.map.get(this._key(Math.floor(x / this.cell), Math.floor(z / this.cell)));
    if (!a) return null;
    let best = null, bestScore = Infinity;
    for (let n = 0; n < a.length; n++) {
      const s = a[n];
      if (filter && !filter(s)) continue;
      const dx = s.bx - s.ax, dz = s.bz - s.az;
      const L2 = dx * dx + dz * dz;
      let t = L2 > 0 ? ((x - s.ax) * dx + (z - s.az) * dz) / L2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = s.ax + dx * t - x, pz = s.az + dz * t - z;
      const d = Math.sqrt(px * px + pz * pz);
      const score = d - s.hw;
      if (score <= margin && score < bestScore) {
        bestScore = score; best = s;
        out.d = d; out.t = t; out.y = s.ay + (s.by - s.ay) * t;
      }
    }
    if (!best) return null;
    out.seg = best;
    return out;
  }
}

// Grid hash of polygons (buildings) for point-in-polygon tests.
export class PolygonIndex {
  constructor(cell = 32) { this.cell = cell; this.map = new Map(); }
  _key(cx, cz) { return cx * 73856093 ^ cz * 19349663; }
  // pad: how far out near() can be asked about this one
  add(poly, ref, pad = 3) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of poly) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    const e = { poly, ref, x0, x1, z0, z1 };
    const c = this.cell;
    for (let cx = Math.floor((x0 - pad) / c); cx <= Math.floor((x1 + pad) / c); cx++)
      for (let cz = Math.floor((z0 - pad) / c); cz <= Math.floor((z1 + pad) / c); cz++) {
        const k = this._key(cx, cz);
        let a = this.map.get(k);
        if (!a) { a = []; this.map.set(k, a); }
        a.push(e);
      }
  }
  // returns ref of the polygon containing (x,z) (expanded by margin via bbox only) or null
  find(x, z, margin = 0) {
    const a = this.map.get(this._key(Math.floor(x / this.cell), Math.floor(z / this.cell)));
    if (!a) return null;
    for (let n = 0; n < a.length; n++) {
      const e = a[n];
      if (x < e.x0 - margin || x > e.x1 + margin || z < e.z0 - margin || z > e.z1 + margin) continue;
      if (margin > 0 || pointInPoly(x, z, e.poly)) return e.ref;
    }
    return null;
  }
  // how far it is from (x,z) to the nearest wall within max metres (0 inside): { d, ref } or null
  near(x, z, max, out = { d: 0, ref: null }) {
    const a = this.map.get(this._key(Math.floor(x / this.cell), Math.floor(z / this.cell))); if (!a) return null;
    let best = max; out.ref = null;
    for (let n = 0; n < a.length; n++) {
      const e = a[n]; if (x < e.x0 - best || x > e.x1 + best || z < e.z0 - best || z > e.z1 + best) continue;
      if (pointInPoly(x, z, e.poly)) { out.d = 0; out.ref = e.ref; return out; }
      for (let i = 0, j = e.poly.length - 1; i < e.poly.length; j = i++) {
        const ax = e.poly[j][0], az = e.poly[j][1], dx = e.poly[i][0] - ax, dz = e.poly[i][1] - az, l = dx * dx + dz * dz, t = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0, d = Math.hypot(ax + dx * t - x, az + dz * t - z);
        if (d < best) { best = d; out.d = d; out.ref = e.ref; }
      }
    }
    return out.ref ? out : null;
  }
}

export function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function hash2(x, z) {
  let h = Math.imul(Math.floor(x * 10) | 0, 374761393) ^ Math.imul(Math.floor(z * 10) | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export const nextFrame = () => new Promise((r) => setTimeout(r, 0));

// Cooperative time-slicing helper for heavy builds.
export class Slicer {
  constructor(budgetMs = 14) { this.budget = budgetMs; this.t = performance.now(); }
  async tick() {
    if (performance.now() - this.t > this.budget) { await nextFrame(); this.t = performance.now(); }
  }
}

// Split an indexed BufferGeometry into per-cell geometries (by triangle centroid) so
// large merged meshes (roads, hedges) get frustum + distance culling.
import { BufferGeometry, BufferAttribute } from 'three';
export function splitByCell(geo, cell) {
  const pos = geo.attributes.position.array, idx = geo.index.array, nv = pos.length / 3, nt = idx.length / 3, names = Object.keys(geo.attributes);
  // which piece every triangle goes to (pieces in the order they turn up), and the triangles sorted by piece
  const of = new Uint16Array(nt), ids = new Map(), count = [];
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
    const k = Math.floor((pos[a * 3] + pos[b * 3] + pos[c * 3]) / 3 / cell) * 100003 + Math.floor((pos[a * 3 + 2] + pos[b * 3 + 2] + pos[c * 3 + 2]) / 3 / cell);
    let n = ids.get(k); if (n === undefined) { n = ids.size; ids.set(k, n); count.push(0); } of[t] = n; count[n]++;
  }
  const from = [0]; for (const n of count) from.push(from[from.length - 1] + n); const next = from.slice(), order = new Uint32Array(nt); for (let t = 0; t < nt; t++) order[next[of[t]]++] = t;
  const last = new Uint16Array(nv).fill(65535), at = new Uint32Array(nv), out = []; let verts = new Uint32Array(4096);
  for (let p = 0; p < count.length; p++) {
    const tris = new Uint32Array(count[p] * 3); let n = 0, o = 0;
    for (let q = from[p]; q < from[p + 1]; q++) for (let k = 0; k < 3; k++) {
      const v = idx[order[q] * 3 + k]; if (last[v] !== p) { last[v] = p; at[v] = n; if (n >= verts.length) { const w = new Uint32Array(verts.length * 2); w.set(verts); verts = w; } verts[n++] = v; }
      tris[o++] = at[v];
    }
    const g = new BufferGeometry();
    for (const nm of names) {
      const src = geo.attributes[nm], sz = src.itemSize, S = src.array, arr = new S.constructor(n * sz);
      for (let i = 0; i < n; i++) for (let k = 0, a = i * sz, b = verts[i] * sz; k < sz; k++) arr[a + k] = S[b + k];
      g.setAttribute(nm, new BufferAttribute(arr, sz, src.normalized));
    }
    g.setIndex(new BufferAttribute(n > 65535 ? tris : new Uint16Array(tris), 1)); g.computeBoundingSphere(); out.push(g);
  }
  return out;
}

// distance culling helper for a group of chunk meshes
export function distanceCull(group, cam, maxD) {
  for (const m of group.children) {
    const s = m.geometry.boundingSphere;
    if (!s) continue;
    const d = Math.hypot(s.center.x - cam.x, s.center.z - cam.z) - s.radius;
    m.visible = d < maxD;
  }
}
