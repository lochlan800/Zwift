import { mulberry32 } from './heightfield.js';

// =====================================================================================
// Grows trees the way they grow: a trunk, limbs that leave it at the angle that kind of tree has and reach out to the
// outline of its crown, branches off the limbs, and leafy twigs ("sprays") off the branches. Nothing here knows about
// three.js: the result is plain numbers in metres (foot of the trunk at 0,0,0, y up), so it can be tested on its own.
//
// Light: the leaves are put into a coarse 3D grid, and from every spray we look through that grid towards the sun and
// towards the sky. What gets through is stored with the spray. That is what makes a crown look deep: bright sprays on the
// sunny side, dark gaps between the limbs, a dim heart. The sun of the game never moves, so this can be worked out once
// (for four ways of turning the tree).
// =====================================================================================

export const YAWS = 4;
const TAU = Math.PI * 2, GOLD = 2.39996;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const len = (v) => Math.hypot(v[0], v[1], v[2]);
const unit = (v) => { const l = len(v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const turn = (v, k, a) => { const c = Math.cos(a), s = Math.sin(a), kv = cross(k, v), kd = dot(k, v) * (1 - c); return [v[0] * c + kv[0] * s + k[0] * kd, v[1] * c + kv[1] * s + k[1] * kd, v[2] * c + kv[2] * s + k[2] * kd]; };

// outline of the crown: how far out it goes (0..1 of the radius) at a height t (0 bottom of the crown .. 1 top)
const dome = (t, belly, low) => (t < belly ? low + (1 - low) * Math.sin((t / belly) * Math.PI / 2) : Math.sqrt(Math.max(0, 1 - ((t - belly) / (1 - belly)) ** 2)));
export const SHAPE = {
  oak: (t) => dome(t, 0.34, 0.62), sycamore: (t) => dome(t, 0.40, 0.50), ash: (t) => dome(t, 0.55, 0.34),
  birch: (t) => dome(t, 0.30, 0.45) * (1 - 0.25 * t), beech: (t) => dome(t, 0.32, 0.66), conifer: (t) => Math.pow(1 - t, 0.82) * 0.96 + 0.04, thorn: (t) => dome(t, 0.42, 0.72),
};

// H, R: height and crown radius (m). base: where the crown starts (share of H). trunk: radius at chest height (m).
// n1: limbs. a0/a1: angle of the lowest / highest limb from straight up (degrees). lift: how much limbs curve upwards.
// gnarl: how crooked. gap2: distance between branches on a limb. l2: how long they are. gap3: distance between sprays.
// lobes: how far the outline of the trunk is from a circle (waves of 2, 3 and 5 round it).
// spray: length of a spray (m). flat: how level the sprays lie. droop: how much twigs hang. bare: share of the inside with no leaves
export const KINDS = {
  oak:      { lobes: [0.050, 0.046, 0.030], H: 14.5, R: 6.6, base: 0.13, trunk: 0.44, n1: 21, a0: 84, a1: 20, lift: 0.34, gnarl: 0.34, gap2: 0.521, l2: 0.46, gap3: 0.272, spray: 0.88, flat: 0.22, droop: 0.10, bare: 0.56, leader: 0.74 },
  sycamore: { lobes: [0.040, 0.034, 0.022], H: 15.5, R: 5.9, base: 0.12, trunk: 0.38, n1: 25, a0: 74, a1: 15, lift: 0.42, gnarl: 0.14, gap2: 0.504, l2: 0.44, gap3: 0.286, spray: 0.896, flat: 0.28, droop: 0.24, bare: 0.58, leader: 0.89 },
  ash:      { lobes: [0.038, 0.040, 0.028], H: 16.5, R: 5.4, base: 0.20, trunk: 0.34, n1: 21, a0: 56, a1: 13, lift: 0.36, gnarl: 0.16, gap2: 0.554, l2: 0.42, gap3: 0.286, spray: 0.92, flat: 0.16, droop: 0.34, bare: 0.56, leader: 0.87 },
  birch:    { lobes: [0.028, 0.024, 0.014], H: 14.0, R: 3.3, base: 0.17, trunk: 0.17, n1: 36, a0: 62, a1: 18, lift: 0.10, gnarl: 0.18, gap2: 0.42, l2: 0.46, gap3: 0.245, spray: 0.72, flat: 0.04, droop: 0.95, bare: 0.42, leader: 0.99 },
  beech:    { lobes: [0.052, 0.050, 0.034], H: 16.5, R: 6.3, base: 0.09, trunk: 0.46, n1: 28, a0: 80, a1: 13, lift: 0.36, gnarl: 0.12, gap2: 0.521, l2: 0.46, gap3: 0.286, spray: 0.864, flat: 0.42, droop: 0.20, bare: 0.58, leader: 0.91 },
  conifer:  { lobes: [0.016, 0.016, 0.012], H: 17.0, R: 3.5, base: 0.07, trunk: 0.26, n1: 92, a0: 104, a1: 52, lift: 0.16, gnarl: 0.05, gap2: 0.42, l2: 0.36, gap3: 0.34, spray: 0.8, flat: 0.55, droop: 0.42, bare: 0.30, leader: 0.99 },
  thorn:    { lobes: [0.110, 0.090, 0.050], H: 5.6, R: 3.0, base: 0.05, trunk: 0.13, n1: 25, a0: 76, a1: 14, lift: 0.30, gnarl: 0.40, gap2: 0.336, l2: 0.50, gap3: 0.211, spray: 0.656, flat: 0.16, droop: 0.10, bare: 0.50, leader: 0.82 },
};

export function growTree(kind, seed = 1, sunDir = [-0.8, 0.45, 0.39]) {
  const P = KINDS[kind], shape = SHAPE[kind], rnd = mulberry32(seed * 7919 + kind.length * 131 + kind.charCodeAt(0));
  const j = (a) => (rnd() * 2 - 1) * a, con = kind === 'conifer';
  const { H, R } = P, y0 = P.base * H;
  const reach = (y) => R * shape(clamp((y - y0) / (H - y0), 0, 1));
  const tubes = [], sprays = [];

  // ---- trunk: a slightly wandering line; radii give it a root flare and a taper
  const N = con || P.leader > 0.95 ? 14 : 11, top = H * P.leader, tp = [], tr = [];
  let lean = [j(0.03), 1, j(0.03)], p = [0, -0.35, 0];
  const wob = con ? 0.012 : 0.02 + P.gnarl * 0.10;
  for (let i = 0; i <= N; i++) {
    const f = i / N;
    tp.push(p); const y = Math.max(p[1], 0), h = y / top;
    let r = P.trunk * (1 - 0.86 * Math.pow(h, con ? 0.95 : 0.8)); r *= 1 + 0.75 * Math.exp(-y / 0.32) + 0.16 * Math.exp(-y / 1.3); tr.push(Math.max(0.018, r));
    const step = (top + 0.35) / N * (i === 0 ? 0.5 : 1); if (i === N) break;
    lean = unit([lean[0] * 0.9 + j(wob) - p[0] * 0.02, 1, lean[2] * 0.9 + j(wob) - p[2] * 0.02]); p = add(p, lean, step); void f;
  }
  tubes.push({ pts: tp, r: tr, order: 0 });
  const onTrunk = (y) => { let i = 0; while (i < tp.length - 2 && tp[i + 1][1] < y) i++; const a = tp[i], b = tp[i + 1], t = clamp((y - a[1]) / (b[1] - a[1] || 1), 0, 1); return { p: add(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]], t), r: tr[i] + (tr[i + 1] - tr[i]) * t }; };

  const inside = (q, k = 1) => q[1] < H * 1.0 && Math.hypot(q[0], q[2]) < reach(q[1]) * k;
  // depth under the outline, 0 at the outside .. 1 at the trunk
  const depth = (q) => 1 - clamp(Math.hypot(q[0], q[2]) / Math.max(0.4, reach(q[1])), 0, 1);

  // ---- a leafy twig: foot, which way it points, which way its face looks
  const spray = (foot, dir, s, big = 1) => {
    let d = unit(add(dir, [0, -1, 0], P.droop * (0.5 + rnd() * 0.7)));
    // the face looks up for trees that lay their leaves flat, any way round for the others; from the outside of the crown some always face you
    const out = unit([foot[0], (foot[1] - (y0 + H) / 2) * 0.6, foot[2]]);
    let f = add(add([j(1), j(1), j(1)].map((v) => v * (1 - P.flat) * 0.9), [0, 1, 0], P.flat + 0.15), out, 0.62 - 0.25 * P.flat);
    f = add(f, d, -dot(f, d)); if (len(f) < 0.05) f = cross(d, [1, 0, 0]); f = unit(f);
    sprays.push({ p: foot, d, f, s: s * (0.84 + rnd() * 0.32) * big, cell: rnd() < 0.5 ? 0 : 1, hue: rnd(), h: rnd() });
  };

  // ---- a branch that grows from p along d for up to L metres; returns its points
  const branch = (p0, d0, L, r0, order, lift, gn, stepLen, k) => {
    const pts = [p0], rs = [r0]; let q = p0, d = unit(d0), gone = 0;
    const n = Math.max(2, Math.round(L / stepLen)), st = L / n, side = [j(1), j(0.6), j(1)];
    for (let i = 0; i < n; i++) {
      d = unit(add(add(d, [0, 1, 0], lift * st / L * 1.6), [j(1), j(0.7), j(1)], gn * 0.30)); d = unit(add(d, side, gn * 0.07));
      q = add(q, d, st); gone += st; pts.push(q); rs.push(Math.max(0.008, r0 * Math.pow(1 - gone / (L * 1.04), 0.85)));
      if (!inside(q, k)) break;
    }
    // it may have stopped early at the edge of the crown: thin it out to a point over the length it really has
    let a = 0; for (let i = 1; i < pts.length; i++) { a += len([pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]]); rs[i] = Math.max(0.007, r0 * Math.pow(Math.max(0, 1 - a / (gone * 1.02)), 0.8)); }
    return { pts, r: rs, order, L: gone };
  };
  const at = (b, s) => { let a = 0; for (let i = 0; i + 1 < b.pts.length; i++) { const u = b.pts[i], v = b.pts[i + 1], e = [v[0] - u[0], v[1] - u[1], v[2] - u[2]], l = len(e); if (a + l >= s || i + 2 === b.pts.length) { const t = clamp((s - a) / (l || 1), 0, 1); return { p: add(u, e, t), d: unit(e), r: b.r[i] + (b.r[i + 1] - b.r[i]) * t }; } a += l; } return { p: b.pts[0], d: [0, 1, 0], r: 0.01 }; };

  // ---- how a limb leaves the trunk: more steeply than it goes on, then it bends outwards within a metre or so. Only the first piece of
  // its line is drawn anew (from the skin of the trunk to a point well clear of it); the rest stays, with everything that grows on it
  const joinTrunk = (b, th, r0) => {
    let i = 1; const off = (q) => { const T = onTrunk(q[1]); return [q[0] - T.p[0], q[2] - T.p[2], T.r]; };
    for (; i < b.pts.length - 2; i++) { const o = off(b.pts[i]); if (Math.hypot(o[0], o[1]) > o[2] + 0.40 + r0 * 1.4) break; }
    const B = b.pts[i], o = off(B), hB = Math.hypot(o[0], o[1]); if (hB < o[2] + 0.08) return;
    const e = [o[0] / hB, o[1] / hB], n = b.pts[Math.min(i + 1, b.pts.length - 1)], dB = unit([n[0] - b.pts[i - 1][0], n[1] - b.pts[i - 1][1], n[2] - b.pts[i - 1][2]]), tB = Math.acos(clamp(dB[1], -1, 1)), tE = con ? Math.min(th, 1.5) * 0.94 : Math.min(th, 1.5) * (0.72 - 0.10 * Math.min(1, r0 / 0.25));
    const gap = hB - o[2], y = Math.max(y0 + 0.12, B[1] - Math.min(1.5, gap / Math.tan(clamp((tE + tB) / 2, 0.25, 1.75)))), T = onTrunk(y), E = [T.p[0] + e[0] * T.r, y, T.p[2] + e[1] * T.r], dE = [Math.sin(tE) * e[0], Math.cos(tE), Math.sin(tE) * e[1]];
    const span = Math.hypot(B[0] - E[0], B[1] - E[1], B[2] - E[2]), fine = []; let run = 0;
    for (let k = 0; k <= 24; k++) { const t = k / 24, t2 = t * t, t3 = t2 * t, a = 2 * t3 - 3 * t2 + 1, c = t3 - 2 * t2 + t, g = 3 * t2 - 2 * t3, h = t3 - t2, q = [0, 1, 2].map((m) => a * E[m] + c * span * dE[m] + g * B[m] + h * span * dB[m]); if (k) run += len([q[0] - fine[k - 1].q[0], q[1] - fine[k - 1].q[1], q[2] - fine[k - 1].q[2]]); fine.push({ q, s: run }); }
    const along = (s) => { let k = 1; while (k < 24 && fine[k].s < s) k++; const u = fine[k - 1], v = fine[k], t = clamp((s - u.s) / (v.s - u.s || 1), 0, 1); return [0, 1, 2].map((m) => u.q[m] + (v.q[m] - u.q[m]) * t); };
    // the collar ends where the limb is clear of the trunk on every side: the steeper it leaves, the longer that takes
    const clear = Math.min(run * 0.86, r0 * Math.max(1.35, 1 / Math.tan(Math.max(0.22, tE)) + 0.55)), rest = con ? 1 : Math.max(1, Math.round((run - clear) / 0.42)), mid = []; for (let k = 0; k < rest; k++) mid.push(along(clear + (run - clear) * k / rest));
    let was = 0; for (let k = 1; k <= i; k++) was += len([b.pts[k][0] - b.pts[k - 1][0], b.pts[k][1] - b.pts[k - 1][1], b.pts[k][2] - b.pts[k - 1][2]]);
    b.near = { s: was, at: (s) => along(run * clamp(s / was, 0, 1)) };   // (what grows on that first piece moves with it)
    const rB = b.r[i], first = [add(E, dE, -0.8 * T.r), E, ...mid]; b.r = [...first.map((_, k) => (k < 2 ? r0 * 1.06 : r0 + (rB - r0) * (k - 1) / (rest + 1))), ...b.r.slice(i)]; b.pts = [...first, ...b.pts.slice(i)];
    b.join = { y, a: Math.atan2(e[1], e[0]), t: tE, r: r0, clear };   // where on the trunk, how steeply, how thick, how long the collar is
  };

  // a branch leaves its limb the same way: it starts further back in the wood, along the limb, and turns out of it
  const fork = (b, q) => { const a = b.pts[1], l = Math.min(0.30, 0.10 + q.r * 1.1), s = add(q.p, q.d, -l), m = add([0, 1, 2].map((k) => q.p[k] * 0.72 + a[k] * 0.28), q.d, l * 0.16); return { ...b, pts: [s, m, ...b.pts.slice(1)], r: [Math.min(q.r * 0.8, b.r[0] * 1.9), Math.min(q.r * 0.78, b.r[0] * 1.28), ...b.r.slice(1)] }; };

  // ---- limbs
  let az = rnd() * TAU;
  for (let i = 0; i < P.n1; i++) {
    const f = (i + 0.35 + j(0.25)) / P.n1, hy = con ? y0 + (H * 0.985 - y0) * f : y0 + 0.02 * H + (top * 0.985 - y0) * Math.pow(f, 0.92);
    az += con ? TAU / 5.4 + j(0.25) : GOLD + j(0.35);
    const th = (P.a0 + (P.a1 - P.a0) * Math.pow(f, con ? 1.1 : 0.85) + j(con ? 4 : 9)) * Math.PI / 180, T = onTrunk(hy);
    const d0 = [Math.sin(th) * Math.cos(az), Math.cos(th), Math.sin(th) * Math.sin(az)];
    // long enough to reach the outline; every limb a little different, so the outline is uneven like a real crown
    const Lmax = con ? reach(hy) * 1.15 + 0.25 : (reach(hy + reach(hy) * 0.35) * 1.05 + (H - hy) * 0.55 * Math.cos(th)) + 0.8;
    const L = Math.max(0.6, Lmax * (0.86 + rnd() * 0.26));
    const r0 = Math.min(T.r * 0.78, P.trunk * (con ? 0.15 : 0.50) * Math.pow(L / (R * 1.1), 0.9) + 0.012);
    const b1 = branch(T.p, d0, L, r0, 1, P.lift, P.gnarl, con ? 0.6 : 0.75, con ? 1.2 : 0.94 + rnd() * 0.14), limb = { ...b1 }; tubes.push(limb); joinTrunk(limb, th, r0);

    // ---- branches off it, left and right by turns
    let side = rnd() < 0.5 ? 1 : -1;
    const from = con ? 0.10 : 0.22;
    for (let s = Math.max(0.35, b1.L * from) + rnd() * 0.3; s < b1.L; s += P.gap2 * (0.75 + rnd() * 0.5)) {
      side = -side; const q = at(b1, s), rest = b1.L - s; if (limb.near && s < limb.near.s) q.p = limb.near.at(s); const up = Math.abs(q.d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
      const l2 = Math.max(0.35, (rest * P.l2 + (con ? 0.35 : 1.05)) * (0.75 + rnd() * 0.5)), ax = unit(add(up, q.d, -dot(up, q.d)));
      let d2 = turn(q.d, ax, side * (con ? 0.95 : 0.62 + rnd() * 0.42)); d2 = unit(add(d2, [0, 1, 0], con ? -0.12 : j(0.42)));
      const b2 = branch(q.p, d2, l2, Math.min(q.r * 0.62, 0.012 + l2 * 0.013), 2, P.lift * 0.5 - P.droop * 0.5, P.gnarl * 0.8, 0.7, 1.05 + rnd() * 0.08);
      if (b2.L > 0.5 && !con) tubes.push(b2.r[0] > 0.016 ? fork(b2, q) : b2);
      // leafy twigs along it and one at its end; hardly any in the shade near the trunk
      let sd = rnd() < 0.5 ? 1 : -1;
      for (let u = con ? 0.1 : 0.25; u < b2.L; u += P.gap3 * (0.75 + rnd() * 0.5)) {
        sd = -sd; const t = at(b2, u), dp = depth(t.p);
        if (dp > P.bare && rnd() < (dp - P.bare) * 3.2 + 0.25 && t.p[1] < y0 + (H - y0) * 0.86) continue;
        const u2 = Math.abs(t.d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], a2 = unit(add(u2, t.d, -dot(u2, t.d)));
        spray(t.p, turn(t.d, a2, sd * (0.55 + rnd() * 0.5)), P.spray);
      }
      const e = at(b2, b2.L); spray(e.p, e.d, P.spray, 1.06);
    }
    // the end of the limb itself, and twigs along its outer part
    const e = at(b1, b1.L); spray(e.p, e.d, P.spray, 1.1); spray(at(b1, b1.L * 0.94).p, add(e.d, [j(0.8), j(0.5), j(0.8)]), P.spray);
    if (con) for (let s = b1.L * 0.45; s < b1.L; s += 0.42) { const q = at(b1, s); spray(q.p, add(q.d, [j(0.25), j(0.1), j(0.25)]), P.spray); }
  }
  { const T = onTrunk(top); for (let i = 0; i < (con ? 3 : 4); i++) spray(add(T.p, [0, -0.25 * i, 0]), [j(0.6), 1, j(0.6)], P.spray); }

  bend(tubes, sprays, P, y0, H);
  light(sprays, tubes, { H, R, y0, cy: y0 + (H - y0) * 0.48, ry: (H - y0) * 0.55 }, sunDir, rnd);
  return { kind, H, R, base: y0, cy: y0 + (H - y0) * 0.48, ry: (H - y0) * 0.55, tubes, sprays };
}

// A trunk is not a pole: wherever a limb leaves, the stem gives way a little to the other side. Everything at the same height moves by the same amount
function bend(tubes, sprays, P, y0, H) {
  const js = tubes.filter((t) => t.join).map((t) => t.join), k = 0.62 * Math.min(1, P.gnarl * 2.4 + 0.12), n = 64, st = (H * 1.1) / n, X = [0], Z = [0]; if (P.leader > 0.985 && P.a0 > 90) return;
  const rAt = (y) => { const r = tubes[0].r, p = tubes[0].pts; let i = 0; while (i < p.length - 2 && p[i + 1][1] < y) i++; return r[i]; };
  for (let i = 1; i <= n; i++) { const y = i * st; let sx = 0, sz = 0; for (const j of js) { const w = k * Math.min(0.55, (j.r / rAt(j.y)) ** 2) * smooth(j.y - 0.25, j.y + 0.45, y) * (1 - 0.75 * smooth(j.y + 0.6, j.y + 3.4, y)); sx -= Math.cos(j.a) * w; sz -= Math.sin(j.a) * w; } X.push(X[i - 1] + sx * st); Z.push(Z[i - 1] + sz * st); }
  const at = (A, y) => { const f = clamp(y / st, 0, n - 0.001), i = Math.floor(f), top = A[n] * smooth(y0, H, y); return A[i] + (A[i + 1] - A[i]) * (f - i) - top; }, move = (p) => [p[0] + at(X, p[1]), p[1], p[2] + at(Z, p[1])];
  for (const t of tubes) t.pts = t.pts.map(move); for (const s of sprays) s.p = move(s.p);
}

/** the skin of the trunk: how far it is from the middle at a height, in a direction (angle from x towards z) */
export function trunkSkin(tree) {
  const T = tree.tubes[0], L = KINDS[tree.kind].lobes, h = tree.R * 7.3 + tree.H, js = tree.tubes.filter((t) => t.join && t.join.r > 0.045).map((t) => t.join);
  const mid = (y) => { const p = T.pts; let i = 0; while (i < p.length - 2 && p[i + 1][1] < y) i++; const a = p[i], b = p[i + 1], o = p[Math.max(0, i - 1)], c = p[Math.min(p.length - 1, i + 2)], t = clamp((y - a[1]) / (b[1] - a[1] || 1), 0, 1), f = (k) => 0.5 * (2 * a[k] + (b[k] - o[k]) * t + (2 * o[k] - 5 * a[k] + 4 * b[k] - c[k]) * t * t + (3 * a[k] - o[k] - 3 * b[k] + c[k]) * t * t * t); return { x: f(0), z: f(2), r: T.r[i] + (T.r[i + 1] - T.r[i]) * t, i, t }; };
  const out = (y, a, R = mid(y).r) => {
    let k = 1 + L[0] * Math.cos(2 * a + h + 0.21 * y) + L[1] * Math.cos(3 * a + h * 1.7 - 0.16 * y) + L[2] * Math.cos(5 * a + h * 2.3 + 0.12 * y + 0.5 * Math.sin(y * 0.9 + h)) + 0.018 * Math.sin(y * 2.3 + h) + 0.24 * Math.exp(-Math.max(0, y) / 0.42) * Math.cos(5 * a + tree.R);
    // wood builds up under a limb, a little beside it, hardly any above it
    for (const j of js) { const d = y - j.y, u = d < 0 ? d / (4.2 * j.r + 0.1) : d / (1.7 * j.r + 0.05); if (u * u > 4) continue; let w = a - j.a; w -= Math.round(w / TAU) * TAU; const c = w * R / (1.35 * j.r + 0.03); if (c * c < 5) k += 0.34 * Math.min(0.62, j.r / R) * Math.exp(-u * u * 1.3 - c * c * 0.8); }
    return R * k;
  };
  return { mid, out, joins: js };
}

// ---------------------------------------------------------------- how much sun and sky gets to each spray
function light(sprays, tubes, C, sun, rnd) {
  const cs = 0.7, X = Math.ceil((C.R + 2.2) * 2 / cs), Y = Math.ceil((C.H + 2) / cs), x0 = -X * cs / 2, g = new Float32Array(X * Y * X);
  const put = (x, y, z, a) => {
    const fx = (x - x0) / cs - 0.5, fy = y / cs - 0.5, fz = (z - x0) / cs - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
    for (let q = 0; q < 8; q++) { const i = ix + (q & 1), k = iy + ((q >> 1) & 1), l = iz + (q >> 2); if (i < 0 || k < 0 || l < 0 || i >= X || k >= Y || l >= X) continue; g[(k * X + l) * X + i] += a * Math.abs(1 - (q & 1) - (fx - ix)) * Math.abs(1 - ((q >> 1) & 1) - (fy - iy)) * Math.abs(1 - (q >> 2) - (fz - iz)); }
  };
  const vol = cs * cs * cs;
  for (const s of sprays) { const a = s.s * s.s * 0.42 / vol / 3; for (const t of [0.25, 0.55, 0.85]) put(s.p[0] + s.d[0] * s.s * t, s.p[1] + s.d[1] * s.s * t, s.p[2] + s.d[2] * s.s * t, a); }
  const D = (x, y, z) => { const i = Math.floor((x - x0) / cs), k = Math.floor(y / cs), l = Math.floor((z - x0) / cs); return i < 0 || k < 0 || l < 0 || i >= X || k >= Y || l >= X ? 0 : g[(k * X + l) * X + i]; };
  // share of light that comes through the leaves from direction d
  const through = (p, d, from = 0.55) => { let a = 0; for (let t = from; t < 16; t += 0.7) { const x = p[0] + d[0] * t, y = p[1] + d[1] * t, z = p[2] + d[2] * t; if (y > C.H + 1.5 || Math.abs(x) > C.R + 2 || Math.abs(z) > C.R + 2) break; a += D(x, y, z) * 0.7; } return Math.exp(-0.5 * a); };
  const sky = []; for (let i = 0; i < 13; i++) { const y = 1 - (i + 0.5) / 13 * 1.12, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * GOLD; sky.push([Math.cos(a) * r, y, Math.sin(a) * r, 0.55 + 0.45 * Math.max(0, y)]); }
  const suns = []; for (let k = 0; k < YAWS; k++) { const a = -k * TAU / YAWS, c = Math.cos(a), s = Math.sin(a); suns.push([sun[0] * c + sun[2] * s, sun[1], -sun[0] * s + sun[2] * c]); }   // the sun as the turned tree sees it
  const look = (p) => { let a = 0, w = 0; for (const d of sky) { a += through(p, d, 0.8) * d[3]; w += d[3]; } return a / w; };
  // "outwards" here: away from where the leaves are thick, so every clump of a crown is rounded by itself
  const grad = (p) => { const e = 0.9, d = (x, y, z) => D(p[0] + x, p[1] + y, p[2] + z); return [d(-e, 0, 0) - d(e, 0, 0) + 0.5 * (d(-2 * e, 0, 0) - d(2 * e, 0, 0)), d(0, -e, 0) - d(0, e, 0) + 0.5 * (d(0, -2 * e, 0) - d(0, 2 * e, 0)), d(0, 0, -e) - d(0, 0, e) + 0.5 * (d(0, 0, -2 * e) - d(0, 0, 2 * e))]; };
  for (const s of sprays) {
    const tip = add(s.p, s.d, s.s * 0.85), mid = add(s.p, s.d, s.s * 0.5);
    s.ao = [look(s.p), look(tip)]; s.sun = [suns.map((d) => through(s.p, d)), suns.map((d) => through(tip, d))];
    const c = unit([mid[0] / C.R, (mid[1] - C.cy) / C.ry * 0.85, mid[2] / C.R]), q = unit(grad(mid)); s.n = unit(add(add([c[0] * 0.62, c[1] * 0.62, c[2] * 0.62], q, 0.55), [0, 0.10, 0]));
  }
  for (const t of tubes) { t.ao = t.pts.map((p) => 0.25 + 0.75 * look(p)); t.sun = t.pts.map((p) => suns.map((d) => through(p, d, 0.3))); }
  void rnd;
}

// fewer, bigger sprays for the version seen from further off: the crown keeps its light, its outline and how full it is
export function thin(tree, share, seed = 5) {
  const rnd = mulberry32(seed), k = Math.pow(1 / share, 0.46), keep = tree.sprays.filter(() => rnd() < share);
  return { ...tree, sprays: keep.map((s) => { const big = s.s * k; return { ...s, s: big, p: add(s.p, s.d, -(big - s.s) * 0.45) }; }), tubes: tree.tubes.filter((t) => t.order < 2) };
}
