// The harbour town of level 3: where its harbour wall, its quays, the town gate, the square and every single house stand. Only numbers, no things: townhouse.js draws the
// houses, town.js puts everything up. One rides in from the sea, along the harbour wall, with the whole town in front and in the water.
import { COLS, X, clamp, lerp, ease, curve, nearest, inside, Room } from './lay.js';
import { contour } from './cliffs.js';

/** the road: along the harbour wall to the town gate, round the square, and along the quay (coast.js knows how it goes on). Exactly as long as the first road here was */
export const HARBOUR = [[1110, 191.47716], [1104, 140], [1095, 66], [1086.5, -2], [1079, -58], [1063, -93], [1026, -107.5], [950, -109.5]];
/** the edge of the land, from the east as far as the town gate: a headland that closes the harbour, the castle's rock, and the quay that nobody rides on */
const EDGE = [[1990, 130], [1800, 96], [1650, 116], [1530, 172], [1446, 206], [1380, 196], [1338, 152], [1314, 96], [1299, 40], [1288, -2], [1268, -32], [1236, -47], [1196, -53], [1150, -57], [1112, -59.5], [1090, -60.5], [1070, -61]];
export const CASTLE = { x: 1272, z: -62, r: 21, top: 21.5, yaw: 2.6 }, CHURCH = { x: 1006, z: -232 };
const HIGH = 88, LEVEL = 2.8, SQUARE = [1081, -113];   // how high the hill is behind the town; how high the quays are

// ---------------------------------------------------------------- the houses there are
/** w wide, d deep, fl floors, n windows side by side; g the ground floor (arch: vaults, shop, door, boat, hall); roof (gable: along the street, front, hip, flat); b balconies [floor, first window, last window];
 *  own: what only this one has */
export const KINDS = [
  { w: 6.2, d: 8.6, fl: 5, n: 2, g: 'arch', roof: 'gable', b: [[3, 0, 1]], own: ['bands'] },
  { w: 7.4, d: 8.8, fl: 4, n: 3, g: 'shop', roof: 'gable', b: [], own: ['loggia', 'sills'] },
  { w: 5.2, d: 8.2, fl: 6, n: 2, g: 'door', roof: 'flat', b: [[2, 0, 0], [4, 1, 1]], own: ['pergola', 'washing'] },
  { w: 8.6, d: 9.2, fl: 4, n: 3, g: 'shop', roof: 'hip', b: [[1, 1, 1], [2, 0, 2]], own: ['dormer', 'quoins'] },
  { w: 6.8, d: 8.6, fl: 5, n: 3, g: 'arch', roof: 'gable', b: [], own: ['painted', 'bands', 'cornice'] },
  { w: 9.6, d: 9.0, fl: 3, n: 4, g: 'hall', roof: 'flat', b: [[1, 1, 2]], own: ['balustrade', 'pots', 'quoins'] },
  { w: 5.8, d: 8.4, fl: 4, n: 2, g: 'door', roof: 'front', b: [[2, 0, 1]], own: ['washing', 'vine'] },
  { w: 7.8, d: 8.8, fl: 5, n: 3, g: 'shop', roof: 'hip', b: [[3, 0, 2], [1, 1, 1]], own: ['cornice', 'vine'] },
  { w: 6.4, d: 8.6, fl: 4, n: 2, g: 'boat', roof: 'gable', b: [[1, 0, 1]], own: ['oriel', 'nets'] },
  { w: 10.6, d: 9.4, fl: 4, n: 5, g: 'hall', roof: 'hip', b: [[1, 1, 3], [2, 2, 2]], own: ['hotel', 'bands', 'painted'] },
  // and on the hill, lower ones
  { w: 7.0, d: 8.0, fl: 3, n: 3, g: 'door', roof: 'gable', b: [[1, 1, 1]], own: ['terrace', 'pergola2'] },
  { w: 8.6, d: 8.2, fl: 2, n: 3, g: 'arch', roof: 'hip', b: [], own: ['terrace', 'loggia'] },
  { w: 6.2, d: 7.8, fl: 3, n: 2, g: 'door', roof: 'flat', b: [[2, 0, 1]], own: ['terrace', 'washing', 'pots'] },
  { w: 8.8, d: 8.0, fl: 2, n: 3, g: 'door', roof: 'gable', b: [], own: ['terrace', 'stairs', 'vine'] },
  { w: 5.6, d: 8.2, fl: 3, n: 2, g: 'door', roof: 'front', b: [[1, 0, 1]], own: ['terrace', 'painted'] },
  { w: 7.6, d: 8.2, fl: 3, n: 3, g: 'arch', roof: 'gable', b: [[1, 0, 0], [2, 1, 2]], own: ['terrace', 'bands'] },
];
/** how the walls are painted, all of it faded by the sun and the salt: ochre, salmon, red, cream, rose, lemon, apricot, brick, sand, and a little white and green */
export const WALLS = [[0.440, 0.220, 0.050], [0.425, 0.135, 0.066], [0.270, 0.046, 0.024], [0.470, 0.370, 0.215], [0.445, 0.190, 0.150], [0.490, 0.345, 0.085], [0.480, 0.262, 0.110], [0.340, 0.084, 0.026], [0.425, 0.312, 0.180], [0.520, 0.475, 0.385], [0.265, 0.310, 0.205], [0.455, 0.250, 0.068]];

// ---------------------------------------------------------------- the land
/** the road { way, S } -> what the land has to know about the town. (everything that lies behind the line `back` climbs the hill) */
export function harbourLand({ way, S }) {
  const right = (s, o) => { const p = way.at(s, -o); return [p.x, p.z]; }, first = (ok) => { for (let s = 200; s < 480; s++) if (ok(way.at(s, 0))) return s; return 340; };
  S.foot = first((p) => p.z < -60.5); S.gate = S.foot + 7; S.front = first((p) => p.x < 1036); S.arch0 = S.rocks - 46;   // where the harbour wall meets the land, the town gate, where the houses come up to the road, and the house that stands over it
  const back = [[1268, -80], [1236, -83], [1190, -87], [1116, -93], [1114, -138], [1104, -148], [1034, -150]]; for (let s = S.front + 22; s < S.head - 90; s += 8) back.push(right(s, 17.6 + 3 * ease(S.rocks, S.rocks + 60, s)));
  const B = curve(back, { step: 4, soft: 4 }), q = nearest(B, 470), last = B[B.length - 1], in_ = inside([...B, [last[0] - 60, last[1] - 160], [last[0] - 40, -1990], [1500, -1990], [1420, -300]]);
  // how high the hill is: none of it behind the castle, all of it behind the harbour, less and less along the road up the cliff
  const tall = (x, z) => HIGH * ease(1296, 1128, x + 0.22 * (z + 80)) * ease(470, 850, x);
  return {
    S, edge: EDGE, q, in_, B, square: SQUARE,
    /** metres behind the line (below nought: in front of it) */
    behind: (k) => (q.I[k] < 0 ? (in_[k] ? 999 : -999) : in_[k] ? q.D[k] : -q.D[k]),
    hill: (k, x, z, f = 0) => { if (!in_[k] || q.I[k] < 0) return 0; const d = Math.max(0, q.D[k] - 1.5), t = 1 - (1 - Math.min(1, d / 218)) ** 1.5; return tall(x, z) * t * ease(455, 250, q.D[k]) * (1 + 0.16 * f * ease(20, 90, d)); },
    /** the flat part between the houses and the water */
    flat: (k, x, z) => !in_[k] && x > 850 && x < 1262 && z > -175 && q.D[k] < 90,
  };
}
/** the bed of the harbour: pale sand, nowhere deeper than a boat needs. 1 in it .. 0 */
export const basin = (x, z) => ease(1.32, 0.72, Math.hypot((x - 1040) / 300, (z - 24) / 190));

// ---------------------------------------------------------------- the white village on the climb
/** how wide, how deep and how many floors its ten kinds of houses have (whitehouse.js builds them); the last one is the church */
export const CUBES = [[9.2, 8.0, 2], [8.8, 7.4, 2], [8.4, 9.0, 1], [11.4, 8.2, 2], [9.6, 6.6, 1], [8.0, 9.0, 3], [8.6, 7.8, 2], [7.0, 7.0, 2], [10.0, 7.6, 2], [12.4, 13.0, 3]];
/** how much higher the land is g metres to the right of the climb than the road there */
export const whiteHill = (S, s, g) => ease(S.climb - 50, S.climb + 46, s) * ease(S.via0 + 6, S.via0 - 96, s) * 35 * (1 - Math.exp(-Math.max(0, g - 8) / 62)) * ease(290, 150, g);
/** rows of houses one above the other, all of them looking at the bay. -> { houses, gaps, keep, bell (where the gate with the bells stands over the road) } */
export function whitePlan({ way, S, D, H }) {
  const { rnd, pick, int, n } = D, houses = [], gaps = [], keep = [], room = new Room(10), bell = S.climb + 168; let last = -1;
  const put = (s, o, kind, turn = 0) => { const p = way.at(s, -o), [w, d] = CUBES[kind], yaw = p.yaw + Math.PI / 2 + turn, sn = Math.sin(yaw), cs = Math.cos(yaw), C = []; for (const a of [-0.26, 0.26]) for (const b of [0.30, 0.72]) C.push([p.x + cs * a * w - sn * b * d, p.z - sn * a * w - cs * b * d]); if (C.some(([x, z]) => !room.free(x, z, w * 0.20))) return false; for (const [x, z] of C) { room.add(x, z, w * 0.24); keep.push([x, z, w * 0.30]); } houses.push({ x: p.x, z: p.z, y: H(p.x, p.z) + 0.05, yaw, kind, c: 0, s, o }); return true; };
  put(S.climb + 262, 74, 9, -0.10); put(bell + 16, 9.2, 6);   // the church high up in the middle of it, a chapel beside the gate with the bells
  const s0 = S.climb - 6, s1 = S.via0 - 50; for (let r = 0; r < 8; r++) {
    const g = r ? 9.4 + 11.4 * r : 8.6; let s = s0 + 9 * rnd(), left = int(2, 4); while (s < s1) {
      let kind = int(0, 8); if (kind === last) kind = (kind + 1 + int(0, 7)) % 9; if (!r && (kind === 2 || kind === 4)) kind = 7; const w = CUBES[kind][0], a = way.at(s, -g), b = way.at(s + 2, -g), k = Math.hypot(b.x - a.x, b.z - a.z) / 2, m = s + w / k / 2, edge = ease(s0 - 2, s0 + 34 + r * 12, m) * ease(s1 + 4, s1 - 30 - r * 12, m), q = g + (r ? pick(-1.2, 1.2) : pick(0, 0.5));
      if (Math.abs(m - bell) > (r ? 0 : 7) && 0.5 + 0.5 * n(m / 24 + r * 3.1, r * 1.7 + 5) < (r ? 0.30 : 0.45) + 0.66 * edge * ease(9.5, 4, r) && put(m, q, kind, r ? pick(-0.13, 0.13) : pick(-0.03, 0.03))) last = kind; else { const p = way.at(m, -g - 4); gaps.push([p.x, p.z, 3]); }
      s += (w + pick(0.15, 0.6)) / k; if (--left <= 0) { const e = pick(2.6, 6.0), p = way.at(s + e / k / 2, -g - 3.5); gaps.push([p.x, p.z, e / 2]); s += e / k; left = int(2, 4); } } }
  return { houses, gaps, keep, bell };
}

// ---------------------------------------------------------------- where the houses stand
/** H reads the land; -> { houses: [{ x, z, y, yaw, kind, c, row }], gaps: [[x, z, r]] (room for trees), keep } (x, z: the middle of the front, at the foot of the wall) */
export function townPlan({ way, S, D, H, land, offRoad, keepOut = [] }) {
  const { rnd, pick, int } = D, houses = [], gaps = [], keep = [], room = new Room(10); let lastKind = -1, lastC = -1; const kindOf = (list) => { let k = list[int(0, list.length - 1)]; if (k === lastKind) k = list[(list.indexOf(k) + 1 + int(0, list.length - 2)) % list.length]; return (lastKind = k); }, colour = () => { let c = int(0, WALLS.length - 1); if (c === 9 && rnd() < 0.55) c = 0; if (c === lastC) c = (c + 1 + int(0, 4)) % WALLS.length; return (lastC = c); };
  const body = (h) => { const K = KINDS[h.kind], sn = Math.sin(h.yaw), cs = Math.cos(h.yaw); for (const a of [-0.25, 0.25]) for (const b of [0.28, 0.72]) { const u = a * K.w, v = -b * K.d; room.add(h.x + cs * u + sn * v, h.z - sn * u + cs * v, K.w * 0.25); keep.push([h.x + cs * u + sn * v, h.z - sn * u + cs * v, K.w * 0.30]); } houses.push(h); return h; };
  /** a row of fronts along points [x, z] with the open side on the left as one walks along them */
  const row = (P, { kinds, y, gap = 0.06, from = 0, to = 1e9, skip = () => false, n = 0, far = null }) => {
    const s = [0]; for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const L = Math.min(s[s.length - 1], to), at = (d) => { let i = 0; while (i < s.length - 2 && s[i + 1] < d) i++; const t = clamp((d - s[i]) / (s[i + 1] - s[i] || 1), 0, 1), a = P[i], b = P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { x: lerp(a[0], b[0], t), z: lerp(a[1], b[1], t), tx: (b[0] - a[0]) / l, tz: (b[1] - a[1]) / l }; };
    let d = from, left = int(3, 7), out = 0, turn = 0; while (d < L - 4.6) {
      const kind = kindOf(kinds), w = KINDS[kind].w; if (d + w > L + 0.4) { const small = kinds.filter((k) => KINDS[k].w <= L - d + 0.4); if (!small.length) break; }
      const a = at(d + 0.15 * w), b = at(d + 0.85 * w), l = Math.hypot(b.x - a.x, b.z - a.z) || 1, tx = (b.x - a.x) / l, tz = (b.z - a.z) / l, back = far ? out + pick(-0.35, 0.35) : pick(0, 0.28), x = (a.x + b.x) / 2 - tz * back, z = (a.z + b.z) / 2 + tx * back, yaw = Math.atan2(tz, -tx) + (far ? turn : 0), m = [x - tz * KINDS[kind].d * 0.5, z + tx * KINDS[kind].d * 0.5];
      if (!skip(x, z, d, w) && (!far || room.free(m[0], m[1], w * 0.46))) { body({ x, z, y: y(x, z, d + w / 2), yaw, kind, c: colour(), row: n, s: d }); d += w + gap; if (far && --left <= 0) { const g = pick(2.6, 7.5); gaps.push([m[0] + tx * (w / 2 + g / 2), m[1] + tz * (w / 2 + g / 2), g / 2]); d += g; left = int(2, 5); out = pick(-1.9, 1.9); turn = pick(-0.10, 0.10); } } else d += far ? 3 : 1;
    }
  };
  const roadSide = (a, b, o) => { const P = []; for (let s = a; s <= b; s += 2) { const p = way.at(s, -o); P.push([p.x, p.z]); } return P; }, quay = () => LEVEL + 0.03, tallOnes = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], low = [10, 11, 12, 13, 14, 15];
  row([[1236, -66.5], [1190, -71], [1107.5, -77.5]], { kinds: tallOnes, y: quay });                                          // the quay in the east, seen across the water
  row([[1104.5, -80], [1104.5, -130]], { kinds: [0, 1, 4, 6, 7, 2], y: quay }); row([[1101, -136], [1038, -138]], { kinds: [3, 9, 1, 7, 4], y: quay });   // two sides of the square
  const sea0 = S.front + 3, hi = (s0) => (x, z, d) => way.at(s0 + d, 0).y + 0.05; row(roadSide(sea0, S.arch0 - 5.2, 7.7), { kinds: tallOnes, y: hi(sea0), n: 0 });   // the quay one rides along
  const c0 = S.arch0 + 5.4; row(roadSide(c0, S.head - 96, 8.7), { kinds: [...low, 0, 4, 6], y: hi(c0), gap: 0.1, far: true, skip: (x, z, d) => D.n(d / 34, 5.5) < -0.05 - 0.45 * ease(330, 60, d) });   // and up the cliff: houses and gardens
  // one above the other up the hill, more or less along lines of the same height
  const line = new Float32Array(COLS * COLS); for (let k = 0; k < line.length; k++) { const b = land.behind(k); if (b < -60 || b > 260) { line[k] = b; continue; } const x = X(k % COLS), z = X((k / COLS) | 0); line[k] = b + 3.4 * D.n(x / 41, z / 41) + 1.2 * D.n(x / 15, z / 15 + 5); } const behind = (k) => line[k]; for (let r = 1; r <= 12; r++) {
    const d = 5.0 + 12.4 * (r - 1), full = ease(13, 4.5, r); for (const line of contour(behind, d, { step: 3 })) {
      const P = line.filter((p) => p[1] > -420 && p[0] < 1262 && p[0] > 690); if (P.length < 8) continue; const fwd = (P[1][0] - P[0][0]) * -P[4][3] + (P[1][1] - P[0][1]) * P[4][2] < 0 ? P : P.slice().reverse();
      row(fwd.map((p) => [p[0], p[1]]), { kinds: r < 3 ? [0, 1, 4, 6, 7, 2, 15, 10] : r < 6 ? [...low, 0, 4, 1, 15] : low, y: (x, z) => H(x, z) + 0.15, far: true, gap: 0.05, n: r, from: rnd() * 6, skip: (x, z) => keepOut.some(([a, b, q]) => Math.hypot(a - x, b - z) < q) || H(x, z) < 3.2 || offRoad(x, z) < 15 || 0.5 + 0.5 * D.n(x / 33 + r * 3.7, z / 33) > 0.14 + 0.74 * full * ease(740, 930, x) });
    }
  }
  for (let i = 0; i < 1500; i++) { const x = 690 + 590 * rnd(), z = -430 + 350 * rnd(), k = Math.round((z - X(0)) / 4) * COLS + Math.round((x - X(0)) / 4), b = land.behind(k), r = pick(1.6, 3.2); if (b < 4 || b > 205 || rnd() > ease(660, 880, x) || H(x, z) < 3 || offRoad(x, z) < 13 || keepOut.some(([a, c, q]) => Math.hypot(a - x, c - z) < q - 3) || !room.free(x, z, r + 1.2)) continue; room.add(x, z, r * 0.7); gaps.push([x, z, r]); }   // trees wherever there is room for one
  return { houses, gaps, keep };
}
