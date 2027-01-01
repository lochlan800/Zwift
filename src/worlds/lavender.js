// Level 2, Lavender Evening: the last hour of a hot day in the south, purple fields as far as you can see, the sun just above them.
//
// The road leaves a hamlet under plane trees, crosses a river on an old stone bridge and runs dead straight between rows of lavender. Then sunflowers, an
// avenue of cypresses, an abbey, olive trees, a meadow where balloons wait for somebody to light their fires, and up through a village of pale stone that
// sits on its hill. From the windmill at the top the whole plain lies in front of you; down you go, and into the sun, to the gate.
import { crown } from './dress.js';
import { RES, HALF, COLS, TAU, X, clamp, lerp, ease, dice, curve, profile, Way, nearest, inside, within, reader, roadbed, level, Room } from './lay.js';
import { ROWS, CROP, rowMap, fieldOf, layFields } from './rows.js';
import { HOUSES } from './lavender-things.js';
export { build } from './lavender-things.js';
export { story } from './lavender-story.js';

export const BASE = 60, WATER = 57.2;                       // the plain; the river
const WIDE = 6.2, SEED = 20270102;
const ROAD = [[1345, 452], [1255, 432], [1130, 392], [985, 352], [830, 318], [650, 306], [480, 322], [346, 384], [262, 494], [236, 640], [170, 772], [44, 850], [-110, 868], [-262, 838], [-388, 754], [-452, 624], [-446, 478], [-404, 342], [-412, 204], [-492, 92], [-588, -24], [-596, -164], [-508, -268],
  [-420, -356], [-380, -478], [-420, -596], [-528, -668], [-662, -668], [-772, -598], [-862, -512], [-980, -478], [-1130, -506], [-1300, -546], [-1480, -588], [-1580, -612]];
const RIVER = [[1090, -1960], [1050, -1500], [985, -1100], [1020, -760], [960, -420], [1010, -90], [990, 160], [985, 352], [972, 540], [1030, 800], [985, 1120], [1040, 1480], [1010, 1960]];
const HILL = [-492, -470];                                  // the middle of the village's hill

/** the last hour of a hot day: the sun low in the west-north-west, gold over the fields, lilac behind you */
export const mood = {
  sun: { az: 289, el: 11.5, color: [1.0, 0.66, 0.36], power: 9.4 }, fog: 0.00013, ground: [0.46, 0.36, 0.24], desat: 0.50, grade: { sat: 1.12 }, edge: 3.2,
  sky: { top: [0.075, 0.150, 0.470], rise: [1.20, 0.62, 0.42], fall: [0.155, 0.150, 0.200], halo: 0.95, glow: [1, 0.56, 0.22], near: 0.95, wide: 0.30, low: [2.30, 1.05, 0.40], lowK: 0.80, lowH: 0.15, far: [0.86, 0.44, 0.74], farK: 0.62, farH: 0.15 },
  clouds: { shade: [0.66, 0.48, 0.76], lit: [1.22, 0.84, 0.62], gold: [1.55, 0.86, 0.42] },
  weather: { haze: 0.34, fogMul: 0.95, wind: 0.34, shade: 0.34, sunMul: 1.20 },
};

/** round about: a long pale ridge of limestone in the north, blue hills one behind the other everywhere else, low where the sun goes down */
export const range = {
  reach: 15600, top: 1500, focus: [[5.05, 0.7, 1.2], [6.1, 0.5, 1.2]], cut: { wide: 1700, deep: 0.085, sharp: 0.70, start: 900 }, air: { see: 9800, high: 620, from: 60, tint: [0.82, 0.74, 1.04] },
  shape: /* glsl */`
vec2 rangeShape(vec2 p) {
  float d = length(p), e = p.x / d, s = p.y / d; vec2 w = p + 900.0 * vec2(fbm(p / 2600.0, 3) - 0.5, fbm(p / 2600.0 + 31.0, 3) - 0.5); float west = smoothstep(0.55, 1.0, -e);
  float r = ridged(w / 4300.0 + 7.7, 4), low = fbm(w / 1500.0 + 3.0, 4), h = 46.0 + smoothstep(1900.0, 5200.0, d) * (70.0 + 360.0 * r * (1.0 - 0.45 * west)) + 90.0 * smoothstep(1900.0, 3200.0, d) * low;
  // the long ridge: steep and bare on the side we see, flat on top
  float a = dot(p - vec2(-600.0, -4700.0), vec2(0.97, -0.24)), b = dot(p - vec2(-600.0, -4700.0), vec2(0.24, 0.97)) + 260.0 * (fbm(vec2(a / 900.0, 2.0), 3) - 0.5); float len = smoothstep(4300.0, 2600.0, abs(a)), wall = smoothstep(520.0, -60.0, b) * smoothstep(-3400.0, -500.0, b), crest = 820.0 + 260.0 * fbm(vec2(a / 1300.0, 5.0), 3) + 150.0 * smoothstep(900.0, 0.0, abs(a + 1500.0));
  h = mix(h, max(h, crest), len * wall); return vec2(h, mix(1.0, 0.75, len * wall));
}`,
  look: /* glsl */`
vec3 rangeLook(vec3 p, float far, float gully, float open, inout vec3 n, inout float soft) {
  float n1 = fbm(p.xz / 1500.0, 4), n2 = fbm(p.xz / 260.0, 3), steep = 1.0 - n.y, y = p.y, fine = 1.0 - smoothstep(4200.0, 8500.0, far); vec2 tilt; float who = crowns(p.xz / 11.0, tilt);
  vec3 alb = mix(vec3(0.300, 0.262, 0.205), vec3(0.500, 0.455, 0.385), noise(vec2(y / 24.0 + n2 * 3.0, n1 * 7.0)));                                                         // pale limestone in layers
  vec3 heath = mix(vec3(0.185, 0.168, 0.082), vec3(0.105, 0.120, 0.052), smoothstep(0.35, 0.65, n2)); alb = mix(alb, heath, smoothstep(0.56, 0.34, steep) * 0.9);            // dry grass and thyme
  float wood = smoothstep(0.42, 0.58, n1 * 0.6 + n2 * 0.4 + (who - 0.5) * 0.10 - 0.12 * smoothstep(500.0, 1000.0, y)) * smoothstep(0.58, 0.40, steep); vec3 leaf = mix(vec3(0.030, 0.048, 0.022), vec3(0.070, 0.088, 0.032), who);
  alb = mix(alb, leaf, wood); n = normalize(n + vec3(tilt.x, 0.0, tilt.y) * 0.50 * wood * fine); soft = wood * 0.5;
  // fields on the flat land out there: purple, gold and green ones
  float flatland = smoothstep(0.090, 0.040, steep) * smoothstep(190.0, 110.0, y) * smoothstep(5600.0, 3600.0, far); if (flatland > 0.0) { vec2 q = TURN * p.xz / vec2(260.0, 170.0), i = floor(q), f = q - i; float h = h1(i + 5.0), edge = smoothstep(0.02, 0.05, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y))); vec3 c = h < 0.36 ? vec3(0.150, 0.088, 0.300) : h < 0.64 ? vec3(0.420, 0.310, 0.130) : h < 0.82 ? vec3(0.130, 0.150, 0.050) : vec3(0.330, 0.250, 0.170); alb = mix(alb, mix(vec3(0.050, 0.062, 0.026), c, edge), flatland); soft = mix(soft, 0.35, flatland); }
  return alb;
}`,
};

// ---------------------------------------------------------------- fields
/** what is grown where: along the road from s to `to`, on one side (1 left, -1 right) between two distances from it, or inside a ring. dir: which way the rows run */
function fields({ way, S, D, road }) {
  const head = (s) => { const p = way.at(s, 0); return Math.atan2(p.tx, p.tz); }, by = (crop, side, s, to, o0, o1, dir, more) => ({ crop, side, s, to, o0, o1, dir, ...more });
  return [
    by('lavender', -1, S.rows, S.turn - 60, 4.6, 185, head(S.rows + 200), { gap: 1.75 }),
    by('lavender', 1, S.rows + 12, S.turn - 20, 4.6, 200, head(S.rows + 200) + 1.18, { gap: 1.85 }),
    by('stubble', -1, S.turn - 34, S.sun - 40, 7, 210, head(S.turn) + 0.5, { gap: 2.4 }),
    by('sunflower', 1, S.sun, S.sun + 400, 4.4, 62, head(S.sun + 120), { gap: 1.30 }),
    by('sunflower', -1, S.sun - 20, S.sun + 330, 4.4, 84, head(S.sun + 120) + 0.28, { gap: 1.30 }),
    by('lavender', 1, S.abbey - 88, S.abbey + 76, 8.5, 74, head(S.abbey) + Math.PI / 2, { gap: 1.80 }),
    by('stubble', -1, S.abbey - 200, S.abbey + 130, 12, 230, head(S.abbey) + 0.9, { gap: 2.4 }),
    by('vine', 1, S.balloons - 60, S.climb - 30, 5.2, 130, head(S.balloons + 150) + 0.9, { gap: 2.3 }),
    by('lavender', 1, S.plain, S.finish + 130, 5.0, 340, head(S.finish - 250), { gap: 1.75 }),
    by('lavender', -1, S.plain - 20, S.finish + 130, 5.0, 340, head(S.finish - 250), { gap: 1.75 }),
    by('lavender', 1, S.climb + 60, S.gate - 130, 9, 46, head(S.climb + 200), { gap: 2.0 }),
  ];
}

// ---------------------------------------------------------------- what people have built: here only where it stands (lavender-things.js draws it)
function places({ way, S, D, H, road }) {
  const { rnd, pick, int } = D, keep = [], toRoad = (s, o, turn = 0) => { const p = way.at(s, o), q = way.at(s, 0); return { x: p.x, z: p.z, road: q.y, yaw: Math.atan2(q.x - p.x, q.z - p.z) + turn }; }, free = new Room(12);
  const house = (q, more) => { keep.push([q.x, q.z, 7.4]); return { ...q, r: 7, soft: 9, ...more }; }, houses = [];
  // the hamlet at the start: six houses round a small square
  for (const [d, o, turn] of [[-46, 15.5, 0.05], [-30, -15, 0], [-8, 17, -0.05], [10, -16.5, 0.08], [72, 15.5, 0.04], [86, -16, -0.06], [-70, -16, 0.1]]) { const q = toRoad(S.start + d, o, turn); houses.push(house(q, { base: q.road, lo: -0.3, hi: 0.5, kind: int(0, 7), key: S.start + d })); free.add(q.x, q.z, 7); }
  const fountain = { ...toRoad(S.start + 38, 13.5), r: 7, soft: 7 }; fountain.base = fountain.road; fountain.lo = -0.1; fountain.hi = 0.1; keep.push([fountain.x, fountain.z, 6.5]);
  // the village: house beside house up the street, through the gate to the square at the top
  for (const side of [1, -1]) { let s = S.gate + 12; let last = -1; while (s < S.square - 8) { let kind = int(0, 7); if (kind === last) kind = (kind + 3) % 8; last = kind; const { w, d } = HOUSES[kind], q = toRoad(s + w / 2, side * (WIDE / 2 + 1.7 + d / 2), 0); houses.push(house(q, { base: q.road, lo: 0.0, hi: 0.0, street: true, kind, key: s, soft: 4, r: 5.5 })); free.add(q.x, q.z, 5); s += w + (rnd() < 0.16 ? pick(1.6, 2.6) : 0.02); } }
  for (const [d, o, turn] of [[14, 19, 0], [27, 17.5, -0.3], [8, -14, 0], [22, -16, 0.15], [37, -18, 0.3]]) { const q = toRoad(S.square + d, o, turn); houses.push(house(q, { base: q.road, lo: 0, hi: 0.3, kind: [0, 2, 4, 7, 5][Math.round(d) % 5], key: S.square + d })); free.add(q.x, q.z, 6.5); }
  const church = { x: HILL[0] + 20, z: HILL[1] - 34, yaw: 1.9, r: 17, soft: 16 }, mill = { ...toRoad(S.top + 4, 27), r: 9, soft: 20 }; keep.push([church.x, church.z, 19], [mill.x, mill.z, 15]); free.add(church.x, church.z, 17); free.add(mill.x, mill.z, 12);
  const slope = (x, z) => [(H(x + 4, z) - H(x - 4, z)) / 8, (H(x, z + 4) - H(x, z - 4)) / 8];
  for (let i = 0; i < 2600 && houses.length < 92; i++) { const a = rnd() * TAU, r = 30 + 200 * Math.sqrt(rnd()), x = HILL[0] + Math.sin(a) * r, z = HILL[1] + Math.cos(a) * r, y = H(x, z); if (y < BASE + 24 || road(x, z) < 15 || !free.free(x, z, 5.4)) continue; const [gx, gz] = slope(x, z), g = Math.hypot(gx, gz); if (g > 0.62) continue; free.add(x, z, 5.4); houses.push(house({ x, z, yaw: Math.atan2(-gx, -gz) + pick(-0.25, 0.25) }, { kind: int(0, 7), key: 1e4 + Math.round(Math.atan2(x - HILL[0], z - HILL[1]) * 8) * 10 + r / 100, r: 5, soft: 6 })); }
  const farms = []; for (const [x, z, yaw] of [[560, 20, 0.4], [300, -60, 2.2], [90, 430, 1.1], [620, 640, 3.4], [-60, 210, 5.0], [-960, -160, 1.9], [-1180, -930, 0.3], [-700, 330, 2.0], [420, 1010, 3.0]]) { if (road(x, z) < 60) continue; farms.push([x, z]); for (const [a, b, t] of [[0, 0, 0], [13, 5, 1.57]]) { const c = Math.cos(yaw), s = Math.sin(yaw), px = x + a * c + b * s, pz = z - a * s + b * c; houses.push(house({ x: px, z: pz, yaw: yaw + t }, { kind: a ? 3 : 6, key: 2e4 + x, soft: 14 })); } keep.push([x + 6, z, 16]); }
  const arch = { ...way.at(S.gate, 0) }; for (const o of [-6.5, 6.5]) { const p = way.at(S.gate, o); keep.push([p.x, p.z, 5]); }
  // the abbey, a stone hut in the lavender, the meadow with its balloons
  const abbey = { ...toRoad(S.abbey, 104), r: 34, soft: 26 }, hut = { ...toRoad(S.rows + 262, -62), r: 5, soft: 8 }; keep.push([abbey.x, abbey.z, 40], [hut.x, hut.z, 7]);
  const balloons = []; for (let i = 0; i < 12; i++) { const s = S.balloons + 16 + 300 * (i + 0.5) / 12, o = -(27 + [4, 56, 24, 88, 0, 46, 74, 14, 100, 2, 62, 30][i]), q = toRoad(s, o); balloons.push({ x: q.x, z: q.z, yaw: q.yaw, i, o: -o, s }); keep.push([q.x, q.z, 15]); }
  // round bales in the stubble, bee hives by the lavender, stone posts at the corners of the fields
  const bales = []; for (let i = 0; i < 400 && bales.length < 54; i++) { const [a, b, o0, o1] = i % 2 ? [S.turn - 30, S.sun - 50, 11, 150] : [S.abbey - 190, S.abbey + 120, 16, 170], s = pick(a, b), o = -pick(o0, o1), p = way.at(s, o); if (road(p.x, p.z) < 9 || !free.free(p.x, p.z, 9)) continue; free.add(p.x, p.z, 9); bales.push({ x: p.x, z: p.z, yaw: rnd() * 6.3, stand: rnd() < 0.16 }); }
  const hives = []; for (const [s, o] of [[S.rows + 92, 10.5], [S.plain + 150, -10]]) for (let i = 0; i < 6; i++) { const p = way.at(s + i * 1.9, o * 1); hives.push({ x: p.x, z: p.z, yaw: p.yaw + (o > 0 ? -1 : 1) * Math.PI / 2 + pick(-0.1, 0.1), c: i }); keep.push([p.x, p.z, 1.6]); }
  const ring = { ...way.at(S.ring, 0) }; for (const o of [0, 7, -7]) for (const d of [-7, 0, 7]) { const p = way.at(S.ring + d, o); keep.push([p.x, p.z, 3.4]); }
  const lamps = []; for (let s = S.start - 40, i = 0; s < S.start + 110; s += 15, i++) { const p = way.at(s, (i % 2 ? 1 : -1) * 4.7); lamps.push({ x: p.x, z: p.z, yaw: p.yaw + (i % 2 ? Math.PI : 0) }); keep.push([p.x, p.z, 0.8]); }
  const cross = [[S.turn - 8, 9], [S.climb - 14, -8.5]].map(([s, o]) => toRoad(s, o)); for (const q of cross) keep.push([q.x, q.z, 2.2]);
  return { houses, farms, fountain, church, mill, arch, abbey, hut, balloons, bales, hives, ring, lamps, cross, keep };
}

/** the land: everything main.js builds a ride from (data.js), made up */
export function land(seed = SEED) {
  const D = dice(seed), { n } = D, flat = curve(ROAD, { soft: 16 }), plan = new Way(flat, () => 0), find = (i) => { const [x, z] = ROAD[i]; let b = 0, m = 1e9; for (let k = 0; k < flat.length; k++) { const d = Math.hypot(flat[k][0] - x, flat[k][1] - z); if (d < m) { m = d; b = plan.s[k]; } } return b; };
  const S = { start: 76, bridge: find(3), rows: find(3) + 74, turn: find(7), sun: find(8) + 20, avenue: find(11) - 20, abbey: find(12) + 14, olives: find(13) + 30, balloons: find(16) - 30, climb: find(18) - 24, gate: find(21) + 48, square: find(24) - 10, top: find(24) + 140, down: find(28) + 30, plain: find(29) + 10, finish: 4690 }; S.ring = S.finish + 8;
  const B = BASE, high = profile([[0, B + 9.6], [S.start, B + 9.4], [S.start + 130, B + 8.6], [S.bridge - 60, B + 6.6], [S.bridge, B + 6.5], [S.bridge + 70, B + 5.4], [S.rows + 90, B + 5.6], [S.rows + 270, B + 8.8], [S.rows + 420, B + 7.4], [S.turn, B + 8.8], [S.sun, B + 11.6], [S.sun + 170, B + 12.6], [S.sun + 330, B + 9.8], [S.avenue, B + 8.2], [S.abbey, B + 8.7], [S.olives, B + 10.2],
    [S.olives + 130, B + 13], [S.balloons - 90, B + 10.6], [S.balloons, B + 9.8], [S.climb - 60, B + 9.4], [S.climb, B + 10.4], [S.climb + 130, B + 17], [S.climb + 260, B + 26], [S.climb + 370, B + 35.2], [S.gate, B + 41.6], [S.gate + 120, B + 45.2], [S.square, B + 48.4], [S.square + 60, B + 49.4], [S.top, B + 50.4], [S.top + 60, B + 48.4], [S.top + 160, B + 41.6], [S.top + 280, B + 32.2], [S.top + 400, B + 22.6], [S.top + 500, B + 15.0], [S.plain + 40, B + 9.6], [S.plain + 260, B + 7.2], [S.finish - 220, B + 8.0], [S.finish, B + 9.6], [plan.len, B + 9.8]], 40);
  const way = new Way(flat, high), L = way.len, road = nearest(flat, 420), river = curve(RIVER, { step: 6, soft: 4 }), rn = nearest(river, 560), cell = (x, z) => clamp(Math.round((z + HALF) / RES), 0, COLS - 1) * COLS + clamp(Math.round((x + HALF) / RES), 0, COLS - 1);
  const offRoad = (x, z) => road.D[cell(x, z)], alongRoad = (x, z) => { const i = road.I[cell(x, z)]; return i < 0 ? -1 : way.s[i]; }, RW = (i) => 8.2 + 1.5 * n(i / 9, 2.2), bank = (x, z) => { const k = cell(x, z); return rn.D[k] - (rn.I[k] < 0 ? 8 : RW(rn.I[k])); };
  // ---- the plain, the river in its bed, the village's hill, woods and pale rock towards the edge of the map (but low in the west)
  const h = new Float32Array(COLS * COLS), lc = new Uint8Array(COLS * COLS), h0 = (x, z, k) => {
    const q = Math.hypot(x + 60, z - 100), a = Math.atan2(x, -z), west = ease(0.35, 0.95, -Math.sin(a)) * ease(0.9, 0.2, Math.abs(Math.cos(a))), rim = ease(900, 1900, q) * (1 - 0.82 * west) * ease(0.2, 0.9, Math.min(1, road.D[k] / 420)) * ease(40, 540, rn.D[k]), g = D.ridge(x / 720 + 5.1, z / 720 + 2.7, 4);
    const roll = 5.5 * D.fbm(x / 420, z / 420, 3) + 1.1 * n(x / 70, z / 70), big = rim * (34 + 120 * g + 60 * ease(0.3, 1, Math.cos(a)));
    const dx = x - HILL[0], dz = z - HILL[1], r = Math.hypot(dx, dz * 0.94) * (1 + 0.10 * n(Math.atan2(dx, dz) * 1.3, 8.8)), mount = 54 * (1 - ease(60, 330, r)) ** 1.12 + 3.5 * ease(60, 10, r) + 9 * Math.exp(-(((x + 590) / 120) ** 2 + ((z + 660) / 90) ** 2)) * ease(0, 200, r);
    const own = BASE + 7.5 + roll * ease(20, 160, road.D[k]) * 0.8 + big + mount, i = road.I[k]; if (i < 0 || road.D[k] > 190) return own; const s = way.s[i], t = ease(S.climb - 60, S.climb + 120, s) * ease(S.plain + 120, S.plain - 60, s); return t <= 0 ? own : lerp(own, way.pts[i][1] + 1.6 * n(x / 46, z / 46), t * ease(190, 14, road.D[k]) * 0.9);
  };
  for (let j = 0, k = 0; j < COLS; j++) for (let i = 0; i < COLS; i++, k++) { const x = X(i), z = X(j), b = rn.D[k] < 290 ? bank(x, z) : 290; h[k] = Math.min(h0(x, z, k), b < 0 ? WATER - 0.5 - Math.min(2.2, -b * 0.35) : lerp(WATER + 0.25 + b * 0.34, h0(x, z, k), ease(4, 70, b))); }
  // steps in the hillside under the village, held by dry walls
  for (let k = 0; k < h.length; k++) { const x = X(k % COLS), z = X(Math.floor(k / COLS)), r = Math.hypot(x - HILL[0], z - HILL[1]); if (r > 340 || road.D[k] < 7) continue; const t = ease(340, 290, r) * ease(70, 120, r) * ease(7, 16, road.D[k]), v = (h[k] - BASE) / 2.8, f = Math.floor(v), u = v - f; h[k] = lerp(h[k], BASE + (f + 0.20 * u + 0.80 * ease(0.66, 0.96, u)) * 2.8, t * 0.8); }
  const over = (s) => Math.abs(s - S.bridge) < 17; roadbed(h, way, { flat: 6.6, slope: 0.44, reach: 90, drop: 0.14, free: over });
  for (let k = 0; k < h.length; k++) if (rn.D[k] < 30) { const x = X(k % COLS), z = X(Math.floor(k / COLS)), b = bank(x, z); if (b < 0.5) h[k] = Math.min(h[k], WATER - 0.45 - Math.min(2.2, Math.max(0, -b) * 0.35)); }
  const things = places({ way, S, D, H: reader(h), road: offRoad }); for (const q of [...things.houses, things.fountain, things.church, things.mill, things.abbey, things.hut]) q.y = level(h, q.x, q.z, q.r, q.soft, q.base !== undefined ? clamp(reader(h)(q.x, q.z), q.base + q.lo, q.base + q.hi) : undefined);
  for (let k = 0; k < h.length; k++) if (road.D[k] < 5.6 && !over(way.s[road.I[k]])) h[k] = way.pts[road.I[k]][1] - 0.14;   // (and the street keeps its own height between the houses)
  const H = reader(h), water = (x, z) => bank(x, z) < 0, shore = (x, z) => Math.max(0, bank(x, z));
  // ---- the fields, and what grows between them. 0 grass, 1 fields, 2 wood, 4 the river's edge, 6 mown, 7 scrub
  const G = { seed, D, way, S, L, h, lc, H, river, things, water, far: shore, offRoad, alongRoad, over, road, BASE, WATER, WIDE, HILL };
  const wood = G.wood = (x, z) => { const q = Math.hypot(x + 60, z - 100), west = ease(-700, -1300, x); return ease(900, 1350, q) * 1.5 - 0.42 - 0.9 * west * ease(500, 900, Math.abs(z + 500)) - 0.7 * west + 0.85 * D.fbm(x / 230 + 7, z / 230, 3) - 0.9 * ease(90, 30, offRoad(x, z)) - 0.9 * ease(330, 200, Math.hypot(x - HILL[0], z - HILL[1])); };
  const wide = things.keep.filter((q) => q[2] > 12); G.fields = fields({ way, S, D, road }).map((f, i) => fieldOf(f, i, G)); G.crop = layFields(G, { turn: 0.35, cell: [205, 138], free: (x, z, k) => { if (road.D[k] < 105 || (road.D[k] < 190 && way.s[road.I[k]] > S.olives - 30 && way.s[road.I[k]] < S.plain)) return 0; const m = ease(330, 350, Math.hypot(x - HILL[0], z - HILL[1])) * ease(26, 40, rn.D[k] - 9); if (m <= 0 || Math.hypot(x + 60, z - 100) > 1700 || wide.some(([a, b, r]) => Math.hypot(x - a, z - b) < r * 1.5 + 8)) return 0; return m * ease(0.30, 0.12, wood(x, z)); }, kinds: [['lavender', 0.20, 0], ['lavender', 0.38, 1], ['sunflower', 0.52, 0], ['stubble', 0.70, 1], ['vine', 0.84, 0]] });
  const town = (x, z, k) => { const d = road.D[k], s = d < 60 ? way.s[road.I[k]] : -1; return (d < 15 && s > S.gate - 8 && s < S.square + 62) || (d < 13 && s > S.start - 74 && s < S.start + 152) || Math.hypot(x - things.fountain.x, z - things.fountain.z) < 17 || Math.hypot(x - things.church.x, z - things.church.z) < 19; };
  for (let j = 0, k = 0; j < COLS; j++) for (let i = 0; i < COLS; i++, k++) {
    const x = X(i), z = X(j), g = i > 0 && i < COLS - 1 ? (h[k + 1] - h[k - 1]) / 8 : 0, f = j > 0 && j < COLS - 1 ? (h[k + COLS] - h[k - COLS]) / 8 : 0, steep = Math.hypot(g, f), b = rn.D[k] < 60 ? bank(x, z) : 99;
    lc[k] = b < 0 ? 4 : town(x, z, k) ? 5 : steep > 1.0 ? 7 : wood(x, z) > 0.34 ? 2 : road.D[k] < 7 ? 6 : Math.hypot(x - HILL[0], z - HILL[1]) < 250 && h[k] > BASE + 22 ? 7 : 0;
  }
  G.names = { start: 'Lavender Evening' }; return G;
}

// ---------------------------------------------------------------- the ground
/** r: how much of the ground is a field; g: wild flowers; b: how dry the grass is; a: which field (rows.js) */
export const soil = (G, features) => {
  const { D, S, road, way, wood } = G, { n, fbm } = D, map = rowMap(G), poppies = (s, d, x, z) => (d > 180 ? 0 : 1.1 * ease(S.balloons - 40, S.balloons + 30, s) * ease(S.climb + 20, S.climb - 60, s) * ease(180, 120, d) * ease(-0.16, 0.10, fbm(x / 52 + 21, z / 52, 3)));   // the balloons' meadow is full of poppies
  for (let j = 0, k = 0; j < COLS; j++) for (let i = 0; i < COLS; i++, k++) { const x = X(i), z = X(j), q = k * 4, dr = road.D[k], far = G.water(x, z) ? 0 : ease(0, 26, G.far(x, z)); map[q + 1] = 255 * clamp(ease(0.20, 0.50, fbm(x / 90 + 3, z / 90, 3) + 0.30 * ease(26, 6, dr)) * ease(0.34, 0.05, wood(x, z)) + poppies(way.s[road.I[k]], dr, x, z), 0, 1) * far; map[q + 2] = 255 * clamp((0.55 + 0.9 * fbm(x / 160 + 9, z / 160, 3)) * ease(0, 46, G.far(x, z)), 0, 1); }
  return {
    map, uniforms: ROWS.uniforms,
    grass: /* glsl */`vec3 soilGrass(vec3 g, vec4 a, vec4 b, vec4 c, float rough) { return mix(g, mix(vec3(0.205, 0.168, 0.066), vec3(0.120, 0.128, 0.040), smoothstep(0.30, 0.70, b.g * 0.6 + c.b * 0.4)), 0.72); }   // grass at the end of a hot month`,
    land: CROP + /* glsl */`
void soilLand(vec3 w, vec2 uv, vec3 N, float px, vec4 sa, vec4 sb, vec4 n1, vec4 n2, vec4 n3, vec4 n4, inout vec3 alb, inout float veg, inout float rgh) {
  vec4 so = texture2D(uSoil, uv); float away = smoothstep(9.0, 46.0, distance(w, cameraPosition));
  alb = mix(alb, mix(vec3(0.090, 0.066, 0.036), vec3(0.150, 0.112, 0.058), n3.b * 0.6 + n4.g * 0.4) * (0.80 + 0.40 * n4.a), sa.g * 0.80); veg = mix(veg, 0.5, sa.g * 0.8);   // dry needles under the trees
  vec3 dry = mix(vec3(0.300, 0.228, 0.098), vec3(0.215, 0.178, 0.072), n3.g) * (0.82 + 0.36 * n4.a); alb = mix(alb, dry, so.b * 0.42 * (1.0 - sa.g));
  float rock = smoothstep(0.84, 0.62, N.y + (n3.g - 0.5) * 0.18 + (n4.g - 0.5) * 0.08);   // pale stone, and the walls of the terraces: courses of flat stones
  if (rock > 0.0) { float y = w.y / 0.17 + (n3.r - 0.5) * 0.8, c = floor(y), x = dot(w.xz, normalize(vec2(-N.z, N.x) + 1e-4)) / 0.42 + soHash(vec2(c, 3.0)).x * 5.0; vec4 h = soHash(vec2(floor(x), c)); float j = max(1.0 - smoothstep(0.03, 0.12, min(fract(y), 1.0 - fract(y))), 1.0 - smoothstep(0.02, 0.07, min(fract(x), 1.0 - fract(x)))) * (1.0 - smoothstep(0.02, 0.09, px)); vec3 st = mix(vec3(0.300, 0.262, 0.200), vec3(0.480, 0.432, 0.350), h.x) * (0.72 + 0.36 * n4.a + 0.20 * n3.b) * (1.0 - 0.72 * j); alb = mix(alb, st, rock); veg *= 1.0 - rock; }
  float d1 = smoothstep(0.46, 0.62, texture2D(uNoise, w.xz / 19.0).g), d2 = smoothstep(0.45, 0.65, texture2D(uNoise, w.xz / 27.0 + 0.4).b); vec3 fl = mix(vec3(0.50, 0.022, 0.012), mix(vec3(0.66, 0.50, 0.05), vec3(0.36, 0.24, 0.60), d2), d1);
  float many = smoothstep(0.62, 1.0, so.g); fl = mix(fl, vec3(0.50, 0.022, 0.012), many * 0.75); alb = mix(alb, fl, clamp(so.g * mix(0.03, mix(0.15, 0.62, many), away) * (0.10 + 1.3 * n3.g + 0.9 * (n4.a - 0.4)), 0.0, 0.92) * (1.0 - sa.g) * (1.0 - rock) * (1.0 - so.r));   // poppies and broom
  if (sa.a > 0.02) {   // flagstones between the houses on the hill; raked gravel under the planes
    float hill = 1.0 - smoothstep(250.0, 280.0, distance(w.xz, vec2(${HILL[0].toFixed(1)}, ${HILL[1].toFixed(1)}))), yy; vec2 q = mat2(0.72, 0.69, -0.69, 0.72) * w.xz; yy = q.y / 0.66 + 0.10 * sin(q.x * 0.9); float r = floor(yy); vec4 a = soHash(vec2(r, 11.0)); float xx = q.x / (0.62 + 0.50 * a.x) + a.y * 9.0; vec4 h = soHash(vec2(floor(xx), r)); float j = (1.0 - smoothstep(0.02, 0.055, min(min(fract(xx), 1.0 - fract(xx)), min(fract(yy), 1.0 - fract(yy))))) * (1.0 - smoothstep(0.03, 0.12, px));
    vec3 st = mix(vec3(0.330, 0.285, 0.215), vec3(0.475, 0.420, 0.330), h.x) * (0.80 + 0.36 * n4.a) * (1.0 - 0.62 * j) * (0.86 + 0.28 * n3.g), gr = mix(vec3(0.300, 0.245, 0.170), vec3(0.420, 0.355, 0.255), n4.g * 0.6 + n3.b * 0.4) * (0.78 + 0.46 * n4.a); alb = mix(alb, mix(gr, st, hill), sa.a); veg *= 1.0 - sa.a; rgh = mix(rgh, 0.86, sa.a);
  }
  vec4 f = cropGround(w, so, px, n2, n3, n4); alb = mix(alb, f.rgb, f.a * (1.0 - rock)); veg = mix(veg, 0.75, f.a);
}`,
    road: /* glsl */`
void soilRoad(vec3 w, float u, float v, float hw, float px, vec4 n2, vec4 n3, vec4 n5, inout vec3 c, inout float rough) {   // old pale tarmac with mended places, sandy edges; setts in the village
  float in_ = hw - abs(v), near = 1.0 - smoothstep(0.005, 0.030, px), fu = px * 0.8 + 1e-4, lane = exp(-pow((abs(v) - hw * 0.46) / 0.62, 2.0)), patch_ = smoothstep(0.60, 0.63, texture2D(uNoise, vec2(u / 23.0, v / 9.0 + 0.3)).g);
  c = vec3(0.170, 0.152, 0.134) * (0.90 + 0.20 * n2.g) * (1.0 + (n5.a - 0.5) * 0.46 * near) * (1.0 + 0.10 * lane) * mix(1.0, 0.74, patch_ * 0.7); c = mix(c, vec3(0.330, 0.262, 0.180) * (0.8 + 0.4 * n5.g), smoothstep(0.62, 0.05, in_ + 0.9 * (n3.g - 0.5)) * 0.85);
  float line = smoothstep(0.34 - fu, 0.36, in_) * (1.0 - smoothstep(0.46, 0.48 + fu, in_)) * smoothstep(0.0, 0.05, abs(fract(u / 4.0) - 0.5) - 0.12) * (0.55 + 0.35 * n5.g); c = mix(c, vec3(0.56, 0.54, 0.50), line * clamp(0.11 / max(fu, 1e-4), 0.0, 1.0));
  float town = max(1.0 - smoothstep(0.0, 6.0, distance(w.xz, vec2(${G.things.arch.x.toFixed(1)}, ${G.things.arch.z.toFixed(1)})) - 8.0), 1.0 - smoothstep(0.0, 6.0, townAt(w.xz)));
  if (town > 0.0) { // (big flagstones of all shapes, worn round at the edges)
    vec4 F = flagsAt(vec2(u, v + 40.0) + (n5.rg - 0.5) * 0.07, 0.88); float k = max(px * 0.7, 0.007), q = mix(1.0, calm(0.40), F.w), j = (1.0 - smoothstep(0.019 - k, 0.019 + k, F.x)) * min(1.0, 0.021 / k) * q, far = (1.0 - smoothstep(0.16, 0.60, px)) * calm(0.88);
    vec3 st = mix(vec3(0.300, 0.258, 0.204), vec3(0.452, 0.398, 0.318), mix(0.5, F.y, 0.72 * far)) * (0.80 + 0.22 * n3.g + 0.20 * n5.g) * (1.0 - 0.44 * j) * (1.0 - 0.13 * (1.0 - smoothstep(0.0, 0.10, F.x)) * q * far); st = mix(st, st * vec3(1.07, 0.97, 0.84), F.z * 0.7 * far);
    float gut = 1.0 - smoothstep(0.10, 0.16 + fu, abs(v)); st *= 1.0 - 0.25 * gut; c = mix(c, st, town); }
  rough = mix(0.90, 0.72, town);
}`.replace('void soilRoad(', `float townAt(vec2 p) { float d = 1e3; ${(() => { const P = []; for (let s = S.gate; s <= S.square + 46; s += 22) { const a = way.at(s, 0); P.push(`d = min(d, distance(p, vec2(${a.x.toFixed(1)}, ${a.z.toFixed(1)})) - 13.0);`); } return P.join(' '); })()} return max(d, 0.0); }\nvoid soilRoad(`),
    flower: /* glsl */`
bool soilFlower(vec2 p, vec4 m, vec4 r, out float R, out float H, out float notch, out float cup, out vec3 petal, out vec3 mid) {
  vec4 so = textureLod(uSoil, gridUV(p), 0.0); notch = 0.90; cup = 0.5; R = 0.020; H = m.y * (0.85 + 0.45 * r.x); petal = vec3(0.70, 0.050, 0.012); mid = vec3(0.020, 0.018, 0.020); bool tall = m.z > 0.5; if (so.r > 0.25) return false;
  float f1 = textureLod(uNoise, p / 8.3, 0.0).g, f2 = textureLod(uNoise, p / 12.1 + 0.5, 0.0).b, f3 = textureLod(uNoise, p / 15.7 + 0.2, 0.0).g, more = 0.20 * so.g;
  if (f1 + more > 0.50 + 0.26 * r.y) { R = tall ? 0.034 : 0.021; return true; }                                                                                              // poppies
  if (f3 + more > 0.52 + 0.26 * r.w) { petal = vec3(0.16, 0.20, 0.66); mid = vec3(0.30, 0.14, 0.50); R = tall ? 0.020 : 0.0125; notch = 0.45; cup = 0.3; return true; }      // cornflowers
  if (f2 + more > 0.52 + 0.26 * r.y) { petal = vec3(0.86, 0.82, 0.74); mid = vec3(0.78, 0.50, 0.02); R = tall ? 0.022 : 0.0125; notch = 0.62; cup = 0.08; return true; }     // daisies
  return false;
}`,
  };
};

/** who pays for the barriers in the village street (all made up) */
export const sponsors = [
  { n: 'HIVE & HILL HONEY', a: '#d98a00', b: '#f7c433', f: '#3a1c05', logo: 'hive' }, { n: 'BLUE SHUTTER CAFÉ', a: '#1f4e96', b: '#5b92d6', f: '#fff8e6', logo: 'cup' }, { n: 'LAVENDER SOAP CO.', a: '#55309a', b: '#a57fe0', f: '#ffffff', logo: 'flower' }, { n: 'BALLOON POST', a: '#c02b22', b: '#f07a3c', f: '#fff3d6', logo: 'balloon' },
  { n: 'WINDMILL FLOUR', a: '#e9dcc0', b: '#fbf5e6', f: '#54402a', logo: 'mill' }, { n: 'OLD BRIDGE OLIVES', a: '#3f5a22', b: '#8aa04a', f: '#fbf7e0', logo: 'hops' }, { n: 'CICADA RADIO', a: '#0f6a68', b: '#3ab8a4', f: '#fff6cf', logo: 'wave' }, { n: 'GOLDEN HOUR WHEELS', a: '#d1571a', b: '#ffb347', f: '#2a1408', logo: 'wheel' },
];
const SPRAY = { petals: 4, notch: 0.10, wide: 1.0 };
/** umbrella pines, cypresses, olive trees, planes, poplars by the river, holm oaks, and broom in flower */
export const trees = { kinds: {
  oak: { grow: { H: 9.5, R: 5.0, base: 0.16, trunk: 0.34 }, look: { col: [0.042, 0.060, 0.022], size: 0.082, n: 10 } },
  sycamore: { grow: { H: 14.5, R: 6.6, base: 0.26, trunk: 0.42, a0: 66 }, look: { col: [0.088, 0.120, 0.030], size: 0.130 } },
  ash: { bark: 0, shape: crown(0.46, 0.62), seeds: [4], grow: { H: 5.4, R: 2.9, base: 0.24, trunk: 0.27, n1: 19, a0: 72, a1: 20, lift: 0.30, gnarl: 0.80, gap2: 0.36, l2: 0.52, gap3: 0.215, spray: 0.66, flat: 0.10, droop: 0.34, bare: 0.44, leader: 0.55 }, look: { col: [0.130, 0.150, 0.096], size: 0.062, n: 11, gap: 0.030, spread: 0.72, tilt: 0.8, tuft: 2, sub: 3 } },
  birch: { shape: (t) => Math.pow(Math.sin(Math.PI * (0.10 + 0.90 * t)), 0.5) * (1 - 0.35 * t), grow: { H: 17, R: 2.1, base: 0.08, trunk: 0.20, n1: 46, a0: 32, a1: 12, lift: 0.30, gnarl: 0.10, droop: 0.05, leader: 0.99 }, look: { col: [0.095, 0.132, 0.034], size: 0.070 } },
  beech: { bark: 5, shape: (t) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t - 0.36) / 0.66, 2.6)), 0.55), seeds: [2], grow: { H: 13.5, R: 5.6, base: 0.60, trunk: 0.30, n1: 26, a0: 66, a1: 22, lift: 0.52, gnarl: 0.30, gap2: 0.40, l2: 0.50, gap3: 0.23, spray: 0.70, flat: 0.34, droop: 0.02, bare: 0.50, leader: 0.72 }, look: { col: [0.046, 0.074, 0.024], size: 0.066, n: 12, gap: 0.022, spread: 1.05, tilt: 0.9, tuft: 3, sub: 2 } },
  conifer: { shape: (t) => (t < 0.24 ? 0.60 + 0.40 * Math.sin(t / 0.24 * Math.PI / 2) : Math.pow(Math.max(0, 1 - (t - 0.24) / 0.76), 0.80)), grow: { H: 13, R: 0.86, base: 0.035, trunk: 0.16, n1: 150, a0: 30, a1: 7, lift: 0.60, droop: 0.0, flat: 0.06, l2: 0.40, gap2: 0.26, gap3: 0.20, spray: 0.46 }, look: { col: [0.024, 0.044, 0.018] } },
  thorn: { petals: true, seeds: [1, 6], look: { col: [0.66, 0.54, 0.060], size: 0.052, n: 10, gap: 0.042, spread: 0.9, tilt: 0.8, tuft: 3, sub: 2, flower: { ...SPRAY, n: 3, cup: 0.6, heart: [0.56, 0.42, 0.03], stalk: [0.070, 0.105, 0.030], leaf: [0.075, 0.120, 0.034], much: 0.42 } } },
}, bark: [0.44, 0.38, 0.32] };

// kinds: holm oak (oak), plane (sycamore), olive (ash), poplar (birch), umbrella pine (beech), cypress (conifer), broom (thorn)
export function plant(G) {
  const { D, way, S, H, offRoad, alongRoad, water, far, wood, over, things } = G, { rnd, pick, n } = D, T = [], room = new Room(10), bright = (k = 1) => { const v = pick(0.88, 1.14) * k; return [v * pick(0.94, 1.08), v, v * pick(0.9, 1.06)]; };
  const put = (x, z, kind, h, r, apart, tint) => { if (Math.abs(x) > HALF - 8 || Math.abs(z) > HALF - 8 || water(x, z) || !room.put(x, z, apart, r * 0.35)) return false; T.push([x, H(x, z), z, h, kind === 'conifer' ? r * 0.66 : r, false, kind, tint || null]); return true; }, by = (s, o, kind, h, r, apart, tint) => { const p = way.at(s, o); return put(p.x, p.z, kind, h, r, apart, tint); }, crop = (x, z) => { const q = G.crop(x, z); return q && q.c > 0.2; };
  for (const [x, z, r] of things.keep) room.add(x, z, r);
  for (const side of [1, -1]) for (let s = S.start - 70; s < S.start + 150; s += 13.5) if (Math.abs(s - S.start) > 8) by(s + side * 3, side * (WIDE / 2 + 3.4), 'sycamore', pick(12.5, 15.5), pick(5.8, 7), 4, bright());   // planes over the road of the hamlet
  for (const [d, o] of [[30, 8.5], [46, 8.5], [30, 19], [46, 19]]) by(S.start + d, o, 'sycamore', pick(12, 14), 5.6, 3, bright());
  for (const side of [1, -1]) for (let s = S.avenue; s < S.olives - 10; s += 8.2) { if (side > 0 && Math.abs(s - S.abbey) < 62) continue; by(s, side * (WIDE / 2 + 2.5), 'conifer', pick(11.5, 15), pick(1.15, 1.5), 2.2, bright()); }   // the avenue: two rows of cypresses, open where the abbey stands
  for (const [s, o] of [[S.rows + 236, -70], [S.rows + 248, -66]]) by(s, o, 'conifer', 13, 1.3, 2, bright()); by(S.rows + 285, -74, 'oak', 9.5, 5.6, 4, bright());   // by the stone hut
  for (const [d, o] of [[-44, 66], [-36, 60], [40, 62], [48, 68], [-58, 84], [58, 86]]) by(S.abbey + d, o, 'conifer', pick(13, 17), pick(1.2, 1.6), 2.5, bright());
  // olive trees in their rows, left and right of the road, and on the steps of the hill
  for (const side of [1, -1]) for (let s = S.olives + 10; s < S.balloons - 60; s += 7.6) for (let o = 9.5; o < 120; o += 8.2) { const p = way.at(s + pick(-0.7, 0.7), side * (o + pick(-0.7, 0.7))); if (offRoad(p.x, p.z) < o - 1.6 || crop(p.x, p.z) || rnd() < 0.05) continue; put(p.x, p.z, 'ash', pick(4.4, 6.2), pick(2.3, 3.3), 5.4, bright()); }
  for (let i = 0; i < 5200; i++) { const a = rnd() * TAU, r = 70 + 270 * Math.sqrt(rnd()), x = HILL[0] + Math.sin(a) * r, z = HILL[1] + Math.cos(a) * r; if (offRoad(x, z) < WIDE / 2 + 4.5 || crop(x, z)) continue; const q = rnd(), y = H(x, z) - BASE; if (y < 9) continue; if (q < 0.62) put(x, z, 'ash', pick(4.2, 6.2), pick(2.2, 3.2), 7.5, bright()); else if (q < 0.80) put(x, z, 'conifer', pick(9, 15), pick(1.0, 1.5), 7, bright()); else if (q < 0.92) put(x, z, 'beech', pick(10, 14), pick(4.2, 6), 11, bright()); else put(x, z, 'oak', pick(6, 9), pick(3.4, 5), 9, bright()); }
  for (const [s, o] of [[S.top + 40, -13], [S.top + 92, -15], [S.top + 120, 13], [S.down - 130, -14], [S.down - 60, 15], [S.down + 20, -15], [S.finish - 30, 21], [S.finish + 34, -24], [S.finish + 46, 27], [S.climb - 30, 12], [S.turn + 40, 11]]) by(s, o, 'beech', pick(12, 15), pick(5, 6.6), 6, bright());
  for (let s = S.finish + 26; s < S.finish + 90; s += 9) for (const o of [-9, 9]) by(s, o, 'conifer', pick(11, 14), 1.3, 2.4, bright());
  // along the river: poplars, and bushes at the water
  for (const side of [1, -1]) for (let i = 4; i < G.river.length - 4; i += 2) { const p = G.river[i], q = G.river[i + 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, o = side * pick(12.5, 20), x = p[0] - (q[1] - p[1]) / l * o, z = p[1] + (q[0] - p[0]) / l * o; if (offRoad(x, z) < 9) continue; if (n(i / 9, side * 3) > -0.05) put(x, z, 'birch', pick(14, 20), pick(1.8, 2.5), 5.5, bright()); else put(x, z, 'oak', pick(6, 9), pick(3, 4.4), 6, bright(1.1)); }
  // broom in flower at the edge of the road, where no field comes near
  for (let s = S.start + 160; s < S.finish + 40; s += 2.3) for (const side of [1, -1]) { const g = n(s / 33, side * 3 + 11); if (g < 0.20 || over(s) || (s > S.gate - 6 && s < S.square + 50)) continue; const p = way.at(s, side * (WIDE / 2 + pick(1.9, 3.2))); if (crop(p.x, p.z)) continue; put(p.x, p.z, 'thorn', pick(0.9, 1.7), pick(0.8, 1.25), 1.1, [1, pick(0.92, 1.1), 1]); }
  // single trees between the fields
  for (let i = 0; i < 2400; i++) { const x = pick(-HALF + 8, HALF - 8), z = pick(-HALF + 8, HALF - 8); if (offRoad(x, z) < 14 || wood(x, z) > 0.34 || crop(x, z) || far(x, z) < 8 || n(x / 70 + 4, z / 70) < 0.30) continue; const q = rnd(); put(x, z, q < 0.34 ? 'oak' : q < 0.62 ? 'beech' : q < 0.86 ? 'conifer' : 'ash', q < 0.34 ? pick(7, 10) : q < 0.62 ? pick(11, 15) : q < 0.86 ? pick(10, 15) : pick(4.5, 6), q < 0.34 ? pick(4, 5.6) : q < 0.62 ? pick(4.6, 6.4) : q < 0.86 ? pick(1.1, 1.5) : pick(2.4, 3.2), 9, bright()); }
  // rows of cypresses that keep the wind off a field, and the trees of a farm
  for (const e of G.hedges) { const m = Math.max(1, Math.round(Math.hypot(e[2] - e[0], e[3] - e[1]) / 4.2)); for (let i = 0; i <= m; i++) { const x = e[0] + (e[2] - e[0]) * i / m, z = e[1] + (e[3] - e[1]) * i / m; if (offRoad(x, z) < 40 || wood(x, z) > 0.2 || crop(x, z)) continue; put(x, z, e[4] ? 'conifer' : 'birch', e[4] ? pick(9, 13) : pick(13, 18), e[4] ? pick(1.1, 1.4) : pick(1.7, 2.2), 2.4, bright()); } }
  for (const [x, z] of things.farms) for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + rnd() * 0.5, r = pick(19, 27); put(x + 6 + Math.sin(a) * r, z + Math.cos(a) * r, i % 3 ? 'beech' : 'conifer', i % 3 ? pick(11, 15) : pick(12, 16), i % 3 ? pick(4.8, 6.4) : 1.4, 5, bright()); }
  // the woods on the hills: holm oaks and pines
  for (let i = 0; i < 46000; i++) { const x = pick(-HALF + 8, HALF - 8), z = pick(-HALF + 8, HALF - 8), w = wood(x, z); if (w < 0.34 || offRoad(x, z) < 12 || crop(x, z)) continue; const steep = Math.hypot(H(x + 6, z) - H(x - 6, z), H(x, z + 6) - H(x, z - 6)) / 12; if (steep > 0.95) continue; const c = n(x / 150, z / 150 + 5) + 0.5 * rnd(); if (c > 0.34) put(x, z, 'beech', pick(10, 15), pick(4.4, 6.2), 8.6, bright()); else put(x, z, 'oak', pick(6, 10.5), pick(3.6, 5.6), 7.4, bright()); }
  return T;
}

/** roads, water and trees, as main.js knows them from the map of a real ride */
/** what one hears under the wheels (ways.js): the old bridge, and the street of the village */
export const ways = ({ S }) => [{ s: S.bridge - 17, to: S.bridge + 17, kind: 'stone', name: 'The old bridge', own: 1 }, { s: S.gate - 8, to: S.square + 48, kind: 'stone', name: 'Village stones', own: 1 }];

export function features(G) {
  const { way, S, L, over, river, WATER: y } = G, roads = [], piece = (a, b, more) => { const p = [], m = Math.max(1, Math.round((b - a) / 3)); for (let i = 0; i <= m; i++) { const q = way.at(a + (b - a) * i / m); p.push([q.x, q.y, q.z]); } roads.push({ k: 'unclassified', w: WIDE, n: '', open: 1, pace: 16, p, ...more }); };
  const cut = [0, S.bridge - 17, S.bridge + 17, L]; for (let i = 0; i + 1 < cut.length; i++) { const own = over((cut[i] + cut[i + 1]) / 2), a = cut[i], b = cut[i + 1], m = Math.max(1, Math.round((b - a) / 190)); for (let k = 0; k < m; k++) piece(a + (b - a) * k / m, a + (b - a) * (k + 1) / m, own ? { br: 1, _own: 1 } : {}); }
  const line = []; for (let s = 0; s <= L; s += 2) { const q = way.at(s, 1.2); line.push([q.x, q.y, q.z]); }   // (the rider keeps to the left of the middle)
  const left = [], right = []; river.forEach((p, i) => { const a = river[Math.max(0, i - 1)], b = river[Math.min(river.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, w = 8.2 + 1.5 * G.D.n(i / 9, 2.2) + 0.9, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; left.push([p[0] + nx * w, p[1] + nz * w]); right.push([p[0] - nx * w, p[1] - nz * w]); });
  return { buildings: [], roads, rail: [], water: [{ k: 'river', y, p: [[...left, ...right.reverse()]] }], waterways: [], trees: plant(G), walls: [], courses: { lavender: { name: 'Lavender Evening', len: L, side: 'left', surface: 'road', closed: false, pts: line } } };
}
