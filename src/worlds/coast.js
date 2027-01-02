// Level 3, Turquoise Coast: a bright morning by a warm sea.
//
// The whole ride goes round one bay, and where it ends can be seen from the start: the island in the middle of the water, with the gate on top of it. In along the harbour
// wall, with the old town and all its colours in front of you and once more in the water, through the town (harbour.js), along the rocks, past a beach that is just being opened, up the cliffs, over a viaduct to the lighthouse, down on the outer side, back through a narrow
// channel underneath the same viaduct, and then there is only water in front of you. The road goes down into it: a tube of glass leads to the island over the bed of the
// sea, past a sunken temple, over a canyon that nobody has seen the bottom of, and up again through a garden of corals (tube.js, under.js).
import { crown } from './dress.js';
import { RES, HALF, COLS, TAU, X, clamp, lerp, ease, dice, curve, profile, Way, nearest, inside, reader, level, Room, beside, least } from './lay.js';
import { ARC, LEN, TUBE, dip, inTube } from './tube.js';
import { seaAir } from './under.js';
import { HARBOUR, CASTLE, CHURCH, CUBES, KINDS, harbourLand, townPlan, basin, whiteHill, whitePlan } from './harbour.js';
import { SHEDS, DEEP, rowOfSheds } from './boathouse.js';
export { build } from './coast-things.js';
export { story } from './coast-story.js';

export const SEA = 0, WIDE = 6.4, SEED = 20270103;
const onArc = (a) => [ARC.x + ARC.r * Math.sin(a), ARC.z + ARC.r * Math.cos(a)];
export const ROAD = [...HARBOUR,                                                                                                                         // 0: the harbour
  [870, -112], [758, -178], [640, -230], [510, -256], [380, -262], [250, -280],                                                                     // 4: along the rocks
  [118, -314], [-20, -334], [-160, -342], [-300, -338], [-430, -312],                                                                              // 10: the beach
  [-540, -254], [-612, -166], [-648, -60], [-664, 50], [-671, 160],                                                                                // 15: round the corner and up
  [-680, 275], [-690, 385], [-668, 492], [-632, 592], [-634, 700], [-698, 794], [-806, 838],                                                       // 20: over the viaduct and up to the lighthouse
  [-912, 812], [-984, 730], [-1012, 624], [-996, 512], [-1002, 402], [-1016, 316],                                                                 // 27: down on the outer side
  [-978, 254], [-880, 240], [-760, 240], [-650, 240], [-562, 241],                                                                                 // 33: through the channel
  ...Array.from({ length: 13 }, (_, i) => onArc(-ARC.a + 2 * ARC.a * i / 12)),                                                                      // 38: under the sea
  [336, 226], [404, 202], [480, 176]];                                                                                                             // 51: the island
const ISLE = [410, 198, 116], MORE = HARBOUR.length - 4;   // (the numbers on the right are those of the first road here, which had four points in the harbour)

/** a bright morning: the sun in the south-east, over the open sea; nothing but blue and white */
export const posts = false;   // no posts of an English lane along the outside of the bends
export const tall = true;   // (the old bridge stands high over its gully)
export const mood = {
  sun: { az: 139, el: 36, color: [1.0, 0.925, 0.80], power: 9.6 }, fog: 0.00007, ground: [0.50, 0.46, 0.36], desat: 0.55, grade: { sat: 1.14 }, edge: 2.2,
  sky: { top: [0.040, 0.170, 0.640], rise: [0.50, 0.62, 0.70], fall: [0.090, 0.150, 0.300], halo: 0.55, glow: [1, 0.92, 0.76], near: 0.42, wide: 0.10, low: [0.95, 1.02, 1.05], lowK: 0.45, lowH: 0.10, far: [0.52, 0.74, 0.98], farK: 0.35, farH: 0.12 },
  clouds: { shade: [0.70, 0.79, 0.96], lit: [1.08, 1.05, 1.00], gold: [1.10, 1.00, 0.86] },
  weather: { haze: 0.10, fogMul: 1.0, wind: 0.55, shade: 0.34, sunMul: 1.14 },
};

/** round about: pale mountains behind the town, nothing but sea in the south, and a few blue islands out there */
export const range = {
  reach: 15600, top: 1700, focus: [[0.2, 0.9, 0.8], [3.3, 0.9, 0.6]], cut: { wide: 1900, deep: 0.085, sharp: 0.66, start: 620 }, air: { see: 12500, high: 900, from: 20, tint: [0.66, 0.84, 1.10] },
  shape: /* glsl */`
vec2 rangeShape(vec2 p) {   // how high, and how deep the water has cut into it
  float d = length(p), e = p.x / d, s = p.y / d; vec2 w = p + 900.0 * vec2(fbm(p / 2600.0, 3) - 0.5, fbm(p / 2600.0 + 31.0, 3) - 0.5);
  float shore = (p.x > 0.0 ? 120.0 + 0.16 * (p.x - 1900.0) : -350.0 - 0.10 * (p.x + 1900.0)) + 900.0 * (fbm(vec2(p.x / 2300.0, 3.0), 3) - 0.5) * smoothstep(1900.0, 3400.0, abs(p.x)), in_ = shore - p.y;   // the coast goes on to both sides
  float r = ridged(w / 4600.0 + 5.3, 4), land = smoothstep(0.0, 260.0, in_) * 26.0 + smoothstep(0.0, 2600.0, in_) * (110.0 + 190.0 * fbm(w / 1400.0 + 9.0, 4)) + smoothstep(900.0, 5600.0, in_) * 1250.0 * r * (0.55 + 0.45 * smoothstep(-1.0, 0.4, s * -1.0 + 0.3 * e));
  float h = mix(-70.0, land, smoothstep(-60.0, 60.0, in_));
  float isles = -70.0; isles = max(isles, -70.0 + cone(p, vec2(-3900.0, 6900.0), 560.0, 620.0, 60.0)); isles = max(isles, -70.0 + hump(p, vec2(-5200.0, 8300.0), 430.0, 1150.0)); isles = max(isles, -70.0 + hump(p, vec2(2300.0, 9800.0), 620.0, 1300.0)); isles = max(isles, -70.0 + hump(p, vec2(3900.0, 9000.0), 360.0, 900.0)); isles = max(isles, -70.0 + hump(p, vec2(-900.0, 11800.0), 520.0, 1500.0)); isles = max(isles, -70.0 + hump(p, vec2(5600.0, 4300.0), 330.0, 760.0));
  isles += smoothstep(-60.0, 60.0, isles) * 150.0 * (ridged(p / 900.0 + 2.0, 4) - 0.35); return vec2(max(h, isles), mix(0.5, 1.0, smoothstep(0.0, 1500.0, in_)));
}`,
  look: /* glsl */`
vec3 rangeLook(vec3 p, float far, float gully, float open, inout vec3 n, inout float soft) {
  float n1 = fbm(p.xz / 1500.0, 4), n2 = fbm(p.xz / 260.0, 3), steep = 1.0 - n.y, y = p.y, fine = 1.0 - smoothstep(4200.0, 8500.0, far); vec2 tilt; float who = crowns(p.xz / 11.0, tilt);
  vec3 alb = mix(vec3(0.330, 0.300, 0.255), vec3(0.560, 0.525, 0.465), noise(vec2(y / 26.0 + n2 * 3.0, n1 * 7.0)));                                                          // pale limestone in layers
  vec3 heath = mix(vec3(0.190, 0.185, 0.090), vec3(0.085, 0.115, 0.046), smoothstep(0.35, 0.65, n2)); alb = mix(alb, heath, smoothstep(0.58, 0.34, steep) * smoothstep(1100.0, 700.0, y + (n1 - 0.5) * 300.0) * 0.9);
  float wood = smoothstep(0.40, 0.56, n1 * 0.6 + n2 * 0.4 + (who - 0.5) * 0.10 - 0.16 * smoothstep(420.0, 900.0, y)) * smoothstep(0.58, 0.40, steep) * smoothstep(8.0, 30.0, y); vec3 leaf = mix(vec3(0.028, 0.050, 0.022), vec3(0.066, 0.094, 0.030), who);
  alb = mix(alb, leaf, wood); n = normalize(n + vec3(tilt.x, 0.0, tilt.y) * 0.50 * wood * fine); soft = wood * 0.5;
  alb = mix(vec3(0.52, 0.48, 0.40), alb, smoothstep(2.0, 16.0, y)); return alb;                                                                                              // a pale edge along the water
}`,
};

// ---------------------------------------------------------------- the land
/** everything main.js builds a ride from (data.js), made up */
export function land(seed = SEED) {
  const D = dice(seed), { n } = D, flat = curve(ROAD, { soft: 10 }); for (const p of flat) { const [u] = inTube(p[0], 0, p[1]), q = Math.hypot(p[0] - ARC.x, p[1] - ARC.z), k = Math.abs(q - ARC.r) < 6 ? ease(-14, 2, u) * ease(LEN + 14, LEN - 2, u) : 0; if (k) { const g = 1 + k * (ARC.r / q - 1); p[0] = ARC.x + (p[0] - ARC.x) * g; p[1] = ARC.z + (p[1] - ARC.z) * g; } }   // (under the sea it lies exactly on the circle)
  const plan = new Way(flat, () => 0);
  const find = (i) => { const [x, z] = ROAD[i + MORE]; let b = 0, m = 1e9; for (let k = 0; k < flat.length; k++) { const d = Math.hypot(flat[k][0] - x, flat[k][1] - z); if (d < m) { m = d; b = plan.s[k]; } } return b; }, first = (from, ok) => { let k = flat.length - 1; for (let i = 0; i < flat.length; i++) if (plan.s[i] >= from && ok(flat[i])) { k = i; break; } return plan.s[k]; };
  const S = { start: 76, quay: find(4) - 83.9775, rocks: find(4) + 30, head: find(8), beach: find(10) - 24, prom: find(14) + 34, climb: find(15) - 34 };
  S.via0 = first(find(18), (p) => p[1] > 168); S.via1 = first(S.via0, (p) => p[1] > 270); S.top = find(26) - 30; S.down = S.top + 70; S.arch = find(29) + 40; S.mouth = find(33) - 20; S.under = first(S.mouth, (p) => p[0] > -677); S.slip = find(37) - 24; S.arc0 = find(38); S.arc1 = find(50);
  const L0 = plan.len; S.finish = find(52) + 2; S.ring = S.finish + 8; S.dive = S.arc0 + TUBE.u0; S.land = S.arc0 + TUBE.u1;   // where the glass begins, and where it ends
  const dry = profile([[0, 3.6], [S.start + 60, 2.9], [S.quay - 90, 2.8], [S.quay, 3.6], [S.rocks + 10, 5.4], [S.rocks + 110, 9.4], [S.rocks + 220, 14.4], [S.rocks + 330, 21.6], [S.head - 80, 27.3], [S.head, 28.6], [S.head + 46, 28.2], [S.head + 110, 22.4], [S.beach - 60, 14.8], [S.beach + 20, 6.8], [S.beach + 96, 3.5], [S.prom - 60, 3.5], [S.prom, 4.2],
    [S.climb, 5.8], [S.climb + 100, 11.8], [S.climb + 210, 18.9], [S.climb + 330, 25.2], [S.via0 - 70, 28.4], [S.via0 - 10, 28.9], [S.via1, 28.2], [S.via1 + 90, 32.6], [S.via1 + 170, 38.6], [S.via1 + 290, 47.8], [S.via1 + 390, 52.6], [S.via1 + 480, 57.8], [S.via1 + 570, 64.2], [S.top, 66.6], [S.top + 50, 66.6],
    [S.down + 40, 62.2], [S.down + 140, 51.6], [S.down + 260, 38.6], [S.down + 370, 26.6], [S.down + 470, 15.8], [S.down + 560, 8.6], [S.mouth - 20, 4.4], [S.mouth + 30, 3.0], [S.under, 2.6], [S.slip, dip(0)], [S.arc1 + 14, dip(0)], [S.arc1 + 60, dip(0) + 3.3], [S.finish - 40, 10.6], [S.finish - 6, 13.9], [S.finish + 8, 14.2], [L0, 14.3]], 34), high = (s) => (s > S.arc0 && s < S.arc1 ? dip((s - S.arc0) * LEN / (S.arc1 - S.arc0)) : dry(s));
  const way = new Way(flat, high), L = way.len;
  const cell = (x, z) => clamp(Math.round((z + HALF) / RES), 0, COLS - 1) * COLS + clamp(Math.round((x + HALF) / RES), 0, COLS - 1), road = nearest(flat, 420), offRoad = (x, z) => road.D[cell(x, z)], alongRoad = (x, z) => { const i = road.I[cell(x, z)]; return i < 0 ? -1 : way.s[i]; };
  const part = (a, b) => { const P = [], I = []; flat.forEach((p, i) => { if (way.s[i] >= a && way.s[i] <= b) { P.push(p); I.push(i); } }); return { P, I }; }, hb = harbourLand({ way, S }), over = (s) => s > S.via0 && s < S.via1 || s < S.foot,   // (the harbour wall stands in the water, the old bridge over a gully)
     sunk = (s) => s > S.dive && s < S.land;

  // ---- where the land ends. Its edge follows the road, which has the sea on its left all the way, and right below it
  S.wall0 = S.beach + 318; S.wall1 = S.prom + 40;   // (between these two a wall stands in the water: the promenade)
  const off = profile([[0, 9], [S.quay, 9], [S.quay + 30, 9.4], [S.rocks + 60, 9.6], [S.rocks + 200, 10], [S.rocks + 330, 11], [S.head - 80, 14], [S.head - 10, 27], [S.head + 50, 28], [S.head + 110, 17], [S.beach - 30, 20], [S.beach + 34, 37], [S.wall0 - 74, 37], [S.wall0 - 4, 9], [S.wall1, 9], [S.wall1 + 30, 9.8], [S.via0 - 90, 11], [S.via0 - 40, 14], [S.via0, 20]], 20), edge = (s, o) => { const p = way.at(s, o); return [p.x, p.z]; };
  const rough = (q, r, v) => q + r * (v < 0 ? v * clamp((q - 9.2) / 9, 0, 1) : v * 0.8);   // (where the road runs close to the edge, rocks stand out into the sea, but nothing is bitten out of the land)
  const main = hb.edge.slice(); for (let s = S.foot + 9; s < S.via0 - 24; s += 8) { const r = ease(S.quay, S.quay + 40, s) * (1 - ease(S.beach - 10, S.beach + 40, s) * ease(S.wall1 + 34, S.wall1, s)); main.push(edge(s, rough(off(s), r, 4.2 * n(s / 34, 7.7) + 1.8 * n(s / 12, 3.1)))); } const mainN = main.length;
  main.push([-630, 166], [-598, 178], [-572, 186], [-584, 197], [-640, 198], [-700, 196], [-790, 198], [-880, 195], [-960, 186], [-1020, 160], [-1080, 100], [-1130, 14], [-1210, -96], [-1330, -196], [-1500, -276], [-1700, -326], [-1990, -350]);
  const rock = [[-520, 249], [-534, 262], [-556, 286], [-590, 308], [-626, 336]], lo = profile([[S.via1, 20], [S.via1 + 60, 13], [S.via1 + 200, 12], [S.top - 130, 14], [S.top - 46, 38], [S.top + 40, 40], [S.down + 24, 33], [S.down + 110, 15], [S.mouth - 90, 14], [S.mouth - 10, 11.5], [S.mouth + 24, 9.2], [S.slip - 18, 9.2], [S.slip + 22, 6.2], [S.slip + 60, 6.2]], 20); for (let s = S.via1 + 74; s < S.slip + 24; s += 8) { const r = ease(S.mouth, S.mouth - 60, s) * (1 - 0.48 * ease(S.down + 24, S.down + 110, s)); const v = 4.6 * n(s / 32, 2.7) + 2.0 * n(s / 11, 9.1); rock.push(edge(s, s < S.top ? rough(lo(s), r, v) : lo(s) + r * v)); }
  const isle = Array.from({ length: 64 }, (_, i) => { const a = i / 64 * TAU, r = ISLE[2] * (1 + 0.12 * n(Math.sin(a) * 1.4 + 5, Math.cos(a) * 1.4) + 0.05 * n(Math.sin(a) * 4, Math.cos(a) * 4 + 3)); return [ISLE[0] + Math.sin(a) * r, ISLE[1] + Math.cos(a) * r]; });
  const soft = (P, closed) => curve(P, { step: 4, soft: 2, closed }), cm = soft(main, false), cr = soft(rock, true), ci = soft(isle, true), mask = inside([...cm, [-1990, -1990], [1990, -1990]]); inside(cr, mask, 2); inside(ci, mask, 3);
  const dm = nearest(cm, 1000), dr = nearest(cr, 420, true), di = nearest(ci, 420, true), islets = [[118, 640, 44, 15], [720, 430, 58, 21], [668, 486, 22, 7], [-300, 742, 26, 9], [176, 700, 18, 5]];
  // how sandy a piece of the coast is (1 a beach, 0 rock), and where a wall of stone stands in the water
  const alongCoast = new Float32Array(cm.length), sandy = new Float32Array(cm.length); { let j = 0; for (let i = 0; i < cm.length; i++) { const k = road.I[cell(clamp(cm[i][0], -HALF, HALF), clamp(cm[i][1], -HALF, HALF))]; j = k < 0 ? j : way.s[k]; const s = i / cm.length < mainN / main.length ? j : 1e4; alongCoast[i] = s; sandy[i] = ease(S.beach - 30, S.beach + 40, s) * ease(S.wall0 + 4, S.wall0 - 30, s); } }
  const upper = part(S.via1 - 30, S.down + 20), lower = part(S.down - 20, S.slip + 30), before = part(0, S.via0 + 2), up = nearest(upper.P, 420), low = nearest(lower.P, 420), bed0 = nearest(before.P, 320), sea = part(S.slip - 20, L), bed1 = nearest(sea.P, 200);

  const leftOf = (i, x, z) => { const a = flat[Math.max(0, i - 1)], b = flat[Math.min(flat.length - 1, i + 1)]; return (x - flat[i][0]) * (b[1] - a[1]) - (z - flat[i][1]) * (b[0] - a[0]) > 0; };   // (of point i of the road)
  // the lagoon: from the beach to where the road begins to climb there is water on its other side as well. Metres inside it (below nought: outside)
  const G0 = S.beach + 26, G1 = S.prom - 22, banksOf = [[S.beach + 128, 66, 11], [S.beach + 300, 54, 13], [S.beach + 452, 72, 10], [S.beach + 236, 108, 12]].map(([s, o, r]) => { const p = way.at(s, -o); return [p.x, p.z, r]; });
  const by = beside(way, G0 - 110, S.via0 + 30), lagoon = (x, z) => { if (x < -700 || x > 260 || z > -240 || z < -640) return -1e3; const { s, o } = by(x, z), g = -o; if (o > 0 || s < G0 - 90 || s > G1 + 90) return -1e3; return least(least(g - 15.5 - 2.2 * n(s / 17, 8.8), 124 + 40 * n(s / 90, 5.1) + 12 * n(s / 31, 2.2) - g, 20), least((s - G0) * 0.9 + 15 * n(g / 31, 3.3) * ease(14, 50, g), (G1 - s) * 0.9 + 15 * n(g / 29, 6.1) * ease(14, 50, g), 20), 34); }, lag = new Float32Array(COLS * COLS).fill(-1e3);
  const walled = (k, x, z) => { const i = bed0.I[k]; if (i < 0 || bed0.D[k] > 20 || x > 0) return false; const { s, o } = by(x, z); return s > S.wall0 && s < S.wall1 && o > 0; };
  const moored = (k, x, z) => { const i = low.I[k]; if (i < 0 || low.D[k] > 14) return false; const s = way.s[lower.I[i]]; return s > S.mouth + 26 && s < S.slip - 26 && leftOf(lower.I[i], x, z); };   // (the fishermen's quay in the channel)
  const rise = (x, z) => { if (x > -400 || x < -1040 || z < -720 || z > 230) return 0; const { s, o } = by(x, z); return o < 0 ? whiteHill(S, s, -o) : 0; };

  // ---- heights
  const mean = (part, every) => { const marks = part.I.filter((_, i) => i % every === 0).map((i) => way.pts[i]); return (x, z) => { let v = 0, w = 0; for (const p of marks) { const g = 1 / ((x - p[0]) ** 2 + (z - p[2]) ** 2 + 60) ** 2; v += g * p[1]; w += g; } return v / w; }; }, among = mean(upper, 12), around = mean(before, 14);   // (the ground between the road up and the road round the lighthouse: as high as what lies round about, without a step where one is as near as the other)
  const h = new Float32Array(COLS * COLS), lc = new Uint8Array(COLS * COLS), yOf = (q, I, k) => way.pts[I[q.I[k]]][1], cliff = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - (1 - t) ** 2.1), TOWN = [1010, -250];
  for (let j = 0, k = 0; j < COLS; j++) for (let i = 0; i < COLS; i++, k++) {
    const x = X(i), z = X(j), m = mask[k], fine = 1.3 * n(x / 46, z / 46) + 0.5 * n(x / 17, z / 17); let y;
    if (m === 1) {
      const c = dm.D[k], s = alongCoast[dm.I[k]] ?? 1e4, b = sandy[dm.I[k]] || 0, hills = ease(70, 1000, c) * (36 + 165 * D.ridge(x / 760 + 3.1, z / 760 + 8.7, 4) * ease(-200, -1500, z)) + ease(40, 420, c) * 26 * (0.5 + D.fbm(x / 300, z / 300, 3)), town = hb.hill(k, x, z, 3 * D.fbm(x / 130, z / 130, 3));
      let t = 4.5 + hills + town + fine * ease(6, 60, c); if (bed0.I[k] >= 0) { const g = bed0.D[k]; t = lerp(t, lerp(yOf(bed0, before.I, k), g > 12 ? around(x, z) : 0, ease(12, 90, g)) + fine * ease(8, 40, g) * 0.8 + town + hills * ease(30, 320, g), ease(300, 20, g)); t += rise(x, z); } { const e = Math.hypot(x - CASTLE.x, z - CASTLE.z) + 3 * n(x / 11, z / 11); if (e < CASTLE.r + 18) t = Math.max(t, lerp(CASTLE.top, t, ease(CASTLE.r - 5, CASTLE.r + 18, e))); }
      const w = clamp(t * 0.52, 3.2, 26), wall = cliff(c / w) * t - 1.6 * (1 - cliff(c / 3)); y = lerp(wall, Math.min(t, -0.15 + c * 0.076 + 0.25 * n(x / 21, z / 21) * ease(4, 20, c)), b * ease(190, 90, c)); if (hb.flat(k, x, z)) y = c < 2.2 ? -3.2 : yOf(bed0, before.I, k) - 0.14;   // (the quays: their walls stand where the land ends, and the stones on top reach as far as the land is level)
      if (walled(k, x, z)) y = c < 2.2 ? -3.2 : yOf(bed0, before.I, k) - 0.14;
      const e = lag[k] = lagoon(x, z); if (e > -60) { y = e > 0 ? Math.max(-2.7, -0.15 - 0.075 * e) + 0.55 * n(x / 31, z / 31) * ease(6, 22, e) + 0.20 * n(x / 9, z / 9) * ease(4, 14, e) : lerp(Math.min(y, -0.15 + 0.085 * -e), y, ease(-7, -46, e)); for (const [ax, az, r] of banksOf) { const q = Math.hypot(x - ax, z - az) + 1.6 * n(x / 9, z / 9 + 4); if (q < r * 2.6) y = Math.max(y, 1.35 * ease(r, r * 0.45, q) - 0.15 - 0.16 * Math.max(0, q - r)); } }
    } else if (m === 2) {
      const c = dr.D[k]; let w = 0, t = (up.I[k] >= 0 ? lerp(yOf(up, upper.I, k), among(x, z), ease(10, 46, up.D[k])) + 2.5 * ease(24, 70, up.D[k]) + 5 * n(x / 60, z / 60) * ease(14, 60, up.D[k]) + (leftOf(upper.I[up.I[k]], x, z) ? 0 : 8 * ease(18, 56, up.D[k]) * ease(118, 74, up.D[k]) * ease(S.via1 + 70, S.via1 + 190, way.s[upper.I[up.I[k]]]) * ease(S.top - 50, S.top - 170, way.s[upper.I[up.I[k]]])) : 30); t = lerp(7, t, ease(-556, -636, x) + ease(330, 300, z) * 0); if (low.I[k] >= 0) t = Math.min(t, yOf(low, lower.I, k) + Math.max(0, low.D[k] - 5.2) * 1.75 + fine * ease(7, 20, low.D[k]));
      if (low.I[k] >= 0) { const i = lower.I[low.I[k]], a = flat[Math.max(0, i - 1)], b = flat[Math.min(flat.length - 1, i + 1)], left = (x - flat[i][0]) * (b[1] - a[1]) - (z - flat[i][1]) * (b[0] - a[0]); if (left > 0) { w = ease(S.down + 10, S.down + 110, way.s[i]); t = lerp(t, Math.min(t, way.pts[i][1] + 0.3 + 0.25 * fine), w); } }   // (nothing between that road and the sea is higher than the road)
      y = cliff(c / lerp(clamp(t * 0.52, 3.0, 27), clamp(t * 0.24, 2.6, 8), w)) * t - 1.6 * (1 - cliff(c / 3)); if (moored(k, x, z)) y = c < 2.2 ? -3.2 : yOf(low, lower.I, k) - 0.14;
    } else if (m === 3) { const c = di.D[k]; y = -0.15 + 15.6 * ease(0, 66, c) ** 0.9 * (0.75 + 0.25 * ease(0, 20, c)) + fine * 0.5 * ease(20, 50, c); if (bed1.I[k] >= 0 && way.s[sea.I[bed1.I[k]]] > S.land + 20) y = lerp(y, Math.min(y, way.pts[sea.I[bed1.I[k]]][1] + 0.2 + 0.05 * bed1.D[k]), ease(58, 24, bed1.D[k])); } else {
      // the bed of the sea: gentle before a beach, steep under the cliffs, sand in long low banks
      const a = dm.D[k], b = sandy[dm.I[k]] || 0, e = dr.D[k], f = di.D[k], deep = -19 - 7 * D.fbm(x / 380 + 4, z / 380, 3) - 2.2 * n(x / 90, z / 90) - 9 * ease(300, 1700, z); const from = (d, be) => lerp(lerp(-1.6, -6.5, ease(0, 14, d)) + lerp(0, deep + 6.5, ease(14, 330, d)), lerp(-0.15 - d * 0.052, deep, ease(60, 400, d)), be);
      y = Math.max(from(a, b), from(e, 0), from(f, 0.9)); const q = basin(x, z); if (q > 0) y = lerp(y, -lerp(2.9, 5.2, ease(3, 70, a)) + 0.8 * n(x / 43, z / 43), q);   // the harbour: shallow, over pale sand
    }
    for (const [ax, az, r, top] of islets) { const q = Math.hypot(x - ax, z - az) * (1 + 0.16 * n((x - ax) / 24 + ax, (z - az) / 24)); if (q < r * 3) y = Math.max(y, q < r ? cliff((r - q) / (r * 0.34)) * top + fine * 0.5 : -1.2 - (q - r) * 0.30); }
    h[k] = y;
  }
  // the roadbeds: the two roads that cross each other are laid one after the other
  const lay = (q, I, free, flatTo, wide, drop, left = null) => { for (let k = 0; k < h.length; k++) { const d = q.D[k], i = q.I[k]; if (i < 0 || d > flatTo + wide) continue; const p = I[i], s = way.s[p]; if (free(s)) continue; const w = left && leftOf(p, X(k % COLS), X(Math.floor(k / COLS))) ? clamp(left(s) - flatTo - 1.4, 1.2, wide) : wide; h[k] = lerp(way.pts[p][1] - drop, h[k], ease(flatTo, flatTo + w, d)); } }, never = () => false;   // (left: how far the land reaches there, so that the edge of the road does not stand out over the water)
  lay(bed0, before.I, (s) => over(s) || s < S.arch0, 6.4, 9, 0.14, off); lay(up, upper.I, (s) => over(s), 6.6, 8, 0.14, (s) => (s < S.top - 30 ? lo(s) : 99)); lay(low, lower.I, never, 4.6, 4, 0.14);
  for (let k = 0; k < h.length; k++) { const d = low.D[k]; if (!(d < 26)) continue; const i = lower.I[low.I[k]], s = way.s[i], v = ease(S.mouth + 2, S.mouth + 24, s) * ease(S.slip - 22, S.slip - 44, s); if (d > 15 && !v) continue; const a = flat[Math.max(0, i - 1)], b = flat[Math.min(flat.length - 1, i + 1)]; if ((X(k % COLS) - flat[i][0]) * (b[1] - a[1]) - (X(Math.floor(k / COLS)) - flat[i][1]) * (b[0] - a[0]) > 0) continue; const w = ease(S.down + 6, S.down + 60, s) * ease(S.mouth + 24, S.mouth - 20, s); if (w > 0 || v > 0) h[k] = Math.min(h[k], way.pts[i][1] - 0.14 + 2.6 * Math.max(0, d - Math.max(lerp(4.6, 8.6, w), lerp(4.6, 9.8, v)))); }   // (room between the road and the wall it was cut into: grass and flowers, and the noses of the rock; in the channel the houses of the fishermen)
  // (no straight edges down there: one kind of sea bed runs softly into the next)
  { const wide = 9, a = h.slice(), b = new Float32Array(h.length); for (let pass = 0; pass < 2; pass++) for (const [from, to, along, step] of [[a, b, 1, COLS], [b, a, COLS, 1]]) for (let r = 0; r < COLS; r++) { let sum = 0; const o = r * step; for (let i = -wide; i <= wide; i++) sum += from[o + clamp(i, 0, COLS - 1) * along]; for (let i = 0; i < COLS; i++) { to[o + i * along] = sum / (2 * wide + 1); sum += from[o + Math.min(COLS - 1, i + wide + 1) * along] - from[o + Math.max(0, i - wide) * along]; } } for (let k = 0; k < h.length; k++) if (mask[k] === 0 && h[k] < -2) h[k] = lerp(h[k], Math.min(a[k], -2), ease(-2, -6, h[k])); }
  // a mole of stones out to where the glass begins; then the bed of the sea beside the tube: banks of sand with the tube in a trough between them, a canyon that it hangs over, and a
  // reef on both sides where it climbs out again. (From the cliffs one sees all that as a pale line through the blue)
  const rift = (u, o) => ease(78, 54, Math.abs(u - 376 - 15 * n(o / 61, 3.3) - 5 * n(o / 17, 8.1))) * (1 - 0.35 * ease(60, 190, Math.abs(o))) * ease(188, 112, Math.abs(o)), banks = profile([[0, 0.6], [70, 1.2], [150, 2.6], [250, 4.2], [300, 3.4], [450, 3.2], [520, 5.2], [640, 4.4], [700, 2.2], [LEN, 0.6]], 24);
  for (let k = 0; k < h.length; k++) {
    const d = bed1.D[k], i = bed1.I[k]; if (i < 0) continue; const s = way.s[sea.I[i]]; if (s < S.slip + 20) continue; const y = way.pts[sea.I[i]][1], x = X(k % COLS), z = X(Math.floor(k / COLS));
    if (!sunk(s)) { h[k] = h[k] < y ? (d < 6.0 ? y - 0.14 : Math.max(h[k], lerp(y - 0.14, -2.6, ease(6.0, 13, d)) - 30 * ease(13, 72, d))) : lerp(y - 0.14, h[k], ease(6.6, 15, d)); continue; }
    const [u, o] = inTube(x, 0, z), e = Math.abs(o), side = o > 0 ? 7 : 13, stones = 2.6 * ease(0.05, 0.34, D.fbm(x / 21 + 3, z / 21, 3)) * ease(13, 24, e) * ease(40, 120, u); let t = y - 1.15 + (banks(u) * (1 + 0.55 * n(u / 41, side)) + stones) * ease(7.5, 25, e) + 0.45 * n(x / 9, z / 9) * ease(7, 13, e);
    const wide = ease(5, 70, u) * ease(LEN - 5, LEN - 70, u); t = lerp(t, Math.min(h[k], t), ease(lerp(13, 34, wide), lerp(72, 130, wide), e)); t = lerp(t, -47 + 5 * n(x / 40, z / 40), rift(u, o)); if (e > 5) t = Math.min(t, lerp(y - 1.15, -2.3, ease(5, 10.5, e))); h[k] = Math.max(t, h[k] > -2 ? lerp(t, h[k], ease(6, 20, e)) : -60);
  }
  const under = (x, z) => { const [u, o] = inTube(x, 0, z), e = Math.abs(o); return e > 190 || u < 0 || u > LEN ? null : { u, o, e, rift: rift(u, o) }; };
  const things = places({ way, S, D, H: reader(h), h, road: offRoad, edge, TOWN, ISLE }); for (const q of things.flat) q.y = level(h, q.x, q.z, q.r, q.soft, q.base !== undefined ? clamp(reader(h)(q.x, q.z), q.base + q.lo, q.base + q.hi) : undefined);
  for (let k = 0; k < h.length; k++) { for (const [q, I, w] of [[bed0, before.I, 5.4], [up, upper.I, 5.6], [low, lower.I, 4.4]]) { const i = q.I[k]; if (i >= 0 && q.D[k] < w && !over(way.s[I[i]])) h[k] = way.pts[I[i]][1] - 0.14; } }
  const town = things.town = townPlan({ way, S, D, H: reader(h), land: hb, offRoad, keepOut: [[CHURCH.x, CHURCH.z, 23], [CASTLE.x, CASTLE.z, 30], ...things.mills.map((q) => [q.x, q.z, 13])] }); things.keep.push(...town.keep); const white = things.white = whitePlan({ way, S, D, H: reader(h) }); things.keep.push(...white.keep);
  // the rocks that stand in the sea (rocks.js) stand on something: the bottom comes up to them
  for (const [ax, az, r] of STACKS) for (let j = Math.floor((az - r - 16 + HALF) / RES); j <= (az + r + 16 + HALF) / RES; j++) for (let i = Math.floor((ax - r - 16 + HALF) / RES); i <= (ax + r + 16 + HALF) / RES; i++) { const k = j * COLS + i; if (h[k] < -1) h[k] = Math.max(h[k], -1.0 - 0.62 * Math.max(0, Math.hypot(X(i) - ax, X(j) - az) - r + 1.5 * n(X(i) / 7, X(j) / 7))); }
  const H = reader(h), water = (x, z) => H(x, z) < SEA, shore = (x, z) => { const k = cell(x, z); return mask[k] === 1 ? dm.D[k] : mask[k] === 2 ? dr.D[k] : mask[k] === 3 ? di.D[k] : 0; };
  const stone = new Uint8Array(COLS * COLS); for (const q of white.houses) { const [w, d] = CUBES[q.kind], sn = Math.sin(q.yaw), cs = Math.cos(q.yaw), i0 = Math.round((q.x + HALF) / RES), j0 = Math.round((q.z + HALF) / RES); for (let j = j0 - 5; j <= j0 + 5; j++) for (let i = i0 - 5; i <= i0 + 5; i++) { const dx = X(i) - q.x, dz = X(j) - q.z, a = cs * dx - sn * dz, b = sn * dx + cs * dz; if (Math.abs(a) < w / 2 + 1.9 && b < 2.8 && b > -d - 1.4) stone[j * COLS + i] = 1; } }   // (the lanes and the yards between the white houses)
  // ---- what the ground is. 0 grass, 2 wood, 4 under water, 5 sand, stone and paving (nothing grows), 6 mown, 7 scrub
  const G = { seed, D, way, S, L, h, lc, H, things, cellOf: cell, water, far: shore, offRoad, alongRoad, over, sunk, road, mask, SEA, WIDE, ARC, ISLE, TOWN, hb, edgeOff: off, edgeUp: lo, lag, banksOf, CASTLE, CHURCH, coast: { main: cm, rock: cr, isle: ci, sandy, along: alongCoast, dm, dr, di }, islets, stacks: STACKS };
  const wood = G.wood = (x, z) => { const c = shore(x, z), m = mask[cell(x, z)]; if (m === 2) return 0.20 + 1.1 * D.fbm(x / 120 + 3, z / 120, 3) - 0.8 * ease(60, 24, offRoad(x, z)); if (m === 3) return -1; return ease(60, 420, c) * 0.95 - 0.30 + 0.95 * D.fbm(x / 210 + 7, z / 210, 3) - 0.9 * ease(80, 26, offRoad(x, z)) - 1.1 * ease(330, 200, Math.hypot((x - TOWN[0]) / 1.25, z - TOWN[1])); };
  const sandAt = G.sand = (k) => { const m = mask[k]; if (h[k] < 0.15) return 1; if (m === 1) { const b = sandy[dm.I[k]] || 0; return Math.max(b * ease(36, 31, dm.D[k]) * ease(3.4, 2.9, h[k]), lag[k] > -60 ? ease(-20, -9, lag[k] + 5 * n(X(k % COLS) / 13, X(Math.floor(k / COLS)) / 13)) * ease(3.4, 2.7, h[k]) : 0); } return m === 3 ? ease(34, 20, di.D[k] + 7 * n(X(k % COLS) / 13, X(Math.floor(k / COLS)) / 13)) : 0; };
  /** sea grass, and corals: how much of them there is on the bed of the sea beside the tube */
  {   // where houses stand, for everything that must not stand, grow or look out from inside them: the cameras, the people, the trees
    const box = (q, w, d, tall, z0 = 0) => { const s = Math.sin(q.yaw), c = Math.cos(q.yaw), P = (a, b) => [q.x + c * a + s * b, q.z - s * a + c * b]; return { p: [P(-w / 2, z0), P(w / 2, z0), P(w / 2, z0 - d), P(-w / 2, z0 - d)], b: q.y, h: tall }; }, cube = (q) => { const [w, d, f] = CUBES[q.kind % CUBES.length]; return box(q, w, d, f * 3.1 + 0.6); }, T = things;
    G.solid = [...T.town.houses.map((q) => box(q, KINDS[q.kind].w, KINDS[q.kind].d, KINDS[q.kind].fl * 3.0 + 1.5)), ...T.white.houses.map(cube), ...T.houses.map((q) => cube({ ...q, kind: q.kind % 9 })), ...T.sheds.map((q) => box(q, SHEDS[q.kind].w, DEEP, SHEDS[q.kind].top)), box({ ...T.church, y: T.church.y ?? 20 }, 26, 20, 26, 10), box({ x: CASTLE.x, z: CASTLE.z, y: CASTLE.top, yaw: CASTLE.yaw }, 24, 24, 22, 12)];
  }
  G.under = under; G.weed = (x, z) => { const q = under(x, z); if (!q || q.e < 6 || h[cell(x, z)] > -1.2) return 0; return clamp(ease(-0.04, 0.20, D.fbm(x / 27 + 3, z / 27, 3)) * (ease(26, 64, q.u) * ease(318, 270, q.u) + 0.8 * ease(610, 660, q.u)) * (1 - q.rift) * ease(150, 90, q.e), 0, 1); };
  G.reef = (x, z) => { const q = under(x, z); if (!q || q.e < 6 || h[cell(x, z)] > -1.0) return 0; return clamp(ease(-0.12, 0.10, D.fbm(x / 19 + 11, z / 19, 3)) * (ease(430, 500, q.u) * ease(752, 715, q.u) + 0.55 * ease(36, 60, q.u) * ease(180, 130, q.u) + 0.6 * ease(250, 285, q.u) * ease(360, 320, q.u)) * ease(170, 80, q.e), 0, 1); };
  const paved = G.paved = (x, z, k) => { const d = road.D[k], s = d < 60 ? way.s[road.I[k]] : -1; return mask[k] === 1 && hb.flat(k, x, z) || walled(k, x, z) || stone[k] === 1 || low.I[k] >= 0 && low.D[k] < 11.5 && way.s[lower.I[low.I[k]]] > S.mouth + 20 && way.s[lower.I[low.I[k]]] < S.slip - 34 || d < 8.8 && s > S.climb - 12 && s < S.via0 - 44 && !leftOf(road.I[k], x, z) || Math.hypot(x - things.light.x, z - things.light.z) < 13 || Math.hypot(x - ISLE[0], z - ISLE[1]) < 21 || things.squares.some((q) => Math.hypot(x - q.x, z - q.z) < q.r); };
  for (let j = 0, k = 0; j < COLS; j++) for (let i = 0; i < COLS; i++, k++) { const x = X(i), z = X(j), g = i > 0 && i < COLS - 1 ? (h[k + 1] - h[k - 1]) / 8 : 0, f = j > 0 && j < COLS - 1 ? (h[k + COLS] - h[k - COLS]) / 8 : 0, steep = Math.hypot(g, f); lc[k] = h[k] < SEA - 0.1 ? 4 : sandAt(k) > 0.4 || paved(x, z, k) || steep > 1.15 ? 5 : wood(x, z) > 0.34 ? 2 : road.D[k] < 7 ? 6 : n(x / 40, z / 40 + 9) > 0.25 || steep > 0.55 ? 7 : 0; }
  /** where the water lies still: 1 like a mirror .. 0 the open sea */
  G.calmAt = (x, z, k) => mask[k] ? 1 : 0.95 * Math.max(ease(430, 250, dm.D[k]) * ease(-700, -560, x) * ease(1700, 1400, x), ease(98, 64, dm.D[k] + dr.D[k]) * ease(-1016, -960, x));
  G.names = { start: 'Turquoise Coast' }; return G;
}

// ---------------------------------------------------------------- what people have built: here only where it stands (coast-things.js draws it)
function places({ way, S, D, H, road, TOWN, ISLE: I }) {
  const { rnd, pick, int } = D, keep = [], flat = [], toRoad = (s, o, turn = 0) => { const p = way.at(s, o), q = way.at(s, 0); return { x: p.x, z: p.z, road: q.y, s, yaw: Math.atan2(q.x - p.x, q.z - p.z) + turn }; }, free = new Room(10), houses = [];
  const house = (q, more, r = 6.5) => { keep.push([q.x, q.z, r]); const h = { ...q, r: 6, soft: 8, ...more }; houses.push(h); flat.push(h); free.add(q.x, q.z, r - 1); return h; };
  void TOWN; const church = { x: CHURCH.x, z: CHURCH.z, yaw: 0.06, r: 15, soft: 9 }; flat.push(church); keep.push([church.x, church.z, 17], [CASTLE.x, CASTLE.z, 16]);
  const villas = [[330, -372, 0.2], [-60, -494, 0.1], [-330, -478, -0.3], [-196, -500, 0.0], [640, -350, 0.3], [-806, -60, 1.9], [-820, 60, 1.4]]; for (const [x, z, yaw] of villas) if (road(x, z) > 30) house({ x, z, yaw }, { kind: int(0, 7), w: 9, villa: true, r: 8, soft: 12 }, 9);
  const light = { ...toRoad(S.top + 6, 24), r: 12, soft: 16 }; light.base = light.road; light.lo = 0.2; light.hi = 1.2; flat.push(light); keep.push([light.x, light.z, 16]);
  const chapel = { ...toRoad(S.head + 26, 15.5), r: 6.5, soft: 8 }; chapel.base = chapel.road; chapel.lo = -0.2; chapel.hi = 0.5; flat.push(chapel); keep.push([chapel.x, chapel.z, 9]);
  const mills = [[596, -92], [650, -100], [706, -108], [764, -112], [906, -36], [S.via1 + 196, -47], [S.via1 + 262, -60], [S.via1 + 330, -50], [S.via1 + 404, -62]].map(([s, o]) => ({ ...toRoad(s, o), yaw: 0.62 + 0.0011 * (s - 596), r: 5, soft: 8 })); for (const q of mills) { flat.push(q); keep.push([q.x, q.z, 9]); }   // windmills on the hill, and one beside the road
  const groves = []; for (const [a, b, o0, rows] of [[S.via1 + 76, S.top - 112, 13.0, 4], [S.head + 96, S.beach - 24, 14.0, 3], [S.head - 118, S.head + 80, 15.5, 3]]) for (let r = 0; r < rows; r++) groves.push({ a: a + 9 * r, b: b - 7 * r, o: o0 + 8.6 * r, lemon: r % 3 === 1 });
  let over = 0; { let best = 1e9; for (let s = S.mouth; s < S.slip; s += 2) { const p = way.at(s, 0); for (let v = S.via0; v < S.via1; v += 2) { const q = way.at(v, 0), d = Math.hypot(p.x - q.x, p.z - q.z); if (d < best) { best = d; over = s; } } } }   // (where the old bridge crosses the channel)
  const gap = S.mouth + 158, sheds = rowOfSheds(way, S.mouth + 25, S.slip - 44, 4.95, dice(9090), (s, half) => Math.abs(s - over) < half + 5.4 || Math.abs(s - gap) < half + 7);
  const ring = { ...way.at(S.ring, 0) }; for (const o of [0, 7, -7]) for (const d of [-7, 0, 7]) { const p = way.at(S.ring + d, o); keep.push([p.x, p.z, 3.6]); }
  const squares = [{ x: church.x + 2, z: church.z + 9, r: 17 }, { x: CASTLE.x, z: CASTLE.z, r: 12 }];
  const tables = []; for (let s = S.climb + 44; s < S.via0 - 62; s += 37) if (Math.abs(s - (S.climb + 168)) > 14) tables.push(s);   // (cafes in the white village, on the pavement before the houses)
  return { houses, church, villas, light, chapel, mills, ring, squares, groves, keep, flat, sheds, bridge: over, gap, tables, isle: { x: I[0], z: I[1] } };
}

// ---------------------------------------------------------------- the ground
/** r: sand; g: wild flowers; b: how dry the grass is; a: paving */
export const soil = (G) => {
  const { D, S, road, way, wood, h } = G, { n, fbm } = D, map = new Uint8Array(COLS * COLS * 4);
  for (let j = 0, k = 0; j < COLS; j++) for (let i = 0; i < COLS; i++, k++) { const x = X(i), z = X(j), q = k * 4, wet = h[k] < 0.1, d = road.D[k]; map[q] = 255 * G.sand(k); map[q + 1] = wet ? 255 * G.weed(x, z) : 255 * clamp(ease(0.05, 0.40, fbm(x / 70 + 3, z / 70, 3) + 0.34 * ease(30, 7, d)) * ease(0.40, 0.10, wood(x, z)), 0, 1); map[q + 2] = wet ? 255 * G.reef(x, z) : 255 * clamp((0.34 + 0.9 * fbm(x / 130 + 9, z / 130, 3)) * (1 - 0.85 * ease(-130, -24, G.lag[k])), 0, 1); map[q + 3] = G.paved(x, z, k) ? 255 : 0; }
  return {
    map, air: seaAir(), shade: 0.45,
    grass: /* glsl */`vec3 soilGrass(vec3 g, vec4 a, vec4 b, vec4 c, float rough) { return mix(g, mix(vec3(0.215, 0.190, 0.082), vec3(0.105, 0.138, 0.040), smoothstep(0.28, 0.66, b.g * 0.6 + c.b * 0.4)), 0.66); }   // a dry coast: pale grass, green where there is a little shade`,
    land: /* glsl */`
vec3 coastRock(vec3 w, vec3 N, vec4 n2, vec4 n3, vec4 n4) {   // limestone in layers, rusty where water runs down it, dark where the waves reach
  float y = w.y + 1.6 * (n2.g - 0.5) + 0.5 * (n3.r - 0.5), l = fract(y / 2.3), k = floor(y / 2.3); vec3 c = mix(vec3(0.360, 0.322, 0.262), vec3(0.560, 0.520, 0.440), soHash(vec2(k, 7.0)).x * 0.6 + 0.4 * n3.g) * (0.74 + 0.34 * n4.a + 0.14 * n3.b);
  c *= 1.0 - 0.38 * (1.0 - smoothstep(0.0, 0.12, l)); c = mix(c, vec3(0.400, 0.235, 0.110), smoothstep(0.56, 0.74, texture2D(uNoise, vec2(dot(w.xz, normalize(vec2(-N.z, N.x) + 1e-4)) / 9.0, w.y / 41.0)).g) * 0.45); c = mix(c, c * vec3(0.66, 0.66, 0.64), smoothstep(0.58, 0.76, n2.b) * 0.6);
  float d = distance(w, cameraPosition); if (d < 60.0) { vec2 f_ = N.y > 0.70 ? w.xz + w.y * 0.26 : abs(N.x) > abs(N.z) ? w.zy : w.xy; vec4 g1 = texture2D(uNoise, f_ / 0.83), g2 = texture2D(uNoise, f_ / 2.9 + 0.3); float k_ = 1.0 - smoothstep(18.0, 60.0, d); c *= 1.0 + k_ * (0.62 * (g1.g - 0.5) + 0.34 * (g1.a - 0.5)); c = mix(c, vec3(0.545, 0.515, 0.430) * (0.8 + 0.4 * g1.a), k_ * 0.55 * smoothstep(0.60, 0.68, g2.b)); c = mix(c, vec3(0.170, 0.165, 0.080) * (0.7 + 0.6 * g1.g), k_ * 0.60 * smoothstep(0.56, 0.68, g2.g)); }
  return mix(vec3(0.060, 0.055, 0.042) * (0.7 + 0.6 * n4.g), c, smoothstep(0.3, 1.5, w.y + 0.5 * (n3.g - 0.5)));
}
// the bed of the sea: bright sand in ripples, dark meadows of sea grass, and rock that everything has grown on
void seaBed(vec3 w, vec3 N, float px, vec4 so, vec4 n2, vec4 n3, vec4 n4, inout vec3 alb, inout float rgh) {
  float rip = sin(dot(w.xz, vec2(7.9, 4.3)) + 6.0 * n3.g + 3.0 * n2.r + 1.6 * n4.g), fine = 1.0 - smoothstep(0.03, 0.13, px); vec3 sand = mix(vec3(0.560, 0.490, 0.370), vec3(0.700, 0.640, 0.510), n3.g * 0.5 + n4.a * 0.5) * (0.96 + 0.22 * (n2.g - 0.5)) * (1.0 + 0.11 * rip * fine);
  float shell = smoothstep(0.78, 0.84, n4.b) * fine; sand = mix(sand, vec3(0.80, 0.74, 0.66), shell * 0.7); alb = mix(sand, mix(vec3(0.040, 0.072, 0.026), vec3(0.085, 0.115, 0.040), n4.g), smoothstep(0.24, 0.62, so.g + 0.42 * (n3.g - 0.5)) * 0.88);
  float rock = max(smoothstep(0.84, 0.66, N.y + (n3.g - 0.5) * 0.16), smoothstep(0.52, 0.66, so.b * 0.62 + 0.55 * n3.b)); if (rock > 0.0) {
    vec3 r = mix(vec3(0.120, 0.108, 0.088), vec3(0.255, 0.225, 0.180), n3.g * 0.6 + n4.g * 0.4) * (0.68 + 0.55 * n4.a); float live = 0.30 + 0.70 * so.b; vec4 k = texture2D(uNoise, w.xz / 3.1 + w.y * 0.21);
    r = mix(r, vec3(0.420, 0.110, 0.180) * (0.6 + 0.8 * n4.a), smoothstep(0.55, 0.66, k.g) * live * 0.85); r = mix(r, vec3(0.500, 0.235, 0.060) * (0.6 + 0.8 * n4.a), smoothstep(0.58, 0.68, k.b) * live * 0.85); r = mix(r, vec3(0.200, 0.130, 0.360) * (0.6 + 0.8 * n4.a), smoothstep(0.60, 0.70, 1.0 - k.g) * live * 0.75); r = mix(r, vec3(0.420, 0.400, 0.110), smoothstep(0.62, 0.72, 1.0 - k.b) * live * 0.6);
    alb = mix(alb, r, rock); }
  rgh = 0.92;
}
void soilLand(vec3 w, vec2 uv, vec3 N, float px, vec4 sa, vec4 sb, vec4 n1, vec4 n2, vec4 n3, vec4 n4, inout vec3 alb, inout float veg, inout float rgh) {
  vec4 so = texture2D(uSoil, uv); if (w.y < -0.45) { seaBed(w, N, px, so, n2, n3, n4, alb, rgh); veg = 0.0; return; } float away = smoothstep(9.0, 46.0, distance(w, cameraPosition));
  alb = mix(alb, mix(vec3(0.120, 0.082, 0.042), vec3(0.195, 0.138, 0.070), n3.b * 0.6 + n4.g * 0.4) * (0.80 + 0.40 * n4.a), sa.g * 0.78); veg = mix(veg, 0.5, sa.g * 0.8);   // pine needles
  vec3 dry = mix(vec3(0.340, 0.286, 0.170), vec3(0.235, 0.205, 0.100), n3.g) * (0.82 + 0.36 * n4.a); alb = mix(alb, dry, so.b * 0.55 * (1.0 - sa.g));
  float d1 = smoothstep(0.46, 0.60, texture2D(uNoise, w.xz / 17.0).g), d2 = smoothstep(0.45, 0.62, texture2D(uNoise, w.xz / 23.0 + 0.4).b); vec3 fl = mix(vec3(0.62, 0.10, 0.26), mix(vec3(0.74, 0.60, 0.10), vec3(0.72, 0.68, 0.62), d2), d1); alb = mix(alb, fl, clamp(so.g * mix(0.04, 0.26, away) * (0.10 + 1.3 * n3.g + 0.9 * (n4.a - 0.4)), 0.0, 0.8) * (1.0 - sa.g) * (1.0 - so.r));
  float rock = smoothstep(0.80, 0.60, N.y + (n3.g - 0.5) * 0.20 + (n4.g - 0.5) * 0.08); if (w.y < 2.2) rock = max(rock, (1.0 - so.r) * smoothstep(2.2, 1.0, w.y)); if (rock > 0.0) { alb = mix(alb, coastRock(w, N, n2, n3, n4), rock); veg *= 1.0 - rock; }
  if (so.r > 0.02) {   // sand: pale and dry above, dark and smooth where the last wave has been, little ripples and the prints of feet
    float s = smoothstep(0.30, 0.62, so.r + 0.30 * (n3.g - 0.5)), wet = smoothstep(0.62, 0.10, w.y + 0.14 * (n2.g - 0.5)), rip = texture2D(uNoise, vec2(w.x * 0.13 + w.z * 0.05, w.z * 0.13 - w.x * 0.05) * 2.2).g; vec3 sand = mix(vec3(0.520, 0.440, 0.318), vec3(0.640, 0.560, 0.430), n3.g * 0.5 + n4.a * 0.5) * (0.90 + 0.18 * (rip - 0.5) * (1.0 - wet)); sand = mix(sand, sand * vec3(0.52, 0.47, 0.42), wet);
    alb = mix(alb, sand, s * (1.0 - rock)); veg *= 1.0 - s; rgh = mix(rgh, mix(0.95, 0.30, wet), s);
  }
  if (so.a > 0.02) {   // the same long hewn stones as on the road, on the quays, by the beach, round the lighthouse
    bool vil = w.x < -560.0 && w.z < 176.0; vec4 F = vil ? flagsAt(w.xz + 0.10 * (n3.rg - 0.5), 0.74) : slabAt(w.xz + 0.08 * (n3.rg - 0.5), 0.62, px, px); if (vil) { float k = max(px * 0.7, 0.008); F.x = (1.0 - smoothstep(0.032 - k, 0.032 + k, F.x)) * min(1.0, 0.036 / k); }
    vec3 st = mix(vec3(0.208, 0.182, 0.147), vec3(0.345, 0.308, 0.254), 0.5 + (F.y - 0.5) * 0.95 + 0.5 * (n2.g - 0.5)) * mix(vec3(1.0), vec3(1.10, 0.96, 0.80), F.z * 0.6) * (0.80 + 0.22 * n4.a + 0.18 * n3.g); st = vil ? mix(st * 1.06, vec3(0.540, 0.525, 0.490) * (0.86 + 0.28 * n4.a), F.x * 0.86) : st * (1.0 - 0.56 * F.x); float s = smoothstep(0.35, 0.65, so.a); alb = mix(alb, st, s * (1.0 - rock)); veg *= 1.0 - s; rgh = mix(rgh, 0.72, s);
  }
}`,
    road: `${G.ways.words}\n` + /* glsl */`
void soilRoad(vec3 w, float u, float v, float hw, float px, vec4 n2, vec4 n3, vec4 n5, inout vec3 c, inout float rough) {   // smooth pale tarmac with a white edge
  float in_ = hw - abs(v), near = 1.0 - smoothstep(0.005, 0.030, px), fu = px * 0.8 + 1e-4, lane = exp(-pow((abs(v) - hw * 0.46) / 0.62, 2.0));
  c = vec3(0.150, 0.147, 0.145) * (0.90 + 0.20 * n2.g) * (1.0 + (n5.a - 0.5) * 0.46 * near) * (1.0 + 0.10 * lane); c = mix(c, vec3(0.400, 0.345, 0.260) * (0.8 + 0.4 * n5.g), smoothstep(0.42, 0.05, in_ + 0.7 * (n3.g - 0.5)) * 0.75);
  float line = smoothstep(0.36 - fu, 0.38, in_) * (1.0 - smoothstep(0.48, 0.50 + fu, in_)) * (0.70 + 0.25 * n5.g); c = mix(c, vec3(0.66, 0.65, 0.62), line * clamp(0.12 / max(fu, 1e-4), 0.0, 1.0)); rough = 0.88; roadWays(w, u, v, hw, px, n2, n3, n5, c, rough);
}`,
    flower: /* glsl */`
bool soilFlower(vec2 p, vec4 m, vec4 r, out float R, out float H, out float notch, out float cup, out vec3 petal, out vec3 mid) {
  vec4 so = textureLod(uSoil, gridUV(p), 0.0); notch = 0.80; cup = 0.35; R = 0.020; H = m.y * (0.85 + 0.45 * r.x); petal = vec3(0.78, 0.10, 0.30); mid = vec3(0.70, 0.46, 0.05); bool tall = m.z > 0.5; if (so.r > 0.25 || so.a > 0.25) return false;
  float f1 = textureLod(uNoise, p / 8.3, 0.0).g, f2 = textureLod(uNoise, p / 12.1 + 0.5, 0.0).b, f3 = textureLod(uNoise, p / 15.7 + 0.2, 0.0).g, more = 0.20 * so.g;
  if (f1 + more > 0.52 + 0.26 * r.y) { R = tall ? 0.030 : 0.019; return true; }                                                                                             // pink thrift
  if (f3 + more > 0.52 + 0.26 * r.w) { petal = vec3(0.86, 0.72, 0.10); mid = vec3(0.60, 0.34, 0.02); R = tall ? 0.024 : 0.0145; notch = 0.60; cup = 0.15; return true; }   // yellow daisies
  if (f2 + more > 0.52 + 0.26 * r.y) { petal = vec3(0.88, 0.86, 0.80); mid = vec3(0.78, 0.56, 0.05); R = tall ? 0.022 : 0.0125; notch = 0.62; cup = 0.08; return true; }   // white ones
  return false;
}`,
  };
};

/** rocks that stand out in the sea: x, z, how thick, how high, how much they lean (no height: only the two feet of the gate of rock) */
export const STACKS = [[-1092, 560, 7.5, 27, 0.02], [-1124, 612, 5.2, 17, -0.03], [-1078, 690, 6.0, 21, 0.03], [-1150, 470, 4.4, 12, 0], [-1096, 392, 5.6, 15, -0.02], [-760, 930, 6.4, 22, 0.02], [-706, 968, 4.2, 13, 0.02], [392, -196, 5.0, 11, 0.02], [300, -206, 3.6, 7, -0.03], [452, -168, 4.0, 8.5, 0.0], [-1109.5, 775.3, 6.5], [-1126.5, 796.7, 6.5]];

/** what the road is made of (ways.js) */
export const ways = ({ S }) => [
  { s: -9, to: S.foot, kind: 'slabs', name: 'Harbour stones', own: 1 }, { s: S.foot, from: S.foot - 14, to: S.arch0 + 7, kind: 'slabs', name: 'Harbour stones' }, { s: S.beach - 20, to: S.beach + 318, kind: 'sand' }, { s: S.beach + 318, to: S.prom + 44, kind: 'waves', name: 'The promenade' }, { s: S.climb + 20, to: S.via0 - 30, kind: 'painted' },
  { s: S.via0, to: S.via1, kind: 'stone', name: 'The old bridge', own: 1 }, { s: S.top - 4, to: S.down - 8, kind: 'slabs', name: 'Lighthouse stones', a: [0.275, 0.246, 0.200], b: [0.395, 0.360, 0.300], size: 0.78 }, { s: S.mouth + 8, to: S.slip - 34, kind: 'shells', a: [0.500, 0.410, 0.290], b: [0.720, 0.625, 0.480] },
  { s: S.slip - 34, to: S.dive, kind: 'slabs', name: 'Stones of the mole', size: 0.86 }, { s: S.dive, to: S.land, kind: 'glass', own: 1, name: 'The glass road' }, { s: S.land, to: S.arc1 + 46, kind: 'slabs', name: 'Stones of the mole', size: 0.86 }, { s: S.arc1 + 46, to: S.finish + 60, kind: 'sand' },
];

/** where people stand and cheer, besides the climbs (metres of the ride): the end of the sprint, and before the gate */
const CHEER = (S) => [[S.prom - 128, S.prom - 76], [S.finish - 94, S.finish - 46]];
export const crowd = ({ S }) => CHEER(S).map((q) => q.map((s) => s - S.start));
/** is somebody standing beside the road at s? (the rows go on for 40 m behind the end, as they do after a summit) */
export const cheers = (S, s) => CHEER(S).some(([a, b]) => s > a - 4 && s < b + 43);

/** where nobody stands on the left, so that one can see: all along the white village, and over both summits (metres of the ride; side 1 is the left) */
export const open = ({ S, things: T }) => (s, side) => { const q = s + S.start; return side < 0 && T.tables.some((t) => Math.abs(t - q) < 6.4) || side > 0 && ((q > S.head - 90 && q < S.head + 90) || (q > S.climb - 20 && q < S.via0) || (q > S.top - 90 && q < S.top + 110)); };
/** climbs without people along both sides: nobody stands in the tube under the sea (metres of the ride) */
export const quiet = (G) => (a, b) => b > G.S.dive - G.S.start || b < G.S.beach - G.S.start;
/** who pays for the barriers on the promenade (all made up) */
export const sponsors = [
  { n: 'PELICAN POST', a: '#d5332a', b: '#ff8a5c', f: '#fff6e0', logo: 'wave' }, { n: 'BLUE DOOR BAKERY', a: '#15539c', b: '#5aa6e6', f: '#ffffff', logo: 'cup' }, { n: 'LEMON TREE SODA', a: '#e0b000', b: '#ffe26a', f: '#2f4a12', logo: 'flower' }, { n: 'SEVEN SAILS', a: '#0d7f86', b: '#4fd0c4', f: '#ffffff', logo: 'wave' },
  { n: 'LIGHTHOUSE LAMPS', a: '#b3262b', b: '#f4f1ea', f: '#1b2d4a', logo: 'wheel' }, { n: 'SALT & SUN HOTEL', a: '#f0efe9', b: '#cfe9f2', f: '#15539c', logo: 'flower' }, { n: 'CORAL BAY ICES', a: '#e8557a', b: '#ffb3a8', f: '#ffffff', logo: 'cup' }, { n: 'HARBOUR ROPE CO.', a: '#3a4756', b: '#8fa3b5', f: '#fff2d2', logo: 'wheel' },
];
const SPRAY = { petals: 4, notch: 0.10, wide: 1.0 };
/** umbrella pines, cypresses, olive trees, holm oaks, tamarisks by the sea, and bougainvillea in flower */
export const trees = { kinds: {
  oak: { grow: { H: 8.5, R: 4.8, base: 0.16, trunk: 0.32 }, look: { col: [0.044, 0.064, 0.024], size: 0.080, n: 10 } },
  sycamore: { grow: { H: 12.5, R: 6.0, base: 0.26, trunk: 0.40, a0: 66 }, look: { col: [0.090, 0.128, 0.032], size: 0.125 } },
  ash: { bark: 0, shape: crown(0.46, 0.62), seeds: [4], grow: { H: 5.4, R: 2.9, base: 0.24, trunk: 0.27, n1: 19, a0: 72, a1: 20, lift: 0.30, gnarl: 0.80, gap2: 0.36, l2: 0.52, gap3: 0.215, spray: 0.66, flat: 0.10, droop: 0.34, bare: 0.44, leader: 0.55 }, look: { col: [0.135, 0.158, 0.104], size: 0.062, n: 11, gap: 0.030, spread: 0.72, tilt: 0.8, tuft: 2, sub: 3 } },
  birch: { shape: crown(0.44, 0.58), grow: { H: 5.0, R: 2.6, base: 0.22, trunk: 0.20, n1: 30, a0: 60, a1: 18, lift: 0.40, gnarl: 0.60, droop: 0.30, leader: 0.6 }, look: { col: [0.150, 0.185, 0.120], size: 0.050 } },
  beech: { bark: 5, shape: (t) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t - 0.36) / 0.66, 2.6)), 0.55), seeds: [2], grow: { H: 13.5, R: 5.6, base: 0.60, trunk: 0.30, n1: 26, a0: 66, a1: 22, lift: 0.52, gnarl: 0.30, gap2: 0.40, l2: 0.50, gap3: 0.23, spray: 0.70, flat: 0.34, droop: 0.02, bare: 0.50, leader: 0.72 }, look: { col: [0.050, 0.086, 0.026], size: 0.066, n: 12, gap: 0.022, spread: 1.05, tilt: 0.9, tuft: 3, sub: 2 } },
  conifer: { shape: (t) => (t < 0.24 ? 0.60 + 0.40 * Math.sin(t / 0.24 * Math.PI / 2) : Math.pow(Math.max(0, 1 - (t - 0.24) / 0.76), 0.80)), grow: { H: 12, R: 0.86, base: 0.035, trunk: 0.16, n1: 150, a0: 30, a1: 7, lift: 0.60, droop: 0.0, flat: 0.06, l2: 0.40, gap2: 0.26, gap3: 0.20, spray: 0.46 }, look: { col: [0.026, 0.050, 0.020] } },
  thorn: { petals: true, seeds: [1, 6], shape: (t) => Math.pow(Math.max(0, 1 - Math.pow(t, 2.4)), 0.5), grow: { H: 1.9, R: 1.35, base: 0.01, trunk: 0.036, n1: 26, a0: 88, a1: 14, lift: 0.52, gnarl: 0.46, gap2: 0.150, l2: 0.50, gap3: 0.088, spray: 0.30, flat: 0.08, droop: 0.30, bare: 0.34, leader: 0.62 }, look: { col: [0.66, 0.060, 0.300], size: 0.050, n: 12, gap: 0.026, spread: 1.0, tilt: 0.8, tuft: 3, sub: 2, flower: { ...SPRAY, n: 3, cup: 0.5, heart: [0.86, 0.80, 0.62], stalk: [0.070, 0.105, 0.030], leaf: [0.060, 0.120, 0.034], much: 0.55 } } },
}, bark: [0.42, 0.33, 0.27], green: [0.16, 1.5, 0.22] };   // (green: the bougainvilleas are green bushes until they wake)

// kinds: holm oak (oak), plane (sycamore), olive (ash), tamarisk (birch), umbrella pine (beech), cypress (conifer), bougainvillea and oleander (thorn)
export function plant(G) {
  const { D, way, S, H, h, offRoad, far, wood, over, sunk, things, mask } = G, { rnd, pick, n } = D, T = [], room = new Room(10), bright = (k = 1) => { const v = pick(0.88, 1.14) * k; return [v * pick(0.94, 1.08), v, v * pick(0.9, 1.06)]; }, cell = (x, z) => clamp(Math.round((z + HALF) / RES), 0, COLS - 1) * COLS + clamp(Math.round((x + HALF) / RES), 0, COLS - 1);
  const steep = (x, z) => Math.hypot(H(x + 5, z) - H(x - 5, z), H(x, z + 5) - H(x, z - 5)) / 10, put = (x, z, kind, tall, r, apart, tint) => { if (Math.abs(x) > HALF - 8 || Math.abs(z) > HALF - 8 || H(x, z) < 1.3 || G.sand(cell(x, z)) > 0.3 || !room.put(x, z, apart, r * 0.35)) return false; T.push([x, H(x, z), z, tall, kind === 'conifer' ? r * 0.66 : r, false, kind, tint || null]); return true; }, by = (s, o, kind, tall, r, apart, tint) => { const p = way.at(s, o); return put(p.x, p.z, kind, tall, r, apart, tint); };
  for (const [x, z, r] of things.keep) room.add(x, z, r);
  // umbrella pines lean over the shore road, tamarisks stand along the promenade
  for (const [s, o, t, r] of [[S.rocks + 20, -9, 12, 6], [S.rocks + 52, -8, 13.5, 6.6], [S.rocks + 96, 7.7, 9.5, 4.4], [S.rocks + 118, -9.5, 12.5, 6.2], [S.rocks + 168, -8, 14, 6.8], [S.rocks + 246, 7.9, 9, 4.4], [S.head - 86, -9, 13, 6.4], [S.head - 44, -8.5, 14, 6.8], [S.head - 8, 10, 11, 5.6], [S.head + 62, -9, 13.5, 6.6], [S.head + 92, 11, 11, 5.4], [S.climb + 96, 7.9, 8.5, 4.0], [S.climb + 308, 8.2, 9, 4.2], [S.via0 - 24, -9.5, 12, 6], [S.via1 + 50, -10, 12, 6], [S.via1 + 142, 8.6, 9.5, 4.6], [S.via1 + 226, -10, 13, 6.2], [S.via1 + 352, 8.8, 9.5, 4.6], [S.via1 + 428, -10.5, 12, 5.8]]) by(s, o, 'beech', t, r, 5, bright());
  for (const [x, z, r] of things.town.gaps) { const k = rnd(); if (k < 0.40) put(x, z, 'conifer', pick(8, 13), pick(1.0, 1.4), 1.2, bright()); else if (k < 0.62 && r > 2) put(x, z, 'ash', pick(3.6, 5), pick(1.6, 2.3), 1.6, bright(1.1)); else if (k < 0.78 && r > 2.4) put(x, z, 'beech', pick(8, 11), pick(3.0, 4.2), 2, bright()); else put(x, z, 'thorn', pick(1.4, 2.8), pick(1.0, 1.8), 1.0, rnd() < 0.3 ? [1.35, 1.9, 1.2] : [1, pick(0.9, 1.15), 1]); }   // the gardens between the houses
  // bougainvillea and oleander where the gardens are, and along the road
  for (let s = S.arch0 + 12; s < S.finish + 30; s += 2.1) for (const side of [1, -1]) { if (over(s) || sunk(s) || cheers(S, s) || (side > 0 && ((s > S.beach - 20 && s < S.prom + 46) || s > S.mouth - 20 || (s > S.top - 70 && s < S.top + 90) || (s > S.head - 20 && s < S.head + 60))) || (side < 0 && ((s > S.beach + 10 && s < S.prom - 6) || (s > S.climb - 14 && s < S.via0 - 40) || things.sheds.some((q) => Math.abs(q.s - s) < 4.6)))) continue; const g = n(s / 31, side * 3 + 11); if (g < (side > 0 ? 0.26 : 0.12)) continue; const p = way.at(s, side * (WIDE / 2 + (side > 0 ? pick(2.0, 2.7) : pick(1.9, 3.4)))); if (steep(p.x, p.z) > 0.8) continue; put(p.x, p.z, 'thorn', side > 0 ? pick(0.65, 1.0) : pick(1.0, 2.1), side > 0 ? pick(0.7, 1.05) : pick(0.9, 1.5), 1.2, g > 0.42 ? [1.25, 1.1, 1.3] : [1, pick(0.9, 1.1), 1]); }   // (low ones on the side of the sea, and none where one should look far)
  for (const [x, z, r] of things.white.gaps) { const k = rnd(); if (k < 0.22) put(x, z, 'conifer', pick(6, 10), pick(0.9, 1.2), 1.0, bright()); else if (k < 0.40) put(x, z, 'ash', pick(3.2, 4.4), pick(1.5, 2.1), 1.4, bright(1.1)); else if (k < 0.56) put(x, z, 'oak', pick(2.6, 3.4), pick(1.3, 1.7), 1.2, [1.35, 1.75, 0.70]); else if (k < 0.92) put(x, z, 'thorn', pick(1.5, 3.0), pick(1.0, 1.8), 1.0, rnd() < 0.3 ? [1.3, 1.1, 1.3] : [1, pick(0.9, 1.15), 1]); void r; }   // the gardens of the white village: cypresses, olives, little lemon trees, bougainvilleas
  // groves of olives and lemons on the slopes beside the two other climbs, each row behind its own dry stone wall
  for (const q of things.groves) for (let s = q.a, i = 0; s < q.b; s += 6.6, i++) { const p = way.at(s + pick(-0.8, 0.8), -(q.o + 2.9 + pick(-0.5, 0.5))); if (rnd() < 0.12 || offRoad(p.x, p.z) < 9) continue; if (q.lemon) put(p.x, p.z, 'oak', pick(2.7, 3.5), pick(1.35, 1.8), 2.4, [1.35, 1.75, 0.70]); else put(p.x, p.z, 'ash', pick(3.8, 5.4), pick(2.0, 2.8), 2.8, bright(1.1)); }
  // round the lagoon: umbrella pines and tamarisks just behind the sand
  for (let i = 0; i < 1500; i++) { const x = pick(-640, 230), z = pick(-600, -290), e = G.lag[cell(x, z)]; if (!(e < -15 && e > -58) || offRoad(x, z) < 22 || steep(x, z) > 0.7) continue; const k = rnd(); if (n(x / 46, z / 46 + 7) + 0.6 * k < -0.02) continue; if (k < 0.52) put(x, z, 'beech', pick(8, 13), pick(3.8, 5.6), 6.6, bright()); else if (k < 0.72) put(x, z, 'birch', pick(2.6, 4.2), pick(1.8, 2.7), 4.2, bright()); else if (k < 0.86) put(x, z, 'conifer', pick(8, 12), 1.2, 4.0, bright()); else put(x, z, 'thorn', pick(1.2, 2.2), pick(1.1, 1.7), 2.4, [1, pick(0.9, 1.1), 1]); }
  for (const q of things.houses) for (let i = 0; i < 3; i++) { const a = q.yaw + pick(-1.9, 1.9), r = pick(6.6, 9.5), x = q.x + Math.sin(a) * r, z = q.z + Math.cos(a) * r; if (offRoad(x, z) < 9) continue; const k = rnd(); if (k < 0.62) put(x, z, 'thorn', pick(1.4, 3.2), pick(1.2, 2.1), 2.0, rnd() < 0.3 ? [1.35, 1.9, 1.2] : [1, pick(0.9, 1.15), 1]); else if (k < 0.80) put(x, z, 'conifer', pick(8, 13), pick(1.0, 1.4), 2.6, bright()); else put(x, z, 'ash', pick(4, 5.6), pick(2, 2.8), 3.5, bright()); }
  for (let i = 0; i < 1400; i++) { const a = rnd() * TAU, r = 330 * Math.sqrt(rnd()), x = G.TOWN[0] + Math.sin(a) * r * 1.3, z = G.TOWN[1] + Math.cos(a) * r, k = rnd(); if (offRoad(x, z) < 15 || steep(x, z) > 0.75) continue; if (k < 0.45) put(x, z, 'conifer', pick(8, 14), pick(1.0, 1.4), 8, bright()); else if (k < 0.75) put(x, z, 'beech', pick(9, 14), pick(4.2, 6), 10, bright()); else put(x, z, 'ash', pick(4, 5.8), pick(2.2, 3), 7, bright()); }
  // the rock of the lighthouse and the headland: low, blown by the wind
  for (let i = 0; i < 5200; i++) { const x = pick(-1180, -520), z = pick(-240, 900), m = mask[cell(x, z)]; if (!m || offRoad(x, z) < 9 || far(x, z) < 6 || steep(x, z) > 0.8) continue; const g = n(x / 52, z / 52 + 3), k = rnd(); if (g + 0.5 * k < 0.28) continue; if (k < 0.34) put(x, z, 'beech', pick(6.5, 10.5), pick(3.4, 5.2), 9, bright()); else if (k < 0.60) put(x, z, 'birch', pick(2.2, 3.8), pick(1.7, 2.6), 4.6, bright()); else if (k < 0.82) put(x, z, 'oak', pick(2.6, 5), pick(2, 3.4), 5.5, bright()); else put(x, z, 'thorn', pick(0.9, 1.7), pick(0.9, 1.5), 3, [1.1, 1.6, 0.9]); }
  for (const [ax, az, r] of G.islets) for (let i = 0; i < r * 2; i++) { const a = rnd() * TAU, q = r * 0.62 * Math.sqrt(rnd()), x = ax + Math.sin(a) * q, z = az + Math.cos(a) * q; put(x, z, rnd() < 0.7 ? 'beech' : 'oak', pick(6.5, 11), pick(3.4, 5), 6.5, bright()); }
  // single trees on the dry slopes, olive groves behind the beach
  for (let i = 0; i < 2600; i++) { const x = pick(-HALF + 8, HALF - 8), z = pick(-HALF + 8, 0), k = rnd(); if (offRoad(x, z) < 12 || wood(x, z) > 0.34 || far(x, z) < 20 || n(x / 70 + 4, z / 70) < 0.12 || steep(x, z) > 0.8) continue; put(x, z, k < 0.30 ? 'oak' : k < 0.64 ? 'beech' : k < 0.84 ? 'ash' : 'conifer', k < 0.30 ? pick(4, 8) : k < 0.64 ? pick(9, 14) : k < 0.84 ? pick(4.2, 5.8) : pick(9, 13), k < 0.30 ? pick(2.6, 4.4) : k < 0.64 ? pick(4.4, 6.2) : k < 0.84 ? pick(2.3, 3.1) : 1.3, 8, bright()); }
  for (let x = -420; x < 300; x += 8.6) for (let z = -640; z < -392; z += 9.2) { const a = x + pick(-0.8, 0.8), b = z + pick(-0.8, 0.8); if (n(x / 110, z / 110 + 2) < -0.05 || offRoad(a, b) < 34 || steep(a, b) > 0.5) continue; put(a, b, 'ash', pick(4.4, 6), pick(2.4, 3.2), 5.4, bright()); }
  // the woods on the hills: pines and holm oaks
  for (let i = 0; i < 42000; i++) { const x = pick(-HALF + 8, HALF - 8), z = pick(-HALF + 8, 60), w = wood(x, z); if (w < 0.34 || mask[cell(x, z)] !== 1 || offRoad(x, z) < 12 || steep(x, z) > 0.95) continue; const c = n(x / 150, z / 150 + 5) + 0.5 * rnd(); if (c > 0.10) put(x, z, 'beech', pick(9, 14.5), pick(4.4, 6.2), 8.4, bright()); else put(x, z, 'oak', pick(5, 9), pick(3.2, 5.2), 7.2, bright()); }
  return T;
}

/** roads and trees, as main.js knows them from the map of a real ride (the sea is not among them: sea.js draws it) */
export function features(G) {
  const { way, S, L, over } = G, roads = [], piece = (a, b, more) => { const p = [], m = Math.max(1, Math.round((b - a) / 3)); for (let i = 0; i <= m; i++) { const q = way.at(a + (b - a) * i / m); p.push([q.x, q.y, q.z]); } roads.push({ k: 'unclassified', w: WIDE, n: '', open: 1, pace: 16, u0: a, p, ...more }); };
  const cut = [0, S.foot, S.via0, S.via1, S.dive, S.land, L]; for (let i = 0; i + 1 < cut.length; i++) { const m0 = (cut[i] + cut[i + 1]) / 2, own = over(m0) || G.sunk(m0), a = cut[i], b = cut[i + 1], m = Math.max(1, Math.round((b - a) / 190)); for (let k = 0; k < m; k++) piece(a + (b - a) * k / m, a + (b - a) * (k + 1) / m, own ? { br: 1, _own: 1 } : {}); }
  const line = []; for (let s = 0; s <= L; s += 2) { const q = way.at(s, 1.2); line.push([q.x, q.y, q.z]); }   // (the rider keeps to the left of the middle)
  return { buildings: [], roads, rail: [], water: [], waterways: [], trees: plant(G), walls: [], courses: { coast: { name: 'Turquoise Coast', len: L, side: 'left', surface: 'road', closed: false, pts: line } } };
}
