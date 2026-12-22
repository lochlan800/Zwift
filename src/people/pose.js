// Works out where every bone of one person is right now: a recorded movement (or a blend of two), the upper body and head
// turned towards something, fingers closed round whatever they hold. The result goes straight into the picture the graphics card
// reads ("palette"): one row per person, three texels (a 3x4 matrix, in world coordinates) per bone.
import { mulTo } from './pack.js';

export const NB = 28;                       // bones that move the body
export const PROP = 28;                     // extra matrix: the thing in the hand
export const TEXELS = 93, ROW = TEXELS * 4; // 29 matrices, then:
export const T_TOP = 87, T_BOT = 88, T_MIS = 89, T_FEET = 90, T_POS = 91, T_GND = 92;   // clothes colours; (picture, shout, build, own number); feet; place; ground slope
const [PELVIS, SP, SP1, SP2, NECK, HEAD] = [0, 1, 2, 3, 4, 5];
export const HAND = { L: 9, R: 16 }, FOOT = [22, 26];

export const qinv = (q, i = 0) => [-q[i], -q[i + 1], -q[i + 2], q[i + 3]];
export const qmul = (a, b) => { const o = [0, 0, 0, 0]; mulTo(o, 0, a, 0, b, 0); return o; };
export function qrot(q, v) {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (a) => Math.hypot(...a), norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const axisQ = (ax, a) => { const s = Math.sin(a / 2), n = norm(ax); return [n[0] * s, n[1] * s, n[2] * s, Math.cos(a / 2)]; };

export class Rig {
  constructor(pk, key) {
    const s = pk.skels[key]; this.key = key; this.J = Float64Array.from(s.J); this.R = Float64Array.from(s.R); this.par = Int8Array.from(pk.parents);
    this.O = new Float64Array(NB * 3); for (let i = 1; i < NB; i++) for (let a = 0; a < 3; a++) this.O[i * 3 + a] = this.J[i * 3 + a] - this.J[this.par[i] * 3 + a];
    this.leg = this.J[20 * 3 + 1] - this.J[22 * 3 + 1];
    // the hand as a tool holder, in the rest pose: along the fingers, towards the thumb, out of the palm; and a closed fist
    this.grip = {}; this.fist = {};
    for (const [S, h] of Object.entries(HAND)) {
      const at = (i) => [this.J[i * 3], this.J[i * 3 + 1], this.J[i * 3 + 2]], H = at(h), Fi = at(h + 1), T = at(h + 3);
      const u = norm(sub(Fi, H)); let v = sub(T, H); v = norm(sub(v, u.map((x) => x * dot(u, v)))); const n = cross(u, v).map((x) => (S === 'L' ? x : -x));   // n: out of the palm
      const c = H.map((x, a) => x + (Fi[a] - H[a]) * 0.86 + n[a] * 0.024);
      this.grip[S] = { u, v, n, c, off: sub(c, H) };
      const cv = (S === 'L' ? -1 : 1);                                    // closing direction about the thumb axis
      this.fist[S] = [axisQ(v, cv * 1.25), axisQ(v, cv * 1.45), axisQ(u, cv * -0.35)];
    }
  }
}

// a movement recorded on one build, made to fit another build (children, or men / women with a differently held rest pose)
export function fitClip(clip, from, to) {
  if (from === to) return clip;
  const n = clip.n + 1, q = new Float32Array(clip.q.length), p = new Float32Array(clip.p.length), K = []; let k = to.leg / from.leg;
  for (let i = 0; i < NB; i++) K.push(qmul([from.R[i * 4], from.R[i * 4 + 1], from.R[i * 4 + 2], from.R[i * 4 + 3]], qinv(to.R, i * 4)));
  const t = [0, 0, 0, 0];
  for (let i = 0; i < NB; i++) {
    const a = to.par[i] < 0 ? [0, 0, 0, 1] : qinv(K[to.par[i]], 0);
    for (let f = 0; f < n; f++) { const e = (f * NB + i) * 4; mulTo(t, 0, a, 0, clip.q, e); mulTo(q, e, t, 0, K[i], 0); }
  }
  for (let i = 0; i < p.length; i++) p[i] = clip.p[i] * k;
  return { ...clip, skel: to.key, q, p, speed: clip.speed * k };
}

const W = new Float64Array(NB * 4), P = new Float64Array(NB * 3), M = new Float64Array(NB * 9);
const VIA_REST = new Uint8Array(NB); for (const b of [6, 7, 13, 14]) VIA_REST[b] = 1;       // shoulders swing out sideways, never through the body
const DAMP = new Float64Array(NB);

/** a: { x, y, z, yaw, scale, A, tA, B, tB, w, look (where the eyes point, measured from yaw), lookW, pitch, twist (share of the back), grip: { L, R } | null, prop } */
export function evalPose(out, o, a, rig) {
  const J = rig.J, O = rig.O, par = rig.par, A = a.A, B = a.w > 0.001 ? a.B : null, w = a.w, iw = 1 - w, s = a.scale;
  let ua = a.tA / A.dur; ua = (ua - Math.floor(ua)) * A.n; let fa = ua | 0; if (fa >= A.n) fa = A.n - 1; const ra = ua - fa, qa = A.q, ia = fa * NB * 4;
  let rb = 0, qb = null, ib = 0, fb = 0;
  if (B) { let ub = a.tB / B.dur; ub = (ub - Math.floor(ub)) * B.n; fb = ub | 0; if (fb >= B.n) fb = B.n - 1; rb = ub - fb; qb = B.q; ib = fb * NB * 4; }
  const lw = a.lookW; DAMP[NECK] = 0.75 * lw; DAMP[HEAD] = 0.75 * lw;
  const cy = Math.cos(a.yaw * 0.5), sy = Math.sin(a.yaw * 0.5);
  const tw = a.twist * lw / 3; let hd = a.look * lw;
  for (let b = 0; b < NB; b++) {
    const i = ia + b * 4, i1 = i + NB * 4;
    let x = qa[i] + (qa[i1] - qa[i]) * ra, y = qa[i + 1] + (qa[i1 + 1] - qa[i + 1]) * ra, z = qa[i + 2] + (qa[i1 + 2] - qa[i + 2]) * ra, q = qa[i + 3] + (qa[i1 + 3] - qa[i + 3]) * ra;
    if (B) {
      const k = ib + b * 4, k1 = k + NB * 4, x2 = qb[k] + (qb[k1] - qb[k]) * rb, y2 = qb[k + 1] + (qb[k1 + 1] - qb[k + 1]) * rb, z2 = qb[k + 2] + (qb[k1 + 2] - qb[k + 2]) * rb, q2 = qb[k + 3] + (qb[k1 + 3] - qb[k + 3]) * rb;
      let u = iw, v = w; if (VIA_REST[b]) { if (q < 0) u = -u; if (q2 < 0) v = -v; } else if (x * x2 + y * y2 + z * z2 + q * q2 < 0) v = -v;
      x = x * u + x2 * v; y = y * u + y2 * v; z = z * u + z2 * v; q = q * u + q2 * v;
    }
    const dm = DAMP[b]; if (dm > 0) { if (q < 0) { x = -x; y = -y; z = -z; q = -q; } x *= 1 - dm; y *= 1 - dm; z *= 1 - dm; q = q * (1 - dm) + dm; }
    if (a.grip) { const S = b >= 10 && b <= 12 ? 'L' : b >= 17 && b <= 19 ? 'R' : '', g = S && a.grip[S]; if (g) { const f = rig.fist[S][b - (S === 'L' ? 10 : 17)]; x = f[0]; y = f[1]; z = f[2]; q = f[3]; } }
    let l = 1 / Math.sqrt(x * x + y * y + z * z + q * q); x *= l; y *= l; z *= l; q *= l;
    const pb = par[b], e = b * 4;
    let ax, ay, az, aw; if (pb < 0) { ax = 0; ay = sy; az = 0; aw = cy; } else { const h = pb * 4; ax = W[h]; ay = W[h + 1]; az = W[h + 2]; aw = W[h + 3]; }
    let X = aw * x + ax * q + ay * z - az * y, Y = aw * y - ax * z + ay * q + az * x, Z = aw * z + ax * y - ay * x + az * q, Q = aw * q - ax * x - ay * y - az * z;
    // turn towards what they are watching: a little in the back, most of it in the neck and head
    const tr = b === SP || b === SP1 || b === SP2 ? tw : b === NECK ? hd * 0.42 : b === HEAD ? hd * 0.58 : 0;
    if (tr !== 0) { const c = Math.cos(tr * 0.5), n = Math.sin(tr * 0.5), x0 = X, y0 = Y; X = c * x0 + n * Z; Y = c * y0 + n * Q; const z0 = Z; Z = c * z0 - n * x0; Q = c * Q - n * y0; }
    if (b === HEAD && a.pitch !== 0) {                                    // nod: about the ear-to-ear axis of the turned head
      const p = a.pitch * lw * 0.5, c = Math.cos(p), n = Math.sin(p), th = a.yaw + a.look, nx = n * Math.cos(th), nz = -n * Math.sin(th), x0 = X, y0 = Y, z0 = Z, w0 = Q;
      X = c * x0 + nx * w0 - nz * y0; Y = c * y0 + nz * x0 - nx * z0; Z = c * z0 + nz * w0 + nx * y0; Q = c * w0 - nx * x0 - nz * z0;
    }
    W[e] = X; W[e + 1] = Y; W[e + 2] = Z; W[e + 3] = Q;
    if (b === SP2 && lw > 0) {                                            // the neck does what is left between where the chest points and where they look
      hd = a.yaw + a.look - Math.atan2(2 * (X * Z + Q * Y), 1 - 2 * (X * X + Y * Y)); hd -= Math.round(hd / (2 * Math.PI)) * 2 * Math.PI; hd = (hd > 1.3 ? 1.3 : hd < -1.3 ? -1.3 : hd) * lw;
    }
    const xx = X * X, yy = Y * Y, zz = Z * Z, xy = X * Y, xz = X * Z, yz = Y * Z, wx = Q * X, wy = Q * Y, wz = Q * Z, m = b * 9;
    const m0 = s * (1 - 2 * (yy + zz)), m1 = s * 2 * (xy - wz), m2 = s * 2 * (xz + wy), m3 = s * 2 * (xy + wz), m4 = s * (1 - 2 * (xx + zz)), m5 = s * 2 * (yz - wx), m6 = s * 2 * (xz - wy), m7 = s * 2 * (yz + wx), m8 = s * (1 - 2 * (xx + yy));
    M[m] = m0; M[m + 1] = m1; M[m + 2] = m2; M[m + 3] = m3; M[m + 4] = m4; M[m + 5] = m5; M[m + 6] = m6; M[m + 7] = m7; M[m + 8] = m8;
    const j = b * 3; let px, py, pz;
    if (pb < 0) {
      const pa = A.p, k = fa * 3; let tx = pa[k] + (pa[k + 3] - pa[k]) * ra, ty = pa[k + 1] + (pa[k + 4] - pa[k + 1]) * ra, tz = pa[k + 2] + (pa[k + 5] - pa[k + 2]) * ra;
      if (B) { const pB = B.p, k2 = fb * 3; tx = tx * iw + (pB[k2] + (pB[k2 + 3] - pB[k2]) * rb) * w; ty = ty * iw + (pB[k2 + 1] + (pB[k2 + 4] - pB[k2 + 1]) * rb) * w; tz = tz * iw + (pB[k2 + 2] + (pB[k2 + 5] - pB[k2 + 2]) * rb) * w; }
      tx = (tx + J[0]) * s; ty = (ty + J[1]) * s; tz = (tz + J[2]) * s; const c = Math.cos(a.yaw), n = Math.sin(a.yaw);
      px = a.x + tx * c + tz * n; py = a.y + ty; pz = a.z - tx * n + tz * c;
    } else {
      const h = pb * 9, g = pb * 3, ox = O[j], oy = O[j + 1], oz = O[j + 2];
      px = P[g] + M[h] * ox + M[h + 1] * oy + M[h + 2] * oz; py = P[g + 1] + M[h + 3] * ox + M[h + 4] * oy + M[h + 5] * oz; pz = P[g + 2] + M[h + 6] * ox + M[h + 7] * oy + M[h + 8] * oz;
    }
    P[j] = px; P[j + 1] = py; P[j + 2] = pz;
    const jx = J[j], jy = J[j + 1], jz = J[j + 2], r = o + b * 12;
    out[r] = m0; out[r + 1] = m1; out[r + 2] = m2; out[r + 3] = px - (m0 * jx + m1 * jy + m2 * jz);
    out[r + 4] = m3; out[r + 5] = m4; out[r + 6] = m5; out[r + 7] = py - (m3 * jx + m4 * jy + m5 * jz);
    out[r + 8] = m6; out[r + 9] = m7; out[r + 10] = m8; out[r + 11] = pz - (m6 * jx + m7 * jy + m8 * jz);
  }
  // where the feet are (for the soft shadow under them): middle of each foot, and how far it is off the ground
  const fo = o + T_FEET * 4, po = o + T_POS * 4, go = o + T_GND * 4, L = FOOT[0] * 3, R = FOOT[1] * 3, k = 0.55;
  out[fo] = P[L] + (P[L + 3] - P[L]) * k; out[fo + 1] = P[L + 2] + (P[L + 5] - P[L + 2]) * k; out[fo + 2] = P[R] + (P[R + 3] - P[R]) * k; out[fo + 3] = P[R + 2] + (P[R + 5] - P[R + 2]) * k;
  out[po] = a.x; out[po + 1] = a.y; out[po + 2] = a.z; out[po + 3] = s;
  out[go] = a.gx; out[go + 1] = a.gz; out[go + 2] = Math.max(0, P[L + 1] - a.y - J[L + 1] * s); out[go + 3] = Math.max(0, P[R + 1] - a.y - J[R + 1] * s);
  if (a.prop) { if (a.prop.hand === 'LR') bothHands(out, o + PROP * 12, rig, s); else handMatrix(out, o + PROP * 12, a.prop.hand || 'R', rig); }
}

// matrix that puts a thing modelled as x = along the fingers, y = towards the thumb, z = out of the palm into the hand of the pose just worked out
function handMatrix(out, r, S, rig) {
  const h = HAND[S], g = rig.grip[S], m = h * 9, p = h * 3, c = g.off, ax = [g.u, g.v, g.n];
  for (let i = 0; i < 3; i++) {
    const a = M[m + i * 3], b = M[m + i * 3 + 1], d = M[m + i * 3 + 2];
    for (let k = 0; k < 3; k++) out[r + i * 4 + k] = a * ax[k][0] + b * ax[k][1] + d * ax[k][2];
    out[r + i * 4 + 3] = P[p + i] + a * c[0] + b * c[1] + d * c[2];
  }
}
// something held by its two sides: x from the right hand to the left hand, y along the thumbs, origin half way
const HL = new Float64Array(12), HR = new Float64Array(12);
function bothHands(out, r, rig, s) {
  handMatrix(HL, 0, 'L', rig); handMatrix(HR, 0, 'R', rig);
  const x = norm([HL[3] - HR[3], HL[7] - HR[7], HL[11] - HR[11]]); let y = [HL[1] + HR[1], HL[5] + HR[5], HL[9] + HR[9]]; const d = dot(x, y); y = norm([y[0] - x[0] * d, y[1] - x[1] * d, y[2] - x[2] * d]); const z = cross(x, y);
  for (let i = 0; i < 3; i++) { out[r + i * 4] = x[i] * s; out[r + i * 4 + 1] = y[i] * s; out[r + i * 4 + 2] = z[i] * s; out[r + i * 4 + 3] = (HL[i * 4 + 3] + HR[i * 4 + 3]) * 0.5; }
}
export const lastJoint = (b) => [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]];
