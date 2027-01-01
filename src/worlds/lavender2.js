// Level 2, Lavender Evening: the last hour of a hot day in the south, purple fields, and the sun just above them.
//
// Something new waits behind every bend: a hamlet under plane trees and an old stone bridge with a water mill; a steam train that stands at its halt and wants to race you
// through the lavender; a gorge, sixty metres deep, which you and the train cross side by side; sunflowers that lift their heads when you come; cypresses and an abbey; an
// aqueduct so old that nobody knows who built it; olive trees; a meadow of balloons; then up through a village of pale stone whose lanes turn so often that you never see more
// than the next corner. From the windmill at the top the lake lies in front of you, as far as the sun: down you go and out onto it, between flamingos, to the gate.
import { crown } from './dress.js';
import { RES, HALF, COLS, TAU, X, clamp, lerp, ease, dice, curve, profile, bends, lie, Way, nearest, inside, reader, roadbed, level, Room } from './lay.js';
import { ROWS, CROP, rowMap, fieldOf, layFields } from './rows.js';
import { HOUSES } from './lavender-things.js';
import { planVillage, LANE } from './village-plan.js';
export { build } from './lavender-things.js';
export { story } from './lavender-story.js';

export const BASE = 60, WATER = 57.2, DEEP = 3.5;            // the plain; the river and the lake; the water at the bottom of the gorge
const WIDE = 6.2, SEED = 20270102, DECK = WATER + 1.55;       // the road; the stones of the causeway over the lake
const SUN = [-0.9455, -0.3256];                                // where the sun goes down: the gorge lies open to it, and the causeway runs towards it
/** the road: [x, z, how wide the bend there is] */
const ROAD = [
  [1495, 452], [1405, 432, 320], [1280, 392, 320], [1135, 352, 400], [980, 318, 400], [800, 306, 420], [630, 322, 320], [530, 374, 200], [466, 464, 200],                                // the hamlet, the river, lavender
  [435, 560, 260], [395, 676, 260], [355, 780, 220], [300, 868, 170], [200, 925, 190], [80, 935, 260],                                                                                 // over the gorge, and up through the sunflowers
  [-40, 905, 260], [-150, 850, 220], [-240, 770, 130], [-290, 660, 200], [-305, 530, 300], [-305, 400, 300], [-340, 270, 300], [-370, 150, 300], [-410, 40, 160],                        // cypresses, the aqueduct, olive trees, balloons
  [-398, -92, 12], [-296, -118, 12], [-304, -206, 12], [-405, -222, 60], [-447, -229, 13], [-448, -270, 12], [-412, -292, 14], [-418, -336, 18], [-462, -372, 30],                         // the lanes of the village
  [-550, -402, 130], [-640, -384, 90], [-702, -312, 90], [-692, -222, 120], [-644, -142, 90], [-680, -72, 60], [-770, -70, 90], [-850, -130, 120], [-910, -190, 160],                      // down the hill
  [-910 + SUN[0] * 655, -190 + SUN[1] * 655],                                                                                                                                      // and out onto the lake
];
const RIVER = [[1240, -1960], [1200, -1500], [1135, -1100], [1170, -760], [1110, -420], [1160, -90], [1140, 160], [1135, 352], [1122, 540], [1180, 800], [1135, 1120], [1190, 1480], [1160, 1960]];
const GORGE = [[226, 553], [300, 578], [415, 618], [505, 649], [594, 679.6], [605, 688], [608, 702], [616, 770], [640, 860], [664, 960], [690, 1110], [676, 1290], [690, 1480], [740, 1700], [764, 1960]];   // from under one waterfall, round the corner under the great one, down to the edge of the map
/** its waterfalls: [from where in the middle of the gorge, which way, how wide]; the first is the great one, in the sun, straight in front of whoever looks down the gorge from the bridge */
const FALLS = [[604, 683, [0.9455, 0.3256], 12.5, 1], [226, 553, [-0.947, -0.321], 15, 1], [338, 591.5, [-0.3256, 0.9455], 3.2], [472, 637.6, [-0.3256, 0.9455], 2.6], [296, 577, [0.3256, -0.9455], 3.6], [556, 666.5, [0.3256, -0.9455], 4.2]];
const LAKE = { x: -1195, z: -287, along: 322, across: 420 };    // its middle, and how far it is from there to the shore: towards the sun, and across
const TUNNEL = [474, 740], MOUND = [454, 905];                 // where the railway goes into the hill, and the middle of that hill
const HILL = [-398, -190];                                     // the middle of the village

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
/** what is grown where: along the road from s to `to`, on one side (1 left, -1 right) between two distances from it. dir: which way the rows run (rows.js has room for sixteen kinds of rows in all) */
function fields({ way, S }) {
  const head = (s) => { const p = way.at(s, 0); return Math.atan2(p.tx, p.tz); }, by = (crop, side, s, to, o0, o1, dir, more) => ({ crop, side, s, to, o0, o1, dir, ...more });
  return [
    by('lavender', -1, S.rows, S.gorge0 - 58, 4.6, 190, head(S.rows + 200), { gap: 1.75 }),
    by('lavender', 1, S.halt + 96, S.gorge0 - 70, 23, 210, head(S.rows + 200) + 1.18, { gap: 1.85 }),       // beyond the railway
    by('sunflower', -1, S.sun, S.crest + 40, 4.4, 96, head(S.sun + 200), { gap: 1.30 }),
    by('sunflower', 1, S.sun + 46, S.crest + 20, 4.4, 74, head(S.sun + 200) + 0.28, { gap: 1.30 }),
    by('lavender', 1, S.abbey - 88, S.abbey + 76, 8.5, 74, head(S.abbey) + Math.PI / 2, { gap: 1.80 }),
    by('stubble', -1, S.avenue - 20, S.abbey + 130, 12, 230, head(S.abbey) + 0.9, { gap: 2.4 }),
    by('vine', 1, S.balloons - 40, S.climb - 20, 5.2, 130, head(S.balloons + 150) + 0.9, { gap: 2.3 }),
    by('lavender', -1, S.down + 70, S.loop - 10, 7, 92, head(S.down + 250), { gap: 1.9 }),                    // on the hillside over the lake
    by('vine', 1, S.loop + 90, S.shore - 40, 6, 96, head(S.shore - 120) + 0.5, { gap: 2.3 }),
  ];
}

// ---------------------------------------------------------------- what people have built: here only where it stands (lavender-things.js and its neighbours draw it)
function places({ way, rail, S, D, H, road, river, lakeIn }) {
  const { rnd, pick, int } = D, keep = [], toRoad = (s, o, turn = 0) => { const p = way.at(s, o), q = way.at(s, 0); return { x: p.x, z: p.z, road: q.y, yaw: Math.atan2(q.x - p.x, q.z - p.z) + turn }; }, free = new Room(12), on = (w, s, o, yaw = 0) => { const p = w.at(s, o); return { x: p.x, y: p.y, z: p.z, yaw: p.yaw + yaw }; };
  const house = (q, more) => { keep.push([q.x, q.z, 7.4]); return { ...q, r: 7, soft: 9, ...more }; }, houses = [];
  // the hamlet at the start: six houses round a small square
  for (const [d, o, turn] of [[-46, 15.5, 0.05], [-30, -15, 0], [-8, 17, -0.05], [10, -16.5, 0.08], [72, 15.5, 0.04], [86, -16, -0.06], [-70, -16, 0.1]]) { const q = toRoad(S.start + d, o, turn); houses.push(house(q, { base: q.road, lo: -0.3, hi: 0.5, kind: int(0, 7), key: S.start + d })); free.add(q.x, q.z, 7); }
  const fountain = { ...toRoad(S.start + 38, 13.5), r: 7, soft: 7 }; fountain.base = fountain.road; fountain.lo = -0.1; fountain.hi = 0.1; keep.push([fountain.x, fountain.z, 6.5]);
  const lamps = []; for (let s = S.start - 40, i = 0; s < S.start + 110; s += 15, i++) { const p = way.at(s, (i % 2 ? 1 : -1) * 4.7); lamps.push({ x: p.x, z: p.z, yaw: p.yaw + (i % 2 ? Math.PI : 0) }); keep.push([p.x, p.z, 0.8]); }
  // the water mill, on the far bank just above the bridge: its wheel hangs in the river
  const wheel = (() => { let b = 0, m = 1e9; const q = way.at(S.bridge, -31); river.forEach((p, i) => { const d = Math.hypot(p[0] - q.x, p[1] - q.z); if (d < m) { m = d; b = i; } }); const p = river[b], a = river[b - 1], c = river[b + 1], l = Math.hypot(c[0] - a[0], c[1] - a[1]), n = [-(c[1] - a[1]) / l, (c[0] - a[0]) / l], s = n[0] < 0 ? 1 : -1; return { x: p[0] + n[0] * s * 15.6, z: p[1] + n[1] * s * 15.6, yaw: Math.atan2(-n[0] * s, -n[1] * s), r: 6.5, soft: 7, base: WATER + 2.6, lo: 0, hi: 0 }; })(); keep.push([wheel.x, wheel.z, 12]); free.add(wheel.x, wheel.z, 12);
  // the halt: a platform beyond the rails, its little house, and the train that waits there
  const halt = { ...on(rail.way, S.haltT, 12.2, -Math.PI / 2), r: 8, soft: 7 }; halt.base = rail.way.at(S.haltT, 0).y; halt.lo = halt.hi = 0; keep.push([halt.x, halt.z, 15]); for (let t = 0; t < rail.way.len; t += 5) { const p = rail.way.at(t, 0); keep.push([p.x, p.z, 4.2]); } for (let t = S.haltT - 44; t < S.haltT + 44; t += 5) { const p = rail.way.at(t, 5); keep.push([p.x, p.z, 4]); }
  const portal = { ...rail.way.at(rail.way.len, 0) }; keep.push([portal.x, portal.z, 13]);
  // the village: house beside house along its lanes, the church at the square, the mill at the top, and more houses where there is room
  const church = { x: -388, z: -257, yaw: 1.9, r: 15, soft: 9 }, square = { x: -427, z: -248, yaw: 0, r: 10, soft: 8 }, mill = { ...toRoad(S.top + 6, -19), r: 8, soft: 12 }; square.base = way.at(S.corner - 6, 0).y; square.lo = square.hi = 0.02; church.base = square.base + 0.9; church.lo = church.hi = 0; mill.base = mill.road + 0.6; mill.lo = mill.hi = 0;
  const village = planVillage({ way, S, D, blocks: [[church.x, church.z, 15.5], [square.x, square.z, 15], [mill.x, mill.z, 9]] }); for (const h of village.houses) { houses.push(house(h, { lo: 0, hi: 0, r: 5.2, soft: 3.4 })); free.add(h.x, h.z, 4.6); }
  keep.push([church.x, church.z, 18], [mill.x, mill.z, 12], [square.x, square.z, 16]); free.add(church.x, church.z, 16); free.add(mill.x, mill.z, 11); free.add(square.x, square.z, 16); for (let s = S.gate - 6; s < S.top + 40; s += 4) { const p = way.at(s, 0); keep.push([p.x, p.z, 4.4]); }
  const slope = (x, z) => [(H(x + 4, z) - H(x - 4, z)) / 8, (H(x, z + 4) - H(x, z - 4)) / 8];
  for (let i = 0, got = 0; i < 4200 && got < 58; i++) { const a = rnd() * TAU, r = 30 + 200 * Math.sqrt(rnd()), x = HILL[0] + Math.sin(a) * r, z = HILL[1] + Math.cos(a) * r, y = H(x, z); if (y < BASE + 24 || road(x, z) < 15.5 || !free.free(x, z, 5.6)) continue; const [gx, gz] = slope(x, z), g = Math.hypot(gx, gz); if (g > 0.62) continue; free.add(x, z, 5.6); got++; houses.push(house({ x, z, yaw: Math.atan2(-gx, -gz) + pick(-0.25, 0.25) }, { kind: int(0, 7), key: 1e4 + Math.round(Math.atan2(x - HILL[0], z - HILL[1]) * 8) * 10 + r / 100, r: 5, soft: 6 })); }
  const farms = []; for (const [x, z, yaw] of [[700, 60, 0.4], [330, 120, 2.2], [940, 640, 3.4], [60, 560, 5.0], [-60, 210, 1.1], [-1180, -930, 0.3], [-760, 330, 2.0], [-560, 1010, 0.7]]) { if (road(x, z) < 60) continue; farms.push([x, z]); for (const [a, b, t] of [[0, 0, 0], [13, 5, 1.57]]) { const c = Math.cos(yaw), s = Math.sin(yaw), px = x + a * c + b * s, pz = z - a * s + b * c; houses.push(house({ x: px, z: pz, yaw: yaw + t }, { kind: a ? 3 : 6, key: 2e4 + x, soft: 14 })); } keep.push([x + 6, z, 16]); }
  const arch = { ...way.at(S.gate, 0) }; for (const o of [-6.5, 6.5]) { const p = way.at(S.gate, o); keep.push([p.x, p.z, 5]); }
  // the abbey, a stone hut in the lavender, the aqueduct over the road, the meadow with its balloons
  const abbey = { ...toRoad(S.abbey, 104), r: 34, soft: 26 }, hut = { ...toRoad(S.rows + 262, -62), r: 5, soft: 8 }; keep.push([abbey.x, abbey.z, 40], [hut.x, hut.z, 7]);
  const aqua = []; for (let o = -96; o <= 96; o += 12) { const p = way.at(S.aqua, o); aqua.push({ x: p.x, z: p.z, o }); keep.push([p.x, p.z, 7]); }
  const balloons = []; for (let i = 0; i < 12; i++) { const s = S.balloons + 16 + 300 * (i + 0.5) / 12, o = -(27 + [4, 56, 24, 88, 0, 46, 74, 14, 100, 2, 62, 30][i]), q = toRoad(s, o); balloons.push({ x: q.x, z: q.z, yaw: q.yaw, i, o: -o, s }); keep.push([q.x, q.z, 15]); }
  // round bales in the stubble, bee hives by the meadow, the cross at the foot of the village's hill, the ring in the lake
  const bales = []; for (let i = 0; i < 400 && bales.length < 46; i++) { const s = pick(S.avenue - 10, S.abbey + 120), o = -pick(16, 170), p = way.at(s, o); if (road(p.x, p.z) < 12 || !free.free(p.x, p.z, 9)) continue; free.add(p.x, p.z, 9); bales.push({ x: p.x, z: p.z, yaw: rnd() * 6.3, stand: rnd() < 0.16 }); }
  const hives = []; for (const [s, o] of [[S.crest + 66, 8.5], [S.balloons - 64, 9]]) for (let i = 0; i < 6; i++) { const p = way.at(s + i * 1.9, o); hives.push({ x: p.x, z: p.z, yaw: p.yaw - Math.PI / 2 + pick(-0.1, 0.1), c: i }); keep.push([p.x, p.z, 1.6]); }
  const ring = { ...way.at(S.ring, 0) }; const cross = [[S.avenue - 30, 8.5], [S.climb - 14, -8.5]].map(([s, o]) => toRoad(s, o)); for (const q of cross) keep.push([q.x, q.z, 2.2]);
  void lakeIn; return { houses, farms, fountain, wheel, halt, portal, church, square, mill, arch, abbey, hut, aqua, balloons, bales, hives, ring, lamps, cross, keep, village };
}

/** the shore of the lake: [x, z] all round */
function shoreline(D) {
  const R = []; for (let i = 0; i < 150; i++) { const a = i / 150 * TAU, c = Math.cos(a), s = Math.sin(a), calm = ease(0.10, 0.34, Math.abs(s)), k = 1 + calm * (0.13 * D.n(c * 1.7 + 5.1, s * 1.7) + 0.05 * D.n(c * 5.3 + 2.2, s * 5.3)), p = LAKE.along * c * k, q = LAKE.across * s * k; R.push([LAKE.x + SUN[0] * p - SUN[1] * q, LAKE.z + SUN[1] * p + SUN[0] * q]); } return R;   // (where the causeway sets out and where it lands the shore stays where it is)
}
/** the railway: beside the road almost to the gorge, over it on a viaduct of its own a hundred metres further down, and into the hill. -> { way, T(s): metres of rail beside s metres of road } */
function railway(way, S, high) {
  const P = []; for (let s = S.rows - 30; s <= S.gorge0 - 14; s += 18) { const p = way.at(s, 14 + 20 * ease(S.gorge0 - 640, S.gorge0 - 330, s) + 61 * ease(S.gorge0 - 350, S.gorge0 - 20, s)); P.push([p.x, p.z]); } const M = way.at(S.gorge, 95); P.push([M.x - M.tx * 52, M.z - M.tz * 52], [M.x, M.z], [M.x + M.tx * 52, M.z + M.tz * 52], TUNNEL);
  const flat = curve(P, { soft: 10 }), T = [], S0 = S.rows - 30; let k = 0; const plan = new Way(flat, () => 0); for (let s = S0; s <= S.gorge1 + 60; s += 4) { const p = way.at(s, 20); let m = 1e9; for (let i = k; i < Math.min(flat.length, k + 40); i++) { const d = Math.hypot(flat[i][0] - p.x, flat[i][1] - p.z); if (d < m) { m = d; k = i; } } T.push(plan.s[k]); }
  const beside = (s) => { const q = clamp((s - S0) / 4, 0, T.length - 1.001), i = Math.floor(q); return lerp(T[i], T[i + 1], q - i); }, marks = []; for (let s = S0; s <= S.gorge1 + 60; s += 24) { const t = beside(s), y = high(Math.min(s, S.gorge1)) + 0.35; if (!marks.length || t > marks[marks.length - 1][0] + 2) marks.push([t, y]); } return { way: new Way(flat, profile(marks, 70)), T: beside };
}

/** the land: everything main.js builds a ride from (data.js), made up */
export function land(seed = SEED) {
  const D = dice(seed), { n } = D, flat = bends(ROAD, { soft: 10 }), plan = new Way(flat, () => 0), at = (x, z) => { let b = 0, m = 1e9; for (let k = 0; k < flat.length; k++) { const d = Math.hypot(flat[k][0] - x, flat[k][1] - z); if (d < m) { m = d; b = plan.s[k]; } } return b; }, out = at(-910, -190);
  const S = { start: 76, bridge: at(1135, 352) }; S.rows = S.bridge + 74; S.halt = S.bridge + 104; S.gorge = at(415, 618); S.gorge0 = S.gorge - 60; S.gorge1 = S.gorge + 60; S.sun = S.gorge1 + 34; S.crest = at(168, 930); S.avenue = S.crest + 62; S.abbey = at(-96, 880); S.aqua = at(-244, 766); S.olives = S.aqua + 44; S.ledge = at(-305, 462); S.balloons = at(-328, 310); S.climb = at(-405, 62); S.gate = at(-408, 12);
  S.c1 = at(-398, -92); S.c2 = at(-296, -118); S.c3 = at(-304, -206); S.arch = (S.c2 + S.c3) / 2 - 2; S.ribs = [(S.c1 + S.c2) / 2 - 16, (S.c1 + S.c2) / 2 - 5, S.c3 + 24, S.c3 + 33, S.c3 + 42]; S.square0 = at(-404, -222); S.corner = at(-447, -229); S.square1 = at(-448, -268); S.c5 = at(-412, -292); S.top = at(-462, -372) + 4; S.down = S.top + 84; S.loop = at(-644, -142); S.shore = at(-850, -130); S.lake0 = out + 9; S.lake1 = out + 2 * LAKE.along - 21; S.finish = Math.round(out + 2 * LAKE.along - 84); S.ring = S.finish + 8;
  S.looks = [[S.c1 - 50, S.c1 - 16, 1], [S.c5 + 16, S.c5 + 36, 1]];   // (where the houses stand back and one looks out)
  const B = BASE, high = profile([[0, B + 9.6], [S.start, B + 9.4], [S.start + 130, B + 8.6], [S.bridge - 60, B + 6.6], [S.bridge, B + 6.5], [S.bridge + 70, B + 5.6], [S.rows + 90, B + 6.0], [S.rows + 330, B + 9.2], [S.gorge0 - 190, B + 9.4], [S.gorge0 - 40, B + 10.2], [S.gorge1 + 20, B + 10.2], [S.sun + 20, B + 11.2], [S.sun + 200, B + 21.6], [S.crest - 30, B + 29.0], [S.crest + 30, B + 29.4], [S.avenue + 60, B + 27.0], [S.abbey, B + 20.4], [S.aqua - 70, B + 13.6], [S.aqua, B + 12.8],
    [S.olives, B + 15.0], [S.olives + 120, B + 24.4], [S.ledge - 20, B + 33.6], [S.ledge + 50, B + 34.4], [S.balloons + 60, B + 31.6], [S.climb - 60, B + 31.4], [S.climb, B + 33.4], [S.gate, B + 38.6], [S.c1, B + 43.8], [S.c2, B + 50.6], [S.c3, B + 60.2], [S.square0, B + 62.6], [S.corner, B + 63.6], [S.square1, B + 64.8], [S.c5, B + 68.2], [S.top - 44, B + 72.0], [S.top, B + 73.2], [S.top + 26, B + 72.9], [at(-550, -402), B + 67.0],
    [at(-640, -384), B + 58.4], [at(-702, -312), B + 49.0], [at(-692, -222), B + 39.6], [S.loop, B + 30.4], [at(-680, -72), B + 22.0], [at(-770, -70), B + 13.0], [S.shore, B + 3.8], [S.lake0 - 30, DECK + 0.3], [S.lake0, DECK], [S.lake1, DECK], [S.lake1 + 30, DECK + 0.3], [plan.len, DECK + 0.6]], 34);
  const way = new Way(flat, high), L = way.len, road = nearest(flat, 420), cell = (x, z) => clamp(Math.round((z + HALF) / RES), 0, COLS - 1) * COLS + clamp(Math.round((x + HALF) / RES), 0, COLS - 1), offRoad = (x, z) => road.D[cell(x, z)], alongRoad = (x, z) => { const i = road.I[cell(x, z)]; return i < 0 ? -1 : way.s[i]; };
  const rail = railway(way, S, high), rails = nearest(rail.way.flat, 60); S.haltT = rail.T(S.halt) + 36;
  // the water: a river in its bed, the gorge another one has cut, and the lake
  const river = curve(RIVER, { step: 6, soft: 4 }), rn = nearest(river, 560), RW = (i) => 8.2 + 1.5 * n(i / 9, 2.2), bank = (x, z) => { const k = cell(x, z); return rn.D[k] - (rn.I[k] < 0 ? 8 : RW(rn.I[k])); };
  const canyon = curve(GORGE, { step: 4, soft: 4 }), cn = nearest(canyon, 150), CW = (i) => 46 + 5.0 * n(i / 13, 4.4) + 2.4 * n(i / 4.3, 9.1);   // (how wide it is to each side)
  const pool = (x, z) => { let m = 0; for (const [a, b, [u, v], , big] of FALLS) { if (!big) continue; const p = x - a, q = z - b, r = Math.hypot(p, q); if (r < 44) m = Math.max(m, ease(0.66, 0.84, (p * u + q * v) / (r || 1)) * ease(36, 30, r) * ease(6, 12, r)); } return m; }, sunk = (x, z) => { const k = cell(x, z); return cn.I[k] < 0 ? 99 : cn.D[k] - CW(cn.I[k]); };   // (sunk: below 0 in the gorge)
  { let a = 0, b = 0; for (let t = 0; t < rail.way.len; t += 1) { const p = rail.way.at(t, 0); if (sunk(p.x, p.z) < 2.5) { if (!a) a = t; b = t; } } rail.over = [a - 3, b + 3]; }
  const ring = shoreline(D), ln = nearest(ring, 420, true), wet = inside(ring), lakeBank = (k) => (wet[k] ? -ln.D[k] : ln.D[k]);
  // how high the land lies beside the road: between two parts of it as far up as both of them say
  const marks = []; for (let s = 0; s <= L; s += 14) { const p = way.at(s, 0); marks.push([p.x, p.z, p.y]); } const beside = lie(marks);
  const h = new Float32Array(COLS * COLS), lc = new Uint8Array(COLS * COLS), h0 = (x, z, k) => {
    const q = Math.hypot(x - 40, z - 150), a = Math.atan2(x, -z), west = ease(0.35, 0.95, -Math.sin(a)) * ease(0.95, 0.25, Math.abs(Math.cos(a))), rim = ease(950, 1850, q) * (1 - 0.90 * west) * ease(0.15, 0.9, Math.min(1, road.D[k] / 420)) * ease(40, 540, rn.D[k]) * (wet[k] ? 0 : ease(10, 400, ln.D[k])), g = rim > 0.001 ? D.ridge(x / 720 + 5.1, z / 720 + 2.7, 4) : 0;
    const roll = 5.5 * D.fbm(x / 420, z / 420, 3) + 1.1 * n(x / 70, z / 70), dx = x - MOUND[0], dz = z - MOUND[1], mound = 46 * (1 - ease(40, 236, Math.hypot(dx, dz) * (1 + 0.07 * n(Math.atan2(dx, dz) * 1.3, 8.8)))) ** 1.15 + 10 * Math.exp(-(((x - TUNNEL[0]) / 30) ** 2 + ((z - TUNNEL[1] - 30) / 24) ** 2));
    const own = BASE + 7.5 + roll * ease(20, 160, road.D[k]) * 0.8 + rim * (34 + 120 * g + 60 * ease(0.3, 1, Math.cos(a))) + mound, d = road.D[k]; if (d > 400) return own; const y = beside(x, z), R = Math.min(390, 64 + 3.5 * Math.abs(y - own)), t = ease(R, 20, d); return t <= 0 ? own : lerp(own, y + 1.5 * n(x / 46, z / 46) * ease(8, 34, d), t);
  };
  for (let j = 0, k = 0; j < COLS; j++) for (let i = 0; i < COLS; i++, k++) { const x = X(i), z = X(j), b = rn.D[k] < 290 ? bank(x, z) : 290, v = h0(x, z, k), c = lakeBank(k); let y = v; if (b < 290) y = Math.min(y, b < 0 ? WATER - 0.5 - Math.min(2.2, -b * 0.35) : lerp(WATER + 0.25 + b * 0.34, v, ease(4, 70, b))); if (c < 200) y = Math.min(y, c < 0 ? WATER - 0.3 - Math.min(2.4, -c * 0.030) : lerp(WATER + 0.12 + c * 0.07, v, ease(5, 130, c))); h[k] = y; }
  // steps in the hillsides under the village and among the olive trees, held by dry walls
  for (let k = 0; k < h.length; k++) { const d = road.D[k]; if (d < 8 || d > 200) continue; const x = X(k % COLS), z = X(Math.floor(k / COLS)), r = Math.hypot(x - HILL[0], z - HILL[1]), s = way.s[road.I[k]], t = Math.max(ease(330, 280, r) * ease(200, 150, d), ease(S.olives - 20, S.olives + 30, s) * ease(S.ledge + 60, S.ledge + 10, s) * ease(150, 110, d), ease(S.top + 30, S.top + 90, s) * ease(S.shore + 20, S.shore - 90, s) * ease(150, 110, d)) * ease(8, 17, d); if (t <= 0) continue; const v = (h[k] - BASE) / 2.8, f = Math.floor(v), u = v - f; h[k] = lerp(h[k], BASE + (f + 0.20 * u + 0.80 * ease(0.66, 0.96, u)) * 2.8, t * 0.8); }
  const over = (s) => Math.abs(s - S.bridge) < 17 || (s > S.gorge0 && s < S.gorge1) || (s > S.lake0 && s < S.lake1), railOver = (t) => t > rail.over[0] && t < rail.over[1]; roadbed(h, rail.way, { flat: 4.2, slope: 0.55, reach: 46, drop: 0.45, free: railOver }); roadbed(h, way, { flat: 6.6, slope: 0.44, reach: 90, drop: 0.14, free: over });
  for (let k = 0; k < h.length; k++) { const d = rails.D[k]; if (d < 4.6 && !railOver(rail.way.s[rails.I[k]])) h[k] = rail.way.pts[rails.I[k]][1] - 0.45; }
  // the gorge: a shore of stones, slopes of what has fallen down, and two walls
  for (let k = 0; k < h.length; k++) {
    const d = cn.D[k]; if (d < 72) { const x = X(k % COLS), z = X(Math.floor(k / COLS)), W = CW(cn.I[k]), b = d - W; if (b < 0) { const low = lerp(d < 12.5 ? DEEP - 1.5 - 1.1 * ease(12.5, 4, d) : lerp(DEEP + 0.3, DEEP + 13.5, ease(12, W - 11, d)) + 1.6 * n(x / 11, z / 11) * ease(12, 18, d), DEEP - 2.1, pool(x, z)); h[k] = Math.min(h[k], lerp(low, h[k], ease(-11.5, -1.5, b))); } }
    { const r = rails.D[k], q = road.D[k]; if (r < 7 && railOver(rail.way.s[rails.I[k]])) h[k] = Math.min(h[k], rail.way.pts[rails.I[k]][1] - 0.9); if (q < 8 && Math.abs(way.s[road.I[k]] - S.gorge) < S.gorge1 - S.gorge) h[k] = Math.min(h[k], way.pts[road.I[k]][1] - 0.6); }   // (under the two bridges the land stays below their stones)
    if (rn.D[k] < 30) { const x = X(k % COLS), z = X(Math.floor(k / COLS)), b = bank(x, z); if (b < 0.5) h[k] = Math.min(h[k], WATER - 0.45 - Math.min(2.2, Math.max(0, -b) * 0.35)); } if (wet[k]) h[k] = Math.min(h[k], WATER - 0.25 - Math.min(2.4, ln.D[k] * 0.030));
  }
  // the lips of the waterfalls: a hollow in the edge that the water comes through
  const falls = FALLS.map(([a, b, [u, v], w, big]) => { const R = reader(h); let r = 30; while (r < 66 && (sunk(a + u * r, b + v * r) < 0.5)) r += 0.5; return { x: a + u * r, z: b + v * r, u, v, w, big, y: R(a + u * (r + 9), b + v * (r + 9)) - (big ? 0.9 : 0.6), from: [a, b] }; });
  for (const f of falls) { const i0 = Math.round((f.x + HALF) / RES), j0 = Math.round((f.z + HALF) / RES), m = f.big ? 22 : 9; for (let j = j0 - m; j <= j0 + m; j++) for (let i = i0 - m; i <= i0 + m; i++) { const x = X(i) - f.x, z = X(j) - f.z, a = x * f.u + z * f.v, o = Math.abs(-x * f.v + z * f.u), k = j * COLS + i; if (a < -2 || a > m * 3.6) continue; h[k] = Math.min(h[k], lerp(f.y - 0.7, h[k], Math.max(ease(f.w / 2 - 0.5, f.w / 2 + 5, o), ease(m * 2.0, m * 3.5, a)))); } }
  const things = places({ way, rail, S, D, H: reader(h), road: offRoad, river }); for (const q of [...things.houses, things.fountain, things.wheel, things.halt, things.church, things.square, things.mill, things.abbey, things.hut]) q.y = level(h, q.x, q.z, q.r, q.soft, q.base !== undefined ? clamp(reader(h)(q.x, q.z), q.base + q.lo, q.base + q.hi) : undefined);
  for (let k = 0; k < h.length; k++) { if (road.D[k] < 5.6 && !over(way.s[road.I[k]])) h[k] = way.pts[road.I[k]][1] - 0.14; }   // (and the lanes keep their own height between the houses)
  const H = reader(h), water = (x, z) => bank(x, z) < 0 || !!wet[cell(x, z)] || cn.D[cell(x, z)] < 13, far = (x, z) => { const k = cell(x, z); return Math.max(0, Math.min(bank(x, z), lakeBank(k))); };
  // ---- the fields, and what grows between them. 0 grass, 1 fields, 2 wood, 4 the river's edge, 6 mown, 7 scrub
  const gorge = { axis: canyon, wide: CW, D: cn.D, I: cn.I, falls, sunk, pools: FALLS.filter((f) => f[4]) }, G = { seed, D, way, S, L, h, lc, H, river, things, water, far, offRoad, alongRoad, over, road, rail, gorge, lake: { ring, D: ln.D, wet, at: LAKE }, BASE, WATER, DEEP, DECK, WIDE, LANE, HILL, SUN, TUNNEL, village: things.village };
  const wood = G.wood = (x, z) => { const k = cell(x, z), q = Math.hypot(x - 40, z - 150), west = ease(-700, -1300, x); return ease(900, 1350, q) * 1.5 - 0.42 - 0.9 * west * ease(700, 300, Math.abs(z + 380)) - 0.5 * west + 0.85 * D.fbm(x / 230 + 7, z / 230, 3) - 0.9 * ease(90, 30, road.D[k]) - 0.9 * ease(330, 200, Math.hypot(x - HILL[0], z - HILL[1])) - 1.5 * ease(120, 60, cn.D[k]) - 1.2 * (wet[k] ? 1 : ease(60, 10, ln.D[k])) + 0.75 * ease(210, 90, Math.hypot(x - MOUND[0], z - MOUND[1] - 20)) * ease(95, 130, road.D[k]); };
  const wide = things.keep.filter((q) => q[2] > 12); G.fields = fields({ way, S }).map((f, i) => fieldOf(f, i, G));
  for (const f of G.fields) { const was = f.cover; f.cover = (x, z) => { const k = cell(x, z); return was(x, z) * ease(58, 66, cn.D[k]) * ease(4.6, 6.4, rails.D[k]); }; }   // (nothing is sown in the gorge or on the rails)
  G.crop = layFields(G, { turn: 0.35, cell: [205, 138], free: (x, z, k) => { if (road.D[k] < 105 || (road.D[k] < 190 && way.s[road.I[k]] > S.olives - 30 && way.s[road.I[k]] < S.lake0)) return 0; const m = ease(330, 350, Math.hypot(x - HILL[0], z - HILL[1])) * ease(26, 40, rn.D[k] - 9) * ease(64, 82, cn.D[k]) * ease(9, 14, rails.D[k]) * (wet[k] ? 0 : ease(34, 52, ln.D[k])) * ease(190, 215, Math.hypot(x - MOUND[0], z - MOUND[1])); if (m <= 0 || Math.hypot(x - 40, z - 150) > 1750 || wide.some(([a, b, r]) => Math.hypot(x - a, z - b) < r * 1.5 + 8)) return 0; return m * ease(0.30, 0.12, wood(x, z)); }, kinds: [['lavender', 0.20, 0], ['lavender', 0.38, 1], ['sunflower', 0.52, 0], ['stubble', 0.70, 1], ['vine', 0.84, 0]] });
  const town = (x, z, k) => { const d = road.D[k], s = d < 60 ? way.s[road.I[k]] : -1; return (d < 11 && s > S.gate - 8 && s < S.top + 22) || (d < 13 && s > S.start - 74 && s < S.start + 152) || Math.hypot(x - things.fountain.x, z - things.fountain.z) < 17 || Math.hypot(x - things.church.x, z - things.church.z) < 20 || Math.hypot(x - things.square.x, z - things.square.z) < 27 || Math.hypot(x - things.halt.x, z - things.halt.z) < 9 || rails.D[k] < 3.4; };
  for (let j = 0, k = 0; j < COLS; j++) for (let i = 0; i < COLS; i++, k++) {
    const x = X(i), z = X(j), g = i > 0 && i < COLS - 1 ? (h[k + 1] - h[k - 1]) / 8 : 0, f = j > 0 && j < COLS - 1 ? (h[k + COLS] - h[k - COLS]) / 8 : 0, steep = Math.hypot(g, f), b = rn.D[k] < 60 ? bank(x, z) : 99;
    lc[k] = b < 0 || wet[k] || h[k] < DEEP ? 4 : town(x, z, k) ? 5 : steep > 1.0 || cn.D[k] < 44 ? 7 : wood(x, z) > 0.34 ? 2 : road.D[k] < 7 ? 6 : Math.hypot(x - HILL[0], z - HILL[1]) < 250 && h[k] > BASE + 22 ? 7 : 0;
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
  float deep = smoothstep(56.0, 44.0, w.y); if (deep > 0.0) { vec3 st = mix(vec3(0.240, 0.208, 0.160), vec3(0.420, 0.375, 0.300), n3.g * 0.5 + n4.g * 0.5) * (0.70 + 0.55 * n4.a), sh = mix(st, vec3(0.090, 0.105, 0.038) * (0.7 + 0.6 * n4.a), smoothstep(0.46, 0.62, n3.b * 0.6 + n2.g * 0.4) * smoothstep(7.0, 12.0, w.y) * 0.9); alb = mix(alb, mix(sh, st * 0.55, smoothstep(5.2, 3.9, w.y)), deep); veg *= 1.0 - deep; }   // down in the gorge: stones, and bushes that hold on between them
  vec4 f = cropGround(w, so, px, n2, n3, n4); alb = mix(alb, f.rgb, f.a * (1.0 - rock)); veg = mix(veg, 0.75, f.a);
}`,
    road: /* glsl */`${G.ways.words}
void soilRoad(vec3 w, float u, float v, float hw, float px, vec4 n2, vec4 n3, vec4 n5, inout vec3 c, inout float rough) {   // old pale tarmac with mended places, sandy edges (what else it is made of: ways)
  float in_ = hw - abs(v), near = 1.0 - smoothstep(0.005, 0.030, px), fu = px * 0.8 + 1e-4, lane = exp(-pow((abs(v) - hw * 0.46) / 0.62, 2.0)), patch_ = smoothstep(0.60, 0.63, texture2D(uNoise, vec2(u / 23.0, v / 9.0 + 0.3)).g);
  c = vec3(0.170, 0.152, 0.134) * (0.90 + 0.20 * n2.g) * (1.0 + (n5.a - 0.5) * 0.46 * near) * (1.0 + 0.10 * lane) * mix(1.0, 0.74, patch_ * 0.7); c = mix(c, vec3(0.330, 0.262, 0.180) * (0.8 + 0.4 * n5.g), smoothstep(0.62, 0.05, in_ + 0.9 * (n3.g - 0.5)) * 0.85);
  float line = smoothstep(0.34 - fu, 0.36, in_) * (1.0 - smoothstep(0.46, 0.48 + fu, in_)) * smoothstep(0.0, 0.05, abs(fract(u / 4.0) - 0.5) - 0.12) * (0.55 + 0.35 * n5.g); c = mix(c, vec3(0.56, 0.54, 0.50), line * clamp(0.11 / max(fu, 1e-4), 0.0, 1.0));
  rough = 0.90; roadWays(w, u, v, hw, px, n2, n3, n5, c, rough);
}`,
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
  const { D, way, S, H, offRoad, alongRoad, water, far, wood, over, things } = G, { rnd, pick, int, n } = D, T = [], room = new Room(10), bright = (k = 1) => { const v = pick(0.88, 1.14) * k; return [v * pick(0.94, 1.08), v, v * pick(0.9, 1.06)]; };
  const put = (x, z, kind, h, r, apart, tint) => { if (Math.abs(x) > HALF - 8 || Math.abs(z) > HALF - 8 || water(x, z) || !room.put(x, z, apart, r * 0.35)) return false; T.push([x, H(x, z), z, h, kind === 'conifer' ? r * 0.66 : r, false, kind, tint || null]); return true; }, by = (s, o, kind, h, r, apart, tint) => { const p = way.at(s, o); return put(p.x, p.z, kind, h, r, apart, tint); }, crop = (x, z) => { const q = G.crop(x, z); return q && q.c > 0.2; }, cellOf = (x, z) => clamp(Math.round((z + HALF) / RES), 0, COLS - 1) * COLS + clamp(Math.round((x + HALF) / RES), 0, COLS - 1), dry = (x, z) => { const k = cellOf(x, z); return G.lake.wet[k] ? -1 : G.lake.D[k]; }, edge = (x, z) => G.gorge.D[cellOf(x, z)] - 54, steep = (x, z) => Math.hypot(H(x + 6, z) - H(x - 6, z), H(x, z + 6) - H(x, z - 6)) / 12;
  for (const [x, z, r] of things.keep) room.add(x, z, r);
  for (const side of [1, -1]) for (let s = S.start - 70; s < S.start + 150; s += 13.5) if (Math.abs(s - S.start) > 8) by(s + side * 3, side * (WIDE / 2 + 3.4), 'sycamore', pick(12.5, 15.5), pick(5.8, 7), 4, bright());   // planes over the road of the hamlet
  for (const [d, o] of [[30, 8.5], [46, 8.5], [30, 19], [46, 19]]) by(S.start + d, o, 'sycamore', pick(12, 14), 5.6, 3, bright());
  for (const side of [1, -1]) for (let s = S.avenue; s < S.aqua - 54; s += 8.2) { if (side > 0 && Math.abs(s - S.abbey) < 62) continue; by(s, side * (WIDE / 2 + 2.5), 'conifer', pick(11.5, 15), pick(1.15, 1.5), 2.2, bright()); }   // the avenue: two rows of cypresses, open where the abbey stands
  for (const [s, o] of [[S.rows + 236, -70], [S.rows + 248, -66]]) by(s, o, 'conifer', 13, 1.3, 2, bright()); by(S.rows + 285, -74, 'oak', 9.5, 5.6, 4, bright());   // by the stone hut
  for (const [d, o] of [[-44, 66], [-36, 60], [40, 62], [48, 68], [-58, 84], [58, 86]]) by(S.abbey + d, o, 'conifer', pick(13, 17), pick(1.2, 1.6), 2.5, bright());
  { const h = things.halt, w = G.rail.way; for (const [d, o, k] of [[-30, 19, 'sycamore'], [27, 20, 'sycamore'], [44, 15, 'beech'], [-47, 14, 'conifer'], [-52, 17, 'conifer']]) { const p = w.at(S.haltT + d, o); put(p.x, p.z, k, k === 'conifer' ? 14 : pick(12, 14.5), k === 'conifer' ? 1.4 : pick(5.4, 6.4), 3, bright()); } void h; }   // shade for whoever waits for the train
  // olive trees in their rows, left and right of the road, and on the steps of the hill
  for (const side of [1, -1]) for (let s = S.olives + 10; s < S.ledge + 46; s += 7.6) for (let o = 9.5; o < 120; o += 8.2) { const p = way.at(s + pick(-0.7, 0.7), side * (o + pick(-0.7, 0.7))); if (offRoad(p.x, p.z) < o - 1.6 || crop(p.x, p.z) || rnd() < 0.05) continue; put(p.x, p.z, 'ash', pick(4.4, 6.2), pick(2.3, 3.3), 5.4, bright()); }
  for (let i = 0; i < 5600; i++) { const a = rnd() * TAU, r = 30 + 310 * Math.sqrt(rnd()), x = HILL[0] + Math.sin(a) * r, z = HILL[1] + Math.cos(a) * r; if (offRoad(x, z) < (r < 200 ? 15 : WIDE / 2 + 4.5) || crop(x, z) || dry(x, z) < 30) continue; const q = rnd(), y = H(x, z) - BASE; if (y < 9) continue; if (q < 0.60) put(x, z, 'ash', pick(4.2, 6.2), pick(2.2, 3.2), 7.5, bright()); else if (q < 0.82) put(x, z, 'conifer', pick(9, 15), pick(1.0, 1.5), 7, bright()); else if (q < 0.93) put(x, z, 'beech', pick(10, 14), pick(4.2, 6), 11, bright()); else put(x, z, 'oak', pick(6, 9), pick(3.4, 5), 9, bright()); }
  for (const [s, o] of [[S.sun + 6, -12], [S.crest + 50, 12], [S.ledge + 60, -13], [S.ledge + 74, 14], [S.climb - 30, 12], [S.down + 30, 13], [S.down + 120, 14], [S.down + 190, 13], [S.loop - 70, 15], [S.loop + 46, -15], [S.loop + 150, -15], [S.shore - 90, 13], [S.shore - 20, -14], [S.lake0 - 36, 15]]) by(s, o, 'beech', pick(12, 15), pick(5, 6.6), 6, bright());
  // along the river: poplars, and bushes at the water
  for (const side of [1, -1]) for (let i = 4; i < G.river.length - 4; i += 2) { const p = G.river[i], q = G.river[i + 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, o = side * pick(12.5, 20), x = p[0] - (q[1] - p[1]) / l * o, z = p[1] + (q[0] - p[0]) / l * o; if (offRoad(x, z) < 9) continue; if (n(i / 9, side * 3) > -0.05) put(x, z, 'birch', pick(14, 20), pick(1.8, 2.5), 5.5, bright()); else put(x, z, 'oak', pick(6, 9), pick(3, 4.4), 6, bright(1.1)); }
  // round the lake: umbrella pines and cypresses that stand against the light, and bushes at the water
  for (const p of G.lake.ring) for (let i = 0; i < 4; i++) { const a = rnd() * TAU, r = pick(6, 46), x = p[0] + Math.sin(a) * r, z = p[1] + Math.cos(a) * r, d = dry(x, z); if (d < 5 || offRoad(x, z) < 15) continue; const q = n(p[0] / 120, p[1] / 120) + 0.5 * (rnd() - 0.5); if (q > 0.10 && d > 9) put(x, z, 'beech', pick(9, 15), pick(4, 6), 8, bright()); else if (q > -0.10 && d > 9) put(x, z, 'conifer', pick(9, 15), pick(1.0, 1.5), 5, bright()); else if (d < 16) put(x, z, 'oak', pick(3.0, 5.5), pick(1.8, 3.0), 5, bright(1.15)); }
  // down in the gorge: small trees among the stones, the only thing there that says how deep it is
  for (let i = 0; i < 2600; i++) { const q = G.gorge.axis[int(6, 250)], a = rnd() * TAU, r = pick(13, 38), x = q[0] + Math.sin(a) * r, z = q[1] + Math.cos(a) * r, d = G.gorge.D[cellOf(x, z)], y = H(x, z); if (d < 15 || d > 34 || y > DEEP + 16 || steep(x, z) > 0.8) continue; if (rnd() < 0.55) put(x, z, 'oak', pick(3.5, 7), pick(2, 3.6), 5.0, bright(1.1)); else put(x, z, rnd() < 0.6 ? 'birch' : 'beech', pick(7, 12), rnd() < 0.5 ? 1.6 : 2.8, 5.5, bright(1.05)); }
  // broom in flower at the edge of the road, where no field comes near
  for (let s = S.start + 160; s < S.lake0 - 24; s += 2.3) for (const side of [1, -1]) { const g = n(s / 33, side * 3 + 11); if (g < 0.20 || over(s) || Math.abs(s - S.gorge) < 78 || Math.abs(s - S.aqua) < 9 || (s > S.gate - 6 && s < S.top + 60)) continue; const p = way.at(s, side * (WIDE / 2 + pick(1.9, 3.2))); if (crop(p.x, p.z)) continue; put(p.x, p.z, 'thorn', pick(0.9, 1.7), pick(0.8, 1.25), 1.1, [1, pick(0.92, 1.1), 1]); }
  // single trees between the fields
  for (let i = 0; i < 2400; i++) { const x = pick(-HALF + 8, HALF - 8), z = pick(-HALF + 8, HALF - 8); if (offRoad(x, z) < 14 || wood(x, z) > 0.34 || crop(x, z) || far(x, z) < 8 || edge(x, z) < 12 || n(x / 70 + 4, z / 70) < 0.30) continue; const q = rnd(); put(x, z, q < 0.34 ? 'oak' : q < 0.62 ? 'beech' : q < 0.86 ? 'conifer' : 'ash', q < 0.34 ? pick(7, 10) : q < 0.62 ? pick(11, 15) : q < 0.86 ? pick(10, 15) : pick(4.5, 6), q < 0.34 ? pick(4, 5.6) : q < 0.62 ? pick(4.6, 6.4) : q < 0.86 ? pick(1.1, 1.5) : pick(2.4, 3.2), 9, bright()); }
  // rows of cypresses that keep the wind off a field, and the trees of a farm
  for (const e of G.hedges) { const m = Math.max(1, Math.round(Math.hypot(e[2] - e[0], e[3] - e[1]) / 4.2)); for (let i = 0; i <= m; i++) { const x = e[0] + (e[2] - e[0]) * i / m, z = e[1] + (e[3] - e[1]) * i / m; if (offRoad(x, z) < 40 || wood(x, z) > 0.2 || crop(x, z) || far(x, z) < 12 || edge(x, z) < 14) continue; put(x, z, e[4] ? 'conifer' : 'birch', e[4] ? pick(9, 13) : pick(13, 18), e[4] ? pick(1.1, 1.4) : pick(1.7, 2.2), 2.4, bright()); } }
  for (const [x, z] of things.farms) for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + rnd() * 0.5, r = pick(19, 27); put(x + 6 + Math.sin(a) * r, z + Math.cos(a) * r, i % 3 ? 'beech' : 'conifer', i % 3 ? pick(11, 15) : pick(12, 16), i % 3 ? pick(4.8, 6.4) : 1.4, 5, bright()); }
  // the woods on the hills: holm oaks and pines
  for (let i = 0; i < 46000; i++) { const x = pick(-HALF + 8, HALF - 8), z = pick(-HALF + 8, HALF - 8), w = wood(x, z); if (w < 0.34 || offRoad(x, z) < 12 || crop(x, z) || edge(x, z) < 10 || far(x, z) < 9) continue; if (steep(x, z) > 0.95) continue; const c = n(x / 150, z / 150 + 5) + 0.5 * rnd(); if (c > 0.34) put(x, z, 'beech', pick(10, 15), pick(4.4, 6.2), 8.6, bright()); else put(x, z, 'oak', pick(6, 10.5), pick(3.6, 5.6), 7.4, bright()); }
  return T;
}

/** what the road is made of (ways.js): in this level it only looks and sounds different */
export const ways = ({ S }) => [
  { s: S.bridge - 17, to: S.bridge + 17, kind: 'stone', name: 'The old bridge', own: 1 }, { s: S.gorge0 - 3, to: S.gorge1 + 3, kind: 'stone', name: 'High over the gorge', own: 1 },
  { s: S.aqua - 40, to: S.ledge + 30, kind: 'gravel', name: 'White gravel', a: [0.300, 0.258, 0.200], b: [0.470, 0.420, 0.345] }, { s: S.gate - 7, to: S.top + 25, kind: 'cobbles', name: 'Cobbled lanes', a: [0.215, 0.184, 0.148], b: [0.385, 0.335, 0.270] },
  { s: S.lake0 - 26, to: S.lake0, kind: 'stone', name: 'The causeway', a: [0.290, 0.250, 0.198], b: [0.430, 0.380, 0.305] }, { s: S.lake0, to: S.lake1, kind: 'stone', name: 'The causeway', own: 1 },
];
/** people stand at the square and where the village ends; not in its lanes, and not in the lake */
export const crowd = ({ S }) => [[S.square0 + 6 - S.start, S.square1 - 8 - S.start], [S.top + 8 - S.start, S.top + 64 - S.start]];
export const quiet = ({ S }) => (a, b) => b > S.climb - S.start && a < S.top - S.start;
export const tall = true;   // (two bridges stand high over the gorge)

/** roads, water and trees, as main.js knows them from the map of a real ride */
export function features(G) {
  const { way, S, L, river, lake, WATER: y } = G, roads = [], piece = (a, b, more) => { const p = [], m = Math.max(1, Math.round((b - a) / 3)); for (let i = 0; i <= m; i++) { const q = way.at(a + (b - a) * i / m); p.push([q.x, q.y, q.z]); } roads.push({ k: 'unclassified', w: WIDE, n: '', open: 1, pace: 16, u0: a, p, ...more }); };
  const own = { br: 1, _own: 1 }, lane = (w) => ({ w }), cut = [[0], [S.bridge - 17, own], [S.bridge + 17], [S.gorge0, own], [S.gorge1], [S.gate - 1, lane(LANE)], [S.top, lane(4.9)], [S.top + 7, lane(5.3)], [S.top + 14, lane(5.8)], [S.top + 21], [S.lake0, own], [S.lake1], [L]];
  for (let i = 0; i + 1 < cut.length; i++) { const a = cut[i][0], b = cut[i + 1][0], m = Math.max(1, Math.round((b - a) / 190)); for (let k = 0; k < m; k++) piece(a + (b - a) * k / m, a + (b - a) * (k + 1) / m, cut[i][1] || {}); }
  const line = []; for (let s = 0; s <= L; s += 2) { const e = ease(S.gate - 30, S.gate - 4, s) * ease(S.top + 40, S.top + 14, s), q = way.at(s, lerp(1.2, 0.75, e)); line.push([q.x, q.y, q.z]); }   // (the rider keeps to the left of the middle, a little less in the lanes)
  const left = [], right = []; river.forEach((p, i) => { const a = river[Math.max(0, i - 1)], b = river[Math.min(river.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, w = 8.2 + 1.5 * G.D.n(i / 9, 2.2) + 0.9, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; left.push([p[0] + nx * w, p[1] + nz * w]); right.push([p[0] - nx * w, p[1] - nz * w]); });
  const shore = lake.ring.map(([x, z]) => { const dx = x - LAKE.x, dz = z - LAKE.z, l = Math.hypot(dx, dz); return [x + dx / l * 1.5, z + dz / l * 1.5]; });
  return { buildings: [], roads, rail: [], water: [{ k: 'lake', y, p: [shore] }, { k: 'river', y, p: [[...left, ...right.reverse()]] }], waterways: [], trees: plant(G), walls: [], courses: { lavender: { name: 'Lavender Evening', len: L, side: 'left', surface: 'road', closed: false, pts: line } } };
}
/** the lake is a mirror (mirror.js); beyond `reach` from its middle (the river) only the sky is */
export const mirror = { at: [LAKE.x, WATER, LAKE.z], body: [0.010, 0.046, 0.058], clear: [1.00, 0.34, 0.28], calm: [0.024, 0.22], reach: 520 };
