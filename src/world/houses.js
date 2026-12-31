import { hash2 } from './heightfield.js';
import { GeoBuf, KINDS, S_ROOF, S_FLAT, S_CHIM, S_CAP, S_RIDGE, S_PLAN, S_REVEAL, S_BAY, obb, obbAxis, clipHalf, clipHalfB, polyArea, triangulate, panelRows } from './bldgeo.js';
import { TrimBuf, Wall, M_WOOD, M_STONE, M_IRON, M_CLAY, M_LEAD, M_TILE } from './trim.js';
import { PaneBuf, P_WINDOW, P_DOOR, P_SHOP, P_SHOPDOOR, P_GARAGE, P_SIGN, P_PATIO } from './glass.js';
import { PAINTS, DOORS, pickFrom, anotherWay } from './rows.js';
import { SIGN_ASPECT, SIGNS } from './ghostsigns.js';
import { faceOf, codeOf, endWall, roofThings, porch } from './homely.js';

// The houses along the ride, built the way the real ones here are: windows and doors are holes in the wall with the frame set
// back in them, one above the other; stone sills, lintels, steps and door hoods stand out; a chimney on every wall that two
// houses share, slates down to a gutter on little stone brackets; in the town centre shop fronts of wood and glass with
// pilasters, a cornice and a door set back between the windows. rows.js says which way of building belongs to which street.
// Metres; every wall is measured from its left end as one sees it from outside.
const FRONT = 0, BACK = 1, SIDE = 2, PARTY = 3, INNER = 4 /* against another part of the same house: nothing of it shows */, CELL = 160, WIDE = 2, SAME = 0.003;   // (walls and windows: one shape for two by two stretches)
const WHITE = [0.62, 0.62, 0.60], IRON = [0.013, 0.013, 0.015], LEAD = [0.105, 0.112, 0.122], CLAY = [0.235, 0.098, 0.052], BUFF = [0.36, 0.26, 0.15];
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k], clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const named = (s) => s.ref._w > 2.5 && !s.ref.tu && s.ref.k !== 'service' && s.ref.k !== 'track' && s.ref.k !== 'xc';
const stoneOf = (w) => (w.trim ? PAINTS[w.trim] : w.c === 4 ? [0.235, 0.204, 0.152] : w.c === 5 ? [0.170, 0.150, 0.118] : w.c === 9 ? [0.315, 0.262, 0.182] : w.rend ? [0.33, 0.31, 0.265] : w.old ? [0.262, 0.222, 0.158] : [0.33, 0.315, 0.275]);

// every wall of a footprint pushed out by its own distance
function pushOut(poly, d, sg) {
  const n = poly.length, L = poly.map((P, i) => { const Q = poly[(i + 1) % n], x = Q[0] - P[0], z = Q[1] - P[1], l = Math.hypot(x, z) || 1; return { x: P[0] + sg * z / l * d[i], z: P[1] - sg * x / l * d[i], ex: x / l, ez: z / l }; });
  return poly.map((P, i) => {
    const a = L[(i + n - 1) % n], b = L[i], c = a.ex * b.ez - a.ez * b.ex; if (Math.abs(c) < 0.08) return [b.x, b.z];
    const t = ((b.x - a.x) * b.ez - (b.z - a.z) * b.ex) / c, q = [a.x + a.ex * t, a.z + a.ez * t]; return Math.hypot(q[0] - P[0], q[1] - P[1]) < 0.7 ? q : [b.x, b.z];   // (a very sharp corner would run out into a spike)
  });
}

const old0 = (way) => way.old, inPoly = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
// another part of the same house at a place
const partAt = (b, x, z) => { for (const t of b._parts) if (t !== b._part && inPoly(t.p, x, z)) return t; return null; };
// What is built on to a row that goes down a hill in steps (piece) goes down with the lowest step it leans on, but stays a room high
function sink(b, hf) {
  for (const t of b._parts) {
    if (t.main || t.sunk) continue; let by = 0, g = -1e9; t.p.forEach((P, i) => {
      const Q = t.p[(i + 1) % t.p.length], x = Q[0] - P[0], z = Q[1] - P[1], l = Math.hypot(x, z) || 1; g = Math.max(g, hf.sample(P[0], P[1]));
      for (const f of [0.1, 0.3, 0.5, 0.7, 0.9]) for (const k of [0.3, -0.3]) { const at = [P[0] + x * f + z / l * k, P[1] + z * f - x / l * k]; for (const q of b._part.steps) if (inPoly(q.p, ...at)) by = Math.max(by, b.b + b.e - q.b - q.e); }
    });
    by = Math.min(by, t.e + b.b - g - 1.9); if (by < 0.08) continue; t.sunk = by; t.e -= by; t.h -= by; t.off = t.off && [t.off[0], t.off[1] - by, t.off[2] - by, t.off[3]]; t.built = null;
  }
}
// the parts of a house as the survey has them (features.json "q": four corners, walls, ridge, roof, axis, side it leans from, ridge's
// place and the walls on either side of it, how uneven the ridge is), cut out of the outline so that neighbours still touch
export function partsOf(b, poly) {
  const homes = b.k === 'house' || b.k === 'terrace' || b.k === 'residential', whole = Math.abs(polyArea(poly)), out = [], sg = Math.sign(polyArea(poly));
  b.q.forEach((q, i) => {
    let [x0, z0, x1, z1, x2, z2, x3, z3, e, h, kind, across, side, rp = 0.5, e0 = e, e1 = e] = q.v; const C = [[x0, z0], [x1, z1], [x2, z2], [x3, z3]], L1 = Math.hypot(x1 - x0, z1 - z0) || 1, L2 = Math.hypot(x3 - x0, z3 - z0) || 1, a = [(x1 - x0) / L1, (z1 - z0) / L1], c = [(x3 - x0) / L2, (z3 - z0) / L2];
    // a strip beside a high wall reads half roof, half wall: no lean-to is as steep as that
    if (kind === 3) { const run = side === 1 || side === 2 ? L2 : L1; if (h - e > run * 0.8) h = e + run * 0.55; }
    // its four sides and which way they look: along the sides themselves, for the corners are rounded and a row can be forty metres long
    const sides = [[C[0], C[1], [-c[0], -c[1]]], [C[1], C[2], a], [C[2], C[3], c], [C[3], C[0], [-a[0], -a[1]]]].map(([P, Q, n]) => { const x = Q[0] - P[0], z = Q[1] - P[1], l = Math.hypot(x, z); if (l < 0.5) return [P, Q, n]; const k = z * n[0] - x * n[1] < 0 ? -1 / l : 1 / l; return [P, Q, [z * k, -x * k]]; });
    // Its own sides where the house goes on beyond them. Elsewhere the outline is right to the centimetre: cut a little further out, so that
    // a wing on the other side of a yard does not come along
    let p = poly.map((r) => r.slice()); if (b.q.length > 1 || L1 * L2 < 0.8 * Math.abs(polyArea(poly))) for (const [P, Q, n] of sides) {
      const l = Math.hypot(Q[0] - P[0], Q[1] - P[1]), m = Math.max(3, Math.ceil(l / 0.6)); let on = 0; for (let k = 0; k < m; k++) { const f = (k + 0.5) / m; if (inPoly(poly, P[0] + (Q[0] - P[0]) * f + n[0] * 0.6, P[1] + (Q[1] - P[1]) * f + n[1] * 0.6)) on++; }
      p = clipHalf(p, -n[0], -n[1], -(P[0] * n[0] + P[1] * n[1]) - (on ? 0 : 0.55));
    }
    for (const t of out) {   // never into a part that is there already
      let w = p; for (const [n, d] of t.sides) { w = clipHalf(w, -n[0], -n[1], -d); if (w.length < 3) break; } if (w.length < 3 || Math.abs(polyArea(w)) < 0.3) continue;
      let best = null, area = 0; for (const [n, d] of t.sides) { const o = clipHalf(p, n[0], n[1], d); if (o.length < 3) continue; const k = Math.abs(polyArea(o)); if (k > area) { area = k; best = o; } } p = best || [];
    }
    p = p.filter((r, k) => { const s = p[(k + 1) % p.length]; return Math.hypot(r[0] - s[0], r[1] - s[1]) > 0.05; }); if (p.length < 3 || Math.abs(polyArea(p)) < 3) return; if (Math.sign(polyArea(p)) !== sg) p.reverse();
    const main = i === 0 || (whole > 220 && Math.abs(polyArea(p)) > 26 && kind !== 3 && !q.behind && e > 4.1), t = { p, e, h, main, sides: sides.map(([P, , n]) => [n, n[0] * P[0] + n[1] * P[1]]), area: Math.abs(polyArea(p)), axis: across ? c : a, r: ['flat', 'gabled', 'hipped', 'lean'][kind], lean: side === 1 ? [-c[0], -c[1]] : side === 2 ? c : side === 3 ? [-a[0], -a[1]] : a, y: q.y || null, off: rp !== 0.5 || e0 !== e1 ? [rp, e0, e1, !!across] : null };
    // the survey sees one height every metre: a low roof can look flat. The map's own word for a house then
    if (main && t.r === 'flat' && homes && (b.r || 'flat') !== 'flat' && h > 3.6) { const O = obbAxis(p, ...(b._axis || t.axis)); if (O.hw > 1.6 && O.hw < 7) { t.r = 'gabled'; t.axis = b._axis || t.axis; const rise = Math.min(O.hw * 0.42, 2.2); t.h = h + rise * 0.45; t.e = t.h - rise; } }
    out.push(t);
  });
  return out.length && out[0].main ? out : null;
}
// The roof of one block: its heights and slopes, u along the ridge and v across it, and how high its slates are at a place. The ridge is not
// always over the middle, and the walls on either side of it need not be as high as each other
export function roofShape(b, poly) {
  let O = b._axis ? obbAxis(poly, b._axis[0], b._axis[1]) : obb(poly), roof = b.r || 'flat', H = Math.max(2.4, b.h || 6), E = Math.min(H, Math.max(2.1, b.e || H)); const mid = [O.cx, O.cz];
  if (roof !== 'flat' && roof !== 'lean' && (H - E < 0.4 || O.hw < 1.2)) roof = 'flat'; if (roof === 'lean' && H - E < 0.25) roof = 'flat'; if (roof === 'flat') E = H;
  let w1 = O.hw, w2 = O.hw, E1 = E, E2 = E; const off = roof === 'gabled' && b._part && b._wave !== null && b._part.off;
  if (off) { const rv = (off[3] ? -1 : 1) * (off[0] - 0.5) * 2 * O.hw; O = { ...O, cx: O.cx + rv * O.vx, cz: O.cz + rv * O.vz }; w1 = O.hw - rv; w2 = O.hw + rv; E1 = Math.min(H - 0.3, off[3] ? off[1] : off[2]); E2 = Math.min(H - 0.3, off[3] ? off[2] : off[1]); E = Math.min(E1, E2); }
  const s1 = (H - E1) / w1, s2 = (H - E2) / w2, s = roof === 'flat' ? 0 : roof === 'gabled' ? Math.max(s1, s2) : (H - E) / (roof === 'lean' ? 2 * O.hw : O.hw), low = roof === 'lean' ? Math.sign(b._part.lean[0] * O.vx + b._part.lean[1] * O.vz) || 1 : 0;   // a lean-to falls towards low * v
  const at = roof === 'gabled' ? (u, v) => (v > 0 ? H - s1 * v : H + s2 * v) : roof === 'hipped' ? (u, v) => E + s * Math.min(O.hw - Math.abs(v), O.hl - Math.abs(u)) : roof === 'lean' ? (u, v) => E + s * (O.hw - low * v) : () => H;
  return { O, mid, roof, H, E, w1, w2, s1, s2, s, low, at };
}
// how high the slates of another part of the same house are at a place, over the foot of the whole house. (A row on a hill stands in steps.)
function slates(t, own, x, z) {
  const R = t.built || (t.built = (t.steps || [{ ...t, b: own.b, _axis: t.axis, _part: t }]).map((q) => ({ p: q.p, up: q.b - own.b, S: roofShape(q, q.p) }))), r = (R.length > 1 && R.find((q) => inPoly(q.p, x, z))) || R[0], O = r.S.O, dx = x - O.cx, dz = z - O.cz;
  return r.up + r.S.at(dx * O.ux + dz * O.uz, dx * O.vx + dz * O.vz);
}
// A wall that stands against another part of the same house. Its top lies under the slates there and nothing of it shows; or its own roof runs on
// into the other one until the two surfaces cross: `run` metres, from `a` to `z` along the wall (as far as the other part goes), with a sliver of
// wall under each end of that piece (`cheeks`). The high side of a lean-to does so for a step at most, or it would stand up over the other roof
// like a lid, and eaves for less. Or the other roof stays lower: then the wall shows above it, from `foot` on (`gap`: how close the two come)
function meets(W, b, top, uv, bIdx) {
  const own = b._whole || b, up = b.b - own.b, other = (l, d) => { const p = W.at(l, 0, d), t = partAt(b, p[0], p[2]); return t ? slates(t, own, p[0], p[2]) - up : null; }, mine = (l, d) => { const p = W.at(l, 0, d); return top(...uv(p[0], p[2])); };
  let run = 0.02, foot = 99, gap = 0, eaves = false, a = 0.03, z = W.L - 0.03; const cheeks = [];
  for (let i = 0; i <= 6; i++) {
    const l = W.L * (0.04 + 0.92 * i / 6), h0 = mine(l, 0), h1 = mine(l, 1); let y = null; for (const d of [0.04, 0.12, 0.4, 0.75]) if ((y = other(l, d)) !== null) break;
    if (y === null) { const p = W.at(l, 0, 0.4), nb = bIdx.find(p[0], p[2]); if (!nb || nb === own) { foot = -99; gap = 99; } continue; }   // nothing stands against it here: a wall down to the ground
    foot = Math.min(foot, y); let far = h0 - y; if (far < 0.03) continue; const falls = h1 < h0 - 0.03, end = falls ? 0.7 : h1 > h0 + 0.03 ? 1 : 8;
    for (let d = 0.15; d < end; d += 0.15) { const o = other(l, d); if (o === null) { if (d < 0.8) continue; break; } far = Math.min(far, mine(l, d) - o); if (far <= 0) { run = Math.max(run, d + 0.15); break; } }
    if (far > 0 && falls) { eaves = true; far = h0 - y; } gap = Math.max(gap, far);
  }
  if (run > 0.05 && !(gap > 0)) {
    while (a < z && other(a, 0.3) === null) a += 0.1; while (z > a && other(z, 0.3) === null) z -= 0.1;
    for (const l of [a, z]) { const y = other(l, 0.06), h = mine(l, 0); if (y === null || h - y < 0.04) continue; let d = 0.1; for (let o; d < run && (o = other(l, d)) !== null && mine(l, d) > o; d += 0.1); d = Math.min(d, run); cheeks.push([l, y - 0.03, h, d, mine(l, d)]); }
  }
  return { run, foot, gap, eaves, a, z, cheeks };
}
// how far the ridge runs above or below a straight line. Measured where the survey could, else made up for the age of the house
function waveOf(b, O, old, R) {
  if (b._wave === null || O.hl < 2) return null; const m = b._part && b._part.y, A = old ? 0.055 : 0.014, y = m ? m.map((q) => q * 0.01 * (old ? 0.8 : 0.35)) : []; if (!m) { const n = Math.max(2, Math.round(O.hl / 2)); for (let i = 0; i <= n; i++) y.push(A * (R(40 + i) * 2 - 1) - (old ? 0.045 * Math.sin(Math.PI * i / n) * R(39) * 2 : 0)); }
  const n = y.length - 1; return { n, at: (u) => { const f = Math.max(0, Math.min(n - 1e-6, (u + O.hl) / (2 * O.hl) * n)), i = Math.floor(f); return y[i] + (y[i + 1] - y[i]) * (f - i); }, us: y.map((_, i) => -O.hl + 2 * O.hl * i / n) };
}

export class Houses {
  // shops, pubs: lists that streetlife.js hangs awnings, signs and baskets on
  constructor({ roadIdx, tcIdx, bIdx, hf, lc = null, level, shops, pubs }) { Object.assign(this, { roadIdx, tcIdx, bIdx, hf, lc, level, shops, pubs }); this.cells = new Map(); this.trims = new Map(); this.q = { seg: null, d: 0, t: 0, y: 0 }; this.count = 0; this.ghosts = []; }
  cell(x, z) {
    const at = (m, w, make) => { const k = Math.floor(x / w) + ',' + Math.floor(z / w); let c = m.get(k); if (!c) m.set(k, c = make()); return c; };
    const c = at(this.cells, CELL * WIDE, () => ({ G: new GeoBuf(true), W: new PaneBuf() })); return { G: c.G, W: c.W, J: at(this.trims, CELL, () => new TrimBuf()) };
  }

  // false: not a house for this place (sheds, mills, churches keep their painted walls)
  build(b) {
    const way = b._way; if (!way || !b.p || b.p.length < 3) return false;
    const poly = b.p.filter((q, i) => { const r = b.p[(i + 1) % b.p.length]; return Math.hypot(q[0] - r[0], q[1] - r[1]) > 0.05; }); if (poly.length < 3 || Math.abs(polyArea(poly)) < 20) return false;
    const O = b._axis ? obbAxis(poly, b._axis[0], b._axis[1]) : obb(poly); if (!O || O.hw < 1.3) return false;
    // which wall looks at the street
    const sg = polyArea(poly) > 0 ? 1 : -1, all = this.walls(b, poly, sg, null); let f = null;
    for (const e of all) { if (e.role === PARTY || e.W.L < 2.4) continue; e.street = this.streetAhead(e.W, b); const s = e.street - Math.min(e.W.L, 14) * 0.6; if (e.street < 90 && (!f || s < f.s)) f = { s, n: e.W.o }; }
    if (!f) for (const e of all) { const along = Math.abs(e.W.tx * O.ux + e.W.tz * O.uz) > 0.8; if (along && e.role !== PARTY && (!f || e.W.L > f.s)) f = { s: e.W.L, n: e.W.o }; } if (!f) return false;
    // what the laser survey saw (tools/house_parts.py): the house itself first, then what was built on to it, each with a roof of its own
    const parts = b.q && partsOf(b, poly); let done = 0;
    if (parts) { for (const [i, t] of parts.entries()) if (this.piece({ ...b, p: t.p, e: t.e, h: t.h, r: t.r, _axis: t.axis, _part: t, _parts: parts, _whole: b, _way: t.main && i ? anotherWay(b, i) : b._way }, t.p, obbAxis(t.p, t.axis[0], t.axis[1]), sg, f.n)) done++; } else if (this.piece({ ...b, p: poly, _whole: b }, poly, O, sg, f.n)) done++;
    if (done) this.count++; return done > 0;
  }

  // one block with one roof: a house, a row of houses, or something that leans against one
  piece(b, poly, O, sg, front) {
    const way = b._way, wing = b._part && !b._part.main; if (!O || O.hw < 0.55 || O.hl < 0.55) return false;
    if (wing) { this.body(b, front, 1, 0, null); return true; }
    const lengthways = Math.abs(front[0] * O.vx + front[1] * O.vz) > 0.7, L = lengthways ? O.hl * 2 : O.hw * 2;
    const big = Math.abs(polyArea(poly)) > 420, shopRow = b._tc && b.k !== 'pub' && b.k !== 'coop' && !big;
    const n = !lengthways || big ? 1 : shopRow ? Math.max(1, Math.round(L / 5.4)) : way.old || b.k === 'terrace' ? (L < 7.4 ? 1 : Math.max(1, Math.round(L / (way.old ? 4.95 : 5.6)))) : L < 11 ? 1 : L < 18.5 ? 2 : Math.round(L / 7);
    // a row on a hill climbs in steps, house by house
    const y0 = this.hf.sample(O.cx - O.ux * O.hl, O.cz - O.uz * O.hl), y1 = this.hf.sample(O.cx + O.ux * O.hl, O.cz + O.uz * O.hl), dh = y1 - y0;
    if (n > 1 && Math.abs(dh) / n > 0.16 && (b.r || 'flat') !== 'flat' && b.r !== 'lean' && lengthways) {
      const at = poly.map((q) => { const x = q[0] - O.cx, z = q[1] - O.cz; return [x * O.ux + z * O.uz, x * O.vx + z * O.vz]; }), step = way.old || n > 2 ? 1 : 2, steps = [];
      for (let k = 0; k < n; k += step) {
        const u0 = -O.hl + 2 * O.hl * k / n, u1 = -O.hl + 2 * O.hl * Math.min(n, k + step) / n, pc = clipHalfB(clipHalfB(at, 1, 0, u0), -1, 0, -u1); if (pc.length < 3) continue;
        const p = pc.map(([u, v]) => [O.cx + u * O.ux + v * O.vx, O.cz + u * O.uz + v * O.vz]); let base = 1e9; for (const q of p) base = Math.min(base, this.hf.sample(q[0], q[1]));
        const e = Math.max(Math.min(b.e, 4.6), b.e - Math.abs(dh) * 0.85); if (Math.abs(polyArea(p)) > 8) steps.push([{ ...b, p, b: base, e, h: e + b.h - b.e, r: 'gabled', _axis: [O.ux, O.uz], _wave: null }, k]);
      }
      if (b._part) { b._part.steps = steps.map((q) => q[0]); sink(b, this.hf); } for (const [q, k] of steps) this.body(q, front, Math.min(step, n - k), k, [k > 0, k + step < n]);
    } else this.body(b, front, n, 0, [false, false]);
    return true;
  }

  // the walls of a footprint and what they look at. cut: the ends where a row was cut into houses are shared walls
  walls(b, poly, sg, cut) {
    const own = b._whole || b, out = [];
    poly.forEach((P, i) => {
      const Q = poly[(i + 1) % poly.length], ex = Q[0] - P[0], ez = Q[1] - P[1], l = Math.hypot(ex, ez); if (l < 0.05) return; const nx = sg * ez / l, nz = -sg * ex / l, A = sg > 0 ? Q : P, W = new Wall(A[0], A[1], nz, -nx, l, b.b);
      let hit = 0, into = null, near = 0, cover = 99; for (const f of [0.15, 0.5, 0.85]) { for (const o of [0.12, 0.4, 0.75]) { const p = W.at(l * f, 0, o), nb = this.bIdx.find(p[0], p[2]); if (nb && nb !== own) { hit++; break; } const t = b._parts && partAt(b, p[0], p[2]); if (t) { near++; into = t; cover = Math.min(cover, t.r === 'lean' || t.r === 'flat' ? t.h : t.e + 0.6 * (t.h - t.e)); break; } } }
      let role = SIDE; if (hit === 3 || (hit === 2 && l < 3)) role = PARTY; else if (hit + near === 3 && near && into.e > b.e - 0.4) role = INNER; if (cut && l > 1.5) for (const [on, s] of [[cut[0], -1], [cut[1], 1]]) if (on && (nx * cut[2] + nz * cut[3]) * s > 0.98) role = PARTY;
      out.push({ W, i, role, street: 99, into: near === 3 ? into : null, cover: near === 3 ? cover : 0 });
    });
    return out;
  }
  streetAhead(W, b) {
    const own = b._whole || b; for (const d of [1.2, 3.5, 6, 9, 13, 18, 24]) { const p = W.at(W.L / 2, 0, d), nb = this.bIdx.find(p[0], p[2]); if (nb && (d > 1.3 || nb !== own)) return 99; if (this.roadIdx.query(p[0], p[2], 0, named, this.q)) return d; } return 99;
  }

  body(b, front, n, first, cut) {
    const { hf } = this, way = b._way, poly = b.p, A = polyArea(poly), sg = A > 0 ? 1 : -1, own = b._whole || b, base = b.b; let S = roofShape(b, poly);
    const [cx, cz] = S.mid, R = (i) => hash2(cx * 1.37 + i * 17.17, cz * 0.91 - i * 7.7), { G, W: glass, J } = this.cell(cx, cz), kind = Math.max(0, KINDS.indexOf(b.k)), seed = Math.floor(R(0) * 255), uvOf = (O) => (x, z) => { const dx = x - O.cx, dz = z - O.cz; return [dx * O.ux + dz * O.uz, dx * O.vx + dz * O.vz]; };
    // no ridge is quite straight: old timbers sag between the walls that carry them, and one end has settled more than the other
    const part = b._part, main = !part || part.main, wave = S.roof === 'gabled' && this.level < 2 ? waveOf(b, S.O, old0(way), R) : null, slate = (S) => (wave && S.roof === 'gabled' ? (u, v) => S.at(u, v) + wave.at(u) * Math.max(0, 1 - (v > 0 ? v / S.w1 : -v / S.w2)) : S.at);
    const edges = this.walls(b, poly, sg, cut && (cut[0] || cut[1]) ? [cut[0], cut[1], S.O.ux, S.O.uz] : null), within = edges.filter((e) => e.role === INNER);
    if (within.length) {   // against a higher part of the same house, as far as its walls go: but what about the roofs?
      const look = () => { let near = 0; for (const e of within) { e.meet = meets(e.W, b, slate(S), uvOf(S.O), this.bIdx); if (e.meet.gap <= 0.3 && !e.meet.eaves) near = Math.max(near, e.meet.gap); } return near; }, near = look();
      if (near && (S.roof === 'gabled' || S.roof === 'hipped')) { S = roofShape({ ...b, h: S.H - near - 0.03 }, poly); look(); }   // two ridges as good as equally high: the survey is not that exact
      for (const e of within) if (e.meet.gap > 0) { e.role = SIDE; e.over = true; }
    }
    const { O, H, E, roof, w1, w2, s1, s2, s, low } = S, k = O.hl - O.hw, eave = base + E, code = (c) => c + (way.old ? 16 : 0) + 32 * way.look, cF = code(way.c), cS = code(way.side), uv = uvOf(O), xz = (u, v) => [O.cx + u * O.ux + v * O.vx, O.cz + u * O.uz + v * O.vz], top = slate(S);
    const stone = stoneOf(way), old = way.old, lengthways = Math.abs(front[0] * O.vx + front[1] * O.vz) > 0.7, pavement = b._tc && b.k !== 'pub' && b.k !== 'coop' && E > 3.0;
    for (const e of edges) { if (e.role >= PARTY || e.over) continue; const c = e.W.nx * front[0] + e.W.nz * front[1]; e.role = c > 0.75 ? FRONT : c < -0.75 ? BACK : SIDE; if (e.role !== BACK) e.street = this.streetAhead(e.W, b); }
    const inner = poly.map((q, i) => { const a = poly[(i + poly.length - 1) % poly.length], c = poly[(i + 1) % poly.length]; return ((q[0] - a[0]) * (c[1] - q[1]) - (q[1] - a[1]) * (c[0] - q[0])) * sg > 0; });
    const dark = (x, z) => { let ao = 1; for (let i = 0; i < poly.length; i++) if (inner[i]) { const d = Math.hypot(x - poly[i][0], z - poly[i][1]); if (d < 1.6) ao = Math.min(ao, 0.45 + 0.55 * d / 1.6); } const nb = this.bIdx.find(x + 0.01, z + 0.01, 0.6); if (nb && nb !== own) ao = Math.min(ao, 0.6); return ao; };
    const ground = (W, u, o = 0.5) => { const p = W.at(clamp(u, 0, W.L), 0, o); return hf.sample(p[0], p[2]) - base; };
    const ctx = { b, own, way, G, glass, J, R, base, E, H, eave, kind, seed, stone, ground, roof, s, s1, s2, w1, w2, main, wave, low };

    // ---- walls
    let F0 = 0;   // the floor behind the front door
    for (const e of edges) if ((e.role === FRONT || (!main && e.role < PARTY && !e.over)) && e.W.L > (main ? 2 : 1)) { let g = -9; for (const f of [0.1, 0.35, 0.65, 0.9]) g = Math.max(g, ground(e.W, e.W.L * f)); F0 = Math.max(F0, g); } F0 = clamp(F0 + (old ? 0.14 + 0.2 * R(3) : 0.14), 0.05, Math.max(0.1, E - 2.0));
    const deep = (W) => Math.min(-1.5, ground(W, 0, 0) - 0.6, ground(W, W.L, 0) - 0.6);
    for (const e of edges) {
      // a wall inside the house: plain and dark. Two parts never meet to the centimetre, and without it the sky would shine through the joint
      if (e.role === INNER) { e.line = [[0, E], [e.W.L, E]]; e.low = E; e.holes = []; this.band(G, e.W, { c: cS, kind, seed, eave, base, L: e.W.L, surf: S_PLAN, off: 0, ao: () => 0.5 }, 0, e.W.L, deep(e.W), Math.min(E, e.meet.foot - 0.03), []); continue; }
      const W = e.W, L = W.L, a = uv(...[W.at(0, 0)].map((p) => [p[0], p[2]])[0]), c = uv(...[W.at(L, 0)].map((p) => [p[0], p[2]])[0]), I = { c: e.role === FRONT ? cF : cS, kind, seed, eave, base, L, surf: S_PLAN, off: e.role === PARTY ? -0.015 : 0, ao: null };
      const a0 = dark(...[W.at(0, 0)].map((p) => [p[0], p[2]])[0]), a1 = dark(...[W.at(L, 0)].map((p) => [p[0], p[2]])[0]); I.ao = (u) => { const l = Math.min(1, u / 1.6), r = Math.min(1, (L - u) / 1.6); return Math.min(a0 + (1 - a0) * l, a1 + (1 - a1) * r); };
      // the line of the top of the wall: level under the eaves, a gable at the ends
      const ts = [0, 1], cutAt = (x, y, z) => { const p = x * a[0] + y * a[1] - z, q = x * c[0] + y * c[1] - z; if ((p > 0) !== (q > 0) && Math.abs(p - q) > 1e-9) ts.push(p / (p - q)); };
      if (roof === 'gabled' || roof === 'hipped') cutAt(0, 1, 0); if (roof === 'hipped') { cutAt(1, -1, k); cutAt(1, 1, k); cutAt(-1, -1, k); cutAt(-1, 1, k); } ts.sort((x, y) => x - y);
      const line = ts.map((t) => [t * L, top(a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t)]), low = Math.min(...line.map((q) => q[1])); e.line = line; e.low = low; if (Math.max(...line.map((q) => q[1])) > low + 0.5) I.eave = base + H + 1.5;   // no gutter over a gable: no dirt that runs down from one
      const upper = !!e.over, holes = e.role === PARTY || upper || L < 1.3 || low < 2 ? [] : this.openings(e, { ...ctx, a, c, O, lengthways, n, first, F0, pavement });
      e.holes = holes; if (!holes.length && old && e.role === SIDE && !upper) this.ghost(W, I, own, low, ground);
      // stretches of wall that belong to different houses: each has a face of its own
      let sec = [{ u0: 0, u1: L, I, stone, way }]; const homes = e.each && b.k !== 'pub' && !b._tc && b.k !== 'coop', faceAt = (i) => faceOf(way, hash2(own.p[0][0] * 1.7 + (first + i) * 3.31, own.p[0][1] * 0.9 - (first + i) * 5.7), hash2(own.p[0][0] + (first + i) * 1.9, own.p[0][1] * 1.3), hash2(own.p[0][0] * 0.3 - (first + i) * 2.3, own.p[0][1])), dressed = (u0, u1, f) => ({ u0, u1, stone: f ? stoneOf(f) : stone, way: f || way, I: f ? { ...I, c: codeOf(f.c, f) } : I });
      if (homes && e.role < SIDE && e.each.length > 1 && !e.shopHoles) { sec = e.each.map(([p, q, i], j, l) => dressed(j ? l[j - 1][1] : 0, j + 1 < l.length ? q : L, faceAt(i))); for (let j = sec.length - 1; j > 0; j--) if (sec[j].I === I && sec[j - 1].I === I) { sec[j - 1].u1 = sec[j].u1; sec.splice(j, 1); } }
      else if (homes && e.role === FRONT && n === 1 && own._joined) sec = [dressed(0, L, faceAt(0))];
      else if (e.role === SIDE && main && !upper && !I.sign && old && !way.rend && hash2(W.x * 0.3, W.z * 0.7) < 0.24) sec = [dressed(0, L, { ...way, c: hash2(W.x, W.z) < 0.45 ? 7 : hash2(W.x, W.z) < 0.75 ? 6 : 10, stone: false, rend: true, trim: 0 })];   // an end wall that let the rain in, rendered over
      if (sec.length > 1 || sec[0].I !== I) for (const h of holes) { const s = sec.find((q) => h.u0 + h.u1 < 2 * q.u1) || sec[0]; if (s.I !== I) h.paint = s.way.trim; }
      // storeys: every one is a band of wall between its windows' heads and the sills of the next
      const levels = [...new Set(holes.map((h) => h.fl))].sort((x, y) => x - y), foot = deep(W); let y = foot; const rect = holes.filter((h) => !h.gable);
      levels.filter((f) => rect.some((h) => h.fl === f)).forEach((f, i, all) => {
        const hs = rect.filter((h) => h.fl === f), up = i + 1 < all.length ? rect.filter((h) => h.fl === all[i + 1]) : null, hi = Math.max(...hs.map((h) => h.y1)), y1 = up ? (hi + Math.min(...up.map((h) => h.y0))) / 2 : Math.max(low, hi + 0.02); for (const s of sec) this.band(G, W, s.I, s.u0, s.u1, y, y1, sec.length > 1 ? hs.filter((h) => h.u0 + h.u1 >= 2 * s.u0 && h.u0 + h.u1 < 2 * s.u1) : hs); y = y1;
      }); if (y < low - 0.001) for (const s of sec) this.band(G, W, s.I, s.u0, s.u1, y, low, []);
      const over = [[0, low], [L, low], ...line.slice().reverse()].filter((q, i, l) => i < 2 || q[1] > low + 0.012);
      if (over.length > 2) {
        const g = holes.find((h) => h.gable); let parts = [over];
        if (g) { const u0 = g.u0 - 0.4, u1 = g.u1 + 0.4, y1 = g.y1 + 0.3, mid = clipHalf(clipHalf(over, 1, 0, u0), -1, 0, -u1); this.band(G, W, sec[0].I, u0, u1, low, y1, [g]); parts = [clipHalf(over, -1, 0, -u0), clipHalf(over, 1, 0, u1), clipHalf(mid, 0, 1, y1)]; }
        G.O = I.sign ? I.sign.O : [0, 0, 0, 0]; G.S = I.sign ? I.sign.S : [0, 0, 0, 0];
        for (const p of parts) { if (p.length < 3) continue; const id = p.map((q) => { G.ao = I.ao(q[0]); const w = W.at(q[0], q[1] <= low + 1e-6 ? low - SAME : q[1], I.off); return G.v(w[0], w[1], w[2], W.nx, 0, W.nz, q[0], L, base, eave, sec[0].I.c, kind, S_PLAN, seed); }); for (let i = 1; i + 1 < id.length; i++) G.idx.push(id[0], id[i], id[i + 1]); }
      }
      if (e.role === FRONT) porch(this, e, { ...ctx, F0 });
      for (const h of holes) { const s = sec.length > 1 ? sec.find((q) => h.u0 + h.u1 < 2 * q.u1) || sec[0] : sec[0]; this.fit(h, W, s.I, { ...ctx, F0, stone: s.stone, way: s.way }); }
      if (e.role === SIDE && !upper && !part?.porch) endWall(this, e, { ...ctx, F0, stone: sec[0].stone }, sec[0].I);
    }
    this.roofOver(b, { ...ctx, O, front, poly, edges, sg, k, top, uv, xz, n, first, cut, lengthways, F0 });
  }

  // a stretch of wall between two heights with its windows and doors cut out; every corner knows the opening it belongs to
  band(G, W, I, u0, u1, y0, y1, holes) {
    const pt = (u, y) => { G.ao = I.ao ? I.ao(u) : 1; const p = W.at(u, y, I.off || 0); return G.v(p[0], p[1], p[2], W.nx, 0, W.nz, u, I.L, I.base, I.eave, I.c, I.kind, I.surf, I.seed); }, hs = holes.slice().sort((a, b) => a.u0 - b.u0), lo = y0 - SAME, hi = y1 + SAME;
    if (!hs.length) { G.O = I.sign ? I.sign.O : [0, 0, 0, 0]; G.S = I.sign ? I.sign.S : [0, 0, 0, 0]; const q = [pt(u0, lo), pt(u1, lo), pt(u1, hi), pt(u0, hi)]; G.idx.push(q[0], q[1], q[2], q[0], q[2], q[3]); return; }
    hs.forEach((h, i) => {
      const a = i ? (hs[i - 1].u1 + h.u0) / 2 - SAME : u0, b = i + 1 < hs.length ? (h.u1 + hs[i + 1].u0) / 2 + SAME : u1, us = [a, Math.max(a, h.u0), Math.min(b, h.u1), b], ys = [lo, Math.max(lo, h.y0), Math.min(hi, h.y1), hi];
      G.O = [h.u0, h.y0, h.u1, h.y1].map((v) => Math.round(v * 100)); G.S = [h.head || 0, h.sill || 0, h.paint || 0, 0]; const id = ys.map((y) => us.map((u) => pt(u, y))); G.only(1);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { if ((r === 1 && c === 1) || us[c + 1] - us[c] < 1e-4 || ys[r + 1] - ys[r] < 1e-4) continue; G.idx.push(id[r][c], id[r][c + 1], id[r + 1][c + 1], id[r][c], id[r + 1][c + 1], id[r + 1][c]); }
      G.only(2); G.idx.push(id[0][0], id[0][3], id[3][3], id[0][0], id[3][3], id[3][0]); G.only(0);   // from afar the wall goes on behind the window, which then stands on it (glass.js)
    });
  }

  // an old painted advertisement on a blank gable that faces the oncoming rider, never two close together
  ghost(W, I, b, low, ground) {
    if (this.ghosts.length >= 12 || W.L < 5.4 || low < 4.3 || !(b._dr < 22) || !b._rt || W.nx * b._rt[0] + W.nz * b._rt[1] > -0.4) return; const m = W.at(W.L / 2, 0); if (this.ghosts.some((g) => Math.hypot(g[0] - m[0], g[1] - m[2]) < 105)) return;
    for (const f of [0.25, 0.75]) for (const o of [1.5, 4, 6.5]) { const p = W.at(W.L * f, 0, o); if (this.bIdx.find(p[0], p[2])) return; }   // something stands in front of it
    const g = Math.max(0, ground(W, W.L / 2, 1)), w = Math.min(W.L - 1.3, 7.2, (low - g - 1.5) * SIGN_ASPECT), h = w / SIGN_ASPECT, y = Math.min(low - h - 0.3, g + 2.3), u = (W.L - w) / 2; if (w < 3.6) return;
    I.sign = { O: [u, y, u + w, y + h].map((v) => Math.round(v * 100)), S: [250, (this.ghosts.length * 3 + 2) % SIGNS, 0, 0] }; this.ghosts.push([m[0], m[2], I.sign.S[1]]);
  }

  // where the windows and doors of a wall are
  openings(e, x) {
    const { W, role } = e, L = W.L, { way, E, F0, R, b, a, c, O, n, first, ground, lengthways } = x, old = way.old, list = [], rise = E - F0, tall = e.low - F0;
    let lower = 0;   // how far this house's ground floor lies under the highest one: on a hill every door stands at the height of the street in front of it
    const add = (fl, u, w, y0, y1, o = {}) => {
      const h = { fl, u0: u - w / 2, u1: u + w / 2, y0: F0 + y0 + (fl ? 0 : lower), y1: F0 + y1 + (fl ? 0 : lower), low: fl ? 0 : lower, t: P_WINDOW, st: way.win, d: old ? 0.13 : 0.085, head: way.head, sill: 1, paint: way.trim, ...o }; if (h.y1 > e.low - 0.16 && !h.gable) h.y1 = e.low - 0.16;
      if (h.u0 < 0.16 || h.u1 > L - 0.16 || h.y1 - h.y0 < 0.42 || w < 0.35) return null; for (const q of list) if (q.fl === fl && h.u0 < q.u1 + 0.22 && h.u1 > q.u0 - 0.22) return null;
      const g = ground(W, u); if (h.t === P_DOOR && role === FRONT) { const over = h.y0 - g - 0.56; if (over > 0) { h.y0 -= over; h.y1 -= over; } }   // three steps at most
      if (h.t !== P_DOOR && h.t !== P_SHOP && h.t !== P_SHOPDOOR && h.t !== P_GARAGE && h.t !== P_PATIO && h.y0 < g + 0.28) { h.y0 = g + 0.34; if (h.y1 - h.y0 < 0.5) return null; }
      const p = W.at(u, 0, 0.9), nb = this.bIdx.find(p[0], p[2], 0.25); if (nb && nb !== x.own && h.y0 < (nb.h || 5) - (x.base - nb.b)) return null; if (b._parts) for (const f of [-0.6, 0, 0.6]) { const q = W.at(u + f * w, 0, 0.5), t = partAt(b, q[0], q[2]); if (t && y0 < (t.r === 'lean' ? t.h : t.e + 0.7 * (t.h - t.e)) + 0.15) return null; }   // something is built on to the wall here
      list.push(h); return h;
    };
    if (!x.main) { this.wingWall(e, x, add); return list; }
    // heights over the floor of each storey
    const cottage = rise < 5.0, storeys = tall < 3.7 ? 1 : tall < 7.3 ? 2 : tall < 9.9 ? 3 : Math.min(6, Math.round(tall / 3)), up = (f) => (old ? 2.78 : 2.62) * f, sill = old ? 0.76 : 0.92, high = old ? (cottage ? 2.12 : 2.34) : 2.16;
    const upper = (f) => { const last = f === storeys - 1, h1 = last ? Math.min(up(f) + 2.16, tall - (old ? 0.34 : 0.30)) : up(f) + 2.12; return [Math.max(h1 - (old ? (f > 1 ? 1.15 : 1.42) : 1.18), (f === 1 ? high : up(f - 1) + 2.12) + 0.62), h1]; };
    const window2 = (fl, u, w, y0, y1, o) => { if (way.pair && w > 0.8 && w < 1.3) { const q = 0.70; if (add(fl, u - q / 2 - 0.07, q, y0, y1, { ...o, twin: -1, post: true })) add2(fl, u + q / 2 + 0.07, q, y0, y1, { ...o, twin: 1 }); } else add(fl, u, w, y0, y1, o); }, add2 = (fl, u, w, y0, y1, o) => { const q = list[list.length - 1]; list.pop(); const h = add(fl, u, w, y0, y1, o); if (h) { list.push(q); h.mate = q; } else { q.twin = 0; q.post = false; list.push(q); } };
    const each = [];   // the houses along this wall: where they start and end on it
    if ((role === FRONT || role === BACK) && lengthways && Math.abs(c[0] - a[0]) > L * 0.5) for (let i = 0; i < n; i++) { const s0 = -O.hl + 2 * O.hl * i / n, s1 = -O.hl + 2 * O.hl * (i + 1) / n, t = (v) => (v - a[0]) / (c[0] - a[0]) * L, p = clamp(Math.min(t(s0), t(s1)), 0, L), q = clamp(Math.max(t(s0), t(s1)), 0, L); if (q - p > 1.6) each.push([p, q, first + i, t(s1) < t(s0)]); }
    else each.push([0, L, first, false]);
    e.each = each;

    if (role === FRONT && x.pavement && this.shopWall(e, x)) { const m = Math.max(1, Math.round(L / 5.4)), w = L / m; for (let i = 0; i < m; i++) this.shop(e, x, i * w, w, i, m, add, storeys); return list.concat(e.shopHoles || []); }
    if (role === FRONT && b.k === 'pub') this.pubs.push({ x: W.at(L / 2, 0)[0], z: W.at(L / 2, 0)[2], y: x.base, nx: W.nx, nz: W.nz, tx: W.tx, tz: W.tz, w: L, E, qinn: !!b._qinn });
    const seen = role === SIDE && e.street < 12, big = L > 15 && n === 1;
    for (const [p, q, i, back] of each) {
      if (role === FRONT) { let g = -9; for (const f of [0.08, 0.5, 0.92]) g = Math.max(g, ground(W, p + (q - p) * f, 0.6)); lower = g + 0.16 - F0; if (lower > -0.3) lower = 0; }
      const w = q - p, r = (j) => hash2(R(1) * 91 + i * 7.31 + j * 3.7, R(2) * 57 - i * 1.7 + j), flip = (i + (R(5) < 0.5 ? 1 : 0)) % 2 === (back ? 1 : 0), at = (f) => p + w * (flip ? 1 - f : f), st = way.same ? way.win : pickFrom([way.win, way.win, old ? 3 : 4, old ? 0 : 5], r(1));
      const door = { t: P_DOOR, st: Math.floor(r(2) * 255), col: x.b._doors ? x.b._doors[(i * 2 + Math.floor(r(3) * 3)) % 6] : DOORS[0], sill: 0, d: old ? 0.2 : 0.14, hood: way.hood, house: i }, dh = old ? (rise < 4.6 ? 2.04 : 2.44) : 2.08, y2 = storeys > 1 ? upper(1) : null, W1 = old ? 1.08 : 1.7;
      if (role === FRONT || (seen && !old)) {
        if (big || b.k === 'residential' && w > 13) {   // flats, offices: even rows of windows
          const m = Math.max(2, Math.round(w / 3.1)); for (let j = 0; j < m; j++) { const u = p + w * (j + 0.5) / m, mid = Math.floor(m / 2) === j; if (mid && role === FRONT) add(0, u, 1.05, 0, dh, door); else add(0, u, Math.min(1.5, w / m - 0.8), sill, high, { st: old ? way.win : 5 }); for (let f = 1; f < storeys; f++) { const [y0, y1] = upper(f); add(f, u, Math.min(old ? 1.1 : 1.5, w / m - 0.8), y0, y1, { st: old ? way.win : 5 }); } }
        } else if (old) {
          if (w < 6.7) {   // one door, one window, two windows above exactly over them
            const uD = p + clamp(w * 0.27, 0.86, w * 0.4), uW = p + w * (w < 4.4 ? 0.70 : 0.68), D = flip ? p + q - uD : uD, V = flip ? p + q - uW : uW; if (w > 2.7) add(0, D, 0.98, 0, dh, door);
            if (w > 3.6) { if (way.bay && w > 4.3) this.bayAt(list, V, Math.min(2.3, w * 0.48), F0 + lower, way.bay, tall, st, r(4)); else window2(0, V, Math.min(way.pair ? 1.2 : W1 + 0.12 * r(6), w * 0.29), sill, high, { st }); }
            for (let f = 1; f < storeys; f++) { const [y0, y1] = upper(f); if (w > 3.5) add(f, D, Math.min(0.94, w * 0.22), y0, y1, { st }); window2(f, w > 3.5 ? V : p + w / 2, Math.min(W1 - 0.06, w * 0.27), y0, y1, { st }); }
          } else { const m = w < 10.5 ? 3 : 2 * Math.round(w / 5.4) + 1; for (let j = 0; j < m; j++) { const u = p + w * (j + 0.5) / m, mid = j === (m - 1) / 2; if (mid) add(0, u, 1.02, 0, dh, door); else if (way.bay && m === 3) this.bayAt(list, u, 2.2, F0 + lower, way.bay, tall, st, r(4)); else window2(0, u, W1 + 0.08, sill, high, { st }); for (let f = 1; f < storeys; f++) { const [y0, y1] = upper(f); if (mid) add(f, u, 0.92, y0, y1, { st }); else window2(f, u, W1, y0, y1, { st }); } } }
        } else if (w < 8.6) {   // half of a pair
          const D = at(0.19), V = at(0.63), wide = Math.min(2.35, w * 0.40); add(0, D, 0.98, 0, dh, door); if (way.bay && w > 5) this.bayAt(list, V, Math.min(2.5, w * 0.42), F0 + lower, way.bay, tall, st, r(4)); else add(0, V, wide, 0.82, high, { st: 5 });
          for (let f = 1; f < storeys; f++) { const [y0, y1] = upper(f); add(f, D, 0.78, y0 + 0.1, y1, { st: 4 }); if (!(way.bay === 2 && w > 5)) add(f, V, Math.min(1.9, w * 0.33), y0, y1, { st: 5 }); }
        } else {   // on its own: a door between two windows, or with the garage built in
          const gar = !flip && r(7) < 0.42 && w > 9.4 && !seen; if (role === FRONT) add(0, at(0.5), 1.0, 0, dh, door); if (gar) add(0, at(0.2), 2.3, 0, 2.1, { t: P_GARAGE, st: Math.floor(r(8) * 255), col: pickFrom([WHITE, WHITE, [0.10, 0.045, 0.02], [0.03, 0.035, 0.04]], r(9)), sill: 0, d: 0.12 }); else if (way.bay) this.bayAt(list, at(0.2), 2.4, F0 + lower, way.bay, tall, st, r(4)); else add(0, at(0.2), 2.1, 0.82, high, { st: 5 });
          if (way.bay && !gar) this.bayAt(list, at(0.8), 2.4, F0 + lower, way.bay, tall, st, r(4)); else add(0, at(0.8), 2.1, 0.82, high, { st: 5 });
          for (let f = 1; f < storeys; f++) { const [y0, y1] = upper(f); if (!(way.bay === 2)) { add(f, at(0.2), 1.75, y0, y1, { st: 5 }); add(f, at(0.8), 1.75, y0, y1, { st: 5 }); } add(f, at(0.5), 0.9, y0 + 0.05, y1, { st: 4 }); }
        }
      } else if (role === BACK) {
        add(0, at(0.24), 0.94, 0, 2.06, { ...door, hood: 0, d: 0.13, col: WHITE, back: true }); if (!old && w > 5 && r(5) < 0.6) add(0, at(0.66), 2.1, 0, 2.08, { t: P_PATIO, sill: 0 }); else add(0, at(0.66), old ? 1.1 : 1.6, sill + 0.1, high, { st: old ? st : 5 });
        for (let f = 1; f < storeys; f++) { const [y0, y1] = upper(f); add(f, at(0.24), old ? 0.62 : 0.85, y0 + 0.2, y1, { st: old ? 0 : 4 }); if (w > 3.6) add(f, at(0.68), old ? 0.98 : 1.6, y0, y1, { st: old ? st : 5 }); } if (big) for (let j = 1; j * 3.2 < w; j++) add(0, p + j * 3.2, 1.2, sill, high, {});
      } else if (L > 3.4) {
        if (seen) for (const f of L > 7 ? [0.27, 0.72] : [0.5]) { add(0, L * f, W1, sill, high, { st }); for (let j = 1; j < storeys; j++) { const [y0, y1] = upper(j); add(j, L * f, W1 - 0.05, y0, y1, { st }); } }
        else { if (!old && r(6) < 0.55) { add(0, L * 0.36, 0.9, 0, 2.06, { ...door, hood: 0, d: 0.1, col: WHITE, back: true }); add(0, L * 0.62, 0.62, 1.1, 2.1, { st: 0 }); } if (L > 8.5) {   // a long one has rooms behind it: a window here and there, in line from floor to floor, no two rows alike
          const m = Math.max(2, Math.round(L / 4.3)); for (let j = 0; j < m; j++) { const u = L * (j + 0.5 + 0.24 * (r(31 + j * 2.9) - 0.5)) / m; for (let f = 0; f < storeys; f++) { if (r(20 + j * 5.3 + f * 1.7) > 0.74) continue; const small = r(40 + j * 3.1 + f * 2.3) < 0.34, [y0, y1] = f ? upper(f) : [sill, high]; add(f, u, small ? 0.62 : old ? 1.0 : 1.35, small ? y0 + 0.35 : y0, y1, { st: small ? (old ? 0 : 4) : st }); } }
        } else if (y2 && r(8) < (old ? 0.3 : 0.75)) add(1, L * (0.42 + 0.2 * r(9)), 0.62, y2[0] + 0.2, y2[1], { st: 4 }); }
      }
    }
    // a small window up in the gable
    { const ridge = e.line.length > 2 ? e.line.reduce((s, q) => (q[1] > s[1] ? q : s)) : null; if (ridge && ridge[1] - e.low > 2.35 && role !== BACK && R(9) < (role === FRONT ? 0.7 : 0.22) && L > 5) add(9, ridge[0], 0.66, e.low - F0 + 0.35, e.low - F0 + 1.3, { gable: true, st: old ? 0 : 4 }); }
    return list;
  }
  // a wing, a lean-to or a garage: a plain wall with what such a room needs
  wingWall(e, x, add) {
    const { W, role } = e, L = W.L, { way, F0, R, b } = x, old = way.old, tall = e.low - F0, r = (j) => hash2(W.x * 0.83 + j * 5.1, W.z * 1.31 - j * 2.7), st = old ? way.win : 4; if (L < (b._part.porch ? 1.1 : 1.7) || tall < 1.9) return;
    if (role === FRONT && tall < 3.7 && L > 2.5 && L < 6.8 && b._part.area < 48 && r(1) < (old ? 0.35 : 0.8)) {   // a garage
      const n = L > 5.2 ? 2 : 1, w = Math.min(2.35, L / n - 0.4), col = pickFrom([WHITE, WHITE, [0.10, 0.045, 0.02], [0.03, 0.035, 0.04], [0.05, 0.10, 0.07]], r(2)); for (let i = 0; i < n; i++) add(0, L * (i + 0.5) / n, w, 0, Math.min(2.08, tall - 0.2), { t: P_GARAGE, st: Math.floor(r(3 + i) * 255), col, sill: 0, d: 0.12 }); return;
    }
    if (b._part.porch) { if (role === FRONT) add(0, L / 2, 0.92, 0, 2.02, { t: P_DOOR, st: Math.floor(r(7) * 255), col: pickFrom([WHITE, WHITE, ...DOORS], r(8)), sill: 0, d: 0.06, hood: 0 }); else add(0, L * 0.52, Math.min(0.72, L - 0.45), 0.95, 1.98, { st: 4 }); return; }
    const n = Math.max(1, Math.round(L / 3.4)), door = role !== FRONT && r(4) < 0.55 ? Math.floor(r(5) * n) : -1, fl = tall < 3.9 ? 1 : 2, u1 = 2.68;
    for (let i = 0; i < n; i++) {
      const u = L * (i + 0.5) / n + (n === 1 ? (r(6) - 0.5) * Math.max(0, L - 2.2) * 0.6 : 0), w = Math.min(old ? 0.98 : 1.45, L / n - 0.55), top = Math.min(2.14, tall - 0.18);
      if (i === door && L / n > 1.35) add(0, u, 0.88, 0, Math.min(2.04, tall - 0.12), { t: P_DOOR, st: Math.floor(r(7) * 255), col: pickFrom([WHITE, WHITE, ...DOORS], r(8)), sill: 0, d: 0.12, hood: 0, back: true }); else if (r(10 + i) < 0.8) add(0, u, w, Math.max(0.85, top - 1.25), top, { st });
      if (fl > 1 && r(20 + i) < 0.85) { const y1 = Math.min(u1 + 2.1, tall - 0.28); if (y1 - u1 > 1.2) add(1, u, w, Math.max(u1 + 0.75, y1 - 1.3), y1, { st }); }
    }
  }
  // a bay window: marked in the list so that nothing else is put there, built in bay()
  bayAt(list, u, w, F0, kind, tall, st, r) { for (const q of list) if (q.fl === 0 && u - w / 2 < q.u1 + 0.15 && u + w / 2 > q.u0 - 0.15) w = Math.min(w, 2 * Math.min(Math.abs(q.u0 - 0.15 - u), Math.abs(u - q.u1 - 0.15))); if (w < 1.4) return; list.push({ fl: 0, u0: u - w / 2 + 0.14, u1: u + w / 2 - 0.14, y0: F0 + 0.02, y1: F0 + 2.3, bay: kind === 2 && tall > 4.6 ? 2 : 1, w, r, st, d: 0.1, t: -1, tall, F: F0 }); }

  shopWall(e, x) { const W = e.W, p = W.at(W.L / 2, 0, 2); return W.L > 3.2 && !!(this.tcIdx && this.tcIdx.query(p[0], p[2], 5, null, this.q)); }

  // what goes into and round an opening
  fit(h, W, I, x) {
    const { G, glass, J, way, stone, F0, ground, R } = x, old = way.old, sd = Math.floor(255 * hash2(h.u0 * 3.1 + I.seed, h.y0 * 1.7 + R(4) * 40));
    if (h.t === P_SHOP || h.t === P_SHOPDOOR) return; if (h.bay) { this.bay(h, W, I, x, sd); return; }
    const w = h.u1 - h.u0, d = h.d, mat = way.trim ? M_WOOD : M_STONE, door = h.t === P_DOOR || h.t === P_GARAGE || h.t === P_PATIO;
    this.reveal(G, W, I, h, !door);
    const room = Math.max(3.1, w * 1.9), left = door ? 0.5 : (room - w) * (0.25 + 0.5 * R(sd)); glass.pane(W, h.u0, h.u1, h.y0, h.y1, d, { type: h.t, st: h.st, seed: sd, frame: way.frame, col: h.col || WHITE, room: [left, room, h.y0 - (F0 + (h.low || 0) + (old ? 2.78 : 2.62) * Math.min(h.fl, 5))], old, back: h.back });
    if (!door) {   // sill: slopes from the frame out over the wall
      const t = old ? 0.12 : 0.06, out = old ? 0.06 : 0.04, m = 0.09, a = h.twin === 1 ? h.u0 - 0.075 : h.u0 - m, b = h.twin === -1 ? h.u1 + 0.075 : h.u1 + m;
      W.run(J, a, b, [[0, h.y0 - t], [out, h.y0 - t], [out, h.y0 - 0.022], [-d, h.y0 + 0.012]], old || way.trim ? stone : mul(stone, 0.96), mat, { open: true, ref: [-0.05, h.y0 - t / 2] });
      if (h.post) W.box(J, h.u1, h.u1 + 0.14, h.y0, h.y1, -d, 0.004, stone, mat, 'tb');
    } else if (h.t !== P_PATIO) {   // steps down to the path
      const g = ground(W, (h.u0 + h.u1) / 2, 0.35), n = h.t === P_GARAGE ? 0 : Math.min(6, Math.round((h.y0 - g) / 0.17)); W.box(J, h.u0 - 0.02, h.u1 + 0.02, h.y0 - 0.14, h.y0 + 0.012, -d - 0.02, 0.03, mul(PAINTS[0], 0.92), M_STONE, 'b');
      for (let i = 0; i < n; i++) W.box(J, h.u0 - 0.12, h.u1 + 0.12, Math.min(h.y0 - 0.17 * (i + 1) - 0.25, ground(W, h.u0 - 0.12, 0.3 + 0.28 * i) - 0.1, ground(W, h.u1 + 0.12, 0.3 + 0.28 * i) - 0.1), h.y0 - 0.17 * (i + 1) + 0.15, 0, 0.30 + 0.28 * i, mul(PAINTS[0], 0.86 + 0.08 * R(i + 20)), M_STONE, 'b');
    }
    if (h.t === P_PATIO || h.t === P_GARAGE) return;
    const rich = this.level < 2 && !h.back;
    if (h.head === 1 && rich) {   // painted lintel with a low point and two drops
      const a = h.u0 - 0.13, b = h.u1 + 0.13, m = (a + b) / 2, y = h.y1; W.plate(J, [[a, y], [b, y], [b, y + 0.17], [m, y + 0.27], [a, y + 0.17]], 0, 0.045, stone, M_WOOD); for (const [p, q] of [[a, a + 0.10], [b - 0.10, b]]) W.box(J, p, q, y - 0.11, y + 0.02, 0, 0.038, stone, M_WOOD, 't');
    } else if (h.head === 4 && rich && !h.gable) {   // moulded frame round it, with a little cornice
      const a = h.u0, b = h.u1, y = h.y1, y0 = door ? h.y0 : h.y0 - 0.02, k = 0.13; W.box(J, a - k, a, y0, y, 0, 0.04, stone, mat, 'b'); W.box(J, b, b + k, y0, y, 0, 0.04, stone, mat, 'b'); W.box(J, a - k, b + k, y, y + k, 0, 0.045, stone, mat);
      W.run(J, a - k - 0.05, b + k + 0.05, [[0, y + k], [0.05, y + k], [0.09, y + k + 0.045], [0.09, y + k + 0.07], [0, y + k + 0.09]], stone, mat);
    } else if (h.head === 2 && !h.gable) {   // flat arch: covers the corners of the opening
      const a = h.u0 - 0.10, b = h.u1 + 0.10, y = h.y1, rs = Math.min(0.17, w * 0.15), N = 8, lo = [], hi = []; for (let i = 0; i <= N; i++) { const t = i / N, c = 1 - (2 * t - 1) ** 2; lo.push([h.u0 - 0.02 + (w + 0.04) * t, y - rs + rs * c]); hi.push([a + (b - a) * t, y - rs + 0.23 + rs * c]); }
      for (let i = 0; i < N; i++) W.plate(J, [lo[i], lo[i + 1], hi[i + 1], hi[i]], -d, 0.03, stone, mat);
    }
    if (door && h.t === P_DOOR && rich) {
      const c = (h.u0 + h.u1) / 2, y = h.y1;
      if (old && h.head !== 4 && R(31) < 0.6) for (const [p, q] of [[h.u0 - 0.15, h.u0], [h.u1, h.u1 + 0.15]]) W.box(J, p, q, h.y0 - 0.1, y, 0, 0.022, stone, mat, 'b');
      if (h.hood === 1) { W.run(J, c - 0.82, c + 0.82, [[0, y + 0.24], [0.33, y + 0.24], [0.36, y + 0.28], [0.40, y + 0.30], [0.40, y + 0.35], [0, y + 0.40]], stone, mat); for (const u of [c - 0.70, c + 0.70]) W.run(J, u - 0.055, u + 0.055, [[0, y - 0.08], [0.07, y - 0.04], [0.11, y + 0.08], [0.24, y + 0.19], [0.27, y + 0.24], [0, y + 0.24]], stone, mat); }
      else if (h.hood === 2) { const z = 0.78, p = c - 0.86, q = c + 0.86, k = 0.45, tile = way.roof === 0 ? [0.095, 0.10, 0.11] : [0.15, 0.085, 0.06]; const n = Math.hypot(z, k); J.far = true; J.quad(W.at(p, y + 0.22, z), W.at(q, y + 0.22, z), W.at(q, y + 0.22 + k, 0), W.at(p, y + 0.22 + k, 0), [W.nx * k / n, z / n, W.nz * k / n], tile, M_TILE); J.far = false; W.box(J, p, q, y + 0.08, y + 0.22, z - 0.03, z, WHITE, M_WOOD, 't'); J.quad(W.at(p, y + 0.09, 0), W.at(q, y + 0.09, 0), W.at(q, y + 0.09, z), W.at(p, y + 0.09, z), [0, -1, 0], WHITE, M_WOOD, 0.6); for (const u of [p, q]) { J.face([W.at(u, y + 0.09, 0), W.at(u, y + 0.09, z), W.at(u, y + 0.22, z), W.at(u, y + 0.22 + k, 0)].map((g) => J.v(g[0], g[1], g[2], W.tx * (u < c ? -1 : 1), 0, W.tz * (u < c ? -1 : 1), WHITE, M_WOOD)), [W.tx * (u < c ? -1 : 1), 0, W.tz * (u < c ? -1 : 1)]); } for (const u of [p + 0.1, q - 0.1]) { W.box(J, u - 0.035, u + 0.035, y - 0.55, y + 0.09, 0, 0.07, WHITE, M_WOOD); const a = W.at(u, y - 0.5, 0.05), b = W.at(u, y + 0.07, z - 0.12), t = 0.035; J.face([[a, -t], [a, t], [b, t], [b, -t]].map(([g, o]) => J.v(g[0] + W.tx * o, g[1], g[2] + W.tz * o, W.nx * 0.6, -0.8, W.nz * 0.6, WHITE, M_WOOD, 0.8)), [W.nx * 0.6, -0.8, W.nz * 0.6]); } }
      else if (h.hood === 3) { W.box(J, c - 0.85, c + 0.85, y + 0.12, y + 0.27, 0, 0.72, WHITE, M_WOOD); W.box(J, c - 0.89, c + 0.89, y + 0.27, y + 0.30, 0, 0.76, LEAD, M_LEAD); }
      if (R(33) < 0.45) { const u = h.u1 + 0.24, y2 = h.y0 + 1.85; W.box(J, u - 0.045, u + 0.045, y2, y2 + 0.17, 0.02, 0.12, IRON, M_IRON); W.box(J, u - 0.03, u + 0.03, y2 + 0.03, y2 + 0.14, 0.03, 0.125, [0.55, 0.47, 0.30], M_WOOD, 'tb'); }
    }
  }
  // the thickness of the wall round an opening
  reveal(G, W, I, h, noSill) {
    G.only(1); const d = h.d, o = I.off || 0; G.O = [h.u0, h.y0, h.u1, h.y1].map((v) => Math.round(v * 100));
    const v = (u, y, t, w, nx, ny, nz) => { G.S = [h.head || 0, h.sill || 0, h.paint || 0, Math.round(t * 100)]; G.ao = 1 - 0.45 * Math.min(1, t / Math.max(d, 0.05)); const p = W.at(u, y, o - t); return G.v(p[0], p[1], p[2], nx, ny, nz, w, I.L, I.base, I.eave, I.c, I.kind, S_REVEAL, I.seed); };
    const q = (a) => G.idx.push(a[0], a[1], a[2], a[0], a[2], a[3]), T = [W.tx, 0, W.tz], N = [-W.tx, 0, -W.tz];
    q([v(h.u0, h.y0, d, h.u0 - d, ...T), v(h.u0, h.y0, 0, h.u0, ...T), v(h.u0, h.y1, 0, h.u0, ...T), v(h.u0, h.y1, d, h.u0 - d, ...T)].reverse());
    q([v(h.u1, h.y0, 0, h.u1, ...N), v(h.u1, h.y0, d, h.u1 + d, ...N), v(h.u1, h.y1, d, h.u1 + d, ...N), v(h.u1, h.y1, 0, h.u1, ...N)].reverse());
    q([v(h.u0, h.y1, 0, h.u0, 0, -1, 0), v(h.u1, h.y1, 0, h.u1, 0, -1, 0), v(h.u1, h.y1, d, h.u1, 0, -1, 0), v(h.u0, h.y1, d, h.u0, 0, -1, 0)].reverse());
    if (!noSill) q([v(h.u0, h.y0, 0, h.u0, 0, 1, 0), v(h.u0, h.y0, d, h.u0, 0, 1, 0), v(h.u1, h.y0, d, h.u1, 0, 1, 0), v(h.u1, h.y0, 0, h.u1, 0, 1, 0)].reverse()); G.only(0);
  }

  // three-sided bay window, one storey or two
  bay(h, W, I, x, sd) {
    const { G, glass, J, way, stone, ground, E, R } = x, F0 = h.F, c = (h.u0 + h.u1) / 2, w = h.w, f = w * 0.60, z = 0.62, two = h.bay === 2, old = way.old, paint = old ? stone : WHITE, y1 = F0 + (old ? 2.62 : 2.46), yT = two ? E - 0.06 : y1, foot = Math.min(-0.4, ground(W, c, 0.6) - 0.4), pt = [[c - w / 2, 0], [c - f / 2, z], [c + f / 2, z], [c + w / 2, 0]], lv = two ? [[F0 + 0.72, F0 + 2.22], [F0 + 3.42, Math.min(E - 0.36, F0 + 4.72)]] : [[F0 + 0.72, F0 + 2.28]];
    for (let i = 0; i < 3; i++) {
      const a = W.at(pt[i][0], 0, pt[i][1]), b = W.at(pt[i + 1][0], 0, pt[i + 1][1]), dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz), S = new Wall(a[0], a[2], dx / L, dz / L, L, x.base), m = i === 1 ? 0.075 : 0.07, J2 = { ...I, L, surf: S_BAY, off: 0, ao: null }; let y = foot;
      lv.forEach(([s0, s1], j) => {
        const o = { u0: m, u1: L - m, y0: s0, y1: s1, d: 0.055, head: 0, sill: 0, paint: way.trim, fl: j }, y2 = j + 1 < lv.length ? (s1 + lv[j + 1][0]) / 2 : yT; this.band(G, S, J2, 0, L, y, y2, [o]); y = y2; this.reveal(G, S, J2, o, true); const rm = 3.6; glass.pane(S, o.u0, o.u1, o.y0, o.y1, o.d, { type: P_WINDOW, st: i === 1 ? (old ? 7 : 5) : old ? 0 : 3, seed: (sd + j * 37) % 256, frame: way.frame, col: WHITE, room: [i === 0 ? 0.6 : i === 1 ? (rm - L) / 2 : rm - L - 0.6, rm, o.y0 - F0 - j * 2.7], old });
        S.run(J, -0.03, L + 0.03, [[0, s0 - 0.11], [0.055, s0 - 0.11], [0.055, s0 - 0.03], [-0.05, s0 + 0.012]], paint, way.trim || !old ? M_WOOD : M_STONE, { open: true, ref: [-0.04, s0 - 0.06] });
      });
      S.run(J, -0.04, L + 0.04, [[0, yT - 0.16], [0.03, yT - 0.16], [0.045, yT - 0.05], [0.085, yT - 0.02], [0.085, yT + 0.03], [0, yT + 0.05]], paint, way.trim || !old ? M_WOOD : M_STONE);
    }
    // its roof: leans back against the wall
    const q = [[c - w / 2 - 0.08, 0], [c - f / 2 - 0.05, z + 0.09], [c + f / 2 + 0.05, z + 0.09], [c + w / 2 + 0.08, 0]], up = two ? 0.75 : 0.46, T = [[c - f / 2 + 0.12, 0], [c + f / 2 - 0.12, 0]], lead = way.roof === 0 && old, col = lead ? LEAD : way.roof === 0 ? [0.095, 0.10, 0.11] : [0.15, 0.085, 0.06], mt = lead ? M_LEAD : M_TILE, P = (r, y) => W.at(r[0], y, r[1]), yb = yT + 0.03, yt = yT + up;
    J.far = true; const nf = Math.hypot(z, up); J.quad(P(q[1], yb), P(q[2], yb), P(T[1], yt), P(T[0], yt), [W.nx * up / nf, z / nf, W.nz * up / nf], col, mt); for (const s of [0, 1]) { const g = s ? [q[3], q[2], T[1]] : [q[0], q[1], T[0]], k = s ? 1 : -1; const n = [W.tx * k * 0.5 + W.nx * 0.35, 0.79, W.tz * k * 0.5 + W.nz * 0.35]; J.face([P(g[0], yb), P(g[1], yb), P(g[2], yt)].map((r) => J.v(r[0], r[1], r[2], n[0], n[1], n[2], col, mt)), n); } J.far = false;
  }

  // one shop: a front of painted wood between two pilasters, and windows over it
  shop(e, x, u0, w, i, m, add, storeys) {
    const { W } = e, { way, G, J, glass, base, E, seed, ground, F0, R } = x, r = (j) => hash2(W.x * 0.71 + u0 * 1.9 + j * 5.3, W.z * 0.37 - u0 + j * 2.9), gy = Math.max(ground(W, u0 + w / 2, 0.9), ground(W, u0 + w / 2, 0.3)) + 0.03, y = Math.max(0, gy);
    const c = pickFrom([[0.012, 0.016, 0.040], [0.010, 0.011, 0.012], [0.075, 0.010, 0.014], [0.012, 0.040, 0.022], [0.030, 0.052, 0.078], [0.20, 0.018, 0.018], [0.46, 0.44, 0.38], [0.055, 0.060, 0.062], [0.10, 0.125, 0.115], [0.028, 0.030, 0.050]], r(1)), pil = r(2) < 0.3 && way.stone ? stoneOf(way) : c, pm = pil === c ? M_WOOD : M_STONE, pale = c[0] + c[1] + c[2] > 0.9;
    const e0 = i === 0 ? 0.16 : 0.03, e1 = i === m - 1 ? 0.16 : 0.03, a = u0 + e0, b = u0 + w - e1, pw = 0.26, p = a + pw, q = b - pw, hF = y + 2.86, hT = y + 3.36, dep = 0.16, lobby = r(3) < 0.62 && w > 4.4, left = r(4) < 0.5, ctr = lobby && w > 5.3 && r(5) < 0.45, dw = 0.96, lw = lobby ? 1.5 : dw + 0.1;
    this.shops.push({ x: W.at(u0 + w / 2, 0)[0], z: W.at(u0 + w / 2, 0)[2], y: base + y, nx: W.nx, nz: W.nz, tx: W.tx, tz: W.tz, w, c: way.c, k: i, eave: E, id: this.shops.length });
    // the whole front is one opening in the wall
    const h = { fl: 0, u0: p - 0.02, u1: q + 0.02, y0: Math.min(-1.2, y - 0.8), y1: hF + 0.02, t: P_SHOP, d: dep }; (e.shopHoles ||= []).push(h);
    // which shop it is: never the same as one close by
    const me = this.shops[this.shops.length - 1]; let sg = Math.floor(r(6) * 15.99);
    for (let t = 0; t < 15 && this.shops.some((o) => o !== me && o.sg === sg && Math.hypot(o.x - me.x, o.z - me.z) < 62 - 4 * t); t++) sg = (sg + 5) % 16;
    me.sg = sg;
    const dark = mul(c, 0.8), rise = 0.52, sillY = y + rise, headY = hF, back = -dep, door = ctr ? (p + q) / 2 : left ? p + lw / 2 + 0.04 : q - lw / 2 - 0.04, room = [0.3, w - 0.3], shopSeed = Math.floor(r(7) * 255);
    // pilasters with a foot, a cap and a bracket under the cornice
    for (const [s, t] of [[a, p], [q, b]]) { W.box(J, s, t, y - 0.6, hF, 0, 0.085, pil, pm, 'tb'); W.box(J, s - 0.02, t + 0.02, y - 0.6, y + 0.34, 0, 0.12, pil, pm, 'b'); W.box(J, s + 0.05, t - 0.05, y + 0.46, hF - 0.24, 0.085, 0.097, mul(pil, 1.12), pm, 'tb'); W.box(J, s - 0.015, t + 0.015, hF - 0.13, hF - 0.03, 0, 0.115, pil, pm); W.run(J, s + 0.02, t - 0.02, [[0, hF - 0.03], [0.10, hF - 0.03], [0.13, hF + 0.10], [0.20, hF + 0.33], [0.24, hF + 0.42], [0.24, hT + 0.02], [0, hT + 0.02]], pil, pm); }
    // the board with the name, leaning forward a little, and the cornice over it
    { const lean = 0.05, F = [[0, hF], [0.075, hF], [0.075 + lean, hT], [0, hT]]; W.run(J, p, q, F, c, M_WOOD); const A = W.at(p + 0.06, hF + 0.04, 0.079 + lean * 0.08), B = W.at(q - 0.06, hF + 0.04, 0.079 + lean * 0.08), C = W.at(q - 0.06, hT - 0.04, 0.079 + lean * 0.92), D = W.at(p + 0.06, hT - 0.04, 0.079 + lean * 0.92); glass.board([A, B, C, D], W, q - p - 0.12, hT - hF - 0.08, sg, c, pale ? 1 : 0, shopSeed);
      W.run(J, a - 0.02, b + 0.02, [[0, hT], [0.15, hT], [0.165, hT + 0.035], [0.20, hT + 0.05], [0.245, hT + 0.10], [0.25, hT + 0.135], [0, hT + 0.20]], pil === c ? c : pil, pm); W.box(J, a - 0.03, b + 0.03, hT + 0.135, hT + 0.15, 0, 0.262, LEAD, M_LEAD, 'b'); if (this.level < 1) for (let u = a + 0.32; u < b - 0.3; u += 0.115) W.box(J, u, u + 0.055, hT - 0.045, hT, 0.10, 0.155, c, M_WOOD, 't'); }
    // underside behind the board, the floor of the lobby
    J.quad(W.at(p, hF, -1.1), W.at(q, hF, -1.1), W.at(q, hF, 0.02), W.at(p, hF, 0.02), [0, -1, 0], [0.38, 0.37, 0.34], M_WOOD, 0.45); W.box(J, p, q, y - 0.7, y, -1.15, 0.01, [0.17, 0.155, 0.135], M_STONE, 'b');
    const pane = (S, s, t, y0, y1, d, o = {}) => glass.pane(S, s, t, y0, y1, d, { type: P_SHOP, st: sg, seed: shopSeed, frame: 0, col: c, room: [s - u0, w, y0 - y], old: true, ...o });
    // windows either side of the door: a panelled foot, a sill, tall glass with a row of small lights on top
    const side = (s, t) => { if (t - s < 0.4) return; W.box(J, s, t, y - 0.6, sillY, back - 0.05, back + 0.04, dark, M_WOOD, 'b'); const np = Math.max(1, Math.round((t - s) / 0.95)); for (let j = 0; j < np; j++) { const g = (t - s) / np; W.box(J, s + g * j + 0.09, s + g * (j + 1) - 0.09, y + 0.10, sillY - 0.10, back + 0.04, back + 0.054, c, M_WOOD); } W.run(J, s, t, [[back, sillY], [back + 0.13, sillY], [back + 0.13, sillY + 0.035], [back, sillY + 0.06]], c, M_WOOD); pane(W, s, t, sillY + 0.04, headY, dep);
      const n = Math.max(1, Math.round((t - s) / 1.25)), tr = y + 2.28; for (let j = 0; j <= n; j++) { const u = s + (t - s) * j / n, k = j === 0 || j === n ? 0.055 : 0.028; W.box(J, Math.max(s, u - k), Math.min(t, u + k), sillY + 0.05, headY, back, back + 0.055, c, M_WOOD, 'tb'); } W.box(J, s, t, tr, tr + 0.055, back, back + 0.05, c, M_WOOD); W.box(J, s, t, headY - 0.06, headY, back, back + 0.055, c, M_WOOD, 't'); };
    const D0 = door - lw / 2, D1 = door + lw / 2; side(p, D0); side(D1, q);
    // the door, set back between two slanting panes, or level with the glass
    const z = lobby ? 0.98 : dep, d0 = door - dw / 2, d1 = door + dw / 2; glass.pane(W, d0, d1, y + 0.02, y + 2.12, z, { type: P_SHOPDOOR, st: sg, seed: shopSeed, frame: 0, col: c, room: [d0 - u0, w, 0.02], old: true }); W.box(J, d0 - 0.05, d1 + 0.05, y + 2.12, y + 2.20, -z, -z + 0.05, c, M_WOOD); pane(W, d0, d1, y + 2.20, headY, z); W.box(J, d0 - 0.06, d0, y, headY, -z, -z + 0.06, c, M_WOOD, 'tb'); W.box(J, d1, d1 + 0.06, y, headY, -z, -z + 0.06, c, M_WOOD, 'tb');
    if (lobby) for (const s of [0, 1]) { const A = s ? W.at(d1 + 0.05, 0, -z) : W.at(D0, 0, -dep), B = s ? W.at(D1, 0, -dep) : W.at(d0 - 0.05, 0, -z), dx = B[0] - A[0], dz = B[2] - A[2], L = Math.hypot(dx, dz), S = new Wall(A[0], A[2], dx / L, dz / L, L, base); S.box(J, 0, L, y - 0.3, sillY, -0.03, 0.02, dark, M_WOOD, 'b'); S.run(J, 0, L, [[-0.01, sillY], [0.05, sillY], [0.05, sillY + 0.035], [-0.01, sillY + 0.05]], c, M_WOOD); pane(S, 0, L, sillY + 0.04, headY, 0, { room: [s ? w * 0.55 : w * 0.25, w, sillY + 0.04 - y] }); for (const u of [0, L - 0.05]) S.box(J, u, u + 0.05, sillY, headY, 0, 0.045, c, M_WOOD, 'tb'); }
    // upstairs
    const F = y + 3.72 - F0; for (let f = 1; f < Math.max(2, storeys); f++) { const y0 = F + 0.52 + (f - 1) * 2.7, y1 = Math.min(y0 + 1.42, e.low - F0 - 0.32); if (y1 - y0 < 0.6) break; const n = w > 4.2 ? 2 : 1; for (let j = 0; j < n; j++) add(f, u0 + w * (n === 1 ? 0.5 : j ? 0.74 : 0.26), Math.min(1.05, w * 0.24), y0, y1, { st: way.win }); }
  }

  // roof, eaves, gutters, chimneys
  roofOver(b, x) {
    const { way, G, J, R, base, E, H, eave, kind, seed, roof, s, O, poly, edges, sg, k, top, uv, xz, n, cut, stone, F0, lengthways, main, wave, low, s1, s2, w1, w2 } = x, old = way.old, c = way.c + (old ? 16 : 0) + 32 * way.look, by = new Map(edges.map((e) => [e.i, e]));
    G.O = [0, 0, 0, 0]; G.S = [way.roof + 1, 0, 0, 0]; G.ao = 1;
    const plane = (pl, f, nr, surf, du = 0) => { if (pl.length < 3) return; const id = pl.map((q) => { const p = xz(q[0], q[1]); return G.v(p[0], base + f(q[0], q[1]), p[1], nr[0], nr[1], nr[2], q[0] + du, q[1], base, eave, c, kind, surf, seed); }); for (const t of triangulate(pl)) { const [p0, p1, p2] = t.map((i) => xz(pl[i][0], pl[i][1])); if ((p1[1] - p0[1]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[1] - p0[1]) > 0) G.idx.push(id[t[0]], id[t[1]], id[t[2]]); else G.idx.push(id[t[0]], id[t[2]], id[t[1]]); } };
    if (roof === 'flat') {
      plane(poly.map((q) => uv(q[0], q[1])), () => H - 0.10, [0, 1, 0], S_FLAT); for (const e of edges) if (e.role < PARTY) e.W.run(J, 0, e.W.L, [[-0.22, H - 0.02], [-0.22, H + 0.06], [0.045, H + 0.05], [0.045, H - 0.02]], old ? stone : [0.42, 0.42, 0.40], M_STONE); return;
    }
    // how far the slates reach over each wall
    const eav = old ? 0.13 : way.era === 1 ? 0.34 : 0.28, ver = old ? 0.035 : 0.11, d = poly.map((_, i) => { const e = by.get(i); if (!e) return 0; if (e.role === PARTY || e.role === INNER) return 0.02; return roof === 'hipped' || e.line.every((q) => Math.abs(q[1] - e.line[0][1]) < 0.06) ? eav : ver; }), out = pushOut(poly, d, sg), body = out.map((q) => uv(q[0], q[1]));
    // where it runs on into the roof of another part: a piece of its own for every such wall, only over that part. Boards and gutters end at the corner of the wall
    const runs = []; for (const { role, meet: m, W } of edges) if (role === INNER && m.run > 0.05 && m.z - m.a > 0.3) for (const t of b._parts) {
      if (t === b._part) continue; let q = t.p.map(([X, Z]) => [(X - W.x) * W.tx + (Z - W.z) * W.tz, (X - W.x) * W.nx + (Z - W.z) * W.nz]); for (const [f, g, h] of [[1, 0, m.a], [-1, 0, -m.z], [0, 1, -0.02], [0, -1, -m.run]]) q = clipHalf(q, f, g, h);
      if (q.length > 2 && Math.abs(polyArea(q)) > 0.03) runs.push(q.map(([l, o]) => { const p = W.at(l, 0, o); return uv(p[0], p[2]); }));
    }
    // an end wall is not always square to the ridge: where the ridge meets the ends of the walls (e0, e1) and of the slates; and whether a place is over the house at all
    const plan = poly.map((q) => uv(q[0], q[1])), onRoof = x.onRoof = (u, v) => inPoly(plan, u, v), ends = (P) => { let a = 99, z = -99; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; if ((p[1] > 0) !== (q[1] > 0)) { const u = p[0] + (q[0] - p[0]) * p[1] / (p[1] - q[1]); a = Math.min(a, u); z = Math.max(z, u); } } return z > a ? [a, z] : null; }, [e0, e1] = (roof === 'gabled' && ends(plan)) || [-O.hl, O.hl];
    const nor = (gu, gv) => { const gx = gu * O.ux + gv * O.vx, gz = gu * O.uz + gv * O.vz, l = Math.hypot(gx, 1, gz); return [-gx / l, 1 / l, -gz / l]; };
    const sun = panelRows(O.hw, s, O.hl, roof !== 'gabled');
    for (const pl of [body, ...runs]) if (roof === 'gabled') {
      // in strips from one place where the ridge was measured to the next, each a little different in height
      const us = wave ? wave.us : [-O.hl, O.hl], bend = (u) => (wave ? wave.at(u) : 0);
      for (let i = 0; i + 1 < us.length; i++) {
        let g = pl; if (i > 0) g = clipHalf(g, 1, 0, us[i]); if (i + 2 < us.length) g = clipHalf(g, -1, 0, -us[i + 1]); const gu = wave ? (bend(us[i + 1]) - bend(us[i])) / (us[i + 1] - us[i]) * 0.5 : 0;
        plane(clipHalf(g, 0, 1, 0), (u, v) => H - s1 * v + bend(u) * Math.max(0, 1 - v / w1), nor(gu, -s1 - bend((us[i] + us[i + 1]) / 2) / w1), S_ROOF, sun); plane(clipHalf(g, 0, -1, 0), (u, v) => H + s2 * v + bend(u) * Math.max(0, 1 + v / w2), nor(gu, s2 + bend((us[i] + us[i + 1]) / 2) / w2), S_ROOF, sun);
      }
    } else if (roof === 'lean') plane(pl, (u, v) => E + s * (O.hw - low * v), nor(0, -s * low), S_ROOF, 9999);
    else {
      plane(clipHalf(clipHalf(clipHalf(pl, 0, 1, 0), -1, 1, -k), 1, 1, -k), (u, v) => E + s * (O.hw - v), nor(0, -s), S_ROOF, sun); plane(clipHalf(clipHalf(clipHalf(pl, 0, -1, 0), -1, -1, -k), 1, -1, -k), (u, v) => E + s * (O.hw + v), nor(0, s), S_ROOF, sun);
      plane(clipHalf(clipHalf(pl, 1, -1, k), 1, 1, k), (u) => E + s * (O.hl - u), nor(-s, 0), S_ROOF, 9999); plane(clipHalf(clipHalf(pl, -1, -1, k), -1, 1, k), (u) => E + s * (O.hl + u), nor(s, 0), S_ROOF, 9999);
    }
    for (const e of edges) if (e.role === INNER && e.meet.run > 0.05) e.meet.cheeks.forEach(([l, y, h, o, m]) => {   // the sliver of wall under the edge of such a piece
      const g = l > e.W.L / 2 ? 1 : -1, id = [[y, 0], [h, 0], [m, o]].map(([yy, d]) => { const p = e.W.at(l, yy, d); return G.v(p[0], p[1], p[2], e.W.tx * g, 0, e.W.tz * g, d, o, base, eave, way.side + (old ? 16 : 0) + 32 * way.look, kind, S_PLAN, seed); }); if (g > 0) G.idx.push(id[0], id[1], id[2]); else G.idx.push(id[0], id[2], id[1]);
    });
    // the edges of the roof
    const board = old ? [0.055, 0.048, 0.038] : pickFrom([WHITE, WHITE, WHITE, [0.075, 0.035, 0.015], [0.022, 0.022, 0.024]], R(12)), gut = old ? IRON : pickFrom([IRON, IRON, [0.45, 0.45, 0.44], [0.055, 0.032, 0.018]], R(13)), coped = old && way.stone && R(14) < 0.4;
    for (let i = 0; i < poly.length; i++) {
      const e = by.get(i); if (!e) continue; const P = out[i], Q = out[(i + 1) % poly.length], W = e.W, l = Math.hypot(Q[0] - P[0], Q[1] - P[1]); if (l < 0.3) continue; const p = uv(P[0], P[1]), q = uv(Q[0], Q[1]), ts = [0, 1], cutAt = (a, bb, cc) => { const g = a * p[0] + bb * p[1] - cc, h = a * q[0] + bb * q[1] - cc; if ((g > 0) !== (h > 0) && Math.abs(g - h) > 1e-9) ts.push(g / (g - h)); };
      if (roof === 'gabled') cutAt(0, 1, 0); ts.sort((a, z) => a - z); if (e.role === INNER || (e.role === PARTY && !(e.low > 0 && this.level < 1))) continue;
      for (let t = 0; t + 1 < ts.length; t++) {
        const A = [P[0] + (Q[0] - P[0]) * ts[t], 0, P[1] + (Q[1] - P[1]) * ts[t]], B = [P[0] + (Q[0] - P[0]) * ts[t + 1], 0, P[1] + (Q[1] - P[1]) * ts[t + 1]], ya = base + top(...uv(A[0], A[2])), yb = base + top(...uv(B[0], B[2])); A[1] = ya; B[1] = yb; if (Math.hypot(B[0] - A[0], B[2] - A[2]) < 0.1) continue;
        if (Math.abs(ya - yb) < 0.05) {
          if (e.role === PARTY) continue; const o = d[i];
          if (roof === 'lean' && ya - base > (E + H) / 2) { J.run(A, B, W.o, [[-o - 0.02, 0.05], [0.02, 0.05], [0.02, -0.14], [-0.02, -0.14]], old ? LEAD : board, old ? M_LEAD : M_WOOD); continue; }   // the high side of a lean-to: a board along the top
          const f = old ? 0.055 : 0.19; J.run(A, B, W.o, [[-o - 0.01, -f], [0.0, -f], [0.0, 0.005]], board, old ? M_STONE : M_WOOD, { open: true, ref: [-0.5, 0.5] });
          const r = 0.058, g = []; for (let a = 0; a <= 5; a++) { const w = Math.PI * a / 5; g.push([0.062 - Math.cos(w) * r, -0.028 - Math.sin(w) * r]); } J.run(A, B, W.o, g, gut, M_IRON, { open: true, soft: true, ref: [0.062, -0.028] }); J.quad([A[0], ya - 0.045, A[2]], [B[0], yb - 0.045, B[2]], [B[0] + W.nx * 0.12, yb - 0.045, B[2] + W.nz * 0.12], [A[0] + W.nx * 0.12, ya - 0.045, A[2] + W.nz * 0.12], [0, 1, 0], mul(gut, 0.6), M_IRON, 0.5);
          if (old && way.eaves === 0 && e.role !== SIDE) { const y = Math.min(ya, yb) - base - f; W.box(J, 0, W.L, y - 0.085, y, 0, 0.04, mul(stone, 0.85), way.trim ? M_WOOD : M_STONE, 't'); if (this.level < 2) for (let u = 0.2; u < W.L - 0.1; u += 0.54) W.run(J, u, u + 0.10, [[0, y - 0.20], [0.05, y - 0.19], [0.085, y - 0.12], [0.115, y - 0.085], [0.115, y], [0, y]], mul(stone, 0.85), way.trim ? M_WOOD : M_STONE); }
          e.eave = { y: Math.min(ya, yb) - base, o };
        } else if (coped && e.role !== PARTY) {   // a gable of stone with copings that stand up over the slates
          J.run(A, B, W.o, [[0.03, -0.12], [0.03, 0.10], [-0.27, 0.12], [-0.27, -0.03]], stone, way.trim ? M_WOOD : M_STONE); const lo = ya < yb ? A : B, u = (lo[0] - W.x) * W.tx + (lo[2] - W.z) * W.tz, y = Math.min(ya, yb) - base; W.box(J, clamp(u - 0.14, 0, W.L), clamp(u + 0.14, 0, W.L) + 0.01, y - 0.28, y + 0.12, -0.27, 0.06, stone, way.trim ? M_WOOD : M_STONE);
        } else J.run(A, B, W.o, old ? [[-d[i] - 0.01, -0.055], [0.0, -0.055], [0.0, 0.006]] : [[-d[i] - 0.01, -0.17], [0.0, -0.17], [0.0, 0.012]], old ? mul(PAINTS[0], 0.55) : board, old ? M_STONE : M_WOOD, { open: true, ref: [-0.5, 0.5] });
      }
    }
    // ridge: tiles laid along the same uneven line
    { const ru = roof === 'hipped' ? Math.max(0, O.hl - O.hw) : 0, [r0, r1] = roof === 'gabled' ? [body, ...runs].map(ends).filter(Boolean).reduce((a, q) => [Math.min(a[0], q[0]), Math.max(a[1], q[1])], [99, -99]) : [-ru, ru]; if (r1 - r0 > 0.6 && this.level < 2) {
      G.only(1); const us = wave ? [r0, ...wave.us.filter((u) => u > r0 + 0.15 && u < r1 - 0.15), r1] : [r0, r1];
      for (let i = 0; i + 1 < us.length; i++) for (const g of [-1, 1]) { const u0 = us[i], u1 = us[i + 1], y = (u) => base + H + (wave ? wave.at(u) : 0), lap = (u) => base + top(clamp(u, -O.hl, O.hl), 0.13) - 0.03, A = xz(u0, 0), B = xz(u1, 0), a = xz(u0, g * 0.13), bb = xz(u1, g * 0.13), nx = O.vx * g * 0.7, nz = O.vz * g * 0.7, v = (p, yy, u, w) => G.v(p[0], yy, p[1], nx, 0.7, nz, u, w, base, eave, c, kind, S_RIDGE, seed), id = [v(A, y(u0) + 0.075, u0, 0), v(B, y(u1) + 0.075, u1, 0), v(bb, lap(u1), u1, 1), v(a, lap(u0), u0, 1)]; for (const r of [[0, 1, 2], [0, 2, 3]]) { const [p, q, w] = r.map((m) => id[m] * 3), P = G.p, ny = (P[q + 2] - P[p + 2]) * (P[w] - P[p]) - (P[q] - P[p]) * (P[w + 2] - P[p + 2]); if (ny > 0) G.idx.push(id[r[0]], id[r[1]], id[r[2]]); else G.idx.push(id[r[0]], id[r[2]], id[r[1]]); } }
      G.only(0); } }
    // chimneys: on every wall that two houses share, and on the end walls
    if (main && roof !== 'lean' && (kind <= 2 || b._tc || b.k === 'pub')) {
      const at = [], hv = Math.min(0.6, w1 - 0.05, w2 - 0.05), seat = (u, to) => { if (roof !== 'gabled') return u; for (let i = 0; i < 14; i++, u += to * 0.12) if ([-0.3, 0.3].every((a) => onRoof(u + a, hv) && onRoof(u + a, -hv))) return u; return null; };   // on an end wall that runs askew: far enough in to stand on the house with all four corners
      if (roof === 'gabled' && lengthways && old) { for (let i = 1; i < n; i++) { const u = -O.hl + 2 * O.hl * i / n; if (u > e0 + 0.3 && u < e1 - 0.3) at.push([u, 1]); } if (!(cut && cut[0])) at.push([seat(e0 + 0.34, 1), R(15) < 0.6 ? 1 : 0]); else at.push([-O.hl, 1]); if (!(cut && cut[1])) at.push([seat(e1 - 0.34, -1), R(16) < 0.6 ? 1 : 0]); }
      else if (old || way.era === 1) { const g = R(15) < 0.5 ? -1 : 1; at.push([n === 2 ? 0 : roof === 'hipped' ? g * Math.max(0, O.hl - O.hw * 0.95) : seat(g < 0 ? e0 + 0.36 : e1 - 0.36, -g), 1]); } else at.push([n === 2 ? 0 : seat(e1 - 0.4, -1), R(17) < 0.4 ? 1 : 0]);
      for (const [u, on] of at) if (on && u !== null) this.stack(x, u, u !== -O.hl || !cut);
    }
    roofThings(this, x);
    // rainwater pipes from the gutter down between two houses
    if (this.level < 2) for (const e of edges) {
      if (!e.eave || e.role === SIDE || e.W.L < 3) continue; const W = e.W, L = W.L, spots = [], shopfront = !!e.shopHoles; if (n < 2 || shopfront) spots.push(R(18) < 0.5 ? 0.08 : L - 0.08); else for (let i = R(19) < 0.5 ? 1 : 2; i < n; i += 2) spots.push(L * i / n + 0.09); if (n >= 2 && !cut) spots.push(L - 0.08);
      for (const u of spots) { if (e.holes.some((h) => u > h.u0 - 0.13 && u < h.u1 + 0.13)) continue; const p = W.at(u, 0, 0.06), y0 = this.hf.sample(p[0], p[2]) - base + 0.06, y1 = e.eave.y - 0.10, o = e.eave.o; if (y1 - y0 < 1.5) continue; J.turn(p[0], base + y0, p[2], [[0.036, 0], [0.036, y1 - y0 - 0.38]], 7, gut, M_IRON); W.run(J, u - 0.034, u + 0.034, [[0.025, y1 - 0.42], [0.095, y1 - 0.42], [o + 0.095, y1 - 0.02], [o + 0.025, y1 + 0.02]], gut, M_IRON); for (let y = y0 + 0.5; y < y1 - 0.5; y += 1.8) W.box(J, u - 0.062, u + 0.062, y, y + 0.05, 0, 0.10, gut, M_IRON); W.run(J, u - 0.036, u + 0.036, [[0.02, y0 - 0.02], [0.17, y0 - 0.10], [0.18, y0 - 0.03], [0.09, y0 + 0.06], [0.02, y0 + 0.06]], gut, M_IRON); }
    }
    // small things on the walls
    if (this.level < 2) for (const e of edges) {
      if (!main || e.role !== FRONT || e.W.L < 3.4) continue; const W = e.W, r = (j) => hash2(W.x + j * 3.3, W.z - j * 1.9), free = (u, y, w) => !e.holes.some((h) => u > h.u0 - w && u < h.u1 + w && y > h.y0 - 0.3 && y < h.y1 + 0.4);
      const u = W.L * (0.46 + 0.1 * r(1)), y = Math.min(E - 0.75, F0 + 4.1); if (r(2) < 0.38 && free(u, y, 0.2)) { const col = pickFrom([[0.62, 0.60, 0.55], [0.58, 0.40, 0.03], [0.04, 0.10, 0.34], [0.50, 0.05, 0.04]], r(3)); W.plate(J, [[u - 0.12, y - 0.13], [u + 0.12, y - 0.13], [u + 0.14, y + 0.05], [u, y + 0.16], [u - 0.14, y + 0.05]], 0, 0.055, col, M_WOOD); }
      const v = W.L * (0.88 + 0.05 * r(4)), yd = Math.min(E - 0.6, F0 + 4.7); if (r(5) < 0.22 && free(v, yd, 0.35)) { const p = W.at(v, yd, 0.27), a = Math.PI * 0.82, N = 10, ring = [], cc = [0.30, 0.31, 0.32], ax = Math.sin(a) * 0.87, az = Math.cos(a) * 0.87, n3 = [ax, 0.49, az], t1 = [Math.cos(a), 0, -Math.sin(a)], t2 = [n3[1] * t1[2] - n3[2] * t1[1], n3[2] * t1[0] - n3[0] * t1[2], n3[0] * t1[1] - n3[1] * t1[0]]; for (const g of [1, -1]) { ring.length = 0; for (let j = 0; j < N; j++) { const w = j / N * Math.PI * 2, C = Math.cos(w) * 0.24, D = Math.sin(w) * 0.26; ring.push(J.v(p[0] + t1[0] * C + t2[0] * D, base + yd + t1[1] * C + t2[1] * D, p[2] + t1[2] * C + t2[2] * D, n3[0] * g, n3[1] * g, n3[2] * g, cc, M_IRON)); } J.face(ring, [n3[0] * g, n3[1] * g, n3[2] * g]); } W.box(J, v - 0.02, v + 0.02, yd - 0.05, yd + 0.02, 0, 0.27, cc, M_IRON); }
    }
  }

  // a chimney stack across the ridge with its pots
  stack(x, u, both) {
    const { way, G, J, R, base, H, O, top, xz, seed, kind, s } = x, r = (j) => hash2(O.cx * 0.9 + u * 3.1 + j * 7.7, O.cz * 1.1 - u + j), old = way.old, hu = old ? 0.26 : 0.29, hv = old ? (both ? 0.52 + 0.12 * r(1) : 0.42) : 0.36, tp = H + (old ? 1.0 + 0.45 * r(2) : 0.75), y0 = top(clampU(u, O.hl), hv) - 0.5 - s * 0.1, brick = way.side === 10 || way.side === 11 ? way.side : way.stone && r(3) < 0.35 ? way.c : 8, c = brick + (old ? 16 : 0) + 32 * way.look, I = (L) => ({ c, kind, seed, eave: base + tp + 1, base: base + y0, L, surf: S_CHIM });
    const side = (yb, yt, p, q, surf) => { for (const [n0, n1, half, wide] of [[O.ux, O.uz, p, q], [-O.ux, -O.uz, p, q], [O.vx, O.vz, q, p], [-O.vx, -O.vz, q, p]]) { const cc = xz(u, 0), tx = n1, tz = -n0, S = new Wall(cc[0] + n0 * half - tx * wide, cc[1] + n1 * half - tz * wide, tx, tz, wide * 2, base); this.band(G, S, { ...I(wide * 2), surf }, 0, wide * 2, yb, yt, []); } const cs = [[-p, -q], [p, -q], [p, q], [-p, q]].map(([a, b]) => xz(u + a, b)); if (surf === S_CAP || yt >= tp) { G.O = [0, 0, 0, 0]; G.S = [0, 0, 0, 0]; const id = cs.map((g) => G.v(g[0], base + yt, g[1], 0, 1, 0, 0, 0, base, base + tp, c, kind, S_CAP, seed)); const nY = (cs[1][1] - cs[0][1]) * (cs[2][0] - cs[0][0]) - (cs[1][0] - cs[0][0]) * (cs[2][1] - cs[0][1]); if (nY > 0) G.idx.push(id[0], id[1], id[2], id[0], id[2], id[3]); else G.idx.push(id[0], id[2], id[1], id[0], id[3], id[2]); } };
    G.only(1); side(y0, tp - 0.22, hu, hv, S_CHIM); side(tp - 0.24, tp - 0.15, hu + 0.035, hv + 0.035, S_CHIM); side(tp - 0.15, tp - 0.07, hu + 0.065, hv + 0.065, S_CHIM); side(tp - 0.07, tp, hu + 0.03, hv + 0.03, S_CAP);
    G.only(2); side(y0, tp, hu + 0.02, hv + 0.02, S_CHIM); G.only(0);   // (from afar a plain block)
    const few = this.level > 1, N = old ? (both ? 3 + (r(4) < 0.4 ? 1 : 0) : 2) : 2, col = r(5) < 0.62 ? CLAY : BUFF, tall = way.pots === 0 ? 0.36 : way.pots === 1 ? 0.62 : 0.85;
    for (let i = 0; i < N; i++) { const p = xz(u, (i - (N - 1) / 2) * (hv * 2 - 0.22) / Math.max(1, N - 1)), h = tall * (0.85 + 0.3 * r(6 + i)), a = 0.105; J.turn(p[0], base + tp - 0.02, p[1], few ? [[a * 1.05, 0], [a * 0.94, h]] : way.pots === 2 ? [[a * 1.15, 0], [a * 1.1, h * 0.12], [a * 0.82, h * 0.2], [a * 0.78, h * 0.74], [a * 1.12, h * 0.80], [a * 1.12, h * 0.9], [a * 0.86, h]] : [[a * 1.05, 0], [a * 0.88, h * 0.86], [a * 1.06, h * 0.88], [a * 1.06, h]], few ? 5 : 9, mul(col, 0.8 + 0.4 * r(9 + i)), M_CLAY, { top: true }); }
    if (!few && r(12) < 0.28) { const p = xz(u + hu + 0.05, hv * 0.6), y = base + tp - 0.7; J.turn(p[0], y, p[1], [[0.016, 0], [0.016, 2.1]], 5, [0.32, 0.33, 0.34], M_IRON); const a = Math.PI * 0.62, dx = Math.sin(a), dz = Math.cos(a), bar = (yy, len, t) => { const A = [p[0] - dx * len * 0.3, yy, p[1] - dz * len * 0.3], B = [p[0] + dx * len * 0.7, yy, p[1] + dz * len * 0.7]; J.run(A, B, [dz, -dx], [[-t, -t], [t, -t], [t, t], [-t, t]], [0.32, 0.33, 0.34], M_IRON); }; bar(y + 1.95, 1.25, 0.010); for (let i = 0; i < 6; i++) { const f = -0.32 + 0.21 * i, q = [p[0] + dx * f, y + 1.95, p[1] + dz * f], w = 0.24 - 0.018 * i; J.run([q[0] - dz * w, q[1], q[2] + dx * w], [q[0] + dz * w, q[1], q[2] - dx * w], [dx, dz], [[-0.006, -0.006], [0.006, -0.006], [0.006, 0.006], [-0.006, 0.006]], [0.32, 0.33, 0.34], M_IRON); } }
  }
}
const clampU = (u, hl) => clamp(u, -hl + 0.02, hl - 0.02);
