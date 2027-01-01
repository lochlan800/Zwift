// Places along the road of Lavender Evening: an aqueduct nobody knows the age of, a water mill, the halt where the steam train waits, the mouth of its tunnel, and the old
// causeway of stone that runs out into the lake, with its lanterns and the round platform at its end.
import * as THREE from 'three';
import { Kit, PLANT, GLAZE, IRON } from '../world/kit.js';
import { TAU, dice } from './lay.js';
import { CUT, DARK, GREEN, OAK, PALE, TERRA, WARM, archway, chimney, hole, pane, plate, shutters, tiles } from './masonry.js';
import { CLOTH, GLOW, LIME, METAL, PAINT, PRINT, SETT, STONE, WASH, WOOD, sheet } from './things.js';

const k_ = (c, k) => c.map((v) => v * k), LAV = [0.28, 0.17, 0.60], BLUE = [0.205, 0.235, 0.500], GREY = [0.47, 0.425, 0.345];
/** the stones of everything made of LIME so far get this much bigger */
const blocks = (K, by) => { for (let i = 0; i < K.k.length; i += 4) if (K.k[i] === LIME) { K.k[i + 2] /= by; K.k[i + 3] /= by; } return K; };
const box4 = (K, w, d, y0, y1, col, kind, seed = 0) => { for (let s = 0; s < 4; s++) K.at(0, 0, 0, s * Math.PI / 2, () => { const a = (s % 2 ? d : w) / 2, z = (s % 2 ? w : d) / 2; plate(K, -a, a, y0, y1, col, kind, z, s * 5 + seed); }); return K; };

// ---------------------------------------------------------------- the aqueduct: bays of twelve metres, x across the road, 0 = the height of the road
const GOLDEN = [0.66, 0.535, 0.365], TRIM = [0.72, 0.60, 0.43];
/** how: 0 whole, 1 its water channel and a part of the upper arches have come down, 2 nothing but the lower arch, 3 one pillar */
export function bay(how, seed = 0) {
  const K = new Kit(), r = dice(seed * 37 + how * 11 + 3).rnd, low = 7, tier = 13.2, rough = (x0, x1, y, h, d) => { for (let x = x0; x < x1 - 0.3;) { const w = Math.min(0.7 + 0.8 * r(), x1 - x), t = h * (0.35 + 0.65 * Math.abs(Math.sin(x * 1.7 + seed))) * (0.6 + 0.6 * r()); K.box(w - 0.02, t, d * (0.72 + 0.28 * r()), x + w / 2, y + t / 2, (r() - 0.5) * 0.3, k_(GOLDEN, 0.86 + 0.24 * r()), STONE, { ry: 0.05 * (r() - 0.5) }); x += w; } }, tuft = (x, y, z, s) => { for (let i = 0; i < 5; i++) K.ball(s * (0.5 + 0.5 * r()), x + (r() - 0.5) * s * 2, y + s * 0.4 * r(), z + (r() - 0.5) * s * 2, k_(r() < 0.3 ? [0.19, 0.17, 0.07] : GREEN, 1 + 0.5 * r()), PLANT, 6, 4); };
  if (how === 3) { const h = 4 + 5 * r(); K.at(6, 0, 0, 0, () => { box4(K, 2.6, 4.2, -low, h, GOLDEN, LIME); rough(-1.3, 1.3, h, 1.1, 4.2); tuft(0.3, h + 0.5, 0.6, 0.5); }); return blocks(K, 2.4); }
  K.at(0, -low, 0, 0, () => archway(K, { span: 9.4, spring: 7.2 + low, w: 12, h: tier + low, deep: 4.2, col: GOLDEN, n: 16 })); for (const s of [-1, 1]) K.box(2.9 / 2 + 0.16, 0.42, 4.7, s * (6 - 0.72), 7.05, 0, TRIM, STONE);
  K.box(12, 0.24, 4.9, 0, tier + 0.10, 0, TRIM, STONE); K.box(12, 0.20, 4.55, 0, tier - 0.14, 0, TRIM, STONE);
  if (how === 2) { rough(-6, 6, tier + 0.2, 1.5, 4.0); tuft(-3.2, tier + 1.2, 1.2, 0.7); tuft(2.6, tier + 0.9, -1, 0.5); return blocks(K, 2.4); }
  const y = tier + 0.22, arch3 = (x) => K.at(x, y, 0, 0, () => archway(K, { span: 2.7, spring: 3.1, w: 4, h: 5.9, deep: 3.0, col: GOLDEN, n: 9 })); for (let i = 0; i < (how ? 2 : 3); i++) arch3(-4 + i * 4);
  if (how) { rough(-6, 2, y + 5.9, 1.1, 2.8); rough(2, 6, y, 2.1, 3.6); K.at(2.55, y, 0, 0, () => { box4(K, 1.1, 2.9, 0, 3.6, GOLDEN, LIME); rough(-0.55, 0.55, 3.6, 0.7, 2.8); }); tuft(3.4, y + 1.5, 0.8, 0.8); tuft(-2, y + 6.6, 0.3, 0.5); return blocks(K, 2.4); }
  K.box(12, 0.28, 3.7, 0, y + 6.02, 0, TRIM, STONE); K.at(0, y + 6.15, 0, 0, () => { for (const s of [1, -1]) K.at(0, 0, s * 1.15, s > 0 ? 0 : Math.PI, () => plate(K, -6, 6, 0, 1.45, GOLDEN, LIME)); K.box(12, 0.26, 2.7, 0, 1.55, 0, TRIM, STONE); }); if (r() < 0.7) tuft((r() - 0.5) * 8, y + 7.9, 0.4, 0.5); return blocks(K, 2.4);
}
export const BAYS = { '-96': 3, '-84': 2, '-72': 2, '-60': 1, 60: 1, 72: 2, 84: 2, 96: 3 };   // (every other one is whole)
/** one of the stones that have come down */
export function fallen() { const K = new Kit(); K.box(1.25, 0.66, 0.85, 0, 0.18, 0, GOLDEN, STONE); K.box(1.15, 0.10, 0.75, 0.02, 0.53, 0, k_(GOLDEN, 1.08), STONE); return K; }

// ---------------------------------------------------------------- the water mill: +z is the river, 0 the floor, the water 2.6 m further down
export function waterMill() {
  const K = new Kit(), r = dice(61).rnd, w = 9.2, d = 7, top = 6.1, col = [0.60, 0.515, 0.385], f = [0, 3.1, top], low = -4.2; K.at(0, 0, d / 2, 0, () => { plate(K, -w / 2, w / 2, low, 0, GREY, LIME); });
  for (const [e, W, D] of [[0, w, d], [1, d, w], [2, w, d], [3, d, w]]) K.at(0, 0, 0, e * Math.PI / 2, () => K.at(0, 0, D / 2, 0, () => { const n = W > 8 ? 3 : 2; for (let j = 0; j < 2; j++) for (let b = 0; b < n; b++) { const x0 = -W / 2 + W * b / n, x1 = x0 + W / n, m = (x0 + x1) / 2, isDoor = e === 2 && j === 0 && b === 1, c = f[j] + (isDoor ? 0 : 0.95), g = c + (isDoor ? 2.3 : 1.25), a = m - (isDoor ? 0.62 : 0.44), q = m + (isDoor ? 0.62 : 0.44); hole(K, [x0, x1, f[j], f[j + 1]], [a, q, c, g], 0.3, col, LIME, e * 3, isDoor); if (isDoor) plate(K, a, q, c, g, BLUE, WOOD, -0.3); else { pane(K, a, q, c, g, -0.24, r() < 0.7, r()); K.box(1.1, 0.10, 0.22, m, c - 0.05, 0.05, CUT, STONE); if (e !== 0) shutters(K, a, q, c, g, [0.235, 0.330, 0.240], 0.44); } } if (e !== 0) plate(K, -W / 2, W / 2, -2, 0, GREY, LIME); }));
  tiles(K, { w, d, y: top, h: 1.9, gable: [col, LIME], out: 0.5 }); chimney(K, 2.6, top + 1.1, -1.1, 1.5);
  // what the wheel turns in: two heavy posts and a beam before it; the trough that brings the water, on its trestles
  for (const s of [-1, 1]) { K.box(0.34, 4.6, 0.34, s * 0.55, -2.1, d / 2 + 2.05, OAK, WOOD); } K.box(1.7, 0.34, 0.40, 0, 0.16, d / 2 + 2.05, OAK, WOOD); K.cyl(0.17, 0.17, 2.9, 0, 0.15, d / 2 - 0.5, DARK, IRON, 9, { rx: Math.PI / 2 });
  for (let i = 0; i < 4; i++) K.box(0.22, 6.2, 0.22, 3.6 + i * 2.6, 0.1, d / 2 + 0.95, OAK, WOOD); K.box(12.4, 0.10, 1.05, 6.9, 3.34, d / 2 + 0.95, OAK, WOOD); for (const z of [-0.5, 0.5]) K.box(12.4, 0.44, 0.07, 6.9, 3.56, d / 2 + 0.95 + z, OAK, WOOD); K.box(12.3, 0.04, 0.86, 6.9, 3.62, d / 2 + 0.95, [0.16, 0.26, 0.26], GLAZE);
  return K;
}
/** its wheel: turns about z, the middle at 0. r 3.1 m */
export function millWheel() {
  const K = new Kit(), R = 3.1, n = 18, wet = [0.16, 0.115, 0.075]; for (const z of [-0.55, 0.55]) { for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, p = (t, q) => [Math.cos(t) * q, Math.sin(t) * q, z], o = z > 0 ? 1 : -1, F = (A, B, C, D) => (o > 0 ? K.face(A, B, C, D, wet, WOOD) : K.face(B, A, D, C, wet, WOOD)); F(p(a, R - 0.62), p(b, R - 0.62), p(b, R - 0.28), p(a, R - 0.28)); } for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; K.rod([Math.cos(a) * 0.2, Math.sin(a) * 0.2, z], [Math.cos(a) * (R - 0.3), Math.sin(a) * (R - 0.3), z], 0.065, OAK, WOOD, 5); } }
  for (let i = 0; i < n; i++) { const a = i / n * TAU; K.at(0, 0, 0, 0, () => K.box(0.66, 0.05, 1.28, Math.cos(a) * (R - 0.33), Math.sin(a) * (R - 0.33), 0, k_(wet, 0.9 + 0.3 * (i % 2)), WOOD, { rz: a })); } K.cyl(0.34, 0.34, 1.3, 0, 0, -0.65, OAK, WOOD, 10, { rx: Math.PI / 2 }); return K;
}

// ---------------------------------------------------------------- the halt: +z looks over the platform to the rails
export function halt(name) {
  const K = new Kit(), r = dice(19).rnd, w = 9, d = 5.2, top = 3.5, col = [0.76, 0.650, 0.480], shut = [0.330, 0.400, 0.470]; for (const [e, W, D] of [[0, w, d], [1, d, w], [2, w, d], [3, d, w]]) K.at(0, 0, 0, e * Math.PI / 2, () => K.at(0, 0, D / 2, 0, () => { const n = W > 8 ? 4 : 2; for (let b = 0; b < n; b++) { const x0 = -W / 2 + W * b / n, x1 = x0 + W / n, m = (x0 + x1) / 2, isDoor = e === 0 && b === 1, c = isDoor ? 0 : 0.95, g = isDoor ? 2.35 : 2.35, h = isDoor ? 0.62 : 0.46; hole(K, [x0, x1, 0, top], [m - h, m + h, c, g], 0.24, col, WASH, e * 3); if (isDoor) plate(K, m - h, m + h, c, g, shut, WOOD, -0.24); else { pane(K, m - h, m + h, c, g, -0.19, true, r()); K.box(h * 2 + 0.26, 0.09, 0.20, m, c - 0.045, 0.05, CUT, STONE); shutters(K, m - h, m + h, c, g, shut, 0.42); } } plate(K, -W / 2, W / 2, -1.6, 0, GREY, LIME); }));
  tiles(K, { w, d, y: top, h: 1.45, gable: [col, WASH], out: 0.45 }); chimney(K, -2.8, top + 0.7, -0.8, 1.3);
  // the roof over the platform, on posts of iron, with a board that has the name on it, a clock, a bench, milk churns, trunks
  const z1 = d / 2 + 3.3; K.face([-6.4, 3.0, z1], [6.4, 3.0, z1], [6.4, 3.42, d / 2], [-6.4, 3.42, d / 2], [0.40, 0.19, 0.095], WOOD); K.face([6.4, 2.94, z1], [-6.4, 2.94, z1], [-6.4, 3.36, d / 2], [6.4, 3.36, d / 2], [0.50, 0.45, 0.36], WOOD); for (let i = 0; i < 52; i++) { const x = -6.4 + (i + 0.5) * 12.8 / 52; K.face([x - 0.12, 2.98, z1 + 0.02], [x, 2.70, z1 + 0.02], [x, 2.70, z1 + 0.02], [x + 0.12, 2.98, z1 + 0.02], shut, PAINT); } for (const x of [-5.6, -1.9, 1.9, 5.6]) { K.cyl(0.065, 0.055, 3.0, x, 0, z1 - 0.3, DARK, IRON, 8); for (const s of [-1, 1]) K.pipe([[x, 2.3, z1 - 0.3], [x + s * 0.22, 2.62, z1 - 0.3], [x + s * 0.62, 2.9, z1 - 0.3]], 0.022, DARK, IRON, 5, 8); }
  K.box(3.7, 0.72, 0.08, 0, 4.0, d / 2 + 0.55, OAK, WOOD); K.face([-1.77, 3.70, d / 2 + 0.60], [1.77, 3.70, d / 2 + 0.60], [1.77, 4.30, d / 2 + 0.60], [-1.77, 4.30, d / 2 + 0.60], [1, 1, 1], PRINT, { uv: name });
  K.cyl(0.36, 0.36, 0.14, 3.2, 2.62, d / 2 + 0.06, DARK, IRON, 20, { rx: Math.PI / 2 }); K.add(new THREE.CircleGeometry(0.31, 20), [1.0, 0.90, 0.66], GLOW, { x: 3.2, y: 2.62, z: d / 2 + 0.21 }); K.box(0.03, 0.20, 0.01, 3.2, 2.70, d / 2 + 0.22, DARK, PAINT); K.box(0.14, 0.03, 0.01, 3.26, 2.62, d / 2 + 0.22, DARK, PAINT);
  for (const x of [-3.4, 4.3]) { K.box(1.7, 0.06, 0.40, x, 0.46, d / 2 + 0.55, BLUE, WOOD); K.box(1.7, 0.34, 0.05, x, 0.82, d / 2 + 0.36, BLUE, WOOD); for (const s of [-0.7, 0.7]) K.box(0.06, 0.46, 0.38, x + s, 0.23, d / 2 + 0.52, DARK, IRON); } for (const [x, z] of [[5.4, 1.1], [5.9, 1.3], [5.55, 1.75]]) K.lathe([[0.19, 0], [0.20, 0.46], [0.11, 0.62], [0.12, 0.72], [0.02, 0.74]], x, 0, d / 2 + z, [0.62, 0.62, 0.60], METAL, 12);
  for (const [x, z, y, a, b, c, q] of [[-5.5, 1.6, 0, 0.9, 0.5, 0.55, [0.30, 0.16, 0.08]], [-5.35, 1.6, 0.5, 0.66, 0.24, 0.42, [0.16, 0.24, 0.20]], [-4.5, 2.2, 0, 0.6, 0.42, 0.34, [0.42, 0.10, 0.075]]]) { K.box(a, b, c, x, y + b / 2, d / 2 + z, q, PAINT); K.box(0.05, b + 0.01, c + 0.01, x - a * 0.28, y + b / 2, d / 2 + z, [0.62, 0.48, 0.26], PAINT); K.box(0.05, b + 0.01, c + 0.01, x + a * 0.28, y + b / 2, d / 2 + z, [0.62, 0.48, 0.26], PAINT); }
  for (const x of [-2.6, 2.6]) for (let i = 0; i < 60; i++) { const a = r() * TAU, l = 0.34 + 0.30 * r(), q = 0.10 + 0.20 * r(), X = x + Math.sin(a) * q, Z = d / 2 + 0.62 + Math.cos(a) * q; if (i === 0) K.lathe([[0.02, 0], [0.26, 0], [0.34, 0.42], [0.30, 0.42], [0.02, 0.38]], x, 0, d / 2 + 0.62, [0.42, 0.19, 0.095], PAINT, 12); K.rod([x + (X - x) * 0.5, 0.4, d / 2 + 0.62 + (Z - d / 2 - 0.62) * 0.5], [X, 0.4 + l, Z], 0.022, k_(LAV, 0.8 + 0.5 * r()), PLANT, 3, { r1: 0.006 }); } return K;
}
/** its platform: from t0 to t1 along the rails, on their left */
export function platform(way, t0, t1) {
  const K = new Kit(), n = Math.round((t1 - t0) / 4), P = (i, o, y) => { const q = way.at(t0 + (t1 - t0) * i / n, o); return [q.x, q.y + y, q.z]; }, rows = (L) => { const R = []; for (let i = 0; i <= n; i++) R.push(L.map(([o, y]) => P(i, o, y))); return R; }, g = (i, j) => [j * (t1 - t0) / n, i * 1.1]; sheet(K, rows([[7.6, -1.2], [7.6, 0.42]]), GREY, LIME, g); sheet(K, rows([[7.6, 0.42], [5.6, 0.42], [3.6, 0.42], [2.05, 0.42]]), [0.385, 0.335, 0.262], SETT, g); sheet(K, rows([[2.05, 0.46], [1.55, 0.46], [1.55, 0.28]]), CUT, STONE, g, { smooth: false }); sheet(K, rows([[1.62, 0.28], [1.62, -0.8]]), GREY, LIME, g);
  for (const i of [0, n]) { const A = P(i, 7.6, -1.2), B = P(i, 1.6, -1.2), C = P(i, 1.6, 0.44), D = P(i, 7.6, 0.44); if (i) K.face(B, A, D, C, GREY, LIME); else K.face(A, B, C, D, GREY, LIME); } return K;
}
/** the mouth of the tunnel: z is the way the train goes in, 0 the top of the rails */
export function tunnelMouth() {
  const K = new Kit(), w = 13, h = 9.6, low = 3; K.at(0, -low, 0.9, 0, () => archway(K, { span: 5.4, spring: 3.1 + low, w, h: h + low, deep: 1.8, n: 14 })); K.box(w + 0.6, 0.36, 2.3, 0, h + 0.1, 0.9, CUT, STONE); K.box(4.4, 1.1, 1.5, 0, h + 0.8, 0.9, PALE, LIME); K.box(4.9, 0.24, 1.9, 0, h + 1.45, 0.9, CUT, STONE);
  for (const s of [-1, 1]) { K.at(s * (w / 2 + 2.6), 0, 2.2, s * 0.62, () => { K.box(7, h * 0.92 + low, 1.0, 0, (h * 0.62 - low) / 2, 0, PALE, LIME, { rz: -s * 0.24 }); }); K.box(1.3, h + 0.9, 2.2, s * 4.6, (h + 0.9) / 2 - 0.4, 0.8, PALE, LIME); K.box(1.6, 0.28, 2.5, s * 4.6, h + 0.55, 0.8, CUT, STONE); }
  const N = 12, r = 2.72, ring = (z) => { const R = [[-r, -1, z], [-r, 3.1, z]]; for (let i = 1; i < N; i++) { const a = Math.PI * i / N; R.push([-Math.cos(a) * r, 3.1 + Math.sin(a) * r, z]); } R.push([r, 3.1, z], [r, -1, z]); return R; }, soot = [[0.120, 0.100, 0.080], [0.040, 0.034, 0.030], [0.010, 0.009, 0.008]]; for (let i = 0; i < 3; i++) sheet(K, [ring(1.7 + i * 5), ring(1.7 + (i + 1) * 5)], soot[i], PAINT, (a, b) => [a, b * 5]); K.face([-3, -1, 16.6], [3, -1, 16.6], [3, 6.2, 16.6], [-3, 6.2, 16.6], [0, 0, 0], PAINT); return K;
}

// ---------------------------------------------------------------- the causeway: pieces of twelve metres (z along it, 0 = its stones), on low arches that have a twin in the water
export function causeway(width, over) {
  const K = new Kit(), L = 12, half = width / 2, span = 3.5, r = span / 2, k = Math.min(1, (over - 0.42) / r), N = 8, arcs = [-3, 3], low = -over - 1.3; for (const s of [1, -1]) K.at(s * half, 0, 0, s * Math.PI / 2, () => {
    for (const c of arcs) { const P = []; for (let i = 0; i <= N; i++) { const a = Math.PI * i / N; P.push([c - Math.cos(a) * r, -over + Math.sin(a) * r * k]); } for (let i = 0; i < N; i++) { const [a, b] = P[i], [e, f] = P[i + 1]; K.face([a, b, 0], [e, f, 0], [e, 0.1, 0], [a, 0.1, 0], PALE, LIME, { uv: [a, 0, e, -over] }); } plate(K, c - 3, c - r, low, 0.1, PALE, LIME); plate(K, c + r, c + 3, low, 0.1, PALE, LIME);
      for (let i = 0; i < 9; i++) { const a = Math.PI * (i + 0.04) / 9, b = Math.PI * (i + 0.96) / 9, q = (t, g) => [c - Math.cos(t) * (r + g), -over + Math.sin(t) * (r * k + g), 0.05]; K.face(q(b, 0), q(a, 0), q(a, 0.34), q(b, 0.34), k_(CUT, 0.86 + 0.26 * ((i * 0.618) % 1)), STONE); } } });
  for (const c of arcs) { const A = [], B = []; for (let i = 0; i <= N; i++) { const a = Math.PI * i / N, y = -over + Math.sin(a) * r * k, z = c - Math.cos(a) * r; A.push([half, y, -z]); B.push([-half, y, -z]); } sheet(K, [A, B], k_(PALE, 0.7), LIME, (i, j) => [j * width, i * 0.6]); }   // (the arches go right through)
  for (const s of [1, -1]) { let z = -L / 2; const d = dice(s > 0 ? 5 : 9).rnd; while (z < L / 2 - 0.05) { const w = Math.min(1.1 + 0.9 * d(), L / 2 - z); K.box(0.52, 0.36 + 0.04 * d(), w - 0.03, s * (half - 0.22), 0.13, z + w / 2, k_(CUT, 0.84 + 0.24 * d()), STONE, { ry: 0.014 * (d() - 0.5) }); z += w; } } return K;
}
/** a low pillar with a lantern, at the side of the causeway */
export function beacon() { const K = new Kit(); K.box(0.62, 0.16, 0.62, 0, 0.36, 0, CUT, STONE); K.lathe([[0.25, 0.40], [0.22, 0.9], [0.20, 1.26], [0.29, 1.32], [0.29, 1.40], [0.02, 1.42]], 0, 0, 0, CUT, STONE, 10); K.lathe([[0.11, 1.44], [0.155, 1.80]], 0, 0, 0, WARM, GLOW, 8); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.4; K.rod([Math.cos(a) * 0.13, 1.42, Math.sin(a) * 0.13], [Math.cos(a) * 0.175, 1.82, Math.sin(a) * 0.175], 0.010, DARK, IRON, 4); } K.lathe([[0.22, 1.81], [0.13, 1.93], [0.04, 1.98], [0.03, 2.06]], 0, 0, 0, DARK, IRON, 8); return K; }
/** the round platform in the lake on which the gate stands: r wide, two steps down to the water */
export function round(r, over) { const K = new Kit(), n = 56, ring = (q, y) => Array.from({ length: n + 1 }, (_, i) => [Math.cos(i / n * TAU) * q, y, -Math.sin(i / n * TAU) * q]), S = [[r, 0], [r, -0.34], [r + 0.75, -0.36], [r + 0.75, -0.80], [r + 1.5, -0.82], [r + 1.5, -over - 1.3]]; for (let i = 0; i + 1 < S.length; i++) sheet(K, [ring(...S[i]), ring(...S[i + 1])], i % 2 ? CUT : PALE, i === S.length - 2 ? LIME : STONE, (a, b) => [a * TAU * r / n, b * 0.5], { smooth: false, flip: true }); const R = [0.01, r * 0.25, r * 0.5, r * 0.75, r]; for (let i = 0; i + 1 < R.length; i++) sheet(K, [ring(R[i], 0), ring(R[i + 1], 0)], [0.385, 0.335, 0.262], SETT, (a, b) => [Math.cos(a / n * TAU) * R[i + b], Math.sin(a / n * TAU) * R[i + b]], { flip: true }); return K; }
export const CLOTHS = CLOTH, TERRACOTTA = TERRA;
