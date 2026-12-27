import { PolygonIndex, SegmentIndex } from './heightfield.js';
import { isDriveway } from './gardens.js';
import { tiltAt } from './crossings.js';

// The pavements beside the streets. Each side of a street is one or more runs: from where the pavement starts to where another street (or a
// house) cuts it off. Where two streets meet, the kerb goes round the corner in a curve and the pavement with it, as real ones do; what the
// curve cuts off belongs to the road. The kerb is dropped at driveways, where a lane without pavements crosses, and beside the mouths of side
// streets, there with buff bobbled slabs (you feel them underfoot). Some streets have a strip of grass between kerb and pavement; it stops
// short of every corner, where the paving reaches out to the kerb. Corners, dropped kerbs and back edges are only built near the ride.
const UP = 0.12, LOW = 0.022, RAMP = 0.75, SCRAP = 4.2;            // how high a kerb stands above the road, how high a dropped one, how long the slope to it
const RANK = { primary: 5, secondary: 4, tertiary: 3, unclassified: 2, residential: 1, service: 0.5 };
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export async function layPavements({ B, roads, KIND, RT, roadIdx, bIdx, near, frames, typeOf, slicer }) {
  const tmp = { seg: null, d: 0, t: 0, y: 0 }, runs = [], patches = [], corners = new PolygonIndex(16), of = new Map(); let count = 0;

  // streets (not lanes and drives) cut a pavement; the test uses their tarmac alone
  const cut = new SegmentIndex(24); for (const r of roads) { const K = KIND[r.k]; if (K && !r.tu && K.t <= RT.MINOR) for (let i = 0; i + 1 < r.p.length; i++) { const a = r.p[i], b = r.p[i + 1]; cut.add(a[0], a[1], a[2], b[0], b[1], b[2], r._w / 2, r); } }

  // ---- where each street has a pavement
  for (const r of roads) {
    const K = KIND[r.k]; if (!K || r.tu || !r._pave || r.p.length < 2) continue;
    const p = r.p, F = frames(p), n = p.length, L = F.L, hw = r._w / 2, vg = r._verge || 0, pw = r._pave; let close = false;
    if (near) { for (let i = 0; i < n && !close; i += 4) close = near(p[i][0], p[i][2]); close = close || near(p[n - 1][0], p[n - 1][2]); }
    const mine = {}; of.set(r, mine);
    for (const side of [-1, 1]) {
      if (r._paveSide && side !== r._paveSide) continue;
      const o = side * (hw + vg + pw * 0.5), list = mine[side] = []; let level = 0; const other = (s) => s.ref !== r && Math.abs((s.ay + s.by) / 2 - level) < 2.5;   // (not what passes over or under it)
      const why = (i, f) => { const j = Math.min(n - 1, i + 1), x = lerp(p[i][0] + F.nx[i] * o, p[j][0] + F.nx[j] * o, f), z = lerp(p[i][2] + F.nz[i] * o, p[j][2] + F.nz[j] * o, f); level = p[i][1]; return cut.query(x, z, -0.2, other, tmp) ? 2 : bIdx && bIdx.find(x, z) ? 1 : 0; };   // 2: another street, 1: a house
      const edge = (i, free) => { let a = 0, b = 1; for (let k = 0; k < 5; k++) { const m = (a + b) / 2; if ((why(i, m) === 0) === free) a = m; else b = m; } return lerp(L[i], L[i + 1], free ? a : b); };   // free: the first half is pavement
      const w = Uint8Array.from(p, (_, i) => why(i, 0)); let run = null;
      for (let i = 0; i < n; i++) {
        if (w[i] === 0) { if (!run) { run = { r, F, side, hw, vg, pw: pw + vg, fa: true, fb: true, a: i ? edge(i - 1, false) : L[0], b: 0, ea: i ? w[i - 1] : 3, eb: 3, close, drops: [], lift: K.lift }; } run.b = L[i]; }
        else if (run) { run.b = edge(i - 1, true); run.eb = w[i]; list.push(run); run = null; }
      }
      if (run) list.push(run);
      for (let k = list.length - 1; k >= 0; k--) { const q = list[k], l = q.b - q.a, two = (q.ea === 2) + (q.eb === 2); if (vg ? l < 6.5 && two : l < SCRAP && two && q.ea >= 2 && q.eb >= 2) list.splice(k, 1); }   // where a street forks or a side street comes in at its very end: scraps in the middle of the junction
      for (const q of list) { q.len = q.b - q.a; q.type = typeOf(r); runs.push(q); }
    }
    if ((++count & 127) === 0) await slicer.tick();
  }

  // a place u metres along a run, o metres to the left of the middle of the street; y: the street's own line there
  const at = (q, u, o, out = {}) => {
    const { F, r } = q, L = F.L, p = r.p; let a = 0, b = p.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (L[m] <= u) a = m; else b = m; }
    const f = L[b] > L[a] ? clamp((u - L[a]) / (L[b] - L[a]), 0, 1) : 0, nx = lerp(F.nx[a], F.nx[b], f), nz = lerp(F.nz[a], F.nz[b], f);
    out.x = lerp(p[a][0], p[b][0], f) + nx * o; out.z = lerp(p[a][2], p[b][2], f) + nz * o; out.nx = nx; out.nz = nz;
    out.y = lerp(p[a][1], p[b][1], f) + (r._meet ? lerp(tiltAt(r, a, F.nx[a] * o, F.nz[a] * o), tiltAt(r, b, F.nx[b] * o, F.nz[b] * o), f) : 0); return out;
  };
  // the end of a run: kerb point K, the way D it points out into the junction, and N from the kerb to the back of the pavement
  // how wide the strip of grass is at u (0: paved up to the kerb), and how far from the kerb the pavement's back lies. fa, fb: the strip stops short
  // of the run's start, end; na, nb: there the pavement swings in to the kerb, to go on beside a street without such a strip
  const st = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, WIDE = 4.6, FLARE = 3.2, swing = (q, u) => Math.min(q.na ? st((u - q.a) / 8) : 1, q.nb ? st((q.b - u) / 8) : 1),
    hole = (q, u) => (q.vg ? q.vg * Math.min(swing(q, u), q.fa && !q.na ? st((u - q.a - WIDE) / FLARE) : 1, q.fb && !q.nb ? st((q.b - u - WIDE) / FLARE) : 1) : 0), outer = (q, u) => (q.vg ? q.pw - q.vg * (1 - swing(q, u)) : q.pw), wideAt = (e) => (e.q.vg && e.q[e.last ? 'nb' : 'na'] ? e.q.pw - e.q.vg : e.q.pw);
  const P = {}, Q = {}, endOf = (q, last) => {
    const u = last ? q.b : q.a, s = last ? 1 : -1, o = q.side * q.hw; at(q, u, o, P); at(q, u - s * Math.min(1.5, Math.max(0.3, q.b - q.a)), o, Q);
    let dx = P.x - Q.x, dz = P.z - Q.z; const l = Math.hypot(dx, dz) || 1, m = Math.hypot(P.nx, P.nz) || 1; dx /= l; dz /= l;
    return { q, last, x: P.x, z: P.z, y: P.y, dx, dz, nx: P.nx / m * q.side, nz: P.nz / m * q.side, u, why: last ? q.eb : q.ea };
  };

  // ---- the corners: every end looks for the end it belongs to
  const ends = [], cells = new Map(), key = (x, z) => Math.floor(x / 9) * 100003 + Math.floor(z / 9);
  { const V = []; for (const q of runs) if (q.vg && q.close) for (const last of [false, true]) V.push(endOf(q, last));   // a street in several pieces: the strip of grass goes on
    for (const e of V) for (const f of V) if (f.q !== e.q && f.q.vg === e.q.vg && Math.hypot(f.x - e.x, f.z - e.z) < 1.2 && e.dx * f.dx + e.dz * f.dz < -0.985) { e.q[e.last ? 'fb' : 'fa'] = false; e.q.on = true; } }
  for (const q of runs) if (q.close) for (const last of [false, true]) { if (q.vg && !q[last ? 'fb' : 'fa']) continue; const e = endOf(q, last); if (near && !near(e.x, e.z)) continue; e.id = ends.length; ends.push(e); const k = key(e.x, e.z); let c = cells.get(k); if (!c) cells.set(k, c = []); c.push(e); }
  const pairs = [];
  for (const e of ends) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const f of cells.get(key(e.x + i * 9, e.z + j * 9)) || []) {
    if (f.id <= e.id || f.q === e.q || Math.abs(f.y - e.y) > 2.5) continue; const dx = f.x - e.x, dz = f.z - e.z; if (dx * dx + dz * dz > 324) continue;
    const cr = e.dx * f.dz - e.dz * f.dx, dot = e.dx * f.dx + e.dz * f.dz;
    if (Math.abs(cr) > 0.2) {
      const t = (dx * f.dz - dz * f.dx) / cr, u = (dx * e.dz - dz * e.dx) / cr, a = -(e.nx * f.dx + e.nz * f.dz), b = -(f.nx * e.dx + f.nz * e.dz); if (t < -8 || t > 14 || u < -8 || u > 14) continue;
      if (a > 0.1 && b > 0.1) pairs.push({ e, f, t, u, kind: 1, score: Math.abs(t) + Math.abs(u) });                                       // the corner of a junction
      else if (a < -0.1 && b < -0.1 && e.why === 3 && f.why === 3 && t > -0.5 && u > -0.5 && t < 8 && u < 8) pairs.push({ e, f, t, u, kind: 2, score: t + u + 3 });   // the outside of a bend where one street goes on as another
    } else if (dot < -0.9) { const g = dx * e.dx + dz * e.dz, side = Math.abs(dx * e.dz - dz * e.dx); if (g > -2 && g < 4 && side < 1.2 && e.nx * f.nx + e.nz * f.nz > 0.5) pairs.push({ e, f, t: 0, u: 0, kind: 3, score: Math.abs(g) + side }); }   // straight on
  }
  // an end with nobody to go on to (a street without pavements begins there) is rounded off: a quarter of a circle back to the hedge
  for (const e of ends) if (e.why === 2 && e.q.len > e.q.pw + 1.5) pairs.push({ e, f: null, kind: 4, score: 1000 });
  pairs.sort((a, b) => a.score - b.score); const taken = new Uint8Array(ends.length);
  // the shape of a corner; null if some of it would lie on a street or in a house (then it is tried again with a wider curve: more = 1, 2, 3)
  const shape = (c, more) => {
    let { e, f } = c, X = null, half = 0, T = 0; const qe = e.q, qf = f ? f.q : qe, back = [qe.a, qe.b, qf.a, qf.b], undo = () => { [qe.a, qe.b, qf.a, qf.b] = back; return null; };
    if (c.kind === 1) {
      // how far before the corner the curve starts: a radius of 3.5 m between small streets, more where a main road is met
      const dot = clamp(e.dx * f.dx + e.dz * f.dz, -1, 1); half = Math.acos(dot) / 2; const big = Math.max(RANK[qe.r.k] || 0, RANK[qf.r.k] || 0), R = Math.max(3.3 + 0.5 * big, qe.pw + 0.3, qf.pw + 0.3), tn = Math.tan(half); T = clamp(R / tn, 1.2, 8.5) * (1 + 0.35 * more);
      const trim = (g, t) => { const q = g.q, k = clamp(T - t, 0, q.len * ((g.last ? q.ea : q.eb) === 3 ? 0.85 : 0.45)); if (g.last) q.b -= k; else q.a += k; return endOf(q, g.last); };
      const ne = trim(e, c.t), nf = trim(f, c.u); ne.id = e.id; nf.id = f.id; e = ne; f = nf;
      const cr = e.dx * f.dz - e.dz * f.dx, dx = f.x - e.x, dz = f.z - e.z, t = Math.abs(cr) > 0.1 ? (dx * f.dz - dz * f.dx) / cr : 0, u = Math.abs(cr) > 0.1 ? (dx * e.dz - dz * e.dx) / cr : 0; if (t < 0.3 || u < 0.3) return undo();
      const A = at(qe, e.u + (e.last ? 1 : -1) * t, qe.side * qe.hw), C = at(qf, f.u + (f.last ? 1 : -1) * u, qf.side * qf.hw); X = { x: e.x + e.dx * t, z: e.z + e.dz * t, y: (A.y + C.y) / 2, t, u, ye: A.y + qe.lift, yf: C.y + qf.lift };
    } else if (c.kind === 4) {
      const id = e.id, k = Math.min(qe.pw + 0.1 + 0.8 * more, qe.len * 0.45); if (e.last) qe.b -= k; else qe.a += k; e = endOf(qe, e.last); e.id = id; T = qe.pw; half = Math.PI / 4;
      const x = e.x + (e.dx + e.nx) * T, z = e.z + (e.dz + e.nz) * T, g = cut.query(x, z, 1.5, (s) => s.ref !== qe.r && Math.abs(s.ay - e.y) < 2.5, tmp), y = g ? g.y : e.y; f = { x, z, y, dx: -e.nx, dz: -e.nz, nx: -e.dx, nz: -e.dz, id, u: 0 }; X = { x: e.x + e.dx * T, z: e.z + e.dz * T, y: (e.y + y) / 2, t: T, u: T, ye: e.y + qe.lift, yf: y + qe.lift };
    } else if (c.kind === 2) { half = Math.acos(clamp(e.dx * f.dx + e.dz * f.dz, -1, 1)) / 2; X = { x: e.x + e.dx * c.t, z: e.z + e.dz * c.t, y: (e.y + f.y) / 2, t: c.t, u: c.u }; }
    // the kerb line round the corner (an arc of a circle where both sides are alike), and the back of the pavement beside it
    const n = c.kind === 3 ? 1 : clamp(Math.ceil((Math.PI - 2 * half) / 0.19), 3, 10), w = Math.sin(half), K = [], O = [], left = e.nx * e.dz - e.nz * e.dx > 0, sg = left ? 1 : -1;
    for (let i = 0; i <= n; i++) {
      const t = i / n; if (c.kind === 3) { K.push({ x: lerp(e.x, f.x, t), z: lerp(e.z, f.z, t), y: lerp(e.y, f.y, t) }); continue; }
      const a = (1 - t) * (1 - t), b = 2 * w * t * (1 - t), d = t * t, s = a + b + d; K.push({ x: (a * e.x + b * X.x + d * f.x) / s, z: (a * e.z + b * X.z + d * f.z) / s, y: (a * e.y + b * X.y + d * f.y) / s });
    }
    const R = c.kind === 1 || c.kind === 4 ? Math.min(X.t, X.u) * Math.tan(half) : 99; let len = 0;
    for (let i = 0; i <= n; i++) {
      const k = K[i]; let nx, nz; if (i === 0) { nx = e.nx; nz = e.nz; } else if (i === n) { nx = f.nx; nz = f.nz; } else { const a = K[i - 1], b = K[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; nx = (b.z - a.z) / l * sg; nz = -(b.x - a.x) / l * sg; }
      const full = lerp(wideAt(e), f.q ? wideAt(f) : qe.pw, i / n), d = i === 0 || i === n ? full : Math.min(full, R - 0.03); O.push({ x: k.x + nx * d, z: k.z + nz * d }); k.nx = nx; k.nz = nz; k.d = d; if (i) len += Math.hypot(k.x - K[i - 1].x, k.z - K[i - 1].z); k.u = len;
      if (i && i < n && (cut.query(k.x + nx * d * 0.5, k.z + nz * d * 0.5, -0.25, (g) => Math.abs((g.ay + g.by) / 2 - k.y) < 2.5, tmp) || (bIdx && bIdx.find(k.x + nx * d * 0.5, k.z + nz * d * 0.5)))) return undo();
    }
    return { e, f, X: c.kind === 1 || c.kind === 4 ? X : null, K, O, sg };
  };
  for (const c of pairs) {
    if (taken[c.e.id] || (c.f && taken[c.f.id])) continue; let S = null; if (c.kind === 3 && !c.e.q.vg !== !c.f.q.vg) { const v = c.e.q.vg ? c.e : c.f; v.q[v.last ? 'nb' : 'na'] = true; } for (let k = 0; k < (c.kind === 1 || c.kind === 4 ? 4 : 1) && !S; k++) S = shape(c, k); if (!S) continue;
    const { e, f, X, K, O, sg } = S, qe = e.q, qf = f.q || qe;
    taken[e.id] = taken[f.id] = 1; qe.on = qf.on = true; const C = { K, O, X, q: qe, roads: c.kind === 1 ? [qe.r, qf.r] : null, legs: c.kind === 1 ? [[qe, e.u, e.last ? 1 : -1, X.t], [qf, f.u, f.last ? 1 : -1, X.u]] : null, from: { q: qe, last: e.last }, to: f.q ? { q: f.q, last: f.last } : null, u0: e.u, dir: e.last ? 1 : -1, sg, lift: Math.max(qe.lift, qf.lift) }; patches.push(C);
    if (c.kind !== 3) corners.add([...K, ...O.slice().reverse()].map((k) => [k.x, k.z]), C, 4);
    // people cross the smaller of the two streets here
    if (c.kind === 1) { const d = (RANK[qe.r.k] || 0) - (RANK[qf.r.k] || 0) || qe.r._w - qf.r._w, m = d > 0 ? f : e, q = m.q; if (q.b - q.a > 4.5) q.drops.push(m.last ? [q.b - 2.3, q.b - 0.6, 1] : [q.a + 0.6, q.a + 2.3, 1]); }
  }

  // scraps left over in the middle of a junction, joined to nothing
  for (let k = runs.length - 1; k >= 0; k--) { const q = runs[k]; if (!q.close || q.on || q.b - q.a > 5 || (q.ea !== 2 && q.eb !== 2) || q.ea === 1 || q.eb === 1) continue; if (near) { at(q, (q.a + q.b) / 2, 0, P); if (!near(P.x, P.z)) continue; } runs.splice(k, 1); const l = of.get(q.r)[q.side], i = l.indexOf(q); if (i >= 0) l.splice(i, 1); }

  // ---- where the kerb is dropped for cars
  for (const q of runs) if (q.close && !q.r._tc) {
    if (q.r.k === 'residential' && !q.vg) for (let c = Math.floor(q.a / 6); c * 6 < q.b; c++) if (isDriveway(c * 6 + 3, q.side, q.hw)) q.drops.push([c * 6 + 1.3, c * 6 + 4.7, 0]);
    let from = null; const lane = (s) => s.ref !== q.r && !s.ref._pave && KIND[s.ref.k] && KIND[s.ref.k].t <= RT.TRACK;
    for (let u = q.a; u <= q.b + 1; u += 1) { at(q, Math.min(u, q.b), q.side * (q.hw + q.pw * 0.5), P); const on = u <= q.b && roadIdx.query(P.x, P.z, 0, lane, tmp); if (on && from == null) from = u; if (!on && from != null) { q.drops.push([Math.max(q.a, from - 0.6), Math.min(q.b, u - 0.4), 2]); from = null; } }
    q.drops = q.drops.filter((d) => d[1] > q.a && d[0] < q.b);
  }
  const kerb = (q, u, rear) => { let k = 0; for (const d of q.drops) if (!rear || d[2] === 2) k = Math.max(k, u >= d[0] && u <= d[1] ? 1 : 1 - Math.min(1, (u < d[0] ? d[0] - u : u - d[1]) / RAMP)); return UP - (UP - (rear ? 0.03 : LOW)) * k; };   // d[2]: 0 a drive, 1 people cross, 2 a lane (there the back comes down as well)

  // ---- laid down
  const wallTo = (prev, a, b, face) => { if (!prev) return; if (face > 0) B.idx.push(prev[0], prev[1], a, a, prev[1], b); else B.idx.push(prev[0], a, prev[1], prev[1], a, b); };
  count = 0; B.gw = null;
  for (const q of runs) {
    const { r, F, side, hw, vg, pw, lift } = q, L = F.L, p = r.p; if (q.b - q.a < 0.05) continue; B.cross = r._cross != null ? r._cross : null;
    const U = [q.a]; for (let i = 0; i < p.length; i++) if (L[i] > q.a + 0.02 && L[i] < q.b - 0.02) U.push(L[i]); U.push(q.b); for (const d of q.drops) for (const u of [d[0] - RAMP, d[0], d[1], d[1] + RAMP]) if (u > q.a + 0.02 && u < q.b - 0.02) U.push(u); if (vg) for (const [o, d, on] of [[q.a, 1, q.fa], [q.b, -1, q.fb]]) if (on) for (const f of [0, 0.2, 0.4, 0.6, 0.8, 1]) { const u = o + d * (WIDE + FLARE * f); if (u > q.a + 0.02 && u < q.b - 0.02) U.push(u); }
    if (q.drops.length || vg) U.sort((a, b) => a - b);
    let s = null, k1 = null, k2 = null, k3 = null, k4 = null, back = null, was = 0;
    U.forEach((u) => {
      const h = q.drops.length ? kerb(q, u) : UP, top = q.drops.length ? kerb(q, u, true) : UP, w = hole(q, u), wide = outer(q, u), front = side * (hw + w), rear = side * (hw + wide), m = 1 + wide - w; at(q, u, front, P); at(q, u, rear, Q);
      const a = B.vert(P.x, P.y + lift + h, P.z, 0, 1, 0, u, front, hw + w, q.type, m), b = B.vert(Q.x, Q.y + lift + top, Q.z, 0, 1, 0, u, rear, hw + w, q.type, m), l = side > 0 ? a : b, g = side > 0 ? b : a;
      if (s) B.idx.push(s[0], l, s[1], s[1], l, g); s = [l, g];
      // the face of the kerb
      const nx = -P.nx * side, nz = -P.nz * side; at(q, u, side * hw, P); const c = [B.vert(P.x, P.y + lift - 0.02, P.z, nx, 0, nz, u, 0, hw, RT.KERB, 1), B.vert(P.x, P.y + lift + h, P.z, nx, 0, nz, u, h, hw, RT.KERB, 1)]; wallTo(k1, c[0], c[1], -side); k1 = c;
      if (vg) {   // beside a strip of grass: the top and the back of the kerb stones, and the edging along the front of the pavement
        const on = w > 0.02 || was > 0.02, o1 = Math.min(w, 0.13); was = w; at(q, u, side * hw, P); const i = B.vert(P.x, P.y + lift + h, P.z, 0, 1, 0, u, UP, hw, RT.KERB, 1); at(q, u, side * (hw + o1), P); const j = B.vert(P.x, P.y + lift + h, P.z, 0, 1, 0, u, UP, hw, RT.KERB, 1), y = side > 0 ? [i, j] : [j, i];
        if (on && k3) B.idx.push(k3[0], y[0], k3[1], k3[1], y[0], y[1]); k3 = y; const d = [B.vert(P.x, P.y + lift - 0.30, P.z, -nx, 0, -nz, u, 0, hw, RT.KERB, 1), B.vert(P.x, P.y + lift + h, P.z, -nx, 0, -nz, u, UP, hw, RT.KERB, 1)]; if (on) wallTo(k4, d[0], d[1], side); k4 = d;
        at(q, u, front, P); const e = [B.vert(P.x, P.y + lift - 0.30, P.z, nx, 0, nz, u, 0, hw, RT.KERB, 1), B.vert(P.x, P.y + lift + h, P.z, nx, 0, nz, u, UP, hw, RT.KERB, 1)]; if (on) wallTo(k2, e[0], e[1], -side); k2 = e;
      }
      if (q.close) { const e = [B.vert(Q.x, Q.y + lift + top - 0.42, Q.z, -nx, 0, -nz, u, 0, hw, RT.KERB, 1), B.vert(Q.x, Q.y + lift + top, Q.z, -nx, 0, -nz, u, UP, hw, RT.KERB, 1)]; wallTo(back, e[0], e[1], side); back = e; }   // the edging along the back, where the ground lies lower
    });
    // bobbled slabs where people cross
    for (const d of q.drops) if (d[2] === 1) { let v = null; for (const u of [d[0], d[1]]) { const e = [0.13, 0.93].map((o) => { at(q, u, side * (hw + o), P); return B.vert(P.x, P.y + lift + LOW + (UP - LOW) * o / pw + 0.009, P.z, 0, 1, 0, u - d[0], o, hw, RT.TACT, 1); }), l = side > 0 ? e[0] : e[1], g = side > 0 ? e[1] : e[0]; if (v) B.idx.push(v[0], l, v[1], v[1], l, g); v = [l, g]; } }
    if ((++count & 255) === 0) await slicer.tick();
  }
  B.cross = null;
  for (const C of patches) {
    const { K, O, X, q, u0, dir, sg, lift } = C, left = sg > 0, hw = q.hw, side = q.side, m = 1 + q.pw; let s = null, k1 = null, back = null, fan = null, c0 = null;
    K.forEach((k, i) => {
      const u = u0 + dir * k.u, o = O[i], y = k.y + lift, a = B.vert(k.x, y + UP, k.z, 0, 1, 0, u, side * hw, hw, q.type, m), b = B.vert(o.x, y + UP, o.z, 0, 1, 0, u, side * (hw + k.d), hw, q.type, m), l = left ? a : b, g = left ? b : a;
      if (s) B.idx.push(s[0], l, s[1], s[1], l, g); s = [l, g];
      const c = [B.vert(k.x, y - 0.02, k.z, -k.nx, 0, -k.nz, u, 0, hw, RT.KERB, 1), B.vert(k.x, y + UP, k.z, -k.nx, 0, -k.nz, u, UP, hw, RT.KERB, 1)]; wallTo(k1, c[0], c[1], left ? -1 : 1); k1 = c;
      const e = [B.vert(o.x, y + UP - 0.42, o.z, k.nx, 0, k.nz, u, 0, hw, RT.KERB, 1), B.vert(o.x, y + UP, o.z, k.nx, 0, k.nz, u, UP, hw, RT.KERB, 1)]; wallTo(back, e[0], e[1], left ? 1 : -1); back = e;
      if (X) { if (!c0) c0 = B.vert(X.x, X.y + lift - 0.003, X.z, 0, 1, 0, u0, hw * 0.5, hw, RT.MINOR, 0); const v = B.vert(k.x, y - 0.003, k.z, 0, 1, 0, u, hw * 0.5, hw, RT.MINOR, 0); if (fan != null) { if (left) B.idx.push(c0, v, fan); else B.idx.push(c0, fan, v); } fan = v; }   // the bit of road the curve cuts off
    });
    // a street that bends as it leaves the junction: its own edge runs beside the straight line the corner is drawn from; what lies between is road too
    if (X && C.legs) for (const [g, u1, d, far] of C.legs) {
      const p0 = [X.x, X.y + lift - 0.006, X.z], pt = (u) => { at(g, u, g.side * g.hw, P); return [P.x, P.y + g.lift - 0.006, P.z]; }; let a = pt(u1);
      for (let l = 1; l <= far + 1.5; l += 1) { const b = pt(u1 + d * l), up = (a[2] - p0[2]) * (b[0] - p0[0]) - (a[0] - p0[0]) * (b[2] - p0[2]); if (Math.abs(up) > 0.02) { const i = [p0, a, b].map((v) => B.vert(v[0], v[1], v[2], 0, 1, 0, u1, g.hw * 0.5, g.hw, RT.MINOR, 0)); if (up > 0) B.idx.push(i[0], i[1], i[2]); else B.idx.push(i[0], i[2], i[1]); } a = b; }
    }
    // the two streets do not lie at quite the same height there: small pieces close the step at either edge of it
    if (X) for (const [k, y] of [[K[0], X.ye], [K[K.length - 1], X.yf]]) { const a = B.vert(X.x, y, X.z, 0, 1, 0, u0, hw * 0.5, hw, RT.MINOR, 0), b = B.vert(X.x, X.y + lift - 0.003, X.z, 0, 1, 0, u0, hw * 0.5, hw, RT.MINOR, 0), c = B.vert(k.x, k.y + lift - 0.003, k.z, 0, 1, 0, u0, hw * 0.5, hw, RT.MINOR, 0); B.idx.push(a, b, c, a, c, b); }
  }

  for (const [r, mine] of of) if (r._verge) { const L = frames(r.p).L; r._hole = (side, i, t) => { const u = L[i] + (L[i + 1] - L[i]) * t, l = mine[side]; if (l) for (const q of l) if (u >= q.a && u <= q.b) return [hole(q, u), outer(q, u)]; return [0, r._pave + r._verge]; }; }
  // which points of a street have a pavement beside them (walkers step down where it stops)
  for (const [r, mine] of of) { r._kept = {}; for (const side of [-1, 1]) if (mine[side]) r._kept[side] = Uint8Array.from(r.p, (_, i) => { const u = mine[side][0] ? mine[side][0].F.L[i] : 0; return mine[side].some((q) => u >= q.a - 1e-3 && u <= q.b + 1e-3) ? 1 : 0; }); }
  return {
    corners, runs: runs.length, patches, open: ends.filter((e) => !taken[e.id]), strips: runs, UP,
    /** the place u metres along a strip, w metres from the kerb towards the houses, on the surface: { x, y, z, nx, nz } (n points to the street's left) */
    spot(q, u, w, out) { at(q, u, q.side * (q.hw + w), out); const f = clamp(w / q.pw, 0, 1), h = w < 0 ? 0 : q.drops.length ? lerp(kerb(q, u), kerb(q, u, true), f) : UP; out.y += q.lift + h; return out; },
    /** how high the pavement lies above the street's line for somebody at (x, z) beside piece i of street r; null where there is none */
    up(r, side, i, x, z) {
      const mine = of.get(r), list = mine && mine[side], p = r.p; if (!list || !list.length || i + 1 >= p.length) return null; const F = list[0].F, dx = p[i + 1][0] - p[i][0], dz = p[i + 1][2] - p[i][2], l = dx * dx + dz * dz || 1, t = clamp(((x - p[i][0]) * dx + (z - p[i][2]) * dz) / l, 0, 1), u = lerp(F.L[i], F.L[i + 1], t), o = Math.abs((x - p[i][0]) * dz - (z - p[i][2]) * dx) / Math.sqrt(l);
      for (const q of list) if (u >= q.a && u <= q.b) { const h = q.drops.length ? kerb(q, u) : UP; return q.lift + lerp(h, q.drops.length ? kerb(q, u, true) : UP, clamp((o - q.hw) / q.pw, 0, 1)); } return null;
    },
    /** the height of a corner's pavement at (x, z), or null */
    corner(x, z) { const C = corners.find(x, z); if (!C) return null; let best = 1e9, y = 0; for (const k of C.K) { const d = (k.x - x) ** 2 + (k.z - z) ** 2; if (d < best) { best = d; y = k.y; } } return y + C.lift + UP; },
  };
}
