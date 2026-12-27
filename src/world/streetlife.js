import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchMaterial, GRID_GLSL, OCC_GLSL } from './shared.js';
const OCC_FRAG = { alphatest_fragment: '$\n if (ign(gl_FragCoord.xy) > occFade(vAerialWorld)) discard;' };
import { hash2, mulberry32 } from './heightfield.js';
import { isDriveway } from './gardens.js';
import { scrubGeometry, clippedHedgeGeometry, gardenShrubGeometry, leafMaterial } from './vegbush.js';
import { MASON, MASON_GLSL } from './masonry.js';
import { blossomMound } from './flowers.js';
import { pavementBoard, bracketSign, longBoard, boardMaterial } from './boards.js';

// ------------------------------------------------------------------ helpers
const fract = (x) => x - Math.floor(x);
// exact port of the terrain shader's h22 so 3D hedgerows sit on the painted field margins
function h22(px, py) {
  let x = fract(px * 0.1031), y = fract(py * 0.1030), z = fract(px * 0.0973);
  const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33);
  x += d; y += d; z += d;
  return [fract((x + y) * z), fract((x + z) * y)];
}
const FIELD = 165;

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

function lcAt(hf, lc, x, z) {
  const i = Math.round((x - hf.x0) / hf.res), j = Math.round((z - hf.z0) / hf.res);
  if (i < 0 || j < 0 || i >= hf.cols || j >= hf.rows) return 255;
  return lc[j * hf.cols + i];
}

// walk a road polyline at fixed spacing; cb(x, y, z, tx, tz, s)
function walk(p, step, cb) {
  let acc = 0, next = step * 0.5;
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i], b = p[i + 1];
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (L < 1e-3) continue;
    const tx = (b[0] - a[0]) / L, tz = (b[2] - a[2]) / L;
    while (next <= acc + L) {
      const t = (next - acc) / L;
      cb(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, tx, tz, next);
      next += step;
    }
    acc += L;
  }
}

// ------------------------------------------------------------------ hedgerows (field boundaries + lanes)
export function generateHedgerows(features, hf, lc, roadIdx, bIdx) {
  const tmp = { seg: null, d: 0, t: 0, y: 0 };
  const rnd = mulberry32(4242);
  const walls = [], trees = [];
  const ok = (x, z, needFarm, nx, nz) => {
    const c = lcAt(hf, lc, x, z);
    if (!(c === 0 || c === 1 || c === 7)) return false;
    if (needFarm && lcAt(hf, lc, x + nx * 7, z + nz * 7) !== 1 && lcAt(hf, lc, x - nx * 7, z - nz * 7) !== 1) return false;
    if (roadIdx.query(x, z, 2.5, null, tmp)) return false;
    if (roadIdx.query(x, z, 28, (q) => q.ref._storrs, tmp)) return false;
    if (bIdx.find(x, z, 3)) return false;
    return true;
  };
  const flush = (run) => {
    if (run.length >= 3) {
      walls.push({ k: 'hedge', p: run.map((q) => [q[0], hf.sample(q[0], q[1]), q[1]]) });
      for (const q of run) if (rnd() < 0.045) { const h = 8 + rnd() * 8; trees.push([q[0], hf.sample(q[0], q[1]), q[1], h, h * (0.3 + rnd() * 0.12)]); }
    }
  };
  // field voronoi edges
  const seen = new Set();
  const i0 = Math.floor(hf.x0 / FIELD) - 1, i1 = Math.ceil((hf.x0 + hf.width) / FIELD) + 1;
  const j0 = Math.floor(hf.z0 / FIELD) - 1, j1 = Math.ceil((hf.z0 + hf.depth) / FIELD) + 1;
  const seed = (i, j) => { const o = h22(i, j); return [(i + o[0] * 0.8 + 0.1) * FIELD, (j + o[1] * 0.8 + 0.1) * FIELD]; };
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const s = seed(i, j);
    let poly = [[s[0] - 3 * FIELD, s[1] - 3 * FIELD], [s[0] + 3 * FIELD, s[1] - 3 * FIELD], [s[0] + 3 * FIELD, s[1] + 3 * FIELD], [s[0] - 3 * FIELD, s[1] + 3 * FIELD]];
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      if (!di && !dj) continue;
      const t = seed(i + di, j + dj);
      const a = s[0] - t[0], b = s[1] - t[1];
      poly = clipHalf(poly, a, b, (a * (s[0] + t[0]) + b * (s[1] + t[1])) / 2);
      if (poly.length < 3) break;
    }
    for (let e = 0; e < poly.length; e++) {
      const A = poly[e], B = poly[(e + 1) % poly.length];
      const key = Math.round((A[0] + B[0]) * 2) + ',' + Math.round((A[1] + B[1]) * 2);
      if (seen.has(key)) continue;
      seen.add(key);
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (L < 3) continue;
      const nx = -(B[1] - A[1]) / L, nz = (B[0] - A[0]) / L;
      let run = [];
      for (let d = 0; d <= L; d += 3) {
        const x = A[0] + (B[0] - A[0]) * d / L, z = A[1] + (B[1] - A[1]) * d / L;
        if (ok(x, z, true, nx, nz)) run.push([x, z]); else { flush(run); run = []; }
      }
      flush(run);
    }
  }
  // country lanes: hedges both sides
  for (const r of features.roads) {
    if (r.tu || r.br || r._pave || !['tertiary', 'unclassified', 'residential', 'track', 'secondary'].includes(r.k)) continue;
    const off = r._w / 2 + 1.4;
    for (const side of [-1, 1]) {
      let run = [];
      walk(r.p, 3, (x, y, z, tx, tz) => {
        const nx = tz * side, nz = -tx * side;
        const px = x + nx * off, pz = z + nz * off;
        const c = lcAt(hf, lc, px, pz);
        const good = (c === 0 || c === 1 || c === 7) && !roadIdx.query(px, pz, 1.2, null, tmp) && !bIdx.find(px, pz, 3);
        if (good) run.push([px, pz]); else { flush(run); run = []; }
      });
      flush(run);
    }
  }
  return { walls, trees };
}

// ------------------------------------------------------------------ instanced props near the camera
export class NearSet {
  // tilt: how much the ground rises per metre along each piece (its z axis), for walls and hedges that follow a slope
  constructor(geo, mat, items, max, radius, hf, shadow = true, tilt = null) {
    this.tilt = tilt;
    this.items = items; // Float32Array stride 10: x y z yaw sx sy sz r g b
    this.n = items.length / 10;
    this.mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, Math.min(max, this.n)));
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.mesh.count * 3), 3);
    this.max = this.mesh.count; this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow; this.mesh.receiveShadow = true;
    this.radius = radius;
    this.last = new THREE.Vector3(1e9, 0, 0);
    // grid
    const C = this.C = 96;
    this.gx = Math.ceil(hf.width / C) + 2; this.gz = Math.ceil(hf.depth / C) + 2; this.x0 = hf.x0 - C; this.z0 = hf.z0 - C;
    const cnt = new Int32Array(this.gx * this.gz + 1), cell = new Int32Array(this.n);
    for (let i = 0; i < this.n; i++) {
      const cx = Math.max(0, Math.min(this.gx - 1, Math.floor((items[i * 10] - this.x0) / C)));
      const cz = Math.max(0, Math.min(this.gz - 1, Math.floor((items[i * 10 + 2] - this.z0) / C)));
      cell[i] = cz * this.gx + cx; cnt[cell[i] + 1]++;
    }
    for (let c = 0; c < this.gx * this.gz; c++) cnt[c + 1] += cnt[c];
    this.start = cnt; this.order = new Int32Array(this.n);
    const fill = cnt.slice(0, this.gx * this.gz);
    for (let i = 0; i < this.n; i++) this.order[fill[cell[i]]++] = i;
  }
  update(cam, force) {
    const dx = cam.x - this.last.x, dz = cam.z - this.last.z;
    if (!force && dx * dx + dz * dz < 100) return;
    this.last.copy(cam);
    const R = this.radius, C = this.C, it = this.items;
    const e = this.mesh.instanceMatrix.array, col = this.mesh.instanceColor.array;
    let n = 0;
    const cx0 = Math.max(0, Math.floor((cam.x - R - this.x0) / C)), cx1 = Math.min(this.gx - 1, Math.floor((cam.x + R - this.x0) / C));
    const cz0 = Math.max(0, Math.floor((cam.z - R - this.z0) / C)), cz1 = Math.min(this.gz - 1, Math.floor((cam.z + R - this.z0) / C));
    for (let cz = cz0; cz <= cz1 && n < this.max; cz++) for (let cx = cx0; cx <= cx1 && n < this.max; cx++) {
      const c = cz * this.gx + cx;
      for (let k = this.start[c]; k < this.start[c + 1] && n < this.max; k++) {
        const i = this.order[k] * 10;
        const ddx = it[i] - cam.x, ddz = it[i + 2] - cam.z;
        if (ddx * ddx + ddz * ddz > R * R) continue;
        const cs = Math.cos(it[i + 3]), sn = Math.sin(it[i + 3]), o = n * 16;
        e[o] = cs * it[i + 4]; e[o + 1] = 0; e[o + 2] = -sn * it[i + 4]; e[o + 3] = 0;
        e[o + 4] = 0; e[o + 5] = it[i + 5]; e[o + 6] = 0; e[o + 7] = 0;
        e[o + 8] = sn * it[i + 6]; e[o + 9] = this.tilt ? this.tilt[i / 10] * it[i + 6] : 0; e[o + 10] = cs * it[i + 6]; e[o + 11] = 0;
        e[o + 12] = it[i]; e[o + 13] = it[i + 1]; e[o + 14] = it[i + 2]; e[o + 15] = 1;
        col[n * 3] = it[i + 7]; col[n * 3 + 1] = it[i + 8]; col[n * 3 + 2] = it[i + 9];
        n++;
      }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.clearUpdateRanges(); this.mesh.instanceMatrix.addUpdateRange(0, n * 16); this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.clearUpdateRanges(); this.mesh.instanceColor.addUpdateRange(0, n * 3); this.mesh.instanceColor.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ geometries
function colored(g, r, gg, b) {
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (g.index) g = g.toNonIndexed();
  g.deleteAttribute('uv');
  return g;
}
function box(w, h, d, x, y, z, col) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return colored(g, ...col); }

function lampGeometry() {
  const D = [0.16, 0.17, 0.18], H = [0.85, 0.82, 0.7];
  const pole = new THREE.CylinderGeometry(0.06, 0.095, 6.7, 8); pole.translate(0, 2.65, 0);   // posts go into the ground: no gap on a slope
  const arm = new THREE.CylinderGeometry(0.04, 0.04, 1.1, 6); arm.rotateX(Math.PI / 2); arm.translate(0, 5.95, 0.5);
  return mergeGeometries([colored(pole, ...D), colored(arm, ...D), box(0.22, 0.12, 0.55, 0, 5.92, 1.05, D), box(0.18, 0.02, 0.45, 0, 5.85, 1.05, H)]);
}
function signGeometry() {
  const D = [0.35, 0.36, 0.37], Rd = [0.6, 0.04, 0.04], W = [0.9, 0.9, 0.9];
  const post = new THREE.CylinderGeometry(0.04, 0.04, 2.8, 6); post.translate(0, 0.9, 0);
  const tri = new THREE.CylinderGeometry(0.5, 0.5, 0.04, 3); tri.rotateX(Math.PI / 2); tri.translate(0, 2.15, 0.03);
  const triW = new THREE.CylinderGeometry(0.32, 0.32, 0.02, 3); triW.rotateX(Math.PI / 2); triW.translate(0, 2.15, 0.06);
  return mergeGeometries([colored(post, ...D), colored(tri, ...Rd), colored(triW, ...W)]);
}

function cyl(r0, r1, h, y, col, seg = 10) { const g = new THREE.CylinderGeometry(r1, r0, h, seg); g.translate(0, y + h / 2, 0); return colored(g, ...col); }
function basketGeometry() {
  // bracket off the lamp column (local +z = towards the road) with a hanging flower basket
  const D = [0.16, 0.17, 0.18];
  const arm = new THREE.CylinderGeometry(0.025, 0.025, 0.6, 6); arm.rotateX(Math.PI / 2); arm.translate(0, 3.95, 0.3);
  const chain = new THREE.CylinderGeometry(0.01, 0.01, 0.45, 4); chain.translate(0, 3.72, 0.55);
  const bowl = new THREE.SphereGeometry(0.24, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); bowl.translate(0, 3.46, 0.55);
  return mergeGeometries([colored(arm, ...D), colored(chain, ...D), colored(bowl, 0.05, 0.045, 0.03), blossomMound({ rx: 0.34, ry: 0.27, rz: 0.34, n: 260, seed: 5, trail: 0.9, y: 3.46, z: 0.55 })]);
}
function beaconPoleGeometry() {
  const parts = [];
  for (let k = 0; k < 8; k++) parts.push(cyl(0.055, 0.055, 0.3, 0.1 + k * 0.3, k % 2 ? [0.9, 0.9, 0.88] : [0.03, 0.03, 0.03], 10));
  parts.push(cyl(0.09, 0.09, 0.1, 0, [0.03, 0.03, 0.03], 10));
  return mergeGeometries(parts);
}
function bollardGeometry() { return mergeGeometries([cyl(0.1, 0.1, 0.85, 0, [0.03, 0.03, 0.035], 10), cyl(0.11, 0.06, 0.1, 0.85, [0.03, 0.03, 0.035], 10), cyl(0.105, 0.105, 0.04, 0.65, [0.7, 0.6, 0.2], 10)]); }
function railGeometry() {
  const C = [0.08, 0.1, 0.09];
  return mergeGeometries([box(0.05, 1.0, 0.05, 0, 0.5, -1.0, C), box(0.05, 1.0, 0.05, 0, 0.5, 1.0, C), box(0.05, 1.0, 0.05, 0, 0.5, 0, C),
    box(0.05, 0.05, 2.05, 0, 1.0, 0, C), box(0.04, 0.04, 2.05, 0, 0.55, 0, C), box(0.03, 0.03, 2.05, 0, 0.15, 0, C)]);
}
function awningGeometry() {
  // unit width along local x (instance scale), slopes out along +z from the fascia
  const W = [1, 1, 1];
  // sloped canopy from 3.0 m at the wall to 2.55 m at 1.0 m projection, plus a scalloped valance
  const pos = [], N = 12;
  const tri = (a, b, c) => pos.push(...a, ...b, ...c);
  tri([-0.5, 3.0, 0], [0.5, 3.0, 0], [-0.5, 2.55, 1.0]); tri([0.5, 3.0, 0], [0.5, 2.55, 1.0], [-0.5, 2.55, 1.0]);
  for (let k = 0; k < N; k++) {
    const x0 = -0.5 + k / N, x1 = -0.5 + (k + 1) / N, xm = (x0 + x1) / 2;
    tri([x0, 2.55, 1.0], [x0, 2.43, 1.0], [xm, 2.36, 1.0]); tri([x0, 2.55, 1.0], [xm, 2.36, 1.0], [x1, 2.55, 1.0]); tri([x1, 2.55, 1.0], [xm, 2.36, 1.0], [x1, 2.43, 1.0]);
  }
  for (const sx of [-0.5, 0.5]) tri([sx, 3.0, 0], [sx, 2.55, 1.0], [sx, 2.45, 1.0]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  // stripes: alternate panel shading via vertex colour
  const n = pos.length / 3, c = new Float32Array(n * 3).fill(1);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
function shelterGeometry() {
  const R = [0.62, 0.05, 0.05], G = [0.12, 0.14, 0.15], S = [0.25, 0.25, 0.27];
  const parts = [box(3.4, 0.1, 1.6, 0, 2.45, 0, R), box(3.5, 0.18, 0.08, 0, 2.38, 0.8, R)];
  for (const x of [-1.65, 1.65]) for (const z of [-0.7, 0.7]) parts.push(box(0.07, 2.4, 0.07, x, 1.2, z, R));
  parts.push(box(3.3, 1.9, 0.02, 0, 1.25, -0.72, G), box(0.02, 1.9, 1.3, -1.65, 1.25, 0, G), box(1.6, 0.05, 0.35, 0.6, 0.48, -0.5, S), box(0.4, 2.2, 0.06, 1.62, 1.1, 0.75, [0.1, 0.1, 0.1]));
  return mergeGeometries(parts);
}
function clockGeometry() {
  // ornate bracket clock projecting from the wall (local +z = out of the wall), faces along the street
  const B = [0.04, 0.04, 0.045], Gd = [0.7, 0.55, 0.18], F = [0.92, 0.9, 0.84];
  const parts = [box(0.08, 0.08, 0.75, 0, 0.35, 0.37, B), box(0.06, 0.5, 0.06, 0, 0.1, 0.05, B), box(0.05, 0.05, 0.6, 0, 0.05, 0.3, B)];
  const body = new THREE.CylinderGeometry(0.36, 0.36, 0.16, 24); body.rotateZ(Math.PI / 2); body.translate(0, 0.35, 0.85); parts.push(colored(body, ...B));
  for (const s of [-1, 1]) {
    const face = new THREE.CylinderGeometry(0.3, 0.3, 0.01, 24); face.rotateZ(Math.PI / 2); face.translate(s * 0.085, 0.35, 0.85); parts.push(colored(face, ...F));
    const rim = new THREE.TorusGeometry(0.33, 0.025, 6, 24); rim.rotateY(Math.PI / 2); rim.translate(s * 0.085, 0.35, 0.85); parts.push(colored(rim, ...Gd));
    parts.push(box(0.012, 0.2, 0.025, s * 0.095, 0.43, 0.85, B), box(0.012, 0.025, 0.14, s * 0.095, 0.35, 0.91, B));
  }
  const fin = new THREE.SphereGeometry(0.06, 8, 6); fin.translate(0, 0.76, 0.85); parts.push(colored(fin, ...Gd));
  return mergeGeometries(parts);
}

// pieces of wall. aP says which part a corner belongs to: 0 the wall, 1 the stones on top
const part = (g, k) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); g.deleteAttribute('color'); g.computeVertexNormals(); g.setAttribute('aP', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)); return g; };
// a long stone with a weathered (sloping) top: half width, from height y0 to y1, along z
const copingStone = (hw, y0, y1, L) => { const s = new THREE.Shape(); const m = y0 + (y1 - y0) * 0.55; s.moveTo(-hw, y0); s.lineTo(hw, y0); s.lineTo(hw, m); s.lineTo(hw * 0.5, y1); s.lineTo(-hw * 0.5, y1); s.lineTo(-hw, m); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false }); g.translate(0, 0, -L / 2); return g; };
function gardenWallGeometry() {   // unit piece: scaled to its thickness, height and length
  const b = new THREE.BoxGeometry(1, 0.91, 1); b.translate(0, 0.455, 0);
  return mergeGeometries([part(b, 0), part(copingStone(0.63, 0.905, 1.0, 1), 1)]);
}
function gardenPierGeometry() {
  const b = new THREE.BoxGeometry(0.40, 0.9, 0.40); b.translate(0, 0.45, 0); const s = new THREE.BoxGeometry(0.50, 0.055, 0.50); s.translate(0, 0.925, 0);
  const c = new THREE.ConeGeometry(0.33, 0.10, 4); c.rotateY(Math.PI / 4); c.translate(0, 1.0, 0); return mergeGeometries([part(b, 0), part(s, 1), part(c, 1)]);
}
function coursedWallGeometry() {
  // 1 m section: dressed sandstone wall 0.75 m high, 0.32 thick, projecting coping (local z = along road)
  const body = new THREE.BoxGeometry(0.32, 0.8, 1.0); body.translate(0, 0.4, 0);
  return mergeGeometries([part(body, 0), part(copingStone(0.21, 0.80, 0.90, 1), 1)]);
}
function pillarGeometry() {
  const b = new THREE.BoxGeometry(0.5, 1.15, 0.5); b.translate(0, 0.575, 0);
  const cap = new THREE.ConeGeometry(0.4, 0.28, 4); cap.rotateY(Math.PI / 4); cap.translate(0, 1.29, 0);
  const slab = new THREE.BoxGeometry(0.58, 0.08, 0.58); slab.translate(0, 1.19, 0);
  return mergeGeometries([part(b, 0), part(slab, 1), part(cap, 1)]);
}
function railingGeometry() {
  const K = [0.025, 0.025, 0.028];
  const parts = [box(0.03, 0.03, 1.0, 0, 1.55, 0, K), box(0.03, 0.03, 1.0, 0, 1.0, 0, K)];
  for (let k = 0; k < 8; k++) { const zz = -0.44 + k * 0.125; parts.push(box(0.018, 0.72, 0.018, 0, 1.26, zz, K)); const sp = new THREE.ConeGeometry(0.025, 0.07, 4); sp.translate(0, 1.65, zz); parts.push(colored(sp, ...K)); }
  return mergeGeometries(parts);
}

function tallLampGeometry() {
  const D = [0.14, 0.15, 0.16], H = [0.9, 0.85, 0.7];
  const pole = new THREE.CylinderGeometry(0.07, 0.135, 10.8, 8); pole.translate(0, 4.6, 0);
  const arm = new THREE.CylinderGeometry(0.05, 0.05, 2.0, 6); arm.rotateX(Math.PI / 2 - 0.12); arm.translate(0, 10.05, 0.95);
  return mergeGeometries([colored(pole, ...D), colored(arm, ...D), box(0.28, 0.13, 0.75, 0, 10.1, 2.0, D), box(0.22, 0.02, 0.6, 0, 10.03, 2.0, H)]);
}
function poleGeometry() {
  const W = [0.092, 0.070, 0.050], K = [0.1, 0.1, 0.1];   // dark, weathered wood
  const p = new THREE.CylinderGeometry(0.11, 0.155, 9.3, 10); p.translate(0, 3.95, 0);
  const parts = [colored(p, ...W), box(1.5, 0.1, 0.1, 0, 8.05, 0, W)];
  for (const d of [-0.55, 0, 0.55]) parts.push(box(0.06, 0.1, 0.06, d, 8.15, 0, K));
  return mergeGeometries(parts);
}
function dirSignGeometry() {
  const G = [0.02, 0.2, 0.08], W = [0.9, 0.9, 0.9], Y = [0.9, 0.7, 0.1], P = [0.4, 0.4, 0.42];
  const parts = [box(0.08, 2.6, 0.08, -0.9, 1.3, 0, P), box(0.08, 2.6, 0.08, 0.9, 1.3, 0, P), box(2.3, 1.5, 0.03, 0, 2.55, 0.055, [0.30, 0.31, 0.32]), box(2.3, 1.5, 0.02, 0, 2.55, 0.08, G), box(2.2, 0.06, 0.04, 0, 3.05, 0.02, [0.36, 0.37, 0.38]), box(2.2, 0.06, 0.04, 0, 2.05, 0.02, [0.36, 0.37, 0.38]),
    box(2.1, 0.03, 0.06, 0, 3.22, 0.07, W), box(2.1, 0.03, 0.06, 0, 1.88, 0.07, W), box(0.08, 0.9, 0.06, 0, 2.5, 0.08, W), box(0.5, 0.08, 0.06, -0.25, 2.92, 0.08, W),
    box(0.55, 0.22, 0.06, 0.6, 2.2, 0.08, Y), box(0.7, 0.12, 0.06, -0.6, 2.25, 0.08, W), box(0.6, 0.12, 0.06, 0.5, 2.75, 0.08, W)];
  return mergeGeometries(parts);
}
function planterGeometry() {
  return mergeGeometries([box(0.9, 0.45, 0.45, 0, 0.22, 0, [0.075, 0.052, 0.034]), box(0.94, 0.05, 0.49, 0, 0.44, 0, [0.06, 0.042, 0.028]), blossomMound({ rx: 0.5, ry: 0.30, rz: 0.27, n: 300, seed: 9, trail: 0.4, y: 0.47 })]);
}

function bushGeometry() {
  // irregular cluster of three leafy lumps, smooth normals
  const lumps = [[0, 0.5, 0, 0.6], [0.45, 0.38, 0.2, 0.42], [-0.35, 0.36, -0.25, 0.45]];
  const gs = lumps.map(([x, y, z, r], k) => {
    const g = new THREE.IcosahedronGeometry(r, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = p.getX(i), b = p.getY(i), c = p.getZ(i);
      const n = 1 + 0.2 * Math.sin(a * 13.1 + k + b * 7.3) * Math.cos(c * 11.7 - b * 5.1) + 0.12 * Math.sin(a * 31.0 + c * 27.0 + b * 19.0) + 0.06 * Math.sin(a * 57.0 - c * 43.0);
      p.setXYZ(i, a * n + x, Math.max(-0.05, b * n * 0.85 + y), c * n + z);
    }
    // soft spherical normals (leafy volume, no facets)
    const nr = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3(p.getX(i) - x, (p.getY(i) - y) * 1.2, p.getZ(i) - z).normalize(); nr[i * 3] = v.x; nr[i * 3 + 1] = v.y; nr[i * 3 + 2] = v.z; }
    g.setAttribute('normal', new THREE.BufferAttribute(nr, 3));
    g.deleteAttribute('uv');
    return g;
  });
  return colored(mergeGeometries(gs), 1, 1, 1);
}
function pylonGeometry() {
  const G = [0.42, 0.44, 0.46];
  const parts = [];
  const H = 36, legAt = (h) => 3.6 * (1 - h / H) + 0.8 * (h / H);
  const beam = (a, b, r) => { const d = new THREE.Vector3().subVectors(b, a), l = d.length(); const c = new THREE.CylinderGeometry(r, r, l, 4); c.translate(0, l / 2, 0); c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); c.translate(a.x, a.y, a.z); parts.push(colored(c, ...G)); };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
  for (const [sx, sz] of corners) beam(V(sx * legAt(0), 0, sz * legAt(0)), V(sx * legAt(H), H, sz * legAt(H)), 0.12);
  for (let h = 0; h < H; h += 4.5) {
    const h2 = Math.min(H, h + 4.5);
    for (let k = 0; k < 4; k++) {
      const [ax, az] = corners[k], [bx, bz] = corners[(k + 1) % 4];
      beam(V(ax * legAt(h), h, az * legAt(h)), V(bx * legAt(h2), h2, bz * legAt(h2)), 0.05);
      beam(V(bx * legAt(h), h, bz * legAt(h)), V(ax * legAt(h2), h2, az * legAt(h2)), 0.05);
      beam(V(ax * legAt(h2), h2, az * legAt(h2)), V(bx * legAt(h2), h2, bz * legAt(h2)), 0.05);
    }
  }
  for (const y of [24, 30]) { beam(V(-7, y, 0), V(7, y, 0), 0.16); beam(V(-7, y, 0), V(-legAt(y + 3), y + 3, 0), 0.06); beam(V(7, y, 0), V(legAt(y + 3), y + 3, 0), 0.06);
    for (const x of [-6.5, 6.5]) beam(V(x, y - 1.2, 0), V(x, y, 0), 0.08); }
  beam(V(0, H, 0), V(0, H + 3, 0), 0.08);
  return mergeGeometries(parts);
}
function ossettGeometry() {
  const P = [0.35, 0.36, 0.38];
  const parts = [box(0.07, 1.6, 0.07, -0.65, 0.8, 0, P), box(0.07, 1.6, 0.07, 0.65, 0.8, 0, P)];
  const b = new THREE.BoxGeometry(1.7, 0.55, 0.04); b.translate(0, 1.35, 0.05);
  // UVs: only the +z face shows the name; other faces sample the white margin
  const uv = b.attributes.uv;
  for (let i = 0; i < uv.count; i++) if (i < 16 || i >= 20) uv.setXY(i, 0.02, 0.02);
  const parts2 = parts.map((g) => { const n = g.attributes.position.count; g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2).fill(0.01), 2)); return g; });
  for (const g of parts2) g.deleteAttribute('color');
  return mergeGeometries([...parts2, b.toNonIndexed()]);
}
function ossettTexture() {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 168;
  const g = cv.getContext('2d');
  g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, 512, 168);
  g.strokeStyle = '#111'; g.lineWidth = 10; g.strokeRect(14, 14, 484, 140);
  g.fillStyle = '#111'; g.font = 'bold 92px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('Ossett', 256, 90);
  g.fillStyle = '#555'; g.fillRect(0, 0, 18, 18);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// ------------------------------------------------------------------ main
export function createStreetLife(features, hf, lc, roadIdx, bIdx, routeIdx, giveWays, cfg, tc = null, shopUnits = [], pubFronts = [], qh = null, st = null, fleet = null, drives = [], yard = null) {
  const tmp = { seg: null, d: 0, t: 0, y: 0 };
  const rnd = mulberry32(99);
  const walls = [], hedges = [], lamps = [], signs = []; let parked = 0;
  const lampsTall = [], poles = [], dsigns = [], planters = [];
  const psigns = [], stoneWalls = [], pillars = [], railings = [], pubBoards = [];
  const baskets = [], beacons = [], bollards = [], rails = [], aboards = [], awnings = [];
  const push = (arr, x, y, z, yaw, sx, sy, sz, c) => arr.push(x, y, z, yaw, sx, sy, sz, c[0], c[1], c[2]);
  const routeClear = (x, z, m) => !routeIdx.query(x, z, m, null, tmp);
  // garden walls and hedges follow the slope of the ground; what a wall is made of travels in the colour (kind / 4, wall number)
  const wallTilt = [], hedgeTilt = [], piers = [], shrubs = [], shrubsF = [];
  const pier = (w, end) => push(piers, w.px + w.tx * end * 1.02, w.gy + w.rise * end - 0.2, w.pz + w.tz * end * 1.02, w.yaw, 1, w.h + 0.22, 1, [w.kind, w.id, 0]);

  for (const r of features.roads) {
    if (r.tu || !r._pave || r.br) continue;
    const hw = r._w / 2, pw = r._pave, lift = 0.06;
    for (const side of [-1, 1]) {
      // --- front garden boundaries: a wall of the stone or brick of the house, or a hedge; a pier at every gap; shrubs behind
      let run = null;   // the wall that is being laid: where it stands and what it is made of
      const close = () => { if (run) pier(run, 1); run = null; };
      if (!r._tc) walk(r.p, 2.0, (x, y, z, tx, tz, s) => {
        const nx = tz * side, nz = -tx * side; // side=+1 -> left of travel
        const o = hw + pw + 0.25;
        const px = x + nx * o, pz = z + nz * o;
        if (bIdx.find(px + nx * 0.6, pz + nz * 0.6)) return close(); // house fronts the pavement
        let b = null, bd = 0;
        for (const d of [3, 5.5, 8, 11]) { b = bIdx.find(px + nx * d, pz + nz * d); if (b) { bd = d; break; } }
        if (!b || b.landmarkModel || !(b.k === 'house' || b.k === 'terrace' || b.k === 'residential')) return close();
        if (roadIdx.query(px, pz, 1.0, (q) => q.ref !== r, tmp)) return close();
        if (isDriveway(s, side, hw)) return close(); // driveway gaps (match dropped kerbs in roads.js)
        const yaw = Math.atan2(tx, tz), ya = hf.sample(px - tx, pz - tz), yb = hf.sample(px + tx, pz + tz), gy = (ya + yb) / 2, rise = (yb - ya) / 2;
        const h1 = hash2(b.p[0][0], b.p[0][1]), h2 = hash2(b.p[0][1], b.p[0][0]);
        if ((b.c % 3) === 0) {
          close(); const hh = 0.95 + h1 * 0.35;
          push(hedges, px + nx * 0.15, gy - 0.1, pz + nz * 0.15, yaw, 0.65, hh, 2.08, [0.78 + h1 * 0.34, 0.86 + h2 * 0.26, 0.72 + h1 * 0.3]); hedgeTilt.push(rise);
        } else {
          const stone = b.c === 4 || b.c === 5 || b.c === 9 || h1 > 0.62, kind = stone ? 1 : b.c === 6 || b.c === 7 || b.c === 10 ? 3 : 2, w = { px, pz, gy, yaw, tx, tz, rise, kind: kind / 4 - 0.02, id: Math.floor(h2 * 199), h: 0.80 + h2 * 0.32 };
          push(walls, px, gy - 0.25, pz, yaw, 0.28, w.h, 2.04, [w.kind, w.id, 0]); wallTilt.push(rise);
          if (!run || run.id !== w.id) { close(); pier(w, -1); }
          run = w;
        }
        // shrubs between the wall and the house, never where they would lean on the pavement
        if (bd >= 3 && h2 < 0.7 && hash2(px * 1.3, pz * 1.7) < 0.34) {
          const f = hash2(pz, px), q = 0.95 + f * Math.max(0, bd - 2.6), sx = px + nx * q + tx * (f - 0.5), sz = pz + nz * q + tz * (f - 0.5), k = 0.65 + 0.75 * hash2(sx, sz), loose = hash2(sz, sx) < 0.55;
          if (!bIdx.find(sx, sz, 0.35) && !roadIdx.query(sx, sz, 0.7, null, tmp)) push(loose ? shrubsF : shrubs, sx, hf.sample(sx, sz) - 0.05, sz, f * 6.283, k, k * (0.75 + 0.45 * f), k, [0.80 + 0.45 * h1, 0.80 + 0.35 * f, 0.70 + 0.5 * h2]);
        }
      });
      close();
      // --- street lamps every ~30 m, alternating sides
      walk(r.p, r._storrs ? 38 : 30, (x, y, z, tx, tz, s) => {
        if (r._storrs ? side !== r._paveSide : (Math.round(s / 30) & 1) !== (side > 0 ? 1 : 0)) return;
        const vg = r._verge || 0;
        const nx = tz * side, nz = -tx * side, o = vg ? hw + vg * 0.5 : hw + pw - 0.45;
        const px = x + nx * o, pz = z + nz * o;
        if (bIdx.find(px, pz, 0.5) || roadIdx.query(px, pz, 0.3, (q) => q.ref !== r, tmp)) return;
        const tall = r.k === 'primary' || r.k === 'secondary' || r._storrs;
        push(tall ? lampsTall : lamps, px, vg ? hf.sample(px, pz) : y + lift + 0.12, pz, Math.atan2(-nx, -nz), 1, 1, 1, [1, 1, 1]);
        if (r._tc && r.n === 'High Street') push(baskets, px, y + lift + 0.12, pz, Math.atan2(-nx, -nz), 1, 1, 1, [1, 1, 1]);
      });
    }
  }
  // --- parked cars on residential streets (terraces mostly), clear of the riding line and junctions
  for (const r of features.roads) {
    if (r._storrs || r.tu || r.br || !(r.k === 'residential' || ((r.k === 'tertiary' || r.k === 'unclassified') && r._pave)) || r._w < 5) continue;
    const hw = r._w / 2;
    for (const side of [-1, 1]) {
      walk(r.p, 6.4, (x, y, z, tx, tz, s) => {
        const nx = tz * side, nz = -tx * side, o = hw - 1.05;
        const px = x + nx * o, pz = z + nz * o;
        let b = null;
        for (const d of [3, 6, 9, 12]) { b = bIdx.find(x + nx * (hw + d), z + nz * (hw + d), 1); if (b) break; }
        const p = !b ? 0.03 : b.k === 'terrace' ? 0.6 : b.k === 'house' ? 0.2 : 0.08;
        if (rnd() > p) return;
        if (!routeClear(px, pz, 2.5 + 1.0)) return;
        if (roadIdx.query(x, z, 13, (q) => q.ref !== r && q.ref._w >= 2.5, tmp)) return;                          // nobody parks in the bend of a junction
        const yaw = Math.atan2(tx * side, tz * side) + (rnd() - 0.5) * 0.04;
        const h = [-1.3, 1.3].map((e) => { const q = roadIdx.query(x + tx * e, z + tz * e, 1, (w) => w.ref === r, tmp); return q ? q.y : y; });          // it stands on the slope of the road
        if (fleet) { fleet.park(px, y + 0.06, pz, yaw, Math.atan((h[1] - h[0]) / 2.6) * side, rnd); parked++; }
      });
    }
  }
  // --- cars on the drives, most of them nose to the house
  if (fleet) for (const d of drives) {
    if (d.deep < 5.4 || rnd() > 0.42) continue; const k = Math.min(d.deep - 2.6, 3.0 + rnd() * 1.6), x = d.x + d.nx * k, z = d.z + d.nz * k, f = rnd() < 0.72 ? 1 : -1; if (!routeClear(x, z, 3.5)) continue;
    const a = hf.sample(x + d.nx * 1.3 * f, z + d.nz * 1.3 * f), b = hf.sample(x - d.nx * 1.3 * f, z - d.nz * 1.3 * f); fleet.park(x, (a + b) / 2 + 0.01, z, Math.atan2(d.nx * f, d.nz * f) + (rnd() - 0.5) * 0.06, Math.atan((a - b) / 2.6), rnd); parked++;
  }
  // --- cars in the yards between the shops, nose or tail to the street
  if (fleet && tc && yard) for (const r of tc.roads) for (const side of [-1, 1]) walk(r.p, 2.75, (x, y, z, tx, tz, s) => {
    const nx = tz * side, nz = -tx * side, o = r._w / 2 + (r._pave || 2) + 3.3, px = x + nx * o, pz = z + nz * o; if (hash2(Math.floor(s / 17) + side * 3, r.p[0][0]) < 0.35 || rnd() > 0.62 || !routeClear(px, pz, 3.6)) return;
    for (const [a, b] of [[0, 0], [2.5, 0], [-2.5, 0], [0, 1.1], [0, -1.1], [2.5, 1.1], [2.5, -1.1], [-2.5, 1.1], [-2.5, -1.1]]) { const qx = px + nx * a + tx * b, qz = pz + nz * a + tz * b; if (yard(qx, qz) < 0 || bIdx.find(qx, qz, 0.25) || roadIdx.query(qx, qz, 0.3, (q) => q.ref !== r && q.ref._w > 2, tmp)) return; }
    const f = rnd() < 0.6 ? 1 : -1, ya = hf.sample(px + nx * 1.3 * f, pz + nz * 1.3 * f), yb = hf.sample(px - nx * 1.3 * f, pz - nz * 1.3 * f); fleet.park(px, (ya + yb) / 2 + 0.01, pz, Math.atan2(nx * f, nz * f) + (rnd() - 0.5) * 0.05, Math.atan((ya - yb) / 2.6), rnd); parked++;
  });
  // --- give-way signs
  for (const g of giveWays) {
    const side = g.dir; // approach lane is on this side
    const o = g.hw + 0.5;
    const px = g.x + g.nx * side * o, pz = g.z + g.nz * side * o;
    if (bIdx.find(px, pz)) continue;
    // face approaching traffic: approach direction is along -dir*(tangent)
    const tx = -g.nz, tz = g.nx; // tangent from left normal
    const yaw = Math.atan2(tx * -side, tz * -side);
    signs.push(px, hf.sample(px, pz), pz, yaw, 1, 1, 1, 1, 1, 1);
  }

  // ---- town centre: crossings furniture, awnings, A-boards
  const pointAt = (p, u) => {
    let acc = 0;
    for (let i = 0; i + 1 < p.length; i++) {
      const a = p[i], b = p[i + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (acc + L >= u || i + 2 === p.length) { const t = Math.min(1, (u - acc) / L); return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, z: a[2] + (b[2] - a[2]) * t, tx: (b[0] - a[0]) / L, tz: (b[2] - a[2]) / L }; }
      acc += L;
    }
    return null;
  };
  let shelter = null, clock = null;
  if (tc) {
    for (const cr of tc.crossings) {
      const r = cr.road, hw = r._w / 2, pw = r._pave || 2;
      for (const side of [-1, 1]) for (const du of [-1.9, 1.9]) {
        const q = pointAt(r.p, cr.u + du); if (!q) continue;
        const nx = q.tz * side, nz = -q.tx * side;
        const px = q.x + nx * (hw + 0.45), pz = q.z + nz * (hw + 0.45);
        push(beacons, px, q.y + 0.18, pz, 0, 1, 1, 1, [1, 1, 1]);
        // bollards on the kerb either side of the crossing
        const qb = pointAt(r.p, cr.u + du * 1.6);
        if (qb) push(bollards, qb.x + nx * (hw + 0.35), qb.y + 0.18, qb.z + nz * (hw + 0.35), 0, 1, 1, 1, [1, 1, 1]);
        // guard railing on the approach
        for (let k = 0; k < 3; k++) {
          const qr = pointAt(r.p, cr.u + Math.sign(du) * (3.4 + k * 2.05)); if (!qr) continue;
          push(rails, qr.x + nx * (hw + 0.4), qr.y + 0.18, qr.z + nz * (hw + 0.4), Math.atan2(qr.tx, qr.tz), 1, 1, 1, [1, 1, 1]);
        }
      }
    }
    // shop awnings and A-boards
    for (const su of shopUnits) {
      const h = hash2(su.x * 0.37, su.z * 0.53), h2 = hash2(su.z, su.x);
      const yaw = Math.atan2(su.nx, su.nz); // local +z = outward
      const fq = roadIdx.query(su.x + su.nx * 2.5, su.z + su.nz * 2.5, 2, null, tmp);
      const groundY = Math.max(su.y, fq ? fq.y + 0.18 : su.y);
      su.groundY = groundY;
      if (h < 0.24) {
        const cols = [[0.03, 0.1, 0.06], [0.2, 0.03, 0.04], [0.03, 0.05, 0.16], [0.05, 0.05, 0.055]];
        push(awnings, su.x + su.nx * 0.03, groundY, su.z + su.nz * 0.03, yaw, Math.max(1.5, su.w - 1.0), 1, 1, cols[Math.floor(h2 * 4)]);
      } else if (h > 0.8) {
        // small projecting hanging sign on a bracket at first-floor level
        const sx = su.x + su.tx * su.w * 0.42, sz = su.z + su.tz * su.w * 0.42;
        push(psigns, sx, groundY, sz, yaw, 1, 1, 1, [(5 + psigns.length / 10 % 3) / 10, 0, 0]);
      }
      if (h2 < 0.30) {
        const ax = su.x + su.nx * 1.1 + su.tx * (h - 0.5) * su.w * 0.6, az = su.z + su.nz * 1.1 + su.tz * (h - 0.5) * su.w * 0.6;
        const q = roadIdx.query(ax, az, 0, null, tmp);
        push(aboards, ax, q ? q.y + 0.18 : hf.sample(ax, az), az, yaw + Math.PI / 2 + 0.5 * (h - 0.5), 1, 1, 1, [(aboards.length / 10 % 4) / 10, 0, 0]);
      }
    }
    // the pub: black sign board across the frontage + hanging baskets on wall brackets
    for (const pf of pubFronts) {
      const yaw = Math.atan2(pf.nx, pf.nz);
      const fq = roadIdx.query(pf.x + pf.nx * 2.5, pf.z + pf.nz * 2.5, 2, null, tmp);
      const gy = Math.max(pf.y, fq ? fq.y + 0.18 : pf.y);
      if (pf.qinn) {
        // hanging sign on a bracket + planters along the frontage
        push(psigns, pf.x + pf.tx * pf.w * 0.45, gy - 1.1, pf.z + pf.tz * pf.w * 0.45, yaw, 1, 1.25, 1.25, [0.4, 0, 0]);
        push(pubBoards, pf.x + pf.nx * 0.04, gy + 2.95, pf.z + pf.nz * 0.04, yaw, Math.min(pf.w * 0.6, 6.4), 1, 1, [0.8, 0, 0]);
        for (let k = -2; k <= 2; k++) push(planters, pf.x + pf.tx * k * 1.6 + pf.nx * 0.5, gy, pf.z + pf.tz * k * 1.6 + pf.nz * 0.5, yaw, 1, 1, 1, [1, 1, 1]);
        continue;
      }
      push(pubBoards, pf.x + pf.nx * 0.04, gy + 2.95, pf.z + pf.nz * 0.04, yaw, Math.min(pf.w * 0.7, 6.4), 1, 1, [0.9, 0, 0]);
      for (const f of [-0.42, 0.42]) push(baskets, pf.x + pf.tx * pf.w * f - pf.nx * 0.3, gy - 1.05, pf.z + pf.tz * pf.w * f - pf.nz * 0.3, yaw, 1, 1, 1, [1, 1, 1]);
    }
    // residential stretches of the centre streets: low dressed-sandstone boundary walls, gate pillars, some railings
    for (const r of tc.roads) {
      const hw = r._w / 2, pw = r._pave || 2;
      for (const side of [-1, 1]) {
        let run = 0, prevOk = false, runRail = false;
        walk(r.p, 1.0, (x, y, z, tx, tz, s) => {
          const nx = tz * side, nz = -tx * side, o = hw + pw + 0.2;
          const px = x + nx * o, pz = z + nz * o;
          let set = false;
          for (const d of [3, 5, 7, 10, 13, 16, 20]) { const b = bIdx.find(px + nx * d, pz + nz * d); if (b) { set = true; break; } }
          const ok = set && !bIdx.find(px + nx * 2.2, pz + nz * 2.2) && !bIdx.find(px, pz, 0.3) && !roadIdx.query(px, pz, 0.8, (q) => q.ref !== r, tmp)
            && hash2(Math.floor(s / 12) + side * 0.3, r.p[0][0]) > 0.06 && !(yard && yard(px + nx * 0.6, pz + nz * 0.6) >= 0);   // no garden walls beside the shops
          const gy = Math.max(hf.sample(px, pz), y + 0.18) - 0.05;
          const yaw = Math.atan2(tx, tz);
          if (ok) {
            if (!prevOk) { runRail = hash2(px * 0.1, pz * 0.1) < 0.4; push(pillars, px, gy, pz, yaw, 1, 1, 1, [1, 1, 1]); run = 0; }
            push(stoneWalls, px, gy, pz, yaw, 1, 1, 1.02, [1, 1, 1]);
            if (runRail) push(railings, px, gy, pz, yaw, 1, 1, 1, [1, 1, 1]);
            if (++run % 9 === 0) push(pillars, px, gy, pz, yaw, 1, 1, 1, [1, 1, 1]);
          } else if (prevOk) push(pillars, px - tx * 1.0, gy, pz - tz * 1.0, yaw, 1, 1, 1, [1, 1, 1]);
          prevOk = ok;
        });
      }
    }
    // bracket clock on a honey-stone building
    const stoneUnits = shopUnits.filter((u) => u.c === 9 && u.eave > 5.5);
    const cu = stoneUnits.length ? stoneUnits[Math.floor(stoneUnits.length / 2)] : shopUnits[0];
    if (cu) clock = { x: cu.x + cu.tx * cu.w * 0.45, y: cu.y + 4.7, z: cu.z + cu.tz * cu.w * 0.45, yaw: Math.atan2(cu.nx, cu.nz) };
    // red bus shelter on the mid High Street pavement, away from the crossing
    const cr2 = tc.crossings[1] || tc.crossings[0];
    if (cr2) {
      const r = cr2.road, q = pointAt(r.p, Math.max(8, cr2.u - 28));
      if (q) { const side = 1, nx = q.tz * side, nz = -q.tx * side, o = r._w / 2 + (r._pave || 2) - 0.75; shelter = { x: q.x + nx * o, y: q.y + 0.18, z: q.z + nz * o, yaw: Math.atan2(-nx, -nz) + Math.PI }; }
    }
  }

  // ---- Quarry Hill: telegraph poles + overhead wires, green direction signs
  const wirePos = [];
  const poleRoads = [...(qh ? qh.roads : []), ...(st ? st.roads : [])];
  {
    for (const r of poleRoads) {
      const hw = r._w / 2 + (r._pave || 0) + (r._verge || 0), side = r._storrs ? r._paveSide : -1;
      let prev = null;
      walk(r.p, r._storrs ? 45 : 38, (x, y, z, tx, tz) => {
        const nx = tz * side, nz = -tx * side, o = hw + (r._storrs ? 1.8 : 0.7);
        const px = x + nx * o, pz = z + nz * o;
        if (bIdx.find(px, pz, 0.6)) { prev = null; return; }
        const gy = hf.sample(px, pz);
        push(poles, px, gy, pz, Math.atan2(tx, tz), 1, 1, 1, [1, 1, 1]);
        const tops = [-0.55, 0, 0.55].map((d) => [px + nx * d, gy + 8.05, pz + nz * d]);
        if (prev) for (let k = 0; k < 3; k++) {
          const A = prev[k], Bq = tops[k], N = 8;
          for (let s = 0; s < N; s++) {
            const t0 = s / N, t1 = (s + 1) / N, sag = (t) => -1.1 * 4 * t * (1 - t);
            wirePos.push(A[0] + (Bq[0] - A[0]) * t0, A[1] + (Bq[1] - A[1]) * t0 + sag(t0), A[2] + (Bq[2] - A[2]) * t0,
              A[0] + (Bq[0] - A[0]) * t1, A[1] + (Bq[1] - A[1]) * t1 + sag(t1), A[2] + (Bq[2] - A[2]) * t1);
          }
        }
        prev = tops;
      });
      // direction sign ~30 m before each end that meets a primary road
      if (r._qh) for (const end of [0, 1]) {
        const pts = end ? [...r.p].reverse() : r.p;
        const q = roadIdx.query(pts[0][0], pts[0][2], 0.5, (s) => s.ref !== r && s.ref.k === 'primary' && !s.ref._qh, tmp);
        if (!q) continue;
        const pp = pointAt(pts, 30); if (!pp) continue;
        const nx = -pp.tz, nz = pp.tx; // approach lane is on the left of travel towards the end
        const o = hw + 0.6, px = pp.x + nx * o, pz = pp.z + nz * o;
        if (!bIdx.find(px, pz, 1)) dsigns.push(px, hf.sample(px, pz), pz, Math.atan2(-pp.tx, -pp.tz), 1, 1, 1, 1, 1, 1);
      }
    }
  }

  // ---- Storrs Hill Road: scrub on the far side, retaining wall + Ossett sign near the top, pylons in the fields
  const scrub = [], pylons = [], pylonWire = [];
  let ossett = null, slow = null;
  if (st && st.roads.length) {
    let top = null;
    for (const r of st.roads) {
      const hw = r._w / 2, side = -r._paveSide, dir = r._s1 > r._s0 ? 1 : -1;
      walk(r.p, 1.7, (x, y, z, tx, tz, s) => {
        const nx = tz * side, nz = -tx * side;
        for (let row = 0; row < 3; row++) {
          const h = hash2(x * 1.7 + row, z * 1.3 - row);
          if (row > 0 && h < 0.35) continue;
          const o = hw + 2.2 + row * 2.6 + h * 1.5;
          const px = x + nx * o + tx * (h - 0.5) * 1.5, pz = z + nz * o + tz * (h - 0.5) * 1.5;
          if (roadIdx.query(px, pz, 0.8, null, tmp) || bIdx.find(px, pz, 1)) continue;
          const sc = 1.3 + h * 1.6 + row * 0.6;
          push(scrub, px, hf.sample(px, pz) - 0.2, pz, h * 6.28, sc * (0.9 + h * 0.4), sc * (0.75 + hash2(z, x) * 0.6), sc, [0.85 + h * 0.3, 0.9 + hash2(x, z) * 0.25, 0.75 + h * 0.2]);
        }
      });
      // retaining wall near the top bend on the footway side, and the place-name sign on the scrub side
      walk(r.p, 1.0, (x, y, z, tx, tz, s) => {
        const rs = r._s0 + dir * s;
        if (rs > 2925 && rs < 2995) {
          const ps = r._paveSide, o = hw + r._pave + 0.35;
          const px = x + tz * ps * o, pz = z - tx * ps * o;
          push(stoneWalls, px, y - 0.1, pz, Math.atan2(tx, tz), 1, 2.1, 1.02, [1, 1, 1]);
        }
        if (!slow && rs > 2885 && rs < 2900) {
          const dx = tx * dir, dz = tz * dir, lx = tz * r._paveSide, lz = -tx * r._paveSide;
          slow = { cx: x + lx * hw * 0.5, cz: z + lz * hw * 0.5, dx, dz };
        }
        if (!ossett && rs > 2955 && rs < 2975) {
          const o = hw + 1.4, px = x + tz * side * o, pz = z - tx * side * o;
          ossett = { x: px, y: hf.sample(px, pz), z: pz, yaw: Math.atan2(-tx * dir, -tz * dir) };
        }
      });
      if (!top || Math.max(r._s0, r._s1) > top.s) top = { s: Math.max(r._s0, r._s1), r };
    }
    // pylon line crossing the fields roughly parallel to the climb, ~110 m out on the footway side
    const all = st.roads.slice().sort((a, b) => Math.min(a._s0, a._s1) - Math.min(b._s0, b._s1));
    const A0 = all[0].p[all[0]._s1 > all[0]._s0 ? 0 : all[0].p.length - 1], last = all[all.length - 1];
    const A1 = last.p[last._s1 > last._s0 ? last.p.length - 1 : 0];
    const dx = A1[0] - A0[0], dz = A1[2] - A0[2], L = Math.hypot(dx, dz);
    const ux = dx / L, uz = dz / L, side = all[0]._paveSide, nx = uz * side, nz = -ux * side;
    const tops = [];
    for (let k = -1; k <= Math.ceil(L / 320) + 1; k++) {
      const px = A0[0] + ux * k * 320 + nx * 115, pz = A0[2] + uz * k * 320 + nz * 115;
      if (bIdx.find(px, pz, 6)) continue;
      const gy = hf.sample(px, pz);
      push(pylons, px, gy, pz, Math.atan2(ux, uz) + Math.PI / 2, 1, 1, 1, [1, 1, 1]);
      tops.push([px, gy, pz]);
    }
    for (let k = 0; k + 1 < tops.length; k++) for (const arm of [-6.5, 6.5]) for (const hgt of [24, 30]) {
      const A = tops[k], Bq = tops[k + 1], N = 16;
      for (let q = 0; q < N; q++) {
        const t0 = q / N, t1 = (q + 1) / N, sag = (t) => -6 * 4 * t * (1 - t);
        const ax = (t) => [A[0] + (Bq[0] - A[0]) * t + nx * arm, A[1] + (Bq[1] - A[1]) * t + hgt - 1.2 + sag(t), A[2] + (Bq[2] - A[2]) * t + nz * arm];
        pylonWire.push(...ax(t0), ...ax(t1));
      }
    }
  }

  const group = new THREE.Group(); group.name = 'streetlife';
  const sets = [];
  const R = cfg.propRadius;
  // shared props material (vertex colours x instance colour)
  const propMat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1, envMapIntensity: 1.0 }), { key: 'props', fragmentPars: OCC_GLSL, fragment: OCC_FRAG });
  // walls of every kind, painted with photographed stone and brick (masonry.js). aP: 1 on the coping stones
  const boundaryMat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }), {
    key: 'gwall', uniforms: MASON,
    vertexPars: 'attribute float aP; varying vec4 vWk; varying vec3 vAx;', vertex: { begin_vertex: '$\n vWk = vec4(instanceColor.rg, aP, instanceMatrix[3].y); vAx = vec3(instanceMatrix[2].x, 0.0, instanceMatrix[2].z);' },
    fragmentPars: `${OCC_GLSL} uniform sampler2D uNoise; varying vec4 vWk; varying vec3 vAx; ${MASON_GLSL} vec2 gwS, gwX, gwY; float gwO;`,
    fragment: {
      ...OCC_FRAG,
      color_fragment: `$
        {
          vec3 w = vAerialWorld, N = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz), A = normalize(vAx), T = abs(N.y) > 0.6 ? A : normalize(vec3(N.z, 0.0, -N.x));
          vec2 p = vec2(dot(w.xz, T.xz), abs(N.y) > 0.6 ? dot(w.xz, vec2(-A.z, A.x)) : w.y); gwX = dFdx(p); gwY = dFdy(p);
          vec4 bg = texture2D(uNoise, vec2(p.x * 0.17, p.y * 0.21) + vWk.y * 0.071), bf = texture2D(uNoise, p / 1.3 + 0.2);
          int kind = vWk.x > 0.9 ? 1 : int(vWk.x * 4.0 + 0.5);
          diffuseColor.rgb = wallPaint(kind, vWk.z > 0.5, p, w.y - vWk.w - 0.2, vWk.x > 0.9 ? 7.0 : vWk.y, gwX, gwY, bg, bf, gwS, gwO);
        }`,
      normal_fragment_begin: `$
        { vec3 Nw = normalize((vec4(normal, 0.0) * viewMatrix).xyz); Nw = mTilt(Nw, dFdx(vAerialWorld), dFdy(vAerialWorld), gwX, gwY, gwS); normal = normalize((viewMatrix * vec4(Nw, 0.0)).xyz); }`,
      lights_fragment_end: '$\n reflectedLight.indirectDiffuse *= gwO; reflectedLight.indirectSpecular *= gwO;',
    },
  });
  const mk = (geo, mat, arr, max, rad, shadow, tilt = null) => {
    if (!arr.length) return;
    const s = new NearSet(geo, mat, new Float32Array(arr), max, rad, hf, shadow, tilt && new Float32Array(tilt));
    sets.push(s); group.add(s.mesh);
  };
  const lowF = cfg.tier === 'low' ? 0.5 : 1;
  const leafMat = leafMaterial('gleafH');
  mk(gardenWallGeometry(), boundaryMat, walls, 3000 * lowF, R * 0.7, true, wallTilt);
  mk(gardenPierGeometry(), boundaryMat, piers, 600 * lowF, R * 0.6, true);
  mk(clippedHedgeGeometry(cfg.tier), leafMat, hedges, 2000 * lowF, R * 0.7, true, hedgeTilt);
  mk(gardenShrubGeometry(cfg.tier, false), leafMat, shrubs, 500 * lowF, R * 0.5, true);
  mk(gardenShrubGeometry(cfg.tier, true), leafMat, shrubsF, 500 * lowF, R * 0.5, true);
  mk(lampGeometry(), propMat, lamps, 600 * lowF, R, true);
  mk(signGeometry(), propMat, signs, 200, R * 0.6, false);
  if (tc) {
    mk(basketGeometry(), propMat, baskets, 100, R * 0.6, false);
    mk(beaconPoleGeometry(), propMat, beacons, 16, R * 0.7, false) /* perf: tiny prop, no shadow pass */;
    const globeMat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffa21a, emissive: 0xff8a00, emissiveIntensity: 2.2, roughness: 0.3 }), { key: 'globe' });
    const globe = new THREE.SphereGeometry(0.17, 14, 10); globe.translate(0, 2.62, 0);
    mk(globe, globeMat, beacons, 16, R * 0.7, false);
    mk(bollardGeometry(), propMat, bollards, 40, R * 0.5, false) /* perf: tiny prop, no shadow pass */;
    mk(railGeometry(), propMat, rails, 60, R * 0.5, false) /* perf: no shadow pass */;
    const boardMat = boardMaterial();
    mk(pavementBoard(), boardMat, aboards, 60, R * 0.4, false) /* perf: tiny prop, no shadow pass */;
    mk(awningGeometry(), patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), { key: 'awning', fragmentPars: OCC_GLSL, fragment: OCC_FRAG }), awnings, 120, R * 0.6, true);
    mk(bracketSign(), boardMat, psigns, 80, R * 0.5, false) /* perf: tiny prop, no shadow pass */;
    mk(coursedWallGeometry(), boundaryMat, stoneWalls, 1500, R * 0.6, true);
    mk(pillarGeometry(), boundaryMat, pillars, 400, R * 0.6, true);
    mk(railingGeometry(), propMat, railings, 800, R * 0.4, false);
    mk(longBoard(), boardMat, pubBoards, 10, R * 0.6, false);
    mk(planterGeometry(), propMat, planters, 20, R * 0.4, false) /* perf: tiny prop, no shadow pass */;
  }
  mk(tallLampGeometry(), propMat, lampsTall, 400 * lowF, R * 1.1, true);
  mk(scrubGeometry(cfg.tier), leafMaterial('gleafS'), scrub, 1600 * lowF, R * 0.8, true);
  mk(pylonGeometry(), propMat, pylons, 12, 2500, true);
  if (pylonWire.length) {
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pylonWire, 3));
    const wl = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x2a2d31, transparent: true, opacity: 0.8 }));
    wl.name = 'pylonwires'; group.add(wl);
  }
  if (slow) {
    const rx = -slow.dz, rz = slow.dx; // right of travel
    const corner = (a, b) => { const x = slow.cx + rx * a + slow.dx * b, z = slow.cz + rz * a + slow.dz * b; const q = roadIdx.query(x, z, 0.5, null, tmp); return [x, (q ? q.y : hf.sample(x, z)) + 0.085, z]; };
    const P = [corner(-0.75, -2.4), corner(0.75, -2.4), corner(0.75, 2.4), corner(-0.75, 2.4)];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 2, 1, 0, 3, 2]); g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeVertexNormals();
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 512;
    const c2 = cv.getContext('2d'); c2.fillStyle = '#fff'; c2.font = 'bold 76px Arial, Helvetica, sans-serif'; c2.textAlign = 'center'; c2.textBaseline = 'middle';
    c2.save(); c2.translate(64, 256); c2.scale(0.95, 4.6); c2.fillText('SLOW', 0, 0); c2.restore();
    const tex = new THREE.CanvasTexture(cv); tex.anisotropy = 8;
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.3, roughness: 0.6, color: 0xe8e8e8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false }));
    m.receiveShadow = true; m.name = 'slow'; group.add(m);
  }
  if (ossett) {
    const m = new THREE.Mesh(ossettGeometry(), new THREE.MeshStandardMaterial({ map: ossettTexture(), roughness: 0.6 }));
    m.position.set(ossett.x, ossett.y, ossett.z); m.rotation.y = ossett.yaw; m.castShadow = true; group.add(m);
  }
  {
    // weathered wood: grey streaks down the grain, dark at the foot
    const poleMat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, envMapIntensity: 0.8 }), { key: 'polewood', fragmentPars: `${OCC_GLSL} uniform sampler2D uNoise;`, fragment: { ...OCC_FRAG,
      color_fragment: '$\n { vec3 w = vAerialWorld; vec4 g = texture2D(uNoise, vec2(w.x * 1.9 + w.z * 2.3, w.y * 0.045)), h = texture2D(uNoise, vec2(w.x * 0.7 - w.z * 0.9, w.y * 0.16)); diffuseColor.rgb *= 0.45 + 0.75 * g.a + 0.35 * g.g; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.125, 0.118, 0.104) * (0.5 + 0.8 * g.a), 0.45 * smoothstep(0.45, 0.75, h.g)); }' } });
    mk(poleGeometry(), poleMat, poles, 60, R * 1.2, true);
    mk(dirSignGeometry(), propMat, dsigns, 10, R, false) /* perf: tiny prop, no shadow pass */;
    if (wirePos.length) {
      const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wirePos, 3));
      const wl = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x15171a, transparent: true, opacity: 0.85 }));
      wl.name = 'wires'; group.add(wl);
    }
  }
  if (tc) {
    const one = (geo, o) => { if (!o) return; const m = new THREE.Mesh(geo, propMat); m.position.set(o.x, o.y, o.z); m.rotation.y = o.yaw; m.castShadow = true; m.receiveShadow = true; group.add(m); };
    one(shelterGeometry(), shelter);
    one(clockGeometry(), clock);
  }
  const counts = { walls: walls.length / 10, piers: piers.length / 10, hedges: hedges.length / 10, shrubs: (shrubs.length + shrubsF.length) / 10, stoneWalls: stoneWalls.length / 10, pillars: pillars.length / 10, tallLamps: lampsTall.length / 10, poles: poles.length / 10, wires: wirePos.length / 6, dsigns: dsigns.length / 10, planters: planters.length / 10, baskets: baskets.length / 10, beacons: beacons.length / 10, awnings: awnings.length / 10, aboards: aboards.length / 10, shelter: !!shelter, clock: !!clock, walls: walls.length / 10, hedges: hedges.length / 10, lamps: lamps.length / 10, cars: parked, signs: signs.length / 10 };
  let scale = 1;
  return {
    group, counts, hedgePts: hedges, // hedgePts: stride-10 instance list (testing / debugging hook)
    // what stands beside the roads, for the side camera (sidetrack.js): [instances, half length, half width, height], and single posts
    edges: { lines: [[walls, 1.02, 0.14, 1], [hedges, 1.04, 0.33, 1], [stoneWalls, 0.51, 0.20, 0.9], [scrub, 0.3, 0.9, 0.8]], dots: [lamps, lampsTall, poles, signs, dsigns, bollards, rails, aboards, planters] },
    setRadiusScale(k) { if (k !== scale) { for (const s of sets) s.radius = s.radius / scale * k; scale = k; for (const s of sets) s.last.set(1e9, 0, 0); } },
    update(cam) { for (const s of sets) s.update(cam); },
  };
}
