import { hash2 } from './heightfield.js';
import { obb, obbAxis } from './bldgeo.js';

// How the houses of a street belong together. The map only knows outlines and heights; this works out, the way streets in this
// part of Yorkshire are really built (from walking down them in photographs): which houses form a row, that the roof of a row
// runs along the street and not towards it, that a row is of one stone or one brick with the same lintels, windows and
// chimneys, and that nothing stands in the road. buildings.js and houses.js then build what is written down here.

const area2 = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; };
export const middle = (p) => { let x = 0, z = 0; for (const q of p) { x += q[0] / p.length; z += q[1] / p.length; } return [x, z]; };
const HOMES = new Set(['house', 'terrace', 'residential']), TOWN = new Set(['house', 'terrace', 'residential', 'commercial', 'retail', 'other', 'pub', 'coop']);

const spanOf = (b) => (b._axis ? obbAxis(b.p, b._axis[0], b._axis[1]) : obb(b.p));

// how far a building is from the line that is ridden (its nearest side, roughly)
function distances(buildings, line) {
  const pts = []; let last = null;
  for (const q of line) { if (last && Math.hypot(q[0] - last[0], q[2] - last[1]) < 9) continue; last = [q[0], q[2]]; pts.push(last); }
  for (const b of buildings) {
    if (!b.p || b.p.length < 3) continue; const [cx, cz] = middle(b.p); let r = 0, d = 1e9;
    for (const q of b.p) r = Math.max(r, Math.hypot(q[0] - cx, q[1] - cz));
    let at = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], e = (p[0] - cx) ** 2 + (p[1] - cz) ** 2; if (e < d) { d = e; at = i; } }
    b._dr = Math.max(0, Math.sqrt(d) - r * 0.75); const p = pts[Math.max(0, at - 1)], q = pts[Math.min(pts.length - 1, at + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; b._rt = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];   // and which way one rides past it
  }
}

// nothing stands in the road: walls that reach over a kerb are set back behind it, porches and sheds in the middle of the road go
export function settleHouses(features, line, roadIdx) {
  distances(features.buildings, line);
  const tq = { seg: null, d: 0, t: 0, y: 0 }, real = (s) => s.ref._w > 2.5 && !s.ref.tu && !s.ref.br && s.ref.k !== 'xc' && s.ref.k !== 'service' && s.ref.k !== 'track', gone = new Set(); let moved = 0;
  const clear = (x, z, m) => { const h = roadIdx.query(x, z, m, real, tq); return h ? h.d - h.seg.ref._w / 2 : 99; };
  for (const b of features.buildings) {
    if (!b.p || b.p.length < 3 || b.landmarkModel || !(b._dr < 140)) continue;
    const small = Math.abs(area2(b.p)) < 60, room = small ? 1.5 : 1.15; let worst = 99;
    for (const q of b.p) worst = Math.min(worst, clear(q[0], q[1], 0.6));
    const [cx, cz] = middle(b.p); if (small) worst = Math.min(worst, clear(cx, cz, 0.6));
    if (worst > room) continue;
    if (small && worst < 0.5) { gone.add(b); continue; }
    b.p = b.p.map((q) => {
      const h = roadIdx.query(q[0], q[1], 0.6, real, tq); if (!h) return q; const c = h.d - h.seg.ref._w / 2; if (c >= room) return q;
      const s = h.seg, px = s.ax + (s.bx - s.ax) * h.t, pz = s.az + (s.bz - s.az) * h.t; let dx = cx - px, dz = cz - pz;   // back towards the middle of the house, square to the road
      const tx = s.bx - s.ax, tz = s.bz - s.az, tl = Math.hypot(tx, tz) || 1, side = Math.sign(dx * -tz + dz * tx) || 1; dx = -tz / tl * side; dz = tx / tl * side;
      const have = (q[0] - px) * dx + (q[1] - pz) * dz, need = Math.min(3.2, s.ref._w / 2 + room - have); return need > 0 ? [q[0] + dx * need, q[1] + dz * need] : q;
    });
    moved++;
  }
  if (gone.size) features.buildings = features.buildings.filter((b) => !gone.has(b));
  return { moved, gone: gone.size };
}

// paint for lintels, sills and window surrounds (linear colours). 0: the bare stone
export const PAINTS = [[0.27, 0.23, 0.165], [0.60, 0.59, 0.55], [0.54, 0.47, 0.34], [0.018, 0.018, 0.020], [0.13, 0.024, 0.020], [0.018, 0.075, 0.040]];
const BARE = 0, WHITE = 1, CREAM = 2, BLACK = 3, OXBLOOD = 4;
export const DOORS = [[0.016, 0.026, 0.055], [0.016, 0.060, 0.032], [0.135, 0.017, 0.015], [0.013, 0.013, 0.014], [0.58, 0.58, 0.56], [0.58, 0.58, 0.56], [0.075, 0.13, 0.15], [0.030, 0.034, 0.038], [0.11, 0.052, 0.022]];
export const pickFrom = (list, h) => list[Math.min(list.length - 1, Math.floor(h * list.length))];

// one way of building, shared by a whole row. c: the wall (codes of housepaint.js), side: gables and backs, look: which brick or stone
function wayOfBuilding(b, h, k, town) {
  const old = !!b._old, w = { era: old ? 0 : k < 0.36 ? 1 : 2 }; let c = b.c | 0;
  if (c === 11 || c === 10) { /* the pub, whitewashed houses: as they are */ } else if (old) c = h < 0.44 ? pickFrom([4, 9, 5, 4, 9], k) : h < 0.78 ? pickFrom([8, 0, 1, 8], k) : pickFrom([10, 10, 6, 7], k);
  else if (w.era === 1) c = h < 0.55 ? pickFrom([0, 8, 1], k * 2.7) : h < 0.80 ? 6 : 7; else c = h < 0.72 ? pickFrom([0, 1, 2, 3, 3], k) : h < 0.86 ? 9 : 6;
  if (b.k === 'coop' || b.k === 'church') c = b.c | 0;
  const stone = c === 4 || c === 5 || c === 9, rend = c === 6 || c === 7 || c === 10 || c === 11, h2 = hash2(h * 91.7, k * 37.1), h3 = hash2(k * 53.3, h * 17.9), h4 = hash2(h * 7.7 + 3, k * 71.3), h1b = hash2(k * 19.1 + 5, h * 43.7);
  w.c = c; w.look = Math.floor(hash2(k * 13.7, h * 29.3) * 7.999); w.stone = stone; w.rend = rend; w.old = old;
  w.side = old && stone && h3 < 0.30 ? 1 : old && c === 8 && h3 < 0.5 ? 1 : c;                                            // a stone front on a brick house, as so often
  w.trim = old ? (rend ? pickFrom([c === 10 ? BLACK : CREAM, WHITE, BLACK, BARE], h2) : stone ? (h2 < 0.50 ? BARE : h2 < 0.78 ? WHITE : h2 < 0.88 ? OXBLOOD : BLACK) : h2 < 0.62 ? WHITE : h2 < 0.90 ? BARE : CREAM) : BARE;
  // 0 plain stone lintel, 1 the painted one with a little gable and drops, 2 a shallow arch, 3 none (modern brick), 4 moulded surround
  w.head = old ? (rend ? (h3 < 0.55 ? 4 : 0) : stone ? (h3 < 0.80 ? 0 : 2) : h3 < 0.36 ? 1 : h3 < 0.82 ? 0 : 2) : w.era === 1 ? 0 : h3 < 0.5 ? 0 : 3; if (w.head === 1) w.trim = WHITE;
  // windows: 0 sash, 1 sash with a middle bar, 2 sash of small panes, 3 plastic with a small light on top, 4 pair of casements, 5 wide with openers at the sides, 6 cottage panes
  w.win = old ? (h4 < 0.34 ? 3 : h4 < 0.58 ? 0 : h4 < 0.76 ? 1 : h4 < 0.86 ? 4 : h4 < 0.95 ? 2 : 6) : w.era === 1 ? (h4 < 0.6 ? 4 : 5) : h4 < 0.75 ? 5 : 4;
  w.pair = old && !rend && h1b < 0.34;
  w.bay = town ? 0 : old ? (h2 > 0.70 && !rend ? 1 : 0) : w.era === 1 ? (h2 < 0.75 ? 2 : 1) : 0;                          // 1 one storey, 2 both
  w.eaves = old ? (h3 < 0.8 ? 0 : 1) : 2;                                                                                  // 0 on stone brackets, 1 plain, 2 boxed in with white boards
  w.roof = old ? (stone && h4 > 0.78 ? 1 : 0) : w.era === 1 ? (h4 < 0.5 ? 2 : 0) : h4 < 0.55 ? 3 : h4 < 0.8 ? 2 : 0;        // 0 slate, 1 stone slates, 2 red tiles, 3 concrete tiles
  w.hood = old ? (h4 < 0.22 ? 1 : 0) : w.era === 1 ? (h3 < 0.5 ? 2 : 3) : h3 < 0.55 ? 3 : 2;                                // over the door: 0 nothing, 1 stone on brackets, 2 little roof, 3 flat canopy
  w.pots = h2 < 0.45 ? 0 : h2 < 0.75 ? 1 : 2; w.same = h4 < 0.5; w.frame = old && h3 > 0.86 ? 2 : h3 > 0.72 && old ? 1 : 0; // frames: white, cream, dark
  return w;
}

// a long block on the map is a row of houses that were built one after the other: the next one along
export function anotherWay(b, i) {
  const h = hash2(b.p[0][0] * 0.71 + i * 13.3, b.p[0][1] * 0.37 - i * 5.9), k = hash2(b.p[0][0] * 0.13 - i * 3.7, b.p[0][1] * 0.83 + i * 7.1); return h < 0.4 || !b._way || b.c === 10 || b.c === 11 ? b._way : wayOfBuilding(b, k, hash2(k * 91.3 + i, h * 17.7), !!b._tc);
}

// rows of houses, the way their roofs run and what they are built of
export function planRows(features, { roadIdx, bIdx, reach = 75 }) {
  const list = features.buildings.filter((b) => b.p && b.p.length >= 3 && b._dr < 600 && !b.landmarkModel), id = new Map(list.map((b, i) => [b, i])), up = list.map((_, i) => i), tq = { seg: null, d: 0, t: 0, y: 0 };
  const root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const A = list.map((b) => Math.abs(area2(b.p)));
  // which houses share a wall
  list.forEach((b, i) => {
    b._row = null; if (!TOWN.has(b.k)) return; const s = Math.sign(area2(b.p)); b._joined = 0;
    for (let e = 0; e < b.p.length; e++) {
      const P = b.p[e], Q = b.p[(e + 1) % b.p.length], dx = Q[0] - P[0], dz = Q[1] - P[1], l = Math.hypot(dx, dz); if (l < 2.2) continue;
      const n = bIdx.find((P[0] + Q[0]) / 2 + s * dz / l * 0.45, (P[1] + Q[1]) / 2 - s * dx / l * 0.45), j = n && n !== b ? id.get(n) : undefined;
      if (j === undefined || !TOWN.has(n.k)) continue; b._joined++; if (Math.min(A[i], A[j]) / Math.max(A[i], A[j]) > 0.3) { const p = root(i), q = root(j); if (p !== q) up[q] = p; }
    }
  });
  const rows = new Map(); list.forEach((b, i) => { const r = root(i); if (!rows.has(r)) rows.set(r, []); rows.get(r).push(b); });
  const near = (x, z) => { for (const m of [2, 14, 30]) for (const [ox, oz] of m < 3 ? [[0, 0]] : [[m, 0], [-m, 0], [0, m], [0, -m]]) { const h = roadIdx.query(x + ox, z + oz, 4, (s) => s.ref._w > 2.5 && s.ref.k !== 'service' && s.ref.k !== 'track' && s.ref.k !== 'xc', tq); if (h) return h.seg; } return null; };
  let turned = 0, plans = 0; const seen = new Map();
  for (const m of rows.values()) {
    // ---- the way the roof runs: along the street wherever houses stand in a row
    for (const b of m) {
      if ((b.r || 'flat') === 'flat' || !TOWN.has(b.k)) continue; const [cx, cz] = middle(b.p), s = near(cx, cz); if (!s) continue;
      let rx = s.bx - s.ax, rz = s.bz - s.az; const l = Math.hypot(rx, rz) || 1; rx /= l; rz /= l;
      // the longest wall that runs with the street gives the exact line
      let best = 0, ux = 0, uz = 0; for (let e = 0; e < b.p.length; e++) { const P = b.p[e], Q = b.p[(e + 1) % b.p.length], dx = Q[0] - P[0], dz = Q[1] - P[1], q = Math.hypot(dx, dz); if (q < 1.5) continue; const c = Math.abs(dx * rx + dz * rz) / q; if (c > 0.80 && q * c > best) { best = q * c; ux = dx / q; uz = dz / q; } }
      if (!best) continue; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const q of b.p) { const u = q[0] * ux + q[1] * uz, v = -q[0] * uz + q[1] * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      const along = u1 - u0, deep = v1 - v0, row = m.length > 1 || b.k === 'terrace' || b._tc; if (deep > 17 || (!row && along < deep * 0.8 && hash2(cx, cz) < 0.75)) continue;   // a lone deep house keeps its gable to the street
      b._axis = [ux, uz]; if (along < deep) turned++;
    }
    if (!m.some((b) => b._dr < reach)) continue;
    // ---- what the row is built of: rows of the same street close by are alike
    const o = m.reduce((a, b) => (Math.abs(area2(b.p)) > Math.abs(area2(a.p)) ? b : a)), [ox, oz] = middle(o.p), town = m.some((b) => b._tc), key = `${Math.floor(ox / 52)},${Math.floor(oz / 52)},${o._old ? 1 : 0},${town ? o.c : ''}`;
    if (!seen.has(key) || town) seen.set(key, wayOfBuilding(o, hash2(Math.floor(ox / 52) * 1.31 + (town ? ox : 0), Math.floor(oz / 52) * 2.17), hash2(Math.floor(oz / 52) * 0.73 + (town ? oz : 0), Math.floor(ox / 52) * 3.11), town)); const way = seen.get(key);
    const pitched = m.filter((b) => !b.q && (b.r || 'flat') !== 'flat' && HOMES.has(b.k));
    for (const b of m) {
      const [cx, cz] = middle(b.p), h = hash2(cx * 1.7, cz * 2.3), one = m.length > 2 && !town && h < 0.14 || town && m.length > 1 && h < 0.45, own = b.k === 'pub' || b.k === 'coop' || b.k === 'church' || b.k === 'mill' || !TOWN.has(b.k);
      b._way = one || own ? { ...wayOfBuilding(b, one && !town ? 0.80 + 0.19 * hash2(cz, cx) : h, hash2(cz * 3.1, cx * 1.3), town), ...(one ? { eaves: way.eaves, roof: way.roof, pots: way.pots } : {}) } : way; plans++;
      if (own) { b._way.c = b.c | 0; if (b.k !== 'pub') b._way.side = b._way.c; }
      b._doors = [0, 1, 2, 3, 4, 5].map((q) => pickFrom(DOORS, hash2(cx + q * 7.3, cz - q * 3.1)));
    }
    // heights. The laser map gives the ridge; the eaves follow from how deep the house is and how steep its roof. Along a row the
    // eaves are one line, unless the heights say it really steps
    for (const b of m) {
      if (b.q || (b.r || 'flat') === 'flat' || !TOWN.has(b.k)) continue; const O = spanOf(b), w = b._way, top = b.h, s = w.old ? 0.61 : w.era === 1 ? 0.78 : 0.55, rise = Math.min(O.hw * s, 4.4, top * 0.48);
      b._pitch = rise / Math.max(O.hw, 0.5); b.e = Math.max(2.35, top - rise); b.h = b.e + rise;
    }
    if (pitched.length > 1) { const s = pitched.slice().sort((a, b) => a.b + a.e - b.b - b.e); for (let i = 0; i < s.length;) { let j = i + 1; const y = s[i].b + s[i].e; while (j < s.length && s[j].b + s[j].e - y < 0.6) j++; const g = s.slice(i, j), e = g.reduce((a, b) => a + b.b + b.e, 0) / g.length; for (const b of g) { const r = b.h - b.e; b.e = e - b.b; b.h = b.e + r; } i = j; } }
  }
  return { rows: [...rows.values()].filter((m) => m.length > 1).length, turned, plans };
}
export { area2, HOMES };
