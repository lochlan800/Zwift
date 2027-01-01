// What people have built in Blossom Valley: a village of timber houses, a gate with lanterns, a red wooden bridge far out across the lake, a round bridge to a tiny
// island, a tower of five roofs over the terraces, stone lanterns along the road and boats on the water. All of it drawn for this game.
import { CircleGeometry } from 'three';
import { Kit, PLANT } from '../world/kit.js';
import { createDrift } from './drift.js';
import { createFalls } from './falls.js';
import { ring, createGate } from './gate.js';
import { Yard, createPrint, PAINT, WOOD, METAL, CLOTH, SLATE, PRINT, TILE, THATCH, GLOW, LACQUER, STONE, PAPER, STREAM, BLOOM, DECK, roof, wall, sheet, paperLantern } from './things.js';

const TAU = Math.PI * 2, RED = [0.50, 0.060, 0.018], DARK = [0.060, 0.038, 0.026], OAK = [0.25, 0.155, 0.085], GREY = [0.235, 0.195, 0.150], ROOF = [0.070, 0.084, 0.100], STRAW = [0.205, 0.158, 0.100], ROCK = [0.285, 0.272, 0.245], GOLD = [0.78, 0.48, 0.12], WARM = [1.0, 0.62, 0.26], INDIGO = [0.020, 0.045, 0.145], CREAM = [0.74, 0.69, 0.59];
const four = (K, w, d, y, h, [front, right, back, left], o) => { wall(K, [w / 2, d / 2], [-w / 2, d / 2], y, h, front, o); wall(K, [w / 2, -d / 2], [w / 2, d / 2], y, h, right, o); wall(K, [-w / 2, -d / 2], [w / 2, -d / 2], y, h, back, o); wall(K, [-w / 2, d / 2], [-w / 2, -d / 2], y, h, left, o); return K; };
/** stones under a house: they go down far enough for sloping ground */
const plinth = (K, w, d, top, down = 1.6) => K.box(w, top + down, d, 0, (top - down) / 2, 0, ROCK, STONE);

/** a farmhouse under a deep roof of straw, a veranda along its front (front = +z) */
export function farmhouse(seed = 0, far = false) {
  const K = new Kit(), w = 9.6, d = 6.6, y = 0.55, h = 2.7; if (far) { K.box(w, h + 2, d, 0, h / 2 - 0.5, 0, [0.30, 0.25, 0.19], PAINT); return roof(K, { w: w + 3.4, d: d + 4.6, iw: w - 3.2, id: 0, y: y + h - 0.32, h: 4.4, lift: 0.10, thick: 0.50, sag: 1.06, col: STRAW, kind: THATCH, su: 2, sv: 2, under: false }); }
  plinth(K, w + 0.5, d + 0.5, 0.34);
  four(K, w, d, y - 0.15, h, seed % 2 ? ['PDDDDP', 'PWP', 'PBBPWP', 'PWPP'] : ['DDDPWP', 'PWPP', 'PWPPBP', 'PWP']);
  for (let i = 0; i < 6; i++) K.box(w + 0.3, 0.05, 0.20, 0, y - 0.10, d / 2 + 0.16 + i * 0.21, [0.30 - 0.02 * (i % 2), 0.20, 0.115], WOOD); K.box(w + 0.3, 0.10, 0.10, 0, y - 0.19, d / 2 + 1.34, DARK, WOOD);   // the veranda
  for (let i = 0; i <= 4; i++) { const x = (i / 4 - 0.5) * (w + 0.1); K.box(0.13, h + 0.15, 0.13, x, y + h / 2 - 0.15, d / 2 + 1.30, DARK, WOOD); K.box(0.11, y, 0.11, x, y / 2 - 0.15, d / 2 + 1.30, DARK, WOOD); } K.box(w + 0.3, 0.15, 0.13, 0, y + h - 0.05, d / 2 + 1.30, DARK, WOOD); K.box(1.3, 0.24, 0.5, seed % 2 ? 0 : -2.6, 0.10, d / 2 + 1.75, ROCK, STONE);
  roof(K, { w: w + 3.4, d: d + 4.6, iw: w - 3.2, id: 0, y: y + h - 0.32, h: 4.4, lift: 0.10, thick: 0.50, sag: 1.06, col: STRAW, kind: THATCH, su: 8, sv: 5, ridge: { col: [0.13, 0.100, 0.064], kind: THATCH } });
  for (let i = -3; i <= 3; i++) for (const q of [-1, 1]) K.rod([i * 0.92 + q * 0.04, y + h + 3.52, q * 0.95], [i * 0.92 + q * 0.04, y + h + 4.62, q * -0.30], 0.055, DARK, WOOD, 5);   // crossed sticks that hold the ridge
  for (const x of [-w / 2 + 0.6, w / 2 - 0.6]) paperLantern(K, x, y + h - 0.16, d / 2 + 1.30, { col: seed % 2 ? [1.0, 0.34, 0.12] : WARM });
  return K;
}
/** a house of two storeys under grey tiles, a little roof round its middle, a balcony and a shop curtain (front = +z) */
export function townhouse(seed = 0, far = false) {
  const K = new Kit(), w = 7.6, d = 6.4, y = 0.30, h = 2.75, w2 = w - 1.1, d2 = d - 1.3, y2 = y + h + 0.72, h2 = 2.25, own = [[0.72, 0.67, 0.56], [0.62, 0.40, 0.24], [0.74, 0.70, 0.62]][seed % 3];
  if (far) { const c = own.map((v) => v * 0.62); K.box(w, h + 2, d, 0, h / 2 - 0.5, 0, c, PAINT); K.box(w2, h2 + 0.8, d2, 0, y2 + h2 / 2 - 0.4, 0, c, PAINT); roof(K, { w: w + 2.5, d: d + 2.7, iw: w2 + 0.1, id: d2 + 0.1, y: y + h - 0.10, h: 0.98, lift: 0.30, thick: 0.15, col: ROOF, su: 2, sv: 1, under: false }); return roof(K, { w: w2 + 2.7, d: d2 + 2.9, iw: w2 - 0.6, id: 0, y: y2 + h2 - 0.12, h: 2.35, lift: 0.42, thick: 0.17, sag: 1.28, col: ROOF, su: 4, sv: 2, under: false }); }
  plinth(K, w + 0.4, d + 0.4, y + 0.02);
  four(K, w, d, y, h, seed % 2 ? ['GGODG', 'PWP', 'PPWP', 'PWP'] : ['WWODP', 'PWP', 'PWPP', 'PBP'], { plaster: own }); K.face([w / 2, y, d / 2 - 1.5], [-w / 2, y, d / 2 - 1.5], [-w / 2, y + h, d / 2 - 1.5], [w / 2, y + h, d / 2 - 1.5], [0.90, 0.55, 0.24], PAPER, { uv: [0, 2, 4, 0] });
  roof(K, { w: w + 2.5, d: d + 2.7, iw: w2 + 0.1, id: d2 + 0.1, y: y + h - 0.10, h: 0.98, lift: 0.30, thick: 0.15, sag: 1.2, col: ROOF, su: 9, sv: 3 });
  four(K, w2, d2, y2, h2, ['WWWW', 'PWP', 'PWPP', 'PWP'], { plaster: own }); roof(K, { w: w2 + 2.7, d: d2 + 2.9, iw: w2 - 0.6, id: 0, y: y2 + h2 - 0.12, h: 2.35, lift: 0.42, thick: 0.17, sag: 1.28, col: ROOF, su: 9, sv: 5, ridge: { ends: [0.055, 0.066, 0.080] } });
  const zb = d2 / 2 + 0.62; K.box(w2 + 0.1, 0.09, 0.75, 0, y2 + 0.16, d2 / 2 + 0.36, OAK, WOOD); for (let i = 0; i <= 12; i++) K.box(0.045, 0.62, 0.045, (i / 12 - 0.5) * w2, y2 + 0.50, zb, i % 4 ? DARK : RED, WOOD); K.box(w2 + 0.1, 0.07, 0.09, 0, y2 + 0.84, zb, seed % 2 ? RED : DARK, LACQUER);
  const x0 = -w / 2 + w * 0.4, sw = w / 5 - 0.2; for (let i = 0; i < 3; i++) K.box(sw / 3 - 0.03, 0.85, 0.02, x0 + 0.1 + sw * (i + 0.5) / 3, y + h - 0.62, d / 2 + 0.05, seed % 2 ? INDIGO : [0.42, 0.055, 0.035], CLOTH);   // the curtain over the door
  for (let i = 0; i < 4; i++) paperLantern(K, (i / 3 - 0.5) * (w + 1.2), y + h - 0.16, d / 2 + 1.05, { r: 0.20, h: 0.50, col: i % 2 ? [1.0, 0.30, 0.10] : WARM });
  return K;
}
/** an open tea house: a square roof on four posts, a bench and a low table */
export function teahouse() {
  const K = new Kit(), w = 4.4, y = 0.42; plinth(K, w + 0.5, w + 0.5, 0.30); K.box(w + 0.2, 0.10, w + 0.2, 0, y - 0.05, 0, OAK, WOOD);
  for (const x of [-1, 1]) for (const z of [-1, 1]) { K.box(0.17, 2.6, 0.17, x * w / 2, y + 1.3, z * w / 2, RED, LACQUER); paperLantern(K, x * (w / 2 + 0.75), y + 2.42, z * (w / 2 + 0.75), { r: 0.19, h: 0.46, col: [1.0, 0.36, 0.14] }); }
  for (const s of [-1, 1]) { K.box(w, 0.16, 0.13, 0, y + 2.52, s * w / 2, RED, LACQUER); K.box(0.13, 0.16, w, s * w / 2, y + 2.52, 0, RED, LACQUER); K.box(w - 0.4, 0.07, 0.42, 0, y + 0.44, s * (w / 2 - 0.35), OAK, WOOD); K.box(w, 0.07, 0.07, 0, y + 0.88, s * w / 2, DARK, WOOD); for (const x of [-1.2, 0, 1.2]) K.box(0.10, 0.42, 0.30, x, y + 0.22, s * (w / 2 - 0.35), DARK, WOOD); }
  K.cyl(0.42, 0.42, 0.06, 0, y + 0.50, 0, OAK, WOOD, 14); K.cyl(0.10, 0.10, 0.5, 0, y, 0, DARK, WOOD, 8); roof(K, { w: w + 2.9, d: w + 2.9, iw: 0.1, id: 0.1, y: y + 2.55, h: 2.0, lift: 0.55, thick: 0.15, sag: 1.5, col: ROOF, su: 9, sv: 6 });
  K.lathe([[0.16, 0], [0.24, 0.12], [0.10, 0.26], [0.17, 0.44], [0.02, 0.72]], 0, y + 4.52, 0, GOLD, METAL, 10); return K;
}
/** the tower of five roofs, 29 m high, every storey a little smaller than the one below it */
export function tower(far = false) {
  const K = new Kit();
  if (far) { let y = 1.8, w = 8.6; K.box(15, 4, 15, 0, -0.2, 0, ROCK, STONE); for (let n = 0; n < 5; n++) { const h = n ? 2.55 : 3.5, over = 3.5 - n * 0.22, last = n === 4, wn = w - 0.95; K.box(w, h + 0.6, w, 0, y + h / 2, 0, [0.46, 0.26, 0.20], PAINT); roof(K, { w: w + over * 2, d: w + over * 2, iw: last ? 0.5 : wn + 0.2, id: last ? 0.5 : wn + 0.2, y: y + h - 0.05, h: last ? 3.0 : 1.55, lift: 1.05, thick: 0.24, sag: last ? 1.6 : 1.3, col: ROOF, rim: [0.36, 0.05, 0.02], su: 6, sv: 2, under: false }); y += h + (last ? 2.9 : 1.45); w = wn; } K.rod([0, y - 0.5, 0], [0, y + 4.6, 0], 0.16, GOLD, METAL, 5); return K; }
  K.box(15, 1.9, 15, 0, 0.05, 0, ROCK, STONE); K.box(12.6, 0.8, 12.6, 0, 1.40, 0, [0.33, 0.315, 0.285], STONE); for (let s = 0; s < 4; s++) K.at(0, 0, 0, s * Math.PI / 2, () => { for (let i = 0; i < 6; i++) K.box(3.0, 0.30, 0.42, 0, 0.15 + i * 0.30 - 0.05, 9.4 - i * 0.42, [0.34, 0.325, 0.295], STONE); });
  let y = 1.8, w = 8.6; for (let n = 0; n < 5; n++) {
    const h = n ? 2.55 : 3.5, over = 3.5 - n * 0.22, bays = n < 2 ? 'PWDWP' : 'PWWP'; four(K, w, w, y, h, [bays, bays, bays, bays], { frame: RED, plaster: [0.78, 0.74, 0.66], post: 0.20 });
    if (n) for (let s = 0; s < 4; s++) K.at(0, 0, 0, s * Math.PI / 2, () => { const z = w / 2 + 0.72; K.box(w + 1.6, 0.10, 0.85, 0, y + 0.02, w / 2 + 0.38, OAK, WOOD); for (const q of [0.30, 0.66]) K.box(w + 1.5, 0.07, 0.07, 0, y + q, z, RED, LACQUER); for (let i = 0; i <= 6; i++) K.box(0.09, 0.78, 0.09, (i / 6 - 0.5) * (w + 1.44), y + 0.38, z, RED, LACQUER); });
    for (let s = 0; s < 4; s++) K.at(0, 0, 0, s * Math.PI / 2, () => { for (let i = 0; i <= 5; i++) { const x = (i / 5 - 0.5) * w; K.box(0.24, 0.22, 1.5, x, y + h + 0.06, w / 2 + 0.55, RED, LACQUER); K.box(0.34, 0.16, 0.5, x, y + h - 0.16, w / 2 + 0.25, [0.10, 0.20, 0.16], LACQUER); } });
    const wn = w - 0.95, last = n === 4; roof(K, { w: w + over * 2, d: w + over * 2, iw: last ? 0.5 : wn + 0.2, id: last ? 0.5 : wn + 0.2, y: y + h - 0.05, h: last ? 3.0 : 1.55, lift: 1.05, thick: 0.24, sag: last ? 1.6 : 1.3, col: ROOF, rim: [0.36, 0.05, 0.02], su: 11, sv: last ? 7 : 4 });
    for (const a of [-1, 1]) for (const b of [-1, 1]) { const q = w / 2 + over - 0.25; paperLantern(K, a * q, y + h + 0.72, b * q, { r: 0.20, h: 0.50, col: [1.0, 0.40, 0.14] }); }
    y += h + (last ? 2.9 : 1.45); w = wn;
  }
  K.cyl(0.30, 0.22, 0.5, 0, y, 0, GOLD, METAL, 12); K.rod([0, y, 0], [0, y + 4.6, 0], 0.06, GOLD, METAL, 8); for (let i = 0; i < 7; i++) K.cyl(0.52 - i * 0.045, 0.52 - i * 0.045, 0.07, 0, y + 0.9 + i * 0.38, 0, GOLD, METAL, 16); K.ball(0.20, 0, y + 4.15, 0, GOLD, METAL, 12, 8); K.ball(0.12, 0, y + 4.6, 0, [1, 0.75, 0.35], GLOW, 10, 6); return K;
}
/** a stone lantern by the road, 1.8 m high, a light in its box */
export function stoneLantern() {
  const K = new Kit(), hex = (r) => r; K.cyl(0.34, 0.30, 0.16, 0, -0.06, 0, ROCK, STONE, 6); K.cyl(0.26, 0.20, 0.12, 0, 0.10, 0, ROCK, STONE, 6); K.cyl(0.115, 0.105, 0.72, 0, 0.20, 0, ROCK, STONE, 8); K.cyl(0.14, 0.14, 0.07, 0, 0.52, 0, ROCK, STONE, 8); K.cyl(0.14, 0.29, 0.14, 0, 0.90, 0, ROCK, STONE, 6);
  for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * TAU, b = (i + 1.5) / 6 * TAU, r = 0.215, p = [Math.sin(a) * r, 1.04, Math.cos(a) * r], q = [Math.sin(b) * r, 1.04, Math.cos(b) * r]; K.rod(p, [p[0], 1.36, p[2]], 0.030, ROCK, STONE, 4); const m = 0.90; K.face([p[0] * m, 1.05, p[2] * m], [q[0] * m, 1.05, q[2] * m], [q[0] * m, 1.35, q[2] * m], [p[0] * m, 1.35, p[2] * m], WARM, PAPER, { uv: [0, 1, 1, 0] }); }
  K.lathe([[0.02, 1.36], [0.44, 1.345], [0.47, 1.40], [0.28, 1.50], [0.13, 1.60], [0.07, 1.63]], 0, 0, 0, ROCK, STONE, 6); K.lathe([[0.06, 1.62], [0.105, 1.69], [0.085, 1.77], [0.01, 1.86]], 0, 0, 0, ROCK, STONE, 8); return K;
}
/** a water flower, open; a good deal bigger than life, like everything in a picture book */
export function lotus(col = [0.86, 0.26, 0.42], lite = false) {
  const K = new Kit(), T = lite ? [0, 0.5, 1] : [0, 0.30, 0.64, 1], W = lite ? [0.3, 1, 0.03] : [0.26, 0.82, 1, 0.03];
  for (const [n, len, wide, lift, turn] of [[9, 0.44, 0.115, 0.24, 0], [8, 0.40, 0.110, 0.66, 0.2], [6, 0.31, 0.090, 1.08, 0.1]]) for (let i = 0; i < n; i++) { const a = turn + i / n * TAU, c = Math.cos(a), s = Math.sin(a), at = (t, w, q) => { const r = 0.03 + len * Math.cos(lift) * t, y = 0.03 + len * Math.sin(lift) * t + len * 0.20 * t * t + 0.10 * w * (q ? 1 : 1); return [s * r + c * w * q, y, c * r - s * w * q]; }; for (let k = 0; k + 1 < T.length; k++) K.face(at(T[k], wide * W[k], -1), at(T[k], wide * W[k], 1), at(T[k + 1], wide * W[k + 1], 1), at(T[k + 1], wide * W[k + 1], -1), col, BLOOM, { uv: [0, T[k + 1], 1, T[k]] }); }
  K.cyl(0.05, 0.075, 0.13, 0, 0.03, 0, [0.80, 0.55, 0.10], PAINT, 8); return K;
}
/** a round leaf on the water with its notch and a rim that bends up a little */
export function pad() { const K = new Kit(), N = 11, p = (r, i, y) => { const a = 0.16 + (TAU - 0.32) * i / N; return [Math.sin(a) * r, y, Math.cos(a) * r]; }; for (let i = 0; i < N; i++) { const c = i % 2 ? 0.92 : 1.06, g = [0.075 * c, 0.165 * c, 0.042 * c]; K.face([0, 0.030, 0.06], p(0.46, i, 0.034), p(0.46, i + 1, 0.034), [0, 0.030, 0.06], g, PLANT, { tint: 1 }); K.face(p(0.46, i, 0.034), p(0.55, i, 0.060), p(0.55, i + 1, 0.060), p(0.46, i + 1, 0.034), g.map((v) => v * 1.25), PLANT, { tint: 1 }); } return K; }
/** two strong posts, a roofed beam, two great lanterns and a board: the gate at the start. span: between the posts */
export function villageGate(span = 8.8) {
  const K = new Kit(), h = 5.5; for (const s of [-1, 1]) { const x = s * span / 2; K.box(1.0, 0.5, 1.0, x, 0.15, 0, ROCK, STONE); K.box(0.46, h, 0.46, x, h / 2, 0, RED, LACQUER); K.box(0.52, 0.34, 0.52, x, 0.62, 0, DARK, METAL); for (const z of [-1, 1]) { K.box(0.26, 3.3, 0.26, x, 1.65, z * 1.25, RED, LACQUER); K.box(0.20, 0.20, 2.7, x, 2.75, 0, RED, LACQUER); K.box(0.55, 0.12, 0.60, x, 3.34, z * 1.25, ROOF, SLATE); } paperLantern(K, s * (span / 2 - 1.5), h - 0.58, 0, { r: 0.46, h: 1.15, col: [1.0, 0.26, 0.09] }); }
  K.box(span + 2.6, 0.42, 0.40, 0, h - 0.35, 0, RED, LACQUER); K.box(span + 0.6, 0.30, 0.26, 0, h - 1.15 + 0.42, 0, RED, LACQUER); for (const x of [-3, -1.5, 1.5, 3]) K.box(0.22, 0.5, 0.24, x, h - 0.55, 0, DARK, WOOD);
  roof(K, { w: span + 4.4, d: 3.4, iw: span + 2.6, id: 0, y: h + 0.10, h: 1.25, lift: 0.50, thick: 0.18, sag: 1.4, col: ROOF, rim: [0.36, 0.05, 0.02], su: 14, sv: 4, ridge: { ends: GOLD } }); K.box(span + 1.6, 0.26, 1.5, 0, h + 0.10, 0, DARK, WOOD); return K;
}
/** a board with writing on both sides (picture: one half of the print each), hung under the gate's beam */
export function board(w = 4.6, h = 0.95, uv = [0, 0, 1, 1]) { const K = new Kit(); K.box(w + 0.16, h + 0.16, 0.10, 0, 0, 0, DARK, WOOD); for (const s of [1, -1]) K.face([-s * w / 2, -h / 2, s * 0.056], [s * w / 2, -h / 2, s * 0.056], [s * w / 2, h / 2, s * 0.056], [-s * w / 2, h / 2, s * 0.056], [1, 1, 1], PRINT, { uv }); return K; }

/** a wooden bridge that follows the road from a to b, in parts of about 60 m: planks, red rails, piles in the water, lanterns on its posts.
 *  water: how high it stands; foot(x, z): the bed of the lake; -> [{ kit, posts, x, z }], lamps: where its lanterns are. (posts: apart, because they throw no shadow: one bar
 *  after the other across the boards flickers in front of whoever rides there. The long shadows of the rails lie still) */
export function bridge(way, a, b, { width = 7.3, water, foot, lamp = 18, step = 3, rise = null }) {
  const parts = [], lamps = [], n = Math.max(1, Math.round((b - a) / 60)), half = width / 2, at = (s, o) => { const p = way.at(s, o); return rise ? { ...p, y: p.y + rise(s) } : p; };
  for (let k = 0; k < n; k++) {
    const s0 = a + (b - a) * k / n, s1 = a + (b - a) * (k + 1) / n, K = new Kit(), N = new Kit(), m = Math.max(2, Math.round((s1 - s0) / 1.5)), deck = [], O = [half, half / 2, 0, -half / 2, -half];
    for (let i = 0; i <= m; i++) deck.push(O.map((o) => { const p = at(s0 + (s1 - s0) * i / m, o); return [p.x, p.y, p.z]; })); sheet(K, deck, GREY, DECK, (i, j) => [O[i], s0 - a + (s1 - s0) * j / m]);   // (boards along the road: laid across it they flicker in front of whoever rides over them)
    const g = Math.max(1, Math.round((s1 - s0) / step)), strip = (o0, y0, o1, y1, col, kind) => { const A = [], B = []; for (let i = 0; i <= g; i++) { const s = s0 + (s1 - s0) * i / g, p = at(s, o0), q = at(s, o1); A.push([p.x, p.y + y0, p.z]); B.push([q.x, q.y + y1, q.z]); } sheet(K, [A, B], col, kind, (i, j) => [i * step, j * 0.3], { smooth: false }); };
    strip(half - 0.1, -0.05, -half + 0.1, -0.05, [0.05, 0.04, 0.032], WOOD);
    for (const s of [1, -1]) {
      const o = s * half, rail = (y, w, h, col) => { strip(o - w, y + h, o + w, y + h, col, LACQUER); strip(o - w, y, o - w, y + h, col, LACQUER); strip(o + w, y, o + w, y + h, col, LACQUER); strip(o - w, y, o + w, y, col, LACQUER); };
      rail(-0.34, 0.11, 0.37, DARK); rail(1.00, 0.060, 0.085, RED); rail(0.56, 0.038, 0.060, RED);
      for (let i = 0; i < g; i++) {
        const u = s0 + (s1 - s0) * i / g, p = at(u, o), big = i % 2 === 0; N.at(p.x, p.y, p.z, p.yaw, () => {
          N.box(big ? 0.20 : 0.11, big ? 1.28 : 1.02, big ? 0.20 : 0.11, 0, big ? 0.55 : 0.50, 0, RED, LACQUER); if (big) { N.lathe([[0.115, 1.19], [0.125, 1.25], [0.07, 1.29], [0.115, 1.36], [0.10, 1.44], [0.01, 1.54]], 0, 0, 0, DARK, METAL, 8); N.box(0.24, 0.09, 0.24, 0, 1.15, 0, DARK, METAL); }
        });
        if (big && i % 4 === 0) { const e = foot ? foot(p.x, p.z) : water - 3; K.cyl(0.17, 0.15, p.y - e + 0.2, p.x, e - 0.3, p.z, [0.115, 0.085, 0.062], WOOD, 7); if (s > 0) { const q = at(u, -o); K.rod([p.x, p.y - 0.30, p.z], [q.x, q.y - 0.30, q.z], 0.14, DARK, WOOD, 5, { caps: true }); } }
      }
      for (let u = Math.ceil(s0 / lamp) * lamp; u < s1; u += lamp) { const p = at(u + (s > 0 ? 0 : lamp / 2), o + s * 0.02); if (u + (s > 0 ? 0 : lamp / 2) < b - 1) lamps.push({ x: p.x, y: p.y, z: p.z, yaw: p.yaw }); }
    }
    const mid = at((s0 + s1) / 2, 0); parts.push({ kit: K, posts: N, x: mid.x, z: mid.z });
  }
  return { parts, lamps };
}
/** the lantern on a bridge post: a little house of paper on a stalk */
export function postLantern() {
  const K = new Kit(), y = 1.42; K.box(0.10, 0.34, 0.10, 0, y - 0.05, 0, RED, LACQUER); K.box(0.34, 0.05, 0.34, 0, y + 0.13, 0, DARK, WOOD); K.box(0.235, 0.36, 0.235, 0, y + 0.335, 0, WARM, PAPER); for (const x of [-1, 1]) for (const z of [-1, 1]) K.box(0.030, 0.40, 0.030, x * 0.13, y + 0.34, z * 0.13, DARK, WOOD); roof(K, { w: 0.56, d: 0.56, iw: 0.03, id: 0.03, y: y + 0.53, h: 0.20, lift: 0.05, thick: 0.03, sag: 1.4, col: DARK, kind: WOOD, su: 4, sv: 2, under: false }); K.ball(0.035, 0, y + 0.76, 0, GOLD, METAL, 6, 4); return K;
}
/** the round bridge: half a circle over the water, which with its mirror image makes a whole one. Along z, `span` long */
export function moonBridge(span = 9.0, rise = 3.7, w = 1.9) {
  const K = new Kit(), N = 34, pt = (t) => { const a = Math.PI * (t * 0.94 + 0.03); return [-Math.cos(a) * span / 2, Math.sin(a) * rise]; }; const half = w / 2;
  for (let i = 0; i < N; i++) { const [z0, y0] = pt(i / N), [z1, y1] = pt((i + 0.94) / N), c = 0.85 + 0.3 * ((i * 0.618) % 1); K.face([half, y0, z0], [-half, y0, z0], [-half, y1, z1], [half, y1, z1], [0.30 * c, 0.20 * c, 0.12 * c], WOOD, { uv: [0, i * 0.4, w, i * 0.4 + 0.3] }); }
  for (const s of [-1, 1]) {
    const line = (dy, r, col, kind) => { const P = []; for (let i = 0; i <= 18; i++) { const [z, y] = pt(i / 18); P.push([s * half, y + dy, z]); } K.pipe(P, r, col, kind, 6, 40); }; line(-0.10, 0.13, RED, LACQUER); line(0.92, 0.065, RED, LACQUER); line(0.50, 0.040, RED, LACQUER);
    for (let i = 0; i <= 10; i++) { const [z, y] = pt(i / 10), end = i === 0 || i === 10; K.box(end ? 0.22 : 0.10, end ? 1.5 : 1.05, end ? 0.22 : 0.10, s * half, y + (end ? 0.35 : 0.42), z, RED, LACQUER); if (end) K.lathe([[0.13, 1.10], [0.14, 1.16], [0.08, 1.20], [0.13, 1.28], [0.11, 1.37], [0.01, 1.48]], s * half, y, z, GOLD, METAL, 10); }
  }
  for (const t of [0.24, 0.76]) { const [z, y] = pt(t); for (const s of [-1, 1]) K.cyl(0.10, 0.10, y + 2.2, s * (half - 0.12), -2.2, z, RED, LACQUER, 8); K.rod([-half, y * 0.45, z], [half, y * 0.45, z], 0.07, RED, LACQUER, 6); }
  return K;
}
/** a wooden boat, 5.6 m long, its bow towards +z, a lantern on a bent pole at the stern (the water at y = 0) */
export function boat() {
  const K = new Kit(), N = 12, out = [], in_ = [], w = (t) => 0.66 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + 0.84 * (1 - t)) * 0.5), 0.9) * (t > 0.97 ? 0.35 : 1), y = (t) => 0.30 + 0.46 * Math.pow(Math.abs(t - 0.42) / 0.58, 2.4);
  for (let i = 0; i <= N; i++) { const t = i / N, z = (t - 0.45) * 5.6, a = w(t), h = y(t), low = -0.16 + 0.34 * Math.pow(Math.abs(t - 0.45) / 0.55, 3); const row = (k, d) => [[-a * k, h, z], [-a * k * 0.94, h * 0.45, z], [-a * k * 0.70, low + d, z], [0, low + d - 0.03, z], [a * k * 0.70, low + d, z], [a * k * 0.94, h * 0.45, z], [a * k, h, z]]; out.push(row(1, 0)); in_.push(row(0.93, 0.06)); }
  sheet(K, out, [0.17, 0.10, 0.058], WOOD, (i, j) => [j * 0.47, i * 0.3]); sheet(K, in_, [0.27, 0.175, 0.10], WOOD, (i, j) => [j * 0.47, i * 0.3], { flip: true }); const rim = (s) => out.map((r) => { const p = r[s < 0 ? 0 : 6]; return [p[0], p[1] + 0.015, p[2]]; }); for (const s of [-1, 1]) K.pipe(rim(s), 0.038, RED, LACQUER, 5, 20);
  for (const z of [-1.2, 0.5]) K.box(1.12, 0.05, 0.30, 0, 0.20, z, OAK, WOOD); K.pipe([[0, 0.05, -2.0], [0, 1.6, -2.15], [0, 2.15, -1.85], [0, 2.18, -1.45]], 0.028, DARK, WOOD, 5, 14); paperLantern(K, 0, 2.18, -1.45, { r: 0.21, h: 0.48, col: [1.0, 0.44, 0.16] }); K.rod([0.55, 0.42, -1.4], [0.9, 0.35, 1.5], 0.022, OAK, WOOD, 5); return K;
}
/** a lantern that drifts on the water: a small box of lit paper on a raft */
export function floating() { const K = new Kit(); K.box(0.34, 0.05, 0.34, 0, 0.03, 0, OAK, WOOD); K.box(0.22, 0.26, 0.22, 0, 0.19, 0, [1.0, 0.56, 0.22], PAPER); for (const x of [-1, 1]) for (const z of [-1, 1]) K.box(0.018, 0.29, 0.018, x * 0.112, 0.20, z * 0.112, DARK, WOOD); return K; }
/** a pole with three fish of cloth that swim in the wind. They stream towards +z */
export function fishPole(seed = 0) {
  const K = new Kit(), H = 7.6, C = [[[0.035, 0.045, 0.090], [0.72, 0.70, 0.66]], [[0.60, 0.075, 0.035], [0.84, 0.74, 0.60]], [[0.045, 0.16, 0.40], [0.72, 0.78, 0.80]], [[0.74, 0.34, 0.05], [0.84, 0.78, 0.62]]]; K.cyl(0.07, 0.045, H, 0, 0, 0, OAK, WOOD, 8); K.ball(0.13, 0, H + 0.08, 0, GOLD, METAL, 10, 8);
  for (let n = 0; n < 3; n++) {
    const L = 2.7 - n * 0.45, eye = Array.from({ length: 60 }, (q, i) => (i % 2 ? n : L * 0.13)), R = 0.30 - n * 0.045, y = H - 0.55 - n * 0.95, [dark, pale] = C[(n + seed) % 4], rows = [], M = 10, S = 10; for (let j = 0; j <= M; j++) { const t = j / M, r = t < 0.72 ? R * (0.78 + 0.30 * Math.sin(Math.PI * Math.min(1, t / 0.72) * 0.9)) * (1 - 0.55 * Math.max(0, (t - 0.45) / 0.27)) : R * (0.42 + 1.3 * (t - 0.72)); const row = []; for (let i = 0; i <= S; i++) { const a = i / S * TAU; row.push([Math.cos(a) * r * (t > 0.74 ? 0.35 : 1), y + Math.sin(a) * r, 0.12 + t * L]); } rows.push(row); }
    for (let j = 0; j < M; j++) { const c = j % 2 ? dark : j > 6 ? dark : pale; sheet(K, [rows[j], rows[j + 1]], j === 0 ? [0.82, 0.80, 0.76] : c, STREAM, (i, q) => [(j + q) / M * L, n]); } for (const s of [-1, 1]) { K.add(discOf(0.085 - n * 0.01), [0.86, 0.84, 0.80], STREAM, { ry: s * Math.PI / 2, x: s * (R * 0.97), y: y + 0.06, z: 0.12 + L * 0.13, uv: eye }); K.add(discOf(0.045), [0.02, 0.02, 0.02], STREAM, { ry: s * Math.PI / 2, x: s * (R * 0.985), y: y + 0.06, z: 0.12 + L * 0.13, uv: eye }); }
    K.rod([0, y + R * 0.7, 0], [0, y + R * 0.5, 0.14], 0.012, DARK, WOOD, 4);
  }
  return K;
}
const discOf = (r) => new CircleGeometry(r, 10);
/** a post for the strings of lanterns */
export function stringPost(h = 4.9) { const K = new Kit(); K.cyl(0.11, 0.08, h, 0, -0.3, 0, DARK, WOOD, 8); K.lathe([[0.10, 0], [0.11, 0.07], [0.03, 0.12], [0.08, 0.20], [0.01, 0.30]], 0, h - 0.3, 0, GOLD, METAL, 8); K.cyl(0.22, 0.18, 0.35, 0, -0.1, 0, ROCK, STONE, 8); return K; }
/** lanterns on a line that hangs between two points; -> where they are */
export function lanternString(a, b, n, sag = 0.7) { const at = [], line = []; for (let i = 0; i <= n * 2; i++) { const t = i / (n * 2), p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; line.push(p); if (i % 2) at.push({ x: p[0], y: p[1], z: p[2], yaw: i }); } return { at, line }; }
export const hungLantern = (col = WARM) => paperLantern(new Kit(), 0, 0, 0, { r: 0.20, h: 0.44, col });

// ---------------------------------------------------------------- putting it up

/** ctx: { scene, hf, cfg, heightTex, rest }. -> step(dt), draw(camera), hide: what has its own image in the water, gate */
export async function build(G, { scene, hf, cfg, heightTex, rest = async () => {} }) {
  const T = G.things, { way, S, LAKE, FALL, H: land } = G, lite = cfg.lite || cfg.tier === 'low', at = (x, z) => hf.sample(x, z), print = createPrint([{ text: 'BLOSSOM VALLEY', sub: 'LEVEL 1' }]), Y = new Yard({ scene, level: LAKE, print: print.texture }), stand = (q, more) => ({ ...q, y: at(q.x, q.z), ...more });
  // the village
  const kinds = new Map(); for (const q of T.houses) { const k = q.kind + q.seed; if (!kinds.has(k)) kinds.set(k, []); kinds.get(k).push({ x: q.x, y: q.y, z: q.z, yaw: q.yaw }); }
  for (const [k, list] of kinds) { const make = k.startsWith('farm') ? farmhouse : townhouse, seed = +k.slice(-1); Y.many(make(seed), list, { near: 330, name: k }); Y.many(make(seed, true), list, { from: 330, near: 1500, shadow: false, name: k + ' far' }); await rest(); }
  const g = T.gate, gy = way.at(S.start, 0).y + 0.05; Y.many(villageGate(8.8), [{ x: g.x, y: gy, z: g.z, yaw: g.yaw }], { near: 500, name: 'start gate' }); Y.many(board(4.4, 0.90, print.uv[0]), [{ x: g.x, y: gy + 4.28, z: g.z, yaw: g.yaw + Math.PI }], { near: 300, shadow: false, name: 'board' });
  const tops = T.posts.map((q) => [q.x, way.at(S.start, 0).y * 0 + at(q.x, q.z) + 5.45, q.z]); Y.many(stringPost(5.9), T.posts.map((q) => stand(q)), { near: 260, name: 'posts' });
  { const K = new Kit(), hung = [[], []]; for (let i = 0; i + 1 < tops.length; i++) { const { at: L, line } = lanternString(tops[i], tops[i + 1], lite ? 5 : 8, 0.34); K.pipe(line, 0.012, DARK, WOOD, 4, 16); L.forEach((q, k) => hung[(i + k) % 2].push(q)); } Y.put(K, { shadow: false, near: 200, name: 'strings' }); hung.forEach((L, i) => Y.many(hungLantern(i ? [1.0, 0.30, 0.10] : WARM), L, { near: 260, name: 'lanterns' })); }
  for (let i = 0; i < 4; i++) { const L = T.fish.filter((q) => q.seed === i).map((q) => stand(q, { yaw: 1.05 })); if (L.length) Y.many(fishPole(i), L, { near: 330, name: 'cloth fish' }); } await rest();
  // along the road
  Y.many(stoneLantern(), T.stone.map((q) => stand(q)), { near: lite ? 120 : 190, name: 'stone lanterns', part: 12 });
  // by the lake
  const low = LAKE + 0.30; Y.many(moonBridge(), [{ x: T.arch.x, y: low, z: T.arch.z, yaw: T.arch.yaw }], { twin: true, near: 620, name: 'round bridge' }); Y.many(teahouse(), T.teas.map((q) => ({ x: q.x, y: q.y, z: q.z, yaw: q.yaw })), { near: 420, name: 'tea houses' });
  Y.many(boat(), T.boats.map((q) => ({ ...q, y: LAKE })), { twin: true, near: 380, part: 3, name: 'boats' }); Y.many(floating(), T.lights.filter((q, i) => !lite || i % 2).map((q) => ({ ...q, y: LAKE })), { twin: true, near: 260, shadow: false, name: 'floating lights', part: 30 }); await rest();
  const long = bridge(way, S.pier - 3, S.isle + 3, { water: LAKE, foot: at }), small = bridge(way, S.bridge - 14, S.bridge + 14, { water: LAKE + 3, foot: at, lamp: 9 }); for (const [B, twin] of [[long, true], [small, false]]) { for (const p of B.parts) { Y.put(p.kit, { twin, near: 760, name: 'bridge' }); Y.put(p.posts, { twin, shadow: false, near: 760, name: 'bridge posts' }); await rest(); } Y.many(postLantern(), B.lamps, { twin, near: lite ? 150 : 300, name: 'bridge lanterns', part: 8 }); }
  // lotus on the lake, left and right of the long bridge (they open as you come) and round the little island
  { let q = 4711; const rnd = () => ((q = (q * 16807) % 2147483647) / 2147483647), flowers = [[], [], []], leaves = [], wet = (x, z) => at(x, z) < LAKE - 0.45, bed = (x, z, n, R, far) => { for (let i = 0; i < n * 2.6; i++) { const a = rnd() * TAU, d = R * 1.35 * Math.sqrt(rnd()), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (wet(px, pz) && far(px, pz)) leaves.push({ x: px, y: LAKE, z: pz, yaw: rnd() * TAU, s: 0.8 + 0.9 * rnd(), c: [0.75 + 0.5 * rnd(), 0.8 + 0.4 * rnd(), 0.8 + 0.3 * rnd()] }); } for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = R * Math.sqrt(rnd()), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (wet(px, pz) && far(px, pz)) flowers[Math.floor(rnd() * 3)].push({ x: px, y: LAKE + 0.02 + 0.10 * rnd(), z: pz, yaw: rnd() * TAU, s: 1.15 + 0.85 * rnd() }); } };
    for (const side of [1, -1]) for (let s = S.pier + 8 + rnd() * 8; s < S.isle - 6; s += (lite ? 22 : 13) + 9 * rnd()) { const o = side * (6.6 + 10 * rnd() * rnd()), p = way.at(s, o), m = way.at(s, 0), ux = Math.sin(m.yaw), uz = Math.cos(m.yaw); bed(p.x, p.z, 5 + Math.floor(5 * rnd()), 3.2, (x, z) => { const a = (x - m.x) * ux + (z - m.z) * uz, e = way.at(s + a, 0); return Math.hypot(x - e.x, z - e.z) > 4.7; }); }
    for (let i = 0; i < (lite ? 5 : 9); i++) { const a = rnd() * TAU, d = 13 + 9 * rnd(); bed(T.arch.x + Math.cos(a) * d, T.arch.z + Math.sin(a) * d, 6, 3.0, (x, z) => Math.hypot(x - T.arch.x, z - T.arch.z) > 9); }
    const P = { near: lite ? 110 : 190, shadow: false, part: 40 }; [[0.86, 0.24, 0.42], [0.90, 0.50, 0.62], [0.88, 0.80, 0.74]].forEach((c, i) => flowers[i].length && Y.many(lotus(c, lite), flowers[i], { ...P, name: 'lotus' })); Y.many(pad(), leaves, { ...P, near: lite ? 90 : 150, name: 'lotus leaves', part: 60 }); await rest(); }
  // the tower of five roofs
  const t = [{ x: T.tower.x, y: T.tower.y, z: T.tower.z, yaw: T.tower.yaw }]; Y.many(tower(), t, { near: 420, name: 'tower' }); await rest(); Y.many(tower(true), t, { from: 420, near: 3000, name: 'tower far', shadow: false }); await rest();
  // the waterfall: it shoots over the lip and comes down in front of the rock
  const falls = [[FALL.x, 9.5, 4.2], [FALL.x - 15, 2.6, 2.8], [FALL.x + 13.5, 3.4, 3.2]].map(([x, w, v], q) => {
    let zt = FALL.z + 34; const foot = at(x, zt); let top = zt; for (let z = zt; z > zt - 90; z -= 1) if (at(x, z) > foot + 24) { top = z; break; } for (let k = 0; k < 14 && at(x, top - 1) > at(x, top) + 0.5; k++) top -= 1;
    const y0 = at(x, top) + 0.35, yb = (q ? at(x, top + 15) : LAKE + 8.1) + 0.1, N = 16, M = q ? 5 : 11, time = Math.sqrt((y0 - yb) / 4.9), lines = []; for (let j = 0; j <= N; j++) { const s = j / N, tau = s * time, row = []; for (let i = 0; i < M; i++) { const u = i / (M - 1) * 2 - 1, px = x + u * w / 2 * (1 + 0.16 * s), z = top + v * tau + 0.5 * Math.cos(u * 2.2), y = y0 - 4.9 * tau * tau; row.push([px, Math.max(y, at(px, z) + 0.25), z]); } lines.push(row); }
    lines.unshift(lines[0].map(([a, b, c]) => [a, b + 0.1, c - 3])); const e = lines[N >> 0][M >> 1]; return { lines, foot: { x, y: yb, z: e[2] + 1, r: q ? 3.2 : 8 } };
  }); const fall = createFalls({ scene, falls, cfg });
  // petals in the air, most of them under the trees
  const drift = createDrift({ scene, cfg, heightTex, level: LAKE, n: 1500, size: 0.040, much: 'float driftMuch(vec2 p) { return 0.07 + 0.93 * smoothstep(0.02, 0.75, textureLod(uSoil, gridUV(p), 0.0).r); }', c0: [0.86, 0.44, 0.57], c1: [0.94, 0.74, 0.79] });
  // the gate to the next world
  const r = T.ring, ry = way.at(S.gate, 0).y + 4.25, where = { x: r.x, y: ry, z: r.z, yaw: r.yaw }; Y.many(ring({ flower: [5, [0.80, 0.40, 0.52], [0.80, 0.55, 0.16]] }), [where], { twin: true, near: 1500, name: 'ring' }); const gate = createGate({ scene, at: where, cfg }); await rest();
  console.info('things', Y.list.length, 'parts,', Math.round(Y.list.reduce((n, q) => n + q.m.geometry.attributes.position.count / 3 * (q.m.count || 1), 0) / 1000), 'thousand triangles');
  const k = lite ? 0.75 : 1; return { yard: Y, gate, fall, drift, hide: [...Y.mirrored, gate.group, drift.mesh], step(dt) { drift.step(dt); fall.step(dt); gate.step(dt); }, draw(camera, tall) { Y.update(camera, k); drift.draw(camera, tall); } };
}
