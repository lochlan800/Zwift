import * as THREE from 'three';
import { U } from './shared.js';
import { mulberry32 } from './heightfield.js';
import { beastShape, beastMaterial, Mover, TEXELS, T_TINT, T_LOOK, BEASTS } from './beasts.js';

// ---------------------------------------------------------------------------------------------
// Animals beside the rides: cows, sheep and horses in the fields around Horbury, swans on the Calder; roe deer and squirrels in the parks,
// ducks and a heron on the becks. They graze, wander, look up when the rider comes by. Deer bound away, and at one place in every park
// they leap across the trail well ahead of the rider. They never touch or slow the rider: a deer only crosses when it has plenty of time.
//   s: metres along the ride, o: metres to its left (+) or right (-), r: how far around that place they spread, n: how many
// ---------------------------------------------------------------------------------------------
const HERDS = {
  horbury: [
    { k: 'swan', at: [[-1499, 441], [-1503, 446], [-1512, 443], [-1522, 446]], r: 7 },
    { k: 'sheep', s: 2388, o: 33, r: 19, n: 16 }, { k: 'horse', s: 4162, o: -18, r: 9, n: 4 }, { k: 'cow', s: 4408, o: -21, r: 11, n: 6, coat: 'red' }, { k: 'cow', s: 5376, o: -26, r: 14, n: 10, coat: 'pied' },
  ],
  thornes: [
    { k: 'deer', s: 527, o: 12.5, r: 5, n: 4, stag: 1 }, { k: 'deer', s: 925, o: 17, r: 6, n: 4, stag: 1 }, { k: 'deer', s: 1475, o: -17, r: 5, n: 4, stag: 1, cross: 1488 }, { k: 'deer', s: 1862, o: 13, r: 5, n: 4 },
    { k: 'squirrel', s: 300 }, { k: 'squirrel', s: 610 }, { k: 'squirrel', s: 700 }, { k: 'squirrel', s: 955 }, { k: 'squirrel', s: 1180 }, { k: 'squirrel', s: 1735 },
  ],
  middleton: [
    { k: 'deer', s: 455, o: -14, r: 5, n: 4, stag: 1 }, { k: 'deer', s: 850, o: -13, r: 5, n: 4 }, { k: 'deer', s: 1420, o: -19, r: 5, n: 4, stag: 1, cross: 1434 }, { k: 'deer', s: 2000, o: -13, r: 5, n: 4 },
    { k: 'squirrel', s: 400 }, { k: 'squirrel', s: 535 }, { k: 'squirrel', s: 690 }, { k: 'squirrel', s: 1040 }, { k: 'squirrel', s: 1470 }, { k: 'squirrel', s: 1835 }, { k: 'squirrel', s: 2405 },
    { k: 'duck', beck: [2520, 7, 13], n: 3 },
  ],
  rothwell: [
    { k: 'duck', beck: [131, 6, 15], n: 5 }, { k: 'heron', beck: [163, 10, 3], n: 1 }, { k: 'duck', beck: [184, 8, 8], n: 2 },
    { k: 'deer', s: 290, o: -13, r: 5, n: 4, stag: 1 }, { k: 'deer', s: 812, o: 13, r: 5, n: 4 }, { k: 'deer', s: 1615, o: 17, r: 5, n: 4, stag: 1, cross: 1630 },
    { k: 'squirrel', s: 330 }, { k: 'squirrel', s: 420 }, { k: 'squirrel', s: 710 }, { k: 'squirrel', s: 1130 }, { k: 'squirrel', s: 1215 }, { k: 'squirrel', s: 1450 },
  ],
};
// along these stretches the hedge of the field is an open post-and-rail fence, so that the animals behind it can be seen: from, to, side; 1 at the end: there is a fence already, so the hedge goes
const OPEN = { horbury: [[4086, 4218, -1], [4336, 4480, -1], [5316, 5420, -1, 1]] };
export function openFields(walls, course, route) {
  const L = OPEN[course]; if (!L) return walls; const pt = { set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }, P = [], out = [];
  for (const [a, b, side, bare] of L) for (let s = a; s <= b; s += 2) { route.at(route.wrapS(s), pt); const h = route.heading(route.wrapS(s)); P.push([pt.x, pt.z, Math.cos(h) * side, -Math.sin(h) * side, bare ? 1600 : 169, bare ? 'none' : 'oldfence']); }
  const seen = (x, z) => { const p = P.find((p) => { const a = x - p[0], b = z - p[1]; return a * a + b * b < p[4] && a * p[2] + b * p[3] > 0; }); return p ? p[5] : 'hedge'; };
  for (const w of walls) {
    if (w.k !== 'hedge' || w.p.every((q) => seen(q[0], q[2]) === 'hedge')) { out.push(w); continue; }
    let run = [], open = null; for (const q of w.p) { const o = seen(q[0], q[2]); if (open !== null && o !== open) { run.push(q); if (open !== 'none') out.push({ ...w, k: open, p: run }); run = []; } open = o; run.push(q); } if (run.length > 1 && open !== 'none') out.push({ ...w, k: open, p: run });
  }
  return out;
}
// how each kind behaves: room it needs, walking speed (m/s), at which distance it looks up, at which it leaves, how fast
const WAYS = {
  deer: { room: 1.4, walk: 0.55, look: 50, go: 17, run: 9, far: 30, step: 3 }, horse: { room: 3.4, walk: 0.75, look: 34, go: 0, run: 0, far: 0, step: 4 }, cow: { room: 3.0, walk: 0.55, look: 26, go: 0, run: 0, far: 0, step: 3 },
  sheep: { room: 1.5, walk: 0.5, look: 24, go: 13, run: 3.4, far: 9, step: 2.5 }, squirrel: { room: 0, walk: 0.5, look: 24, go: 14, run: 4.4, far: 0, step: 0 }, duck: { room: 0.8, swim: 0.22, look: 0 }, swan: { room: 1.6, swim: 0.2, look: 0 }, heron: { room: 0, swim: 0, look: 22 },
};
const COATS = {
  horse: [[[0.135, 0.052, 0.022, 1.00], [0.012, 0.010, 0.010, 0]], [[0.040, 0.030, 0.026, 1.52], [0.32, 0.31, 0.29, 0.37]], [[0.235, 0.228, 0.215, 1.00], [0.17, 0.165, 0.16, 0]], [[0.085, 0.034, 0.018, 1.00], [0.055, 0.026, 0.015, 0]], [[0.022, 0.017, 0.014, 1.00], [0.012, 0.011, 0.011, 0]]],
  pied: [0.10, 0.23, 0.41, 0.58, 0.72, 0.86, 0.97, 0.33, 0.50, 0.65].map((v, i) => [[0.016, 0.014, 0.013, 1.38 + 0.028 * i], [0.02, 0.02, 0.02, v]]),
  red: [[[0.170, 0.058, 0.024, 1.00], [0.10, 0.035, 0.016, 0]], [[0.120, 0.040, 0.018, 1.00], [0.08, 0.03, 0.014, 0]], [[0.36, 0.235, 0.130, 1.00], [0.2, 0.12, 0.07, 0]], [[0.030, 0.022, 0.018, 1.00], [0.02, 0.016, 0.014, 0]], [[0.150, 0.048, 0.020, 1.34], [0.10, 0.035, 0.016, 0.21]]],
  duck: [[[0.235, 0.222, 0.205, 3.2], [0.015, 0.085, 0.040, 0]], [[0.165, 0.110, 0.064, 3.2], [0.150, 0.102, 0.062, 1]]], none: [[[1, 1, 1, 0], [0, 0, 0, 0]]],
};
const T_AT = TEXELS, T_DIR = TEXELS + 1, ROW = TEXELS + 2, STILL = [0, 0, 0, 0];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function createAnimals({ scene, renderer, cfg, route, hf, roadIdx, bIdx, trees, features, course }) {
  const plan = HERDS[course]; if (!plan) return null;
  const low = cfg.tier === 'low', few = low ? 0.55 : cfg.tier === 'medium' ? 0.8 : 1, rnd = mulberry32(90125), pt = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }, q = {};
  const beside = (s, o) => { const w = route.wrapS(s); route.at(w, pt); const h = route.heading(w); return { x: pt.x + Math.cos(h) * o, y: pt.y, z: pt.z - Math.sin(h) * o, h, lx: Math.cos(h), lz: -Math.sin(h), cx: pt.x, cz: pt.z }; };
  const line = []; for (let s = 0; s < route.length; s += 3) { route.at(s, pt); line.push(pt.x, pt.z); } const lineAway = (x, z) => { let m = 1e9; for (let i = 0; i < line.length; i += 2) { const a = line[i] - x, b = line[i + 1] - z, d = a * a + b * b; if (d < m) m = d; } return Math.sqrt(m); };
  const stems = (x, z, r) => { let hit = false; trees.each(x - r - 1, z - r - 1, x + r + 1, z + r + 1, (tx, tz, h, rad) => { if (Math.hypot(tx - x, tz - z) < (h < 4 ? Math.max(r, rad + 0.5) : r)) hit = true; }); return hit; };
  const free = (x, z, r) => !stems(x, z, r) && !bIdx.find(x, z, 2.5) && !roadIdx.query(x, z, 3, null, q) && lineAway(x, z) > 6;
  const clearWay = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0); for (let d = 1.5; d <= L + 1; d += 1.4) { const x = x0 + (x1 - x0) * d / L, z = z0 + (z1 - z0) * d / L; if (stems(x, z, 0.75) || bIdx.find(x, z, 1.5)) return false; } return true; };

  // ---- who is where
  const list = [], groups = [];
  const add = (G, k, x, z, coat, more) => { const K = BEASTS[k], g = { group: G, k, stag: false, K, W: WAYS[k], row: list.length, x, y: 0, z, yaw: rnd() * 6.28, slope: 0, scale: 0.94 + rnd() * 0.12, v: 0, k: 0, run: 0, ph: rnd(), stride: 0.1, down: 0, lookX: 0, lookY: 0, lookEar: 0, tip: 0, tuck: 0, hash: rnd(), shift: K.fore ? [0, 0, 0, 0].map(() => (rnd() - 0.5) * 0.11) : STILL, st: 'graze', t: rnd() * 8, tx: x, tz: z, d: 1e9, lod: 2, off: false, coat, wait: 0, ...more }; g.kind = k; g.k = 0; g.hx = g.x; g.hz = g.z; g.hyaw = g.yaw; g.y = g.level ?? hf.sample(g.x, g.z); list.push(g); G.all.push(g); return g; };
  for (const P of plan) {
    const G = { ...P, all: [], x: 0, z: 0, on: true, gone: false }, W = WAYS[P.k]; groups.push(G);
    if (P.k === 'squirrel') {            // sits beside one tree, runs to another
      if (low && rnd() < 0.4) continue; const b = beside(P.s, 0), T = []; trees.each(b.x - 17, b.z - 17, b.x + 17, b.z + 17, (x, z, h) => { if (h > 7) { const o = (x - b.x) * b.lx + (z - b.z) * b.lz, a = (x - b.x) * Math.sin(b.h) + (z - b.z) * Math.cos(b.h); if (Math.abs(o) > 3.2 && Math.abs(o) < 15 && Math.abs(a) < 11) T.push([x, z, o, a]); } });
      let best = null; for (const u of T) for (const v of T) { if (u === v) continue; const L = Math.hypot(u[0] - v[0], u[1] - v[1]); if (L < 5 || L > 17) continue; const over = u[2] * v[2] < 0, sc = (over ? 6 : 0) - Math.abs(u[2]) * 0.4 - Math.abs(L - 9) * 0.2; if (!best || sc > best[0]) best = [sc, u, v, over]; } if (!best) continue;
      const [, u, v] = best, dx = v[0] - u[0], dz = v[1] - u[1], L = Math.hypot(dx, dz), g = add(G, 'squirrel', u[0] + dx / L * 0.9, u[1] + dz / L * 0.9, COATS.none[0], { st: 'sit', goal: [v[0] - dx / L * 0.35, v[1] - dz / L * 0.35], over: best[3] }); g.yaw = g.hyaw = Math.atan2(dx, dz) + (rnd() - 0.5); g.scale = 1.25; G.x = g.x; G.z = g.z; continue;
    }
    if (P.beck) {                        // in the pools of a beck: along the middle line of the water
      const [s, away, half] = P.beck, c = beside(s, 0), B = []; for (const w of features.waterways) if (w.beck) for (const p of w.beck) { const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < away + half && p.wl + p.wr > 1.6 && p.quick < 0.4) B.push(p); } if (B.length < 3) continue;
      const m = Math.max(1, Math.round(P.n * (low ? 0.7 : 1))); G.pool = B; for (let i = 0; i < m; i++) { const j = Math.floor((i + 0.5) / m * B.length), p = B[j], hen = P.k === 'duck' && i % 3 === 1; if (P.k === 'heron') { const near = Math.hypot(p.x + p.tz * p.wl - c.x, p.z - p.tx * p.wl - c.z) < Math.hypot(p.x - p.tz * p.wr - c.x, p.z + p.tx * p.wr - c.z), e = near ? p.wl * 0.75 : -p.wr * 0.75; const g = add(G, P.k, p.x + p.tz * e, p.z - p.tx * e, COATS.none[0], { st: 'stand', level: p.y - 0.10 }); g.yaw = g.hyaw = Math.atan2(c.x - p.x, c.z - p.z) + 1.1; } else { const o = (rnd() - 0.5) * 0.7 * Math.min(p.wl, p.wr); add(G, P.k, p.x + p.tz * o, p.z - p.tx * o, (COATS[P.k] || COATS.none)[hen ? 1 : 0], { st: 'swim', at: j, level: p.y + 0.01 }); } } G.x = c.x; G.z = c.z; continue;
    }
    if (P.at) {                          // on open water, near given places
      const river = features.water.filter((w) => w.k === 'river'); for (const [x, z] of P.at) { let y = null, bd = 1e9; for (const w of river) { const p = w.p[0]; let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; if (c) { y = w.y; bd = 0; } } if (bd > 0 || y == null) continue; add(G, P.k, x, z, COATS.none[0], { st: 'swim', level: y + 0.01 }); G.x = x; G.z = z; } continue;
    }
    const c = beside(P.s, P.o), n = Math.max(1, Math.round(P.n * few)); G.x = c.x; G.z = c.z; G.c = c; const coats = COATS[P.coat || P.k] || COATS.none;
    for (let i = 0, t = 0; i < n && t < 260; t++) { const a = rnd() * 6.283, r = P.r * Math.sqrt(rnd()) * (t > 130 ? 1.5 : 1), x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r; if (G.all.some((g) => Math.hypot(g.x - x, g.z - z) < W.room) || !free(x, z, 1.7) || Math.abs(hf.sample(x + 2, z) - hf.sample(x - 2, z)) > 1.6) continue; const g = add(G, P.k, x, z, coats[(i + (P.s | 0)) % coats.length]); g.yaw = g.hyaw = c.h + (P.k === 'deer' ? (rnd() - 0.5) * 2.6 : rnd() * 6.28); if (P.stag && i === 0) { g.stag = true; g.scale = 1.07; } i++; }
    if (P.k === 'deer') {                // where they run to: across the trail, or away from it
      const L = P.cross ? beside(P.cross, 0) : null, side = Math.sign(P.o);
      for (const g of G.all) { let ok = false; for (let t = 0; t < 40 && !ok; t++) { let x, z; if (L) { const o = -side * (13 + rnd() * 9), a = (rnd() - 0.2) * 12 + (t > 20 ? (rnd() - 0.5) * 16 : 0); x = L.x + L.lx * o + Math.sin(L.h) * a; z = L.z + L.lz * o + Math.cos(L.h) * a; } else { const o = P.o + side * (14 + rnd() * 16), a = 6 + rnd() * 26, b = beside(P.s, o); x = b.x + Math.sin(b.h) * a; z = b.z + Math.cos(b.h) * a; } if (free(x, z, 1.4) && clearWay(g.x, g.z, x, z)) { g.goal = [x, z]; ok = true; } } if (!ok && !L) g.goal = [g.x + c.lx * side * 14, g.z + c.lz * side * 14]; }
      if (L) { G.over = L; G.line = P.cross; for (const g of G.all) if (g.goal) { const dx = g.goal[0] - g.x, dz = g.goal[1] - g.z, D = Math.hypot(dx, dz), a = (g.x - L.x) * L.lx + (g.z - L.z) * L.lz, b = (g.goal[0] - L.x) * L.lx + (g.goal[1] - L.z) * L.lz, t = a / (a - b); g.hop = t * D; g.len = D; g.wide = Math.min(8.4, 7.2 / Math.max(0.5, Math.abs(a - b) / D)); } }
    }
  }
  if (!list.length) return null;

  // ---- how they are drawn: one row of numbers per animal (its bones, its colours, where it stands)
  const cap = list.length, pal = new Float32Array(cap * ROW * 4), tex = new THREE.DataTexture(pal, ROW, cap, THREE.RGBAFormat, THREE.FloatType), uPal = { value: tex }; tex.needsUpdate = true; const { mat, depth } = beastMaterial(uPal, low), group = new THREE.Group(); group.name = 'animals'; scene.add(group);
  const show = (geo, m, name) => { const rows = new THREE.InstancedBufferAttribute(new Uint16Array(cap), 1); rows.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aRow', rows); geo.instanceCount = 0; const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.name = name; group.add(mesh); return { mesh, geo, rows, n: 0 }; };
  const looks = {}; for (const g of list) { const id = g.kind + (g.stag ? '+' : ''); g.id = id; if (!looks[id]) { const L = { lods: [], move: null }; for (const f of [0, 1, 2]) { if (low && f === 0) { L.lods.push(null); continue; } const S = beastShape(g.kind, f, g.stag), geo = new THREE.InstancedBufferGeometry(); for (const a in S.geo.attributes) geo.setAttribute(a, S.geo.attributes[a]); geo.setIndex(S.geo.index); const l = show(geo, mat, `animal-${id}-${f}`); l.mesh.customDepthMaterial = depth; l.mesh.receiveShadow = true; l.mesh.castShadow = !low && f < 2; L.lods.push(l); L.move = L.move || new Mover(S.J, S.K); } looks[id] = L; } g.look = looks[id]; const o = g.row * ROW * 4, c = g.coat; pal.set(c[0], o + T_TINT * 4); pal.set(c[1], o + T_LOOK * 4); }
  // soft shade on the ground under the body; rings and a wake on the water around a bird
  const mark = (() => {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3)); g.setIndex([0, 2, 1, 0, 3, 2]);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6, uniforms: { uPal, uT: { value: 0 }, uK: { value: low ? 0.62 : 0.46 } }, vertexShader: /* glsl */`
      uniform highp sampler2D uPal; attribute float aRow; varying vec2 vQ; varying float vA, vV; flat varying float vW;
      void main() { int r = int(aRow + 0.5); vec4 a = texelFetch(uPal, ivec2(${T_AT}, r), 0), d = texelFetch(uPal, ivec2(${T_DIR}, r), 0); vW = step(100.0, d.w); float wide = mod(d.w, 100.0); vec2 e = position.xz * (vW > 0.5 ? vec2(a.w * 2.4) : vec2(wide, a.w)); if (vW > 0.5) e.y -= a.w * 1.3; vQ = position.xz; vV = d.z;
        vec4 mv = viewMatrix * vec4(a.x + e.x * d.y + e.y * d.x, a.y + (vW > 0.5 ? 0.012 : e.y * d.z + 0.02), a.z - e.x * d.x + e.y * d.y, 1.0); vA = vW > 0.5 ? 1.0 : clamp((90.0 + mv.z) / 25.0, 0.0, 1.0); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */`uniform float uK, uT; varying vec2 vQ; varying float vA, vV; flat varying float vW;
      void main() { if (vW < 0.5) { float d = clamp(1.0 - dot(vQ, vQ), 0.0, 1.0); gl_FragColor = vec4(0.0, 0.0, 0.0, d * d * vA * uK); return; }
        vec2 p = vQ; p.y -= 0.54; float back = clamp(-p.y / 1.5, 0.0, 1.0), arm = abs(p.x) - 0.10 - back * 0.55, wake = exp(-pow(arm * 13.0, 2.0)) * smoothstep(0.0, 0.10, back) * (1.0 - back) * clamp(vV * 4.0, 0.0, 1.0); float r = length(p * vec2(1.0, 1.0)), ring = (0.5 + 0.5 * sin(r * 42.0 - uT * 3.2)) * exp(-r * 6.5) * smoothstep(0.10, 0.22, r);
        gl_FragColor = vec4(vec3(0.62, 0.68, 0.72), clamp(wake * 0.42 + ring * 0.24, 0.0, 0.6)); }` });
    const l = show(g, m, 'animal-marks'); l.mesh.renderOrder = 3; return l;
  })();

  // ---- what they do
  const R = { x: 0, z: 0, v: 0, s: 0 }, turnTo = (g, a, w) => { const d = wrap(a - g.yaw); g.yaw += clamp(d, -w, w); return d; }, home = (g) => { g.x = g.hx; g.z = g.hz; g.yaw = g.hyaw; g.v = g.k = g.run = g.tuck = 0; g.st = g.kind === 'squirrel' ? 'sit' : 'graze'; g.t = 2 + rnd() * 6; g.off = false; g.y = hf.sample(g.x, g.z); g.gone = 0; };
  const graze = (g, dt, near) => {
    const W = g.W; let want = 0, down = 1;
    if (g.st === 'graze') { if (g.t < 0) { const u = rnd(); if (u < 0.5) { for (let t = 0; t < 6; t++) { const a = g.yaw + (rnd() - 0.5) * 2.2, d = W.step * (0.5 + rnd()), x = g.x + Math.sin(a) * d, z = g.z + Math.cos(a) * d; if (Math.hypot(x - g.hx, z - g.hz) < 7 && !stems(x, z, 1.3) && lineAway(x, z) > 7 && !g.group.all.some((o) => o !== g && Math.hypot(o.x - x, o.z - z) < W.room)) { g.tx = x; g.tz = z; g.st = 'walk'; g.t = 9; break; } } if (g.st === 'graze') g.t = 3 + rnd() * 5; } else if (u < 0.75) { g.st = 'look'; g.t = 2 + rnd() * 4; g.glance = (rnd() - 0.5) * 1.6; } else g.t = 4 + rnd() * 9; } }
    else if (g.st === 'look') { down = 0; if (g.t < 0) { g.st = 'graze'; g.t = 4 + rnd() * 9; } }
    else if (g.st === 'walk') { down = 0.62; want = W.walk; const dx = g.tx - g.x, dz = g.tz - g.z; if (Math.hypot(dx, dz) < 0.35 || g.t < 0) { g.st = 'graze'; g.t = 4 + rnd() * 8; } else { const a = turnTo(g, Math.atan2(dx, dz), dt * 0.9); if (Math.abs(a) > 0.8) want *= 0.35; } }
    if (near && g.d < W.look * (0.7 + 0.5 * g.hash) && g.hash < 0.75 && g.st !== 'walk') { down = 0; g.watch = true; } else g.watch = false; return [want, down];
  };
  const run = (g, dt, x, z, W) => {   // bounding towards (x, z); slows down near it
    const dx = x - g.x, dz = z - g.z, D = Math.hypot(dx, dz); if (g.tuck === 0 || g.air < 0) turnTo(g, Math.atan2(dx, dz), dt * 5); return D < 0.9 ? 0 : Math.min(W.run, 2.2 + D * 1.7); };
  function think(g, dt, clock) {
    const G = g.group, W = g.W, dx = R.x - g.x, dz = R.z - g.z; g.d = Math.hypot(dx, dz); g.t -= dt; let want = 0, down = 0, ly = 0, lx = 0, ear = 0, haste = 1.6;
    if (g.kind === 'duck' || g.kind === 'swan') {
      if (G.pool) { const P = G.pool, m = P.length - 1; if (g.t < 0) { g.t = 5 + rnd() * 9; g.at = clamp(Math.round(g.at + (rnd() - 0.5) * 14), 0, m); g.side = (rnd() - 0.5) * 1.1; g.dab = rnd() < 0.4 ? 1 : 0; } const p = P[g.at], o = (g.side || 0) * Math.min(p.wl, p.wr) * 0.7; g.tx = p.x + p.tz * o; g.tz = p.z - p.tx * o; g.level = p.y + 0.01; } else if (g.t < 0) { g.t = 7 + rnd() * 12; const a = rnd() * 6.28, d = rnd() * (G.r || 5) * 0.6; g.tx = g.hx + Math.cos(a) * d; g.tz = g.hz + Math.sin(a) * d; g.dab = rnd() < 0.3 ? 1 : 0; }
      const ex = g.tx - g.x, ez = g.tz - g.z, D = Math.hypot(ex, ez); if (D > 0.25) { turnTo(g, Math.atan2(ex, ez), dt * 0.8); want = W.swim * Math.min(1, D) * (g.dab ? 0.6 : 1.2); } else if (g.dab) { down = g.kind === 'duck' && g.hash > 0.6 ? 0 : 1; g.tip += ((g.hash > 0.6 && g.kind === 'duck' ? 1.15 : 0) - g.tip) * Math.min(1, dt * 3); } if (D > 0.25 || !g.dab) g.tip += (0 - g.tip) * Math.min(1, dt * 3); ly = 0.7 * Math.sin(clock * 0.31 + g.hash * 40) * ss(0.2, 0.8, Math.sin(clock * 0.23 + g.hash * 9)); g.y += ((g.level + 0.008 * Math.sin(clock * 1.4 + g.hash * 30)) - g.y) * Math.min(1, dt * 4); haste = 0.5;
    } else if (g.kind === 'heron') { ly = g.d < W.look ? clamp(wrap(Math.atan2(dx, dz) - g.yaw), -1.2, 1.2) : 0.5 * Math.sin(clock * 0.17); g.y = g.level; }
    else if (g.kind === 'squirrel') {
      if (g.st === 'sit') { ly = 0.6 * Math.sign(Math.sin(clock * 0.9 + g.hash * 20)); if (g.d < W.go && R.v > 1 && (!g.over || g.d > 5 + R.v * 0.9)) g.st = 'dart'; }
      else if (g.st === 'dart') { want = run(g, dt, g.goal[0], g.goal[1], W); haste = 14; if (want === 0 || Math.hypot(g.goal[0] - g.x, g.goal[1] - g.z) < 0.5) { g.off = true; g.st = 'gone'; } } else if (g.d > 70) home(g);
    } else if (g.st === 'flee') {
      const x = g.goal[0], z = g.goal[1]; g.wait -= dt; haste = 9; if (g.wait < 0) { g.run = 1; want = run(g, dt, x, z, W); if (want === 0 && g.v < 0.8) { g.st = 'watch'; g.t = 5 + rnd() * 6; } } ear = 1;
    } else if (g.st === 'watch') { ly = clamp(wrap(Math.atan2(dx, dz) - g.yaw), -1.45, 1.45); ear = 1; haste = 8; if (g.t < 0) { g.st = 'graze'; g.t = 3 + rnd() * 6; g.hx = g.x; g.hz = g.z; } }
    else {
      const r = graze(g, dt, g.d < W.look); want = r[0]; down = r[1]; if (g.watch || (g.st === 'look' && g.d < 60)) { ly = clamp(wrap(Math.atan2(dx, dz) - g.yaw), -1.3, 1.3); ear = 1; } else if (g.st === 'look') ly = g.glance || 0; if (g.k < 0.05) g.run = 0;
      // leaving: deer across the trail or into the trees, sheep a few steps aside
      if (W.go && R.v > 0.8) {
        if (G.over && g.goal) { const ds = ((G.line - R.s) % route.length + route.length) % route.length, lead = ds / Math.max(2, R.v), need = 0.45 + g.wait0 + (g.hop + 4) / W.run + 1.1; if (ds < 90 && lead < need + 1.1 && lead > need) { g.st = 'flee'; g.wait = g.wait0; g.air = -1; g.from = [g.x, g.z]; } else if (ds < 120) { down = 0; ear = 1; ly = clamp(wrap(Math.atan2(dx, dz) - g.yaw), -1.3, 1.3); } }
        else if (g.goal && G.near < W.go) { g.st = 'flee'; g.wait = g.wait0; g.air = -1; } else if (g.kind === 'sheep' && g.d < W.go) { const l = g.d || 1; g.goal = [g.x - dx / l * W.far, g.z - dz / l * W.far]; if (!clearWay(g.x, g.z, g.goal[0], g.goal[1])) g.goal = [g.x, g.z]; g.st = 'flee'; g.wait = g.hash * 0.4; g.air = -1; }
      }
    }
    // one great leap over the trail
    if (g.st === 'flee' && g.hop && g.wait < 0) {
      const done = Math.hypot(g.x - g.from[0], g.z - g.from[1]), a = (done - (g.hop - g.wide / 2)) / g.wide; if (a < 0) { const left = -a * g.wide, f = (0.36 - g.ph + 1) % 1, m = Math.max(0, Math.round(left / 2.7 - f)); g.fit = left < 7 ? clamp(left / Math.max(0.2, m + f), 1.6, 4.4) : 0; g.y0 = g.y; }
      if (a >= 0 && a <= 1) { want = Math.max(want, W.run * 0.95); g.air = a; const x1 = g.x + Math.sin(g.yaw) * (1 - a) * g.wide, z1 = g.z + Math.cos(g.yaw) * (1 - a) * g.wide; g.land = hf.sample(x1, z1); g.tuck = Math.sin(Math.PI * a); g.ph = 0.36 + 0.10 * a; } else { g.air = -1; g.tuck = 0; }
    } else { g.tuck = 0; g.fit = 0; }
    g.v += clamp(want - g.v, -dt * (haste + 2), dt * haste); if (g.v < 0.01 && want === 0) g.v = 0; g.x += Math.sin(g.yaw) * g.v * dt; g.z += Math.cos(g.yaw) * g.v * dt;
    const K = g.K, gait = K.gait; if (gait) {
      const run_ = g.kind === 'squirrel' ? g.st === 'dart' : g.run > 0.5; g.run = run_ ? 1 : 0; g.stride = g.fit || (run_ ? gait.run * g.scale * Math.sqrt(clamp(g.v / W.run, 0.12, 1.2)) : gait.walk * g.scale * Math.sqrt(clamp(g.v / 1.1, 0.10, 1.4))); if (g.tuck === 0 && g.v > 0) g.ph = (g.ph + g.v * dt / g.stride) % 1; g.k += (ss(0.02, run_ ? 1.2 : 0.35, g.v) - g.k) * Math.min(1, dt * (run_ ? 14 : 5));
      const s = Math.sin(g.yaw) * 0.55 * K.tall, c = Math.cos(g.yaw) * 0.55 * K.tall, h1 = hf.sample(g.x + s, g.z + c), h0 = hf.sample(g.x - s, g.z - c); let sl = (h1 - h0) / (1.1 * K.tall); if (g.tuck > 0) { g.y = g.y0 + (g.land - g.y0) * g.air + 4 * 1.12 * g.air * (1 - g.air); sl = 0.42 * (1 - 2 * g.air); g.slope += (sl - g.slope) * Math.min(1, dt * 16); } else { g.y = hf.sample(g.x, g.z); g.slope += (sl - g.slope) * Math.min(1, dt * 8); }
    } else g.k = g.v > 0.05 ? 1 : 0;
    const f = Math.min(1, dt * (g.st === 'graze' || g.st === 'walk' ? 1.5 : 4.5)); g.down += (down - g.down) * Math.min(1, dt * (down < g.down ? (W.look > 40 ? 5 : 2.4) : 1.6)); g.lookY += (ly * (1 - 0.7 * g.down) - g.lookY) * f; g.lookX += (lx - g.lookX) * f; g.lookEar += (ear - g.lookEar) * f;
  }
  for (const G of groups) G.all.forEach((g, i) => { g.wait0 = i * 0.30 + rnd() * 0.12; });

  const cam = new THREE.Vector3(), fr = new THREE.Frustum(), pm = new THREE.Matrix4(), ball = new THREE.Sphere(), stats = { all: list.length, shown: 0, tris: 0 }; let clock = 0, tick = 0;
  /** once a frame. rider: where the rider is ({ x, z }), v: speed, s: metres along the ride */
  function update(dt, camera, rider, v = 0, s = 0) {
    dt = Math.min(dt, 0.1); clock += dt; tick++; if (rider) { R.x = rider.x; R.z = rider.z; R.v = v; R.s = route.wrapS(s); } camera.getWorldPosition(cam); fr.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); const pxK = U.uDrawn.value.y / (2 * Math.tan(camera.fov * Math.PI / 360));
    for (const id in looks) for (const l of looks[id].lods) if (l) l.n = 0; mark.n = 0; let any = 0; mark.mesh.material.uniforms.uT.value = clock; stats.shown = 0; stats.tris = 0;
    for (const G of groups) {
      if (!G.all.length) continue; let far = 1e9, seen = false; for (const g of G.all) { const d = Math.hypot(g.x - R.x, g.z - R.z); if (d < far) far = d; } G.near = far; const D = Math.hypot(G.x - cam.x, G.z - cam.z); if (D > 420 && far > 420) continue;
      for (const g of G.all) {
        if (dt > 0 && far < 260) think(g, dt, clock); if (g.off) continue; const tall = g.K.tall * g.scale, d = Math.hypot(g.x - cam.x, g.y + tall / 2 - cam.y, g.z - cam.z), px = pxK * tall / Math.max(0.5, d); if (px < 2.2) continue; ball.center.set(g.x, g.y + tall * 0.6, g.z); ball.radius = tall * (d < 60 ? 3 : 1.4); if (!fr.intersectsSphere(ball)) continue; seen = true;
        const o = g.row * ROW * 4; if (px > 40 || g.st === 'flee' || (tick + g.row) % 3 === 0 || !g.posed || dt === 0) { g.look.move.pose(g, clock, pal, o); const wet = g.kind === 'duck' || g.kind === 'swan', len = g.K.trunk; pal[o + T_AT * 4] = g.x; pal[o + T_AT * 4 + 1] = wet ? g.level - 0.01 : hf.sample(g.x, g.z); pal[o + T_AT * 4 + 2] = g.z; pal[o + T_AT * 4 + 3] = (len[len.length - 4][0] - len[0][0]) * 0.60 * g.scale; pal[o + T_DIR * 4] = Math.sin(g.yaw); pal[o + T_DIR * 4 + 1] = Math.cos(g.yaw); pal[o + T_DIR * 4 + 2] = wet ? g.v : g.slope; pal[o + T_DIR * 4 + 3] = wet ? 100 : tall * 0.27; g.posed = true; any++; }
        const f = g.lod = px > (g.lod < 1 ? 105 : 118) ? 0 : px > (g.lod < 2 ? 30 : 35) ? 1 : 2, l = g.look.lods[low && f === 0 ? 1 : f]; l.rows.array[l.n++] = g.row; if (d < 90 && g.kind !== 'heron') mark.rows.array[mark.n++] = g.row; stats.shown++; stats.tris += l.geo.index.count / 3;
      }
      // out of sight and far away: back to where they belong, ready for the next lap
      if (dt > 0 && far > 130 && !seen) for (const g of G.all) if (g.st === 'flee' || g.st === 'watch' || g.goneFrom || (g.goal && Math.hypot(g.x - G.x, g.z - G.z) > (G.r || 8) * 1.6)) { const h = g.start; g.hx = h[0]; g.hz = h[1]; g.hyaw = h[2]; home(g); }
    }
    for (const id in looks) for (const l of looks[id].lods) if (l) { l.geo.instanceCount = l.n; l.mesh.visible = l.n > 0; if (l.n) l.rows.needsUpdate = true; } mark.geo.instanceCount = mark.n; mark.mesh.visible = mark.n > 0; if (mark.n) mark.rows.needsUpdate = true; if (any) tex.needsUpdate = true;
  }
  for (const g of list) g.start = [g.hx, g.hz, g.hyaw];
  return { update, group, list, groups, stats };
}
