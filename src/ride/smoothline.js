import { sliceLine } from './route.js';

// The riding line. Course lines are traced from maps, laser scans and flyers, and a traced line wanders a few decimetres
// from side to side every 15-30 m. Nobody rides like that, and a bike that follows it keeps falling from one side to the
// other. This finds the smoothest line that stays within `reach` metres of the traced one: real bends stay, the wander goes.
//   smallest sum of |third difference|^2 with |moved| <= reach  (ADMM: a banded solve, then back inside the reach, repeated)

// H = c D3'D3 + I for n points in a row, as L D L' with three bands
function factor(n, c) {
  const w = [-1, 3, -3, 1], b = [new Float64Array(n).fill(1), new Float64Array(n), new Float64Array(n), new Float64Array(n)];
  for (let i = 0; i + 3 < n; i++) for (let p = 0; p < 4; p++) for (let q = p; q < 4; q++) b[q - p][i + p] += c * w[p] * w[q];
  const d = new Float64Array(n), l1 = new Float64Array(n), l2 = new Float64Array(n), l3 = new Float64Array(n);   // l1[i] = L[i+1][i], ...
  for (let i = 0; i < n; i++) {
    let v = b[0][i];
    if (i > 0) v -= l1[i - 1] ** 2 * d[i - 1];
    if (i > 1) v -= l2[i - 2] ** 2 * d[i - 2];
    if (i > 2) v -= l3[i - 3] ** 2 * d[i - 3];
    d[i] = v;
    let a1 = b[1][i], a2 = b[2][i];
    if (i > 0) { a1 -= l2[i - 1] * d[i - 1] * l1[i - 1]; a2 -= l3[i - 1] * d[i - 1] * l1[i - 1]; }
    if (i > 1) a1 -= l3[i - 2] * d[i - 2] * l2[i - 2];
    l1[i] = a1 / v; l2[i] = a2 / v; l3[i] = b[3][i] / v;
  }
  return (r) => {
    for (let i = 0; i < n; i++) r[i] -= (i > 0 ? l1[i - 1] * r[i - 1] : 0) + (i > 1 ? l2[i - 2] * r[i - 2] : 0) + (i > 2 ? l3[i - 3] * r[i - 3] : 0);
    for (let i = n - 1; i >= 0; i--) r[i] = r[i] / d[i] - (i + 1 < n ? l1[i] * r[i + 1] : 0) - (i + 2 < n ? l2[i] * r[i + 2] : 0) - (i + 3 < n ? l3[i] * r[i + 3] : 0);
  };
}

// px, pz: points about 2 m apart in a row; reach: how far each may move. Returns the smooth [x, z]
function solveRow(px, pz, reach, turns) {
  const n = px.length, solve = factor(n, 200), zx = Float64Array.from(px), zz = Float64Array.from(pz), ux = new Float64Array(n), uz = new Float64Array(n), x = new Float64Array(n), z = new Float64Array(n);
  for (let t = 0; t < turns; t++) {
    for (let i = 0; i < n; i++) { x[i] = zx[i] - ux[i]; z[i] = zz[i] - uz[i]; }
    solve(x); solve(z);
    for (let i = 0; i < n; i++) {
      const ax = 1.6 * x[i] - 0.6 * zx[i] + ux[i], az = 1.6 * z[i] - 0.6 * zz[i] + uz[i], dx = ax - px[i], dz = az - pz[i], d = Math.hypot(dx, dz), k = d > reach[i] ? reach[i] / d : 1;
      zx[i] = px[i] + dx * k; zz[i] = pz[i] + dz * k; ux[i] = ax - zx[i]; uz[i] = az - zz[i];
    }
  }
  return [x, z];
}

// how far each point may move: `tight` in the tightest turns (radius under about 7 m: a junction, where there is room), else `reach`
function reachAt(P, n, reach, tight) {
  const w = new Float64Array(n).fill(reach); if (!(tight > reach)) return w;
  for (let i = 2; i + 2 < n; i++) {
    const a = Math.atan2(P[i][0] - P[i - 2][0], P[i][2] - P[i - 2][2]), b = Math.atan2(P[i + 2][0] - P[i][0], P[i + 2][2] - P[i][2]), k = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) / 4, r = reach + (tight - reach) * Math.min(1, Math.max(0, (k - 0.07) / 0.07));
    for (let j = Math.max(0, i - 4); j <= Math.min(n - 1, i + 4); j++) w[j] = Math.max(w[j], reach + (r - reach) * (1 - Math.abs(j - i) / 6));
  }
  return w;
}

const PAD = 90;                                                   // a line forgets what happens this many points away
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// def: a course line { pts, lead } -> a copy with the smooth line in pts, and `keep`: the lengths of the traced line, so that
// distances, best times and ghosts stay what they were. closed: the line is a loop. height(x, z): the ground, to follow it sideways
export function smoothCourse(def, { closed, reach = 0.5, tight = reach, height = null, turns = 100 } = {}) {
  const src = def.pts; let P = [], lead = 0; const from = [];
  src.forEach((p, i) => { if (!i || Math.hypot(p[0] - src[i - 1][0], p[2] - src[i - 1][2]) > 0.05) { P.push(p); } from.push(P.length - 1); if (closed && i === (def.lead || 0)) lead = P.length - 1; });
  const back = closed && Math.hypot(P[lead][0] - P[P.length - 1][0], P[lead][2] - P[P.length - 1][2]) < 0.05;   // the last point repeats the first one
  const n = back ? P.length - 1 : P.length, m = n - lead;
  if (m < 40) return def;
  const R = reachAt(P, n, reach, tight);
  const X = new Float64Array(P.length), Z = new Float64Array(P.length);
  if (closed) {                                                    // round the loop: carry on past both ends, and keep the middle
    const pad = Math.min(PAD, m), N = m + 2 * pad, at = (i) => P[lead + (((i - pad) % m) + m) % m], px = Float64Array.from({ length: N }, (_, i) => at(i)[0]), pz = Float64Array.from({ length: N }, (_, i) => at(i)[2]);
    const [x, z] = solveRow(px, pz, Float64Array.from({ length: N }, (_, i) => R[lead + (((i - pad) % m) + m) % m]), turns);
    for (let i = 0; i < m; i++) { X[lead + i] = x[i + pad]; Z[lead + i] = z[i + pad]; }
    if (back) { X[n] = X[lead]; Z[n] = Z[lead]; }
    if (lead > 3) {                                                // the start section runs into the finished loop
      const M = Math.min(60, m), N2 = lead + M, fixed = (i) => i >= lead, qx = Float64Array.from({ length: N2 }, (_, i) => (fixed(i) ? X[i] : P[i][0])), qz = Float64Array.from({ length: N2 }, (_, i) => (fixed(i) ? Z[i] : P[i][2]));
      const [a, b] = solveRow(qx, qz, Float64Array.from({ length: N2 }, (_, i) => (fixed(i) ? 1e-4 : R[i])), turns * 2);
      for (let i = 0; i < lead; i++) { X[i] = a[i]; Z[i] = b[i]; }
    } else for (let i = 0; i < lead; i++) { X[i] = P[i][0]; Z[i] = P[i][2]; }
  } else { const [x, z] = solveRow(Float64Array.from(P, (p) => p[0]), Float64Array.from(P, (p) => p[2]), R, turns); X.set(x); Z.set(z); }
  const Q = P.map((p, i) => [X[i], height ? p[1] + Math.max(-0.4, Math.min(0.4, height(X[i], Z[i]) - height(p[0], p[2]))) : p[1], Z[i], ...p.slice(3)]);
  const len = (a, b) => { let d = 0; for (let i = a + 1; i <= b; i++) d += dist(P[i], P[i - 1]); return d; };
  return { ...def, pts: src.map((p, i) => Q[from[i]]), keep: { lead: len(0, lead), lap: len(lead, n - 1) + (closed ? dist(P[n - 1], P[lead]) : 0) } };
}

// The line the game rides for a course (C = its spec): { ride: the part that is ridden, whole: the line it was cut from }.
// Off the road the whole line is smoothed, so that the trail can go with it (moveTrail); on a road only the rider's own
// path is, by half a metre (0.7 m in the tightest junctions), which stays on the tarmac all the way round. height(x, z): the ground
export function ridingLine(line, C, height = null) {
  const closed = C.topology === 'loop', { from, to } = C.world;
  if (!C.surface.cornerMu) return { whole: line, ride: smoothCourse(sliceLine(line, from, to), { closed, reach: 0.5, tight: 0.7 }) };
  const whole = smoothCourse(line, { closed, reach: Math.min(0.85, (line.width || 5) * 0.21), height });
  return { whole, ride: sliceLine(whole, from, to) };
}

// Off the road the painted trail lies under the course line, point for point: it goes where the line goes
export function moveTrail(roads, was, now) {
  const at = new Map(was.map((p, i) => [p[0] + ',' + p[2], i])); let n = 0;
  for (const r of roads) if (r.k === 'xc' || r.k === 'stone') r.p = r.p.map((p) => { const i = at.get(p[0] + ',' + p[2]); if (i === undefined) return p; n++; const q = now[i]; return [q[0], p[1] + q[1] - was[i][1], q[2], ...p.slice(3)]; });
  return n;
}
