import { hash2 } from './heightfield.js';
import { partsOf } from './houses.js';
import { Wall, M_WOOD, M_STONE, M_IRON, M_CLAY, M_LEAD, M_SHEET } from './trim.js';
import { KINDS, shapeOf, insetOf, polyArea } from './bldgeo.js';
import { TRADES } from './shops.js';

// Works, workshops, schools and sheds beside the ride. Their walls are painted (buildings.js), and a painted box is a box. What stands out of
// them is here, as real shapes: roller doors in their frames, doors with a lamp over them, gutters and pipes, flashings along the edges, the
// capped wall round a flat roof, roof lights and vents, a trade board, and what is left standing in a yard. Everything goes into the same
// buffers as the small things on the houses, so it is drawn only from close by.

const GREY = [0.30, 0.31, 0.315], DARK = [0.050, 0.053, 0.057], STEEL = [0.36, 0.37, 0.375], WHITE = [0.56, 0.56, 0.54], CONC = [0.31, 0.29, 0.25], YELLOW = [0.60, 0.40, 0.03], BLACK = [0.02, 0.02, 0.021], WOOD = [0.24, 0.17, 0.095], CLEAR = [0.40, 0.43, 0.42];
const EDGES = [[0.040, 0.080, 0.17], [0.27, 0.030, 0.025], [0.045, 0.095, 0.060], DARK, GREY, WHITE], ROLLERS = [[0.33, 0.34, 0.345], [0.33, 0.34, 0.345], [0.055, 0.095, 0.17], [0.05, 0.10, 0.065], [0.42, 0.41, 0.37], [0.26, 0.045, 0.035]], DOORS = [[0.045, 0.080, 0.16], [0.045, 0.09, 0.055], [0.20, 0.032, 0.026], GREY, WHITE], TUBS = [[0.05, 0.13, 0.30], [0.26, 0.04, 0.03], [0.05, 0.05, 0.052], [0.10, 0.17, 0.09]];
const pick = (l, h) => l[Math.min(l.length - 1, Math.floor(h * l.length))], clamp = (x, a, b) => Math.min(b, Math.max(a, x)), dim = (c, k) => c.map((v) => v * k);
const inside = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
const WORKS = new Set(['industrial', 'commercial', 'retail']);

// a box that stands somewhere, seen from all sides. y0, y1: metres above base
function crate(J, x, z, a, w, d, base, y0, y1, c, m) {
  const tx = Math.cos(a), tz = Math.sin(a); for (const s of [1, -1]) { const W = new Wall(x - s * tx * w / 2, z - s * tz * w / 2, s * tx, s * tz, w, base); W.box(J, 0, w, y0, y1, 0, d / 2, c, m, 'b'); }
}
// one of the trades: a pile of pallets, drums, a skip
function yardThing(J, W, u, o, g, k, r) {
  const p = W.at(u, 0, o), base = W.base + g, a = Math.atan2(W.tz, W.tx) + (r(1) - 0.5) * 0.25;
  if (k < 0.45) { const n = 3 + Math.floor(r(2) * 7); for (let i = 0; i < n; i++) { const e = (r(3 + i) - 0.5) * 0.07; crate(J, p[0] + e, p[2] - e, a + e, 1.2, 1.0, base, i * 0.145 + 0.10, i * 0.145 + 0.135, dim(WOOD, 0.75 + 0.5 * r(9 + i)), M_WOOD); if (i % 2 === 0 || n < 6) for (const s of [-0.52, 0, 0.52]) crate(J, p[0] + Math.cos(a) * s, p[2] + Math.sin(a) * s, a, 0.1, 0.98, base, i * 0.145, i * 0.145 + 0.10, dim(WOOD, 0.6), M_WOOD); } }
  else if (k < 0.75) { const n = 2 + Math.floor(r(2) * 3); for (let i = 0; i < n; i++) { const q = W.at(u + (i - (n - 1) / 2) * 0.64, 0, o + (r(4 + i) - 0.5) * 0.3), c = pick(TUBS, r(6 + i)); J.turn(q[0], base, q[2], [[0.285, 0], [0.285, 0.29], [0.30, 0.30], [0.285, 0.31], [0.285, 0.58], [0.30, 0.59], [0.285, 0.60], [0.285, 0.88], [0.0, 0.885]], 9, c, M_IRON); } }
  else {   // a skip: its ends lean outwards
    const c = pick([[0.50, 0.33, 0.03], [0.045, 0.10, 0.22], [0.42, 0.05, 0.03]], r(2)), y = base - W.base, L = 1.75, l = 1.1; for (const s of [0.8, -0.8]) { const V = s > 0 ? W : new Wall(W.x + W.tx * W.L, W.z + W.tz * W.L, -W.tx, -W.tz, W.L, W.base), c0 = s > 0 ? u : W.L - u, d = s > 0 ? o + 0.8 : 0.8 - o; V.plate(J, [[c0 - l, y + 0.12], [c0 + l, y + 0.12], [c0 + L, y + 1.25], [c0 - L, y + 1.25]], d - 0.05, d, c, M_IRON); V.box(J, c0 - L - 0.04, c0 + L + 0.04, y + 1.19, y + 1.29, d - 0.07, d + 0.05, dim(c, 0.8), M_IRON); for (const t of [-0.62, 0, 0.62]) V.box(J, c0 + t - 0.05, c0 + t + 0.05, y + 0.14, y + 1.19, d, d + 0.05, dim(c, 0.85), M_IRON, 'tb'); }
    for (const s of [-1, 1]) { const A = W.at(u + s * l, y + 0.12, o - 0.8), B = W.at(u + s * l, y + 0.12, o + 0.8), C = W.at(u + s * L, y + 1.25, o + 0.8), D = W.at(u + s * L, y + 1.25, o - 0.8), n = [W.tx * s * 0.87, -0.5, W.tz * s * 0.87]; J.quad(A, B, C, D, n, c, M_IRON); J.quad(A, B, C, D, n.map((v) => -v), dim(c, 0.45), M_IRON); }
    J.quad(W.at(u - L + 0.25, y + 0.98, o - 0.75), W.at(u + L - 0.25, y + 0.98, o - 0.75), W.at(u + L - 0.25, y + 1.06, o + 0.75), W.at(u - L + 0.25, y + 1.02, o + 0.75), [0, 1, 0], [0.13, 0.105, 0.08], M_CLAY);
  }
}

function dress(H, b, seed) {
  const kind = KINDS.indexOf(b.k), works = WORKS.has(b.k), school = b.k === 'school', small = b.k === 'garage' || b.k === 'shed', { hf, bIdx, roadIdx } = H, base = b.b, own = b._whole;
  const poly = insetOf(b.p.filter((q, i) => { const r = b.p[(i + 1) % b.p.length]; return Math.hypot(q[0] - r[0], q[1] - r[1]) > 0.05; })); if (poly.length < 3) return 0; const A = polyArea(poly), sg = A > 0 ? 1 : -1, S = shapeOf(b, poly); if (!S || Math.abs(A) < 6) return 0;
  const { O, roof, E, H: Hi, s, roofH } = S, R = (j) => hash2(seed * 0.37 + j * 5.3, seed * 1.91 - j * 2.7), edge = works ? pick(EDGES, hash2(own.p[0][0], own.p[0][1])) : CONC, J = H.cell(O.cx, O.cz).J, over = roof === 'flat' ? 0 : b._old ? 0.25 : 0.35;
  const uv = (x, z) => { const dx = x - O.cx, dz = z - O.cz; return [dx * O.ux + dz * O.uz, dx * O.vx + dz * O.vz]; }, xz = (u, v) => [O.cx + u * O.ux + v * O.vx, O.cz + u * O.uz + v * O.vz], q = { seg: null, d: 0, t: 0, y: 0 }, walls = H.walls({ ...b, p: poly }, poly, sg, null), pipe = R(1) < 0.5 ? DARK : GREY; let done = 0, doors = 0;
  // free(W, u0, u1, d): nothing stands in front of this piece of wall, and the ground is as good as level
  const ground = (W, u, o = 0.4) => { const p = W.at(u, 0, o); return hf.sample(p[0], p[2]) - base; }, free = (W, u0, u1, d) => { for (const u of [u0, (u0 + u1) / 2, u1]) for (let o = 0.6; o <= d; o += 1.1) { const p = W.at(u, 0, o), nb = bIdx.find(p[0], p[2], 0.2); if (nb && nb !== own) return false; } return Math.abs(ground(W, u0) - ground(W, u1)) < 0.5; };
  const paved = (W, u, d) => { if (!H.lc) return true; const p = W.at(u, 0, d), i = Math.round((p[0] - hf.x0) / hf.res), j = Math.round((p[2] - hf.z0) / hf.res), c = H.lc[clamp(j, 0, hf.rows - 1) * hf.cols + clamp(i, 0, hf.cols - 1)]; return c === 5 || c === 10; };   // nobody drives a lorry over a lawn
  const onRoad = (p, m) => !!roadIdx.query(p[0], p[2], m, null, q), longest = walls.reduce((m, e) => (e.role < 2 && !e.into && e.W.L > (m ? m.W.L : 6) ? e : m), null);
  let front = null; for (const e of walls) { if (e.into || e.W.L < 3) continue; e.street = H.streetAhead(e.W, b); if (!front || e.street - Math.min(e.W.L, 14) * 0.3 < front.street - Math.min(front.W.L, 14) * 0.3) front = e; }
  for (const [n, e] of walls.entries()) {
    const { W } = e, L = W.L; if (L < 0.8) continue; const top = (u) => { const p = W.at(clamp(u, 0, L), 0), t = uv(p[0], p[2]); return roofH(t[0], t[1]); }, ya = top(0), yb = top(L), ym = top(L / 2), level = Math.abs(ya - yb) < 0.08 && Math.abs(ym - ya) < 0.08;
    const hit = [0.2, 0.5, 0.8].filter((f) => { const p = W.at(L * f, 0, 0.7), o = bIdx.find(p[0], p[2]); return o && o !== own; }).length; if (hit > 1) continue; const g0 = ground(W, 0.3), g1 = ground(W, L - 0.3), gm = ground(W, L / 2), low = Math.min(g0, g1, gm) - 0.3, clear = !e.into && !hit; done++;
    // ---- edges: along the top, down the corners, over the bricks
    if (roof === 'flat') { const t = works ? 0.24 + 0.22 * R(2) : 0.16; W.box(J, works ? -0.03 : -0.05, L + (works ? 0.03 : 0.05), E - (works ? 0.42 : 0.10), E + t, -0.24, works ? 0.05 : 0.07, edge, works ? M_SHEET : M_STONE); J.quad(W.at(0, E, -0.24), W.at(L, E, -0.24), W.at(L, E + t, -0.24), W.at(0, E + t, -0.24), [-W.nx, 0, -W.nz], dim(edge, 0.7), works ? M_IRON : M_STONE); }
    else if (level && !e.into) { const y = ya - s * over; W.box(J, -over, L + over, y - 0.15, y - 0.02, over - 0.02, over + 0.12, pipe, M_IRON); if (works) W.box(J, 0, L, y - 0.30, y - 0.12, over - 0.10, over - 0.02, edge, M_IRON); }
    else if (!level && !e.into) { let k = L / 2, m = -9; for (let i = 0; i <= 24; i++) { const y = top(L * i / 24); if (y > m + 0.01) { m = y; k = L * i / 24; } } const o = over * 0.8; for (const [a, c] of [[0, k], [k, L]]) if (c - a > 0.4) { const y0 = top(a), y1 = top(c), t = (y1 - y0) / (c - a), A0 = a === 0 ? -over : a, C0 = c === L ? L + over : c; W.plate(J, [[A0, y0 + t * (A0 - a) - 0.22], [C0, y1 + t * (C0 - c) - 0.22], [C0, y1 + t * (C0 - c) + 0.05], [A0, y0 + t * (A0 - a) + 0.05]], o - 0.05, o + 0.04, works ? edge : b._old ? DARK : WHITE, works ? M_IRON : M_WOOD); } }
    if (works) { for (const [u0, u1, y] of [[-0.02, 0.15, ya], [L - 0.15, L + 0.02, yb]]) W.box(J, u0, u1, Math.max(low, 1.8), y - 0.03, 0, 0.035, edge, M_IRON, 'b'); if (Math.max(g0, g1, gm) < 1.5) W.box(J, 0, L, 1.76, 1.86, 0, 0.065, dim(edge, 0.8), M_IRON); }
    if (school && roof === 'flat' && L > 5) for (let y = 0.80; y < E - 1.6; y += 2.75) if (y > Math.max(g0, g1, gm) + 0.2) W.box(J, 0, L, y - 0.06, y + 0.05, 0, 0.075, dim(CONC, 1.12), M_STONE);
    // ---- the rain has to go somewhere
    if (!small && L > 4 && (roof === 'flat' || level)) { const m = Math.max(1, Math.round(L / 13)), y = E - (roof === 'flat' ? 0.42 : 0.12 + s * over); for (let i = 0; i <= m; i++) { const u = clamp(L * i / m, 0.38, L - 0.38), g = ground(W, u); if (e.into && e.cover > g) { if (e.cover > y - 0.6) continue; } const f = e.into ? Math.max(g, e.cover) : g; W.box(J, u - 0.05, u + 0.05, f, y, 0.03, 0.13, pipe, M_IRON, 'tb'); if (roof === 'flat') W.box(J, u - 0.14, u + 0.14, y - 0.24, y, 0.02, 0.20, pipe, M_IRON); for (let k = f + 1.6; k < y - 0.6; k += 2.1) W.box(J, u - 0.085, u + 0.085, k, k + 0.045, 0, 0.145, pipe, M_IRON); } }
    if (!clear) continue;
    // ---- small sheds and garages: one door
    if (small) { if (e !== front || E < 2) continue; const u = L / 2, g = Math.max(low + 0.3, ground(W, u)), wide = b.k === 'garage' && L > 2.4, w = wide ? Math.min(2.3, L - 0.4) : 0.82, h = Math.min(wide ? 2.05 : 1.85, E - g - 0.12), c = wide ? pick([WHITE, WHITE, [0.05, 0.10, 0.06], [0.05, 0.07, 0.14], [0.22, 0.05, 0.035]], R(3)) : dim(WOOD, 0.6 + 0.5 * R(4)); if (h < 1.5 || L < w + 0.3 || !free(W, u - w / 2, u + w / 2, 1.8)) continue; W.box(J, u - w / 2 - 0.08, u + w / 2 + 0.08, g, g + h + 0.08, 0, 0.045, wide ? WHITE : dim(WOOD, 0.5), M_WOOD, 'b'); const m = wide ? 4 : 5; for (let i = 0; i < m; i++) { if (wide) W.box(J, u - w / 2, u + w / 2, g + h * i / m + 0.02, g + h * (i + 1) / m - 0.02, 0.04, 0.07, c, M_WOOD); else W.box(J, u - w / 2 + w * i / m + 0.006, u - w / 2 + w * (i + 1) / m - 0.006, g + 0.03, g + h, 0.04, 0.065, dim(c, 0.9 + 0.2 * R(5 + i)), M_WOOD); } W.box(J, u + w * 0.32, u + w * 0.40, g + 0.98, g + 1.03, 0.07, 0.11, DARK, M_IRON); continue; }
    // ---- a school's way in
    if (school) { if (e !== front || L < 5) continue; const u = L * (0.35 + 0.3 * R(6)), g = ground(W, u); if (!free(W, u - 1.6, u + 1.6, 3.2) || onRoad(W.at(u, 0, 2.4), 0.3)) continue; J.far = true; W.box(J, u - 1.9, u + 1.9, g + 2.55, g + 2.78, 0, 1.9, CONC, M_STONE); J.far = false; for (const k of [-1.7, 1.7]) W.box(J, u + k - 0.06, u + k + 0.06, g - 0.2, g + 2.55, 1.70, 1.82, WHITE, M_IRON, 'tb'); const c = pick(DOORS, R(7)); W.box(J, u - 1.0, u + 1.0, g, g + 2.25, 0, 0.05, c, M_WOOD, 'b'); for (const k of [-0.5, 0.5]) W.box(J, u + k - 0.30, u + k + 0.30, g + 0.95, g + 2.05, 0.045, 0.062, [0.06, 0.075, 0.085], M_LEAD); W.box(J, u - 0.012, u + 0.012, g, g + 2.22, 0.045, 0.06, BLACK, M_IRON); continue; }
    if (!works || E < 3.1 || L < 5) continue;
    // ---- roller doors, each over one of the painted windows (one to every 5.5 m of wall), and beside them a door for people
    const nb = Math.max(1, Math.floor(L / 5.5 + 0.5)), bw = L / nb, r = (i, j) => R(20 + n * 7.7 + i * 3.1 + j), used = new Set(), want = e === longest || e === front || r(0, 1) < 0.62, w = clamp(bw - 0.7, 2.9, 4.1); let lamp = 0;
    if (want && L > 7 && bw > 3.7) for (let i = 0; i < nb && lamp < 4; i++) {
      if (!(r(i, 2) < 0.5) && !(e === longest && i === Math.floor(nb * r(0, 3)))) continue; const u = (i + 0.5) * bw, u0 = u - w / 2, u1 = u + w / 2; if (!free(W, u0, u1, 4.6) || !paved(W, u, 2) || !paved(W, u, 5)) continue; const g = Math.max(ground(W, u0), ground(W, u1)), h = Math.min(E > 5.2 ? 4.3 : 3.5, E - g - 0.95); if (h < 2.5 || g < -0.6) continue; used.add(i); lamp++; doors++;
      const c = pick(ROLLERS, r(i, 4)), k = Math.round(h / 0.34); J.quad(W.at(u0, g - 0.1, 0.03), W.at(u1, g - 0.1, 0.03), W.at(u1, g + h, 0.03), W.at(u0, g + h, 0.03), [W.nx, 0, W.nz], dim(c, 0.45), M_SHEET); for (let j = 0; j < k; j++) { const y0 = g + h * j / k + 0.02, y1 = g + h * (j + 1) / k; J.quad(W.at(u0, y0, 0.075), W.at(u1, y0, 0.075), W.at(u1, y1, 0.045), W.at(u0, y1, 0.045), [W.nx * 0.99, 0.12, W.nz * 0.99], dim(c, j === 0 ? 0.7 : 0.96 + 0.08 * r(i, 5 + j)), M_SHEET); }
      for (const a of [u0 - 0.15, u1]) W.box(J, a, a + 0.15, g - 0.2, g + h, 0, 0.13, STEEL, M_IRON, 'b'); J.far = true; W.box(J, u0 - 0.2, u1 + 0.2, g + h - 0.02, g + h + 0.42, 0, 0.38, r(i, 13) < 0.5 ? STEEL : edge, M_SHEET); J.far = false;
      for (const a of [u0 - 0.42, u1 + 0.42]) { const p = W.at(a, 0, 0.75), y = base + ground(W, a, 0.75); if (!onRoad(p, 0.2)) { J.turn(p[0], y - 0.05, p[2], [[0.075, 0], [0.075, 0.45]], 7, YELLOW, M_IRON); J.turn(p[0], y + 0.40, p[2], [[0.077, 0], [0.077, 0.24]], 7, BLACK, M_IRON); J.turn(p[0], y + 0.64, p[2], [[0.075, 0], [0.075, 0.30], [0.03, 0.36], [0.0, 0.365]], 7, YELLOW, M_IRON); } }
      W.box(J, u - 0.17, u + 0.17, g + h + 0.52, g + h + 0.70, 0, 0.24, DARK, M_IRON); W.box(J, u - 0.13, u + 0.13, g + h + 0.505, g + h + 0.53, 0.05, 0.22, [0.6, 0.6, 0.55], M_LEAD);
      const t = u1 + 1.55; if (r(i, 14) < 0.55 && t + 1.4 < L) { const p = W.at(t, 0, 1.0); if (free(W, t - 1.3, t + 1.3, 2.4) && !onRoad(p, 2.4)) yardThing(J, W, t, 1.05, ground(W, t, 1.0), r(i, 15), (j) => r(i, 30 + j)); }
    }
    for (let i = 1; i < nb; i++) {   // between two windows
      const u = i * bw; if (bw - Math.min(bw * 0.7, 3.5) < 1.45 || used.has(i) && used.has(i - 1) || !(r(i, 16) < (e === front ? 0.5 : 0.25))) continue; const g = ground(W, u); if (g < -0.6 || g > 1.2 || !free(W, u - 0.6, u + 0.6, 1.8)) continue; const c = pick(DOORS, r(i, 17)), h = 2.08;
      W.box(J, u - 0.55, u + 0.55, g - 0.1, g + h + 0.07, 0, 0.05, edge, M_IRON, 'b'); W.box(J, u - 0.47, u + 0.47, g + 0.02, g + h, 0.04, 0.065, c, M_WOOD, 'b'); W.box(J, u + 0.30, u + 0.40, g + 0.98, g + 1.03, 0.06, 0.12, STEEL, M_IRON); if (r(i, 18) < 0.5) W.box(J, u - 0.15, u + 0.15, g + 1.35, g + 1.80, 0.06, 0.07, [0.055, 0.07, 0.08], M_LEAD); W.box(J, u - 0.62, u + 0.62, g - 0.35, g + 0.04, 0, 0.55, CONC, M_STONE, 'b'); W.box(J, u - 0.75, u + 0.75, g + h + 0.22, g + h + 0.29, 0, 0.62, edge, M_IRON); W.box(J, u - 0.09, u + 0.09, g + h + 0.40, g + h + 0.54, 0, 0.12, WHITE, M_WOOD); break;
    }
    let sign = null; if (e === front && L > 6 && E > 4.3) { const w2 = Math.min(5.2, L * 0.42), h2 = w2 * 0.17, y = E - 0.62 - h2, u = clamp(L * (0.3 + 0.4 * R(8)), w2 / 2 + 0.3, L - w2 / 2 - 0.3), a = u - w2 / 2; if (y > (used.size ? 4.35 : 3.6) && y - Math.max(ground(W, a, 0.2), ground(W, a + w2, 0.2)) > 2.5) { sign = [a - 0.4, a + w2 + 0.4]; W.box(J, a - 0.03, a + w2 + 0.03, y - 0.03, y + h2 + 0.03, 0, 0.07, DARK, M_IRON); H.cell(O.cx, O.cz).W.board([W.at(a, y, 0.075), W.at(a + w2, y, 0.075), W.at(a + w2, y + h2, 0.075), W.at(a, y + h2, 0.075)], W, w2, h2, 16 + Math.floor(R(9) * TRADES * 0.999), pick([[0.02, 0.045, 0.12], [0.50, 0.49, 0.45], [0.16, 0.02, 0.018], [0.02, 0.07, 0.035]], R(10)), R(10) >= 0.25 && R(10) < 0.5 ? 1 : 0, R(11) * 255); } }
    { const u = L * (0.12 + 0.76 * R(12 + n)); if (E > 4 && !used.has(Math.floor(u / bw)) && !(sign && u > sign[0] && u < sign[1])) W.box(J, u - 0.16, u + 0.16, E - 1.15, E - 0.78, 0, 0.11, R(13) < 0.5 ? [0.05, 0.12, 0.33] : [0.55, 0.42, 0.04], M_IRON); }   // the alarm
  }
  if (!done || small) return doors;
  // ---- on the roof
  const area = Math.abs(A);
  if (roof === 'flat' && area > 120) { const n = clamp(Math.round(area / 260), 1, 9); for (let i = 0; i < n; i++) { const [x, z] = xz((R(40 + i) * 2 - 1) * (O.hl - 2), (R(60 + i) * 2 - 1) * (O.hw - 2)); if (![[2, 0], [-2, 0], [0, 2], [0, -2]].every(([a, c]) => inside(poly, x + a, z + c))) continue; const a = Math.atan2(O.uz, O.ux), k = R(80 + i), y = E - 0.02; if (k < 0.5) { crate(J, x, z, a, 2.6, 1.3, base, y, y + 0.24, GREY, M_IRON); J.quad(...[[-1.2, -0.55], [1.2, -0.55], [1.2, 0.55], [-1.2, 0.55]].map(([c, d]) => [x + O.ux * c + O.vx * d, base + y + 0.26, z + O.uz * c + O.vz * d]), [0, 1, 0], CLEAR, M_LEAD); } else if (k < 0.78) { crate(J, x, z, a, 1.5, 1.0, base, y + 0.12, y + 1.05, dim(WHITE, 0.8), M_IRON); crate(J, x, z, a, 1.3, 0.8, base, y, y + 0.12, DARK, M_IRON); } else J.turn(x, base + y, z, [[0.17, 0], [0.17, 0.75], [0.30, 0.80], [0.30, 0.92], [0.0, 1.02]], 9, GREY, M_IRON); } }
  if (roof === 'gabled' && works && O.hl > 4 && s > 0.05) {
    const l = Math.hypot(1, s), ru = O.hl + over * 0.8; for (const d of [-1, 1]) { const N = [O.vx * d * s / l, 1 / l, O.vz * d * s / l], at = (u, v, o) => { const p = xz(u, v * d); return [p[0] + N[0] * o, base + Hi - s * v + N[1] * o, p[1] + N[2] * o]; }; J.far = true; J.quad(at(-ru, 0, 0.05), at(ru, 0, 0.05), at(ru, 0.36, 0.035), at(-ru, 0.36, 0.035), N, edge, M_IRON); J.far = false;
      const n = Math.max(1, Math.floor(O.hl * 2 / 6.2)); for (let i = 0; i < n; i++) { const u = -O.hl + (i + 0.5) * O.hl * 2 / n; J.quad(at(u - 0.5, O.hw * 0.16, 0.03), at(u + 0.5, O.hw * 0.16, 0.03), at(u + 0.5, O.hw * 0.86, 0.03), at(u - 0.5, O.hw * 0.86, 0.03), N, CLEAR, M_LEAD); } }
    for (let i = 0; i < 3; i++) if (R(90 + i) < 0.6) { const [x, z] = xz((i - 1) * O.hl * 0.6, 0); J.turn(x, base + Hi - 0.1, z, [[0.20, 0], [0.20, 0.42], [0.36, 0.47], [0.36, 0.62], [0.0, 0.74]], 9, GREY, M_IRON); }
  }
  if (school && roof === 'gabled') void kind;
  return doors;
}

// reach: how far from the ride's line it is worth it. Returns how many buildings were dressed
export function dressBlocks(H, buildings, reach) {
  let n = 0; for (const b of buildings) {
    if (b._near || !(b._dr < reach) || b.landmarkModel || b._spire || b._millChimney || !b.p || b.p.length < 3 || !(WORKS.has(b.k) || b.k === 'school' || b.k === 'garage' || b.k === 'shed')) continue;
    const parts = b.q && partsOf(b, b.p), seed = b.p[0][0] * 1.7 + b.p[0][1]; try { if (parts) for (const [i, t] of parts.entries()) dress(H, { ...b, p: t.p, e: t.e, h: t.h, r: t.r, _lean: t.lean, _axis: t.axis, _part: t, _parts: parts, _whole: b }, seed + i * 13.7); else dress(H, { ...b, _whole: b }, seed); n++; } catch (e) { console.warn('block', e && e.message); }
  }
  return n;
}
