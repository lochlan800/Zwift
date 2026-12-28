import * as THREE from 'three';
import { patchMaterial, GRID_GLSL } from './shared.js';
import { SegmentIndex, splitByCell } from './heightfield.js';
import { stoneGeometry, stoneMaterial } from './water.js';

// =====================================================================================
// What a trail in the woods has in it and beside it: roots of the nearest trees that come up out of the earth and cross the trail,
// stones, stumps and mossy trunks that fell long ago. It is only to look at: roots stand two centimetres high at most where people
// ride, larger stones keep clear of the wheels, and trunks lie outside the tape.
// =====================================================================================
const lerp = (a, b, t) => a + (b - a) * t, sstep = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const rnd = (a, b = 0) => { const v = Math.sin(a * 12.9898 + b * 78.233 + 1.7) * 43758.5453; return v - Math.floor(v); };
const TIERS = { medium: { reach: 8, roots: 4, ring: 4, ds: 0.30, far: 46, stones: 500, sr: 20 }, high: { reach: 12, roots: 6, ring: 6, ds: 0.17, far: 80, stones: 1500, sr: 34 } };
const CELL = 10;

// the trees higher than min, found quickly: each(x, z, r, cb(tree, distance))
export function treeGrid(trees, min = 5) {
  const g = new Map(), key = (a, b) => (a + 8192) * 16384 + b + 8192;
  for (const t of trees) { if (t[3] <= min) continue; const k = key(Math.floor(t[0] / CELL), Math.floor(t[2] / CELL)), l = g.get(k); if (l) l.push(t); else g.set(k, [t]); }
  return (x, z, r, cb) => {
    for (let a = Math.floor((x - r) / CELL); a <= Math.floor((x + r) / CELL); a++) for (let b = Math.floor((z - r) / CELL); b <= Math.floor((z + r) / CELL); b++) { const l = g.get(key(a, b)); if (l) for (const t of l) { const d = Math.hypot(t[0] - x, t[2] - z); if (d < r) cb(t, d); } }
  };
}
// how wooded it is beside a path, point by point: 0 open ground .. 1 trees close by on both sides, or many on one
export function woodBeside(p, each) {
  const n = p.length, raw = new Float32Array(n), out = new Float32Array(n), dens = (x, z) => { let s = 0; each(x, z, 9, (t, d) => { const q = 1 - d * d / 81; s += q * q; }); return s; };
  for (let i = 0; i < n; i++) {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, nx = (b[2] - a[2]) / L, nz = -(b[0] - a[0]) / L, side = (g) => Math.max(dens(p[i][0] + nx * g * 6, p[i][2] + nz * g * 6), dens(p[i][0] + nx * g * 10, p[i][2] + nz * g * 10));
    raw[i] = sstep(0.26, 0.80, (side(1) + side(-1)) / 2);
  }
  for (let i = 0; i < n; i++) { let s = 0, w = 0; for (let j = i; j >= 0; j--) { const d = Math.hypot(p[j][0] - p[i][0], p[j][2] - p[i][2]); if (d > 7) break; const k = 1 - d / 8; s += raw[j] * k; w += k; } for (let j = i + 1; j < n; j++) { const d = Math.hypot(p[j][0] - p[i][0], p[j][2] - p[i][2]); if (d > 7) break; const k = 1 - d / 8; s += raw[j] * k; w += k; } out[i] = s / w; }
  return out;
}

// ------------------------------------------------------------------ shapes
class Shapes {
  constructor() { this.p = []; this.n = []; this.q = []; this.k = []; this.i = []; this.c = 0; }
  // u, v: metres along and around; k: height above the ground (tenths of a metre), how worn by feet and wheels, how mossy, 1 = a cut end
  vert(x, y, z, nx, ny, nz, u, v, up, worn, moss, cut) { this.p.push(x, y, z); const l = Math.hypot(nx, ny, nz) || 1; this.n.push(nx / l * 127, ny / l * 127, nz / l * 127, 0); this.q.push(u, v); this.k.push(Math.min(255, Math.max(0, up * 2550)), worn * 255, moss * 255, cut * 255); return this.c++; }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n), 4, true)); g.setAttribute('aQ', new THREE.Float32BufferAttribute(this.q, 2)); g.setAttribute('aK', new THREE.BufferAttribute(new Uint8Array(this.k), 4, true)); g.setIndex(this.i); return g; }
}
// a root that leaves the trunk at (x, z), heading a: it comes and goes, thins out and ends in the ground
function growRoot(B, { x, z, a, L, r0, up0, ground, lane, seed, ring, ds, moss, stop, bark = 0 }) {
  const f = (k) => rnd(seed, k) * 6.283, n = Math.max(3, Math.round(L / ds)); let prev = null;
  for (let i = 0; i <= n; i++) {
    const s = i / n * L, h = a + 0.42 * Math.sin(s * 1.25 + f(1)) - 0.42 * Math.sin(f(1)) + 0.16 * Math.sin(s * 3.1 + f(2)), fx = Math.sin(h), fz = Math.cos(h); if (i) { x += fx * L / n; z += fz * L / n; }
    if (stop && stop(x, z)) break; const g = ground(x, z), ln = lane(x, z), t = s / L, r = r0 * (0.52 * Math.exp(-s / 0.34) + 0.48 * Math.pow(1 - t, 0.75)) * (1 + 0.16 * Math.sin(s * 6.3 + f(3))) + 0.007;
    const dip = s < 0.7 ? 0 : sstep(0.15, 0.75, Math.sin(s * 1.9 + f(4)) * 0.6 + Math.sin(s * 0.83 + f(5)) * 0.4), end = sstep(0.80, 1, t); let y = g + r * 0.22 + up0 * Math.exp(-s / 0.30) - Math.max(dip, end) * (r * 1.7 + 0.012);
    if (ln < 1.25) y = Math.min(y, g + lerp(0.019, 0.05, sstep(0.75, 1.25, ln)) - r * 0.9);
    const row = [], top = y + r * 0.9 - g; for (let k = 0; k < ring; k++) { const th = lerp(-1.9, 1.9, k / (ring - 1)), sn = Math.sin(th), cs = Math.cos(th); row.push(B.vert(x + fz * sn * r * 1.12, y + cs * r * 0.9, z - fx * sn * r * 1.12, fz * sn / 1.12, cs / 0.9, -fx * sn / 1.12, s + f(6), th * r + bark * 8, y + cs * r * 0.9 - g, (1 - sstep(0.6, 1.9, ln)) * Math.max(0, cs), moss * (1 - 0.6 * t), 0)); }
    if (prev && (top > -0.004 || prev.top > -0.004)) for (let k = 0; k + 1 < ring; k++) { const o = prev.row[k], p = prev.row[k + 1], q = row[k], w = row[k + 1]; B.i.push(o, p, q, p, w, q); }
    prev = { row, top };
  }
}
// a round piece of wood between two points, thick r0 at one end and r1 at the other; cut: which ends show the rings of the wood
function growTrunk(B, { a, b, r0, r1, sides, seed, moss, ground, cut = [1, 1], flare = 0, bark = 0 }) {
  const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2], L = Math.hypot(ax, ay, az), tx = ax / L, ty = ay / L, tz = az / L, up = Math.abs(ty) > 0.9 ? [1, 0, 0] : [0, 1, 0]; let ux = up[1] * tz - up[2] * ty, uy = up[2] * tx - up[0] * tz, uz = up[0] * ty - up[1] * tx; const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
  const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux, n = Math.max(2, Math.round(L / 0.45)), rows = [], bend = (rnd(seed, 9) - 0.5) * 0.10 * L * (flare ? 0 : 1);
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = t * L, row = [], off = bend * 4 * t * (1 - t), cx = a[0] + ax * t + ux * off, cy = a[1] + ay * t + uy * off, cz = a[2] + az * t + uz * off, fl = 1 + flare * Math.exp(-s / 0.12);
    for (let k = 0; k <= sides; k++) { const th = k / sides * Math.PI * 2, c = Math.cos(th), d = Math.sin(th), r = lerp(r0, r1, t) * fl * (1 + 0.07 * Math.sin(th * 3 + seed + s * 0.7) + 0.05 * Math.sin(th * 5 + seed * 2.1 - s * 1.3)), nx = ux * c + vx * d, ny = uy * c + vy * d, nz = uz * c + vz * d, x = cx + nx * r, y = cy + ny * r, z = cz + nz * r; row.push(B.vert(x, y, z, nx, ny, nz, s, (th - 3.14) * r0 + bark * 8, Math.max(0.0, y - ground(x, z)), 0, moss, 0)); }
    if (i) { const p = rows[i - 1]; for (let k = 0; k < sides; k++) B.i.push(p[k], p[k + 1], row[k], p[k + 1], row[k + 1], row[k]); } rows.push(row);
  }
  for (const [e, sg] of [[0, -1], [n, 1]]) {
    if (!cut[e ? 1 : 0]) continue; const t = e / n, r = lerp(r0, r1, t) * (e ? 1 : 1 + flare), c = [a[0] + ax * t, a[1] + ay * t, a[2] + az * t], rag = (k) => 0.018 * Math.sin(k * 2.3 + seed * 3) * (flare ? 0.4 : 1), m = B.vert(c[0], c[1], c[2], tx * sg, ty * sg, tz * sg, 0, 0, 1, 0, moss * 0.4, 1), o = [];
    for (let k = 0; k <= sides; k++) { const j = rows[e][k] * 3, x = B.p[j], y = B.p[j + 1], z = B.p[j + 2], th = k / sides * Math.PI * 2, d = rag(k % sides) * sg; o.push(B.vert(x + tx * d, y + ty * d, z + tz * d, tx * sg, ty * sg, tz * sg, Math.cos(th) * r, Math.sin(th) * r, 1, 0, moss * 0.4, 1)); }
    for (let k = 0; k < sides; k++) sg > 0 ? B.i.push(m, o[k], o[k + 1]) : B.i.push(m, o[k + 1], o[k]);
  }
}

// ------------------------------------------------------------------ wood in the ground
function woodMaterial(bark) {
  return patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0, envMapIntensity: 0.7 }), {
    key: 'trailwood', uniforms: { uBark: { value: bark } }, vertexPars: 'attribute vec2 aQ; attribute vec4 aK; varying vec2 vQ; varying vec4 vK;', vertex: { begin_vertex: '$\n vQ = aQ; vK = aK;' },
    fragmentPars: 'precision highp sampler2DArray; uniform sampler2DArray uBark; uniform sampler2D uNoise; uniform float uWet; varying vec2 vQ; varying vec4 vK; float wB = 0.0, wGl = 0.0;\n' + GRID_GLSL + '\nfloat hbSun;',
    fragment: {
      color_fragment: `{ vec3 w = vAerialWorld; hbSun = bakedSun(w); vec4 a = texture2D(uNoise, w.xz / 1.7 + w.y * 0.4), b = texture2D(uNoise, w.xz / 0.29 + w.yy * 1.7); vec3 c;
        float up = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz).y;
        if (vK.w > 0.5) {   // a cut or broken end: rings, a split or two, gone grey
          float r = length(vQ), an = atan(vQ.y, vQ.x + 1e-5), ring = 0.5 + 0.5 * sin(r * 190.0 + 1.6 * sin(an * 3.0) + 2.4 * a.g), fine = 1.0 - smoothstep(0.004, 0.02, fwidth(r)); c = mix(vec3(0.175, 0.128, 0.080), vec3(0.262, 0.205, 0.138), mix(0.5, ring, fine)) * (0.62 + 0.62 * b.a);
          float split = smoothstep(0.030, 0.0, abs(sin(an * 1.5 + a.r * 2.0)) * r * 1.3) * smoothstep(0.02, 0.08, r); c *= 1.0 - 0.7 * split; c = mix(c, vec3(dot(c, vec3(0.33))) * vec3(0.92, 0.95, 0.96), 0.55); wB = ring * 0.25 * fine - split;
        } else {
          float ly = floor(vQ.y / 8.0 + 0.5); vec4 t = texture(uBark, vec3(vec2(vQ.y - ly * 8.0, vQ.x) / vec2(0.75, 0.95), ly)); c = t.rgb * mix(0.42, 1.0, smoothstep(0.05, 0.60, t.a)) * 0.86 * (0.72 + 0.5 * a.g); wB = t.a;
          float worn = vK.y * smoothstep(0.35, 0.65, b.g * 0.5 + 0.5 * a.b + 0.25); c = mix(c, vec3(0.215, 0.165, 0.112) * (0.70 + 0.55 * b.a) * mix(0.8, 1.1, t.a), worn * 0.85); wGl = worn;                               // rubbed bare and smooth
          c = mix(c, vec3(0.052, 0.040, 0.026) * (0.7 + 0.6 * b.a), (1.0 - smoothstep(0.02, 0.24, vK.x + (b.r - 0.5) * 0.16)) * 0.85);                                                                                   // earth up its sides
        }
        float moss = smoothstep(0.42, 0.74, vK.z * 0.72 + a.r * 0.42 + up * 0.22 + (b.g - 0.5) * 0.35 - vK.y * 0.7) * smoothstep(-0.25, 0.35, up); c = mix(c, vec3(0.050, 0.070, 0.017) * (0.55 + 0.95 * b.a), moss * 0.9); wB = mix(wB, b.a, moss * 0.8);
        c *= 1.0 - 0.36 * uWet; diffuseColor.rgb = c; }`,
      roughnessmap_fragment: 'float roughnessFactor = mix(mix(0.95, 0.62, wGl), 0.42, uWet * 0.8);',
      normal_fragment_begin: `$
 { vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1), k = 0.020 * (1.0 - smoothstep(6.0, 26.0, vViewPosition.z)); normal = normalize(abs(det) * normal - sign(det) * (dFdx(wB) * r1 + dFdy(wB) * r2) * k); }`,
      lights_fragment_begin: THREE.ShaderChunk.lights_fragment_begin.replace('getSunLightInfo( sunLight, directLight );', 'getSunLightInfo( sunLight, directLight ); directLight.color *= hbSun;'),
    },
  });
}

// land(x, z): the ground as it is drawn; side(x, z): how far left of the line the rider keeps; crowd(s): people stand there
export function createTrailside({ route, hf, lc, cfg, each, trees, roadIdx, bIdx, shore, bark, side, crowd, land, Near }) {
  const T = TIERS[cfg.tier], group = new THREE.Group(); group.name = 'trailside'; if (!T) return { group, list: [], update() {} };
  const P = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }, q = { seg: null, d: 0, t: 0, y: 0 }, q2 = { ...q }, line = new SegmentIndex(16), mid = new SegmentIndex(16), soft = (g) => g.ref.k === 'xc', firm = (g) => g.ref.k !== 'xc', pts = [];
  // the line the wheels take, and the middle of the trail
  for (let s = 0; s < route.length; s += 1) { route.at(s, P); const h = route.heading(s), o = side(P.x, P.z), e = roadIdx.query(P.x, P.z, 0.5, soft, q); pts.push({ s, x: P.x + Math.cos(h) * o, z: P.z - Math.sin(h) * o, cx: P.x, cz: P.z, y: route.groundY(s), h, xc: !!e, wood: e && e.seg.ref._wood ? lerp(e.seg.ref._wood[e.seg.i], e.seg.ref._wood[Math.min(e.seg.i + 1, e.seg.ref._wood.length - 1)], e.t) : 0, crowd: crowd(s) }); }
  for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1]; if (Math.hypot(b.x - a.x, b.z - a.z) > 4) continue; line.add(a.x, a.y, a.z, b.x, b.y, b.z, 13, i); mid.add(a.cx, a.y, a.cz, b.cx, b.y, b.cz, 9, i); }   // (as wide as they are ever asked about)
  const lane = (x, z) => { const e = line.query(x, z, 0, null, q); return e ? e.d : 99; }, far = (x, z) => { const e = mid.query(x, z, 0, null, q); return e ? e.d : 99; };
  const ground = (x, z) => { const g = land(x, z), e = roadIdx.query(x, z, 0, soft, q); return e ? Math.max(g, e.y + 0.034) : g; }, paved = (x, z) => roadIdx.query(x, z, 0.12, firm, q) !== null, wild = new Set([0, 1, 2, 6, 7, 8]);
  const cls = (x, z) => { const i = Math.round((x - hf.x0) / hf.res), j = Math.round((z - hf.z0) / hf.res); return i < 0 || j < 0 || i >= hf.cols || j >= hf.rows ? 5 : lc[j * hf.cols + i]; }, free = (x, z, r) => wild.has(cls(x, z)) && !roadIdx.query(x, z, r, firm, q) && !bIdx.near(x, z, r + 1.5) && !(shore && shore.idx.query(x, z, r + 0.5, null, q));
  const B = new Shapes(), stones = [], list = [], big = [], seen = new Set(); let nr = 0, nl = 0, nt = 0, ns = 0;
  // ---- roots: every tree close to the ride has some at its foot, and those beside a trail send a few across it
  for (let i = 0; i < pts.length; i += 6) trees.each(pts[i].x - T.reach - 4, pts[i].z - T.reach - 4, pts[i].x + T.reach + 4, pts[i].z + T.reach + 4, (tx, tz, th, tr, foot, bark) => {
    const t = [tx, 0, tz, th], key = Math.round(tx * 10) * 1e6 + Math.round(tz * 10); if (seen.has(key) || th < 6) return; const e = line.query(tx, tz, 0, null, q2); if (!e || e.d > T.reach) return; seen.add(key); const n = pts[e.seg.ref], D = e.d, R = foot, id = t[0] * 3.7 + t[2] * 1.3, to = Math.atan2(n.x - t[0], n.z - t[2]), m = T.roots + (rnd(id, 1) > 0.5 ? 1 : 0), a0 = rnd(id, 2) * 6.283; if (D < R + 0.4) return;
    for (let k = 0; k < m; k++) {
      const a = a0 + (k + (rnd(id, k + 3) - 0.5) * 0.6) / m * 6.283, off = Math.abs(Math.atan2(Math.sin(a - to), Math.cos(a - to))), long = n.xc && D < 8.5 && off < 0.95, L = long ? D + 0.6 + 2.6 * rnd(id, k + 13) : lerp(0.8, 2.2, rnd(id, k + 13)) * (0.55 + t[3] / 26);
      growRoot(B, { x: t[0] + Math.sin(a) * R * 0.74, z: t[2] + Math.cos(a) * R * 0.74, a, L, r0: R * lerp(0.22, 0.36, rnd(id, k + 23)), up0: R * 0.20, bark, ground, lane, seed: id + k * 7.1, ring: T.ring, ds: long ? T.ds : T.ds * 1.15, moss: 0.35 + 0.65 * rnd(id, k + 33), stop: paved }); nr++;
    }
  });
  // ---- stones, stumps, fallen trunks
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], rx = Math.cos(p.h), rz = -Math.sin(p.h), put = (v, size, flat, sink, k) => {
      const x = p.x + rx * v + (rnd(i, k + 1) - 0.5) * Math.sin(p.h), z = p.z + rz * v + (rnd(i, k + 2) - 0.5) * Math.cos(p.h); if (paved(x, z) && size > 0.05) return false; const l = lane(x, z); if (l < 0.24 + size * 2.5) return false; if (size > 0.13 && (far(x, z) < 3.5 || !free(x, z, 0.5))) return false; const y = paved(x, z) ? null : ground(x, z); if (y === null) return false;
      stones.push(x, y + size * flat * sink, z, rnd(i, k + 3) * 6.283, size * lerp(0.8, 1.35, rnd(i, k + 4)), size * flat, size * lerp(0.75, 1.2, rnd(i, k + 5)), 0.35 + 0.6 * rnd(i, k + 6), size > 0.13 ? 0.45 + 0.55 * rnd(i, k + 7) : 0.3 * rnd(i, k + 7), y - 50); if (size > 0.24) list.push({ x, y, z, r: size * 1.2, h: size }); ns++; return true;
    };
    if (p.xc) {
      const rough = lerp(0.10, 1, p.wood), sg = (k) => (rnd(i, k) < 0.5 ? -1 : 1);
      for (let k = 0; k < 7; k++) if (rnd(i, 40 + k) < 0.70 * rough) put(sg(50 + k) * lerp(0.28, 1.9, rnd(i, 60 + k)), lerp(0.012, 0.034, rnd(i, 70 + k) ** 2), 0.7, 0.1, 80 + k * 9);
      for (let k = 0; k < 2; k++) if (rnd(i, 140 + k) < 0.34 * rough) put(sg(150 + k) * lerp(0.75, 2.5, rnd(i, 160 + k)), lerp(0.040, 0.10, rnd(i, 170 + k) ** 1.6), 0.55, -0.15, 180 + k * 9);
      if (!p.crowd && rnd(i, 200) < 0.05 + 0.10 * p.wood) put(sg(201) * lerp(3.7, 7.5, rnd(i, 202)), lerp(0.14, 0.42, rnd(i, 203) ** 2), 0.62, -0.05, 210);
    }
    if (p.crowd) continue;
    let near = 0; each(p.x, p.z, 11, () => { near++; }); if (near < 3) continue;   // these lie where trees stand
    if (rnd(i, 300) < 0.05) for (let tr = 0; tr < 5; tr++) {
      const v = (rnd(i, 301 + tr * 0.13) < 0.5 ? -1 : 1) * lerp(4.4, 10, rnd(i, 302 + tr * 0.17)), L = lerp(2.0, 6.0, rnd(i, 303 + tr * 0.11)), r = lerp(0.12, 0.30, rnd(i, 304)), a = p.h + (rnd(i, 305 + tr * 0.19) - 0.5) * 1.7, x = p.x + rx * v, z = p.z + rz * v, A = [x - Math.sin(a) * L / 2, 0, z - Math.cos(a) * L / 2], E = [x + Math.sin(a) * L / 2, 0, z + Math.cos(a) * L / 2]; let ok = true;
      for (let t = 0; t <= 1.001 && ok; t += 0.125) { const u = A[0] + (E[0] - A[0]) * t, w = A[2] + (E[2] - A[2]) * t; if (far(u, w) < 3.8 + r || !free(u, w, r + 0.3)) ok = false; each(u, w, 1.4, (tr, d) => { if (d < 0.022 * tr[3] + r + 0.1) ok = false; }); }
      if (ok && !big.some((o) => Math.hypot(o[0] - x, o[1] - z) < 14)) {
        big.push([x, z]);
        A[1] = ground(A[0], A[2]) + r * 0.62; E[1] = ground(E[0], E[2]) + r * 0.5; const seed = x * 1.7 + z, moss = 0.55 + 0.45 * rnd(i, 306); growTrunk(B, { a: A, b: E, r0: r, r1: r * 0.68, sides: cfg.tier === 'high' ? 12 : 8, seed, moss, ground, bark: [0, 1, 3, 4, 2][Math.floor(rnd(i, 307) * 5)] }); nl++;
        for (let k = 0; k < 3; k++) { const t = 0.35 + 0.55 * rnd(i, 310 + k), c = [lerp(A[0], E[0], t), lerp(A[1], E[1], t), lerp(A[2], E[2], t)], w = a + (rnd(i, 320 + k) < 0.5 ? -1 : 1) * (0.7 + 0.5 * rnd(i, 330 + k)), l = r + 0.12 + 0.5 * rnd(i, 340 + k) ** 2; growTrunk(B, { a: c, b: [c[0] + Math.sin(w) * l, c[1] + 0.25 * l, c[2] + Math.cos(w) * l], r0: r * 0.24, r1: r * 0.13, sides: 6, seed: seed + k, moss: moss * 0.7, ground, cut: [0, 1] }); }
        for (let t = 0; t <= 1; t += 0.2) list.push({ x: lerp(A[0], E[0], t), y: A[1], z: lerp(A[2], E[2], t), r: 0.5, h: r * 2 });
        break;
      }
    } else if (rnd(i, 400) < 0.03) for (let tr = 0; tr < 4; tr++) {
      const v = (rnd(i, 401 + tr * 0.13) < 0.5 ? -1 : 1) * lerp(3.9, 8, rnd(i, 402 + tr * 0.17)), x = p.x + rx * v, z = p.z + rz * v, r = lerp(0.16, 0.36, rnd(i, 403)), h = lerp(0.16, 0.46, rnd(i, 404)); let ok = far(x, z) > 3.7 && free(x, z, 0.7); each(x, z, 1.8, () => { ok = false; });
      if (ok && !big.some((o) => Math.hypot(o[0] - x, o[1] - z) < 9)) {
        big.push([x, z]);
        const y = ground(x, z), seed = x + z * 1.9, moss = 0.35 + 0.65 * rnd(i, 405); growTrunk(B, { a: [x, y - 0.12, z], b: [x + (rnd(i, 406) - 0.5) * 0.08, y + h, z + (rnd(i, 407) - 0.5) * 0.08], r0: r * 1.08, r1: r * 0.92, sides: cfg.tier === 'high' ? 14 : 9, seed, moss, ground, cut: [0, 1], flare: 0.30 });
        for (let k = 0; k < 5; k++) { const a = (k + rnd(i, 410 + k) * 0.5) / 5 * 6.283; growRoot(B, { x: x + Math.sin(a) * r * 0.7, z: z + Math.cos(a) * r * 0.7, a, L: lerp(0.5, 1.2, rnd(i, 420 + k)), r0: r * 0.32, up0: r * 0.32, ground, lane, seed: seed + k * 5, ring: T.ring, ds: T.ds, moss, stop: paved }); } list.push({ x, y, z, r: r + 0.2, h }); nt++; break;
      }
    }
  }
  if (B.c) { const mat = woodMaterial(bark), geo = B.geometry(); for (const g of splitByCell(geo, 48)) { const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = false; m.matrixAutoUpdate = false; group.add(m); } geo.dispose(); }
  const set = stones.length && Near ? new Near(stoneGeometry(cfg.tier === 'high' ? 2 : 1), stoneMaterial(), new Float32Array(stones), T.stones, T.sr, hf, false) : null; if (set) group.add(set.mesh);
  console.info('trailside: roots', nr, 'of', seen.size, 'trees, trunks', nl, 'stumps', nt, 'stones', ns, 'points', B.c);
  return { group, list, set, update(camera, k = 1) { const cam = camera.position; for (const m of group.children) { const s = m.geometry.boundingSphere; if (set && m === set.mesh) continue; m.visible = Math.hypot(s.center.x - cam.x, s.center.z - cam.z) - s.radius < T.far * k; } if (set) set.update(camera); } };
}
