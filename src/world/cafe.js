import * as THREE from 'three';
import { sent } from '../render/diet.js';
import { Kit, Stand, kitMaterial, PAINT, WOOD, METAL, CLOTH, PLANT, LIGHT, GLAZE, PRINT, IRON, SLATE } from './kit.js';
import { blossomMound } from './flowers.js';
import { plainBike } from '../ride/bike.js';
import { pavementBoard, boardMaterial } from './boards.js';
import { stall } from './stalls.js';

// =====================================================================================
// Sitting outside: cafe terraces in the yards beside the High Street, with sunshades, small tables, folding chairs, troughs of flowers,
// strings of warm bulbs, a coffee trailer and bikes in a rack; benches with tables in front of the pubs. All shapes and names are our own.
// People sit there, drink, talk to each other and wave when the rider comes past (crowd.js: seated).
// =====================================================================================
export const SEATS = { low: 8, medium: 18, high: 30 };
const PI = Math.PI, TAU = PI * 2, SERIF = 'Georgia, "Times New Roman", serif', HAND = '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Trebuchet MS", cursive';
const ONE = [1, 1, 1], CREAM = [0.70, 0.64, 0.50], TEAK = [0.36, 0.20, 0.095], BLACK = [0.022, 0.023, 0.025], STEEL = [0.62, 0.63, 0.64], CHINA = [0.80, 0.79, 0.75], WARM = [1.0, 0.60, 0.24];
const lin = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };

// ---- what is written on the trailer and on its menu
let picture = null;
const AT = { name: [0, 0, 1, 0.25], side: [0, 0.25, 1, 0.4375], menu: [0, 0.4375, 0.36, 1], cakes: [0.36, 0.4375, 0.72, 1], stall: [0, 1, 2].map((i) => [0.722, 0.4375 + i * 0.1875, 0.998, 0.4375 + (i + 1) * 0.1875 - 0.012]) };
function paint() {
  if (picture) return picture; const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  const say = (t, x, y, f, col, max = 0) => { g.font = f; g.fillStyle = col; if (max) g.fillText(t, x, y, max); else g.fillText(t, x, y); };
  g.fillStyle = '#efe6cf'; g.fillRect(0, 0, W, 128); g.strokeStyle = '#1f4a43'; g.lineWidth = 5; g.strokeRect(12, 12, W - 24, 104); say('SECOND WIND', W / 2, 68, `bold 84px ${SERIF}`, '#1f4a43', 720); say('coffee', 104, 66, `italic bold 38px ${SERIF}`, '#c4512a'); say('& cake', W - 104, 66, `italic bold 38px ${SERIF}`, '#c4512a');
  g.fillStyle = '#fff'; g.fillRect(0, 128, W, 96); say('fresh coffee  ·  warm cake  ·  bikes welcome', W / 2, 178, `italic bold 44px ${SERIF}`, '#8a8372', 960);
  g.fillStyle = '#1b1f1e'; g.fillRect(0, 224, W, 288); const w = '#e9ebe4', y = '#f0cf6a', p = '#eda0ab';
  const list = (x0, head, rows, col) => { say(head, x0 + 184, 262, `bold 42px ${HAND}`, col, 330); rows.forEach(([a, b], i) => { g.textAlign = 'left'; say(a, x0 + 26, 314 + i * 38, `30px ${HAND}`, w, 240); g.textAlign = 'right'; say(b, x0 + 344, 314 + i * 38, `bold 30px ${HAND}`, col); g.textAlign = 'center'; }); };
  list(0, 'Coffee', [['flat white', '2.80'], ['latte', '3.00'], ['black', '2.20'], ['hot chocolate', '3.10'], ['pot of tea', '1.90']], y); list(368, 'Cake', [['parkin', '2.40'], ['lemon slice', '2.60'], ['flapjack', '2.20'], ['carrot cake', '2.90'], ['fat rascal', '2.50']], p);
  ['FRUIT & VEG', 'FLOWERS', 'FRESH BREAD'].forEach((s, i) => { const Y = 224 + i * 96; g.fillStyle = ['#23452f', '#5a2140', '#5b3417'][i]; g.fillRect(737, Y, 287, 92); g.strokeStyle = '#d8c08a'; g.lineWidth = 3; g.strokeRect(744, Y + 7, 273, 78); say(s, 880, Y + 49, `bold 40px ${SERIF}`, '#f3e7c8', 250); });
  picture = new THREE.CanvasTexture(c); picture.colorSpace = THREE.SRGBColorSpace; picture.flipY = false; picture.anisotropy = 8; picture.generateMipmaps = true; picture.minFilter = THREE.LinearMipmapLinearFilter; return sent(picture);
}

// ---- things
const mound = (K, o, k = 1) => { const g = blossomMound(o), P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, m = K.stack, v = new THREE.Vector3(), n = new THREE.Vector3(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); n.fromBufferAttribute(N, i); if (m) { v.applyMatrix4(m); n.transformDirection(m); } K.p.push(v.x, v.y, v.z); K.n.push(n.x, n.y, n.z); K.c.push(C.getX(i) * k, C.getY(i) * k, C.getZ(i) * k); K.k.push(PLANT, 0, 0, 0); } };

/** a sunshade 2.75 m across: eight ribs, the cloth hangs a little between them, scalloped edge. stripes: every other piece is cream */
export function sunshade(stripes) {
  const K = new Kit(), R = 1.38, N = 8, top = 2.70, rim = 2.14, V = 0.17, rib = (i) => [Math.sin((i + 0.5) / N * TAU), Math.cos((i + 0.5) / N * TAU)];
  for (let i = 0; i < N; i++) {
    const a = rib(i), b = rib(i + 1), tint = !stripes || i % 2 === 0, S = 6, T = [0.05, 0.35, 0.68, 1], g = new THREE.BufferGeometry(), P = [], I = [];
    for (const t of T) for (let s = 0; s <= S; s++) { const u = s / S, w = 4 * u * (1 - u), k = R * t * (1 - 0.045 * w * t); P.push((a[0] * (1 - u) + b[0] * u) * k, top - (top - rim) * Math.pow(t, 1.15) - 0.035 * w * t, (a[1] * (1 - u) + b[1] * u) * k); }
    for (let r = 0; r + 1 < T.length; r++) for (let s = 0; s < S; s++) { const q = r * (S + 1) + s; I.push(q, q + S + 1, q + 1, q + 1, q + S + 1, q + S + 2); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); K.add(g, tint ? ONE : CREAM, CLOTH, { tint });
    const e = new THREE.BufferGeometry(), Q = [], J = [], n = 12, m = (T.length - 1) * (S + 1); for (let s = 0; s <= n; s++) { const u = s / n, x = u * S, f = Math.min(S - 1, Math.floor(x)), h = x - f, at = (c) => P[(m + f) * 3 + c] * (1 - h) + P[(m + f + 1) * 3 + c] * h, X = at(0), Y = at(1), Z = at(2), d = V * (0.62 + 0.38 * Math.abs(Math.sin(u * PI * 2))); Q.push(X, Y, Z, X * 1.018, Y - d, Z * 1.018); if (s < n) J.push(s * 2, s * 2 + 1, s * 2 + 2, s * 2 + 2, s * 2 + 1, s * 2 + 3); }
    e.setAttribute('position', new THREE.Float32BufferAttribute(Q, 3)); e.setIndex(J); e.computeVertexNormals(); K.add(e, tint ? [0.94, 0.94, 0.94] : CREAM, CLOTH, { tint });
    const c = [a[0] * R * 0.985, rim - 0.018, a[1] * R * 0.985]; K.rod([0, top - 0.05, 0], c, 0.0085, TEAK, WOOD, 4); K.rod([a[0] * 0.03, 1.80, a[1] * 0.03], [c[0] * 0.55, top - (top - rim) * 0.52 - 0.02, c[2] * 0.55], 0.007, TEAK, WOOD, 4);
  }
  K.cyl(0.025, 0.021, 2.66, 0, 0.06, 0, TEAK, WOOD, 10); K.cyl(0.045, 0.045, 0.07, 0, 1.76, 0, BLACK, IRON, 10); K.ball(0.036, 0, top + 0.055, 0, TEAK, WOOD, 10, 8); K.cyl(0.05, 0.03, 0.03, 0, top + 0.005, 0, BLACK, IRON, 10);
  K.lathe([[0, 0], [0.28, 0], [0.285, 0.03], [0.24, 0.06], [0.07, 0.085], [0.045, 0.11], [0.042, 0.30], [0.034, 0.31]], 0, 0, 0, BLACK, IRON, 20); return K.done();
}

/** a folding chair looking along +z; the seat 0.465 m up. The metal takes the colour of the thing */
function chair() {
  const K = new Kit(), t = { tint: true };
  for (const s of [-1, 1]) {
    K.pipe([[s * 0.195, 0, 0.21], [s * 0.195, 0.44, 0.00], [s * 0.19, 0.84, -0.215]], 0.0095, ONE, IRON, 6, 5, t); K.pipe([[s * 0.17, 0, -0.23], [s * 0.17, 0.445, 0.19]], 0.0095, ONE, IRON, 6, 1, t);
    K.box(0.016, 0.018, 0.40, s * 0.17, 0.447, 0.0, ONE, IRON, t);
  }
  K.rod([-0.17, 0.09, -0.185], [0.17, 0.09, -0.185], 0.007, ONE, IRON, 5, t); K.rod([-0.195, 0.10, 0.165], [0.195, 0.10, 0.165], 0.007, ONE, IRON, 5, t);
  for (let i = 0; i < 6; i++) K.box(0.385, 0.017, 0.054, 0, 0.463, -0.165 + i * 0.068, TEAK, WOOD); for (const [y, z] of [[0.66, -0.128], [0.755, -0.176]]) K.box(0.40, 0.062, 0.016, 0, y, z, TEAK, WOOD, { rx: -0.47 }); return K.done();
}

/** a round table with what people left on it */
function table(kind) {
  const K = new Kit(), y = 0.735, on = (x, z, f) => K.at(x, y, z, 0, f); K.lathe([[0, 0], [0.355, 0], [0.365, 0.006], [0.365, 0.020], [0.355, 0.026], [0, 0.026]], 0, y - 0.026, 0, TEAK, WOOD, 28); K.lathe([[0.366, 0.002], [0.372, 0.004], [0.372, 0.022], [0.366, 0.024]], 0, y - 0.026, 0, BLACK, IRON, 28);
  K.cyl(0.026, 0.026, 0.62, 0, 0.09, 0, BLACK, IRON, 10); K.cyl(0.07, 0.03, 0.03, 0, 0.68, 0, BLACK, IRON, 10); for (let i = 0; i < 4; i++) { const a = (i + 0.5) / 4 * TAU, s = Math.sin(a), c = Math.cos(a); K.pipe([[s * 0.02, 0.14, c * 0.02], [s * 0.12, 0.10, c * 0.12], [s * 0.29, 0.02, c * 0.29]], 0.013, BLACK, IRON, 5, 5); K.cyl(0.022, 0.018, 0.014, s * 0.29, 0, c * 0.29, BLACK, IRON, 8); }
  const cup = (x, z, col) => on(x, z, () => { K.lathe([[0, 0], [0.045, 0.002], [0.072, 0.012], [0.070, 0.014], [0.044, 0.006]], 0, 0, 0, CHINA, GLAZE, 14); K.lathe([[0.02, 0.006], [0.030, 0.012], [0.040, 0.045], [0.042, 0.066], [0.038, 0.064]], 0, 0, 0, CHINA, GLAZE, 12); K.cyl(0.038, 0.038, 0.002, 0, 0.056, 0, col, GLAZE, 10); K.add(new THREE.TorusGeometry(0.016, 0.004, 4, 8, 4.2), CHINA, GLAZE, { x: 0.050, y: 0.038, z: 0, rz: -2.1 }); });
  const plate = (x, z, col, top) => on(x, z, () => { K.lathe([[0, 0], [0.06, 0.002], [0.098, 0.014], [0.095, 0.016], [0.058, 0.007], [0, 0.007]], 0, 0, 0, CHINA, GLAZE, 16); K.box(0.075, 0.042, 0.05, 0.004, 0.028, 0, col, SLATE, { ry: 0.6 }); K.box(0.075, 0.010, 0.05, 0.004, 0.054, 0, top, SLATE, { ry: 0.6 }); });
  if (kind === 0) { cup(0.02, 0.24, [0.10, 0.045, 0.02]); cup(-0.03, -0.24, [0.30, 0.17, 0.09]); plate(0.17, 0.03, [0.42, 0.20, 0.07], [0.72, 0.62, 0.42]); }
  else { cup(0.22, 0.10, [0.08, 0.035, 0.015]); plate(-0.16, -0.16, [0.16, 0.06, 0.03], [0.09, 0.03, 0.015]); plate(-0.10, 0.20, [0.60, 0.42, 0.10], [0.75, 0.66, 0.30]); K.box(0.10, 0.17, 0.004, 0.10, y + 0.082, -0.17, CREAM, PAINT, { ry: 0.5, rx: -0.2 }); }
  on(kind ? 0.02 : -0.17, kind ? -0.02 : 0.05, () => { K.lathe([[0, 0], [0.028, 0], [0.034, 0.03], [0.022, 0.075], [0.026, 0.095]], 0, 0, 0, kind ? [0.10, 0.22, 0.26] : [0.62, 0.60, 0.55], GLAZE, 10); mound(K, { rx: 0.055, ry: 0.05, rz: 0.055, n: 26, seed: 31 + kind, trail: 0.2, y: 0.125 }); }); return K.done();
}

/** the long table with its two benches in front of a pub: long side along x */
function pubTable() {
  const K = new Kit(), W = [0.27, 0.165, 0.085]; for (let i = 0; i < 5; i++) K.box(1.80, 0.036, 0.138, 0, 0.735, (i - 2) * 0.145, W, WOOD); for (const s of [-1, 1]) for (const d of [-0.072, 0.072]) K.box(1.80, 0.036, 0.134, 0, 0.445, s * 0.70 + d, W, WOOD);
  for (const x of [-0.62, 0.62]) { for (const s of [-1, 1]) { const a = Math.atan2(0.50, 0.72); K.box(0.040, 0.88, 0.092, x, 0.36, s * 0.47, W, WOOD, { rx: s * -a }); } K.box(0.040, 0.092, 1.62, x + 0.04, 0.38, 0, W, WOOD); K.box(0.040, 0.092, 0.70, x + 0.04, 0.67, 0, W, WOOD); }
  const glass = (x, z, col, h) => K.at(x, 0.753, z, 0, () => { K.lathe([[0.026, 0], [0.030, 0.004], [0.040, 0.145]], 0, 0, 0, [0.72, 0.74, 0.72], GLAZE, 10); K.cyl(0.027, 0.037, h, 0, 0.006, 0, col, GLAZE, 10); K.cyl(0.037, 0.038, 0.012, 0, 0.006 + h, 0, [0.75, 0.68, 0.52], GLAZE, 10); });
  glass(-0.45, 0.20, [0.42, 0.17, 0.02], 0.115); glass(-0.30, -0.22, [0.30, 0.09, 0.015], 0.07); glass(0.42, 0.18, [0.55, 0.30, 0.04], 0.10); K.lathe([[0, 0], [0.05, 0], [0.055, 0.02], [0.05, 0.02], [0, 0.008]], 0.15, 0.753, -0.05, BLACK, GLAZE, 10); return K.done();
}

/** a trough of rough planks full of flowers, 1.15 m long */
function trough(n) {
  const K = new Kit(), W = [0.30, 0.19, 0.105]; for (const s of [-1, 1]) for (let i = 0; i < 3; i++) K.box(1.15, 0.125, 0.026, 0, 0.09 + i * 0.133, s * 0.20, W, WOOD); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) K.box(0.026, 0.125, 0.38, s * 0.56, 0.09 + i * 0.133, 0, W, WOOD);
  for (const x of [-0.535, 0.535]) for (const z of [-0.175, 0.175]) K.box(0.05, 0.44, 0.05, x, 0.22, z, W, WOOD); K.box(1.10, 0.02, 0.37, 0, 0.385, 0, [0.022, 0.015, 0.010], SLATE); mound(K, { rx: 0.60, ry: 0.30, rz: 0.27, n, seed: 77, trail: 0.35, y: 0.42 }); return K.done();
}

/** half a barrel with a post in it, 3.15 m high, for the strings of bulbs */
function barrelPost(n) {
  const K = new Kit(), W = [0.25, 0.145, 0.07]; K.lathe([[0.27, 0], [0.31, 0.12], [0.325, 0.26], [0.31, 0.40], [0.285, 0.41], [0.29, 0.34], [0, 0.34]], 0, 0, 0, W, WOOD, 18); for (const [y, r] of [[0.09, 0.309], [0.31, 0.324]]) K.cyl(r, r, 0.035, 0, y, 0, BLACK, IRON, 18, { open: true });
  K.box(0.075, 3.15, 0.075, 0, 1.575, 0, W, WOOD); K.box(0.10, 0.03, 0.10, 0, 3.165, 0, BLACK, IRON); mound(K, { rx: 0.33, ry: 0.27, rz: 0.33, n, seed: 91, trail: 0.4, y: 0.37 }); return K.done();
}

/** the coffee trailer: the hatch looks along +z, the drawbar points along +x */
function trailer(low) {
  const K = new Kit(), y0 = 0.40, y1 = 2.28, L = 1.45, Z = 0.80, G = [0.045, 0.165, 0.145], C = [0.72, 0.66, 0.52], split = 1.02, hx = [-0.98, 0.80], hy = [1.13, 2.08], IN = [0.60, 0.50, 0.36];
  // the outline seen from the side: straight at the back, a round nose at the front
  const out = [[-L, y0], [-L, split], [-L, 2.10]]; for (let i = 0; i <= 4; i++) { const a = i / 4 * PI / 2; out.push([-L + 0.18 - 0.18 * Math.cos(a), 2.10 + 0.18 * Math.sin(a)]); } for (let i = 0; i <= 8; i++) { const a = PI / 2 - i / 8 * PI / 2; out.push([L - 0.62 + 0.62 * Math.cos(a), y1 - 0.62 + 0.62 * Math.sin(a)]); } out.push([L, split], [L, y0]);
  const arch = (z) => 0.20 * (1 - (z / Z) ** 2), NZ = 6;   // the roof is arched across
  for (let i = 0; i + 1 < out.length; i++) for (let j = 0; j < NZ; j++) { const a = out[i], b = out[i + 1], za = -Z + j / NZ * 2 * Z, zb = -Z + (j + 1) / NZ * 2 * Z, up = (q, z) => q[1] + (q[1] > 1.6 ? arch(z) * Math.min(1, (q[1] - 1.6) / 0.6) : 0); K.face([a[0], up(a, zb), zb], [a[0], up(a, za), za], [b[0], up(b, za), za], [b[0], up(b, zb), zb], (a[1] + b[1]) / 2 < split ? G : C, PAINT); }
  const side = (lo, hi, holes) => { const s = new THREE.Shape(), P = out.map((q) => [q[0], Math.max(lo, Math.min(hi, q[1]))]); s.moveTo(P[0][0], P[0][1]); for (const q of P.slice(1)) s.lineTo(q[0], q[1]); if (holes) { const h = new THREE.Path(); h.moveTo(hx[0], hy[0]); h.lineTo(hx[1], hy[0]); h.lineTo(hx[1], hy[1]); h.lineTo(hx[0], hy[1]); s.holes.push(h); } return new THREE.ShapeGeometry(s); };
  for (const s of [1, -1]) { K.add(side(y0, split, false), G, PAINT, { z: s * Z }); K.add(side(split, y1, s > 0), C, PAINT, { z: s * Z }); K.rod([-L, split, s * (Z + 0.006)], [L, split, s * (Z + 0.006)], 0.012, STEEL, METAL, 6); K.box(2 * L, 0.05, 0.03, 0, y0 + 0.02, s * (Z - 0.01), BLACK, IRON); }
  // the room inside: back wall, shelves with mugs, floor, counter
  K.box(2 * L - 0.1, 1.70, 0.02, 0, 1.28, -Z + 0.03, IN, PAINT); K.box(2 * L - 0.1, 0.04, 2 * Z - 0.04, 0, y0 + 0.02, 0, [0.10, 0.09, 0.08], SLATE);
  for (const y of [1.42, 1.72]) { K.box(1.75, 0.024, 0.20, -0.10, y, -Z + 0.14, TEAK, WOOD); for (let i = 0; i < 11; i++) { const x = -0.90 + i * 0.158, k = (i * 7 + (y > 1.5 ? 3 : 0)) % 5; if (k < 3) K.cyl(0.034, 0.040, 0.085, x, y + 0.012, -Z + 0.15, [CHINA, G, [0.62, 0.20, 0.06]][k], GLAZE, 8); else if (k === 3) K.cyl(0.045, 0.045, 0.15, x, y + 0.012, -Z + 0.14, [0.16, 0.08, 0.035], GLAZE, 8); else K.box(0.09, 0.17, 0.07, x, y + 0.098, -Z + 0.14, [0.42, 0.28, 0.13], PAINT); } }
  K.box(1.78, 0.05, 0.40, -0.09, 1.08, Z - 0.22, TEAK, WOOD); K.box(1.78, 0.60, 0.03, -0.09, 0.76, Z - 0.40, C, PAINT); K.box(1.84, 0.035, 0.26, -0.09, 1.115, Z + 0.13, TEAK, WOOD); for (const x of [-0.85, 0.67]) K.rod([x, 1.10, Z + 0.22], [x, 0.90, Z], 0.010, BLACK, IRON, 5);
  // the coffee machine, the grinder, cakes under glass, cups in a stack
  K.box(0.62, 0.34, 0.34, 0.36, 1.30, Z - 0.26, STEEL, METAL); K.box(0.64, 0.05, 0.36, 0.36, 1.49, Z - 0.26, [0.50, 0.05, 0.035], PAINT); for (const x of [0.20, 0.42]) { K.cyl(0.032, 0.032, 0.05, x, 1.24, Z - 0.46, STEEL, METAL, 8); K.rod([x, 1.25, Z - 0.46], [x, 1.23, Z - 0.60], 0.012, BLACK, IRON, 5); } for (let i = 0; i < 5; i++) K.cyl(0.036, 0.040, 0.055, 0.14 + i * 0.105, 1.515, Z - 0.26, CHINA, GLAZE, 8);
  K.box(0.15, 0.28, 0.20, 0.0 - 0.06, 1.25, Z - 0.25, BLACK, PAINT); K.cyl(0.045, 0.085, 0.16, -0.06, 1.39, Z - 0.25, [0.20, 0.12, 0.07], GLAZE, 10);
  for (const [x, a, b] of [[-0.42, [0.40, 0.19, 0.06], [0.74, 0.66, 0.50]], [-0.74, [0.12, 0.045, 0.02], [0.50, 0.07, 0.10]]]) { K.cyl(0.05, 0.02, 0.05, x, 1.105, Z - 0.10, CHINA, GLAZE, 10); K.cyl(0.125, 0.125, 0.012, x, 1.155, Z - 0.10, CHINA, GLAZE, 16); K.cyl(0.10, 0.10, 0.07, x, 1.167, Z - 0.10, a, SLATE, 14); K.cyl(0.10, 0.098, 0.018, x, 1.237, Z - 0.10, b, SLATE, 14); }
  // the hatch, propped open: a roof over whoever is served, with a striped edge and bulbs along it
  const hz = Z + 0.02, tip = [Z + 0.92, 2.36], dz = tip[0] - hz, dy = tip[1] - hy[1] - 0.03, n = 14; K.face([hx[0], hy[1] + 0.03, hz], [hx[1], hy[1] + 0.03, hz], [hx[1], tip[1], tip[0]], [hx[0], tip[1], tip[0]], CREAM, PAINT); K.face([hx[1], hy[1] + 0.065, hz], [hx[0], hy[1] + 0.065, hz], [hx[0], tip[1] + 0.035, tip[0]], [hx[1], tip[1] + 0.035, tip[0]], C, PAINT);
  for (const x of hx) { K.box(0.03, 0.05, Math.hypot(dz, dy), x, hy[1] + 0.045 + dy / 2, hz + dz / 2, TEAK, WOOD, { rx: -Math.atan2(dy, dz) }); K.rod([x * 0.98, hy[0] + 0.32, Z + 0.01], [x * 0.98, tip[1] - 0.10, tip[0] - 0.30], 0.010, STEEL, METAL, 6); } K.box(hx[1] - hx[0] + 0.05, 0.05, 0.03, (hx[0] + hx[1]) / 2, tip[1] + 0.012, tip[0], TEAK, WOOD);
  for (let i = 0; i < n; i++) { const w = (hx[1] - hx[0]) / n, a = hx[0] + i * w, b = a + w, m = (a + b) / 2, y = tip[1] - 0.01, z = tip[0] + 0.018, c = i % 2 ? CREAM : [0.62, 0.16, 0.05]; K.face([a, y - 0.10, z], [m, y - 0.155, z], [b, y - 0.10, z], [b, y, z], c, CLOTH); K.face([a, y - 0.10, z], [b, y - 0.10, z], [b, y, z], [a, y, z], c, CLOTH); }
  for (let i = 0; i < 9; i++) K.ball(0.026, hx[0] + 0.08 + i * (hx[1] - hx[0] - 0.16) / 8, tip[1] - 0.05, tip[0] - 0.07, WARM, LIGHT, 7, 5); for (const x of [-0.55, 0.35]) { K.rod([x, 2.30, 0.10], [x, 1.98, 0.10], 0.005, BLACK, IRON, 4); K.lathe([[0.10, 0], [0.085, 0.05], [0.02, 0.10]], x, 1.90, 0.10, BLACK, IRON, 12); K.ball(0.036, x, 1.91, 0.10, WARM, LIGHT, 8, 6); }
  K.mirror();   // the drawbar on the other side (what is written comes after this)
  // the name, the menus
  K.face([-0.75, 2.095, Z + 0.004], [0.93, 2.095, Z + 0.004], [0.93, 2.27, Z + 0.004], [-0.75, 2.27, Z + 0.004], ONE, PRINT, { uv: AT.name }); K.face([-1.28, 0.62, Z + 0.004], [1.28, 0.62, Z + 0.004], [1.28, 0.86, Z + 0.004], [-1.28, 0.86, Z + 0.004], G, PRINT, { uv: AT.side });
  K.box(0.40, 0.62, 0.02, -1.08, 1.46, Z + 0.012, TEAK, WOOD); K.face([-1.26, 1.17, Z + 0.024], [-0.90, 1.17, Z + 0.024], [-0.90, 1.75, Z + 0.024], [-1.26, 1.75, Z + 0.024], ONE, PRINT, { uv: AT.menu });
  K.box(0.36, 0.62, 0.02, 1.215, 1.52, Z + 0.012, TEAK, WOOD); K.face([1.05, 1.23, Z + 0.024], [1.38, 1.23, Z + 0.024], [1.38, 1.81, Z + 0.024], [1.05, 1.81, Z + 0.024], ONE, PRINT, { uv: AT.cakes });
  // wheels under round mudguards, the drawbar with its little wheel, legs, a step
  for (const s of [-1, 1]) for (const x of [-0.42, 0.30]) { K.add(new THREE.TorusGeometry(0.235, 0.062, 8, 20), BLACK, SLATE, { x, y: 0.297, z: s * (Z - 0.05) }); K.add(new THREE.CylinderGeometry(0.175, 0.175, 0.07, 18).rotateX(PI / 2), [0.74, 0.72, 0.66], PAINT, { x, y: 0.297, z: s * (Z - 0.05) }); K.add(new THREE.CylinderGeometry(0.05, 0.06, 0.03, 12).rotateX(PI / 2), STEEL, METAL, { x, y: 0.297, z: s * (Z - 0.005) }); const m = 0.36, S = 8; for (let i = 0; i < S; i++) { const a = i / S * PI, b = (i + 1) / S * PI, q = (t, z) => [x + Math.cos(t) * m, 0.297 + Math.sin(t) * m, z]; K.face(q(b, s * (Z - 0.13)), q(a, s * (Z - 0.13)), q(a, s * (Z + 0.06)), q(b, s * (Z + 0.06)), G, PAINT); K.face(q(a, s * (Z + 0.06)), q(b, s * (Z + 0.06)), [x + Math.cos(b) * (m - 0.03), 0.297 + Math.sin(b) * (m - 0.03), s * (Z + 0.06)], [x + Math.cos(a) * (m - 0.03), 0.297 + Math.sin(a) * (m - 0.03), s * (Z + 0.06)], G, PAINT); } }
  for (const s of [-1, 1]) K.rod([L - 0.05, 0.42, s * 0.45], [L + 0.95, 0.44, 0], 0.030, BLACK, IRON, 6); K.box(0.26, 0.07, 0.08, L + 1.02, 0.46, 0, STEEL, METAL); K.cyl(0.022, 0.022, 0.55, L + 0.70, 0.12, 0.07, STEEL, METAL, 8); K.add(new THREE.CylinderGeometry(0.085, 0.085, 0.05, 14).rotateX(PI / 2), BLACK, SLATE, { x: L + 0.70, y: 0.085, z: 0.07 }); for (const x of [-L + 0.15, L - 0.15]) for (const s of [-1, 1]) K.cyl(0.02, 0.02, 0.36, x, 0.02, s * (Z - 0.12), STEEL, METAL, 6);
  // flowers on the counter shelf
  K.at(0.62, 1.13, Z + 0.15, 0, () => { K.cyl(0.05, 0.06, 0.09, 0, 0, 0, [0.62, 0.30, 0.14], SLATE, 10); mound(K, { rx: 0.10, ry: 0.09, rz: 0.10, n: low ? 20 : 60, seed: 12, trail: 0.3, y: 0.12 }); }); return K.done();
}

/** a stand to lock bikes to, and one bike beside it (looking along +z) */
function stand() { const K = new Kit(); K.pipe([[0, 0, -0.36], [0, 0.62, -0.36], [0, 0.76, -0.24], [0, 0.76, 0.24], [0, 0.62, 0.36], [0, 0, 0.36]], 0.024, STEEL, METAL, 8, 26, { tight: 0.3 }); for (const z of [-0.36, 0.36]) K.cyl(0.055, 0.055, 0.012, 0, 0, z, STEEL, METAL, 10); return K.done(); }
function bike() { const b = plainBike(), K = new Kit(), kind = [SLATE, METAL, GLAZE, IRON, SLATE]; for (let i = 0; i < b.t.length; i++) K.k.push(kind[b.m[i]], b.t[i], 0, 0); K.p = b.p; K.n = b.n; K.c = b.c; return K.done(); }

/** a wire with bulbs on it from point to point, hanging through between them */
function bulbs(K, P, step = 0.46, sag = 0.34) {
  for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1]; if (!a || !b) continue; const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(4, Math.round(l / step)), at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * Math.min(1.3, l / 7) * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    for (let k = 0; k < n; k++) { const p = at(k / n), q = at((k + 1) / n), m = at((k + 0.5) / n); K.rod(p, q, 0.006, BLACK, IRON, 3); K.cyl(0.014, 0.014, 0.045, m[0], m[1] - 0.045, m[2], BLACK, IRON, 5); K.ball(0.031, m[0], m[1] - 0.075, m[2], WARM, LIGHT, 6, 5, { sy: 1.15 }); } }
}

// =====================================================================================
// where everything stands. Places are given as metres along the ride (from s) and out from the ride's line to the side
// =====================================================================================
const SHADES = [lin('#e8541f'), lin('#2f5d50'), lin('#d9a321'), lin('#a8322b'), lin('#27476e'), lin('#cdbb93')], CHAIRS = [lin('#24433c'), lin('#7a1f1b'), lin('#1f2d44'), lin('#c08a1e'), lin('#26282b')], BIKES = [lin('#c8281e'), lin('#12161c'), lin('#e6e4dc'), lin('#1f7a8c'), lin('#e59a1a'), lin('#3f7d3a')];
const YARDS = [
  // beside the start, on the left: four sunshades, the coffee trailer behind them, bikes at the pavement
  { s: 4, side: 1, stripes: 0, shade: [0, 5, 0, 5], tables: [[4.0, 6.3, 2], [7.0, 5.9, 3], [4.9, 9.5, 3], [8.3, 9.1, 2]], trailer: [12.3, 7.7, 3.55], racks: [[0.0, 4.55], [0.95, 4.55]], troughs: [[3.1, 4.42], [4.4, 4.42], [7.4, 4.42], [8.7, 4.42]], boards: [[5.6, 4.35, 2]], posts: [[2.05, 4.6], [9.8, 4.6], [1.9, 11.3]], strings: [[0, 1], [1, 't'], ['t', 2], [2, 0], [0, 't']] },
  // in front of the painted wall on the way back into town
  { s: 8400, side: 1, stripes: 1, shade: [1, 1, 1], tables: [[-1.9, 6.2, 3], [1.4, 5.9, 2], [-0.2, 9.1, 3]], racks: [[3.4, 5.35], [4.35, 5.35]], troughs: [[-3.0, 4.40], [-1.7, 4.40], [1.6, 4.40], [2.9, 4.40]], boards: [[0.1, 4.35, 0]], posts: [[-3.5, 4.75], [3.0, 4.75], [3.4, 11.0], [-3.5, 11.0]], strings: [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2]] },
  // three market stalls in the yard further on
  { s: 8425, side: 1, tables: [], troughs: [], posts: [], strings: [], stalls: [[4.4, 6.5, 0, 4], [7.9, 6.7, 1, 3], [11.4, 6.5, 2, 1]] },
];

export function createCafes({ route, hf, bIdx, roadIdx, shopUnits = [], pubFronts = [], trees, cfg, scene }) {
  const low = cfg.tier === 'low', high = cfg.tier === 'high', Q = new THREE.Vector3(), tmp = { seg: null, d: 0, t: 0, y: 0 }, L = { shadeA: [], shadeB: [], chairs: [], t0: [], t1: [], pubs: [], troughs: [], posts: [], stands: [], bikes: [], trailers: [], boards: [], stall0: [], stall1: [], stall2: [] }, seats = [], keep = [], strings = new Kit(); let seed = 5; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const frame = (s, side) => { route.at(s, Q); const h = route.heading(s), t = [Math.sin(h), Math.cos(h)], o = [Math.cos(h) * side, -Math.sin(h) * side], x = Q.x, z = Q.z; return (a, k) => [x + t[0] * a + o[0] * k, z + t[1] * a + o[1] * k]; };
  const solid = (x, z, m) => !bIdx.near(x, z, m) && !roadIdx.query(x, z, 0, (g) => g.ref._w >= 3.5 && g.ref.k !== 'footway' && g.ref.k !== 'path', tmp), free = (x, z, m) => { if (!solid(x, z, m)) return false; let ok = true; if (trees) trees(x, z, 0.6 + m, () => { ok = false; }); return ok; };
  const flat = (x, z) => hf.sample(x, z) + 0.015;
  const place = (list, x, z, yaw, c, extra) => { const q = { x, y: flat(x, z), z, yaw, c, ...extra }; list.push(q); return q; };
  // a table with its chairs and who sits on them
  const group = (x, z, n, turn, shade, stripes, some = 0.72) => {
    place(rnd() < 0.5 ? L.t0 : L.t1, x, z, rnd() * TAU); if (shade) place(stripes ? L.shadeB : L.shadeA, x, z, rnd() * 0.7, shade); const col = CHAIRS[Math.floor(rnd() * CHAIRS.length)];
    for (let i = 0; i < n; i++) { const a = turn + i / n * TAU + (rnd() - 0.5) * 0.3, r = 0.70 + rnd() * 0.05, cx = x + Math.sin(a) * r, cz = z + Math.cos(a) * r, yaw = a + PI + (rnd() - 0.5) * 0.24; if (!free(cx, cz, 0.22)) continue; const sit = rnd() < some, k = sit ? 0 : 0.12; place(L.chairs, cx + Math.sin(a) * k, cz + Math.cos(a) * k, yaw + (sit ? 0 : (rnd() - 0.5) * 0.9), col); if (sit) seats.push({ x: cx, y: flat(cx, cz), z: cz, yaw, i: seats.length }); }
    keep.push([x, z, 1.3]);
  };
  for (const Y of YARDS) {
    if (route.length < Y.s) continue; const P = frame(Y.s, Y.side), [ax, az] = P(0, 0), [bx, bz] = P(1, 0), [cx, cz] = P(0, 1), along = Math.atan2(bx - ax, bz - az), outward = Math.atan2(cx - ax, cz - az), ends = {};
    Y.tables.forEach(([a, k, n], i) => { const [x, z] = P(a, k); if (free(x, z, 0.9)) group(x, z, n + (high && i % 2 ? 1 : 0), rnd() * TAU, SHADES[Y.shade[i]], Y.stripes); });
    if (Y.trailer) { const [a, k, t] = Y.trailer, [x, z] = P(a, k); if (free(x, z, 1.0)) { const yaw = along + t * Y.side, q = place(L.trailers, x, z, yaw), f = [Math.sin(yaw), Math.cos(yaw)], r = [Math.cos(yaw), -Math.sin(yaw)]; keep.push([x, z, 2.4]); ends.t = [x + r[0] * 0.2 + f[0] * 0.5, q.y + 2.52, z + r[1] * 0.2 + f[1] * 0.5]; seats.push({ x: x - r[0] * 0.25 + f[0] * 0.05, y: q.y + 0.43, z: z - r[1] * 0.25 + f[1] * 0.05, yaw, i: seats.length, stand: 'crew' });
      for (const [u, w, d] of [[-0.45, 1.75, 0.25], [0.35, 2.05, -0.3]]) { const px = x + r[0] * u + f[0] * w, pz = z + r[1] * u + f[1] * w; if (free(px, pz, 0.3)) seats.push({ x: px, y: flat(px, pz), z: pz, yaw: yaw + PI + d, i: seats.length, stand: 'queue' }); } } }
    for (const [a, k, kind, col] of Y.stalls || []) { const [x, z] = P(a, k); if (!free(x, z, 1.0)) continue; const yaw = outward + PI + (rnd() - 0.5) * 0.08, q = place(L['stall' + kind], x, z, yaw, SHADES[col]), f = [Math.sin(yaw), Math.cos(yaw)], r = [Math.cos(yaw), -Math.sin(yaw)]; keep.push([x, z, 2.3]); seats.push({ x: x - r[0] * 0.2 - f[0] * 0.72, y: q.y, z: z - r[1] * 0.2 - f[1] * 0.72, yaw, i: seats.length, stand: 'crew' });
      for (const [u, w, d] of kind === 1 ? [[0.45, 1.62, 0.3]] : [[-0.55, 1.50, 0.25], [0.50, 1.62, -0.3]]) { const px = x + r[0] * u + f[0] * w, pz = z + r[1] * u + f[1] * w; if (free(px, pz, 0.3)) seats.push({ x: px, y: flat(px, pz), z: pz, yaw: yaw + PI + d, i: seats.length, stand: 'queue' }); } }
    for (const [a, k] of Y.racks || []) { const [x, z] = P(a, k + 0.55); if (!free(x, z, 0.4)) continue; place(L.stands, x, z, outward); keep.push([x, z, 1.1]); const n = rnd() < 0.55 ? 2 : 1; for (let i = 0; i < n; i++) { const s = i ? -1 : 1, [bx1, bz1] = P(a + s * 0.17 * (Y.side), k + 0.55 + (rnd() - 0.5) * 0.12), back = rnd() < 0.5 ? PI : 0; place(L.bikes, bx1, bz1, outward + back, BIKES[(rnd(), L.bikes.length * 5) % BIKES.length], { roll: (back ? -1 : 1) * s * 0.075 }); } }
    for (const [a, k] of Y.troughs) { const [x, z] = P(a, k); if (free(x, z, 0.25)) { place(L.troughs, x, z, along + PI / 2); keep.push([x, z, 0.8]); } }
    for (const [a, k, n] of Y.boards || []) { const [x, z] = P(a, k); if (free(x, z, 0.2)) place(L.boards, x, z, along + 0.25 * Y.side, [n / 10, 0, 0]); }
    Y.posts.forEach(([a, k], i) => { const [x, z] = P(a, k); if (free(x, z, 0.3)) { const q = place(L.posts, x, z, along); ends[i] = [x, q.y + 3.12, z]; keep.push([x, z, 0.5]); } }); for (const [a, b] of Y.strings) if (ends[a] && ends[b]) bulbs(strings, [ends[a], ends[b]]);
  }
  // small tables right at the wall of a cafe, where the pavement leaves room; sunshades where there is plenty
  const fronts = shopUnits.filter((u) => u.k === 2 || u.k === 1), done = [];
  for (const u of fronts) {
    let room = 0; for (let k = 0.3; k < 5; k += 0.15) { if (roadIdx.query(u.x + u.nx * k, u.z + u.nz * k, 0, (g) => g.ref.k !== 'footway' && g.ref.k !== 'path', tmp) || bIdx.find(u.x + u.nx * k, u.z + u.nz * k)) break; room = k; }
    if (done.length > 7 || done.some((d) => Math.hypot(d.x - u.x, d.z - u.z) < 9) || room < 1.05) continue; done.push(u);
    for (const f of [-0.27, 0.27]) { const w = room > 2.9 ? 1.5 : 0.62, x = u.x + u.tx * u.w * f + u.nx * w, z = u.z + u.tz * u.w * f + u.nz * w; if (!free(x, z, 0.35)) continue; group(x, z, 2, Math.atan2(u.tx, u.tz), room > 2.9 ? SHADES[(done.length * 2) % SHADES.length] : null, done.length % 2, 0.6); }
  }
  // pubs: long tables in front, if there is a forecourt
  for (const p of pubFronts) for (const f of [-0.34, 0, 0.34]) for (const o of [2.3, 3.6]) { const x = p.x + p.tx * p.w * f + p.nx * o, z = p.z + p.tz * p.w * f + p.nz * o; if ([-1.2, 0, 1.2].some((d) => !free(x + p.tx * d, z + p.tz * d, 0.9) || roadIdx.query(x + p.tx * d + p.nx * 0.95, z + p.tz * d + p.nz * 0.95, 0, null, tmp)) || keep.some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2] + 1.7)) continue;
    const yaw = Math.atan2(p.nx, p.nz); place(L.pubs, x, z, yaw); place(L.shadeA, x, z, 0.2, SHADES[f ? 3 : 4]); keep.push([x, z, 1.8]); for (const s of [-1, 1]) for (const d of [-0.45, 0.42]) if (rnd() < 0.62) { const sx = x + p.tx * d + p.nx * s * 0.70, sz = z + p.tz * d + p.nz * s * 0.70; seats.push({ x: sx, y: flat(sx, sz) - 0.012, z: sz, yaw: yaw + (s > 0 ? PI : 0), i: seats.length }); } }

  // ---- drawing
  const mat = kitMaterial(paint(), 'cafe'), group3 = new THREE.Group(); group3.name = 'cafes'; const sets = [], n = low ? 110 : high ? 420 : 240, add = (list, make, o) => { if (list.length) { const s = new Stand(make(), mat, list, o); sets.push(s); group3.add(s.mesh); } };
  add(L.shadeA, () => sunshade(false), { near: 260, name: 'sunshades' }); add(L.shadeB, () => sunshade(true), { near: 260, name: 'sunshades2' }); add(L.chairs, chair, { near: 90, name: 'chairs' }); add(L.t0, () => table(0), { near: 90, name: 'tables' }); add(L.t1, () => table(1), { near: 90, name: 'tables2' }); add(L.pubs, pubTable, { near: 130, name: 'pubtables' });
  add(L.troughs, () => trough(n), { near: 120, name: 'troughs' }); add(L.posts, () => barrelPost(Math.round(n * 0.6)), { near: 150, name: 'barrels' }); add(L.stands, stand, { near: 90, name: 'stands' }); add(L.bikes, bike, { near: low ? 45 : 90, name: 'parkedbikes' }); add(L.trailers, () => trailer(low), { near: 260, name: 'coffee' });
  for (const k of [0, 1, 2]) add(L['stall' + k], () => stall(k, low, AT.stall[k]), { near: low ? 90 : 170, name: 'stall' + k });
  if (L.boards.length) { const s = new Stand(pavementBoard(), boardMaterial(), L.boards, { near: 90, name: 'cafeboards' }); sets.push(s); group3.add(s.mesh); }
  const wires = strings.p.length ? new THREE.Mesh(strings.done(), mat) : null; if (wires) { wires.name = 'bulbs'; wires.castShadow = false; group3.add(wires); } scene.add(group3);

  // ---- the people
  const who = new Array(seats.length).fill(null), reach = low ? 70 : 130; let H = null, crowd = null, most = SEATS[cfg.tier] ?? SEATS.medium, count = 0; const last = new THREE.Vector3(1e9, 0, 0);
  function people(cam, clock) {
    if (!H || last.distanceToSquared(cam) < 25) return; last.copy(cam); const near = seats.map((q, i) => [Math.hypot(q.x - cam.x, q.z - cam.z), i]).sort((a, b) => a[0] - b[0]);
    near.forEach(([d, i], k) => { const want = d < reach && k < most, q = seats[i]; if (!want) { if (who[i]) { H.release(who[i]); who[i] = null; count--; } return; } if (who[i]) return; const a = H.claim(); if (!a) return; who[i] = a; count++;
      if (q.stand) crowd.waiting(a, { ...q, i: i + 40, kind: q.stand }, clock); else crowd.seated(a, q, clock); });
  }
  return {
    group: group3, seats, keep, count: () => ({ seats: seats.length, sitting: count, tables: L.t0.length + L.t1.length, shades: L.shadeA.length + L.shadeB.length, pubs: L.pubs.length, bikes: L.bikes.length, fronts: done.length }),
    meet(humans, c) { H = humans; crowd = c; },
    taken: (x, z, m = 0) => keep.some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2] + m),
    // for the side camera: things as tall as the rider
    dots: (() => { const d = []; for (const l of [L.shadeA, L.shadeB, L.posts, L.trailers, L.stall0, L.stall1, L.stall2]) for (const q of l) d.push(q.x, q.y, q.z, 0, 1, 1, 1, 1, 1, 1); return d; })(),
    update(camera, clock, k = 1) { const cam = camera.position; for (const s of sets) s.update(camera, k); if (wires) { const s = wires.geometry.boundingSphere; wires.visible = Math.hypot(s.center.x - cam.x, s.center.z - cam.z) < s.radius + 170; } people(cam, clock); },
  };
}
