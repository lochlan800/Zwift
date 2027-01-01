// Level 1, Blossom Valley: a spring morning by a still lake, under cherry trees in full flower, below a great white mountain.
//
// The road starts in a small village, follows the shore through an avenue of cherry trees, goes round the top of the lake through a light green
// wood, over a stream, and climbs between blossom terraces to a tower that looks over everything. From there it drops to the water again and runs
// out across the lake on a long wooden bridge, straight at the mountain, to an island where the gate to the next world stands.
import { crown } from './dress.js';
import { RES, HALF, COLS, TAU, X, clamp, lerp, ease, dice, curve, profile, Way, nearest, inside, within, reader, roadbed, Room } from './lay.js';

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
  sun: { az: 68, el: 19, color: [1.0, 0.825, 0.635], power: 8.4 }, fog: 0.00010, ground: [0.40, 0.37, 0.27], desat: 0.60, grade: { sat: 1.12 },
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

const FLOWER = { petals: 5, notch: 0.16, wide: 0.86, heart: [0.50, 0.060, 0.130], stalk: [0.075, 0.050, 0.030] };
/** cherry trees of three sorts, azaleas, the first green of the woods and dark cedars */
export const trees = { kinds: {
  oak: { petals: true, bark: 4, shape: crown(0.46, 0.55), seeds: [3, 8], grow: { H: 9.0, R: 5.4, base: 0.20, trunk: 0.30, n1: 22, a0: 74, a1: 20, lift: 0.26, gnarl: 0.40, gap2: 0.42, l2: 0.50, gap3: 0.235, spray: 0.80, flat: 0.26, droop: 0.20, bare: 0.50, leader: 0.66 }, look: { col: [0.70, 0.40, 0.50], size: 0.072, n: 9, gap: 0.036, spread: 1.0, tilt: 0.7, tuft: 3, sub: 3, flower: { ...FLOWER, n: 3, cup: 0.34, leaf: [0.105, 0.075, 0.030], much: 0.035 } } },
  birch: { petals: true, bark: 4, shape: crown(0.40, 0.62), seeds: [3], grow: { H: 8.5, R: 3.6, base: 0.26, trunk: 0.22, n1: 30, a0: 58, a1: 22, lift: 0.06, gnarl: 0.30, gap2: 0.36, l2: 0.50, gap3: 0.215, spray: 0.86, flat: 0.03, droop: 1.15, bare: 0.44, leader: 0.84 }, look: { col: [0.72, 0.36, 0.47], size: 0.066, n: 10, gap: 0.034, spread: 0.72, tilt: 0.7, tuft: 2, sub: 2, flower: { ...FLOWER, n: 2, cup: 0.42, leaf: [0.090, 0.090, 0.030], much: 0.03 } } },
  ash: { petals: true, bark: 4, shape: crown(0.50, 0.48), seeds: [1], grow: { H: 8.0, R: 3.9, base: 0.22, trunk: 0.21, n1: 20, a0: 60, a1: 14, lift: 0.34, gnarl: 0.24, gap2: 0.40, l2: 0.46, gap3: 0.235, spray: 0.78, flat: 0.18, droop: 0.14, bare: 0.46, leader: 0.82 }, look: { col: [0.72, 0.56, 0.60], size: 0.070, n: 9, gap: 0.036, spread: 0.95, tilt: 0.7, tuft: 3, sub: 2, flower: { ...FLOWER, n: 3, cup: 0.30, heart: [0.45, 0.14, 0.18], leaf: [0.085, 0.120, 0.035], much: 0.05 } } },
  thorn: { petals: true, seeds: [1, 6], look: { col: [0.62, 0.22, 0.36], size: 0.105, n: 9, gap: 0.050, spread: 1.0, tilt: 0.8, tuft: 3, sub: 2, flower: { ...FLOWER, n: 2, petals: 5, wide: 0.95, cup: 0.62, notch: 0.04, heart: [0.40, 0.030, 0.090], leaf: [0.040, 0.085, 0.022], much: 0.16, long: 1.0 } } },
  sycamore: { look: { col: [0.082, 0.150, 0.026] } },
  conifer: { grow: { H: 18.0, R: 3.3 }, look: { col: [0.026, 0.056, 0.026] } },
} };

/** the land: everything main.js builds a ride from (data.js), made up */
export function land(seed = SEED) {
  const D = dice(seed), { n, pick, rnd } = D, flat = curve(ROAD, { soft: 16 }), plan = new Way(flat, () => 0);
  // ---- where things are along the road: s of the point that lies nearest to a mark of the sketch
  const find = (i) => { const [x, z] = ROAD[i]; let b = 0, m = 1e9; for (let k = 0; k < flat.length; k++) { const d = Math.hypot(flat[k][0] - x, flat[k][1] - z); if (d < m) { m = d; b = plan.s[k]; } } return b; };
  const S = { start: find(1) - 20, shore: find(3), wood: find(10) - 10, bridge: find(14) + 25, climb: find(17), top: find(21) + 10, down: find(23), pier: find(26) - 70, isle: find(31) - 46, finish: find(32) - 30 };
  const Y = LAKE, high = profile([[0, Y + 8], [S.start, Y + 7.4], [S.start + 120, Y + 5.4], [S.shore, Y + 2.3], [S.shore + 270, Y + 4.3], [S.shore + 470, Y + 2.2], [S.shore + 680, Y + 3.9], [S.shore + 880, Y + 2.2], [S.wood, Y + 3.0], [S.wood + 250, Y + 6.2], [S.bridge - 130, Y + 3.6], [S.bridge, Y + 5.0], [S.bridge + 110, Y + 3.4],
    [S.climb - 20, Y + 4.4], [S.climb + 150, Y + 11], [S.climb + 235, Y + 12.4], [S.top - 110, Y + 28], [S.top + 40, Y + 29], [S.down + 30, Y + 21], [S.pier - 40, Y + 2.1], [S.pier + 60, Y + 1.9], [S.isle, Y + 1.9], [S.finish, Y + 2.3], [plan.len, Y + 2.3]], 38);
  const way = new Way(flat, high), L = way.len;
  // ---- the lake: along the road its edge keeps a few strides away from it
  const edge = []; for (let s = S.shore + 10; s < S.climb - 110; s += 22) { const p = way.at(s, -(15 + 5.5 * n(s / 80, 3.3) + 9 * ease(0.15, 0.8, n(s / 190, 9.1)))); edge.push([p.x, p.z]); }
  const ragged = (ring, a, b) => ring.map(([x, z], i) => { const p = ring[(i + 1) % ring.length], tx = p[0] - x, tz = p[1] - z, l = Math.hypot(tx, tz) || 1, w = a * n(x / 24, z / 24) + b * n(x / 8, z / 8); return [x - tz / l * w, z + tx / l * w]; });
  const lake = ragged(curve([...edge, ...SHORE.slice(1)], { closed: true, step: 6, soft: 3 }), 2.4, 1.0), isle = ragged(curve(ISLE, { closed: true, step: 5, soft: 2 }), 1.6, 0.8);
  const wet = inside(lake); inside(isle, wet, 0); const nl = nearest(lake, 420, true), ni = nearest(isle, 160, true), far = (k) => Math.min(nl.D[k], ni.D[k]), road = nearest(flat, 420);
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
  for (let j = 0, k = 0; j < COLS; j++) for (let i = 0; i < COLS; i++, k++) { const x = X(i), z = X(j), d = far(k); h[k] = wet[k] ? LAKE - 0.5 - Math.min(7, d * 0.16) : ni.D[k] < 90 && within(isle, x, z) ? LAKE + 0.4 + 2.0 * ease(0, 22, ni.D[k]) : hills(x, z, d, k); }
  // the stream in its bed, and the pool below the fall
  for (let k = 0; k < h.length; k++) { const d = bn.D[k]; if (d < 50 && !wet[k] && bn.I[k] > 1) { const y = by(bn.I[k]) - 0.5; h[k] = lerp(h[k], Math.min(h[k], y + Math.max(0, d - 2.4) * 0.30), ease(50, 22, d)); } }
  // terraces on the hill that the road climbs: steps of two metres, each with its row of trees
  for (let k = 0; k < h.length; k++) { const s = road.I[k] < 0 ? -1 : way.s[road.I[k]], d = road.D[k]; if (s < S.climb - 30 || s > S.down + 40 || d > 150 || d < 7 || wet[k]) continue; const t = ease(7, 16, d) * ease(150, 105, d) * ease(S.climb - 30, S.climb + 60, s) * ease(S.down + 40, S.down - 40, s), v = h[k] / 2.6, f = Math.floor(v), u = v - f; h[k] = lerp(h[k], (f + 0.16 * u + 0.84 * ease(0.62, 0.95, u)) * 2.6, t * 0.85); }
  // the road lies in it; on the two bridges it stands over it
  const over = (s) => (s > S.pier && s < S.isle) || Math.abs(s - S.bridge) < 13; roadbed(h, way, { flat: 7.0, slope: 0.40, reach: 90, drop: 0.14, free: over });
  for (let k = 0; k < h.length; k++) if (wet[k]) h[k] = Math.min(h[k], LAKE - 0.45 - Math.min(7, far(k) * 0.16));   // (the lake keeps its water where the road comes near)
  // a level place for the village
  const H = reader(h), cell = (x, z) => clamp(Math.round((z + HALF) / RES), 0, COLS - 1) * COLS + clamp(Math.round((x + HALF) / RES), 0, COLS - 1), offRoad = (x, z) => road.D[cell(x, z)], alongRoad = (x, z) => { const i = road.I[cell(x, z)]; return i < 0 ? -1 : way.s[i]; }, water = (x, z) => wet[cell(x, z)] === 1, shore = (x, z) => far(cell(x, z));

  // ---- what grows where. 0 long grass and flowers, 2 wood, 6 mown, 7 rough
  const wood = (x, z) => { const k = cell(x, z), q = Math.hypot(x - 30, z + 60), s = alongRoad(x, z), low = s > S.wood - 30 && s < S.bridge - 70; return Math.max(ease(640, 1060, q) * 1.5 - 0.35, x < -310 && z < -480 && shore(x, z) < 340 ? 0.5 : 0, z < -660 && Math.abs(x) < 270 ? 0.42 : 0) + 0.75 * D.fbm(x / 210 + 7, z / 210, 3) - 0.55 * ease(70, 14, road.D[k]) * (low ? 0.45 : 1) - 1.1 * ease(95, 30, bn.D[k]) - 1.2 * ease(70, 20, Math.abs(z - FALL.z - 30)) * ease(170, 90, Math.abs(x - FALL.x)); };
  for (let j = 0, k = 0; j < COLS; j++) for (let i = 0; i < COLS; i++, k++) {
    const x = X(i), z = X(j), g = i > 0 && i < COLS - 1 ? (h[k + 1] - h[k - 1]) / 8 : 0, f = j > 0 && j < COLS - 1 ? (h[k + COLS] - h[k - COLS]) / 8 : 0, steep = Math.hypot(g, f);
    lc[k] = wet[k] ? 4 : steep > 1.1 ? 7 : wood(x, z) > 0.34 ? 2 : road.D[k] < 9 || ni.D[k] < 90 && within(isle, x, z) ? 6 : 0;
  }
  const names = { start: 'Blossom Valley', shore: 'the lake road', wood: 'the green wood', climb: 'the blossom terraces', top: 'the tower', pier: 'the long bridge' };
  return { seed, D, way, S, L, h, lc, H, lake, isle, brook, by, wet, far: shore, water, offRoad, alongRoad, wood, over, road, FALL, names, LAKE, WIDE };
}

// ---------------------------------------------------------------- trees
// kinds (dress.js): cherry (oak, two of them), weeping cherry (birch), young cherry (ash), fresh green (sycamore), cedar (conifer), azalea (thorn)
const PINK = [[1.0, 0.98, 1.0], [1.04, 0.86, 0.93], [1.0, 1.18, 1.14], [1.02, 0.74, 0.86], [1.0, 1.06, 1.06]];   // from rose to nearly white
export function plant(G) {
  const { D, way, S, H, offRoad, alongRoad, water, far, wood, over } = G, { rnd, pick, one, n } = D, T = [], room = new Room(10), tone = (q) => { const c = PINK[q ?? Math.floor(rnd() * PINK.length)], k = pick(0.92, 1.06); return [c[0] * k, c[1] * k, c[2] * k]; };
  const put = (x, z, kind, h, r, apart, tint) => { if (Math.abs(x) > HALF - 8 || Math.abs(z) > HALF - 8 || water(x, z) || far(x, z) < 1.6 || !room.put(x, z, apart, r * 0.35)) return false; T.push([x, H(x, z), z, h, r, false, kind, tint || null]); return true; };
  // the avenue: on the side of the lake with gaps, so that the water shows between the trunks
  for (const side of [1, -1]) for (let s = S.start - 74; s < S.bridge - 40; s += pick(8.6, 11.5)) {
    const shore = side < 0, inWood = s > S.wood + 30, tunnel = (s > S.start + 130 && s < S.start + 430) || (s > S.shore + 620 && s < S.shore + 900), gap = n(s / 74, side * 5 + 2); if (!tunnel && (shore ? gap > -0.02 : gap > 0.32)) continue; if (inWood && rnd() < 0.55) continue; if (Math.abs(s - S.start) < 13) continue;
    const p = way.at(s, side * (WIDE / 2 + pick(2.5, 3.3) + (tunnel ? 0 : 0.8))), weep = shore && !tunnel && rnd() < 0.34; put(p.x, p.z, weep ? 'birch' : 'oak', weep ? pick(7.5, 9) : pick(8.4, 10.6), weep ? 3.2 : pick(4.7, 5.8), 4.2, tone(tunnel ? one([0, 1, 1, 4]) : undefined));
  }
  // the terraces: rows of cherry trees along the hillside, each row its own colour, azaleas between them
  for (const side of [1, -1]) for (let row = 0; row < 7; row++) { const off = WIDE / 2 + 3.6 + row * 10.5, q = row % PINK.length; for (let s = S.climb - 20; s < S.down + 60; s += pick(8.4, 10.4)) { if (rnd() < 0.10 + row * 0.03) continue; const p = way.at(s + row * 3.3, side * (off + 1.3 * n(s / 30, row))); if (offRoad(p.x, p.z) < WIDE / 2 + 3 || Math.abs(alongRoad(p.x, p.z) - s) > 60) continue; put(p.x, p.z, 'oak', pick(6.2, 8.4), pick(3.6, 4.6), 5.4, tone(q)); } }
  // groves in the meadows round the lake, and on the island
  for (let i = 0; i < 2600; i++) { const a = rnd() * TAU, r = 300 + 900 * Math.sqrt(rnd()), x = 30 + Math.cos(a) * r, z = -60 + Math.sin(a) * r, d = far(x, z), g = n(x / 110 + 4, z / 110); if (offRoad(x, z) < WIDE / 2 + 4 || wood(x, z) > 0.34 || g < 0.14 && d > 22 || d < 3.5) continue; const weep = d < 9 && rnd() < 0.6; put(x, z, weep ? 'birch' : rnd() < 0.8 ? 'oak' : 'ash', weep ? pick(6.5, 9) : pick(7, 10.5), weep ? 3 : pick(3.8, 5.6), 5.6, tone()); }
  for (const [x, z, k, h, r, q] of [[78, -262, 'oak', 9.2, 5.2, 1], [136, -296, 'oak', 8.4, 4.8, 0], [64, -392, 'birch', 8.6, 3.2, 3], [141, -402, 'oak', 9.6, 5.4, 2], [126, -448, 'birch', 7.6, 3, 1], [82, -446, 'oak', 8, 4.6, 0]]) put(x, z, k, h, r, 3, tone(q));
  // azaleas: low round bushes, in drifts along the road and up the terraces
  for (let s = S.start - 70; s < S.pier - 30; s += 2.2) for (const side of [1, -1]) { const g = n(s / 38, side * 3 + 11); if (g < 0.16 || over(s)) continue; const p = way.at(s, side * (WIDE / 2 + pick(1.5, 2.3) + (rnd() < 0.3 ? pick(1, 3) : 0))); put(p.x, p.z, 'thorn', pick(0.85, 1.5), pick(0.75, 1.15), 0.95, g > 0.42 ? [1.0, 0.36, 0.62] : g > 0.27 ? [1.0, 0.70, 0.86] : [1.0, 1.24, 1.16]); }
  // the woods: fresh green and dark cedars, with single cherry trees flowering between them
  const many = 52000; for (let i = 0; i < many; i++) {
    const x = pick(-HALF + 8, HALF - 8), z = pick(-HALF + 8, HALF - 8), w = wood(x, z); if (w < 0.34 || offRoad(x, z) < WIDE / 2 + 4) continue; const close = offRoad(x, z) < 88, steep = Math.hypot(H(x + 6, z) - H(x - 6, z), H(x, z + 6) - H(x, z - 6)) / 12; if (steep > 1.0) continue;
    const c = n(x / 150, z / 150 + 5), pink = n(x / 95 + 20, z / 95) > 0.24 || rnd() < 0.05, cedar = c + 0.35 * ease(40, 170, H(x, z) - LAKE) > 0.20 + 0.5 * rnd(); if (!close && !pink && rnd() < 0.22) continue;
    if (cedar) put(x, z, 'conifer', pick(13, 21), pick(2.6, 3.6), close ? 4.6 : 7.5); else if (pink) put(x, z, 'oak', pick(8, 11.5), pick(4.6, 6), close ? 5.2 : 8, tone()); else put(x, z, 'sycamore', pick(10, 16), pick(4, 5.8), close ? 4.8 : 8, [pick(1.15, 1.5), pick(1.15, 1.4), pick(0.8, 1.1)]);
  }
  return T;
}

/** roads, water and trees, as main.js knows them from the map of a real ride */
export function features(G) {
  const { way, S, L, over, lake, isle, LAKE: y } = G, roads = [], piece = (a, b, more) => { const p = []; const m = Math.max(1, Math.round((b - a) / 3)); for (let i = 0; i <= m; i++) { const q = way.at(a + (b - a) * i / m); p.push([q.x, q.y, q.z]); } roads.push({ k: 'unclassified', w: WIDE, n: '', open: 1, pace: 16, p, ...more }); };
  const cut = [0, S.bridge - 13, S.bridge + 13, S.pier, S.isle, L]; for (let i = 0; i + 1 < cut.length; i++) { const own = over((cut[i] + cut[i + 1]) / 2), a = cut[i], b = cut[i + 1], m = Math.max(1, Math.round((b - a) / 190)); for (let k = 0; k < m; k++) piece(a + (b - a) * k / m, a + (b - a) * (k + 1) / m, own ? { br: 1, _own: 1 } : {}); }
  const line = []; for (let s = 0; s <= L; s += 2) { const q = way.at(s, 1.2); line.push([q.x, q.y, q.z]); }   // (the rider keeps to the left of the middle)
  return { buildings: [], roads, rail: [], water: [{ k: 'lake', y, p: [lake, isle] }], waterways: [], trees: plant(G), walls: [], courses: { blossom: { name: 'Blossom Valley', len: L, side: 'left', surface: 'road', closed: false, pts: line } } };
}
