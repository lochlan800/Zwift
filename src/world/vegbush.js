import { BUSH_LITE } from './litethings.js';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './heightfield.js';
import { patchMaterial, OCC_GLSL } from './shared.js';
import { foliageTexture } from './leaves.js';
import { MASON, MASON_GLSL } from './masonry.js';

// Small-scale versions of the tree crown builder: many alpha-tested leaf cards, on hedges and garden bushes round a body that
// is painted with the picture of a hedge (masonry.js). Used for Storrs Hill scrub, clipped garden hedges and garden shrubs.
// aB says what a corner belongs to: 0 leaf card, 1 body along a hedge, 2 flower, 3 body with its own place on the picture (uv in metres)
// Leaf pictures (see leaves.js): 0 oak, 1 beech (broad), 2 hawthorn (small leaves).
function cellUV(cell) { const c = [0, 8, 12][cell] + (cellUV.n = (cellUV.n || 0) + 1) % 2, x = (c % 4) / 4, y = Math.floor(c / 4) / 4, e = 0.002; return [x + e, y + e, x + 0.25 - e, y + 0.25 - e]; }
const OPAQUE_UV = [0.625, 0.875];   // the middle of the hedge picture: leaves all over

class Builder {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; this.kind = []; this.v = 0; }
  card(c, ax, ay, hs, cell, col, n) {
    const [u0, v0, u1, v1] = cellUV(cell);
    const base = this.v;
    const ci = [-1, 1, 1, -1], cj = [-1, -1, 1, 1];
    for (let q = 0; q < 4; q++) {
      const i = ci[q], j = cj[q];
      this.pos.push(c[0] + (ax[0] * i + ay[0] * j) * hs[0], c[1] + (ax[1] * i + ay[1] * j) * hs[1], c[2] + (ax[2] * i + ay[2] * j) * hs[2]);
      this.nor.push(n[0], n[1], n[2]);
      this.uv.push(u0 + (i * 0.5 + 0.5) * (u1 - u0), v0 + (j * 0.5 + 0.5) * (v1 - v0));
      this.col.push(col[0], col[1], col[2]); this.kind.push(0);
      this.v++;
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  at(p, n, u, kind, col = [1, 1, 1]) { this.pos.push(...p); this.nor.push(...n); this.uv.push(...u); this.col.push(...col); this.kind.push(kind); return this.v++; }
  tri(p, n, col) { this.pos.push(...p); this.nor.push(...n); this.uv.push(OPAQUE_UV[0], OPAQUE_UV[1]); this.col.push(...col); this.kind.push(0); this.idx.push(this.v++); }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aB', new THREE.Float32BufferAttribute(this.kind, 1));
    g.setIndex(this.idx);
    return g;
  }
}

const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function axes(nc, rnd) {
  const up = Math.abs(nc[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const a = norm(cross(nc, up)), b = cross(nc, a);
  const r = rnd() * 6.283, cs = Math.cos(r), sn = Math.sin(r);
  return [[a[0] * cs + b[0] * sn, a[1] * cs + b[1] * sn, a[2] * cs + b[2] * sn], [-a[0] * sn + b[0] * cs, -a[1] * sn + b[1] * cs, -a[2] * sn + b[2] * cs]];
}
function icoCore(B, cx, cy, cz, rx, ry, rz, rnd, col) {
  const ico = new THREE.IcosahedronGeometry(1, 0);
  const p = ico.attributes.position;
  const ph = rnd() * 6;
  for (let i = 0; i < p.count; i++) {
    const dx = p.getX(i), dy = p.getY(i), dz = p.getZ(i);
    const nz = 1 + 0.16 * Math.sin(dx * 7 + ph) * Math.cos(dz * 6 - dy * 4);
    const x = cx + dx * rx * nz, y = Math.max(0.0, cy + dy * ry * nz), z = cz + dz * rz * nz;
    const n = norm([dx, dy + 0.1, dz]);
    B.tri([x, y, z], n, col);
  }
  ico.dispose();
}

// ragged leafy bush with a couple of taller stems poking out (elder / hawthorn / bramble)
export function scrubGeometry(tier = 'high') {
  const rnd = mulberry32(7771);
  const B = new Builder();
  const lumps = [[0, 0.42, 0, 0.48, 0.4], [0.46, 0.34, 0.2, 0.36, 0.3], [-0.4, 0.36, -0.22, 0.38, 0.34], [0.05, 0.3, -0.5, 0.3, 0.26], [-0.12, 0.28, 0.5, 0.32, 0.27], [0.2, 0.95, -0.1, 0.3, 0.32]];
  for (const [x, y, z, r, ry] of lumps) icoCore(B, x, y, z, r * 0.24, ry * 0.24, r * 0.24, rnd, [0.02, 0.035, 0.012]); // small, deep shadow core: hidden by leaves
  // thin stems (visible between the leaves)
  for (const [x, y, z] of [[0.2, 0.95, -0.1], [0.0, 0.5, 0.0]]) {
    const top = [x, y, z];
    for (let k = 0; k < 5; k++) {
      const a = k / 5 * 6.283, w = 0.015;
      const b0 = [Math.cos(a) * w, 0, Math.sin(a) * w], b1 = [Math.cos(a + 1.2566) * w, 0, Math.sin(a + 1.2566) * w];
      B.tri([b0[0], 0, b0[2]], [b0[0], 0.2, b0[2]], [0.09, 0.06, 0.04]);
      B.tri([b1[0], 0, b1[2]], [b1[0], 0.2, b1[2]], [0.09, 0.06, 0.04]);
      B.tri([top[0], top[1], top[2]], [0, 1, 0], [0.07, 0.05, 0.035]);
    }
  }
  // leaf cards on the surface of every lump: ragged silhouette
  const nCards = tier === 'high' ? 300 : tier === 'medium' ? 200 : 110; // many small cards: big ones became smooth 'cactus pads' at the 3-4x instance scale
  for (let k = 0; k < nCards; k++) {
    const L = lumps[Math.floor(rnd() * lumps.length)];
    let d;
    do { d = [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]; } while (d[0] * d[0] + d[1] * d[1] + d[2] * d[2] > 1 || d[0] * d[0] + d[1] * d[1] + d[2] * d[2] < 0.05);
    d = norm(d);
    const inner = k < nCards * 0.45;                       // interior leaves: fill the volume with dark foliage instead of a solid core
    const f = inner ? 0.3 + rnd() * 0.45 : 0.78 + rnd() * 0.4;
    const c = [L[0] + d[0] * L[3] * f, Math.max(0.03, L[1] + (d[1] < 0 ? d[1] * 0.6 : d[1]) * L[4] * f), L[2] + d[2] * L[3] * f];
    const nrm = norm([d[0], d[1] + 0.25, d[2]]);
    const [ax, ay] = axes(rnd() < 0.8 ? nrm : norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), rnd);
    const hs = 0.04 + rnd() * 0.035;
    const lit = (inner ? 0.28 + 0.2 * rnd() : 0.55 + 0.45 * Math.min(1, Math.max(0, (c[1] + 0.1) / 1.0)) + (rnd() - 0.5) * 0.2);
    const col = [0.5 * lit, 0.56 * lit, 0.36 * lit];
    B.card(c, ax, ay, [hs, hs, hs], rnd() < 0.12 ? 1 : 2, col, nrm);
  }
  return B.geometry();
}

// twig cards that stand a little off a surface and break its outline. c, n: place and way out; S: scale of the instance; h: half size in metres
function twigs(B, rnd, c, n, S, h, shade) {
  const m = norm([n[0] + (rnd() - 0.5) * 1.5, n[1] + (rnd() - 0.5) * 1.0 + 0.1, n[2] + (rnd() - 0.5) * 1.5]), [ax, ay] = axes(m, rnd);
  B.card(c, ax, ay, [h / S[0], h / S[1], h / S[2]], rnd() < 0.85 ? 2 : 1, [0.62 * shade, 0.70 * shade, 0.42 * shade], n);
}

// clipped garden hedge, one piece of 2.08 m (instance scale 0.65, ~1.1, 2.08): shoulders rounded, faces a little uneven the way shears
// leave them, small shoots standing out. Pieces join without a step: the unevenness repeats from piece to piece
export function clippedHedgeGeometry(tier = 'high') {
  const rnd = mulberry32(991), B = new Builder(), S = [0.65, 1.1, 2.08], nz = tier === 'high' ? 10 : 6;
  const half = [[0.295, 0], [0.322, 0.34], [0.320, 0.70], [0.300, 0.955], [0.258, 1.05], [0.17, 1.092], [0, 1.10]], run = [0]; for (let i = 1; i < half.length; i++) run.push(run[i - 1] + Math.hypot(half[i][0] - half[i - 1][0], half[i][1] - half[i - 1][1]));
  const f = [0, 1, 2, 3].map(() => rnd() * 6.283), un = (z, r, s) => 0.020 * Math.sin(6.283 * z * 2 + r * 3.1 * s + f[0]) + 0.016 * Math.sin(6.283 * z * 3 - r * 6.0 + f[1] * s) + 0.012 * Math.sin(6.283 * z * 5 + r * 9.0 + f[2]) + 0.010 * Math.sin(6.283 * z * 7 - r * 13.0 * s + f[3]);
  const at = (i, z, s) => { const p = half[i], a = half[Math.max(0, i - 1)], b = half[Math.min(half.length - 1, i + 1)], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1, d = i === half.length - 1 ? un(z, run[i], 1) : un(z, run[i], s), e = i === 0 ? 0 : 1; return [s * (p[0] + ty / l * d * e), p[1] - tx / l * d * e, z * S[2]]; };
  for (const s of [-1, 1]) {
    const row = [];
    for (let j = 0; j <= nz; j++) { const z = j / nz - 0.5; row.push(half.map((_, i) => {
      const p = at(i, z, s), u = i > 0 ? at(i - 1, z, s) : p, v = i < half.length - 1 ? at(i + 1, z, s) : p, a = at(i, z - 0.02, s), b = at(i, z + 0.02, s), n = norm(cross([v[0] - u[0], v[1] - u[1], v[2] - u[2]], [b[0] - a[0], b[1] - a[1], b[2] - a[2]]));
      const o = n[0] * s + (i > 3 ? n[1] : 0) < 0 ? -1 : 1, m = i === half.length - 1 ? [0, 1, 0] : n.map((q) => q * o);
      return B.at([p[0] / S[0], p[1] / S[1], p[2] / S[2]], norm([m[0] * S[0], m[1] * S[1], m[2] * S[2]]), [0, run[i]], 1);
    })); }
    for (let j = 0; j < nz; j++) for (let i = 0; i + 1 < half.length; i++) { const a = row[j][i], b = row[j][i + 1], c = row[j + 1][i], d = row[j + 1][i + 1]; if (s > 0) B.idx.push(a, b, c, b, d, c); else B.idx.push(a, c, b, b, c, d); }
  }
  for (const e of [-1, 1]) {   // the two ends
    const ring = []; for (const s of [-1, 1]) for (let i = 0; i < half.length; i++) { const p = at(s < 0 ? i : half.length - 1 - i, e * 0.5, s); ring.push(B.at([p[0] / S[0], p[1] / S[1], e * 0.5], [0, 0, e], [p[0] + 0.7, p[1]], 3)); }
    const c = B.at([0, 0.5, e * 0.5], [0, 0, e], [0.7, 0.55], 3); for (let i = 0; i + 1 < ring.length; i++) if (e > 0) B.idx.push(c, ring[i + 1], ring[i]); else B.idx.push(c, ring[i], ring[i + 1]);
  }
  const N = tier === 'high' ? 110 : tier === 'medium' ? 60 : 24;
  for (let k = 0; k < N; k++) {
    const s = rnd() < 0.5 ? -1 : 1, q = rnd(), i = q < 0.30 ? 1 + rnd() * 2 : 2.6 + rnd() * 3.4, z = rnd() - 0.5, i0 = Math.min(half.length - 2, Math.floor(i)), t = i - i0, a = at(i0, z, s), b = at(i0 + 1, z, s), p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z * S[2]];
    const n = norm([s * (b[1] - a[1]) + 1e-4, Math.max(0.12, s * (a[0] - b[0])), 0]); twigs(B, rnd, [(p[0] + n[0] * 0.015) / S[0], (p[1] + n[1] * 0.02) / S[1], p[2] / S[2]], n, S, 0.055 + 0.035 * rnd(), 0.80 + 0.45 * rnd());
  }
  return B.geometry();
}

// garden shrub, about 1 m high and wide. loose: open and full of flowers, else dense and round (box, laurel)
export function gardenShrubGeometry(tier = 'high', loose = false) {
  const rnd = mulberry32(loose ? 4242 : 1717), B = new Builder(), nu = tier === 'high' ? 14 : 9, nv = tier === 'high' ? 7 : 5, R = loose ? 0.40 : 0.48, H = loose ? 0.74 : 0.96, f = [0, 1, 2, 3].map(() => rnd() * 6.283);
  const un = (a, v) => 1 + 0.09 * Math.sin(a * 2 + v * 3 + f[0]) + 0.07 * Math.sin(a * 3 - v * 4 + f[1]) + 0.05 * Math.sin(a * 5 + v * 7 + f[2]);
  const P = (a, v) => { const e = v * 1.5708, k = un(a, v), w = Math.max(0, Math.cos(e)) ** 0.62 * (0.80 + 0.20 * Math.min(1, v * 4)); return [Math.cos(a) * R * w * k, Math.sin(e) ** 0.9 * H * (0.93 + 0.07 * k), Math.sin(a) * R * w * k]; };
  const row = []; for (let j = 0; j <= nv; j++) { const v = j / nv; row.push(Array.from({ length: nu + 1 }, (_, i) => {
    const a = i / nu * 6.28319, p = P(a, v), x = P(a + 0.03, v), y = P(a, Math.min(1, v + 0.02)), z = P(a, Math.max(0, v - 0.02)); let n = norm(cross([y[0] - z[0], y[1] - z[1], y[2] - z[2]], [x[0] - p[0], x[1] - p[1], x[2] - p[2]])); if (j === nv || !(Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]) > 0.5)) n = [0, 1, 0];
    return B.at(p, n, [a * R * 1.05, v * 1.25], 3, loose ? [0.80, 0.86, 0.80] : [1, 1, 1]);
  })); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = row[j][i], b = row[j][i + 1], c = row[j + 1][i], d = row[j + 1][i + 1]; B.idx.push(a, c, b, b, c, d); }
  const N = Math.round((loose ? 170 : 90) * (tier === 'high' ? 1 : tier === 'medium' ? 0.6 : 0.3));
  for (let k = 0; k < N; k++) { const a = rnd() * 6.283, v = 0.06 + 0.9 * Math.pow(rnd(), 0.8), p = P(a, v), o = loose ? 1.02 + 0.30 * rnd() : 1.0 + 0.07 * rnd(), n = norm([p[0], p[1] - 0.3 * H, p[2]]); twigs(B, rnd, [p[0] * o, p[1] * (loose ? 1.0 + 0.22 * rnd() : 1.02), p[2] * o], n, [1, 1, 1], (loose ? 0.075 : 0.055) + 0.035 * rnd(), 0.8 + 0.45 * rnd()); }
  if (loose) for (let k = 0; k < (tier === 'high' ? 46 : 26); k++) {   // flowers: small five-sided cups turned outwards
    const a = rnd() * 6.283, v = 0.12 + 0.85 * rnd(), p = P(a, v), o = 1.10 + 0.22 * rnd(), n = norm([p[0], p[1] - 0.25 * H + 0.2, p[2]]), [ax, ay] = axes(norm([n[0] + rnd() - 0.5, n[1] + 0.4 * rnd(), n[2] + rnd() - 0.5]), rnd), r = 0.022 + 0.020 * rnd(), c = [p[0] * o, p[1] * (1.06 + 0.14 * rnd()), p[2] * o], sh = 0.75 + 0.4 * rnd(), q = [];
    const m = B.at([c[0] - n[0] * r * 0.35, c[1] - n[1] * r * 0.35, c[2] - n[2] * r * 0.35], n, [0, 0], 2, [0.62 * sh, 0.62 * sh, 0.62 * sh]);
    for (let i = 0; i <= 5; i++) { const b = i / 5 * 6.283, x = Math.cos(b) * r, y = Math.sin(b) * r; q.push(B.at([c[0] + ax[0] * x + ay[0] * y, c[1] + ax[1] * x + ay[1] * y, c[2] + ax[2] * x + ay[2] * y], n, [0, 0], 2, [sh, sh, sh])); if (i) B.idx.push(m, q[i - 1], q[i]); }
  }
  return B.geometry();
}

// what throws their shadow from more than some 45 m away: a clipped hedge is a block, a bush a few round lumps
export function plainShape(kind) {
  const bare = (g) => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); return mergeVertices(g); };
  if (kind === 'hedge') { const g = new THREE.BoxGeometry(0.97, 0.99, 1); g.translate(0, 0.495, 0); return bare(g); }
  const L = kind === 'shrub' ? [[0, 0.46, 0, 0.47, 0.46]] : [[0, 0.40, 0, 0.47, 0.38], [0.46, 0.33, 0.2, 0.35, 0.29], [-0.4, 0.35, -0.22, 0.37, 0.33], [0.02, 0.29, 0, 0.28, 0.25], [0.2, 0.93, -0.1, 0.27, 0.30]];
  return bare(mergeGeometries(L.map(([x, y, z, r, h], i) => { const g = new THREE.IcosahedronGeometry(1, 0); g.rotateY(i * 1.7); g.scale(i === 3 ? 0.20 : r, h, i === 3 ? 0.80 : r); g.translate(x, y, z); return g; }), false));
}

// what bodies and cards of hedges and bushes share with the hedges in the fields (walls.js): the hedge picture, light through the leaves
export const LEAF_GLSL = /* glsl */`
vec3 lfSun = vec3(0.0); vec2 lfSl = vec2(0.0), lfX, lfY; float lfOut = 1.0;
vec3 hedgeColour(vec2 p, vec3 w) {
  lfX = dFdx(p); lfY = dFdy(p); vec4 h = hedgePhoto(p, lfX, lfY, lfSl), n = texture2D(uNoise, w.xz / 3.7 + w.y * 0.11); lfOut = h.a;
  return vec3(0.052, 0.083, 0.021) * h.rgb * mix(vec3(0.76, 0.86, 0.80), vec3(1.26, 1.10, 0.96), n.g) * (0.86 + 0.30 * n.b);
}
// sun that comes through the leaves when you look towards it
vec3 leafGlow(vec3 alb, vec3 N, vec3 V) { float b = max(dot(-V, uSunDir), 0.0); return lfSun * alb * vec3(1.55, 1.30, 0.45) * 0.3183 * lfOut * (0.55 * b * b + 0.22 * max(-dot(N, uSunDir), 0.0)); }
`;
export const LEAF_SUN = THREE.ShaderChunk.lights_fragment_begin.replace(/(getSunShadow\([^;]*;\s*#endif)/, '$1\n lfSun += directLight.color;');

// alpha-tested leaf material (instanced; the instance colour tints leaves and body alike)
export function leafMaterial(key) {
  const mat = new THREE.MeshStandardMaterial({ map: foliageTexture(), alphaTest: 0.42, vertexColors: true, side: THREE.DoubleSide, roughness: 0.85, metalness: 0, envMapIntensity: 0.55 });
  patchMaterial(mat, {
    key, uniforms: MASON, lite: BUSH_LITE, vertexPars: 'attribute float aB; varying vec3 vHg;',
    // along a hedge the picture runs on from one piece to the next: metres along the line of the hedge
    vertex: { begin_vertex: `$
      vHg = vec3(uv, aB);
      #ifdef USE_INSTANCING
      if (aB > 0.5 && aB < 1.5) { vec2 ax = normalize(instanceMatrix[2].xz); vHg.x = dot((instanceMatrix * vec4(transformed, 1.0)).xz, ax); }
      if (aB > 2.5) vHg.x += fract(dot(instanceMatrix[3].xz, vec2(0.317, 0.713))) * 1.6;
      if (aB > 1.5 && aB < 2.5) vHg.x = fract(dot(instanceMatrix[3].xz, vec2(0.417, 0.913)));
      #endif` },
    fragmentPars: `${OCC_GLSL} uniform sampler2D uNoise; varying vec3 vHg; ${MASON_GLSL} ${LEAF_GLSL}`,
    fragment: {
      color_fragment: `$
      if (vHg.z > 1.5 && vHg.z < 2.5) { float h = vHg.x; diffuseColor = vec4((h < 0.28 ? vec3(0.62, 0.60, 0.55) : h < 0.52 ? vec3(0.52, 0.17, 0.25) : h < 0.68 ? vec3(0.36, 0.05, 0.05) : h < 0.84 ? vec3(0.24, 0.17, 0.42) : vec3(0.62, 0.42, 0.05)) * vColor.rgb, 1.0); }
      else if (vHg.z > 0.5) diffuseColor = vec4(hedgeColour(vHg.xy, vAerialWorld) * vColor.rgb, 1.0);`,
      normal_fragment_begin: `$
      normal = normalize(vNormal);   // cards and faces take the light of the bush they stand on, whichever side is seen
      { vec3 Nw = normalize((vec4(normal, 0.0) * viewMatrix).xyz); if (vHg.z > 0.5 && (vHg.z < 1.5 || vHg.z > 2.5)) { Nw = mTilt(Nw, dFdx(vAerialWorld), dFdy(vAerialWorld), lfX, lfY, lfSl * 0.8); normal = normalize((viewMatrix * vec4(Nw, 0.0)).xyz); } }`,
      lights_fragment_begin: LEAF_SUN,
      lights_fragment_end: `$
      reflectedLight.directDiffuse += leafGlow(diffuseColor.rgb, normalize((vec4(normal, 0.0) * viewMatrix).xyz), normalize(cameraPosition - vAerialWorld));
      { float o = mix(0.30, 1.0, smoothstep(0.10, 0.75, lfOut)); reflectedLight.indirectDiffuse *= o; reflectedLight.directDiffuse *= mix(0.55, 1.0, o); reflectedLight.indirectSpecular *= o * 0.6; }`,
      opaque_fragment: '$\n gl_FragColor.a = 0.4;   // marks leaves for the contact-shading pass (render/post.js)',
      // hard cut-outs (no screen-door veil): very close to the camera and on the camera-to-rider line
      alphatest_fragment: `$
      {
        vec3 cv = vAerialWorld - cameraPosition; float Lc = length(cv);
        vec3 cr = uRiderPos + vec3(0.0, 1.0, 0.0) - cameraPosition; float Lr = length(cr); vec3 dr = cr / max(Lr, 1e-3);
        float tq = dot(cv, dr);
        if (Lc < 1.6 || (tq > 0.0 && tq < Lr - 1.0 && length(cv - dr * tq) < 1.1)) discard;
      }`,
    },
  });
  return mat;
}
