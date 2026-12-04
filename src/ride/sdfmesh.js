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
  field(h, flexId = -1, blur = 0) { return new Field(this.P, h * 4, flexId, blur); }
}

class Field {
  // flexId >= 0: use that flex variant's alternate parameters. blur > 0: no subtractions and wider
  // blends (a "filled-in" surface; depth below it = cavity / ambient occlusion)
  constructor(P0, cell, flexId, blur) {
    let P = flexId < 0 ? P0 : P0.map((p) => (p.flex === flexId && p.alt ? p.alt : p));
    if (blur) P = P.filter((p) => p.op === 0).map((p) => { const q = prim(p.t, {}); for (const key in q) q[key] = p[key]; q.k = p.k + blur; return q; });
    this.P = P;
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
    this.cache = new Array(this.n[0] * this.n[1] * this.n[2]);
    // bound radius covers both the base and the flexed variant
    this.R = P.map((p) => p.br + p.k);
  }
  cand(x, y, z) {
    const c = this.cell, n = this.n;
    const i = Math.min(n[0] - 1, Math.max(0, Math.floor((x - this.min[0]) / c)));
    const j = Math.min(n[1] - 1, Math.max(0, Math.floor((y - this.min[1]) / c)));
    const k = Math.min(n[2] - 1, Math.max(0, Math.floor((z - this.min[2]) / c)));
    const key = i + n[0] * (j + n[1] * k);
    let L = this.cache[key];
    if (!L) {
      const cx = this.min[0] + (i + 0.5) * c, cy = this.min[1] + (j + 0.5) * c, cz = this.min[2] + (k + 0.5) * c;
      const reach = c * 0.8660254 + c * 1.6;         // block half-diagonal plus a safety band
      L = [];
      const P = this.P;
      for (let q = 0; q < P.length; q++) {
        const p = P[q];
        if (Math.hypot(p.bcx - cx, p.bcy - cy, p.bcz - cz) < this.R[q] + reach) L.push(q);
      }
      this.cache[key] = L;
    }
    return L;
  }
  eval(x, y, z) { return this.evalL(this.cand(x, y, z), x, y, z); }
  evalL(L, x, y, z) {
    const P = this.P;
    let d = 1e3;
    for (let q = 0; q < L.length; q++) {
      const p = P[L[q]];
      const di = evalPrim(p, x, y, z);
      d = p.op === 0 ? smin(d, di, p.k) : -smin(-d, di, p.k);
    }
    return d;
  }
  grad(x, y, z, out, d0) {
    // forward differences (d0 = value at the point, if known)
    const e = 1.5e-4;
    if (d0 === undefined) d0 = this.eval(x, y, z);
    out[0] = this.eval(x + e, y, z) - d0;
    out[1] = this.eval(x, y + e, z) - d0;
    out[2] = this.eval(x, y, z + e) - d0;
    const l = Math.hypot(out[0], out[1], out[2]) || 1;
    out[0] /= l; out[1] /= l; out[2] /= l;
    return out;
  }
  // Newton-project a point onto the zero set; returns the projected point in out (and the normal in nOut)
  project(x, y, z, out, iters = 3, maxStep = 0.02, nOut) {
    const g = [0, 0, 0];
    let d = this.eval(x, y, z);
    for (let it = 0; it < iters; it++) {
      if (Math.abs(d) < 2e-6) break;
      this.grad(x, y, z, g, d);
      const s = Math.max(-maxStep, Math.min(maxStep, d));
      x -= g[0] * s; y -= g[1] * s; z -= g[2] * s;
      d = this.eval(x, y, z);
    }
    out[0] = x; out[1] = y; out[2] = z;
    if (nOut) this.grad(x, y, z, nOut, d);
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
  const v = new Float64Array(8), DC = new Float64Array(4096);
  for (let bk = 0; bk < bnz; bk++) for (let bj = 0; bj < bny; bj++) for (let bi = 0; bi < bnx; bi++) {
    const cx = x0 + (bi + 0.5) * B * h, cy = y0 + (bj + 0.5) * B * h, cz = z0 + (bk + 0.5) * B * h;
    const L0 = F.cand(cx, cy, cz);
    if (!L0.length) continue;
    const dc = F.evalL(L0, cx, cy, cz);
    if (Math.abs(dc) > hd * 1.4 + 1.5 * h) continue;
    // prune primitives that cannot reach the surface inside this block
    let ub = 1e9;
    for (let q = 0; q < L0.length; q++) { const p = F.P[L0[q]]; if (p.op === 0) { const d = evalPrim(p, cx, cy, cz); DC[q] = d; if (d + hd * 1.3 < ub) ub = d + hd * 1.3; } }
    const L = [];
    for (let q = 0; q < L0.length; q++) { const p = F.P[L0[q]]; if (p.op !== 0 || DC[q] - hd * 1.3 < ub + p.k) L.push(L0[q]); }
    const i1 = Math.min(nx - 1, (bi + 1) * B), j1 = Math.min(ny - 1, (bj + 1) * B), k1 = Math.min(nz - 1, (bk + 1) * B);
    for (let k = bk * B; k <= k1; k++) for (let j = bj * B; j <= j1; j++) for (let i = bi * B; i <= i1; i++) {
      const g = gi(i, j, k);
      if (Number.isNaN(G[g])) G[g] = F.evalL(L, x0 + i * h, y0 + j * h, z0 + k * h);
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
    F.project(P[q], P[q + 1], P[q + 2], o, 2, h);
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
  for (let i = 0; i < nv; i++) { let v = fn(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], i); if (Math.abs(v) < 1e-7) v = 1e-7; f[i] = v; }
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

// Quadric-error mesh simplification by half-edge collapse (kept vertices stay exactly on the
// surface). imp(x, y, z) >= 1 scales the error so important regions keep their density.
// Boundary vertices (open edges) are locked.
export function simplify(M, target, imp) {
  const P = M.P, I = M.I, nv = P.length / 3, nt = I.length / 3;
  if (nv <= target) return M;
  const tS = performance.now();
  const T = Int32Array.from(I), alive = new Uint8Array(nt).fill(1);
  const vt = Array.from({ length: nv }, () => []);
  for (let t = 0; t < nt; t++) for (let c = 0; c < 3; c++) vt[T[t * 3 + c]].push(t);
  const Q = new Float64Array(nv * 10), W = new Float64Array(nv);
  for (let v = 0; v < nv; v++) W[v] = imp ? imp(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]) : 1;
  for (let t = 0; t < nt; t++) {
    const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2];
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz); if (l < 1e-14) continue;
    const area = l * 0.5; nx /= l; ny /= l; nz /= l;
    const d = -(nx * P[a * 3] + ny * P[a * 3 + 1] + nz * P[a * 3 + 2]);
    const q = [nx * nx, nx * ny, nx * nz, nx * d, ny * ny, ny * nz, ny * d, nz * nz, nz * d, d * d];
    for (const v of [a, b, c]) for (let k = 0; k < 10; k++) Q[v * 10 + k] += q[k] * area;
  }
  // lock open-boundary vertices
  const lock = new Uint8Array(nv);
  { const ec = new Map(); for (let t = 0; t < nt; t++) for (let c = 0; c < 3; c++) { const a = T[t * 3 + c], b = T[t * 3 + (c + 1) % 3]; const k = a < b ? a * 4194304 + b : b * 4194304 + a; ec.set(k, (ec.get(k) || 0) + 1); }
    for (const [k, n] of ec) if (n !== 2) { lock[Math.floor(k / 4194304)] = 1; lock[k % 4194304] = 1; } }
  const qerr = (qa, qb, x, y, z) => {
    const q = (k) => Q[qa * 10 + k] + Q[qb * 10 + k];
    return q(0) * x * x + 2 * q(1) * x * y + 2 * q(2) * x * z + 2 * q(3) * x + q(4) * y * y + 2 * q(5) * y * z + 2 * q(6) * y + q(7) * z * z + 2 * q(8) * z + q(9);
  };
  const ver = new Int32Array(nv);
  // binary heap
  let hc = new Float64Array(1 << 16), hf = new Int32Array(1 << 16), ht = new Int32Array(1 << 16), hs = new Int32Array(1 << 16), hn = 0;
  const grow = () => { const n = hc.length * 2; const a = new Float64Array(n); a.set(hc); hc = a; let b = new Int32Array(n); b.set(hf); hf = b; b = new Int32Array(n); b.set(ht); ht = b; b = new Int32Array(n); b.set(hs); hs = b; };
  const swap = (i, j) => { let t = hc[i]; hc[i] = hc[j]; hc[j] = t; t = hf[i]; hf[i] = hf[j]; hf[j] = t; t = ht[i]; ht[i] = ht[j]; ht[j] = t; t = hs[i]; hs[i] = hs[j]; hs[j] = t; };
  const push = (c, f, t, st) => {
    if (hn >= hc.length) grow();
    let i = hn++; hc[i] = c; hf[i] = f; ht[i] = t; hs[i] = st;
    while (i > 0) { const p = (i - 1) >> 1; if (hc[p] <= hc[i]) break; swap(i, p); i = p; }
  };
  const pop = () => {
    hn--; swap(0, hn);
    let i = 0;
    for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < hn && hc[l] < hc[m]) m = l; if (r < hn && hc[r] < hc[m]) m = r; if (m === i) break; swap(i, m); i = m; }
    return hn;
  };
  const edgeCost = (a, b) => {
    const w = Math.max(W[a], W[b]);
    const len2 = (P[a * 3] - P[b * 3]) ** 2 + (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[b * 3 + 2]) ** 2;
    const cab = lock[a] ? 1e9 : (Math.max(0, qerr(a, b, P[b * 3], P[b * 3 + 1], P[b * 3 + 2])) + 0.002 * len2 * len2) * w;
    const cba = lock[b] ? 1e9 : (Math.max(0, qerr(a, b, P[a * 3], P[a * 3 + 1], P[a * 3 + 2])) + 0.002 * len2 * len2) * w;
    if (cab <= cba) push(cab, a, b, (ver[a] << 1) ^ ver[b] * 7919);
    else push(cba, b, a, (ver[b] << 1) ^ ver[a] * 7919);
  };
  const stampOf = (f, t) => (ver[f] << 1) ^ ver[t] * 7919;
  for (let t = 0; t < nt; t++) for (let c = 0; c < 3; c++) { const a = T[t * 3 + c], b = T[t * 3 + (c + 1) % 3]; if (a < b) edgeCost(a, b); }
  let live = 0; for (let v = 0; v < nv; v++) if (vt[v].length) live++;
  const mark = new Int32Array(nv); let stamp = 0;
  const dead = new Uint8Array(nv);
  const nbList = [];
  // neighbours of v into nbList (deduplicated with stamps)
  const neighbours = (v) => {
    stamp++; nbList.length = 0; mark[v] = stamp;
    for (const t of vt[v]) if (alive[t]) for (let c = 0; c < 3; c++) { const u = T[t * 3 + c]; if (mark[u] !== stamp) { mark[u] = stamp; nbList.push(u); } }
    return nbList;
  };
  while (live > target && hn > 0) {
    pop();
    const c = hc[hn], f = hf[hn], to = ht[hn];
    if (c >= 1e9) break;
    if (dead[f] || dead[to] || hs[hn] !== stampOf(f, to)) continue;
    // link condition: exactly two shared neighbours
    neighbours(to);
    const sTo = stamp;
    let adj = false, common = 0;
    for (const t of vt[f]) if (alive[t]) for (let k = 0; k < 3; k++) { const u = T[t * 3 + k]; if (u === to) adj = true; }
    if (!adj) continue;
    stamp++;
    const sF = stamp;
    for (const t of vt[f]) if (alive[t]) for (let k = 0; k < 3; k++) {
      const u = T[t * 3 + k];
      if (u === f || mark[u] === sF) continue;
      if (mark[u] === sTo && u !== to) common++;
      mark[u] = sF;
    }
    if (common !== 2) continue;
    // reject normal flips / slivers
    let ok = true;
    for (const t of vt[f]) {
      if (!alive[t]) continue;
      const a = T[t * 3], b = T[t * 3 + 1], cc = T[t * 3 + 2];
      if (a === to || b === to || cc === to) continue;
      const pa = a === f ? to : a, pb = b === f ? to : b, pc = cc === f ? to : cc;
      const n0 = triN(P, a, b, cc), n1 = triN(P, pa, pb, pc);
      const l0 = Math.hypot(n0[0], n0[1], n0[2]), l1 = Math.hypot(n1[0], n1[1], n1[2]);
      if (l1 < 1e-14 || (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2]) < 0.5 * l0 * l1) { ok = false; break; }
      // aspect: avoid needles
      const e1 = d2(P, pa, pb), e2 = d2(P, pb, pc), e3 = d2(P, pc, pa);
      if (l1 * 0.5 < 0.08 * Math.max(e1, e2, e3)) { ok = false; break; }
    }
    if (!ok) continue;
    for (const t of vt[f]) {
      if (!alive[t]) continue;
      const a = T[t * 3], b = T[t * 3 + 1], cc = T[t * 3 + 2];
      if (a === to || b === to || cc === to) { alive[t] = 0; continue; }
      for (let k = 0; k < 3; k++) if (T[t * 3 + k] === f) T[t * 3 + k] = to;
      vt[to].push(t);
    }
    vt[f] = [];
    for (let k = 0; k < 10; k++) Q[to * 10 + k] += Q[f * 10 + k];
    W[to] = Math.max(W[to], W[f]);
    dead[f] = 1; live--; ver[to]++;
    { const L = vt[to]; let w = 0; for (let q = 0; q < L.length; q++) if (alive[L[q]]) L[w++] = L[q]; L.length = w; }
    const NL = neighbours(to);
    for (let q = 0; q < NL.length; q++) edgeCost(to, NL[q]);
  }
  // compact
  const remap = new Int32Array(nv).fill(-1), P2 = [], I2 = [];
  for (let t = 0; t < nt; t++) {
    if (!alive[t]) continue;
    for (let k = 0; k < 3; k++) {
      const v = T[t * 3 + k];
      if (remap[v] < 0) { remap[v] = P2.length / 3; P2.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); }
      I2.push(remap[v]);
    }
  }
  M.P = P2; M.I = I2; M.simpMs = performance.now() - tS;
  return M;
}
function triN(P, a, b, c) {
  const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
  const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}
const d2 = (P, a, b) => (P[a * 3] - P[b * 3]) ** 2 + (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[b * 3 + 2]) ** 2;
