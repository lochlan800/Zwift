// ---------------------------------------------------------------------------------------------
// sdfmesh: procedural organic surfaces for the rider. A shape is a list of primitives (ellipsoids,
// round cones, round boxes) combined with smooth unions / smooth subtractions, polygonised with
// narrow-band surface nets. Vertices are projected onto the true surface and get analytic (SDF
// gradient) normals, so the mesh is seamless and smooth across every junction. Kit hems and panel
// lines are made crisp by cutting the triangle mesh along implicit lines before painting.
//
//   const S = new SDF();
//   S.ell(frame, c, r, { k, bone, rot, flex, alt })      ellipsoid (frame: Matrix4 local->bind)
//   S.cone(frame, a, b, ra, rb, { k, bone, sub, ... })     round cone between two points
//   S.box(frame, c, half, rnd, { ... })                    rounded box
//   const F = S.field(h)                                   spatial candidate lists, eval / grad / project
//   const M = surfaceNets(F, h, { keep(x, y, z) })         { P: number[], I: number[] }
//   cutMesh(M, F, fn)                                      split triangles along fn(x, y, z) = 0
// Everything here runs once at load.
// ---------------------------------------------------------------------------------------------
import * as THREE from 'three';

const smin = (a, b, k) => {
  if (k <= 0) return a < b ? a : b;
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return (a < b ? a : b) - h * h * k * 0.25;
};

function basis(frame, rot) {
  const m = new THREE.Matrix4().extractRotation(frame);
  if (rot) m.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])));
  const e = m.elements;
  return [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]];   // three local axes in bind space
}
const tp = (frame, c) => new THREE.Vector3(c[0], c[1], c[2]).applyMatrix4(frame);

function prim(t, o) {
  return {
    t, op: o.sub ? 1 : 0, k: o.k == null ? 0.02 : o.k, bone: o.bone == null ? 0 : o.bone, tag: o.tag || 0,
    cx: 0, cy: 0, cz: 0, a0: 0, a1: 0, a2: 0, b0: 0, b1: 0, b2: 0, c0: 0, c1: 0, c2: 0,
    rx: 0, ry: 0, rz: 0, rnd: 0, bx: 0, by: 0, bz: 0, ra: 0, rb: 0, l2: 1, rr: 0, aa: 0, il2: 1,
    bcx: 0, bcy: 0, bcz: 0, br: 0, flex: o.flex == null ? -1 : o.flex, alt: null,
  };
}

function evalPrim(p, x, y, z) {
  const dx = x - p.cx, dy = y - p.cy, dz = z - p.cz;
  if (p.t === 0) {                                    // ellipsoid (IQ bound approximation)
    const lx = p.a0 * dx + p.a1 * dy + p.a2 * dz, ly = p.b0 * dx + p.b1 * dy + p.b2 * dz, lz = p.c0 * dx + p.c1 * dy + p.c2 * dz;
    const ax = lx / p.rx, ay = ly / p.ry, az = lz / p.rz;
    const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
    const ux = ax / p.rx, uy = ay / p.ry, uz = az / p.rz;
    const k1 = Math.sqrt(ux * ux + uy * uy + uz * uz);
    if (k1 < 1e-12) return -Math.min(p.rx, p.ry, p.rz);
    return (k0 * (k0 - 1)) / k1;
  }
  if (p.t === 1) {                                    // round cone (IQ, exact)
    const y0 = dx * p.bx + dy * p.by + dz * p.bz, l2 = p.l2;
    const zz = y0 - l2;
    const xvx = dx * l2 - p.bx * y0, xvy = dy * l2 - p.by * y0, xvz = dz * l2 - p.bz * y0;
    const x2 = xvx * xvx + xvy * xvy + xvz * xvz, y2 = y0 * y0 * l2, z2 = zz * zz * l2;
    const rr = p.rr, a2 = p.aa, k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * p.il2 - p.rb;
    if (Math.sign(y0) * a2 * y2 < k) return Math.sqrt(x2 + y2) * p.il2 - p.ra;
    return (Math.sqrt(x2 * a2 * p.il2) + y0 * rr) * p.il2 - p.ra;
  }
  // rounded box
  const lx = Math.abs(p.a0 * dx + p.a1 * dy + p.a2 * dz) - p.rx + p.rnd;
  const ly = Math.abs(p.b0 * dx + p.b1 * dy + p.b2 * dz) - p.ry + p.rnd;
  const lz = Math.abs(p.c0 * dx + p.c1 * dy + p.c2 * dz) - p.rz + p.rnd;
  const ox = Math.max(lx, 0), oy = Math.max(ly, 0), oz = Math.max(lz, 0);
  return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(lx, ly, lz), 0) - p.rnd;
}
export { evalPrim };

export class SDF {
  constructor() { this.P = []; }
  _push(p, o, mk) {
    if (o.alt) { const q = mk(Object.assign({}, o, o.alt, { alt: null })); p.alt = q; }
    this.P.push(p); return p;
  }
  ell(frame, c, r, o = {}) {
    const mk = (oo) => {
      const p = prim(0, oo), cc = tp(frame, oo.c || c), B = basis(frame, oo.rot), rr = oo.r || r;
      p.cx = cc.x; p.cy = cc.y; p.cz = cc.z;
      [p.a0, p.a1, p.a2, p.b0, p.b1, p.b2, p.c0, p.c1, p.c2] = B;
      p.rx = rr[0]; p.ry = rr[1]; p.rz = rr[2];
      p.bcx = cc.x; p.bcy = cc.y; p.bcz = cc.z; p.br = Math.max(rr[0], rr[1], rr[2]);
      return p;
    };
    return this._push(mk(o), o, mk);
  }
  cone(frame, a, b, ra, rb, o = {}) {
    const mk = (oo) => {
      const p = prim(1, oo), A = tp(frame, oo.a || a), Bv = tp(frame, oo.b || b);
      const r1 = oo.ra != null ? oo.ra : ra, r2 = oo.rb != null ? oo.rb : rb;
      p.cx = A.x; p.cy = A.y; p.cz = A.z;
      p.bx = Bv.x - A.x; p.by = Bv.y - A.y; p.bz = Bv.z - A.z;
      p.l2 = p.bx * p.bx + p.by * p.by + p.bz * p.bz; p.il2 = 1 / p.l2;
      p.ra = r1; p.rb = r2; p.rr = r1 - r2; p.aa = p.l2 - p.rr * p.rr;
      p.bcx = (A.x + Bv.x) / 2; p.bcy = (A.y + Bv.y) / 2; p.bcz = (A.z + Bv.z) / 2;
      p.br = Math.sqrt(p.l2) / 2 + Math.max(r1, r2);
      return p;
    };
    return this._push(mk(o), o, mk);
  }
  box(frame, c, half, rnd, o = {}) {
    const mk = (oo) => {
      const p = prim(2, oo), cc = tp(frame, oo.c || c), B = basis(frame, oo.rot), hh = oo.half || half;
      p.cx = cc.x; p.cy = cc.y; p.cz = cc.z;
      [p.a0, p.a1, p.a2, p.b0, p.b1, p.b2, p.c0, p.c1, p.c2] = B;
      p.rx = hh[0]; p.ry = hh[1]; p.rz = hh[2]; p.rnd = oo.rnd != null ? oo.rnd : rnd;
      p.bcx = cc.x; p.bcy = cc.y; p.bcz = cc.z; p.br = Math.hypot(hh[0], hh[1], hh[2]);
      return p;
    };
    return this._push(mk(o), o, mk);
  }
  // spatial structure for fast evaluation; flexId >= 0 evaluates that flex variant (alt params)
  field(h, flexId = -1) { return new Field(this.P, h * 4, flexId); }
}

class Field {
  constructor(P, cell, flexId) {
    this.P = flexId < 0 ? P : P.map((p) => (p.flex === flexId && p.alt ? p.alt : p));
    const U = P.filter((p) => p.op === 0);
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
    for (const p of U) {
      const r = p.br + 0.01;
      x0 = Math.min(x0, p.bcx - r); y0 = Math.min(y0, p.bcy - r); z0 = Math.min(z0, p.bcz - r);
      x1 = Math.max(x1, p.bcx + r); y1 = Math.max(y1, p.bcy + r); z1 = Math.max(z1, p.bcz + r);
    }
    this.min = [x0, y0, z0]; this.max = [x1, y1, z1];
    this.cell = cell;
    this.n = [Math.ceil((x1 - x0) / cell) + 1, Math.ceil((y1 - y0) / cell) + 1, Math.ceil((z1 - z0) / cell) + 1];
    this.cache = new Map();
    // bound radius covers both the base and the flexed variant
    this.R = P.map((p) => Math.max(p.br, p.alt ? p.alt.br + Math.hypot(p.alt.bcx - p.bcx, p.alt.bcy - p.bcy, p.alt.bcz - p.bcz) : 0) + p.k);
  }
  cand(x, y, z) {
    const c = this.cell, n = this.n;
    const i = Math.min(n[0] - 1, Math.max(0, Math.floor((x - this.min[0]) / c)));
    const j = Math.min(n[1] - 1, Math.max(0, Math.floor((y - this.min[1]) / c)));
    const k = Math.min(n[2] - 1, Math.max(0, Math.floor((z - this.min[2]) / c)));
    const key = i + n[0] * (j + n[1] * k);
    let L = this.cache.get(key);
    if (!L) {
      const cx = this.min[0] + (i + 0.5) * c, cy = this.min[1] + (j + 0.5) * c, cz = this.min[2] + (k + 0.5) * c;
      const reach = c * 0.8660254 + c * 1.6;         // block half-diagonal plus a safety band
      L = [];
      const P = this.P;
      for (let q = 0; q < P.length; q++) {
        const p = P[q];
        if (Math.hypot(p.bcx - cx, p.bcy - cy, p.bcz - cz) < this.R[q] + reach) L.push(q);
      }
      this.cache.set(key, L);
    }
    return L;
  }
  eval(x, y, z) {
    const L = this.cand(x, y, z), P = this.P;
    let d = 1e3;
    for (let q = 0; q < L.length; q++) {
      const p = P[L[q]];
      const di = evalPrim(p, x, y, z);
      d = p.op === 0 ? smin(d, di, p.k) : -smin(-d, di, p.k);
    }
    return d;
  }
  grad(x, y, z, out) {
    const e = 2e-4;
    out[0] = this.eval(x + e, y, z) - this.eval(x - e, y, z);
    out[1] = this.eval(x, y + e, z) - this.eval(x, y - e, z);
    out[2] = this.eval(x, y, z + e) - this.eval(x, y, z - e);
    const l = Math.hypot(out[0], out[1], out[2]) || 1;
    out[0] /= l; out[1] /= l; out[2] /= l;
    return out;
  }
  // Newton-project a point onto the zero set; returns the projected point in out
  project(x, y, z, out, iters = 4, maxStep = 0.02) {
    const g = [0, 0, 0];
    for (let it = 0; it < iters; it++) {
      const d = this.eval(x, y, z);
      if (Math.abs(d) < 1e-6) break;
      this.grad(x, y, z, g);
      const s = Math.max(-maxStep, Math.min(maxStep, d));
      x -= g[0] * s; y -= g[1] * s; z -= g[2] * s;
    }
    out[0] = x; out[1] = y; out[2] = z;
    return out;
  }
  // per-bone raw (unsmoothed) distances at a point: fills dist[bone]
  boneDist(x, y, z, dist) {
    dist.fill(1e3);
    const L = this.cand(x, y, z), P = this.P;
    for (let q = 0; q < L.length; q++) {
      const p = P[L[q]];
      if (p.op !== 0) continue;
      const di = evalPrim(p, x, y, z);
      if (di < dist[p.bone]) dist[p.bone] = di;
    }
    return dist;
  }
}

// Narrow-band surface nets on a regular grid of spacing h.
export function surfaceNets(F, h, opt = {}) {
  const B = 4;
  const x0 = F.min[0] - 2 * h, y0 = F.min[1] - 2 * h, z0 = F.min[2] - 2 * h;
  const nx = Math.ceil((F.max[0] + 2 * h - x0) / h) + 1, ny = Math.ceil((F.max[1] + 2 * h - y0) / h) + 1, nz = Math.ceil((F.max[2] + 2 * h - z0) / h) + 1;
  const G = new Float32Array(nx * ny * nz).fill(NaN);
  const gi = (i, j, k) => i + nx * (j + ny * k);
  const cellV = new Int32Array(nx * ny * nz).fill(-1);
  const P = [], I = [], cells = [];
  const bnx = Math.ceil((nx - 1) / B), bny = Math.ceil((ny - 1) / B), bnz = Math.ceil((nz - 1) / B);
  const hd = 0.8660254 * B * h;
  const ex = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const co = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const v = new Float64Array(8);
  for (let bk = 0; bk < bnz; bk++) for (let bj = 0; bj < bny; bj++) for (let bi = 0; bi < bnx; bi++) {
    const cx = x0 + (bi + 0.5) * B * h, cy = y0 + (bj + 0.5) * B * h, cz = z0 + (bk + 0.5) * B * h;
    const dc = F.eval(cx, cy, cz);
    if (Math.abs(dc) > hd * 1.4 + 1.5 * h) continue;
    const i1 = Math.min(nx - 1, (bi + 1) * B), j1 = Math.min(ny - 1, (bj + 1) * B), k1 = Math.min(nz - 1, (bk + 1) * B);
    for (let k = bk * B; k <= k1; k++) for (let j = bj * B; j <= j1; j++) for (let i = bi * B; i <= i1; i++) {
      const g = gi(i, j, k);
      if (Number.isNaN(G[g])) G[g] = F.eval(x0 + i * h, y0 + j * h, z0 + k * h);
    }
    for (let k = bk * B; k < k1; k++) for (let j = bj * B; j < j1; j++) for (let i = bi * B; i < i1; i++) {
      let mask = 0;
      for (let c = 0; c < 8; c++) { v[c] = G[gi(i + co[c][0], j + co[c][1], k + co[c][2])]; if (v[c] < 0) mask |= 1 << c; }
      if (mask === 0 || mask === 255) continue;
      let sx = 0, sy = 0, sz = 0, cnt = 0;
      for (const [a, b] of ex) {
        if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
        const t = v[a] / (v[a] - v[b]);
        sx += co[a][0] + (co[b][0] - co[a][0]) * t; sy += co[a][1] + (co[b][1] - co[a][1]) * t; sz += co[a][2] + (co[b][2] - co[a][2]) * t;
        cnt++;
      }
      const px = x0 + (i + sx / cnt) * h, py = y0 + (j + sy / cnt) * h, pz = z0 + (k + sz / cnt) * h;
      cellV[gi(i, j, k)] = P.length / 3;
      P.push(px, py, pz);
      cells.push(i, j, k, mask);
    }
  }
  // project onto the surface (smooth analytic positions)
  const o = [0, 0, 0];
  for (let q = 0; q < P.length; q += 3) {
    F.project(P[q], P[q + 1], P[q + 2], o, 4, h);
    P[q] = o[0]; P[q + 1] = o[1]; P[q + 2] = o[2];
  }
  // quads across every sign-changing grid edge
  const dist2 = (a, b) => (P[a * 3] - P[b * 3]) ** 2 + (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[b * 3 + 2]) ** 2;
  const keep = opt.keep;
  for (let c = 0; c < cells.length; c += 4) {
    const i = cells[c], j = cells[c + 1], k = cells[c + 2], mask = cells[c + 3];
    const inside0 = mask & 1;
    for (let ax = 0; ax < 3; ax++) {
      const bit = ax === 0 ? 2 : ax === 1 ? 4 : 16;
      if (!!(mask & bit) === !!inside0) continue;
      // the four cells around the edge from corner 0 along ax
      let q;
      if (ax === 0) { if (j < 1 || k < 1) continue; q = [gi(i, j, k), gi(i, j - 1, k), gi(i, j - 1, k - 1), gi(i, j, k - 1)]; }
      else if (ax === 1) { if (i < 1 || k < 1) continue; q = [gi(i, j, k), gi(i, j, k - 1), gi(i - 1, j, k - 1), gi(i - 1, j, k)]; }
      else { if (i < 1 || j < 1) continue; q = [gi(i, j, k), gi(i - 1, j, k), gi(i - 1, j - 1, k), gi(i, j - 1, k)]; }
      const a = cellV[q[0]], b = cellV[q[1]], cc = cellV[q[2]], d = cellV[q[3]];
      if (a < 0 || b < 0 || cc < 0 || d < 0) continue;
      if (keep) {
        const mx = (P[a * 3] + P[cc * 3]) / 2, my = (P[a * 3 + 1] + P[cc * 3 + 1]) / 2, mz = (P[a * 3 + 2] + P[cc * 3 + 2]) / 2;
        if (!keep(mx, my, mz)) continue;
      }
      const flip = !inside0;
      // split along the shorter diagonal
      if (dist2(a, cc) < dist2(b, d)) {
        if (flip) I.push(a, cc, b, a, d, cc); else I.push(a, b, cc, a, cc, d);
      } else {
        if (flip) I.push(a, d, b, b, d, cc); else I.push(a, b, d, b, cc, d);
      }
    }
  }
  return { P, I };
}

// Split triangles along the zero line of fn(x, y, z) (NaN = leave alone). New vertices are
// projected back onto the SDF surface.
export function cutMesh(M, F, fn) {
  const { P, I } = M;
  const nv = P.length / 3, f = new Float64Array(nv);
  for (let i = 0; i < nv; i++) { let v = fn(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); if (Math.abs(v) < 1e-7) v = 1e-7; f[i] = v; }
  const edge = new Map(), o = [0, 0, 0];
  const mid = (a, b) => {
    const key = a < b ? a * 4194304 + b : b * 4194304 + a;
    let r = edge.get(key);
    if (r === undefined) {
      const t = f[a] / (f[a] - f[b]);
      const x = P[a * 3] + (P[b * 3] - P[a * 3]) * t, y = P[a * 3 + 1] + (P[b * 3 + 1] - P[a * 3 + 1]) * t, z = P[a * 3 + 2] + (P[b * 3 + 2] - P[a * 3 + 2]) * t;
      F.project(x, y, z, o, 2);
      r = P.length / 3; P.push(o[0], o[1], o[2]); edge.set(key, r);
    }
    return r;
  };
  const out = [];
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const fa = f[a], fb = f[b], fc = f[c];
    if (Number.isNaN(fa) || Number.isNaN(fb) || Number.isNaN(fc) || (fa > 0 && fb > 0 && fc > 0) || (fa < 0 && fb < 0 && fc < 0)) { out.push(a, b, c); continue; }
    // rotate so that `a` is the lone vertex
    let A = a, Bv = b, C = c;
    if ((fb > 0) !== (fa > 0) && (fb > 0) !== (fc > 0)) { A = b; Bv = c; C = a; }
    else if ((fc > 0) !== (fa > 0) && (fc > 0) !== (fb > 0)) { A = c; Bv = a; C = b; }
    const ab = mid(A, Bv), ac = mid(A, C);
    out.push(A, ab, ac, ab, Bv, C, ab, C, ac);
  }
  M.I = out;
  return M;
}
