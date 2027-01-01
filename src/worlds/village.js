// The lanes of Lavender Evening, as village-plan.js has laid them: walls of round stones from the river, a house that stands over the lane, thin arches from wall to wall, little
// doors, lanterns, flowers that hang over the walls, and washing between the windows. The lane turns so often that you never see more of it than the next corner.
import * as THREE from 'three';
import { Kit, PLANT, IRON } from '../world/kit.js';
import { TAU, dice } from './lay.js';
import { CUT, DARK, GREEN, OAK, PALE, TERRA, WARM, archway, flags, flowers, hang, hole, lights, pane, plate, shutters, tiles } from './masonry.js';
import { CLOTH, GLOW, LIME, METAL, PAINT, STONE, WASH, WOOD } from './things.js';
import { FRONT } from './village-plan.js';

/** one more material: a wall of round stones in mortar (kG: metres along it and up, seen from in front) */
export const COBBLE = 29;
export const COBBLES = /* glsl */`
// stones as a river leaves them, one beside the other. p: in stones. -> how far the joint is, and where in its stone this point lies (from its middle)
float pebbleAt(vec2 p, out vec2 rel, out vec2 id) { vec2 i = floor(p), q = p - i, a = vec2(9.0), b = vec2(9.0); id = vec2(0.0); for (int k = 0; k < 9; k++) { vec2 g = vec2(float(k % 3) - 1.0, float(k / 3) - 1.0), c = i + g, h = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5453), r = g + 0.20 + 0.60 * h - q; if (dot(r, r) < dot(a, a)) { b = a; a = r; id = h; } else if (dot(r, r) < dot(b, b)) b = r; } rel = -a; return dot(0.5 * (a + b), normalize(b - a)); }
const vec2 PEBBLE = vec2(0.265, 0.205);`;
export const COBBLE_PAINT = /* glsl */`
        else if (kK == ${COBBLE}.0) { vec2 r, h; float px = max(fwidth(kG.x), fwidth(kG.y)) / 0.23, j = pebbleAt(kG / PEBBLE, r, h), near = 1.0 - smoothstep(0.30, 1.00, px), k = 0.02 + px * 0.5, on = smoothstep(0.045 - k, 0.075 + k, j), dome = sqrt(max(0.0, 1.0 - 2.2 * dot(r, r)));
          vec3 st = al * mix(vec3(0.70, 0.66, 0.62), vec3(1.16, 1.10, 1.00), h.x) * mix(vec3(1.0), h.y > 0.72 ? vec3(1.18, 0.86, 0.66) : vec3(0.90, 0.95, 1.02), 0.65); st *= (0.58 + 0.52 * dome) * (0.96 + 0.34 * r.y) * (0.88 + 0.26 * f.g);
          al = mix(al * 0.86, mix(al * vec3(0.60, 0.55, 0.48) * (0.8 + 0.4 * f.g), st, on), near * 0.94 + 0.02); al *= 0.84 + 0.30 * n.g; al = mix(al, vec3(0.078, 0.098, 0.034) * (0.7 + 0.7 * f.g), smoothstep(0.52, 0.78, n.b * 0.62 + f.r * 0.38 - 0.16 * on * near) * 0.60); kR = 0.90 - 0.14 * on; por = 0.4; }`;
/** what makes the stones round in the full way of drawing (after the normal has been worked out) */
export const COBBLE_ROUND = /* glsl */`
      if (kK == ${COBBLE}.0) { vec2 r, h; float px = max(fwidth(kG.x), fwidth(kG.y)) / 0.23, j = pebbleAt(kG / PEBBLE, r, h), near = 1.0 - smoothstep(0.20, 0.80, px); vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), side = normalize(cross(up, normal)); normal = normalize(normal + (side * r.x + up * r.y) * (1.5 * near * smoothstep(0.0, 0.10, j))); }`;

const LAV = [0.28, 0.17, 0.60], ROSE = [0.60, 0.050, 0.26], STONES = [[0.50, 0.435, 0.335], [0.46, 0.405, 0.320], [0.54, 0.455, 0.340]], BLUE = [0.205, 0.235, 0.500], dark = (c, k) => c.map((v) => v * k);

/** a wall along the lane on one side of it (1 left): rows(s) = [[how far from the middle, how high]…] from its foot up, as one sees it riding by */
function along(K, way, side, a, b, rows, col, kind, step = 1.25) {
  const n = Math.max(1, Math.round((b - a) / step)), P = (s, [o, y]) => { const p = way.at(s, side * o); return [p.x, p.y + y, p.z]; };
  for (let i = 0; i < n; i++) { const s = a + (b - a) * i / n, t = a + (b - a) * (i + 1) / n, A = rows(s), B = rows(t); let v = A[0][1]; for (let j = 0; j + 1 < A.length; j++) { const l = Math.hypot(A[j + 1][0] - A[j][0], A[j + 1][1] - A[j][1]), q = [P(s, A[j]), P(t, B[j]), P(t, B[j + 1]), P(s, A[j + 1])]; if (side > 0) K.face(...q, col, kind, { uv: [s, v + l, t, v] }); else K.face(q[1], q[0], q[3], q[2], col, kind, { uv: [-t, v + l, -s, v] }); v += l; } }
}

/** flowers that hang over the top of a wall (its edge at 0, the lane towards +z) */
function drape(seed, col) {
  const K = new Kit(), r = dice(seed * 131 + 7).rnd, W = 2.3; for (let i = 0; i < 210; i++) { const x = (r() - 0.5) * 2 * W * (1 - 0.35 * r()), len = (0.45 + 1.25 * Math.pow(Math.max(0, 1 - Math.abs(x) / W), 0.7)) * (0.75 + 0.35 * Math.sin(x * 4.1 + seed)), t = Math.pow(r(), 0.85), y = 0.24 - (len + 0.24) * t, z = -0.10 + 0.42 * Math.sin(Math.min(1, t * 2.2) * Math.PI / 2) * (0.5 + 0.5 * r()), s = 0.085 + 0.095 * r(), a = r() * TAU, c = Math.cos(a) * s, d = Math.sin(a) * s, leaf = r() < 0.36, v = 0.62 + 0.62 * r(); K.face([x - c, y - d, z], [x + d, y - c, z + 0.06], [x + c, y + d, z + 0.02], [x - d, y + c, z + 0.07], leaf ? dark(GREEN, v * 1.35) : dark(col, v), PLANT); }
  for (let i = 0; i < 26; i++) { const x = (r() - 0.5) * 2 * W * 0.9, z = -0.5 + 0.55 * r(), s = 0.20 + 0.16 * r(); K.ball(s, x, 0.10 + 0.12 * r(), z, r() < 0.45 ? dark(col, 0.8 + 0.4 * r()) : dark(GREEN, 1.0 + 0.4 * r()), PLANT, 6, 4); } return K;
}
/** a lantern on an arm of iron; the wall at z = 0, the lane towards +z */
function lantern() { const K = new Kit(); K.box(0.10, 0.34, 0.04, 0, 0, 0.02, DARK, IRON); K.pipe([[0, 0.10, 0.02], [0, 0.20, 0.22], [0, 0.16, 0.40], [0, 0.02, 0.42]], 0.016, DARK, IRON, 5, 10); K.pipe([[0, -0.12, 0.03], [0, -0.04, 0.16], [0, 0.10, 0.26]], 0.010, DARK, IRON, 4, 6); K.lathe([[0.075, -0.40], [0.125, -0.06]], 0, 0, 0.42, WARM, GLOW, 6); K.lathe([[0.085, -0.44], [0.085, -0.40]], 0, 0, 0.42, DARK, IRON, 6); K.lathe([[0.165, -0.06], [0.10, 0.03], [0.03, 0.06]], 0, 0, 0.42, DARK, IRON, 6); return K; }
/** a little door in a wall, painted, with a step before it; the wall at z = 0 */
function door(i) { const K = new Kit(), w = 1.06, h = 1.62, c = [BLUE, [0.235, 0.330, 0.240], [0.42, 0.10, 0.075]][i % 3], P = []; for (let k = 0; k <= 8; k++) { const a = Math.PI * k / 8; P.push([-Math.cos(a) * w / 2, h + Math.sin(a) * w / 2]); }
  plate(K, -w / 2, w / 2, -0.6, h, c, WOOD, 0.035); K.add(new THREE.CircleGeometry(w / 2, 14, 0, Math.PI), c, WOOD, { y: h, z: 0.035 }); for (let k = 0; k < 11; k++) { const a = Math.PI * (k + 0.06) / 11, b = Math.PI * (k + 0.94) / 11, q = (t, r, z) => [-Math.cos(t) * r, h + Math.sin(t) * r, z]; K.face(q(b, w / 2, 0.07), q(a, w / 2, 0.07), q(a, w / 2 + 0.26, 0.07), q(b, w / 2 + 0.26, 0.07), dark(CUT, 0.86 + 0.24 * ((k * 0.618) % 1)), STONE); } for (const s of [-1, 1]) for (let k = 0; k < 5; k++) K.box(k % 2 ? 0.24 : 0.32, 0.40, 0.09, s * (w / 2 + 0.13), -0.40 + k * 0.42, 0.03, dark(CUT, 0.88 + 0.06 * k), STONE);
  for (let k = 1; k < 5; k++) K.box(0.022, h + 0.5, 0.012, -w / 2 + w * k / 5, h / 2 - 0.05, 0.045, dark(c, 0.55), WOOD); for (const y of [0.30, 1.35]) { K.box(w * 0.72, 0.055, 0.018, -w * 0.12, y, 0.052, DARK, IRON); } K.ball(0.036, w * 0.34, 0.95, 0.075, [0.60, 0.40, 0.14], METAL, 6, 5); K.box(w + 0.5, 0.7, 0.34, 0, -0.34, 0.16, CUT, STONE); return K; }
/** a shirt, trousers or a sheet on the line: its upper edge at y, hanging down */
function cloth(K, a, b, kind, col) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], p = (t, d) => [a[0] + u[0] * t, a[1] + u[1] * t - d, a[2] + u[2] * t], q = (t0, t1, d0, d1) => K.face(p(t0, d1), p(t1, d1), p(t1, d0), p(t0, d0), col, CLOTH);
  if (kind === 0) q(0, 1, 0, 1.25); else if (kind === 1) { q(0.22, 0.78, 0, 0.78); K.face(p(0, 0.44), p(0.10, 0.50), p(0.24, 0.16), p(0.22, 0), col, CLOTH); K.face(p(0.90, 0.50), p(1, 0.44), p(0.78, 0), p(0.76, 0.16), col, CLOTH); } else { q(0.25, 0.48, 0.10, 0.98); q(0.52, 0.75, 0.10, 0.98); q(0.25, 0.75, 0, 0.14); }
}

/** the house over the lane: z along the lane, x to its left, 0 = the lane in its middle. w, d: across and along */
function overHouse(w, d) {
  const K = new Kit(), r = dice(77).rnd, col = [0.72, 0.465, 0.310], low = 1.5, span = FRONT * 2, spring = 2.55, y0 = spring + FRONT + 1.0, top = y0 + 5.4, shut = [0.235, 0.330, 0.240]; K.at(0, -low, 0, 0, () => archway(K, { span, spring: spring + low, w, h: y0 + low, deep: d, col: [0.56, 0.485, 0.365], n: 14 }));
  for (const s of [1, -1]) K.at(s * (FRONT - 0.02), 0, 0, -s * Math.PI / 2, () => plate(K, -d / 2 + 0.02, d / 2 - 0.02, -low, spring, STONES[0], COBBLE));   // (inside, the walls are of round stones as well)
  K.box(w + 0.24, 0.24, d + 0.24, 0, y0, 0, CUT, STONE); for (let q = -d / 2 + 1.2; q < d / 2; q += 2.0) K.box(span, 0.26, 0.24, 0, spring + FRONT * 0.80, q, OAK, WOOD);
  for (const e of [0, Math.PI]) K.at(0, 0, 0, e, () => K.at(0, 0, d / 2, 0, () => { const n = 4, f = [y0, y0 + 2.75, top]; for (let j = 0; j < 2; j++) for (let b = 0; b < n; b++) { const x0 = -w / 2 + w * b / n, x1 = x0 + w / n, m = (x0 + x1) / 2, a = m - 0.50, q = m + 0.50, c = f[j] + 0.72, g = c + (j ? 1.15 : 1.50), on = r() < 0.62; hole(K, [x0, x1, f[j], f[j + 1]], [a, q, c, g], 0.24, col, WASH, 3.3); pane(K, a, q, c, g, -0.19, on, r()); K.box(1.26, 0.09, 0.20, m, c - 0.045, 0.05, CUT, STONE); K.box(1.20, 0.18, 0.05, m, g + 0.09, 0.012, CUT, STONE); shutters(K, a, q, c, g, shut, 0.50); if (r() < 0.8) flowers(K, m, c + 0.10, 0.20, 1.0, r, [0.62, 0.035, 0.050]); } }));
  for (const s of [1, -1]) K.at(s * w / 2, 0, 0, s * Math.PI / 2, () => plate(K, -d / 2, d / 2, y0, top, col, WASH));
  // a sundial between the windows, over each arch
  for (const e of [0, Math.PI]) K.at(0, 0, 0, e, () => K.at(0, y0 - 0.95 + 0.06, d / 2 + 0.03, 0, () => { K.add(new THREE.CircleGeometry(0.62, 28), [0.80, 0.74, 0.60], PAINT, {}); K.add(new THREE.RingGeometry(0.55, 0.62, 28), BLUE, PAINT, { z: 0.01 }); for (let i = 0; i <= 8; i++) { const a = Math.PI + Math.PI * i / 8; K.box(0.022, 0.16, 0.008, Math.cos(a) * 0.45, Math.sin(a) * 0.45, 0.014, DARK, PAINT, { rz: a - Math.PI / 2 }); } K.rod([0, 0.10, 0.02], [0.05, -0.16, 0.36], 0.014, DARK, IRON, 5); }));
  tiles(K, { w, d, y: top, h: 1.35, col: [0.54, 0.25, 0.125], gable: [col, WASH] }); return K;
}

/** puts up the lanes. Y: the yard; R: dice; house(i), HOUSES: of lavender-things.js */
export async function createVillage({ G, Y, R, lite, rest = async () => {} }) {
  const { way, S, village: V } = G, near = lite ? 260 : 420, P = (s, o, y) => { const p = way.at(s, o); return [p.x, p.y + y, p.z]; }, face = (s, side, o, y, more) => { const p = way.at(s, side * o); return { x: p.x, y: p.y + y, z: p.z, yaw: p.yaw - side * Math.PI / 2, ...more }; };
  // the walls. Every so many metres one piece, so that only what is near is drawn
  const drapes = [[], [], []], doors = [[], [], []]; for (const q of V.walls) {
    const K = new Kit(), { side, o } = q, l = q.to - q.s, c = STONES[Math.floor(R() * 3)], e = Math.min(1, l / 3), lift = R() * 9, h = (s) => q.h + (q.low ? 0.05 : 0.16) * e * Math.sin(s * 0.9 + lift) + (q.low ? 0 : 0.10 * Math.sin(s * 2.3)), T = 0.56; along(K, way, side, q.s, q.to, (s) => { const y = h(s); return [[o, -0.9], [o + 0.015, y * 0.45], [o + 0.045, y]]; }, c, COBBLE); along(K, way, side, q.s, q.to, (s) => [[o + 0.045, h(s)], [o + T, h(s)]], CUT, STONE, 2.5);
    { const n = Math.max(1, Math.round(l / 2.5)); for (let i = 0; i < n; i++) { const s = q.s + l * i / n, t = q.s + l * (i + 1) / n, A = P(s, side * (o + T), -1.6), B = P(t, side * (o + T), -1.6), C = P(t, side * (o + T), h(t)), D = P(s, side * (o + T), h(s)); if (side > 0) K.face(B, A, D, C, c, LIME); else K.face(A, B, C, D, c, LIME); } for (const [s, k] of [[q.s, 1], [q.to, -1]]) { const A = P(s, side * o, -0.9), B = P(s, side * (o + T), -0.9), C = P(s, side * (o + T), h(s)), D = P(s, side * (o + 0.045), h(s)); if (side * k > 0) K.face(A, B, C, D, c, LIME); else K.face(B, A, D, C, c, LIME); } }
    for (let s = q.s + 0.05; s < q.to - 0.2;) { const w = Math.min(0.44 + 0.36 * R(), q.to - s), m = s + w / 2, p = way.at(m, side * (o + 0.27)), g = -Math.atan((way.at(m + 0.4, 0).y - way.at(m - 0.4, 0).y) / 0.8); K.at(p.x, p.y + h(m) + 0.045, p.z, p.yaw, () => K.box(0.70 + 0.05 * R(), 0.10 + 0.03 * R(), w - 0.018, side * 0.02, 0, 0, dark(CUT, 0.84 + 0.26 * R()), STONE, { rx: g + 0.03 * (R() - 0.5), rz: 0.04 * (R() - 0.5) })); s += w; }
    Y.put(K, { near, name: 'lane wall' }); if (!q.low) for (let s = q.s + 2.4; s < q.to - 1.6; s += 4.2 + 3 * R()) if (R() < 0.72) drapes[Math.floor(R() * 3)].push(face(s, side, o + 0.03, h(s) + 0.10, { s: Math.min(1, (q.to - q.s) / 5) * (0.85 + 0.3 * R()), key: s }));
  } await rest();
  V.steps.forEach((q, i) => doors[i % 3].push(face(q.s, q.side, FRONT + 0.005, 0.28, { key: q.s }))); doors.forEach((L, i) => L.length && Y.many(door(i), L, { near: lite ? 70 : 120, name: 'little doors', part: 3 })); drapes.forEach((L, i) => L.length && Y.many(drape(i + 1, [ROSE, [0.36, 0.22, 0.66], [0.72, 0.34, 0.40]][i]), L.sort((a, b) => a.key - b.key), { near: lite ? 90 : 150, name: 'hanging flowers', part: 3, shadow: !lite }));
  Y.many(lantern(), V.lamps.map((q) => face(q.s, q.side, FRONT - 0.01, q.y)), { near: lite ? 80 : 140, name: 'lanterns', part: 6, shadow: false });
  // what stands over the lane
  for (const q of V.over) Y.many(overHouse(FRONT * 2 + 7.4, q.deep), [{ x: q.x, y: q.y, z: q.z, yaw: q.yaw }], { near: 600, name: 'house over the lane' });
  V.ribs.forEach((q, i) => { const K = new Kit(), p = way.at(q.s, 0), room = i === 3, deep = room ? 2.3 : q.deep, low = 1.2, h = q.spring + FRONT + (room ? 0.6 : 0.42), w = FRONT * 2 + 0.7, c = STONES[i % 3]; K.at(0, -low, 0, 0, () => archway(K, { span: FRONT * 2, spring: q.spring + low, w, h: h + low, deep, col: c, n: 12 })); K.box(w, 0.14, deep + 0.14, 0, h + 0.05, 0, CUT, STONE);
    if (room) { const col = [0.76, 0.650, 0.480], y1 = h + 2.5; for (const e of [0, Math.PI]) K.at(0, 0, 0, e, () => K.at(0, 0, deep / 2, 0, () => { for (let b = 0; b < 3; b++) { const x0 = -w / 2 + w * b / 3, x1 = x0 + w / 3, m = (x0 + x1) / 2; hole(K, [x0, x1, h + 0.1, y1], [m - 0.44, m + 0.44, h + 0.78, h + 1.98], 0.2, col, WASH, 1.7); pane(K, m - 0.44, m + 0.44, h + 0.78, h + 1.98, -0.16, b !== 1, 0.5); shutters(K, m - 0.44, m + 0.44, h + 0.78, h + 1.98, BLUE, 0.42); } })); tiles(K, { w, d: deep, y: y1, h: 0.62, col: TERRA, gable: [col, WASH] }); }   // (a covered bridge from house to house)
    else for (let k = 0; k < 5; k++) { const x = (k - 2) * 1.15 + 0.2 * Math.sin(k * 3 + i); K.ball(0.16 + 0.10 * ((k * 0.618) % 1), x, h + 0.18, 0, k % 2 ? dark(GREEN, 1.25) : [0.30, 0.27, 0.15], PLANT, 6, 4); }
    Y.many(K, [{ x: p.x, y: p.y, z: p.z, yaw: p.yaw }], { near, name: 'arch over the lane' }); }); await rest();
  // between the windows: washing, lights, flags
  const A = new Kit(), B = new Kit(); V.lines.forEach((q, i) => { const a = P(q.s, FRONT + 0.1, q.y), b = P(q.s + 1.2, -FRONT - 0.1, q.y + 0.1 - 0.3 * (i % 2)); if (q.wash) { const sag = 0.22, n = 4 + (i % 2), T = []; for (let k = 0; k <= 10; k++) T.push(hang(a, b, k / 10, sag)); A.pipe(T, 0.010, [0.60, 0.56, 0.48], PAINT, 3, 12); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, e = 0.40 / n; cloth(B, hang(a, b, t - e, sag), hang(a, b, t + e, sag), (k + i) % 3, [[0.78, 0.75, 0.70], [0.44, 0.55, 0.72], [0.80, 0.66, 0.44], [0.72, 0.42, 0.38], LAV][(k * 2 + i) % 5]); } } else if (i % 2) lights(A, a, b, lite ? 6 : 10, 0.45); else flags(B, a, b, 11, 0.4, [LAV, [0.80, 0.74, 0.60], [0.70, 0.46, 0.08], [0.80, 0.74, 0.60]]); });
  Y.put(A, { shadow: false, near: 180, name: 'lines' }); Y.put(B, { shadow: !lite, near: 180, name: 'washing' }); void S;
}
