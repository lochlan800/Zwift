import { WALLS_LITE } from './litethings.js';
import { inParts } from '../render/parts.js';
import * as THREE from 'three';
import { patchMaterial, GRID_GLSL, OCC_GLSL } from './shared.js';
import { splitByCell } from './heightfield.js';
import { Grow, takeIndex } from './grow.js';
import { leafMaterial, LEAF_GLSL, LEAF_SUN } from './vegbush.js';
import { MASON, MASON_GLSL } from './masonry.js';
import { roadInfo } from './roads.js';

// Hedges, dry-stone walls and fences as extruded profiles along polylines.
const SPEC = { hedge: { w: 1.0, h: 1.45, t: 0 }, wall: { w: 0.5, h: 1.15, t: 1 }, fence: { w: 0.08, h: 1.1, t: 2 },
  sandstone: { w: 0.46, h: 1.34, t: 3 }, oldfence: { w: 0.12, h: 1.12, t: 4 } };

// posts every 2.2 m and three rails; metres along and up
const FENCE = 'bool fenceGap(vec2 q) { return mod(q.x, 2.2) > 0.11 && abs(q.y - 0.36) > 0.05 && abs(q.y - 0.68) > 0.05 && abs(q.y - 1.0) > 0.05; }';

// 1D value noise for hedge silhouettes
function vn(x, seed) {
  const h = (k) => { let t = Math.imul((k | 0) ^ seed, 2654435761) >>> 0; t ^= t >>> 15; t = Math.imul(t, 2246822519) >>> 0; t ^= t >>> 13; return (t >>> 0) / 4294967296; };
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}

// resample polyline (x,y,z) at ~step metres
function resample(p, step) {
  const out = [p[0]];
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i], b = p[i + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const n = Math.max(1, Math.round(L / step));
    for (let k = 1; k <= n; k++) { const t = k / n; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
  }
  return out;
}

export async function createWalls(features, slicer, castShadow = true, roadIdx = null, tier = 'high') {
  const list = features.walls || [], bridges = features.roads.filter((r) => r.br && !r.tu && !r._own && roadInfo(r) && r.p.length > 1);
  if (!list.length && !bridges.length) return null;
  const pos = new Grow(), at = new Grow(), idx = new Grow(Uint32Array), around = new Grow();   // around: metres over the profile from the foot (from either side), for the pictures
  let v = 0;
  // leaf cards on hedge surfaces (medium/high): ragged leafy silhouette like the scrub
  const cpos = new Grow(), cnor = new Grow(), cuv = new Grow(), ccol = new Grow(), cidx = new Grow(Uint32Array);
  const dpos = new Grow(), dnor = new Grow(), duv = new Grow(), dcol = new Grow(), didx = new Grow(Uint32Array); // set B: extra density for the nearest ~60 m
  let cv = 0, dv = 0, ringN = 0, cardN = 0;
  const cardsPerRing = tier === 'low' ? 0 : tier === 'medium' ? 3 : 4;
  const cardRnd = (() => { let a = 12345; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })();
  const addCard = (cx, cy, cz, nx, ny, nz, tx, tz, hs, shade) => {
    // card plane: spanned by the hedge direction and the (outward-ish) surface tangent, randomly rolled
    const bx = ny * tz * 0 + (-nx * 0), by = 1, bz = 0; void bx; void by; void bz;
    let ux = tx, uy = 0, uz = tz;                       // along the hedge
    let vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux; // normal x u
    const l = Math.hypot(vx, vy, vz) || 1; vx /= l; vy /= l; vz /= l;
    const r = cardRnd() * 6.283, c = Math.cos(r), sn = Math.sin(r);
    const ax = ux * c + vx * sn, ay = uy * c + vy * sn, az = uz * c + vz * sn;
    const bx2 = -ux * sn + vx * c, by2 = -uy * sn + vy * c, bz2 = -uz * sn + vz * c;
    const cell = cardRnd() < 0.5 ? 12 : 13;                // hawthorn twigs (leaves.js)
    const u0 = (cell % 4) * 0.25 + 0.002, v0 = Math.floor(cell / 4) * 0.25 + 0.002, v1 = v0 + 0.246, u1 = u0 + 0.246;
    const ci = [-1, 1, 1, -1], cj = [-1, -1, 1, 1];
    const Bset = (cardN++ & 1) === 1;
    const P = Bset ? dpos : cpos, N = Bset ? dnor : cnor, UV = Bset ? duv : cuv, C = Bset ? dcol : ccol, I = Bset ? didx : cidx, base = Bset ? dv : cv;
    for (let q = 0; q < 4; q++) {
      const i = ci[q], j = cj[q];
      P.push(cx + (ax * i + bx2 * j) * hs, cy + (ay * i + by2 * j) * hs, cz + (az * i + bz2 * j) * hs);
      N.push(nx, ny, nz);
      UV.push(u0 + (i * 0.5 + 0.5) * (u1 - u0), v0 + (j * 0.5 + 0.5) * (v1 - v0));
      C.push(0.5 * shade, 0.56 * shade, 0.36 * shade);
    }
    I.push(base, base + 1, base + 2, base, base + 2, base + 3);
    if (Bset) dv += 4; else cv += 4;
  };
  const tmp = { seg: null, d: 0, t: 0, y: 0 };
  const vert = (x, y, z, u, hh, t, run, ar = 0) => { pos.push(x, y, z); at.push(u, hh, t, run); around.push(ar); return v++; };
  const overProfile = (q) => { const a = [0]; for (let i = 1; i < q.length; i++) a.push(a[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1])); return a.map((d) => Math.min(d, a[a.length - 1] - d)); };
  const hstep = tier === 'low' ? 1.6 : 1.1;
  let seedN = 1;
  // oriented box: centre line P0->P1, half-extent vectors U and V (perpendicular to it); every face gets its own vertices (hard edges)
  const box = (P0, P1, U, V, u0, u1, part, t, run) => {
    const c = [];
    for (const P of [P0, P1]) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) c.push([P[0] + U[0] * i + V[0] * j, P[1] + U[1] * i + V[1] * j, P[2] + U[2] * i + V[2] * j]);
    const quad = (a, b, cc, d, ua, ub) => {
      const q = [a, b, cc, d].map((k, n) => vert(c[k][0], c[k][1], c[k][2], (n === 0 || n === 3) ? ua : ub, part, t, run));
      idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    };
    quad(0, 4, 5, 1, u0, u1); quad(1, 5, 6, 2, u0, u1); quad(2, 6, 7, 3, u0, u1); quad(3, 7, 4, 0, u0, u1);
    quad(3, 2, 1, 0, u0, u0); quad(4, 5, 6, 7, u1, u1);
  };
  // old three-rail post-and-rail fence: leaning posts, a few sagging or missing rails
  const oldFence = (pts, seed, run) => {
    const p = resample(pts, 2.6);
    let L = 0, prevTop = null;
    for (let i = 0; i < p.length; i++) {
      if (i > 0) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)];
      let dx = b[0] - a[0], dz = b[2] - a[2]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const [x, y, z] = p[i];
      if (roadIdx && roadIdx.query(x, z, 0.15, null, tmp)) { prevTop = null; continue; }
      const r1 = vn(i * 1.7 + 0.3, seed), r2 = vn(i * 2.3 + 0.6, seed + 7), r3 = vn(i * 0.9 + 0.1, seed + 3);
      const lean = (r1 - 0.5) * 0.12 + (r3 > 0.85 ? (r3 - 0.85) * 0.9 : 0);          // radians, mostly sideways along the line
      const lx = dx * lean + dz * (r2 - 0.5) * 0.06, lz = dz * lean - dx * (r2 - 0.5) * 0.06;
      const H = 1.08 + (r2 - 0.5) * 0.12, hw = 0.06 + (r1 - 0.5) * 0.012;
      const top = [x + lx * H, y + H, z + lz * H];
      const nx = dz, nz = -dx;
      box([x, y - 0.35, z], top, [dx * hw, 0, dz * hw], [nx * hw, 0, nz * hw], L, L + 0.1, 1, 4, run);
      if (prevTop) {
        const q = prevTop, segL = Math.hypot(x - q.x, z - q.z);
        for (let k = 0; k < 3; k++) {
          const rr = vn(i * 3.1 + k * 7.7, seed + 11);
          if (rr > 0.93) continue;                                                    // rail long gone
          const f = 0.32 + k * 0.33, sag = rr > 0.86 ? (rr - 0.86) * 2.4 : 0;           // one end dropped off its nail
          const off = 0.085;
          const A = [q.x + q.lx * q.H * f + q.nx * off, q.y + q.H * f, q.z + q.lz * q.H * f + q.nz * off];
          const B2 = [x + lx * H * f + nx * off, y + H * f - sag, z + lz * H * f + nz * off];
          const ex = B2[0] - A[0], ez = B2[2] - A[2], el = Math.hypot(ex, ez) || 1;
          A[0] -= ex / el * 0.08; A[2] -= ez / el * 0.08; B2[0] += ex / el * 0.08; B2[2] += ez / el * 0.08;
          box(A, B2, [0, 0.045, 0], [nx * 0.019, 0, nz * 0.019], L - segL, L, 0, 4, run);
        }
      }
      prevTop = { x, y, z, lx, lz, H, nx, nz };
    }
  };
  for (const w of list) {
    const S = SPEC[w.k] || SPEC.fence;
    if (!w.p || w.p.length < 2) continue;
    if (S.t === 4) { const sd = (seedN++ * 7919) | 0; oldFence(w.p, sd, vn(sd * 0.37, 11)); await slicer.tick(); continue; }
    const isHedge = S.t === 0;
    const seed = (seedN++ * 7919) | 0;
    const run = vn(seed * 0.37, 11);
    const hBase = isHedge ? 1.3 + run * 0.6 : S.h;
    const p = resample(w.p, isHedge ? hstep : S.t === 1 ? 1.2 : 3);
    let L = 0, prev = null;
    // where it cannot stand: never on a carriageway or pavement; hedges get occasional gaps. How far each piece is from the nearest end or gap
    const free = [], open = []; { let q = 0, d = 0; for (let i = 0; i < p.length; i++) { const st = i ? Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]) : 0; q += st; let b = roadIdx && roadIdx.query(p[i][0], p[i][2], isHedge ? 0.6 : 0.1, null, tmp); if (isHedge && !b && p.length > 12 && vn(q / 2.2, seed + 5) > 0.9) b = true; free.push(!b); d = b || !i ? 0 : d + (free[i - 1] ? st : 0); open.push(d); } d = 0; for (let i = p.length - 1; i >= 0; i--) { const st = i + 1 < p.length ? Math.hypot(p[i][0] - p[i + 1][0], p[i][2] - p[i + 1][2]) : 0; d = !free[i] || i + 1 === p.length ? 0 : d + (free[i + 1] ? st : 0); open[i] = Math.min(open[i], d); } }
    for (let i = 0; i < p.length; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)];
      let dx = b[0] - a[0], dz = b[2] - a[2]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      if (i > 0) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
      if (!free[i]) { prev = null; continue; }
      const nx = dz, nz = -dx; // left
      const x = p[i][0], y = p[i][1], z = p[i][2];
      let ids, prof0 = null;
      if (isHedge) {
        const n1 = vn(L / 2.6, seed), n2 = vn(L / 0.8, seed + 1), n3 = vn(L / 6.0, seed + 2);
        let bump = Math.max(0, vn(L / 4.5, seed + 3) - 0.72) * 2.6; // hawthorn-like crowns
        const top = y + hBase * (0.82 + 0.3 * n3) + (n1 - 0.5) * 0.4 + (n2 - 0.5) * 0.24 + (vn(L / 0.37, seed + 9) - 0.5) * 0.12 + bump * 0.6;
        const hw = 0.42 + n1 * 0.17 + bump * 0.15 + (vn(L / 0.5, seed + 4) - 0.5) * 0.12, bl = 0.16 + n2 * 0.18;
        // at an end and beside a gap it is rounded off, all the way to the ground
        const e = open[i] < 2.2 ? Math.sqrt(1 - (1 - (open[i] + 0.09) / 2.29) ** 2) : 1, h = (top - y) * e, w = 0.25 + 0.75 * e;
        const prof = [[hw * 0.8 * w, -0.35, 0], [(hw + bl) * w, h * 0.45, 0.45], [(hw * 0.75 + bl * 0.5) * w, h * 0.85, 0.85], [0.05 * (n2 - 0.5), h, 1],
          [-(hw * 0.75 + bl * 0.4) * w, h * 0.86, 0.85], [-(hw + bl * 0.9) * w, h * 0.42, 0.45], [-hw * 0.8 * w, -0.35, 0]];
        prof0 = prof;
        const ar = overProfile(prof); ids = prof.map(([o, yy, rel], k) => vert(x + nx * o, y + yy, z + nz * o, L, rel, 0, run, ar[k]));
      } else if (S.t === 3) {
        // coursed sandstone with a rounded (half-round) coping that overhangs slightly; duplicated points give hard edges
        const hw = S.w / 2, cw = hw + 0.045, b = S.h - 0.16;
        const prof = [[hw, -0.4], [hw, b], [hw, b], [cw, b], [cw, b], [cw, b + 0.06], [cw * 0.62, S.h - 0.025], [0, S.h], [-cw * 0.62, S.h - 0.025], [-cw, b + 0.06], [-cw, b], [-cw, b], [-hw, b], [-hw, b], [-hw, -0.4]];
        const ar = overProfile(prof); ids = prof.map(([o, yy], k) => vert(x + nx * o, y + yy, z + nz * o, L, yy, 3, run, ar[k]));
      } else {
        // dry stone: leaning in a little, rough stones laid on edge along the top. Fence: a thin board
        const hw = S.w / 2, w = S.t === 1 ? [hw * 1.12, hw * 0.86, hw * 0.92, hw * 0.55] : [hw, hw, hw, hw * 0.6], b = S.h - (S.t === 1 ? 0.17 : 0.05);
        const prof = [[w[0], -0.4], [w[1], b], [w[1], b], [w[2], b + 0.02], [w[3], S.h + 0.03], [-w[3], S.h + 0.03], [-w[2], b + 0.02], [-w[1], b], [-w[1], b], [-w[0], -0.4]], ar = overProfile(prof), jag = S.t === 1 ? (vn(L / 0.9, seed) - 0.5) * 0.10 : 0;
        ids = prof.map(([o, yy], k) => vert(x + nx * o, y + yy + (yy > b ? jag : 0), z + nz * o, L, yy, S.t, run, ar[k]));
      }
      if (prev && prev.length === ids.length) for (let k = 0; k + 1 < ids.length; k++) { const a0 = prev[k], a1 = prev[k + 1], b0 = ids[k], b1 = ids[k + 1]; idx.push(a0, a1, b0, b0, a1, b1); }
      if (isHedge && (!prev || i + 1 === p.length || !free[i + 1])) for (let k = 1; k + 1 < ids.length; k++) idx.push(ids[0], ids[k], ids[k + 1]);
      if (isHedge && cardsPerRing && (ringN++ % 3) === 0) {
        const nOut = prof0.length;
        for (let k = 0; k < cardsPerRing; k++) {
          const f = cardRnd() * (nOut - 2) + 0.5, i0 = Math.min(nOut - 2, Math.floor(f)), t = f - i0;
          const A = prof0[i0], Bp = prof0[i0 + 1];
          const off = A[0] + (Bp[0] - A[0]) * t, yy = A[1] + (Bp[1] - A[1]) * t;
          if (yy < 0.15) continue;
          const side = off >= 0 ? 1 : -1, topness = Math.max(0, Math.min(1, (yy - 0.55 * (prof0[3][1])) / (0.45 * prof0[3][1] + 1e-3)));
          const nrm = [nx * side * (1 - topness) * 0.9, 0.35 + 0.65 * topness, nz * side * (1 - topness) * 0.9];
          const ln = Math.hypot(nrm[0], nrm[1], nrm[2]) || 1;
          const ob = 0.04 + cardRnd() * 0.1;
          addCard(x + nx * off + nrm[0] / ln * ob, y + yy + nrm[1] / ln * ob, z + nz * off + nrm[2] / ln * ob, nrm[0] / ln, nrm[1] / ln, nrm[2] / ln, dx, dz, 0.26 + cardRnd() * 0.16, 0.55 + 0.5 * cardRnd() * (0.5 + 0.5 * Math.min(1, yy / 1.2)));
        }
      }
      prev = ids;
    }
    await slicer.tick();
  }
  // the walls of bridges: dressed stone standing on both edges of the deck, down past its side; the coping starts 1.18 m up in the paint
  for (const r of bridges) {
    const lift = roadInfo(r).lift, ow = r._w / 2 + (r._pave || 0.3), p = resample(r.p, 3), run = vn(r.p[0][0] * 0.37, 11), H = 1.0, b = H - 0.16;
    for (const side of [-1, 1]) {
      let L = 0, prev = null;
      for (let i = 0; i < p.length; i++) {
        const a = p[Math.max(0, i - 1)], q = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(q[0] - a[0], q[2] - a[2]) || 1, nx = (q[2] - a[2]) / l, nz = -(q[0] - a[0]) / l, c = side * (ow - 0.15), y = p[i][1] + lift; if (i > 0) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]);
        const hw = 0.17, cw = 0.215, lo = (o) => (o * side > 0 ? -1.05 : -0.06), prof = [[hw, lo(1)], [hw, b], [hw, b], [cw, b], [cw, b], [cw, b + 0.07], [cw * 0.62, H - 0.02], [0, H], [-cw * 0.62, H - 0.02], [-cw, b + 0.07], [-cw, b], [-cw, b], [-hw, b], [-hw, b], [-hw, lo(-1)]];
        const ar = overProfile(prof), ids = prof.map(([o, yy], k) => vert(p[i][0] + nx * (c + o), y + yy, p[i][2] + nz * (c + o), L, yy + 0.34, 3, run, ar[k]));
        if (prev) for (let k = 0; k + 1 < ids.length; k++) idx.push(prev[k], prev[k + 1], ids[k], ids[k], prev[k + 1], ids[k + 1]);
        prev = ids;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos.take(), 3));
  g.setAttribute('aWl', new THREE.BufferAttribute(at.take(), 4)); g.setAttribute('aAr', new THREE.BufferAttribute(around.take(), 1));
  g.setIndex(new THREE.BufferAttribute(takeIndex(idx, v), 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide });
  patchMaterial(mat, {
    key: 'walls', uniforms: MASON, lite: { ...WALLS_LITE, pars: WALLS_LITE.pars(FENCE) },
    vertexPars: 'attribute vec4 aWl; attribute float aAr; varying vec4 vWl; varying float vAr;',
    vertex: { begin_vertex: '$\n vWl = aWl; vAr = aAr;' },
    fragmentPars: `${GRID_GLSL} ${OCC_GLSL} uniform sampler2D uNoise; ${MASON_GLSL} ${LEAF_GLSL} varying vec4 vWl; varying float vAr; float hbSun; float wBump, wAO; int wT; ${FENCE}
      vec3 lin3(vec3 c) { return pow(c, vec3(2.2)); }`,
    fragment: {
      map_fragment: `{
        vec4 n = texture2D(uNoise, vAerialWorld.xz / 1.3 + vAerialWorld.y * 0.4);
        int t = int(vWl.z + 0.5); wT = t;
        vec3 c;
        wBump = 0.0; wAO = 1.0;
        if (t == 0) {
          // field hedges: hawthorn, blackthorn, a little lighter and looser than a garden hedge, bare and dark at the foot
          c = hedgeColour(vec2(vWl.x, vAr) * 0.8, vAerialWorld) * mix(vec3(0.92, 0.94, 0.86), vec3(1.16, 1.08, 0.92), vWl.w);
          if (lfOut < 0.50 * smoothstep(0.72, 1.0, vWl.y)) discard;   // ragged along the top: gaps show the inside of the hedge
          float low = smoothstep(0.0, 0.45, vWl.y); c *= mix(0.42, 1.0, low); wAO = mix(0.5, 1.0, low);
        }
        else if (t == 1 || t == 3) {
          vec4 bg = texture2D(uNoise, vec2(vWl.x * 0.13, vAr * 0.21) + vWl.w * 7.0); lfX = dFdx(vec2(vWl.x, vAr)); lfY = dFdy(vec2(vWl.x, vAr));
          c = wallPaint(t == 1 ? 0 : 1, vWl.y > (t == 1 ? 0.99 : 1.175), vec2(vWl.x, vAr), vWl.y, floor(vWl.w * 61.0), lfX, lfY, bg, n, lfSl, wAO);
        }
        else if (t == 4) {
          // weathered, silvered timber: grain along the rail (vWl.x) or up the post (world y)
          float g = vWl.y > 0.5 ? vAerialWorld.y * 1.7 + vAerialWorld.x * 0.05 : vWl.x * 0.5;
          vec2 gu = vWl.y > 0.5 ? vec2(dot(vAerialWorld.xz, vec2(0.7, 0.7)) * 9.0, g) : vec2(g, vAerialWorld.y * 14.0);
          float grain = texture2D(uNoise, vec2(gu.x * 0.07, gu.y * 2.6)).r;
          float streak = smoothstep(0.35, 0.75, texture2D(uNoise, vec2(gu.x * 0.21, gu.y * 0.4)).g);
          vec3 wood = mix(vec3(0.50, 0.48, 0.43), vec3(0.34, 0.29, 0.22), streak);      // silver-grey to old brown
          wood = mix(wood, vec3(0.22, 0.24, 0.13), smoothstep(0.7, 0.95, n.r) * 0.6);      // lichen / algae
          c = lin3(wood) * (0.7 + 0.45 * grain) * (0.85 + 0.25 * vWl.w);
          wBump = grain * 0.8;
        }
        else {   // post and rail: only the wood of the board is drawn
          if (fenceGap(vWl.xy)) discard;
          float gr = texture2D(uNoise, vec2(vWl.x * 0.11, vWl.y * 3.1)).r; c = lin3(vec3(0.42, 0.38, 0.31)) * (0.62 + 0.5 * gr) * (0.85 + 0.3 * n.g); wBump = gr * 0.6;
        }
        diffuseColor.rgb = c;
        hbSun = bakedSun(vAerialWorld);
        if (ign(gl_FragCoord.xy) > occFade(vAerialWorld)) discard;
      }`,
      normal_fragment_begin: `$
        {
          vec3 Nw = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          if (wT == 0 || wT == 1 || wT == 3) Nw = mTilt(Nw, dFdx(vAerialWorld), dFdy(vAerialWorld), lfX, lfY, lfSl * (wT == 0 ? 0.8 : 1.0));
          else {
          vec3 dpdx = dFdx(vAerialWorld), dpdy = dFdy(vAerialWorld);
          float bx = dFdx(wBump), by = dFdy(wBump);
          vec3 r1 = cross(dpdy, Nw), r2 = cross(Nw, dpdx);
          float det = dot(dpdx, r1);
          float fade = 1.0 - smoothstep(10.0, 50.0, distance(vAerialWorld, cameraPosition));
          vec3 Nb = abs(det) * Nw - sign(det) * (bx * r1 + by * r2) * 0.06 * fade; if (dot(Nb, Nb) > 1e-24) Nw = normalize(Nb);
          }
          normal = normalize((viewMatrix * vec4(Nw, 0.0)).xyz);
        }`,
      lights_fragment_begin: LEAF_SUN.replace('getSunLightInfo( sunLight, directLight );', 'getSunLightInfo( sunLight, directLight ); directLight.color *= hbSun;'),
      lights_fragment_end: `$
      if (wT == 0) { reflectedLight.directDiffuse += leafGlow(diffuseColor.rgb, normalize((vec4(normal, 0.0) * viewMatrix).xyz), normalize(cameraPosition - vAerialWorld)); float o = mix(0.30, 1.0, smoothstep(0.10, 0.75, lfOut)); wAO *= o; reflectedLight.directDiffuse *= mix(0.55, 1.0, o); }
      reflectedLight.indirectDiffuse *= wAO; reflectedLight.indirectSpecular *= wAO;`,
    },
  });
  // the shadow of a fence has the same gaps
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  depth.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aWl; varying vec4 vWl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWl = aWl;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vWl; ${FENCE}`).replace('#include <map_fragment>', '#include <map_fragment>\nif (vWl.z > 1.5 && vWl.z < 2.5 && fenceGap(vWl.xy)) discard;');
  };
  const mesh = new THREE.Group();
  mesh.name = 'walls';
  for (const sg of splitByCell(g, 400)) {
    const m = new THREE.Mesh(sg, mat); m.customDepthMaterial = depth;
    m.castShadow = castShadow; m.receiveShadow = true; m.matrixAutoUpdate = false;
    mesh.add(inParts(m, { cell: 100 }));
  }
  g.dispose();
  // leaf-card chunks: set A (half the cards) out to ~150 m, set B (the other half) only inside ~60 m
  const lm = (cv || dv) ? leafMaterial('wleaf') : null;
  const mkCards = (pp, nn, uu, cc, ii, vn, tag) => {
    if (!vn) return;
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.BufferAttribute(pp.take(), 3));
    cg.setAttribute('normal', new THREE.BufferAttribute(nn.take(), 3));
    cg.setAttribute('uv', new THREE.BufferAttribute(uu.take(), 2));
    cg.setAttribute('color', new THREE.BufferAttribute(cc.take(), 3));
    cg.setIndex(new THREE.BufferAttribute(takeIndex(ii, vn), 1));
    for (const sg of splitByCell(cg, 200)) {
      const m = new THREE.Mesh(sg, lm);
      m.castShadow = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.userData.card = tag;
      mesh.add(m);
    }
    cg.dispose();
  };
  mkCards(cpos, cnor, cuv, ccol, cidx, cv, 'A');
  mkCards(dpos, dnor, duv, dcol, didx, dv, 'B');
  if (cv) console.info('hedge leaf cards', (cv + dv) / 4, 'rings', ringN);
  const distA = tier === 'high' ? 150 : 130, distB = 60;
  return { mesh, update(cam) {
    for (const m of mesh.children) {
      if (!m.userData.card) continue;
      const sph = m.geometry.boundingSphere;
      m.visible = Math.hypot(sph.center.x - cam.x, sph.center.z - cam.z) - sph.radius < (m.userData.card === 'A' ? distA : distB);
    }
  } };
}
