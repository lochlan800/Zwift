import { hash2 } from './heightfield.js';
import { S_PLAN } from './bldgeo.js';
import { Wall, M_WOOD, M_STONE, M_IRON, M_LEAD, M_TILE } from './trim.js';
import { P_WINDOW } from './glass.js';
import { pickFrom } from './rows.js';

// What people have done to their houses in a hundred years. No two in a row are quite alike: one is painted white, the next pebble-dashed,
// the stone of the third has been cleaned. An end wall is hardly ever bare: a window has been bricked up, a chimney breast runs up it, there
// are pipes, a gas meter, iron plates that hold the floors. Somebody has built a porch, somebody else a dormer into the roof.
// Everything here is shape and place only; the colours are those of housepaint.js / litehouse.js (code: wall + 16 if old + 32 x which stone).

const LEAD = [0.115, 0.120, 0.128], WHITE = [0.60, 0.60, 0.58], IRON = [0.030, 0.030, 0.033], GREY = [0.20, 0.21, 0.215], mul = (c, k) => c.map((v) => v * k), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const codeOf = (c, way) => c + (way.old ? 16 : 0) + 32 * way.look;

// the face of one house among others. k, j, m: chance. null: like its neighbours
export function faceOf(way, k, j, m) {
  const keep = way.stone ? 0.72 : way.old ? 0.64 : 0.76; if (k < keep) return null; const q = (k - keep) / (1 - keep), f = (c, o) => ({ ...way, c, stone: c === 4 || c === 5 || c === 9, rend: c === 6 || c === 7 || c === 10 || c === 11, ...o }), dark = way.old && m < 0.4 ? 3 : way.old ? 1 : 0;
  if (way.rend) return f(pickFrom([10, 6, 7, 11, 10].filter((c) => c !== way.c), j), { trim: dark, look: Math.floor(m * 7.99) });
  if (q < 0.36) return f(10, { trim: dark, frame: way.old && m > 0.7 ? 2 : way.frame });                                   // whitewashed
  if (q < 0.56) return f(6, { trim: m < 0.5 ? 1 : 2 }); if (q < 0.70) return f(7, { trim: way.old ? 1 : 0 }); if (q < 0.76) return f(11, { trim: 1, frame: 2 });
  return f(way.c === 4 || way.c === 5 ? 9 : way.c === 9 ? 4 : way.c === 8 ? 0 : 8, { look: Math.floor(m * 7.99), trim: way.trim ? 0 : 1 });   // sandblasted, or built again
}

// a block of masonry on a wall: a chimney breast, a pier, or (thin) a window that has been bricked up
function block(x, W, I, u0, u1, y0, y1, o, c, slope = 0) {
  const { G, base } = x, v = (u, y, d, nx, ny, nz) => { const p = W.at(u, y, d); return G.v(p[0], p[1], p[2], nx, ny, nz, u, W.L, base, I.eave, c, I.kind, S_PLAN, I.seed); }, quad = (a, b, d, e) => { G.idx.push(a, b, d, a, d, e); };
  G.O = [0, 0, 0, 0]; G.S = [0, 0, 0, 0]; const was = G.ao; G.ao = 1; G.only(1);
  quad(v(u0, y0, o, W.nx, 0, W.nz), v(u1, y0, o, W.nx, 0, W.nz), v(u1, y1, o, W.nx, 0, W.nz), v(u0, y1, o, W.nx, 0, W.nz));
  if (o > 0.05) {
    G.ao = 0.85; quad(v(u0, y0, 0, -W.tx, 0, -W.tz), v(u0, y0, o, -W.tx, 0, -W.tz), v(u0, y1, o, -W.tx, 0, -W.tz), v(u0, y1 + slope, 0, -W.tx, 0, -W.tz)); quad(v(u1, y0, o, W.tx, 0, W.tz), v(u1, y0, 0, W.tx, 0, W.tz), v(u1, y1 + slope, 0, W.tx, 0, W.tz), v(u1, y1, o, W.tx, 0, W.tz));
    const l = Math.hypot(slope, o) || 1; x.J.quad(W.at(u0 - 0.03, y1 - 0.02, o + 0.04), W.at(u1 + 0.03, y1 - 0.02, o + 0.04), W.at(u1 + 0.03, y1 + slope + 0.02, 0), W.at(u0 - 0.03, y1 + slope + 0.02, 0), [W.nx * slope / l, o / l, W.nz * slope / l], [0.12, 0.085, 0.07], M_TILE);
  }
  G.only(0); G.ao = was;
}

// what is on an end wall
export function endWall(H, e, x, I) {
  const { W, holes } = e, L = W.L, { J, way, ground, F0 } = x, old = way.old, r = (j) => hash2(W.x * 0.61 + j * 4.3, W.z * 1.17 - j * 3.1); if (L < 3.6 || e.low < 2.5) return;
  const taken = holes.map((h) => [h.u0 - 0.3, h.u1 + 0.3]), free = (a, b) => a > 0.25 && b < L - 0.25 && !taken.some((t) => b > t[0] && a < t[1]), take = (a, b) => { taken.push([a, b]); return true; }, line = e.line, top = (u) => { for (let i = 0; i + 1 < line.length; i++) if (u <= line[i + 1][0] || i + 2 === line.length) { const f = clamp((u - line[i][0]) / Math.max(1e-6, line[i + 1][0] - line[i][0]), 0, 1); return line[i][1] + (line[i + 1][1] - line[i][1]) * f; } return e.low; };
  const g0 = Math.min(ground(W, 0.4, 0.3), ground(W, L / 2, 0.3), ground(W, L - 0.4, 0.3)), gable = line.length > 2 && Math.max(...line.map((q) => q[1])) > e.low + 0.8, apex = gable ? line.reduce((s, q) => (q[1] > s[1] ? q : s))[0] : L / 2, storeys = e.low - F0 < 3.7 ? 1 : 2, crossed = (u) => { const p = W.at(u, 0, 0.8), nb = H.bIdx.find(p[0], p[2], 0.2); return !!nb && nb !== x.own; };
  if (crossed(L * 0.3) || crossed(L * 0.7)) return;
  if (!I.sign && gable && (way.era === 1 ? r(1) < 0.55 : old && r(1) < 0.16) && x.main) {   // the chimney breast
    const w = old ? 1.5 : 1.25, u = clamp(apex, 0.4 + w / 2, L - 0.4 - w / 2); if (free(u - w / 2, u + w / 2) && take(u - w / 2, u + w / 2)) block(x, W, I, u - w / 2, u + w / 2, g0 - 0.5, Math.min(e.low - 0.1 + (top(u) - e.low) * 0.35, top(u) - 0.8), old ? 0.30 : 0.36, I.c, 0.42);
  }
  if (!I.sign && old && r(2) < 0.46) for (const [f, s] of r(3) < 0.5 ? [[0.3, 0], [0.3, 1]] : r(3) < 0.75 ? [[0.7, storeys - 1]] : [[0.68, 0], [0.32, 1]]) {   // windows bricked up when the light was taxed, or when a kitchen moved
    if (s >= storeys) continue; const w = 0.92 + 0.2 * r(4), u = L * f, y0 = F0 + 2.78 * s + 0.82, y1 = Math.min(y0 + 1.36, top(u - w / 2) - 0.35, top(u + w / 2) - 0.35); if (y1 - y0 < 0.8 || !(s ? true : free(u - w / 2, u + w / 2)) || holes.some((h) => u + w / 2 > h.u0 - 0.2 && u - w / 2 < h.u1 + 0.2 && y1 > h.y0 - 0.4 && y0 < h.y1 + 0.4)) continue; take(u - w / 2, u + w / 2);
    const st = x.stone; block(x, W, I, u - w / 2, u + w / 2, y0, y1, 0.012, r(5) < 0.3 ? codeOf(7, way) : codeOf(way.c === 0 ? 1 : 0, { old: r(6) < 0.6, look: Math.floor(r(7) * 7.99) })); W.box(J, u - w / 2 - 0.12, u + w / 2 + 0.12, y1, y1 + 0.21, 0, 0.018, st, way.trim ? M_WOOD : M_STONE); W.box(J, u - w / 2 - 0.09, u + w / 2 + 0.09, y0 - 0.12, y0, 0, 0.05, st, way.trim ? M_WOOD : M_STONE);
  }
  const col = old ? (r(8) < 0.7 ? IRON : GREY) : r(8) < 0.5 ? [0.045, 0.045, 0.048] : WHITE, sides = H.level > 1 ? 5 : 7;
  if (r(9) < 0.62) {   // the pipe from the bathroom: up past the eaves, with an arm to where the bath stands
    const u = L * (r(10) < 0.5 ? 0.16 + 0.08 * r(11) : 0.80 + 0.06 * r(11)); if (free(u - 0.12, u + 0.12) && take(u - 0.12, u + 0.12)) {
      const p = W.at(u, 0, 0.085), g = ground(W, u, 0.1), up = top(u) - (gable ? 0.32 : 0.12) - g, d = (u < L / 2 ? 1 : -1), y = Math.min(F0 + 2.9, g + up - 0.4); J.turn(p[0], x.base + g - 0.1, p[2], [[0.052, 0], [0.052, up]], sides, col, M_IRON);
      const a = u, b = u + d * Math.min(1.3, L * 0.25); if (y - g > 1.2 && !holes.some((h) => Math.max(a, b) > h.u0 - 0.1 && Math.min(a, b) < h.u1 + 0.1 && y > h.y0 - 0.2 && y < h.y1 + 0.2)) W.run(J, Math.min(a, b), Math.max(a, b), [[0.04, y - 0.04], [0.13, y - 0.04], [0.13, y + 0.04], [0.04, y + 0.04]], col, M_IRON);
      for (let k = 0.6; k < up; k += 1.9) W.box(J, u - 0.08, u + 0.08, g + k, g + k + 0.05, 0, 0.14, col, M_IRON, 'b');
    }
  }
  if (old && gable && r(12) < 0.30 && !I.sign) for (const [f, y] of [[0.28, F0 + 2.7], [0.72, F0 + 2.7], ...(r(13) < 0.5 ? [[0.5, Math.min(F0 + 5.3, top(L / 2) - 0.8)]] : [])]) {   // iron plates on the ends of the rods that hold the walls together
    const u = L * f, a = 0.17, k = 0.42; if (y > top(u) - 0.4 || holes.some((h) => u > h.u0 - 0.3 && u < h.u1 + 0.3 && y > h.y0 - 0.3 && y < h.y1 + 0.3)) continue; W.plate(J, [[-a, -a * k], [-a * k, -a], [a * k, -a], [a, -a * k], [a, a * k], [a * k, a], [-a * k, a], [-a, a * k]].map((q) => [u + q[0], y + q[1]]), 0, 0.035, IRON, M_IRON);
  }
  { const u = L * (0.10 + 0.05 * r(14)) + (r(15) < 0.5 ? 0 : L * 0.72); if (r(16) < 0.6 && free(u - 0.3, u + 0.3) && take(u - 0.3, u + 0.3)) { const g = ground(W, u, 0.2); W.box(J, u - 0.22, u + 0.22, g + 0.35, g + 0.93, 0, 0.17, r(17) < 0.7 ? [0.55, 0.55, 0.52] : [0.20, 0.12, 0.07], M_WOOD); } }   // the gas meter
  if (!old && r(18) < 0.5) { const u = L * (0.45 + 0.2 * r(19)); if (free(u - 0.15, u + 0.15)) W.box(J, u - 0.09, u + 0.09, F0 + 1.75, F0 + 1.93, 0, 0.13, GREY, M_IRON); }   // the boiler
  if (gable && !holes.some((h) => h.gable) && top(apex) - e.low > 1.5 && r(20) < 0.4) { const y = top(apex) - 1.05; W.box(J, apex - 0.14, apex + 0.14, y, y + 0.22, 0, 0.02, old ? [0.05, 0.04, 0.035] : WHITE, M_WOOD); }
}

// ---------------------------------------------------------------- on the roof
// a dormer: a small room built out of the slope. side: which slope (1: towards +v)
function dormer(H, x, u, side, w, kind, seed) {
  const { O, xz, base, top, J, glass, way } = x, reach = side > 0 ? x.w1 : x.w2, s = side > 0 ? x.s1 : x.s2, vF = reach * 0.70, yF = top(u, side * vF), h = Math.min(kind ? 1.32 : 1.42, x.H - yF - (kind ? 0.32 : 0.22)); if (h < 0.95 || s < 0.42 || ![-1, 1].every((g) => x.onRoof(u + g * (w / 2 + 0.2), side * vF) && x.onRoof(u + g * (w / 2 + 0.2), side * 0.3))) return;
  const yT = yF + h, back = Math.max(0.02, vF - h / s), nx = O.vx * side, nz = O.vz * side, tx = nz, tz = -nx, c = xz(u, side * vF), W = new Wall(c[0] - tx * w / 2, c[1] - tz * w / 2, tx, tz, w, base), d = vF - back, board = way.old ? pickFrom([[0.095, 0.10, 0.108], WHITE, WHITE, [0.03, 0.03, 0.032]], hash2(seed, 3)) : hash2(seed, 5) < 0.6 ? WHITE : [0.14, 0.075, 0.05], mat = board === WHITE ? M_WOOD : M_TILE;
  const f = 0.13; W.box(J, 0, w, yF - 0.05, yF + 0.18, -0.02, 0.03, mat === M_WOOD ? board : LEAD, mat === M_WOOD ? M_WOOD : M_LEAD, 'b'); W.box(J, 0, f, yF + 0.18, yT, -0.06, 0.02, WHITE, M_WOOD, 'tb'); W.box(J, w - f, w, yF + 0.18, yT, -0.06, 0.02, WHITE, M_WOOD, 'tb'); W.box(J, f, w - f, yT - 0.12, yT, -0.06, 0.02, WHITE, M_WOOD, 'tb');
  glass.pane(W, f, w - f, yF + 0.18, yT - 0.12, 0.05, { type: P_WINDOW, st: w > 1.6 ? 5 : 4, seed: Math.floor(seed * 91) & 255, col: WHITE, room: [1, 4, 0.9], old: way.old });
  for (const g of [0, 1]) { const u0 = g ? w : 0, n = [tx * (g ? 1 : -1), 0, tz * (g ? 1 : -1)]; J.face([W.at(u0, yF, 0), W.at(u0, yT, 0), W.at(u0, yT, -d)].map((p) => J.v(p[0], p[1], p[2], n[0], n[1], n[2], board, mat)), n); }
  if (kind) {   // a little pointed roof
    const m = w / 2, r = 0.42 * m + 0.12, bk = Math.max(0.02, vF - (h + r) / s), e = (vF - bk), tile = way.roof === 0 ? [0.095, 0.10, 0.11] : way.roof === 1 ? [0.14, 0.125, 0.10] : [0.15, 0.085, 0.06], o = 0.10, l = Math.hypot(r, m);
    J.face([W.at(0, yT, 0.01), W.at(w, yT, 0.01), W.at(m, yT + r, 0.01)].map((p) => J.v(p[0], p[1], p[2], W.nx, 0, W.nz, board, mat)), [W.nx, 0, W.nz]);
    for (const g of [-1, 1]) { const a = m + g * (m + o), n = [tx * g * r / l, m / l, tz * g * r / l], y = yT - o * r / m; J.far = true; J.face([W.at(a, y, 0.12), W.at(m, yT + r + 0.02, 0.12), W.at(m, yT + r + 0.02, -e), W.at(a, y, -d)].map((p) => J.v(p[0], p[1], p[2], n[0], n[1], n[2], tile, M_TILE)), n); J.far = false; W.plate(J, [[a, y - 0.09], [a, y + 0.02], [m, yT + r + 0.04], [m, yT + r - 0.08]], 0.07, 0.12, WHITE, M_WOOD); }
  } else { J.far = true; W.box(J, -0.12, w + 0.12, yT, yT + 0.11, -d - 0.05, 0.16, board === WHITE ? WHITE : [0.05, 0.05, 0.052], M_WOOD, 't'); J.quad(W.at(-0.12, yT + 0.11, 0.16), W.at(w + 0.12, yT + 0.11, 0.16), W.at(w + 0.12, yT + 0.11, -d - 0.05), W.at(-0.12, yT + 0.11, -d - 0.05), [0, 1, 0], [0.075, 0.075, 0.08], M_LEAD); J.far = false; }
}
export function roofThings(H, x) {
  const { O, xz, base, top, J, way, n, first, main, roof, lengthways } = x; if (!main || roof !== 'gabled' || !lengthways || O.hl < 2 || x.H - x.E < 1.35) return; const r = (i, j) => hash2(O.cx * 0.77 + (first + i) * 9.1 + j * 2.3, O.cz * 0.59 - (first + i) * 4.7 + j), w = 2 * O.hl / n;
  for (let i = 0; i < n; i++) {
    const u = -O.hl + w * (i + 0.5), sd = r(i, 1) < 0.62 ? 1 : -1, k = r(i, 2);
    if (w > 3.6 && k < (way.old ? 0.115 : 0.07)) { dormer(H, x, u + (r(i, 3) - 0.5) * Math.max(0, w - 3.4) * 0.5, sd, way.old && r(i, 4) < 0.55 ? 1.25 : Math.min(w - 1.3, 1.9 + 1.1 * r(i, 5)), way.old && r(i, 4) < 0.55 ? 1 : 0, r(i, 6) * 97); continue; }
    if (k > 0.72 && x.level !== 9) for (const f of k > 0.92 ? [-0.22, 0.2] : [(r(i, 7) - 0.5) * 0.4]) {   // windows in the slope
      const v = (sd > 0 ? x.w1 : x.w2) * (0.42 + 0.12 * r(i, 8)), sl = sd > 0 ? x.s1 : x.s2, l = Math.hypot(1, sl), hh = 0.52 / l, uu = u + f * w, a = xz(uu - 0.38, sd * (v + hh)), b = xz(uu + 0.38, sd * (v + hh)), c = xz(uu + 0.38, sd * (v - hh)), d = xz(uu - 0.38, sd * (v - hh)), up = 0.05, y0 = base + top(uu, sd * (v + hh)) + up, y1 = base + top(uu, sd * (v - hh)) + up, N = [O.vx * sd * sl / l, 1 / l, O.vz * sd * sl / l], g = 0.07;
      if (v + hh > (sd > 0 ? x.w1 : x.w2) - 0.4 || ![-0.5, 0.5].every((g) => x.onRoof(uu + g, sd * (v + hh + 0.1)) && x.onRoof(uu + g, sd * (v - hh)))) continue; const q = (t, s) => { const A = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], D = [d[0] + (c[0] - d[0]) * t, d[1] + (c[1] - d[1]) * t]; return [A[0] + (D[0] - A[0]) * s, y0 + (y1 - y0) * s, A[1] + (D[1] - A[1]) * s]; };
      J.quad(q(0, 0), q(1, 0), q(1, 1), q(0, 1), N, [0.05, 0.05, 0.053], M_LEAD); const z = (t, s) => { const p = q(t, s); return [p[0] + N[0] * 0.02, p[1] + N[1] * 0.02, p[2] + N[2] * 0.02]; }; J.quad(z(g / 0.76, g / 1.04), z(1 - g / 0.76, g / 1.04), z(1 - g / 0.76, 1 - g / 1.04), z(g / 0.76, 1 - g / 1.04), N, [0.105, 0.135, 0.165], M_LEAD);
    }
  }
}

// a porch in front of the front door: walls of its own and a small roof. Only where there is a garden in front, never over a pavement
export function porch(H, e, x) {
  const { W } = e, { own, way, ground, b, R } = x, door = e.holes.find((h) => h.t !== P_WINDOW && h.house !== undefined && !h.back); if (!door || !(e.street > 4.6) || !x.main || b._tc || own.k === 'pub' || own.k === 'commercial' || own.k === 'retail' || R(61) > (way.old ? 0.10 : 0.20)) return;
  const m = (door.u0 + door.u1) / 2, w = Math.min(1.95, 2 * Math.min(m - 0.1, W.L - m - 0.1)), d = 1.25; if (w < 1.5) return; const g = Math.max(ground(W, m - 0.8, d), ground(W, m + 0.8, d), ground(W, m, 0.3)); if (door.y0 - g > 0.5 || g - Math.min(ground(W, m, d), ground(W, m, 0.2)) > 0.5) return;
  const u0 = m - w / 2, u1 = m + w / 2; if (e.holes.some((h) => h !== door && h.u1 > u0 - 0.1 && h.u0 < u1 + 0.1 && h.y0 < door.y1 + 0.75) || e.holes.some((h) => h.bay && h.u1 > u0 - 0.35 && h.u0 < u1 + 0.35)) return;
  for (const [u, o] of [[u0, d + 0.4], [u1, d + 0.4], [m, d + 0.4]]) { const p = W.at(u, 0, o); if (H.bIdx.find(p[0], p[2], 0.1)) return; }
  const c = [[u0, 0.0], [u1, 0.0], [u1, d], [u0, d]].map(([u, o]) => { const p = W.at(u, 0, o); return [p[0], p[2]]; }), lean = hash2(W.x, W.z) < 0.55, part = { p: c, e: door.y1 + 0.16, h: door.y1 + 0.16 + (lean ? 0.52 : 0.72), r: lean ? 'lean' : 'gabled', main: false, axis: lean ? [W.tx, W.tz] : [W.nx, W.nz], lean: [W.nx, W.nz], area: w * d, y: null, off: null, porch: true };
  door.hood = 0; const house = { p: own.p, e: x.E, h: x.H, r: 'flat', main: true, axis: [W.tx, W.tz] };
  H.body({ ...own, q: undefined, p: c, e: part.e, h: part.h, r: part.r, _axis: part.axis, _part: part, _parts: [house, part], _whole: own, _wave: null, _way: { ...way, hood: 0 }, b: b.b }, [W.nx, W.nz], 1, 0, null);
}
