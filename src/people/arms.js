// Movements the library doesn't have, made from the ones it does: the body keeps its recorded movement, the arms are worked out so
// the hands really are on the thing they hold (a sign, a phone, a cowbell, the top rail of a barrier).
import { NB, HAND, qmul, qinv, qrot, axisQ, cross, sub } from './pose.js';

const len = (a) => Math.hypot(a[0], a[1], a[2]), norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], perp = (a, n) => norm(add(a, n, -dot(a, n)));

// turn that carries the pair (x0, y0) onto (x1, y1); y's are straightened against the x's first
function frameQ(x0, y0, x1, y1) {
  const a = norm(x0), b = perp(y0, a), c = cross(a, b), d = norm(x1), e = perp(y1, d), f = cross(d, e), m = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m.push(d[i] * a[j] + e[i] * b[j] + f[i] * c[j]);
  const t = m[0] + m[4] + m[8]; let q;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4]; }
  else if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; q = [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s]; }
  else if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; q = [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s]; }
  else { const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; q = [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s]; }
  return q;
}

// which way each elbow bends (measured from a recorded movement with plenty of bending: clapping)
export function findElbows(rig, clip) {
  rig.elbow = {};
  for (const [S, h] of Object.entries(HAND)) {
    const f = h - 1, y0 = norm(sub([rig.J[h * 3], rig.J[h * 3 + 1], rig.J[h * 3 + 2]], [rig.J[f * 3], rig.J[f * 3 + 1], rig.J[f * 3 + 2]])); let ax = [0, 0, 0];
    for (let k = 0; k <= clip.n; k++) { const e = (k * NB + f) * 4, q = [clip.q[e], clip.q[e + 1], clip.q[e + 2], clip.q[e + 3]], y1 = qrot(q, y0), c = cross(y0, y1); ax = add(ax, c); }
    rig.elbow[S] = perp(ax, y0);
  }
  return rig;
}

/** One arm: puts the middle of the grip at g, fingers along u, thumb along v; `out` gets the turns of upper arm, forearm and hand. */
function solveArm(rig, S, D, P, want) {
  const h = HAND[S], f = h - 1, u = h - 2, c = h - 3, at = (i) => [rig.J[i * 3], rig.J[i * 3 + 1], rig.J[i * 3 + 2]], G = rig.grip[S];
  const Rh = frameQ(G.u, G.v, want.u, want.v), T = add(want.g, qrot(Rh, G.off), -1), A = P[u];
  const x0 = sub(at(f), at(u)), y0 = sub(at(h), at(f)), a = len(x0), b = len(y0); let d = sub(T, A), L = len(d); const Lm = Math.min((a + b) * 0.985, Math.max(Math.abs(a - b) * 1.05 + 0.02, L)); d = norm(d); L = Lm;
  const ca = (a * a + L * L - b * b) / (2 * a * L), sa = Math.sqrt(Math.max(0, 1 - ca * ca)), pole = perp(want.elbow || [S === 'L' ? 0.55 : -0.55, -1, -0.25], d), E = add(add(A, d, a * ca), pole, a * sa), W = add(A, d, L);
  const x1 = norm(sub(E, A)), y1 = norm(sub(W, E)); let hinge = cross(x1, y1); if (len(hinge) < 1e-3) hinge = cross(x1, add(d, pole, -0.2)); hinge = norm(hinge);
  const Du = frameQ(x0, rig.elbow[S], x1, hinge); let Df = frameQ(y0, rig.elbow[S], y1, hinge);
  // share the wrist's twist with the forearm
  const rel = qmul(Rh, qinv(Df)); let tw = 2 * Math.atan2(rel[0] * y1[0] + rel[1] * y1[1] + rel[2] * y1[2], rel[3]); if (tw > Math.PI) tw -= 2 * Math.PI; if (tw < -Math.PI) tw += 2 * Math.PI;
  Df = qmul(axisQ(y1, tw * 0.6), Df);
  return [[u, qmul(qinv(D[c]), Du)], [f, qmul(qinv(Du), Df)], [h, qmul(qinv(Df), Rh)]];
}

// One leg: hip joint where it is, ankle at A, knee towards `pole`, the foot flat and turned out a little
function solveLeg(rig, b, D, P, A, pole, turn) {
  const at = (i) => [rig.J[i * 3], rig.J[i * 3 + 1], rig.J[i * 3 + 2]], x0 = sub(at(b + 1), at(b)), y0 = sub(at(b + 2), at(b + 1)), a = len(x0), c = len(y0), H = P[b], X = [1, 0, 0];
  let d = sub(A, H); const L = Math.min((a + c) * 0.985, Math.max(Math.abs(a - c) * 1.05 + 0.02, len(d))); d = norm(d);
  const ca = (a * a + L * L - c * c) / (2 * a * L), E = add(add(H, d, a * ca), perp(pole, d), a * Math.sqrt(Math.max(0, 1 - ca * ca))), F = add(H, d, L), x1 = norm(sub(E, H)), y1 = norm(sub(F, E)), hinge = norm(cross(x1, y1));
  const Dt = frameQ(x0, X, x1, hinge), Dc = frameQ(y0, X, y1, hinge), Df = axisQ([0, 1, 0], turn); return [[b, qmul(qinv(D[rig.par[b]]), Dt)], [b + 1, qmul(qinv(Dt), Dc)], [b + 2, qmul(qinv(Dc), Df)], [b + 3, [0, 0, 0, 1]]];
}

/**
 * New movement from `body` (a fitted clip): dur seconds, fps frames a second; hands(S, t, info) -> { g, u, v, elbow, fist } or null to leave that arm alone.
 * info: { sh: shoulder position, k: size compared with a 1.8 m man }. seat: { h: how high the seat is, back: leaning back, lean: forward from the waist, feet(side) -> [across, up, ahead of the hips] }: sitting down.
 * arms: optional clip whose arms are used where hands() gives nothing.
 */
export function makeHold(rig, body, { name, dur = body.dur, fps = 15, hands = () => null, lean = 0, speed = 0, kind, seat = null }) {
  const n = Math.max(2, Math.round(dur * fps)), q = new Float32Array((n + 1) * NB * 4), p = new Float32Array((n + 1) * 3), k = rig.J[5 * 3 + 1] / 1.62;
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = (t * dur / body.dur) % 1 * body.n, i0 = Math.min(body.n - 1, Math.floor(x)), r = x - i0, L = [], D = [], P = [];
    for (let a = 0; a < 3; a++) p[i * 3 + a] = body.p[i0 * 3 + a] * (1 - r) + body.p[i0 * 3 + 3 + a] * r;
    for (let b = 0; b < NB; b++) { const e = (i0 * NB + b) * 4, z = e + NB * 4, l = [0, 1, 2, 3].map((a) => body.q[e + a] * (1 - r) + body.q[z + a] * r), m = Math.hypot(...l); L.push(l.map((v) => v / m)); }
    if (lean) for (const b of [1, 2, 3]) L[b] = qmul(axisQ([1, 0, 0], lean / 3), L[b]);
    const fk = (b) => {
      const pb = rig.par[b]; D[b] = pb < 0 ? L[b] : qmul(D[pb], L[b]);
      P[b] = pb < 0 ? [rig.J[0] + p[i * 3], rig.J[1] + p[i * 3 + 1], rig.J[2] + p[i * 3 + 2]] : add(P[pb], qrot(D[pb], [rig.O[b * 3], rig.O[b * 3 + 1], rig.O[b * 3 + 2]]));
    };
    if (seat) {
      const q0 = L[0], m = Math.hypot(q0[0] * 0.2, q0[1] * 0.2, q0[2] * 0.2, Math.abs(q0[3])) || 1, s = q0[3] < 0 ? -0.2 : 0.2; L[0] = qmul(axisQ([1, 0, 0], -(seat.back ?? 0.16)), [q0[0] * s / m, q0[1] * s / m, q0[2] * s / m, Math.abs(q0[3]) / m]);
      for (const b of [1, 2, 3]) L[b] = qmul(axisQ([1, 0, 0], (seat.lean ?? 0.2) / 3), L[b]);
      const c = [20, 24].map((b) => qrot(L[0], [rig.O[b * 3], rig.O[b * 3 + 1], rig.O[b * 3 + 2]])), at = [0, seat.h + 0.095 * k, 0]; for (let a = 0; a < 3; a++) p[i * 3 + a] = at[a] - (c[0][a] + c[1][a]) / 2 - rig.J[a];
    }
    for (let b = 0; b < NB; b++) fk(b);
    if (seat) for (const [b, w] of [[20, 1], [24, -1]]) { const f = seat.feet(w, k), T = [w * f[0], rig.J[(b + 2) * 3 + 1] + f[1], P[b][2] + f[2]]; for (const [j, l] of solveLeg(rig, b, D, P, T, [w * (f[3] || 0.05), 1, 0.45], w * 0.16)) L[j] = l; }
    for (const S of ['L', 'R']) {
      const w = hands(S, t * dur, { sh: P[HAND[S] - 2], k, head: P[5], t }); if (!w) continue;
      for (const [b, l] of solveArm(rig, S, D, P, w)) L[b] = l;
      if (w.fist) for (let j = 0; j < 3; j++) L[HAND[S] + 1 + j] = w.fist === true ? rig.fist[S][j] : [rig.fist[S][j][0] * w.fist, rig.fist[S][j][1] * w.fist, rig.fist[S][j][2] * w.fist, 1].map((v, _, a) => v / Math.hypot(...a));
    }
    for (let b = 0; b < NB; b++) for (let a = 0; a < 4; a++) q[(i * NB + b) * 4 + a] = L[b][a];
  }
  for (let b = 0; b < NB; b++) for (let i = 1; i <= n; i++) { const e = (i * NB + b) * 4, z = e - NB * 4; if (q[e] * q[z] + q[e + 1] * q[z + 1] + q[e + 2] * q[z + 2] + q[e + 3] * q[z + 3] < 0) for (let a = 0; a < 4; a++) q[e + a] = -q[e + a]; }
  // loops: last frame = first frame
  const m = Math.min(n >> 1, Math.round(fps * 0.35));
  for (let i = n - m; i <= n; i++) { let u = (i - (n - m)) / m; u = u * u * (3 - 2 * u); for (let b = 0; b < NB; b++) { const e = (i * NB + b) * 4, z = b * 4; let s = 0; for (let a = 0; a < 4; a++) s += q[e + a] * q[z + a]; s = s < 0 ? -1 : 1; let l = 0; for (let a = 0; a < 4; a++) { q[e + a] = q[e + a] * (1 - u) + q[z + a] * s * u; l += q[e + a] ** 2; } l = Math.sqrt(l); for (let a = 0; a < 4; a++) q[e + a] /= l; } for (let a = 0; a < 3; a++) p[i * 3 + a] = p[i * 3 + a] * (1 - u) + p[a] * u; }
  return { name, skel: rig.key, n, dur, speed, q, p, kind };
}
