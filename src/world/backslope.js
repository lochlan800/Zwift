// The back of a roof. The laser survey (features.json "q", tools/house_parts.py) has one height a metre, and the narrow slope at the back of an old
// house can fall between them. It then says: one slope, highest at the wall behind, and the house looks sawn in half. Where that wall would
// stand free over a lower roof or a yard, the roof gets its ridge here and a short slope down behind it, as houses have them. A narrow strip that
// leans on the house and is measured a step too high ends under the house's own eaves. And two slopes back to back are one roof with one ridge.
const HOMES = new Set(['house', 'terrace', 'residential', 'other', 'commercial', 'retail', 'pub']), STEP = 0.45, NARROW = 3.2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// one measured part: its corner, its two directions and how long they are
function frame(v) {
  const L1 = Math.hypot(v[2] - v[0], v[3] - v[1]) || 1, L2 = Math.hypot(v[6] - v[0], v[7] - v[1]) || 1;
  return { x: v[0], z: v[1], ax: (v[2] - v[0]) / L1, az: (v[3] - v[1]) / L1, cx: (v[6] - v[0]) / L2, cz: (v[7] - v[1]) / L2, L1, L2 };
}
/** how high the roof of a measured part is over a place; null where it is not */
export function roofAt(q, x, z) {
  const v = q.v, F = frame(v), dx = x - F.x, dz = z - F.z, s = (dx * F.ax + dz * F.az) / F.L1, t = (dx * F.cx + dz * F.cz) / F.L2; if (s < 0 || s > 1 || t < 0 || t > 1) return null;
  const [e, h, kind, across, side, rp = 0.5, e0 = e, e1 = e] = q.as || v.slice(8), f = across ? s : t;
  if (kind === 1) return f < rp ? e0 + (h - e0) * f / rp : e1 + (h - e1) * (1 - f) / (1 - rp);
  if (kind === 2) { const w = Math.min(F.L1, F.L2) / 2; return e + (h - e) * Math.min(1, Math.min(s, 1 - s) * F.L1 / w, Math.min(t, 1 - t) * F.L2 / w); }
  return kind === 3 ? e + (h - e) * (side === 1 || side === 3 ? f : 1 - f) : h;
}

// what the roof of one part becomes: null when it may stay as it is
function behind(b, q, bIdx) {
  const F = frame(q.v); let [e, h, , across, side] = q.v.slice(8); const deep = across ? F.L1 : F.L2, long = across ? F.L2 : F.L1, up = side === 1 || side === 3;   // up: it rises from the first corner on
  if (h - e > deep * 0.8) h = e + deep * 0.55;
  // what stands behind the high wall
  let free = 0, own = 0, y = -99; for (const f of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    let r = null; for (const d of [0.3, 0.7, 1.2]) {
      const s = up ? deep + d : -d, x = F.x + (across ? F.ax * s + F.cx * f * long : F.cx * s + F.ax * f * long), z = F.z + (across ? F.az * s + F.cz * f * long : F.cz * s + F.az * f * long), over = (o, x, z) => o.q.reduce((m, p) => (p === q ? m : Math.max(m, roofAt(p, x, z) ?? -99)), -99);
      let at = over(b, x, z); if (at >= 0) own++; else { const o = bIdx.find(x, z); if (o && o !== b) { at = o.q ? over(o, x, z) : -99; at = (at < 0 ? o.h || 5 : at) + (o.b || 0) - (b.b || 0); } } if (at > -99) { r = at; break; }
    }
    if (r === null || r < h - STEP) free++; if (r !== null) y = Math.max(y, r);
  }
  if (deep < NARROW) {   // a strip along the house
    const up1 = h - y; if (own < 4 || up1 < 0.3 || y < 2.4) return null; if (up1 < 1.8) { const top = +(y + 0.02).toFixed(2); return [...q.v.slice(0, 8), +Math.max(1.9, Math.min(e, top - 0.35 * deep)).toFixed(2), top, 3, across, side]; }
    return deep < 2 || h - e < 0.8 ? null : [...q.v.slice(0, 8), e, +(h - 0.25 * (h - e)).toFixed(2), 1, across, side];
  }
  if (free < 4 || y > h - STEP) return null;
  const slope = (h - e) / deep, w = clamp(deep * 0.3, 1.0, 2.4), top = h - 0.5 * slope * w, back = Math.min(top - 0.3, Math.max(top - clamp(slope * 1.1, 0.35, 0.9) * w, y));
  return [...q.v.slice(0, 8), Math.min(e, back), +top.toFixed(2), 1, across, side, up ? 1 - w / deep : w / deep, up ? e : +back.toFixed(2), up ? +back.toFixed(2) : e];
}

// Two slopes that rise towards each other: the longer one says how high the ridge is, and a slope that would be too steep for slates starts higher up
const STEEP = 0.78, fall = (v) => { const F = frame(v), k = v[12] === 1 || v[12] === 3 ? -1 : 1; return v[11] ? [F.ax * k, F.az * k, F.L1, F.L2] : [F.cx * k, F.cz * k, F.L2, F.L1]; };
function halves(b) {
  const L = b.q.filter((q) => q.v[10] === 3 && !q.half).map((q) => ({ q, f: fall(q.v) })).sort((p, r) => r.f[3] - p.f[3]); let n = 0;
  for (const { q, f: [x, z, deep, long] } of L) {
    if (q.half || deep < 1.8 || long < 3) continue; const F = frame(q.v), mx = F.x + (F.ax * F.L1 + F.cx * F.L2) / 2 - x * deep / 2, mz = F.z + (F.az * F.L1 + F.cz * F.L2) / 2 - z * deep / 2, with_ = new Set(); let on = 0;   // (the middle of its high edge)
    for (const f of [-0.4, -0.2, 0, 0.2, 0.4]) { const px = mx - x * 0.5 - z * f * long, pz = mz - z * 0.5 + x * f * long; for (const o of L) if (o.q !== q && !o.q.half && o.f[0] * x + o.f[1] * z < -0.95 && o.f[2] >= 1.8 && Math.abs(o.q.v[9] - q.v[9]) < 1.6) { const y = roofAt(o.q, px, pz); if (y !== null && y > o.q.v[9] - 0.75 * (o.q.v[9] - o.q.v[8]) / o.f[2] - 0.05) { on++; with_.add(o); break; } } }
    if (on < 4) continue; for (const o of [{ q, f: [x, z, deep] }, ...with_]) { const v = o.q.v, h = q.v[9], e = +Math.min(h - 0.3, Math.max(v[8], h - STEEP * o.f[2])).toFixed(2); if (o.q !== q && (v[9] !== h || e !== v[8])) n++; o.q.v = [...v.slice(0, 8), e, h, ...v.slice(10)]; o.q.half = true; }
  }
  return n;
}

/** the roofs that get a back slope: changes their parts and says how many. bIdx: which building stands where */
export function backSlopes(buildings, bIdx) {
  let left = [], n = 0; for (const b of buildings) if (b.q && b.q.length > 1 && HOMES.has(b.k)) halves(b);
  // a house whose low roof was measured as flat is built with a ridge (partsOf in houses.js): this is how high its eaves are then
  for (const { q: [q] = [], k, r = 'flat' } of buildings) if (q && q.v[10] === 0 && r !== 'flat' && q.v[9] > 3.6 && (k === 'house' || k === 'terrace' || k === 'residential')) { const F = frame(q.v), w = (q.v[11] ? F.L1 : F.L2) / 2; if (w > 1.6 && w < 7) { const rise = Math.min(w * 0.42, 2.2), top = q.v[9] + rise * 0.45; q.as = [top - rise, top, 1, q.v[11], 0]; } }
  for (const b of buildings) if (b.q && HOMES.has(b.k)) for (const q of b.q) if (q.v[10] === 3 && !q.half) {
    const [x0, z0, x1, z1, , , x3, z3, e, h, , across] = q.v, L1 = Math.hypot(x1 - x0, z1 - z0), L2 = Math.hypot(x3 - x0, z3 - z0); const deep = across ? L1 : L2, long = across ? L2 : L1; if (deep >= NARROW ? long >= 3 && h >= 4.2 && h - e >= 0.8 : deep > 1.2 && long > 2.2 && h - e > 0.3) left.push([b, q]);   // (sheds and porches do have one slope)
  }
  // all are looked at before any is changed, and once more after that: the house next door may be lower now
  for (let i = 0; i < 3; i++) { const plan = left.map(([b, q]) => [q, behind(b, q, bIdx)]).filter((p) => p[1]); if (!plan.length) break; for (const [q, v] of plan) { q.v = v; q.behind = true; } n += plan.length; left = left.filter(([, q]) => !q.behind); }
  return n;
}
