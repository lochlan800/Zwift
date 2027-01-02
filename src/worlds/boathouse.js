// The fishermen's houses on Turquoise Coast: a row of them at the foot of the cliff, half in the rock, right at the water. Down below sleeps the boat behind two big doors,
// up above lives the family, with a balcony of wood in the same bright colour. Every house has its own colour (it comes with the place it stands at), five ways of building.
import * as THREE from 'three';
import { Kit, GLAZE, IRON, PLANT } from '../world/kit.js';
import { PAINT, WOOD, CLOTH, STONE } from './things.js';
import { plate, dice, lights } from './masonry.js';
import { cut, leaves, wall, washing } from './townhouse.js';
import { LIMED } from './whitehouse.js';

const LIME = [0.600, 0.588, 0.560], SHADE = [0.500, 0.494, 0.480], ROOF = [0.480, 0.455, 0.405], GLASS = [0.030, 0.042, 0.060], DARK = [0.030, 0.032, 0.036], POT = [0.400, 0.170, 0.085], PINK = [0.640, 0.050, 0.270], RED = [0.560, 0.040, 0.035], STEP = [0.440, 0.410, 0.360];
const one = (k) => [k, k, k], T = { tint: 1 };
/** w: how wide; door: the big one (x, half its width, open?); small: a door beside it; top: how high the walls are; rooms: what opens upstairs [kind, x]; balcony: from, to; stair: on which side */
export const SHEDS = [
  { w: 5.4, d: 6.4, fl: 2, top: 5.55, door: [0, 1.35, 0], rooms: [['d', -0.1], ['w', -1.75], ['w', 1.65]], balcony: [-2.55, 2.55] },
  { w: 5.0, d: 6.4, fl: 2, top: 5.15, door: [0.35, 1.30, 1], rooms: [['w', -1.15], ['w', 1.15]], shelf: 1, wash: 1 },
  { w: 6.2, d: 6.4, fl: 2, top: 5.75, door: [1.25, 1.35, 0], small: -1.75, rooms: [['d', 1.9], ['w', 0.1], ['w', -1.9]], balcony: [0.0, 2.95], vine: [-3.0, -2.3] },
  { w: 4.8, d: 6.4, fl: 2, top: 3.05, door: [0, 1.35, 1], rooms: [], terrace: 1 },
  { w: 5.6, d: 6.4, fl: 2, top: 5.9, door: [-0.95, 1.30, 0], small: 1.75, rooms: [['d', -0.9], ['w', 1.3]], balcony: [-2.6, 0.5], vine: [2.2, 2.75], chimney: 1 },
];
export const DEEP = 6.4;
const FLOOR = 2.72, PAD = 0.95;

/** front = +z at z = 0, its floor at y = 0. far: few faces */
export function boathouse(i, far = false) {
  const K = new Kit(), q = SHEDS[i % SHEDS.length], W = q.w / 2, r = dice(880 + i), P = { col: LIME, kind: LIMED, tint: 0 }, side = (a, b, c, d, col = LIME) => K.face(a, b, c, d, col, LIMED), H = q.top, [dx, dw, open] = q.door, up = q.rooms.length > 0;
  // ---- walls. Below: one strip for the big door, one for a small one
  const low = up ? FLOOR : H, parts = q.small === undefined ? [[-W, W, dx, dw, 2.34, 'b']] : [[-W, W, dx, dw, 2.34, 'b'], [-W, W, q.small, 0.46, 2.12, 's']].sort((a, b) => a[2] - b[2]); if (parts.length > 1) { const m = (parts[0][2] + parts[0][3] + parts[1][2] - parts[1][3]) / 2; parts[0][1] = m; parts[1][0] = m; }
  for (const [x0, x1, x, h, e, kind] of parts) {
    const a = x - h, b = x + h; if (far) wall(K, x0, x1, -0.7, low, P); else { const deep = kind === 'b' && open ? 2.4 : 0.20; cut(K, [x0, x1, -0.7, low], [a, b, 0.0, e], deep, { W: P }); }
    if (kind === 's' || !open) {   // leaves of boards, a bar across each, rings of iron
      const z = far ? 0.03 : -0.13, n = kind === 's' ? 1 : 2; for (let k = 0; k < n; k++) { const u0 = a + (b - a) * k / n + 0.012, u1 = a + (b - a) * (k + 1) / n - 0.012, m = (u0 + u1) / 2, w = u1 - u0; if (far) { K.face([u0, 0, z], [u1, 0, z], [u1, e, z], [u0, e, z], one(0.96), PAINT, T); continue; } K.box(w, e - 0.03, 0.07, m, e / 2, z, one(0.92), WOOD, T); const nb = Math.round(w / 0.19); for (let j = 1; j < nb; j++) plate(K, u0 + w * j / nb - 0.008, u0 + w * j / nb + 0.008, 0.02, e - 0.04, DARK, PAINT, z + 0.037); for (const y of [0.42, e - 0.42]) K.box(w - 0.06, 0.13, 0.035, m, y, z + 0.05, one(1.18), WOOD, T); K.add(new THREE.TorusGeometry(0.06, 0.012, 4, 10), DARK, IRON, { x: k ? u0 + 0.14 : n === 1 ? u1 - 0.12 : u1 - 0.14, y: 1.08, z: z + 0.07 }); }
      if (kind === 'b' && !far) K.box(h * 2 + 0.24, 0.16, 0.10, x, e + 0.08, 0.03, one(0.80), WOOD, T);
    } else if (far) plate(K, a, b, 0, e, DARK, PAINT, 0.03);
    else { plate(K, a, b, 0, e, DARK, PAINT, -2.39); K.face([a, 0.01, 0.0], [b, 0.01, 0.0], [b, 0.01, -2.4], [a, 0.01, -2.4], STEP, STONE); for (const s of [-1, 1]) { K.at(x + s * h, 0, 0.02, s * 0.30, () => { K.box(h - 0.03, e - 0.03, 0.07, s * (h / 2), e / 2, 0.02, one(0.92), WOOD, T); for (const y of [0.42, e - 0.42]) K.box(h - 0.10, 0.13, 0.035, s * (h / 2), y, 0.07, one(1.18), WOOD, T); }); } K.box(h * 2 + 0.24, 0.16, 0.10, x, e + 0.08, 0.03, one(0.80), WOOD, T); K.rod([a + 0.2, 1.5, -1.2], [b - 0.2, 1.55, -1.2], 0.03, [0.34, 0.235, 0.14], WOOD, 5); for (let k = 0; k < 5; k++) K.ball(0.12, a + 0.4 + k * 0.42, 1.34, -1.18, k % 2 ? [0.70, 0.22, 0.06] : [0.64, 0.56, 0.36], PAINT, 7, 5); }
  }
  // ---- upstairs
  if (up) {
    const L = q.rooms.map(([k, x]) => [k, x, k === 'd' ? 0.42 : 0.38]).sort((a, b) => a[1] - b[1]); let x0 = -W; L.forEach(([k, x, h], j) => {
      const x1 = j + 1 < L.length ? (x + h + L[j + 1][1] - L[j + 1][2]) / 2 : W, c = k === 'd' ? FLOOR + 0.10 : FLOOR + 0.98, e = Math.min(FLOOR + 2.16, H - 0.35), a = x - h, b = x + h, z = -0.20; if (far) { wall(K, x0, x1, FLOOR, H, P); plate(K, a, b, c, e, k === 'd' ? GLASS : GLASS, PAINT, 0.02); for (const s of [-1, 1]) { const u = x + s * (h + 0.17); K.face([u - 0.17, c, 0.03], [u + 0.17, c, 0.03], [u + 0.17, e, 0.03], [u - 0.17, e, 0.03], one(1), PAINT, T); } x0 = x1; return; }
      cut(K, [x0, x1, FLOOR, H], [a, b, c, e], 0.26, { W: P }); plate(K, a, b, c, e, GLASS, GLAZE, z); for (const s of [-1, 1]) { K.box(0.07, e - c, 0.06, x + s * (h - 0.035), (c + e) / 2, z + 0.03, one(1.15), PAINT, T); K.box(h * 2, 0.07, 0.06, x, s < 0 ? c + 0.035 : e - 0.035, z + 0.03, one(1.15), PAINT, T); } K.box(0.045, e - c, 0.05, x, (c + e) / 2, z + 0.03, one(1.15), PAINT, T); K.box(h * 2, 0.04, 0.05, x, c + (e - c) * 0.55, z + 0.03, one(1.15), PAINT, T);
      for (const s of [-1, 1]) { const u = x + s * (h + 0.185); K.box(0.35, e - c + 0.05, 0.05, u, (c + e) / 2, 0.04, one(0.80), WOOD, T); for (const [p, v] of [[c + 0.08, (c + e) / 2 - 0.04], [(c + e) / 2 + 0.04, e - 0.08]]) K.box(0.25, v - p, 0.02, u, (p + v) / 2, 0.072, one(1.12), WOOD, T); } if (k === 'w') { K.box(h * 2 + 0.16, 0.08, 0.20, x, c - 0.04, 0.05, SHADE, LIMED); if (r() < 0.7) { K.box(h * 2 + 0.06, 0.16, 0.18, x, c + 0.04, 0.16, POT, PAINT); leaves(K, [a, b, c + 0.12, c + 0.40, 0.06, 0.28], 30, r, { size: 0.075, bloom: r() < 0.5 ? PINK : RED, much: 0.55 }); } } x0 = x1;
    });
  }
  // ---- the other walls, the flat roof behind its little parapet
  const y0 = -0.7; side([W, y0, 0], [W, y0, -DEEP], [W, H, -DEEP], [W, H, 0]); side([-W, y0, -DEEP], [-W, y0, 0], [-W, H, 0], [-W, H, -DEEP]); const rt = H - 0.34; K.face([-W + 0.22, rt, -0.22], [W - 0.22, rt, -0.22], [W - 0.22, rt, -DEEP], [-W + 0.22, rt, -DEEP], ROOF, LIMED);
  for (const [a, b, c, d] of [[-W, W, -0.22, 0], [-W, -W + 0.22, -DEEP, -0.22], [W - 0.22, W, -DEEP, -0.22]]) { K.face([a, H, d], [b, H, d], [b, H, c], [a, H, c], LIME, LIMED); } if (!far) { side([-W + 0.22, rt, -0.22], [-W + 0.22, rt, -0.22], [-W + 0.22, H, -0.22], [-W + 0.22, H, -0.22]); K.face([W - 0.22, rt, -0.22], [-W + 0.22, rt, -0.22], [-W + 0.22, H, -0.22], [W - 0.22, H, -0.22], SHADE, LIMED); }
  if (q.chimney) { K.box(0.62, 1.1, 0.62, W - 0.9, H + 0.35, -2.2, LIME, LIMED); K.box(0.74, 0.09, 0.74, W - 0.9, H + 0.93, -2.2, SHADE, LIMED); }
  // ---- the balcony: boards on posts, a rail, everything in the colour of the doors
  if (q.balcony) {
    const [a, b] = q.balcony, m = (a + b) / 2, w = b - a, y = FLOOR + 0.04, h = 0.94, z = PAD - 0.05; if (far) { K.box(w, 0.13, PAD, m, y - 0.06, PAD / 2, one(0.72), PAINT, T); K.face([a, y + h - 0.10, z], [b, y + h - 0.10, z], [b, y + h, z], [a, y + h, z], one(1), PAINT, T); K.face([a, y + 0.30, z], [b, y + 0.30, z], [b, y + 0.38, z], [a, y + 0.38, z], one(1), PAINT, T); for (const x of [a + 0.05, b - 0.05]) K.box(0.10, y + h, 0.10, x, (y + h) / 2, z, one(0.9), PAINT, T); }
    else { K.box(w, 0.06, PAD, m, y - 0.03, PAD / 2, one(0.66), WOOD, T); for (const e of [0.10, PAD - 0.08]) K.box(w, 0.13, 0.08, m, y - 0.125, e, one(0.85), WOOD, T); for (const x of [a + 0.05, b - 0.05]) { K.box(0.10, y + h + 0.06, 0.10, x, (y + h + 0.06) / 2, z, one(0.95), WOOD, T); K.rod([x, y - 0.75, z], [x + (x < m ? 0.55 : -0.55), y - 0.16, z], 0.035, one(0.85), WOOD, 4, T); } for (const v of [h, 0.52, 0.14]) { K.box(w, 0.055, 0.055, m, y + v, z, one(1.1), WOOD, T); for (const x of [a + 0.03, b - 0.03]) K.box(0.05, 0.05, PAD, x, y + v, PAD / 2, one(1.1), WOOD, T); } const n = Math.round(w / 0.24); for (let j = 1; j < n; j++) K.box(0.035, h - 0.12, 0.030, a + w * j / n, y + (h + 0.14) / 2, z, one(1.0), WOOD, T); for (let x = a + 0.4; x < b - 0.3; x += 0.9 + 0.6 * r()) { K.cyl(0.10, 0.14, 0.24, x, y, z - 0.24, POT, PAINT, 7); leaves(K, [x - 0.22, x + 0.22, y + 0.22, y + 0.66, z - 0.40, z - 0.02], 18, r, { size: 0.11, bloom: r() < 0.6 ? PINK : RED, much: 0.45 }); } }
  }
  if (q.terrace) {   // a house without a second floor sits on its own roof, under a roof of reeds
    const y = rt, z0 = -0.35, z1 = -3.4; for (const x of [-W + 0.35, W - 0.35]) for (const z of [z0, z1]) far ? K.box(0.10, 2.45, 0.10, x, y + 1.22, z, one(0.9), PAINT, T) : K.cyl(0.055, 0.05, 2.45, x, y, z, one(0.9), WOOD, 6, T); K.box(q.w - 0.3, 0.07, z0 - z1 + 0.5, 0, y + 2.50, (z0 + z1) / 2, [0.46, 0.36, 0.20], far ? PAINT : CLOTH); if (!far) { for (let k = 0; k < 8; k++) K.rod([-W + 0.05, y + 2.56, z1 - 0.2 + (z0 - z1 + 0.4) * k / 7], [W - 0.05, y + 2.56, z1 - 0.2 + (z0 - z1 + 0.4) * k / 7], 0.035, [0.52, 0.42, 0.24], WOOD, 4); K.cyl(0.42, 0.42, 0.05, 0.1, y + 0.72, -1.7, one(1.1), WOOD, 12, T); K.cyl(0.04, 0.05, 0.72, 0.1, y, -1.7, DARK, IRON, 6); for (const s of [-1, 1]) { K.box(0.40, 0.05, 0.40, 0.1 + s * 0.82, y + 0.45, -1.7, one(1), WOOD, T); K.box(0.05, 0.52, 0.40, 0.1 + s * 1.0, y + 0.72, -1.7, one(1), WOOD, T); for (const e of [-0.16, 0.16]) K.rod([0.1 + s * 0.68, y, -1.7 + e], [0.1 + s * 0.68, y + 0.45, -1.7 + e], 0.018, one(0.8), WOOD, 4, T); } } leaves(K, [-W + 0.1, W - 0.1, y + 2.30, y + 2.72, z0 - 0.15, z0 + 0.25], far ? 9 : 90, r, { size: far ? 0.34 : 0.12, bloom: PINK, much: 0.62 });
  }
  if (q.vine) leaves(K, [q.vine[0], q.vine[1], 0.2, H - 0.5, 0.02, 0.26], far ? 16 : 150, r, { size: far ? 0.34 : 0.115, bloom: PINK, much: 0.60 });
  if (far) return K;
  if (q.shelf) { K.box(q.w - 0.8, 0.07, 0.30, 0, FLOOR + 0.10, 0.15, SHADE, LIMED); for (let x = -W + 0.7; x < W - 0.5; x += 0.55) { K.cyl(0.08, 0.11, 0.18, x, FLOOR + 0.13, 0.15, POT, PAINT, 7); leaves(K, [x - 0.16, x + 0.16, FLOOR + 0.28, FLOOR + 0.58, 0.02, 0.30], 12, r, { size: 0.085, bloom: RED, much: 0.5 }); } }
  if (q.wash) washing(K, -W + 0.2, W - 0.2, H - 0.06, 0.34, r);
  // ---- what stands before it: pots, a bench, oars against the wall
  K.box(q.w - 0.1, 0.10, 0.62, 0, 0.02, 0.31, STEP, LIMED); { const x = dx > 0 || q.small !== undefined ? -W + 0.34 : W - 0.34; K.cyl(0.17, 0.24, 0.40, x, 0.06, 0.40, POT, PAINT, 9); leaves(K, [x - 0.34, x + 0.34, 0.42, 1.25, 0.10, 0.70], 46, r, { size: 0.12, bloom: PINK, much: 0.42 }); } for (const s of [0, 1]) { const x = (q.small === undefined ? W - 0.30 : W - 0.22) - s * 0.10; if (x - 0.1 > dx + dw) { K.rod([x, 0.06, 0.30], [x + 0.06, 2.25, 0.07], 0.022, one(1.0), WOOD, 5, T); K.box(0.13, 0.62, 0.025, x + 0.07, 2.35, 0.06, one(1.1), WOOD, T); } }
  void PLANT; return K;
}
export const SHED_COLOURS = [[0.030, 0.150, 0.400], [0.480, 0.040, 0.030], [0.030, 0.270, 0.300], [0.560, 0.330, 0.045], [0.055, 0.260, 0.110], [0.470, 0.140, 0.035], [0.085, 0.320, 0.480], [0.400, 0.060, 0.180]];

/** the row: houses side by side from a to b on the right of the road, their fronts o metres from its middle; leaves room where skip(s) says so. -> [{ x, z, yaw, kind, c, s }] */
export function rowOfSheds(way, a, b, o, D, skip) {
  const L = []; let s = a, last = -1, hue = 0; while (s < b) {
    let kind = Math.floor(D.rnd() * SHEDS.length); if (kind === last) kind = (kind + 1) % SHEDS.length; const w = SHEDS[kind].w, m = s + w / 2; if (skip(m, w / 2)) { s += 1; continue; } hue = (hue + 1 + Math.floor(D.rnd() * 4)) % SHED_COLOURS.length; const p = way.at(m, -o); L.push({ x: p.x, y: p.y - 0.05, z: p.z, yaw: p.yaw + Math.PI / 2, kind, c: hue, s: m }); last = kind; s += w + (D.rnd() < 0.14 ? 2.6 + 2 * D.rnd() : 0.06);
  } return L;
}
/** an olive tree in a round white tub */
export function tub(far = 0) {
  const K = new Kit(), r = dice(77), L = [0.150, 0.178, 0.092]; if (far) { K.cyl(0.36, 0.42, 0.55, 0, 0, 0, LIME, LIMED, 8); K.cyl(0.07, 0.05, 1.1, 0, 0.5, 0, [0.20, 0.16, 0.12], WOOD, 4); leaves(K, [-0.55, 0.55, 1.35, 2.25, -0.55, 0.55], 20, r, { size: 0.42, col: L }); return K; }
  K.lathe([[0.30, 0], [0.38, 0.06], [0.41, 0.46], [0.45, 0.50], [0.45, 0.58], [0.38, 0.58], [0.36, 0.52], [0.01, 0.52]], 0, 0, 0, LIME, LIMED, 18); K.pipe([[0, 0.5, 0], [0.05, 0.85, 0.03], [-0.04, 1.15, 0.01], [0.02, 1.5, -0.03]], 0.055, [0.20, 0.16, 0.12], WOOD, 6, 8);
  for (const [x, y, z, a] of [[0.24, 1.72, 0.10, 0.40], [-0.28, 1.80, -0.06, 0.42], [0.04, 2.10, 0.0, 0.44], [0.06, 1.66, -0.30, 0.34], [-0.06, 1.70, 0.30, 0.34]]) { K.rod([0.01, 1.35, 0], [x * 0.8, y - 0.1, z * 0.8], 0.022, [0.20, 0.16, 0.12], WOOD, 4); for (let i = 0; i < 4; i++) { const b = a * (1 - 0.18 * i); leaves(K, [x - b, x + b, y - a * 0.62 + 0.16 * i, y + a * 0.50, z - b, z + b], 15, r, { size: 0.105, col: L }); } } return K;
}
/** strings of lamps from the houses to poles at the edge of the quay */
export function lampStrings(way, a, b, o0, o1, step = 15, skip = () => false) { const K = new Kit(), at = (s, o, y) => { const p = way.at(s, o); return [p.x, way.at(s, 0).y + y, p.z]; }; for (let s = a; s < b; s += step) { if (skip(s)) continue; const top = at(s, o1, 4.7); K.rod(at(s, o1, -0.1), top, 0.06, [0.34, 0.235, 0.14], WOOD, 6); lights(K, top, at(s - step * 0.45, o0, 4.9), 11, 0.7); lights(K, top, at(s + step * 0.45, o0, 4.9), 11, 0.7); } return K; }
