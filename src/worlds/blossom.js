// Level 1, Blossom Valley: a spring morning by a still lake, under cherry trees in full flower, below a great white mountain.
//
// The road starts in a small village, follows the shore through an avenue of cherry trees, goes round the top of the lake through a light green
// wood, over a stream, and climbs between blossom terraces to a tower that looks over everything. From there it drops to the water again and runs
// out across the lake on a long wooden bridge, straight at the mountain, to an island where the gate to the next world stands.
import { crown } from './dress.js';
import { RES, HALF, COLS, TAU, X, clamp, lerp, ease, dice, curve, profile, Way, nearest, inside, within, reader, roadbed, level, Room } from './lay.js';
export { build } from './blossom-things.js';
export { story } from './blossom-story.js';

export const LAKE = 60;                                     // how high the water stands
const WIDE = 6.4;                                           // the road
const SEED = 20270101;

// Everything is laid out on a square of 3.8 km, north is -z; K brings the sketch to its size in the game
const K = (P) => P.map(([x, z]) => [30 + (x - 30) * 0.84, -60 + (z + 60) * 0.84]);
const ROAD = K([[-800, 1010], [-826, 900], [-800, 770], [-815, 600], [-878, 440], [-905, 270], [-845, 100], [-792, -70], [-830, -250], [-806, -430], [-692, -584], [-522, -690], [-335, -724], [-150, -688], [10, -690], [165, -752], [330, -766], [478, -706],
  [604, -590], [758, -524], [900, -430], [956, -272], [908, -112], [812, 6], [766, 136], [664, 232], [526, 250], [380, 192], [252, 112], [156, 2], [112, -126], [104, -256], [104, -400], [104, -462]]);
const SHORE = K([[330, -708], [436, -586], [560, -452], [642, -268], [655, -66], [612, 86], [574, 190], [590, 316], [504, 468], [330, 566], [120, 596], [-110, 642], [-306, 752], [-470, 890], [-628, 962], [-744, 880]]);   // the rest of the lake's edge, clockwise from the north-east
const ISLE = K([[104, -190], [144, -226], [166, -300], [168, -380], [152, -450], [112, -500], [66, -486], [40, -410], [42, -320], [62, -236]]);
const STREAM = [[206, -828], [176, -800], [150, -756], [104, -716], [74, -668], [62, -616], [72, -574], [84, -500]];

/** a spring morning: the sun low in the east-north-east, the air soft, a little pink where the sky meets the land */
export const mood = {
  sun: { az: 68, el: 19, color: [1.0, 0.825, 0.635], power: 8.4 }, fog: 0.00010, ground: [0.40, 0.37, 0.27], desat: 0.60, grade: { sat: 1.12 }, edge: 2.6,
  sky: { top: [0.055, 0.190, 0.640], rise: [0.95, 0.66, 0.50], fall: [0.110, 0.150, 0.260], halo: 0.75, glow: [1, 0.70, 0.40], near: 0.55, wide: 0.14, low: [1.75, 0.98, 0.58], lowK: 0.72, lowH: 0.12, far: [1.02, 0.62, 0.78], farK: 0.55, farH: 0.12 },
  clouds: { shade: [0.78, 0.66, 0.92], lit: [1.08, 0.97, 0.92], gold: [1.18, 0.88, 0.66] },
  weather: { haze: 0.22, fogMul: 1.15, wind: 0.40, shade: 0.40, sunMul: 1.22 },
};

/** the lake is a mirror */
export const mirror = { at: [120, LAKE, -30], body: [0.006, 0.050, 0.060], clear: [1.00, 0.32, 0.27], calm: [0.026, 0.26] };

/** the mountains round about: a great lone volcano in the north, straight ahead for most of the ride, and woods and high ridges on both sides of it */
export const range = {
  reach: 15600, top: 3200, focus: [[6.24, 0.62, 1.7]], cut: { wide: 2100, deep: 0.070, sharp: 0.62, start: 900 }, air: { see: 15500, high: 1050, from: 60, tint: [0.74, 0.84, 1.06] },
  shape: /* glsl */`
vec2 rangeShape(vec2 p) {   // how high, and how deep the water has cut into it
  float d = length(p), e = p.x / d, s = p.y / d; vec2 w = p + 1100.0 * vec2(fbm(p / 3300.0, 3) - 0.5, fbm(p / 3300.0 + 31.0, 3) - 0.5), c = vec2(-250.0, -8300.0);
  float tall = 430.0 + 980.0 * smoothstep(0.05, 0.95, e) + 620.0 * smoothstep(0.15, 0.95, -e) - 120.0 * smoothstep(0.3, 1.0, s), r = ridged(w / 5400.0 + 3.1, 4);
  float h = 70.0 + smoothstep(1900.0, 6300.0, d) * (110.0 + tall * (0.20 + 1.10 * r)), own = exp(-dot(p - c, p - c) / (5200.0 * 5200.0)), gap = exp(-pow(p.x / 1900.0, 2.0)) * smoothstep(-900.0, -3600.0, p.y);
  h *= 1.0 - 0.86 * max(own, gap); return vec2(h + cone(p, c, 3050.0, 2750.0, 215.0), mix(1.0, 0.62, own));
}`,
  look: /* glsl */`
vec3 rangeLook(vec3 p, float far, float gully, float open, inout vec3 n, inout float soft) {
  float n1 = fbm(p.xz / 1500.0, 4), n2 = fbm(p.xz / 330.0, 3), steep = 1.0 - n.y, y = p.y, fine = 1.0 - smoothstep(4200.0, 8500.0, far);
  vec3 alb = mix(vec3(0.120, 0.106, 0.104), vec3(0.225, 0.200, 0.194), noise(vec2(y / 31.0 + n2 * 4.0, n1 * 7.0)));                                                        // rock in layers
  alb = mix(alb, mix(vec3(0.105, 0.112, 0.046), vec3(0.170, 0.136, 0.078), n2), smoothstep(0.50, 0.26, steep) * smoothstep(1750.0, 1250.0, y + (n1 - 0.5) * 400.0));          // heath
  float wood = smoothstep(1180.0, 900.0, y + (n1 - 0.5) * 560.0 + (n2 - 0.5) * 220.0) * smoothstep(0.64, 0.44, steep); vec2 tilt; float who = crowns(p.xz / 13.0, tilt);
  vec3 leaf = mix(vec3(0.026, 0.046, 0.023), vec3(0.060, 0.098, 0.026), smoothstep(0.40, 0.64, n2 + (who - 0.5) * 0.30));
  float pink = smoothstep(0.53, 0.66, fbm(p.xz / 540.0 + 5.0, 3) + (who - 0.5) * 0.34 + 0.10 * smoothstep(420.0, 120.0, y)) * smoothstep(640.0, 330.0, y) * mix(1.0, 0.35, smoothstep(3200.0, 6500.0, far)); leaf = mix(leaf, mix(vec3(0.42, 0.22, 0.28), vec3(0.62, 0.43, 0.47), who), pink * 0.9);   // wild cherries, most of them low down
  alb = mix(alb, leaf, wood); n = normalize(n + vec3(tilt.x, 0.0, tilt.y) * 0.55 * wood * fine); soft = wood * 0.55;
  float snow = smoothstep(1180.0, 1700.0, y + (n1 - 0.5) * 460.0 - gully * 260.0) * smoothstep(0.70, 0.46, steep); alb = mix(alb, vec3(0.84, 0.87, 0.93), snow); soft = mix(soft, 0.20, snow);
  return alb;
}`,
};

// ---------------------------------------------------------------- what people have built: here only where it stands (blossom-things.js draws it)
/** every thing { x, z, yaw (the way its front looks), r, soft (the level ground it needs) }; keep: [x, z, r] where no tree may grow */
function places({ way, S, D, edgeOf, MOON, me, mp }) {
  const { rnd, pick } = D, keep = [], toRoad = (s, o, turn = 0) => { const p = way.at(s, o), q = way.at(s, 0); return { x: p.x, z: p.z, road: q.y, yaw: Math.atan2(q.x - p.x, q.z - p.z) + turn }; };
  // the village: houses of two storeys close to the road, farmhouses under straw further back
  const houses = [[-44, 16.5, 'farm', 0, 0.10], [-19, 12.4, 'town', 0, 0], [7, 13, 'town', 1, 0.04], [30, 17, 'farm', 1, -0.08], [52, 12.6, 'town', 2, 0], [75, 17.5, 'farm', 0, 0.06], [99, 13.6, 'town', 1, -0.05], [-34, -12.4, 'town', 1, 0], [-9, -17, 'farm', 1, 0.07], [16, -12.6, 'town', 2, 0], [39, -13.2, 'town', 0, -0.03], [63, -17, 'farm', 0, -0.10], [14, 41, 'farm', 1, 0.3], [62, 43, 'farm', 0, -0.25], [2, -43, 'farm', 0, 0.2], [44, -42, 'town', 1, -0.3]]
    .map(([d, o, kind, seed, turn]) => { const q = toRoad(S.start + d, o, turn); return { ...q, kind, seed, r: 9.5, soft: 17, base: q.road, lo: Math.abs(o) > 30 ? -1.5 : -0.4, hi: Math.abs(o) > 30 ? 5 : 0.9 }; }); for (const q of houses) keep.push([q.x, q.z, q.kind === 'farm' ? 7.6 : 6.4]);
  // lanterns on strings that cross the street from post to post
  const posts = []; for (let i = 0; i < 9; i++) { const p = way.at(S.start + 13 + i * 10.5, i % 2 ? 5.3 : -5.3); posts.push({ x: p.x, z: p.z, yaw: p.yaw }); keep.push([p.x, p.z, 0.8]); }
  for (let d = 4; d < 102; d += 7) for (const o of [0, 4, -4]) { const p = way.at(S.start + d, o); keep.push([p.x, p.z, 1.8]); }   // (and no branches between them)
  const gate = { ...way.at(S.start, 0) }; for (const s of [-1, 1]) { const p = way.at(S.start, s * 5); keep.push([p.x, p.z, 4.2]); }
  // the round bridge, the tea houses, the tower
  const moon = { x: mp.x, z: mp.z }, a = way.at(MOON, -(me + 3.3)), b = way.at(MOON, -(me + 12)), arch = { x: a.x, z: a.z, yaw: Math.atan2(b.x - a.x, b.z - a.z) }, teas = [toRoad(MOON + 21, -Math.max(9.6, edgeOf(MOON + 21) - 5)), toRoad(S.finish - 40, 15.5)].map((q) => ({ ...q, r: 4.6, soft: 8, base: q.road, lo: -1.6, hi: 0.3 }));
  keep.push([mp.x, mp.z, 3.5], [a.x, a.z, 4.5], ...teas.map((q) => [q.x, q.z, 4.6])); { const q = way.at(MOON, -(me - 4)); keep.push([q.x, q.z, 3]); }
  const tower = { ...toRoad(S.top + 4, 43), r: 15, soft: 30 }, e = way.at(S.top + 4, 4.0), path = [e.x, e.z, tower.x + Math.sin(tower.yaw) * 9.2, tower.z + Math.cos(tower.yaw) * 9.2]; keep.push([tower.x, tower.z, 14]); for (let t = 0; t <= 1; t += 0.1) keep.push([lerp(path[0], path[2], t), lerp(path[1], path[3], t), 2.6]);
  // stone lanterns all along the road, two and two on the island; cloth fish on poles
  const stone = [], light = (s, o) => { const p = way.at(s, o); stone.push({ x: p.x, z: p.z, yaw: p.yaw + rnd() * 0.3 }); keep.push([p.x, p.z, 0.9]); }; for (let s = S.start + 122, i = 0; s < S.pier - 20; s += 27, i++) if (Math.abs(s - S.bridge) > 17) light(s, (i % 2 ? 1 : -1) * 4.9); for (let s = S.isle + 7; s < S.finish - 9; s += 12) for (const o of [4.9, -4.9]) light(s, o); for (const o of [-4, 4]) light(S.pier - 7, o * 1.3);
  const fish = [[S.start + 38, 7.4], [S.start + 86, -7.6], [S.start + 111, 7.2], [S.finish - 42, -8.5], [S.finish - 22, 9], [S.top - 20, 7.6], [S.pier - 26, -8]].map(([s, o], i) => { const p = way.at(s, o); keep.push([p.x, p.z, 2.8]); return { x: p.x, z: p.z, seed: i % 4 }; });
  // the great ring at the end, the air round it free of branches
  const ring = { ...way.at(S.gate, 0) }; for (const o of [0, 7, -7]) for (const d of [-7, 0, 7]) { const p = way.at(S.gate + d, o); keep.push([p.x, p.z, 3.4]); }
  // boats and small lights on the water
  const boats = [], row = (s, o, turn) => { const p = way.at(s, o); boats.push({ x: p.x, z: p.z, yaw: p.yaw + turn }); }; for (const [s, o, t] of [[S.start + 18, 9, 0.5], [S.start + 52, 14, 1.9], [S.shore + 300, 10, 2.6], [MOON - 26, 9, 0.4], [MOON + 66, 15, 2.1], [S.shore + 760, 12, 1.1]]) row(s, -(edgeOf(s) + o), t); for (const [s, o, t] of [[110, 12, 0.3], [205, -17, 2.4], [300, 25, 1.2], [395, -13, 0.2], [470, 15, 2.9], [560, -22, 0.8]]) row(S.pier + s, o, t);
  const lights = []; for (let i = 0; i < 90; i++) { const moonlit = i < 16, s = moonlit ? MOON + pick(-26, 26) : S.isle - 14 - 330 * rnd() ** 1.25, o = moonlit ? -(me + pick(3, 24)) : (rnd() < 0.5 ? -1 : 1) * (5.2 + 34 * rnd() ** 1.8), p = way.at(s, o); if (Math.hypot(p.x - mp.x, p.z - mp.z) > 8.5 && Math.hypot(p.x - a.x, p.z - a.z) > 3) lights.push({ x: p.x, z: p.z, yaw: rnd() * 6 }); }
  return { houses, posts, gate, moon, arch, teas, tower, path, stone, fish, ring, boats, lights, keep };
}

// ---------------------------------------------------------------- the ground
/** what has fallen from the cherry trees (r), where the meadows flower (g), where moss phlox covers the ground in bands of colour (b) */
function soilMap(G, trees) {
  const { D, S, way, road, wet, offRoad, alongRoad, wood, far } = G, { n, fbm } = D, r = new Float32Array(COLS * COLS), map = new Uint8Array(COLS * COLS * 4);
  for (const t of trees) { if (t[6] !== 'oak' && t[6] !== 'birch' && t[6] !== 'ash') continue; const R = t[4] * 1.75 + 1, ci = (t[0] + HALF - 1.2) / RES, cj = (t[2] + HALF + 0.8) / RES, q = R / RES; for (let j = Math.max(0, Math.ceil(cj - q)); j <= Math.min(COLS - 1, Math.floor(cj + q)); j++) for (let i = Math.max(0, Math.ceil(ci - q)); i <= Math.min(COLS - 1, Math.floor(ci + q)); i++) { const d = Math.hypot(i - ci, j - cj) / q; r[j * COLS + i] += 0.95 * (1 - d * d) ** 1.2; } }
  for (let j = 0, k = 0; j < COLS; j++) for (let i = 0; i < COLS; i++, k++) {
    const x = X(i), z = X(j), q = k * 4; if (wet[k]) { map[q] = Math.min(120, r[k] * 60); continue; } const dr = road.D[k], s = road.I[k] < 0 ? -1 : way.s[road.I[k]], w = wood(x, z);
    map[q] = Math.min(255, r[k] * 235);
    map[q + 1] = 255 * clamp(ease(0.30, 0.62, fbm(x / 120 + 3, z / 120, 3) + 0.20 * ease(60, 8, dr)) * ease(0.34, 0.05, w), 0, 1);
    const hill = ease(S.climb - 60, S.climb + 60, s) * ease(S.down + 60, S.down - 40, s) * ease(150, 95, dr), lawn = (ease(S.shore + 250, S.shore + 300, s) * ease(S.shore + 560, S.shore + 500, s) + ease(S.pier - 190, S.pier - 150, s) * ease(S.pier + 30, S.pier - 10, s)) * ease(74, 50, dr) * ease(0.02, 0.10, n(x / 60 + 9, z / 60) + 0.16);
    const round = Math.hypot(x - G.things.ring.x, z - G.things.ring.z), isle = ease(44, 34, round) * ease(8, 12, round) * ease(0.05, 0.16, n(x / 26 + 2, z / 26) + 0.14);
    map[q + 2] = 255 * clamp(Math.max(hill, lawn, isle) * ease(4.2, 6.5, dr) * ease(1.5, 4, far(x, z)), 0, 1);
  }
  return map;
}
const PHLOX = /* glsl */`
vec4 soCarpet(vec2 p) {   // moss phlox in winding bands, each of them one colour, a thin green line between two
  float b = textureLod(uSoil, gridUV(p), 0.0).b; if (b < 0.05) return vec4(0.0); vec4 n = textureLod(uNoise, p / 61.0, 0.0), m = textureLod(uNoise, p / 5.3, 0.0);
  float q = dot(p, vec2(0.42, 0.91)) / 4.6 + n.r * 7.5 + (m.g - 0.5) * 0.35, id = floor(q), f = fract(q), h = soHash(vec2(mod(id, 512.0), 3.0)).x;
  vec3 c = h < 0.30 ? vec3(0.560, 0.085, 0.290) : h < 0.58 ? vec3(0.740, 0.330, 0.500) : h < 0.80 ? vec3(0.800, 0.740, 0.780) : vec3(0.430, 0.290, 0.640);
  float aw = awakeAt(p, 6.0);   // in bud it is green with a breath of colour
  return vec4(mix(c * vec3(0.45, 0.62, 0.42), c, aw), smoothstep(0.34, 0.60, b + (m.b - 0.5) * 0.25) * smoothstep(0.03, 0.10, min(f, 1.0 - f)) * mix(0.14, 1.0, aw));
}
`, C0 = 'vec3(0.740, 0.440, 0.520)', C1 = 'vec3(0.860, 0.690, 0.730)';
/** the ground's own words (soil.js) */
export const soil = (G, features) => ({
  map: soilMap(G, features.trees),
  grass: /* glsl */`vec3 soilGrass(vec3 g, vec4 a, vec4 b, vec4 c, float rough) { return mix(g, g * vec3(0.98, 1.24, 0.72) + vec3(0.006, 0.016, 0.0), 0.80); }   // the fresh green of April`,
  land: PHLOX + /* glsl */`
void soilLand(vec3 w, vec2 uv, vec3 N, float px, vec4 sa, vec4 sb, vec4 n1, vec4 n2, vec4 n3, vec4 n4, inout vec3 alb, inout float veg, inout float rgh) {
  vec4 so = texture2D(uSoil, uv); float away = smoothstep(9.0, 42.0, distance(w, cameraPosition));
  alb = mix(alb, mix(vec3(0.046, 0.072, 0.018), vec3(0.090, 0.130, 0.030), n3.b * 0.6 + n4.g * 0.4) * (0.80 + 0.40 * n4.a), sa.g * 0.78); veg = mix(veg, 0.9, sa.g * 0.78);   // moss and young green on the floor of the wood
  float rock = smoothstep(0.80, 0.60, N.y + (n3.g - 0.5) * 0.18 + (n4.g - 0.5) * 0.08);
  if (rock > 0.0) { float y = w.y + (n2.r - 0.5) * 9.0; vec3 c = mix(vec3(0.110, 0.100, 0.094), vec3(0.250, 0.228, 0.205), texture2D(uNoise, vec2(y / 11.0, n2.g * 0.6)).g) * (0.62 + 0.42 * n4.a + 0.34 * n3.b); c = mix(c, vec3(0.052, 0.072, 0.022), smoothstep(0.50, 0.66, n3.r * 0.6 + n4.b * 0.4) * 0.7); alb = mix(alb, c, rock); veg *= 1.0 - rock; }
  // meadows in flower: too far away to draw each flower, their colour lies on the land
  float d1 = smoothstep(0.42, 0.62, texture2D(uNoise, w.xz / 23.0).g), d2 = smoothstep(0.45, 0.65, texture2D(uNoise, w.xz / 31.0 + 0.4).b); vec3 fl = mix(vec3(0.62, 0.60, 0.50), mix(vec3(0.66, 0.50, 0.05), vec3(0.50, 0.30, 0.56), d2), d1);
  alb = mix(alb, fl, so.g * mix(0.06, 0.24, away) * (0.45 + 1.1 * n3.g) * (1.0 - sa.g) * (1.0 - rock));
  vec4 car = soCarpet(w.xz); alb = mix(alb, car.rgb * (0.62 + 0.30 * n4.a + 0.34 * n3.b), car.a * mix(0.80, 0.94, away) * (1.0 - rock)); veg *= 1.0 - 0.35 * car.a;
  float aw = awakeAt(w.xz, 7.0); vec4 pe = soPetals(w.xz, so.r * (1.0 - 0.75 * sa.g) * aw, px, ${C0}, ${C1}, 2); alb = mix(alb, pe.rgb * 0.92, pe.a * (1.0 - rock) * 0.9); veg *= 1.0 - 0.6 * pe.a; alb = mix(alb, vec3(1.00, 0.80, 0.86), 0.42 * waking(aw));
}`,
  road: /* glsl */`
void soilRoad(vec3 w, float u, float v, float hw, float px, vec4 n2, vec4 n3, vec4 n5, inout vec3 c, inout float rough) {   // smooth pale tarmac between two rows of flat stones, petals blown to its sides
  float in_ = hw - abs(v), near = 1.0 - smoothstep(0.005, 0.030, px), fu = px * 0.8 + 1e-4, so = texture2D(uSoil, gridUV(w.xz)).r, lane = exp(-pow((abs(v) - hw * 0.46) / 0.62, 2.0));
  c = vec3(0.122, 0.110, 0.101) * (0.90 + 0.20 * n2.g) * (1.0 + (n5.a - 0.5) * 0.42 * near) * (0.95 + 0.10 * texture2D(uNoise, vec2(u / 19.0, v / 6.0)).b) * (1.0 + 0.07 * lane);
  float L = 0.58, q = u / L, id = floor(q), h = soHash(vec2(mod(id, 2048.0), v < 0.0 ? 3.0 : 7.0)).x, e = 1.0 - smoothstep(0.29 - fu, 0.29 + fu, in_), jt = max((1.0 - smoothstep(0.008, 0.010 + fu, min(fract(q), 1.0 - fract(q)) * L)) * calm(L), 1.0 - smoothstep(0.010, 0.012 + fu, abs(in_ - 0.29))) * clamp(0.016 / max(fu, 1e-4), 0.0, 1.0);
  c = mix(c, mix(vec3(0.215, 0.200, 0.184), vec3(0.330, 0.312, 0.288), h) * (0.72 + 0.30 * n5.g + 0.26 * n3.a), e); c = mix(c, vec3(0.046, 0.052, 0.026), jt * step(in_, 0.31) * 0.85);
  float aw = awakeAt(w.xz, 7.0), side = smoothstep(1.55, 0.10, in_ + 1.1 * (n3.g - 0.5)); vec4 pe = soPetalsRoad(w.xz, u, v, clamp(aw * so * (0.20 + 0.34 * (1.0 - lane) * n2.b + 0.95 * side), 0.0, 1.0), px, ${C0}, ${C1}, 3); c = mix(c, pe.rgb, pe.a); c = mix(c, vec3(1.00, 0.84, 0.88), 0.40 * waking(aw)); rough = 0.86;
}`,
  blade: PHLOX + /* glsl */`vec4 soilBlade(vec2 p) { vec4 c = soCarpet(p); return vec4(c.rgb * 1.08, c.a * 0.96); }`,
  flower: PHLOX + /* glsl */`
bool soilFlower(vec2 p, vec4 m, vec4 r, out float R, out float H, out float notch, out float cup, out vec3 petal, out vec3 mid) {
  vec4 so = textureLod(uSoil, gridUV(p), 0.0), car = soCarpet(p); notch = 0.62; cup = 0.08; R = 0.0125; H = m.y * 0.95 + 0.016; petal = vec3(0.84, 0.82, 0.80); mid = vec3(0.78, 0.50, 0.02); bool tall = m.z > 0.5;
  if (car.a > 0.3) { petal = car.rgb * 1.15; mid = car.rgb * 0.5; R = 0.013; H = m.y * (0.75 + 0.3 * r.x) + 0.012; notch = 0.70; return true; }
  if (r.w < so.r * 0.62 * awakeAt(p, 7.0)) { petal = mix(${C0}, ${C1}, r.x) * 1.05; mid = petal * 0.9; R = 0.0135; H = m.y * (0.45 + 0.4 * r.y) + 0.006; notch = 0.30; cup = 0.20; return true; }   // petals that came to lie on the grass
  float f1 = textureLod(uNoise, p / 8.3, 0.0).g, f2 = textureLod(uNoise, p / 12.1 + 0.5, 0.0).b, f3 = textureLod(uNoise, p / 15.7 + 0.2, 0.0).g, f4 = textureLod(uNoise, p / 19.0 + 0.7, 0.0).g, more = 0.20 * so.g; if (tall) H = m.y * (0.85 + 0.45 * r.x);
  if (f1 + more > 0.46 + 0.26 * r.y) { if (tall) { R = 0.024; mid = vec3(0.72, 0.42, 0.02); } return true; }                                                                      // white daisies
  if (f3 + more > 0.50 + 0.26 * r.w) { petal = vec3(0.56, 0.34, 0.66); mid = vec3(0.70, 0.62, 0.30); R = tall ? 0.020 : 0.0125; notch = 0.80; cup = 0.35; return true; }            // pale violet
  if (f2 + more > 0.50 + 0.26 * r.y) { petal = vec3(0.90, 0.64, 0.020); mid = vec3(0.74, 0.50, 0.02); R = tall ? 0.017 : 0.0120; notch = 0.90; cup = 0.5; H *= 1.15; return true; }   // buttercups
  if (f4 + more > 0.54 + 0.26 * r.w) { petal = vec3(0.82, 0.30, 0.44); mid = vec3(0.80, 0.62, 0.10); R = tall ? 0.024 : 0.0135; notch = 0.86; cup = 0.3; return true; }              // pink ones
  return false;
}`,
  litter: { tint: `mix(${C0}, ${C1}, r.x) * (0.85 + 0.3 * q2)`, size: 'mix(0.020, 0.032, r.x)', much: 'float soilLitter(vec2 p) { return textureLod(uSoil, gridUV(p), 0.0).r * 0.9 * awakeAt(p, 7.0); }', air: 0.10 },
});

const FLOWER = { petals: 5, notch: 0.16, wide: 0.86, heart: [0.50, 0.060, 0.130], stalk: [0.075, 0.050, 0.030] };
/** cherry trees of three sorts, azaleas, the first green of the woods and dark cedars */
export const trees = { kinds: {
  oak: { petals: true, bark: 4, shape: crown(0.46, 0.55), seeds: [3, 8], grow: { H: 9.0, R: 5.4, base: 0.20, trunk: 0.30, n1: 22, a0: 74, a1: 20, lift: 0.26, gnarl: 0.40, gap2: 0.42, l2: 0.50, gap3: 0.235, spray: 0.80, flat: 0.26, droop: 0.20, bare: 0.50, leader: 0.66 }, look: { col: [0.78, 0.54, 0.61], size: 0.072, n: 9, gap: 0.036, spread: 1.0, tilt: 0.7, tuft: 3, sub: 3, flower: { ...FLOWER, n: 3, cup: 0.34, leaf: [0.105, 0.075, 0.030], much: 0.035 } } },
  birch: { petals: true, bark: 4, shape: crown(0.40, 0.62), seeds: [3], grow: { H: 8.5, R: 3.6, base: 0.26, trunk: 0.22, n1: 30, a0: 58, a1: 22, lift: 0.06, gnarl: 0.30, gap2: 0.36, l2: 0.50, gap3: 0.215, spray: 0.86, flat: 0.03, droop: 1.15, bare: 0.44, leader: 0.84 }, look: { col: [0.78, 0.47, 0.57], size: 0.066, n: 10, gap: 0.034, spread: 0.72, tilt: 0.7, tuft: 2, sub: 2, flower: { ...FLOWER, n: 2, cup: 0.42, leaf: [0.090, 0.090, 0.030], much: 0.03 } } },
  ash: { petals: true, bark: 4, shape: crown(0.50, 0.48), seeds: [1], grow: { H: 8.0, R: 3.9, base: 0.22, trunk: 0.21, n1: 20, a0: 60, a1: 14, lift: 0.34, gnarl: 0.24, gap2: 0.40, l2: 0.46, gap3: 0.235, spray: 0.78, flat: 0.18, droop: 0.14, bare: 0.46, leader: 0.82 }, look: { col: [0.78, 0.68, 0.70], size: 0.070, n: 9, gap: 0.036, spread: 0.95, tilt: 0.7, tuft: 3, sub: 2, flower: { ...FLOWER, n: 3, cup: 0.30, heart: [0.45, 0.14, 0.18], leaf: [0.085, 0.120, 0.035], much: 0.05 } } },
  thorn: { petals: true, seeds: [1, 6], look: { col: [0.62, 0.22, 0.36], size: 0.105, n: 9, gap: 0.050, spread: 1.0, tilt: 0.8, tuft: 3, sub: 2, flower: { ...FLOWER, n: 2, petals: 5, wide: 0.95, cup: 0.62, notch: 0.04, heart: [0.40, 0.030, 0.090], leaf: [0.040, 0.085, 0.022], much: 0.16, long: 1.0 } } },
  sycamore: { look: { col: [0.082, 0.150, 0.026] } },
  conifer: { grow: { H: 18.0, R: 3.3 }, look: { col: [0.026, 0.056, 0.026] } },
} };

/** the land: everything main.js builds a ride from (data.js), made up */
export function land(seed = SEED) {
  const D = dice(seed), { n, pick, rnd } = D, flat = curve(ROAD, { soft: 16 }), plan = new Way(flat, () => 0);
  // ---- where things are along the road: s of the point that lies nearest to a mark of the sketch
  const find = (i) => { const [x, z] = ROAD[i]; let b = 0, m = 1e9; for (let k = 0; k < flat.length; k++) { const d = Math.hypot(flat[k][0] - x, flat[k][1] - z); if (d < m) { m = d; b = plan.s[k]; } } return b; };
  const S = { start: find(1) - 20, shore: find(3), wood: find(10) - 10, bridge: find(14) + 25, climb: find(17), top: find(21) + 10, down: find(23), pier: find(26) - 70, isle: find(31) - 46, finish: find(32) - 30 }; S.gate = S.finish + 8;   // (the gate stands a little behind the line: whoever has not passed can still stop in front of it)
  const Y = LAKE, high = profile([[0, Y + 8], [S.start, Y + 7.4], [S.start + 120, Y + 5.4], [S.shore, Y + 2.3], [S.shore + 270, Y + 4.3], [S.shore + 470, Y + 2.2], [S.shore + 680, Y + 3.9], [S.shore + 880, Y + 2.2], [S.wood, Y + 3.0], [S.wood + 250, Y + 6.2], [S.bridge - 130, Y + 3.6], [S.bridge, Y + 5.0], [S.bridge + 110, Y + 3.4],
    [S.climb - 20, Y + 4.4], [S.climb + 150, Y + 11], [S.climb + 235, Y + 12.4], [S.top - 110, Y + 28], [S.top + 40, Y + 29], [S.down + 30, Y + 21], [S.pier - 40, Y + 2.1], [S.pier + 60, Y + 1.9], [S.isle, Y + 1.9], [S.finish, Y + 2.3], [plan.len, Y + 2.3]], 38);
  const way = new Way(flat, high), L = way.len;
  // ---- the lake: along the road its edge keeps a few strides away from it
  const edge = []; for (let s = S.shore + 10; s < S.climb - 110; s += 22) { const p = way.at(s, -(15 + 5.5 * n(s / 80, 3.3) + 9 * ease(0.15, 0.8, n(s / 190, 9.1)))); edge.push([p.x, p.z]); }
  const ragged = (ring, a, b) => ring.map(([x, z], i) => { const p = ring[(i + 1) % ring.length], tx = p[0] - x, tz = p[1] - z, l = Math.hypot(tx, tz) || 1, w = a * n(x / 24, z / 24) + b * n(x / 8, z / 8); return [x - tz / l * w, z + tx / l * w]; });
  const lake = ragged(curve([...edge, ...SHORE.slice(1)], { closed: true, step: 6, soft: 3 }), 2.4, 1.0), isle = ragged(curve(ISLE, { closed: true, step: 5, soft: 2 }), 1.6, 0.8);
  // a tiny island that the round bridge leads to, a few strides from the lake road
  const edgeOf = (s) => { let o = 5; while (o < 110 && !within(lake, way.at(s, -o).x, way.at(s, -o).z)) o += 0.4; return o; }, MOON = S.shore + 452, me = edgeOf(MOON), mp = way.at(MOON, -(me + 12.6)), islet = []; for (let i = 0; i < 20; i++) { const a = i / 20 * TAU, r = 6.0 + 0.9 * n(i * 0.7, 4.4); islet.push([mp.x + Math.sin(a) * r, mp.z + Math.cos(a) * r]); }
  const wet = inside(lake); inside(isle, wet, 0); inside(islet, wet, 0); const nl = nearest(lake, 420, true), ni = nearest(isle, 160, true), nt = nearest(islet, 40, true), far = (k) => Math.min(nl.D[k], ni.D[k], nt.D[k] < 40 ? nt.D[k] : 1e9), road = nearest(flat, 420);
  // ---- the land by itself: meadows round the lake, then hills that grow towards the edge of the map, where the mountains take over
  const FALL = { x: 196, z: -822 }, brook = curve(STREAM, { step: 3, soft: 3 }), bn = nearest(brook, 120), by = (i) => LAKE - 0.2 + 8.5 * (1 - ease(0.02, 0.80, i / (brook.length - 1)));
  const hills = (x, z, d, k) => {
    const q = Math.hypot((x - 30) / 1.06, z + 60), by = Math.min(1, road.D[k] / 420), rim = ease(720, 1900, q) * ease(0.05, 0.9, by), a = Math.atan2(x, -z), north = 0.5 + 0.5 * Math.cos(a), g = D.ridge(x / 760 + 3.1, z / 760 + 1.7, 4), roll = D.fbm(x / 330, z / 330, 4);
    const big = rim * (60 + 150 * g + 95 * north * g + 40 * north), low = (1.5 + 9 * ease(0, 260, d)) * ease(0, 70, d) + 14 * roll * ease(30, 260, d) * ease(0.02, 0.25, by) + 1.5 * n(x / 52, z / 52) * ease(10, 90, d);
    const mound = 27 * Math.exp(-(((x - 850) / 230) ** 2 + ((z + 225) / 270) ** 2)) + 15 * Math.exp(-(((x - 640) / 210) ** 2 + ((z + 560) / 140) ** 2));
    // a shelf of rock to the north of the bridge: the stream comes over it
    const lip = FALL.z - 6 + 16 * n(x / 46, 2) - 0.0011 * (x - FALL.x) ** 2, c = ease(330, 190, Math.abs(x - FALL.x + 20)), cliff = (31 + 6 * n(x / 44, z / 44 + 7)) * ease(lip + 5, lip - 6, z) * c * ease(-1420, -1120, z);
    return LAKE + 0.35 + low + big + mound + cliff;
  };
  const h = new Float32Array(COLS * COLS), lc = new Uint8Array(COLS * COLS);
  for (let j = 0, k = 0; j < COLS; j++) for (let i = 0; i < COLS; i++, k++) { const x = X(i), z = X(j), d = far(k); h[k] = wet[k] ? LAKE - 0.5 - Math.min(7, d * 0.16) : nt.D[k] < 12 && within(islet, x, z) ? LAKE + 0.35 + 0.9 * ease(0, 5, nt.D[k]) : ni.D[k] < 90 && within(isle, x, z) ? LAKE + 0.4 + 2.0 * ease(0, 22, ni.D[k]) : hills(x, z, d, k); }
  // the stream in its bed, and the pool below the fall
  for (let k = 0; k < h.length; k++) { const d = bn.D[k]; if (d < 50 && !wet[k] && bn.I[k] > 1) { const y = by(bn.I[k]) - 0.5; h[k] = lerp(h[k], Math.min(h[k], y + Math.max(0, d - 2.4) * 0.30), ease(50, 22, d)); } }
  // terraces on the hill that the road climbs: steps of two metres, each with its row of trees
  for (let k = 0; k < h.length; k++) { const s = road.I[k] < 0 ? -1 : way.s[road.I[k]], d = road.D[k]; if (s < S.climb - 30 || s > S.down + 40 || d > 150 || d < 7 || wet[k]) continue; const t = ease(7, 16, d) * ease(150, 105, d) * ease(S.climb - 30, S.climb + 60, s) * ease(S.down + 40, S.down - 40, s), v = h[k] / 2.6, f = Math.floor(v), u = v - f; h[k] = lerp(h[k], (f + 0.16 * u + 0.84 * ease(0.62, 0.95, u)) * 2.6, t * 0.85); }
  // the road lies in it; on the two bridges it stands over it
  const over = (s) => (s > S.pier && s < S.isle) || Math.abs(s - S.bridge) < 13; roadbed(h, way, { flat: 7.0, slope: 0.40, reach: 90, drop: 0.14, free: over });
  for (let k = 0; k < h.length; k++) if (wet[k]) h[k] = Math.min(h[k], LAKE - 0.45 - Math.min(7, far(k) * 0.16));   // (the lake keeps its water where the road comes near)
  // level places for the houses and the tower
  const things = places({ way, S, D, edgeOf, MOON, me, mp, H: reader(h) }); for (const q of [...things.houses, ...things.teas, things.tower]) q.y = level(h, q.x, q.z, q.r, q.soft, q.base !== undefined ? clamp(reader(h)(q.x, q.z), q.base + q.lo, q.base + q.hi) : undefined);
  const H = reader(h), cell = (x, z) => clamp(Math.round((z + HALF) / RES), 0, COLS - 1) * COLS + clamp(Math.round((x + HALF) / RES), 0, COLS - 1), offRoad = (x, z) => road.D[cell(x, z)], alongRoad = (x, z) => { const i = road.I[cell(x, z)]; return i < 0 ? -1 : way.s[i]; }, water = (x, z) => wet[cell(x, z)] === 1, shore = (x, z) => far(cell(x, z));

  // ---- what grows where. 0 long grass and flowers, 2 wood, 6 mown, 7 rough
  const wood = (x, z) => { const k = cell(x, z), q = Math.hypot(x - 30, z + 60), s = alongRoad(x, z), low = s > S.wood - 30 && s < S.bridge - 70; return Math.max(ease(640, 1060, q) * 1.5 - 0.35, x < -310 && z < -480 && shore(x, z) < 340 ? 0.5 : 0, z < -660 && Math.abs(x) < 270 ? 0.42 : 0) + 0.75 * D.fbm(x / 210 + 7, z / 210, 3) - 0.55 * ease(70, 14, road.D[k]) * (low ? 0.45 : 1) - 1.1 * ease(95, 30, bn.D[k]) - 1.2 * ease(70, 20, Math.abs(z - FALL.z - 30)) * ease(170, 90, Math.abs(x - FALL.x)); };
  for (let j = 0, k = 0; j < COLS; j++) for (let i = 0; i < COLS; i++, k++) {
    const x = X(i), z = X(j), g = i > 0 && i < COLS - 1 ? (h[k + 1] - h[k - 1]) / 8 : 0, f = j > 0 && j < COLS - 1 ? (h[k + COLS] - h[k - COLS]) / 8 : 0, steep = Math.hypot(g, f);
    lc[k] = wet[k] ? 4 : steep > 1.1 ? 7 : wood(x, z) > 0.34 ? 2 : road.D[k] < 9 || ni.D[k] < 90 && within(isle, x, z) ? 6 : 0;
  }
  const names = { start: 'Blossom Valley', shore: 'the lake road', wood: 'the green wood', climb: 'the blossom terraces', top: 'the tower', pier: 'the long bridge' };
  return { seed, D, way, S, L, h, lc, H, lake, isle, islet, things, brook, by, wet, far: shore, water, offRoad, alongRoad, wood, over, road, FALL, names, LAKE, WIDE };
}

// ---------------------------------------------------------------- trees
// kinds (dress.js): cherry (oak, two of them), weeping cherry (birch), young cherry (ash), fresh green (sycamore), cedar (conifer), azalea (thorn)
const PINK = [[1.0, 0.98, 1.0], [1.04, 0.86, 0.93], [1.0, 1.18, 1.14], [1.02, 0.74, 0.86], [1.0, 1.06, 1.06]];   // from rose to nearly white
export function plant(G) {
  const { D, way, S, H, offRoad, alongRoad, water, far, wood, over, things } = G, { rnd, pick, one, n } = D, T = [], room = new Room(10), tone = (q) => { const c = PINK[q ?? Math.floor(rnd() * PINK.length)], k = pick(0.92, 1.06); return [c[0] * k, c[1] * k, c[2] * k]; };
  const put = (x, z, kind, h, r, apart, tint) => { if (Math.abs(x) > HALF - 8 || Math.abs(z) > HALF - 8 || water(x, z) || far(x, z) < 1.6 || !room.put(x, z, apart, r * 0.35)) return false; T.push([x, H(x, z), z, h, r, false, kind, tint || null]); return true; };
  for (const [x, z, r] of things.keep) room.add(x, z, r); put(things.moon.x, things.moon.z, 'birch', 7.4, 3.2, 1, tone(3));
  // the avenue: on the side of the lake with gaps, so that the water shows between the trunks
  for (const side of [1, -1]) for (let s = S.start - 74; s < S.bridge - 40; s += pick(8.6, 11.5)) {
    const shore = side < 0, inWood = s > S.wood + 30, tunnel = (s > S.start + 130 && s < S.start + 430) || (s > S.shore + 620 && s < S.shore + 900), gap = n(s / 74, side * 5 + 2); if (!tunnel && (shore ? gap > -0.02 : gap > 0.32)) continue; if (inWood && rnd() < 0.55) continue; if (Math.abs(s - S.start) < 13) continue;
    const p = way.at(s, side * (WIDE / 2 + pick(2.5, 3.3) + (tunnel ? 0 : 0.8))), weep = shore && !tunnel && rnd() < 0.34; put(p.x, p.z, weep ? 'birch' : 'oak', weep ? pick(7.5, 9) : pick(8.4, 10.6), weep ? 3.2 : pick(4.7, 5.8), 4.2, tone(tunnel ? one([0, 1, 1, 4]) : undefined));
  }
  for (const side of [1, -1]) for (let s = S.isle + 10; s < S.finish + 62; s += 10.5) if (Math.abs(s - S.gate) > 15) { const p = way.at(s, side * pick(8.2, 9.4)); put(p.x, p.z, 'oak', pick(7.8, 9.8), pick(4.3, 5.4), 4.2, tone(one([0, 1, 1, 2, 4]))); }   // and on the island, up to the ring
  // the terraces: rows of cherry trees along the hillside, each row its own colour, azaleas between them
  for (const side of [1, -1]) for (let row = 0; row < 7; row++) { const off = WIDE / 2 + 3.6 + row * 10.5, q = row % PINK.length; for (let s = S.climb - 20; s < S.down + 60; s += pick(8.4, 10.4)) { if (rnd() < 0.10 + row * 0.03) continue; const p = way.at(s + row * 3.3, side * (off + 1.3 * n(s / 30, row))); if (offRoad(p.x, p.z) < WIDE / 2 + 3 || Math.abs(alongRoad(p.x, p.z) - s) > 60) continue; put(p.x, p.z, 'oak', pick(6.2, 8.4), pick(3.6, 4.6), 5.4, tone(q)); } }
  // groves in the meadows round the lake, and on the island
  for (let i = 0; i < 2600; i++) { const a = rnd() * TAU, r = 300 + 900 * Math.sqrt(rnd()), x = 30 + Math.cos(a) * r, z = -60 + Math.sin(a) * r, d = far(x, z), g = n(x / 110 + 4, z / 110); if (offRoad(x, z) < WIDE / 2 + 4 || wood(x, z) > 0.34 || g < 0.14 && d > 22 || d < 3.5) continue; const weep = d < 9 && rnd() < 0.6; put(x, z, weep ? 'birch' : rnd() < 0.8 ? 'oak' : 'ash', weep ? pick(6.5, 9) : pick(7, 10.5), weep ? 3 : pick(3.8, 5.6), 5.6, tone()); }
  for (const [x, z, k, h, r, q] of [[78, -262, 'oak', 9.2, 5.2, 1], [136, -296, 'oak', 8.4, 4.8, 0], [64, -392, 'birch', 8.6, 3.2, 3], [141, -402, 'oak', 9.6, 5.4, 2], [126, -448, 'birch', 7.6, 3, 1], [82, -446, 'oak', 8, 4.6, 0]]) put(x, z, k, h, r, 3, tone(q));
  // azaleas: low round bushes, in drifts along the road and up the terraces
  for (let s = S.start - 70; s < S.finish + 50; s += 2.2) for (const side of [1, -1]) { const g = n(s / 38, side * 3 + 11); if (g < 0.16 || over(s)) continue; const p = way.at(s, side * (WIDE / 2 + pick(1.5, 2.3) + (rnd() < 0.3 ? pick(1, 3) : 0))); put(p.x, p.z, 'thorn', pick(0.85, 1.5), pick(0.75, 1.15), 0.95, g > 0.42 ? [1.0, 0.36, 0.62] : g > 0.27 ? [1.0, 0.70, 0.86] : [1.0, 1.24, 1.16]); }
  // the woods: fresh green and dark cedars, with single cherry trees flowering between them
  const many = 52000; for (let i = 0; i < many; i++) {
    const x = pick(-HALF + 8, HALF - 8), z = pick(-HALF + 8, HALF - 8), w = wood(x, z); if (w < 0.34 || offRoad(x, z) < WIDE / 2 + 4) continue; const close = offRoad(x, z) < 88, steep = Math.hypot(H(x + 6, z) - H(x - 6, z), H(x, z + 6) - H(x, z - 6)) / 12; if (steep > 1.0) continue;
    const c = n(x / 150, z / 150 + 5), pink = n(x / 95 + 20, z / 95) > 0.24 || rnd() < 0.05, cedar = c + 0.35 * ease(40, 170, H(x, z) - LAKE) > 0.20 + 0.5 * rnd(); if (!close && !pink && rnd() < 0.22) continue;
    if (cedar) put(x, z, 'conifer', pick(13, 21), pick(2.6, 3.6), close ? 4.6 : 7.5); else if (pink) put(x, z, 'oak', pick(8, 11.5), pick(4.6, 6), close ? 5.2 : 8, tone()); else put(x, z, 'sycamore', pick(10, 16), pick(4, 5.8), close ? 4.8 : 8, [pick(1.15, 1.5), pick(1.15, 1.4), pick(0.8, 1.1)]);
  }
  return T;
}

/** roads, water and trees, as main.js knows them from the map of a real ride */
/** what one hears under the wheels (ways.js): the wooden bridges */
export const ways = ({ S }) => [{ s: S.bridge - 13, to: S.bridge + 13, kind: 'boards', name: 'Wooden bridge', own: 1 }, { s: S.pier, to: S.isle, kind: 'boards', name: 'Wooden bridge', own: 1 }];

export function features(G) {
  const { way, S, L, over, lake, isle, LAKE: y } = G, roads = [], piece = (a, b, more) => { const p = []; const m = Math.max(1, Math.round((b - a) / 3)); for (let i = 0; i <= m; i++) { const q = way.at(a + (b - a) * i / m); p.push([q.x, q.y, q.z]); } roads.push({ k: 'unclassified', w: WIDE, n: '', open: 1, pace: 16, p, ...more }); };
  const cut = [0, S.bridge - 13, S.bridge + 13, S.pier, S.isle, L]; for (let i = 0; i + 1 < cut.length; i++) { const own = over((cut[i] + cut[i + 1]) / 2), a = cut[i], b = cut[i + 1], m = Math.max(1, Math.round((b - a) / 190)); for (let k = 0; k < m; k++) piece(a + (b - a) * k / m, a + (b - a) * (k + 1) / m, own ? { br: 1, _own: 1 } : {}); }
  const line = []; for (let s = 0; s <= L; s += 2) { const q = way.at(s, 1.2); line.push([q.x, q.y, q.z]); }   // (the rider keeps to the left of the middle)
  const { tower: t, path } = G.things, p = []; for (let i = 0; i <= 8; i++) { const x = lerp(path[0], path[2], i / 8), z = lerp(path[1], path[3], i / 8); p.push([x, G.H(x, z) + 0.02, z]); } roads.push({ k: 'stone', w: 2.6, n: '', p });   // the path to the tower
  const stream = []; for (let i = 4; i < G.brook.length; i += 2) stream.push([G.brook[i][0], G.by(i), G.brook[i][1]]);
  return { buildings: [], roads, rail: [], water: [{ k: 'lake', y, p: [lake, isle, G.islet] }], waterways: [{ k: 'stream', w: 3.4, p: stream }], trees: plant(G), walls: [], courses: { blossom: { name: 'Blossom Valley', len: L, side: 'left', surface: 'road', closed: false, pts: line } } };
}
