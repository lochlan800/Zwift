// What stands in the lagoon of Turquoise Coast: little houses on stilts with roofs of palm leaves, along jetties that run out over the still water. Made up, like everything here.
import * as THREE from 'three';
import { Kit, GLAZE } from '../world/kit.js';
import { PAINT, WOOD, CLOTH, GLOW, THATCH, DECK, roof } from './things.js';
import { dice, plate } from './masonry.js';

const POST = [0.235, 0.170, 0.110], BOARD = [0.400, 0.300, 0.195], STRAW = [0.420, 0.315, 0.170], MAT = [0.470, 0.365, 0.225], PALE = [0.560, 0.470, 0.345], LINEN = [0.700, 0.680, 0.630], GLASS = [0.030, 0.052, 0.062], dim = (c, k) => c.map((v) => v * k);
const DOORS = [[0.045, 0.250, 0.290], [0.560, 0.190, 0.095], [0.060, 0.170, 0.330], [0.110, 0.300, 0.185]];

/** kind i (0 .. 3): its floor at y = 0, its terrace towards +z (the open water), its door at the back where the walkway arrives. far: few faces */
export function bungalow(i = 0, far = false) {
  const K = new Kit(), r = dice(i * 211 + 5), w = [5.2, 5.8, 4.8, 6.2][i % 4], d = 4.6, h = 2.45, T = 2.7, zb = -d, door = DOORS[i % 4], X = w / 2, W = X + 0.9;
  // what it stands on, and its floor
  for (const x of [-W + 0.3, 0, W - 0.3]) for (const z of [zb + 0.3, -d / 2, T - 0.3]) { if (far && x === 0) continue; if (far) K.box(0.22, 4.4, 0.22, x, -2.2, z, POST, PAINT); else K.cyl(0.125, 0.115, 4.5, x, -4.5, z, dim(POST, 0.9 + 0.3 * r()), WOOD, 7); }
  K.box(W * 2, 0.16, d + T + 0.3, 0, -0.09, (T - d) / 2, dim(BOARD, 0.75), WOOD); K.face([-W, 0.0, T + 0.12], [W, 0.0, T + 0.12], [W, 0.0, zb - 0.12], [-W, 0.0, zb - 0.12], BOARD, far ? PAINT : DECK, { uv: [0, 0, W * 2, d + T + 0.3] });
  // its walls: mats between posts, a wide opening towards the water with white curtains, a window on each side
  const side = (x0, z0, x1, z1, hole) => { const l = Math.hypot(x1 - x0, z1 - z0); K.at((x0 + x1) / 2, 0, (z0 + z1) / 2, Math.atan2(-(z1 - z0), x1 - x0), () => { const a = -l / 2, b = l / 2; if (!hole) { plate(K, a, b, 0, h, MAT, far ? PAINT : CLOTH, 0); } else { const [p, q, c, e] = hole; for (const [u, v, s, t] of [[a, p, 0, h], [q, b, 0, h], [p, q, 0, c], [p, q, e, h]]) if (v - u > 0.01 && t - s > 0.01) plate(K, u, v, s, t, MAT, far ? PAINT : CLOTH, 0); plate(K, p, q, c, e, GLASS, far ? PAINT : GLAZE, -0.12); if (!far) for (const [u, v, s, t] of [[p - 0.06, p + 0.04, c, e], [q - 0.04, q + 0.06, c, e], [p - 0.06, q + 0.06, e - 0.03, e + 0.07], [p - 0.06, q + 0.06, c - 0.07, c + 0.03]]) K.box(v - u, t - s, 0.10, (u + v) / 2, (s + t) / 2, 0.0, PALE, WOOD); } if (!far) for (let y = 0.5; y < h; y += 0.62) K.rod([a, y, 0.02], [b, y, 0.02], 0.022, POST, WOOD, 4); }); };
  side(-X, 0, X, 0, [-X + 0.55, X - 0.55, 0.02, 2.15]); side(X, 0, X, zb, [-0.75, 0.75, 0.85, 1.85]); side(-X, zb, -X, 0, [-0.75, 0.75, 0.85, 1.85]); side(X, zb, -X, zb);
  for (const x of [-X, X]) for (const z of [0, zb]) K.box(0.17, h + 0.1, 0.17, x, h / 2, z, POST, WOOD); for (const x of [-W + 0.25, W - 0.25]) K.box(0.14, h + 0.05, 0.14, x, h / 2, T - 0.25, POST, WOOD); K.box(W * 2 - 0.3, 0.16, 0.15, 0, h + 0.02, T - 0.25, POST, WOOD);
  K.box(0.95, 2.0, 0.07, 0.6, 1.02, zb - 0.04, door, WOOD); if (!far) for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { const x = s * (X - 0.62 - k * 0.13); K.face([x - 0.07, 0.06, 0.06 + 0.05 * (k % 2)], [x + 0.07, 0.06, 0.11 - 0.05 * (k % 2)], [x + 0.06, 2.16, 0.10 - 0.05 * (k % 2)], [x - 0.06, 2.16, 0.05 + 0.05 * (k % 2)], LINEN, CLOTH); }
  // the roof of palm leaves, drawn down over the terrace
  roof(K, { w: w + 2.5, d: d + T + 1.5, iw: 1.2, id: 1.6, y: h - 0.22, h: 2.65, lift: 0.0, thick: 0.30, sag: 1.14, col: dim(STRAW, [1, 0.88, 1.08, 0.95][i % 4]), kind: THATCH, su: far ? 1 : 5, sv: far ? 2 : 4, z: (T - d) / 2, under: !far }); K.box(1.5, 0.30, 1.9, 0, h + 2.42, (T - d) / 2, dim(STRAW, 0.72), THATCH); if (!far) K.rod([-0.95, h + 2.60, (T - d) / 2], [0.95, h + 2.60, (T - d) / 2], 0.10, POST, WOOD, 6);
  if (far) return K;
  // a rail of rope, steps into the water, two chairs in the sun, a lantern, a hammock
  for (const s of [-1, 1]) { for (const z of [0.5, T - 0.05]) K.cyl(0.05, 0.05, 0.95, s * (W - 0.08), 0, z, POST, WOOD, 6); for (const y of [0.45, 0.85]) K.pipe([[s * (W - 0.08), y, 0.5], [s * (W - 0.08), y - 0.07, (T + 0.45) / 2], [s * (W - 0.08), y, T - 0.05]], 0.018, [0.56, 0.47, 0.33], CLOTH, 4, 6); } for (const s of [-0.34, 0.34]) K.rod([X - 0.6 + s, 0.9, T + 0.16], [X - 0.6 + s, -1.9, T + 0.66], 0.035, POST, WOOD, 5); for (let k = 0; k < 6; k++) K.box(0.68, 0.05, 0.16, X - 0.6, -0.15 - k * 0.32, T + 0.36 + k * 0.057, BOARD, WOOD);
  for (const s of [-1, 1]) K.at(s * 0.75 - 0.5, 0, 1.55, 0.25 * s, () => { K.box(0.62, 0.07, 1.25, 0, 0.30, 0.05, PALE, WOOD); K.box(0.62, 0.07, 0.72, 0, 0.56, -0.82, PALE, WOOD, { rx: 0.85 }); K.box(0.54, 0.09, 1.20, 0, 0.37, 0.05, i % 2 ? [0.66, 0.30, 0.18] : [0.16, 0.42, 0.48], CLOTH); for (const a of [-0.26, 0.26]) for (const b of [-0.45, 0.58]) K.box(0.05, 0.30, 0.05, a, 0.15, b, POST, WOOD); }); K.box(0.20, 0.30, 0.20, X - 0.35, 1.95, T - 0.25, [1.0, 0.66, 0.34], GLOW);
  return K;
}

/** a jetty along +z from 0 to L, its boards across, on posts; `at` the places [z, side] where a walkway leaves it (3.2 m long) */
export function pier(L, at = [], far = false) {
  const K = new Kit(), r = dice(Math.round(L * 7)); K.box(2.1, 0.14, L, 0, -0.08, L / 2, dim(BOARD, 0.75), WOOD); K.face([-1.05, 0, L], [1.05, 0, L], [1.05, 0, 0], [-1.05, 0, 0], BOARD, far ? PAINT : DECK, { uv: [L, 0, 0, 2.1] });
  K.face([-2.6, 0.01, L + 4.0], [2.6, 0.01, L + 4.0], [2.6, 0.01, L - 0.4], [-2.6, 0.01, L - 0.4], BOARD, far ? PAINT : DECK, { uv: [4.4, 0, 0, 5.2] }); K.box(5.2, 0.14, 4.4, 0, -0.07, L + 1.8, dim(BOARD, 0.75), WOOD);
  for (const [z, s] of at) { K.box(3.4, 0.12, 1.3, s * 2.7, -0.07, z, dim(BOARD, 0.75), WOOD); K.face([s * 2.7 - 1.7, 0, z + 0.65], [s * 2.7 + 1.7, 0, z + 0.65], [s * 2.7 + 1.7, 0, z - 0.65], [s * 2.7 - 1.7, 0, z - 0.65], BOARD, far ? PAINT : DECK, { uv: [0, 0, 3.4, 1.3] }); }
  const post = (x, z) => (far ? K.box(0.24, 5.0, 0.24, x, -1.9, z, POST, PAINT) : (K.cyl(0.125, 0.11, 5.1, x, -4.4, z, dim(POST, 0.9 + 0.3 * r()), WOOD, 7), K.cyl(0.14, 0.10, 0.07, x, 0.68, z, dim(PALE, 1.1), PAINT, 7))); for (let z = 0.4, i = 0; z < L; z += far ? 8.4 : 4.2, i++) for (const s of [-1, 1]) if (!at.some(([q, e]) => e === s && Math.abs(q - z) < 1.0)) post(s * 1.0, z); for (const x of [-2.4, 2.4]) for (const z of [L - 0.2, L + 3.8]) post(x, z);
  if (!far) { for (const s of [-1, 1]) for (let z = 0.4; z < L - 4.4; z += 4.2) { if (at.some(([q, e]) => e === s && q > z - 1 && q < z + 5.2)) continue; K.pipe([[s * 1.0, 0.58, z], [s * 1.0, 0.38, z + 2.1], [s * 1.0, 0.58, z + 4.2]], 0.020, [0.56, 0.47, 0.33], CLOTH, 4, 6); } for (const z of [0.4, L * 0.5, L + 3.8]) { const x = z > L ? 2.4 : 1.0; K.rod([x, 0.6, z], [x, 2.3, z], 0.045, POST, WOOD, 5); K.box(0.20, 0.30, 0.20, x, 2.1, z, [1.0, 0.66, 0.34], GLOW); K.box(0.28, 0.05, 0.28, x, 2.28, z, POST, WOOD); } } return K;
}

/** where they all stand: three jetties out from the road, a house every 11 m, now on this side and now on that. -> { piers: [{ x, z, yaw, len, at }], houses: [{ x, z, yaw, kind }] } */
export function lagoonPlan(G) {
  const { way, S, H } = G, piers = [], houses = []; for (const [s, L] of [[S.beach + 78, 62], [S.beach + 176, 84], [S.beach + 268, 70]]) {
    const p = way.at(s, -12.5), q = way.at(s, -40), yaw = Math.atan2(q.x - p.x, q.z - p.z), at = [], sn = Math.sin(yaw), cs = Math.cos(yaw); let i = houses.length; for (let z = 17, e = 1; z < L - 3; z += 6.4, e = -e, i++) { const o = 4.5 + 4.55, x = p.x + sn * z + cs * o * e, y = p.z + cs * z - sn * o * e; if (H(x, y) > -0.5) continue; at.push([z, e]); houses.push({ x, z: y, yaw: yaw + e * Math.PI / 2, kind: i % 4 }); }
    { const z = L + 4.0 + 4.5; houses.push({ x: p.x + sn * z, z: p.z + cs * z, yaw, kind: i % 4 }); } piers.push({ x: p.x, z: p.z, yaw, len: L, at }); }
  return { piers, houses };
}
void THREE;
