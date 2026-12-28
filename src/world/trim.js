import * as THREE from 'three';
import { patchMaterial, GRID_GLSL } from './shared.js';
import { MASON, MASON_GLSL, MAS } from './masonry.js';
import { Kinds } from '../render/parts.js';
import { TRIM_LITE } from './litehouse.js';

// Everything that sticks out of a house: sills, lintels with drops, door hoods, steps, gutters and pipes, chimney pots, shop
// fronts. Small shapes with their own colour, gathered into one mesh for each stretch of street and only drawn from close by.
// m: what it is made of (trimSurface below paints it): 0 painted wood, 1 stone, 2 plastic or iron, 3 clay, 4 lead, 5 brass, 6 tiles or slates, 7 smooth painted sheet (big pieces)
export const M_WOOD = 0, M_STONE = 1, M_IRON = 2, M_CLAY = 3, M_LEAD = 4, M_BRASS = 5, M_TILE = 6, M_SHEET = 7;

export class TrimBuf {
  constructor() { this.cap = 2048; this.n = 0; this.p = new Float32Array(this.cap * 3); this.q = new Int8Array(this.cap * 4); this.c = new Uint8Array(this.cap * 4); this.idx = []; this.kinds = new Kinds(1); this.far = false; }   // far: what is being built now is big enough for a shadow that one sees from 50 m off
  v(x, y, z, nx, ny, nz, c, m, ao = 1) {
    if (this.n >= this.cap) { this.cap *= 2; for (const k of ['p', 'q', 'c']) { const o = this[k], a = new o.constructor(this.cap * (k === 'p' ? 3 : 4)); a.set(o); this[k] = a; } }
    const i = this.n++; this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z; this.q[i * 4] = nx * 127; this.q[i * 4 + 1] = ny * 127; this.q[i * 4 + 2] = nz * 127; this.q[i * 4 + 3] = ao * 127;
    for (let k = 0; k < 3; k++) this.c[i * 4 + k] = Math.round(255 * Math.sqrt(Math.max(0, Math.min(1, c[k])))); this.c[i * 4 + 3] = m; return i;
  }
  // four corners of a flat piece (in order round it) that looks towards n
  quad(A, B, C, D, n, c, m, ao = 1) {
    const i = [A, B, C, D].map((q) => this.v(q[0], q[1], q[2], n[0], n[1], n[2], c, m, ao)); this.face(i, n);
  }
  face(i, n) {
    const P = this.p, a = i[0] * 3, b = i[1] * 3, c = i[2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const up = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] >= 0;
    for (let k = 1; k + 1 < i.length; k++) { if (k === 1) this.kinds.set(this.far ? 0 : 1, this.idx.length); if (up) this.idx.push(i[0], i[k], i[k + 1]); else this.idx.push(i[0], i[k + 1], i[k]); }
  }
  // a moulding: the outline pts (metres out of the wall, metres up) drawn along the line from A to B. o: which way is out.
  // ref: a point inside the outline (its middle when left away); ends: close the two ends; soft: round, not edged
  run(A, B, o, pts, c, m, { ref = null, ends = true, soft = false, open = false, ao = 1 } = {}) {
    const n = pts.length, was = this.far; if (Math.hypot(B[0] - A[0], B[2] - A[2]) > 0.5 && pts.some((q) => q[0] > 0.2)) this.far = true; let rx = 0, ry = 0; if (ref) [rx, ry] = ref; else for (const q of pts) { rx += q[0] / n; ry += q[1] / n; }
    const nor = (a, b) => { let x = b[1] - a[1], y = a[0] - b[0]; const l = Math.hypot(x, y) || 1; x /= l; y /= l; return ((a[0] + b[0]) / 2 - rx) * x + ((a[1] + b[1]) / 2 - ry) * y < 0 ? [-x, -y] : [x, y]; };
    const at = (E, q) => [E[0] + o[0] * q[0], E[1] + q[1], E[2] + o[1] * q[0]], N = n - (open ? 1 : 0), fn = []; for (let i = 0; i < N; i++) fn.push(nor(pts[i], pts[(i + 1) % n]));
    for (let i = 0; i < N; i++) {
      const a = pts[i], b = pts[(i + 1) % n]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4) continue; const f = fn[i], w = [o[0] * f[0], f[1], o[1] * f[0]];
      if (!soft) { this.quad(at(A, a), at(B, a), at(B, b), at(A, b), w, c, m, ao); continue; }
      const g = (j) => { const k = fn[(j + N) % N] || f, l = Math.hypot(f[0] + k[0], f[1] + k[1]) || 1; return [o[0] * (f[0] + k[0]) / l, (f[1] + k[1]) / l, o[1] * (f[0] + k[0]) / l]; }, na = open && i === 0 ? w : g(i - 1), nb = open && i === N - 1 ? w : g(i + 1), q = [[A, a, na], [B, a, na], [B, b, nb], [A, b, nb]];
      this.face(q.map(([E, r, k]) => { const s = at(E, r); return this.v(s[0], s[1], s[2], k[0], k[1], k[2], c, m, ao); }), w);
    }
    if (ends && !open) { const l = Math.hypot(B[0] - A[0], B[2] - A[2]) || 1, d = [(B[0] - A[0]) / l, 0, (B[2] - A[2]) / l]; for (const [E, s] of [[A, -1], [B, 1]]) { const k = [d[0] * s, 0, d[2] * s]; this.face(pts.map((q) => { const r = at(E, q); return this.v(r[0], r[1], r[2], k[0], k[1], k[2], c, m, ao); }), k); } }
    this.far = was;
  }
  // round things that stand upright: pots, pipes. pts: [radius, height]
  turn(x, y, z, pts, sides, c, m, { top = false, ao = 1 } = {}) {
    let last = null; this.kinds.set(1, this.idx.length);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[1] - a[1], a[0] - b[0]) || 1, nr = (b[1] - a[1]) / l, ny = (a[0] - b[0]) / l, ring = [];
      for (let k = 0; k <= sides; k++) { const t = k / sides * Math.PI * 2, s = Math.sin(t), q = Math.cos(t); ring.push(this.v(x + s * pts[i][0], y + pts[i][1], z + q * pts[i][0], s * nr, ny, q * nr, c, m, ao)); }
      if (last) for (let k = 0; k < sides; k++) this.idx.push(last[k], last[k + 1], ring[k + 1], last[k], ring[k + 1], ring[k]); last = ring;
    }
    if (top) { const q = pts[pts.length - 1], i = []; for (let k = 0; k < sides; k++) { const t = k / sides * Math.PI * 2; i.push(this.v(x + Math.sin(t) * q[0], y + q[1], z + Math.cos(t) * q[0], 0, 1, 0, c.map((k2) => k2 * 0.12), m)); } this.face(i, [0, 1, 0]); }
  }
  build() {
    if (!this.n) return null; const g = new THREE.BufferGeometry(), n = this.n;
    g.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.q.slice(0, n * 4), 4, true)); g.setAttribute('aN4', g.attributes.normal); g.setAttribute('aC', new THREE.BufferAttribute(this.c.slice(0, n * 4), 4, true));
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

// a wall seen from outside: u runs to the right, y up from `base`, o out of the wall
export class Wall {
  constructor(x, z, tx, tz, L, base) { this.x = x; this.z = z; this.tx = tx; this.tz = tz; this.nx = -tz; this.nz = tx; this.L = L; this.base = base; this.o = [this.nx, this.nz]; }
  at(u, y, o = 0) { return [this.x + this.tx * u + this.nx * o, this.base + y, this.z + this.tz * u + this.nz * o]; }
  // a moulding along the wall from u0 to u1 (outline: metres out, metres up from the base)
  run(J, u0, u1, pts, c, m, opt) { const b = this.at(u0, 0), e = this.at(u1, 0); J.run(b, e, this.o, pts, c, m, opt); }
  // a block. skip: faces to leave out (b: bottom, t: top, l, r: ends)
  box(J, u0, u1, y0, y1, o0, o1, c, m, skip = '', ao = 1) {
    const A = this.at(u0, y0, o1), B = this.at(u1, y0, o1), C = this.at(u1, y1, o1), D = this.at(u0, y1, o1), a = this.at(u0, y0, o0), b = this.at(u1, y0, o0), e = this.at(u1, y1, o0), d = this.at(u0, y1, o0);
    const was = J.far; if (o1 > 0.2 && u1 - u0 > 0.5) J.far = true;
    J.quad(A, B, C, D, [this.nx, 0, this.nz], c, m, ao); if (!skip.includes('t')) J.quad(D, C, e, d, [0, 1, 0], c, m, ao); if (!skip.includes('b')) J.quad(a, b, B, A, [0, -1, 0], c, m, ao * 0.7);
    if (!skip.includes('l')) J.quad(a, A, D, d, [-this.tx, 0, -this.tz], c, m, ao); if (!skip.includes('r')) J.quad(B, b, e, C, [this.tx, 0, this.tz], c, m, ao); J.far = was;
  }
  // a flat shape on the wall: outline [u, y] (any shape without holes that a fan from its first corner fills), from o0 to o1
  plate(J, pts, o0, o1, c, m, ao = 1) {
    J.face(pts.map((q) => { const p = this.at(q[0], q[1], o1); return J.v(p[0], p[1], p[2], this.nx, 0, this.nz, c, m, ao); }), [this.nx, 0, this.nz]);
    let s = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1]; } s = Math.sign(s) || 1;
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-4) continue; const k = s * (b[1] - a[1]) / l, h = -s * (b[0] - a[0]) / l; J.quad(this.at(a[0], a[1], o0), this.at(b[0], b[1], o0), this.at(b[0], b[1], o1), this.at(a[0], a[1], o1), [this.tx * k, h, this.tz * k], c, m, ao * (h < -0.5 ? 0.7 : 1)); }
  }
}

const TRIM_GLSL = /* glsl */`
${GRID_GLSL}
${MASON_GLSL}
uniform sampler2D uNoise; uniform float uWet; varying vec4 vC; varying float vAO; vec3 bAlb, bN; float bRough, bMetal, bAO, hbSun;
void trimSurface(vec3 w, vec3 N) {
  int m = int(vC.a * 255.0 + 0.5); vec3 c = vC.rgb * vC.rgb, qX = dFdx(w), qY = dFdy(w); float dist = distance(w, cameraPosition); hbSun = houseSun(w, N, 4.0); bN = N; bMetal = 0.0; bAO = vAO;
  vec3 r = abs(N.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), N)), up = abs(N.y) > 0.9 ? vec3(0.0, 0.0, 1.0) : cross(N, r); vec2 p = vec2(dot(w, r), dot(w, up)), gx = vec2(dot(qX, r), dot(qX, up)), gy = vec2(dot(qY, r), dot(qY, up)), sl = vec2(0.0); vec4 n = texture2D(uNoise, vec2(w.x + w.z * 0.7, w.y) / 1.1), b = texture2D(uNoise, vec2(w.x - w.z, w.y) / 5.3);
  if (m == 1) { vec4 d = mPhoto(${MAS.dash}, p * 0.8, 3.0, gx * 0.8, gy * 0.8, sl); c *= mix(vec3(1.0), d.rgb, 0.85) * (0.86 + 0.26 * b.g); c *= 1.0 - 0.34 * smoothstep(0.42, 0.72, n.g * 0.6 + b.r * 0.4); bRough = 0.88; sl *= 0.7; }
  else if (m == 0) { c *= 0.90 + 0.16 * n.g; c *= mix(vec3(1.0), vec3(0.70, 0.68, 0.60), 0.45 * smoothstep(0.55, 0.85, texture2D(uNoise, vec2((w.x + w.z) * 0.9, w.y * 0.12)).b)); bRough = 0.40 + 0.12 * n.b; }
  else if (m == 2) { c *= 0.9 + 0.3 * n.g; bRough = 0.34; }
  else if (m == 3) { c *= (0.72 + 0.5 * n.r) * (1.0 - 0.35 * smoothstep(0.45, 0.8, b.b)); bRough = 0.82; }
  else if (m == 4) { c *= 0.80 + 0.40 * n.g; bRough = 0.46; bMetal = 0.25; }
  else if (m == 5) { bRough = 0.30; bMetal = 0.9; }
  else if (m == 7) { c *= (0.90 + 0.12 * b.g) * (1.0 - 0.22 * smoothstep(0.5, 0.85, texture2D(uNoise, vec2((w.x + w.z) * 0.5, w.y * 0.05)).b)); bRough = 0.42; }
  else { vec4 d = mPhoto(c.r > c.b * 1.3 ? ${MAS.plain} : ${MAS.slate}, p, 5.0, gx, gy, sl); c *= d.rgb * (0.82 + 0.34 * b.g); bAO *= mix(0.6, 1.0, smoothstep(0.05, 0.5, d.a)); bRough = 0.78; }
  if (dot(sl, sl) > 1e-6) bN = normalize(N * sqrt(max(0.06, 1.0 - dot(sl, sl))) + r * sl.x + up * sl.y);
  if (uWet > 0.01) { float k = uWet * (0.3 + 0.7 * max(N.y, 0.0)); c *= 1.0 - (m == 1 || m == 3 || m == 6 ? 0.42 : 0.12) * k; bRough = mix(bRough, 0.2, k * 0.8); }
  bAlb = c;
}
`;
export function trimMaterial() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0, envMapIntensity: 1 }), sun = THREE.ShaderChunk.lights_fragment_begin.replace('getSunLightInfo( sunLight, directLight );', 'getSunLightInfo( sunLight, directLight ); directLight.color *= hbSun;');
  return patchMaterial(mat, {
    key: 'house-trim', lite: TRIM_LITE, uniforms: { ...MASON }, vertexPars: 'attribute vec4 aC; attribute vec4 aN4; varying vec4 vC; varying float vAO;', vertex: { begin_vertex: '$\n vC = aC; vAO = aN4.w;' }, fragmentPars: TRIM_GLSL,
    fragment: {
      map_fragment: 'vec3 tNw = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz); trimSurface(vAerialWorld, tNw); diffuseColor.rgb = bAlb;', roughnessmap_fragment: 'float roughnessFactor = bRough;', metalnessmap_fragment: 'float metalnessFactor = bMetal;',
      normal_fragment_begin: '$\n normal = normalize((viewMatrix * vec4(bN, 0.0)).xyz);', lights_fragment_begin: sun, aomap_fragment: 'reflectedLight.indirectDiffuse *= bAO; reflectedLight.indirectSpecular *= bAO;',
    },
  });
}
