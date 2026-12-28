import * as THREE from 'three';
import { sent } from '../render/diet.js';
import { Kit, Stand, kitMaterial, PAINT, WOOD, METAL, PRINT, IRON, SLATE, GLAZE } from './kit.js';
import { kerbside } from './kerbside.js';
import { hash2 } from './heightfield.js';

// =====================================================================================
// What stands about in a street besides lamps and signs: benches, red post boxes, litter bins, the wheeled bins of the houses, yellow
// boxes of grit on the hills, green telephone cabinets. In the parks: benches and bins along the paths. All drawn from our own shapes.
// =====================================================================================
const PI = Math.PI, TAU = PI * 2, ONE = [1, 1, 1], BLACK = [0.020, 0.021, 0.023], OAK = [0.30, 0.185, 0.095], STEEL = [0.55, 0.56, 0.57], GOLD = [0.62, 0.42, 0.12], RED = [0.46, 0.020, 0.018], YELLOW = [0.72, 0.47, 0.03], GREEN = [0.050, 0.115, 0.070], STONE = [0.36, 0.34, 0.30];
const lin = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };

// ---- everything that is written, on one picture
const AT = { post: [0, 0, 0.5, 0.125], times: [0.5, 0, 0.75, 0.5], litter: [0, 0.125, 0.5, 0.25], grit: [0, 0.25, 0.5, 0.5], num: [0.75, 0, 1, 0.25], num2: [0.75, 0.25, 1, 0.5], door: [0.5, 0.5, 1, 1], plaque: [0, 0.5, 0.5, 0.625] };
let picture = null;
function paint() {
  if (picture) return picture; const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  const css = (l, k = 1) => { const t = new THREE.Color(l[0] * k, l[1] * k, l[2] * k); return `#${t.getHexString()}`; }, say = (t, x, y, f, col, max) => { g.font = f; g.fillStyle = col; g.fillText(t, x, y, max); };
  g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); g.fillStyle = css(RED); g.fillRect(0, 0, 512, 128); say('P O S T', 256, 68, 'bold 88px Georgia, "Times New Roman", serif', '#efe5c4', 470);
  g.fillStyle = '#eceae2'; g.fillRect(512, 0, 256, 512); g.fillStyle = '#1c1d1f'; g.fillRect(512, 0, 256, 96); say('Letters', 640, 50, 'bold 54px Arial, sans-serif', '#f3f1ea', 230); say('Last collection', 640, 146, '30px Arial, sans-serif', '#24262a', 230); say('Mon – Fri', 640, 206, '32px Arial, sans-serif', '#24262a', 230); say('5.30 pm', 640, 258, 'bold 52px Arial, sans-serif', '#1c1d1f', 230); say('Saturday', 640, 330, '32px Arial, sans-serif', '#24262a', 230); say('12 noon', 640, 382, 'bold 52px Arial, sans-serif', '#1c1d1f', 230); g.fillStyle = '#8d8c86'; g.fillRect(536, 440, 208, 3); g.fillRect(536, 464, 150, 3);
  g.fillStyle = css(BLACK, 1.4); g.fillRect(0, 128, 512, 128); say('LITTER', 256, 194, 'bold 92px Georgia, "Times New Roman", serif', '#c9a04c', 440);
  g.fillStyle = css(YELLOW); g.fillRect(0, 256, 512, 256); say('GRIT', 256, 372, 'bold 170px Arial, sans-serif', '#1a1a18', 420); say('for this hill', 256, 474, '38px Arial, sans-serif', '#1a1a18', 420);
  for (const [i, n] of [[0, '14'], [1, '27']]) { g.fillStyle = '#e9e7de'; g.fillRect(768, i * 128 * 2 / 1, 256, 256); say(n, 896, i * 256 + 132, 'bold 170px Arial, sans-serif', '#23252a', 220); }
  g.fillStyle = css(GREEN); g.fillRect(512, 512, 512, 512); const d = css(GREEN, 0.42), l = css(GREEN, 1.5); for (const x of [512, 768]) { g.strokeStyle = d; g.lineWidth = 7; g.strokeRect(x + 14, 528, 228, 480); g.strokeStyle = l; g.lineWidth = 2; g.strokeRect(x + 20, 534, 216, 468); for (const y of [566, 916]) for (let k = 0; k < 6; k++) { g.fillStyle = d; g.fillRect(x + 58, y + k * 11, 140, 5); g.fillStyle = l; g.fillRect(x + 58, y + 5 + k * 11, 140, 2); } g.fillStyle = '#777a78'; g.fillRect(x + (x > 600 ? 30 : 206), 748, 16, 40); } g.fillStyle = '#d9b62a'; g.beginPath(); g.moveTo(640, 672); g.lineTo(672, 728); g.lineTo(608, 728); g.fill(); say('!', 640, 710, 'bold 40px Arial', '#1a1a18');
  const p = g.createLinearGradient(0, 512, 0, 640); p.addColorStop(0, '#b98f45'); p.addColorStop(1, '#8a6528'); g.fillStyle = p; g.fillRect(0, 512, 512, 128); say('Sit a while', 256, 578, 'italic 64px Georgia, serif', '#3a280c', 440);
  picture = new THREE.CanvasTexture(c); picture.colorSpace = THREE.SRGBColorSpace; picture.flipY = false; picture.anisotropy = 8; picture.generateMipmaps = true; picture.minFilter = THREE.LinearMipmapLinearFilter; return sent(picture);
}
// a piece of picture bent round an upright cylinder, seen from outside; a: from which angle to which (0 = the front, +z)
const round = (K, r, y0, y1, a0, a1, uv, n = 6) => { for (let i = 0; i < n; i++) { const p = a0 + (a1 - a0) * i / n, q = a0 + (a1 - a0) * (i + 1) / n, u = uv[0] + (uv[2] - uv[0]) * i / n, v = uv[0] + (uv[2] - uv[0]) * (i + 1) / n, X = (a) => Math.sin(a) * r, Z = (a) => Math.cos(a) * r; K.face([X(p), y0, Z(p)], [X(q), y0, Z(q)], [X(q), y1, Z(q)], [X(p), y1, Z(p)], ONE, PRINT, { uv: [u, uv[1], v, uv[3]] }); } };

// ---- things: all look along +z, their feet at y = 0
/** a bench of oak slats between cast ends, 1.8 m long; whoever sits on it looks along +z */
function bench(plaque) {
  const K = new Kit(), t = { tint: true };
  for (const x of [-0.80, 0.80]) {
    K.pipe([[x, 0, 0.27], [x, 0.10, 0.235], [x, 0.30, 0.215], [x, 0.425, 0.20]], 0.019, ONE, IRON, 7, 8, t); K.pipe([[x, 0, -0.29], [x, 0.12, -0.235], [x, 0.36, -0.185], [x, 0.60, -0.225], [x, 0.88, -0.315]], 0.019, ONE, IRON, 7, 12, t); K.box(0.036, 0.034, 0.42, x, 0.408, 0.01, ONE, IRON, t);
    K.pipe([[x, 0.645, -0.235], [x, 0.665, -0.08], [x, 0.655, 0.12], [x, 0.600, 0.225], [x, 0.520, 0.235], [x, 0.425, 0.20]], 0.017, ONE, IRON, 7, 16, t); K.pipe([[x, 0.12, 0.23], [x, 0.215, 0.10], [x, 0.225, -0.10], [x, 0.13, -0.225]], 0.013, ONE, IRON, 6, 10, t); K.add(new THREE.TorusGeometry(0.052, 0.012, 6, 14).rotateY(PI / 2), ONE, IRON, { ...t, x, y: 0.535, z: 0.03 });
    for (const z of [0.27, -0.29]) K.box(0.055, 0.016, 0.075, x, 0.008, z, ONE, IRON, t);
  }
  for (let i = 0; i < 6; i++) K.box(1.80, 0.030, 0.062, 0, 0.440 - (i === 5 ? 0.012 : 0) + 0.006 * Math.cos(i * 1.2), -0.155 + i * 0.073, OAK, WOOD, { rx: i === 5 ? 0.25 : 0 }); for (let i = 0; i < 5; i++) K.box(1.80, 0.064, 0.026, 0, 0.545 + i * 0.075, -0.186 - i * 0.0275, OAK, WOOD, { rx: -0.35 });
  if (plaque) K.at(0, 0.697, -0.227, 0, () => K.face([-0.10, -0.022, 0.006], [0.10, -0.022, 0.006], [0.10, 0.026, -0.011], [-0.10, 0.026, -0.011], ONE, PRINT, { uv: AT.plaque })); return K.done();
}
/** a red pillar for letters, 1.6 m tall. No crown, no initials: ours */
function postBox() {
  const K = new Kit(); K.lathe([[0.262, 0], [0.262, 0.105], [0.240, 0.13]], 0, 0, 0, BLACK, PAINT, 28); K.lathe([[0.236, 0.12], [0.236, 1.265], [0.262, 1.285], [0.266, 1.315], [0.244, 1.335]], 0, 0, 0, RED, PAINT, 28);
  K.lathe([[0.244, 1.335], [0.285, 1.350], [0.292, 1.385], [0.286, 1.420], [0.262, 1.455], [0.205, 1.505], [0.120, 1.545], [0.0, 1.560]], 0, 0, 0, RED, PAINT, 28); K.lathe([[0.04, 1.55], [0.036, 1.585], [0.0, 1.598]], 0, 0, 0, RED, PAINT, 12); for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; K.ball(0.014, Math.sin(a) * 0.288, 1.385, Math.cos(a) * 0.288, RED, PAINT, 5, 4); }
  K.box(0.27, 0.075, 0.05, 0, 1.165, 0.222, RED, PAINT); K.box(0.21, 0.034, 0.012, 0, 1.160, 0.2475, [0.004, 0.004, 0.004], PAINT); K.box(0.27, 0.014, 0.075, 0, 1.206, 0.238, RED, PAINT, { rx: 0.28 }); round(K, 0.2375, 1.025, 1.095, -0.42, 0.42, AT.post); round(K, 0.2385, 0.735, 0.965, -0.235, 0.235, AT.times, 4);
  for (const a of [-0.62, 0.62]) K.box(0.006, 0.86, 0.006, Math.sin(a) * 0.2365, 0.60, Math.cos(a) * 0.2365, [0.10, 0.004, 0.004], PAINT, { ry: a }); for (const y of [0.17, 1.03]) for (let i = 0; i < 6; i++) { const a = -0.62 + (i + 0.5) / 6 * 1.24; K.box(0.052, 0.006, 0.006, Math.sin(a) * 0.2355, y, Math.cos(a) * 0.2355, [0.10, 0.004, 0.004], PAINT, { ry: a }); } K.add(new THREE.CylinderGeometry(0.017, 0.017, 0.012, 10).rotateX(PI / 2), GOLD, METAL, { x: 0.116, y: 0.66, z: 0.206, ry: 0.5 }); return K.done();
}
/** a black litter bin with gilt bands and an open crown */
function litterBin() {
  const K = new Kit(); K.lathe([[0.235, 0], [0.245, 0.03], [0.235, 0.06], [0.242, 0.09], [0.250, 0.80], [0.268, 0.82], [0.268, 0.855], [0.235, 0.86], [0.225, 0.80]], 0, 0, 0, BLACK, PAINT, 24); for (const y of [0.12, 0.765]) K.lathe([[0.2445 + y * 0.0085, y], [0.2535 + y * 0.0085, y + 0.004], [0.2535 + y * 0.0085, y + 0.020], [0.2445 + y * 0.0085, y + 0.024]], 0, 0, 0, GOLD, METAL, 24);
  for (let i = 0; i < 16; i++) { const a = (i + 0.5) / 16 * TAU; if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) > 0.7) K.box(0.022, 0.56, 0.010, Math.sin(a) * 0.2475, 0.445, Math.cos(a) * 0.2475, BLACK, PAINT, { ry: a }); } round(K, 0.2525, 0.40, 0.52, -0.55, 0.55, AT.litter); round(K, 0.2525, 0.40, 0.52, PI - 0.55, PI + 0.55, AT.litter);
  for (let i = 0; i < 4; i++) { const a = (i + 0.5) / 4 * TAU; K.box(0.13, 0.24, 0.012, Math.sin(a) * 0.236, 0.97, Math.cos(a) * 0.236, BLACK, PAINT, { ry: a }); } K.cyl(0.20, 0.20, 0.01, 0, 0.80, 0, [0.004, 0.004, 0.004], PAINT, 16); K.lathe([[0.246, 1.085], [0.270, 1.09], [0.270, 1.12], [0.225, 1.17], [0.12, 1.215], [0.03, 1.23], [0.03, 1.26], [0, 1.27]], 0, 0, 0, BLACK, PAINT, 24); K.lathe([[0.272, 1.098], [0.275, 1.105], [0.272, 1.114]], 0, 0, 0, GOLD, METAL, 24); return K.done();
}
/** a wheeled bin; it takes its own colour, the lid may be another (lid: [r, g, b] or null) */
function wheelie(num) {
  const K = new Kit(), t = { tint: true }, P = [[0.21, 0.17, 0.03], [0.235, 0.215, 0.30], [0.265, 0.265, 0.86], [0.285, 0.285, 0.88], [0.285, 0.285, 0.965]], R = (w, d, y) => [[-w, y, d], [w, y, d], [w, y, -d], [-w, y, -d]];
  for (let i = 0; i + 1 < P.length; i++) { const a = R(...P[i]), b = R(...P[i + 1]); for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; K.face(a[k], a[j], b[j], b[k], ONE, IRON, t); } } K.face(...R(0.21, 0.17, 0.03).reverse(), ONE, IRON, t);
  const lid = [[0.296, 0.305, 0.965], [0.300, 0.315, 0.990], [0.255, 0.250, 1.045], [0, 0, 1.058]]; for (let i = 0; i + 1 < lid.length; i++) { const a = R(...lid[i]), b = R(...lid[i + 1]); for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; K.face(a[k], a[j], b[j], b[k], ONE, IRON, t); } }
  K.rod([-0.24, 0.965, -0.345], [0.24, 0.965, -0.345], 0.016, ONE, IRON, 6, t); for (const x of [-0.17, 0.17]) K.box(0.03, 0.05, 0.08, x, 0.95, -0.32, ONE, IRON, t); for (const x of [-0.245, 0.245]) { K.add(new THREE.CylinderGeometry(0.10, 0.10, 0.045, 14).rotateZ(PI / 2), BLACK, SLATE, { x, y: 0.10, z: -0.165 }); K.add(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 10).rotateZ(PI / 2), STEEL, PAINT, { x, y: 0.10, z: -0.165 }); }
  K.box(0.13, 0.42, 0.012, 0, 0.56, 0.248, ONE, IRON, { ...t, rx: 0.09 }); K.face([-0.07, 0.725, 0.262], [0.07, 0.725, 0.262], [0.07, 0.845, 0.2735], [-0.07, 0.845, 0.2735], ONE, PRINT, { uv: num ? AT.num2 : AT.num }); return K.done();
}
/** a yellow box of grit */
function gritBin() {
  const K = new Kit(), a = [[-0.52, 0.05, 0.30], [0.52, 0.05, 0.30], [0.52, 0.05, -0.30], [-0.52, 0.05, -0.30]], b = [[-0.60, 0.52, 0.37], [0.60, 0.52, 0.37], [0.60, 0.70, -0.37], [-0.60, 0.70, -0.37]]; for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; K.face(a[k], a[j], b[j], b[k], YELLOW, PAINT); }
  const L = (y, o) => [[-0.63 - o, 0.52 + y, 0.41 + o], [0.63 + o, 0.52 + y, 0.41 + o], [0.63 + o, 0.70 + y, -0.39 - o], [-0.63 - o, 0.70 + y, -0.39 - o]], p = L(0, 0), q = L(0.06, 0), r = L(0.115, -0.09); for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; K.face(p[k], p[j], q[j], q[k], YELLOW, PAINT); K.face(q[k], q[j], r[j], r[k], YELLOW, PAINT); } K.face(...r, YELLOW, PAINT);
  K.face([-0.30, 0.13, 0.3145], [0.30, 0.13, 0.3145], [0.30, 0.43, 0.3595], [-0.30, 0.43, 0.3595], ONE, PRINT, { uv: AT.grit }); for (const x of [-0.42, 0.42]) K.box(0.10, 0.05, 0.62, x, 0.025, 0, BLACK, PAINT); K.box(0.20, 0.03, 0.035, 0, 0.515, 0.425, BLACK, IRON); return K.done();
}
/** the green cabinet of the telephone company, on its plinth */
function cabinet() { const K = new Kit(), w = 0.60, d = 0.21, h = 1.22; K.box(1.26, 0.10, 0.48, 0, 0.05, 0, STONE, SLATE); K.box(2 * w, h, 2 * d, 0, 0.10 + h / 2, 0, GREEN, PAINT); K.face([-w + 0.01, 0.12, d + 0.004], [w - 0.01, 0.12, d + 0.004], [w - 0.01, h + 0.08, d + 0.004], [-w + 0.01, h + 0.08, d + 0.004], ONE, PRINT, { uv: AT.door }); K.box(2 * w + 0.06, 0.035, 2 * d + 0.07, 0, 0.10 + h + 0.017, 0, GREEN, PAINT); K.box(2 * w - 0.05, 0.03, 2 * d - 0.05, 0, 0.10 + h + 0.045, 0, GREEN, PAINT); return K.done(); }

const IRONS = [lin('#16302a'), lin('#1b1d20'), lin('#1b1d20'), lin('#2a1a16')], BINS = [lin('#2c5a34'), lin('#3f4246'), lin('#432613'), lin('#24427a')];
// along the Horbury ride: metres from the start, then the side (1: the rider's left, -1: right)
const PLACES = {
  horbury: {
    bench: [[24, 1], [37, 1], [1446, 1], [1478, 1], [3092, 1], [3106, -1], [4968, 1], [5230, -1], [6330, 1], [7236, -1], [8118, 1], [8596, 1], [8640, 1], [8700, -1]], post: [[62, -1], [716, 1], [1652, -1], [3140, 1], [3502, -1], [4574, 1], [5262, -1], [6018, 1], [6470, -1], [7300, 1], [8052, -1], [8566, 1]],
    litter: [[16, 1], [33, 1], [112, -1], [1412, 1], [3098, 1], [3560, -1], [6352, 1], [8092, 1], [8379, -1], [8441, 1], [8492, -1], [8538, 1], [8588, 1], [8634, -1], [8690, 1], [8744, -1]], grit: [[318, -1], [2140, 1], [2430, -1], [2870, 1], [5300, 1], [6000, -1], [7930, 1]], cabinet: [[196, -1], [780, 1], [1692, 1], [3330, -1], [4920, 1], [5760, -1], [6540, 1], [7420, -1], [8130, 1]],
  },
};
const COUNTS = { low: 0.5, medium: 0.8, high: 1 };

/** course: its name in PLACES, or none: benches and bins along the paths near the ride */
export function createFurniture({ route, roadIdx, bIdx, hf, pave, trees, edges, features, drives = [], taken = null, cfg, scene, course }) {
  const dots = [], K = kerbside({ route, roadIdx, bIdx, hf, pave, trees, edges, dots }), L = { bench: [], post: [], litter: [], bin0: [], bin1: [], grit: [], cabinet: [] }, tall = [], mat = kitMaterial(paint(), 'furniture'), group = new THREE.Group(); group.name = 'furniture'; const Q = new THREE.Vector3(), tmp = { seg: null, d: 0, t: 0, y: 0 };
  const put = (k, x, y, z, yaw, c, o) => { L[k].push({ x, y, z, yaw, c, ...o }); dots.push(x, y, z, 0, 1, 1, 1, 1, 1, 1); }, ok = (p) => p && !(taken && taken(p.x, p.z, 0.4)), P = PLACES[course], wide = (p, w) => p && [-w, w].every((q) => K.clear(p.x + p.o.tx * q, p.z + p.o.tz * q, 0.15));
  if (P) {
    // benches stand behind the pavement on open ground if there is some, else at its back; they look at the road
    for (const [s, side] of P.bench) for (const d of [0, 3, -3, 6, -6, 10, -10]) { const o = K.here(s + d), w = K.paved(o, side) ? o.vg + o.pv : 0.6; let p = null; for (const e of [0.55, -0.42]) { const k = o.hw + w + e, x = o.x + o.lx * side * k, z = o.z + o.lz * side * k; if ([-0.8, 0, 0.8].every((q) => K.clear(x + o.tx * q, z + o.tz * q, 0.35)) && ok({ x, z })) { p = { x, z, y: e > 0 ? hf.sample(x, z) : K.ground(x, z) }; break; } if (w < 1.8) break; } if (!p) continue; put('bench', p.x, p.y, p.z, Math.atan2(-o.lx * side, -o.lz * side), IRONS[L.bench.length % 4]); break; }
    for (const [s, side] of P.post) { const p = K.beside(s, side, 0.08); if (ok(p)) { put('post', p.x, p.y, p.z, p.road + PI); tall.push(p.x, p.y, p.z, 0, 1, 1, 1, 1, 1, 1); } }
    for (const [s, side] of P.litter) { const p = K.beside(s, side, 0.02); if (ok(p)) put('litter', p.x, p.y, p.z, p.road); }
    for (const [s, side] of P.grit) { let p = null; for (const d of [0, 4, -4, 8, -8, 13, -13]) { p = K.here(s + d).vg > 0.9 ? K.beside(s + d, side, 0, 0.5) : K.behind(s + d, side, 0.42, 0.3); if (wide(p, 0.62)) break; p = null; } if (ok(p)) put('grit', p.x, p.y, p.z, p.road); }
    for (const [s, side] of P.cabinet) { let p = null; for (const d of [0, 4, -4, 8, -8, 12, -12]) { p = K.behind(s + d, side, 0.30, 0.2); if (wide(p, 0.62)) break; p = null; } if (ok(p)) put('cabinet', p.x, p.y, p.z, p.road); }
    // the bins of the houses: at the end of the drive, against the wall
    for (const d of drives) { const h = hash2(d.x * 1.7, d.z * 2.3); if (h > 0.62 || d.deep < 4) continue; const n = h < 0.2 ? 3 : 2, sd = h * 100 % 1 < 0.5 ? 1 : -1, yaw = Math.atan2(-d.nx, -d.nz); for (let i = 0; i < n; i++) { const a = d.deep - 0.62 - (i > 1 ? 0.02 : 0), e = sd * (1.42 + (i - 0.5) * 0.66), x = d.x + d.nx * a - d.nz * e, z = d.z + d.nz * a + d.nx * e; if (bIdx.find(x, z) || (roadIdx.query(x, z, 0.4, null, tmp))) continue; let free = true; if (trees) trees(x, z, 0.9, () => { free = false; }); if (free) L[h * 1000 % 1 < 0.5 ? 'bin0' : 'bin1'].push({ x, y: hf.sample(x, z), z, yaw: yaw + (hash2(x, z) - 0.5) * 0.3, c: BINS[(i + (h * 40 | 0)) % 4] }); } }
  } else {
    // a park: benches along its paths, now and then a bin beside one; never on the ride's own ground
    const near = []; for (let s = 0; s < route.length; s += 4) { route.at(s, Q); near.push([Q.x, Q.z]); } const off = (x, z) => { let m = 1e9; for (const q of near) m = Math.min(m, (q[0] - x) ** 2 + (q[1] - z) ** 2); return Math.sqrt(m); }; let left = 0;
    for (const r of features.roads) { if ((r.k !== 'footway' && r.k !== 'path' && r.k !== 'stone') || r.tu || r.br) continue; for (let i = 0; i + 1 < r.p.length; i++) { const a = r.p[i], b = r.p[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]); if (l < 0.5) continue; for (left -= l; left < 0; left += 62 + 40 * hash2(a[0], b[2])) { const t = Math.min(1, Math.max(0, 1 + left / l)), px = a[0] + (b[0] - a[0]) * t, pz = a[2] + (b[2] - a[2]) * t, D = off(px, pz); if (D > 55 || D < 6) continue; const sd = hash2(px, pz) < 0.5 ? 1 : -1;
      for (const k of [sd, -sd]) { const nx = (b[2] - a[2]) / l * k, nz = -(b[0] - a[0]) / l * k, w = (r._w || 2) / 2 + 0.55, x = px + nx * w, z = pz + nz * w; if (off(x, z) < 4.6 || bIdx.find(x, z, 0.8) || !K.clear(x, z, 0.8) || roadIdx.query(x, z, 0.25, (g) => g.ref !== r, tmp)) continue; const yaw = Math.atan2(-nx, -nz); put('bench', x, hf.sample(x, z), z, yaw, IRONS[L.bench.length % 4]); if (L.bench.length % 2) { const X = x + nz * 1.45, Z = z - nx * 1.45; if (off(X, Z) > 4.2 && K.clear(X, Z, 0.3)) put('litter', X, hf.sample(X, Z), Z, yaw); } break; } } } }
  }
  const k = COUNTS[cfg.tier] ?? 0.8, sets = [], add = (key, make, near) => { if (!L[key].length) return; const s = new Stand(make(), mat, L[key], { near: near * k, name: key, shadow: true }); sets.push(s); group.add(s.mesh); };
  add('bench', () => bench(true), 150); add('post', postBox, 220); add('litter', litterBin, 140); add('bin0', () => wheelie(0), 110); add('bin1', () => wheelie(1), 110); add('grit', gritBin, 170); add('cabinet', cabinet, 170); scene.add(group);
  return { group, dots, tall, list: L, count: () => Object.fromEntries(Object.entries(L).map(([a, b]) => [a, b.length])), update(camera, q = 1) { for (const s of sets) s.update(camera, q); } };
}
