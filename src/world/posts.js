import * as THREE from 'three';
import { patchMaterial } from './shared.js';
import { SegmentIndex, hash2 } from './heightfield.js';
import { MASON, MASON_GLSL, MAS } from './masonry.js';

// Old gritstone posts with rounded tops along open stretches of the ride, the way they stand beside many a Yorkshire
// lane: each a little different, leaning its own way, with lichen on top and moss at the foot. They stand in runs of a
// dozen or so on one side only, always clear of paths, walls, trees, water and people.
const GAP = 5.2;

function postGeometry() {
  // cross-section: a rectangle with well worn corners; the top is an arch seen from the front
  const W = 0.165, D = 0.118, H = 0.92, R = 0.13, ys = [-0.3, 0.02, 0.16, 0.34, 0.52, 0.68, H - R], N = 16, P = [], I = [];
  for (let k = 1; k <= 6; k++) ys.push(H - R + R * Math.sin(k / 6 * Math.PI / 2 * 0.985));
  ys.forEach((y, r) => {
    const t = Math.max(0, (y - (H - R)) / R), arch = Math.sqrt(Math.max(0, 1 - t * t)), foot = 1 + 0.10 * Math.exp(-Math.max(0, y) / 0.12) - 0.07 * Math.max(0, y) / H, w = W * foot * (0.06 + 0.94 * arch), d = D * foot * (0.10 + 0.90 * Math.pow(arch, 0.6));
    for (let i = 0; i < N; i++) { const a = (i + 0.5) / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = 0.42, wear = 1 + 0.030 * (hash2(i * 3.1 + 0.7, r * 1.7) - 0.5) + 0.022 * Math.sin(i * 1.3 + r * 0.9); P.push(Math.sign(c) * Math.pow(Math.abs(c), e) * w * wear, y + 0.010 * (hash2(i * 1.9, r * 2.3 + 5) - 0.5), Math.sign(s) * Math.pow(Math.abs(s), e) * d * wear); }
  });
  const m = ys.length; for (let r = 0; r + 1 < m; r++) for (let i = 0; i < N; i++) { const j = (i + 1) % N, a = r * N + i, b = r * N + j, c = a + N, d = b + N; I.push(a, c, b, b, c, d); }
  P.push(0, H + 0.002, 0); const top = P.length / 3 - 1; for (let i = 0; i < N; i++) I.push((m - 1) * N + i, top, (m - 1) * N + (i + 1) % N);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}

const material = () => patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94 }), {
  key: 'stonepost', uniforms: MASON,
  vertexPars: 'varying vec4 vPo; varying vec3 vPc;', vertex: { begin_vertex: '$\n vPo = vec4(position, instanceColor.g); vPc = instanceColor.rgb;' },
  fragmentPars: `uniform sampler2D uNoise; varying vec4 vPo; varying vec3 vPc; ${MASON_GLSL} vec2 spS, spX, spY;`,
  fragment: {
    color_fragment: `$
      {
        vec3 w = vAerialWorld, N = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz); bool side = abs(N.y) < 0.75; vec2 p = side ? vec2(abs(vPo.x) > abs(vPo.z) * 1.35 ? vPo.z : vPo.x, vPo.y) : vPo.xz; p += vPc.g * 7.3; spX = dFdx(p); spY = dFdy(p);
        vec4 d = mPhoto(${MAS.dash}, p * 0.62, 3.0 + vPc.b, spX * 0.62, spY * 0.62, spS), a = texture2D(uNoise, p / 1.7), b = texture2D(uNoise, p / 0.63 + 0.3), c = texture2D(uNoise, p / 0.21 + 0.6); float up = clamp(vPo.y / 0.92, 0.0, 1.0);
        vec3 stone = mix(vec3(0.190, 0.165, 0.128), vec3(0.245, 0.222, 0.184), vPc.r) * mix(vec3(1.0), d.rgb, 0.95) * (0.80 + 0.40 * a.g);
        stone *= mix(0.62, 1.0, smoothstep(0.35, 0.62, b.g * 0.6 + a.b * 0.4 + 0.15 * up));                                                                    // a century of soot and rain
        float grey = smoothstep(0.555, 0.60, b.b * 0.55 + c.r * 0.45 + 0.05 * up); stone = mix(stone, vec3(0.330, 0.340, 0.290) * (0.8 + 0.4 * c.a), grey * 0.85);   // pale lichen
        float ochre = smoothstep(0.66, 0.70, texture2D(uNoise, p / 0.37 + 0.11).g * 0.6 + c.g * 0.4 + 0.04 * up); stone = mix(stone, vec3(0.300, 0.205, 0.045) * (0.7 + 0.6 * c.a), ochre * 0.85);
        float moss = (1.0 - smoothstep(0.04, 0.34, vPo.y + (a.r - 0.5) * 0.35)) * 0.8 + 0.5 * smoothstep(0.62, 0.74, a.b) * up; stone = mix(stone, vec3(0.046, 0.056, 0.022) * (0.7 + 0.6 * c.a), clamp(moss, 0.0, 0.85));
        diffuseColor.rgb = stone;
      }`,
    normal_fragment_begin: `$
      { vec3 Nw = normalize((vec4(normal, 0.0) * viewMatrix).xyz); Nw = mTilt(Nw, dFdx(vAerialWorld), dFdy(vAerialWorld), spX, spY, spS * 1.3); normal = normalize((viewMatrix * vec4(Nw, 0.0)).xyz); }`,
  },
});

export function createPosts({ route, hf, lc, roadIdx, bIdx, features, trees, street, shore, crowd, Near, cfg, sunDir }) {
  const wallIdx = new SegmentIndex(16), dots = new SegmentIndex(16), q = { seg: null, d: 0, t: 0, y: 0 }, q2 = { ...q }, P = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
  for (const w of features.walls || []) for (let i = 0; i + 1 < w.p.length; i++) { const a = w.p[i], b = w.p[i + 1]; if (Math.hypot(b[0] - a[0], b[2] - a[2]) < 250) wallIdx.add(a[0], a[1], a[2], b[0], b[1], b[2], 1.0, w); }
  const E = street && street.edges; if (E) { for (const [arr] of E.lines) for (let i = 0; i < arr.length; i += 10) dots.add(arr[i], 0, arr[i + 2], arr[i], 0, arr[i + 2], 1.5, null); for (const arr of E.dots) for (let i = 0; i < arr.length; i += 10) dots.add(arr[i], 0, arr[i + 2], arr[i], 0, arr[i + 2], 0.9, null); }
  const land = (x, z) => { const i = Math.round((x - hf.x0) / hf.res), j = Math.round((z - hf.z0) / hf.res); return i < 0 || j < 0 || i >= hf.cols || j >= hf.rows ? 5 : lc[j * hf.cols + i]; }, GRASS = new Set([0, 1, 6, 7, 8]);
  // where a post could stand at s on that side (+1 right, -1 left): just off the edge of what is ridden on
  const spot = (s, sg) => {
    route.at(s, P); const y0 = route.groundY(s), h = route.heading(s), rx = -Math.cos(h), rz = Math.sin(h), rq = roadIdx.query(P.x, P.z, 0.4, (g) => g.ref.k !== 'xc' && Math.abs((g.ay + g.by) * 0.5 - y0) < 2, q); if (!rq) return null;
    const r = rq.seg.ref, g = rq.seg; if (r.tu || r.br || r._tc || r._qh || (r._pave && (!r._paveSide || r._w < 4))) return null;
    const cx = g.ax + (g.bx - g.ax) * rq.t, cz = g.az + (g.bz - g.az) * rq.t, o = g.hw + 0.62 + 0.16 * hash2(s * 0.7, sg * 3.1), x = cx + rx * sg * o, z = cz + rz * sg * o;
    if (r._pave) { const v = (x - g.ax) * (g.bz - g.az) - (z - g.az) * (g.bx - g.ax); if (Math.sign(v) === r._paveSide) return null; }
    if (Math.hypot(x - P.x, z - P.z) < 1.55 || !GRASS.has(land(x, z)) || roadIdx.query(x, z, 0.45, (e) => e.ref !== r && e.ref.k !== 'xc', q2) || roadIdx.query(x, z, 3.2, (e) => e.ref !== r && e.ref.k !== 'xc' && e.ref._w > 2, q2)) return null;
    if (wallIdx.query(x, z, 0, null, q2) || dots.query(x, z, 0, null, q2) || bIdx.near(x, z, 3.5) || (shore && shore.idx.query(x, z, 0.9, null, q2))) return null;
    let clear = true; trees.each(x - 3, z - 3, x + 3, z + 3, (tx, tz, H, R) => { if (Math.hypot(tx - x, tz - z) < (H < 5.6 ? R + 0.4 : 1.0)) clear = false; }); if (!clear) return null;
    const y = hf.sample(x, z); if (Math.abs(y - y0) > 0.55) return null; return { x, y, z, yaw: Math.atan2(rx, rz), s, side: sg };
  };
  const list = [], runs = [], L = route.length; let s = 25, k = 0;
  while (s < L - 25) {
    const len = 52 + 46 * hash2(k * 1.7 + 3, 9.1), rest = 45 + 120 * hash2(k * 2.9 + 1, 4.7); k++;
    // the side where most of them find room; if both do, the one the sun is on: then their shadows fall across the ride
    const best = [1, -1].map((sg) => { const a = []; for (let u = s; u < Math.min(L - 25, s + len); u += GAP) { if (crowd(u) || crowd(u + 8) || crowd(u - 8)) continue; const p = spot(u + (hash2(u, sg) - 0.5) * 0.5, sg); if (p) a.push(p); } const h = route.heading(s + len / 2), sunny = (-Math.cos(h) * sunDir.x + Math.sin(h) * sunDir.z) * sg; return { a, sg, v: a.length + 2.5 * sunny }; }).sort((a, b) => b.v - a.v)[0];
    if (best.a.length >= 6) { list.push(...best.a); runs.push([s - 6, s + len + 6, best.sg]); s += len + rest; } else s += 14;
  }
  const side = (u) => { u = route.wrapS(u); for (const r of runs) if (u >= r[0] && u <= r[1]) return r[2]; return 0; };
  if (!list.length) return { list, runs, side, mesh: null, update() {}, feet: null };
  const it = new Float32Array(list.length * 10); list.forEach((p, i) => { const a = hash2(p.x, p.z), b = hash2(p.z, p.x * 1.3), c = hash2(p.x * 2.1, p.z * 0.7); it.set([p.x, p.y, p.z, p.yaw + (a - 0.5) * 0.30, 0.90 + 0.42 * b * b, 0.80 + 0.36 * a, 0.92 + 0.30 * c, b, a, c], i * 10); });
  const set = new Near(postGeometry(), material(), it, list.length, cfg.tier === 'low' ? 90 : 170, hf, cfg.tier !== 'low', null); set.mesh.name = 'stoneposts';
  // every post leans a little: the straight ones look new
  const place = set.update.bind(set), M = set.mesh; set.update = (cam) => { const l = set.last.x, m = set.last.z; place(cam); if (set.last.x === l && set.last.z === m) return; const e = M.instanceMatrix.array; for (let i = 0; i < M.count; i++) { const o = i * 16, a = hash2(e[o + 12], e[o + 14]) - 0.5, b = hash2(e[o + 14], e[o + 12]) - 0.5; e[o + 4] = a * 0.15; e[o + 6] = b * 0.15; } M.instanceMatrix.needsUpdate = true; };
  const feet = new SegmentIndex(16); for (const p of list) feet.add(p.x, 0, p.z, p.x, 0, p.z, 0.75, p);
  return { list, runs, side, mesh: M, update: set.update, feet };
}
