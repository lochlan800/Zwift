import * as THREE from 'three';
import { patchMaterial } from '../world/shared.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tubeGeo } from './bodykit.js';   // shared helper (also used by pedestrians)
import { buildRiderBody, NMORPH } from './riderbody.js';

// Procedural road bike and rider (original design). Local frame: +z forward, +y up, +x = rider's left.
// Draw calls for the rider: bike (1), wheels (2), body (1). The body is one GPU-skinned mesh built from
// smooth anatomical SDF surfaces (see riderbody.js) driven by a small skeleton (spine, upper back, head,
// arms, legs, shoes, cranks, pedals) with muscle-flex morph targets. Nothing is allocated per frame.

const R_WHEEL = 0.336;                    // 700c, 0.67 m diameter
const CRANK = 0.1725;
const BB = [0, 0.27, -0.09];
const RA = [0, R_WHEEL, -0.505];          // rear axle; wheelbase 0.99 m
const FA = [0, R_WHEEL, 0.485];
const HIP = [0, 1.07, -0.23];             // hip pivot at rest
const TAU = Math.PI * 2;
const CRANK_ARM = Math.hypot(0.05, CRANK);

// original team kit palette
const PAL = {
  jersey: 0xe84f26, navy: 0x1c2140, rimDark: 0x0e1020, accent: 0xffc93a, white: 0xf4f6fa, seam: 0x8a2a14,
  bibs: 0x1a1e38, gripper: 0x2a3050, skin: 0xe2b393, blush: 0xd88a74, stubble: 0x8f6f60, sock: 0xf2f3f6, glove: 0x1a1c22, palm: 0x4a4d55,
  helmet: 0x1c2140, hair: 0x3b2a1d, lip: 0xb4706a, lens: 0x1a2240,
  frame: 0x2d6fe0, frameDark: 0x17191f, stripe: 0xffc93a, bartape: 0xf1f3f6,
  tyre: 0x161616, rim: 0x1b1d22, alu: 0xc9ced6, chain: 0x8e959f, saddle: 0x101216,
  shoe: 0xf4f6fa, sole: 0x15161a, pedal: 0x15161a, cleat: 0x2a2c33, crank: 0x2b2e35, bottle: 0x2aa3ff, cage: 0xc9ced6, decal: 0xffffff,
};
const K = {};
for (const k in PAL) K[k] = new THREE.Color(PAL[k]);

const UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), X = new THREE.Vector3(1, 0, 0);
const ONE = new THREE.Vector3(1, 1, 1), IDQ = new THREE.Quaternion();
const V = (a) => (a instanceof THREE.Vector3 ? a : new THREE.Vector3(a[0], a[1], a[2]));

// ---------------------------------------------------------------- geometry helpers
// Result is non-indexed with position, normal and colour only (so everything merges together).
function finish(g, col, paint) {
  if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  const P = g.attributes.position.array, n = g.attributes.position.count;
  const C = new Float32Array(n * 3), base = K[col];
  for (let i = 0; i < n; i++) {
    const c = (paint && paint(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])) || base;
    C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  return g;
}

const xf = (g, p = [0, 0, 0], q = IDQ, s = ONE) => g.applyMatrix4(new THREE.Matrix4().compose(V(p), q, V(s)));

// toothed ring (chainring / cassette sprocket) in the plane normal to x, centred at (ax..ax+depth, cy, cz)
function gear(R, teeth, depth, holes, ax, cy, cz) {
  const s = new THREE.Shape(), n = teeth * 2;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU, r = i % 2 ? R - 0.005 : R;
    if (i === 0) s.moveTo(Math.cos(t) * r, Math.sin(t) * r); else s.lineTo(Math.cos(t) * r, Math.sin(t) * r);
  }
  for (const [hx, hy, hr] of holes) { const p = new THREE.Path(); p.absarc(hx, hy, hr, 0, TAU, true); s.holes.push(p); }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 5 });
  return g.rotateY(Math.PI / 2).translate(ax, cy, cz);
}

// ---------------------------------------------------------------- rider skeleton
const PHI_REST = 0.84;                     // lower-back lean from vertical at rest (rad): relaxed on the hoods, not slammed
const CHEST_Y = 0.24;                      // spine height where the upper-back bone starts
const ROUND = 0.16;                        // upper back rounded forward (rad)
const SHOULDER_X = 0.158, SHOULDER_Y = 0.23;  // chest-local shoulder joint
const HEAD_LOCAL = [0, 0.475, -0.04];       // chest-local head centre: close over the shoulders, short neck angled up
const HEAD_PITCH = -0.03;                  // head pitch in the world: eyes level, looking down the road
const L_THIGH = 0.445, L_SHIN = 0.445, L_UP = 0.29, L_FORE = 0.28;
const CKP_Y = 0.03, CKP_Z = -0.02;          // cockpit raised / pulled back (spacers + shorter stem) for the upright position
const WRIST_X = 0.195, WRIST_Y = 0.955 + CKP_Y, WRIST_Z = 0.5 + CKP_Z;   // wrists just behind the brake hoods
const ANKLE = new THREE.Vector3(0, 0.078, -0.115);       // ankle joint in shoe space (shoe origin = cleat)
const CLEAT = 0.014;                                     // shoe origin above the pedal spindle

// bone indices (lean frame); arm/leg entries are [right, left] i.e. [s<0, s>0]
const B = { SPINE: 0, CHEST: 1, HEAD: 2, UA: [3, 4], FA: [5, 6], HAND: [7, 8], TH: [9, 10], SH: [11, 12], SHOE: [13, 14], PEDAL: [15, 16], CRANK: [17, 18] };
const NB = 19;
const W = Array.from({ length: NB }, () => new THREE.Matrix4());   // current bone matrices
const Bm = Array.from({ length: NB }, () => new THREE.Matrix4());  // bind (rest) matrices

const _m = new THREE.Matrix4(), _qx = new THREE.Quaternion(), _qz = new THREE.Quaternion(), _sq = new THREE.Quaternion();
const _cq = new THREE.Quaternion(), _hq = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _sp = new THREE.Vector3(), _c0 = new THREE.Vector3(), _c1 = new THREE.Vector3(), _c2 = new THREE.Vector3();
const _t = new THREE.Vector3(), _b = new THREE.Vector3(), _ax = new THREE.Vector3(), _ay = new THREE.Vector3(), _az = new THREE.Vector3();
const _hip = new THREE.Vector3(), _pedal = new THREE.Vector3(), _ankle = new THREE.Vector3(), _knee = new THREE.Vector3();
const _axle = new THREE.Vector3(), _shJ = new THREE.Vector3(), _elbow = new THREE.Vector3(), _shoe = new THREE.Vector3();
const NEG_X = new THREE.Vector3(-1, 0, 0);
const KNEE_BEND = new THREE.Vector3(0, 0.3, 1).normalize();
// elbows point back and down, only slightly out: a relaxed road position on the hoods, not chicken wings
const ARM_BEND = [new THREE.Vector3(-0.16, -0.68, -0.7).normalize(), new THREE.Vector3(0.16, -0.68, -0.7).normalize()];
const WRIST = [new THREE.Vector3(-WRIST_X, WRIST_Y, WRIST_Z), new THREE.Vector3(WRIST_X, WRIST_Y, WRIST_Z)];
// hands on the hoods: fingers forward and slightly down/in, backs of the hands rolled outward
const GRIP_Q = [0, 1].map((k) => { const s = k ? 1 : -1; return new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, -s * 0.12, -s * 0.35, 'YXZ')); });

// limb frame: +y along the bone, +x towards the rider's right, +z anterior
function aimM(m, from, to) {
  _ay.subVectors(to, from).normalize();
  _ax.copy(NEG_X).addScaledVector(_ay, -NEG_X.dot(_ay)).normalize();
  _az.crossVectors(_ax, _ay);
  return m.makeBasis(_ax, _ay, _az).setPosition(from);
}
// two-bone IK: a->c with bone lengths l1, l2; the bend hint picks the side of the plane
function ik(a, c, l1, l2, bend, out) {
  _t.subVectors(c, a);
  const d = _t.length();
  const dd = Math.min(d, l1 + l2 - 1e-3);
  _t.multiplyScalar(1 / d);
  const x = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  _b.copy(bend).addScaledVector(_t, -bend.dot(_t)).normalize();
  out.copy(a).addScaledVector(_t, x).addScaledVector(_b, h);
}
// ankling through the stroke (toe-down positive): heel drops over the top, toes point through the bottom and back
const ankling = (a) => 0.22 - 0.1 * Math.cos(a) - 0.13 * Math.sin(a);

// pose all bones. crankA: crank angle (0 = right pedal at the top), stand 0..1, roll (rad).
// legPhase (bind only): force both legs to this phase so the rest pose is symmetric.
function solvePose(crankA, stand, roll, opt) {
  const bind = !!opt;
  const phi = PHI_REST - stand * 0.22;
  _qz.setFromAxisAngle(Z, roll);
  _qx.setFromAxisAngle(X, phi);
  _sp.set(0, HIP[1] + stand * 0.03, HIP[2] + stand * 0.16);
  _sq.multiplyQuaternions(_qz, _qx);
  W[B.SPINE].compose(_sp, _sq, ONE);
  _cq.setFromAxisAngle(X, ROUND + (bind ? 0 : 0.006 * Math.sin(2 * crankA)));          // slight torso bob twice per revolution
  _q2.setFromAxisAngle(UP, bind ? 0 : 0.022 * Math.sin(crankA) * (1 - stand * 0.3));             // shoulders counter-rotate against the hips
  _cq.multiply(_q2);
  W[B.CHEST].multiplyMatrices(W[B.SPINE], _m.compose(_c0.set(0, CHEST_Y, 0), _cq, ONE));
  // head: steady, looking up the road (counter the shoulder twist), small slow scanning motion
  const look = bind ? 0 : HEAD_YAW;
  _hq.setFromAxisAngle(X, HEAD_PITCH + (bind ? 0 : HEAD_NOD) - (phi + ROUND));
  _q2.setFromAxisAngle(UP, look - (bind ? 0 : 0.022 * Math.sin(crankA)));
  _hq.premultiply(_q2);
  W[B.HEAD].multiplyMatrices(W[B.CHEST], _m.compose(_c1.set(HEAD_LOCAL[0], HEAD_LOCAL[1], HEAD_LOCAL[2]), _hq, ONE));

  for (const s of [-1, 1]) {
    const k = s > 0 ? 1 : 0;
    const a = bind ? opt.legPhase : crankA + (s > 0 ? Math.PI : 0);
    _hip.set(s * 0.1, 0, 0).applyMatrix4(W[B.SPINE]);
    _pedal.set(s * 0.095, BB[1] + Math.cos(a) * CRANK, BB[2] + Math.sin(a) * CRANK);
    _q3.setFromAxisAngle(X, ankling(a));
    _shoe.set(0, CLEAT, 0).applyQuaternion(_q3).add(_pedal);
    _ankle.copy(ANKLE).applyQuaternion(_q3).add(_shoe);
    if (!bind) _ankle.applyMatrix4(SWAY);
    ik(_hip, _ankle, L_THIGH, L_SHIN, KNEE_BEND, _knee);
    aimM(W[B.TH[k]], _hip, _knee);
    aimM(W[B.SH[k]], _knee, _ankle);
    W[B.SHOE[k]].compose(_shoe, _q3, ONE);
    W[B.PEDAL[k]].compose(_pedal, _q3, ONE);
    _axle.set(s * 0.045, BB[1], BB[2]);
    aimM(W[B.CRANK[k]], _axle, _pedal);
    if (!bind) { W[B.SHOE[k]].premultiply(SWAY); W[B.PEDAL[k]].premultiply(SWAY); W[B.CRANK[k]].premultiply(SWAY); }
  }
  for (const s of [-1, 1]) {
    const k = s > 0 ? 1 : 0;
    _shJ.set(s * SHOULDER_X, SHOULDER_Y, 0).applyMatrix4(W[B.CHEST]);
    _wr.copy(WRIST[k]); if (!bind) _wr.applyMatrix4(SWAY);
    ik(_shJ, _wr, L_UP, L_FORE, ARM_BEND[k], _elbow);
    aimM(W[B.UA[k]], _shJ, _elbow);
    aimM(W[B.FA[k]], _elbow, _wr);
    W[B.HAND[k]].compose(WRIST[k], GRIP_Q[k], ONE);
    if (!bind) W[B.HAND[k]].premultiply(SWAY);
  }
}
let HEAD_YAW = 0, HEAD_NOD = 0;
// bike rock when standing: the frame, wheels and everything bolted to it (hands, pedals, cranks) roll about the contact line
const SWAY = new THREE.Matrix4(), _wr = new THREE.Vector3();

// ---------------------------------------------------------------- bike
// Per-tier detail. Everything is merged into 3 meshes (frame + 2 wheels) sharing one material and one small
// procedural decal atlas (original "HORBURY" lettering). uv.x on the plain parts selects the surface finish.
const BIKE_Q = {
  high: { ts: 14, ss: 8, bar: 96, tape: 44, br: 8, sph: [16, 10], wseg: 64, tyre: 10, spokes: 24, cogs: 7, rings: 2, fine: true },
  medium: { ts: 10, ss: 6, bar: 48, tape: 22, br: 6, sph: [12, 8], wseg: 40, tyre: 7, spokes: 18, cogs: 4, rings: 2, fine: true },
  low: { ts: 7, ss: 4, bar: 24, tape: 10, br: 5, sph: [8, 6], wseg: 24, tyre: 5, spokes: 12, cogs: 1, rings: 1, fine: false },
};
// surface finish selectors (uv.x on the white strip of the atlas)
const FIN = { RUBBER: 0.1, METAL: 0.3, PAINT: 0.5, CARBON: 0.7, SATIN: 0.9 };
const FIN_OF = { tyre: FIN.RUBBER, saddle: FIN.SATIN, bartape: FIN.SATIN, sole: FIN.SATIN, alu: FIN.METAL, chain: FIN.METAL, cage: FIN.METAL,
  rim: FIN.CARBON, frameDark: FIN.CARBON, bottle: FIN.SATIN, crank: FIN.CARBON };
const WHITE_V = 0.06;                      // v inside the atlas' white strip

function setFlatUV(g, u) {
  const n = g.attributes.position.count, A = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { A[i * 2] = u; A[i * 2 + 1] = WHITE_V; }
  g.setAttribute('uv', new THREE.BufferAttribute(A, 2));
  return g;
}
// finish() plus a uv: either the geometry's own (decals) or the finish selector
function fin(g, col, paint, keepUV) {
  if (g.index) g = g.toNonIndexed();
  const uv = keepUV ? g.attributes.uv.clone() : null;
  g = finish(g, col, paint);
  if (uv) g.setAttribute('uv', uv); else setFlatUV(g, FIN_OF[col] ?? FIN.PAINT);
  return g;
}

// elliptical tube a->b (lateral half-width lat*r, in-plane half-depth deep*r); local x stays the bike's x
function aeroTube(a, b, r0, r1, lat, deep, seg) {
  a = V(a); b = V(b);
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, false).scale(lat, 1, deep).translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, _t.subVectors(b, a).normalize());
  return g.applyMatrix4(new THREE.Matrix4().compose(a, q, ONE));
}

// surface of revolution around the x axis from a profile of [x, r] points (repeat a point for a crease)
function revolveX(prof, seg, uvOf) {
  const nP = prof.length, cols = seg + 1;
  const segN = [];
  for (let j = 0; j < nP - 1; j++) {
    const dx = prof[j + 1][0] - prof[j][0], dr = prof[j + 1][1] - prof[j][1], l = Math.hypot(dx, dr);
    segN.push(l < 1e-9 ? [0, 0] : [-dr / l, dx / l]);
  }
  const P = new Float32Array(nP * cols * 3), N = new Float32Array(nP * cols * 3), UV = new Float32Array(nP * cols * 2);
  for (let j = 0; j < nP; j++) {
    const a = segN[j - 1] || [0, 0], b = segN[j] || [0, 0];
    let nx = a[0] + b[0], nr = a[1] + b[1]; const l = Math.hypot(nx, nr) || 1; nx /= l; nr /= l;
    for (let i = 0; i < cols; i++) {
      const t = (i / seg) * TAU, s = Math.sin(t), c = -Math.cos(t), o = j * cols + i;
      P[o * 3] = prof[j][0]; P[o * 3 + 1] = prof[j][1] * s; P[o * 3 + 2] = prof[j][1] * c;
      N[o * 3] = nx; N[o * 3 + 1] = nr * s; N[o * 3 + 2] = nr * c;
      const uv = uvOf ? uvOf(j, i / seg) : [0.5, WHITE_V]; UV[o * 2] = uv[0]; UV[o * 2 + 1] = uv[1];
    }
  }
  const I = [];
  for (let j = 0; j < nP - 1; j++) {
    if (!segN[j][0] && !segN[j][1]) continue;
    for (let i = 0; i < seg; i++) { const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1; I.push(a, b, c, b, d, c); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
  g.setIndex(I);
  return orientOut(g);
}
// flip the winding when the first non-degenerate triangle faces against its normals
function orientOut(g) {
  const I = g.index.array, P = g.attributes.position.array, N = g.attributes.normal.array;
  for (let f = 0; f < I.length; f += 3) {
    const a = I[f] * 3, b = I[f + 1] * 3, c = I[f + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const d = cx * (N[a] + N[b] + N[c]) + cy * (N[a + 1] + N[b + 1] + N[c + 1]) + cz * (N[a + 2] + N[b + 2] + N[c + 2]);
    if (Math.abs(d) < 1e-14) continue;
    if (d < 0) for (let k = 0; k < I.length; k += 3) { const t = I[k + 1]; I[k + 1] = I[k + 2]; I[k + 2] = t; }
    break;
  }
  return g;
}
// one quad (p00 p10 p01 p11 with uvs), facing n
function quad(p, uv, n) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p.flat()), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([n, n, n, n].flat()), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv.flat()), 2));
  g.setIndex([0, 1, 2, 1, 3, 2]);
  return orientOut(g);
}

// decal atlas: rows (top to bottom) rim lettering 0..64, down-tube lettering 64..176, white 192..256
const ATLAS = { rim: [1, 0.75], dt: [0.75, 0.3125] };   // [v at the letter tops, v at the bottoms]
function decalTexture() {
  if (typeof document === 'undefined') {
    const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t;
  }
  const W = 1024, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  const hex = (k) => '#' + PAL[k].toString(16).padStart(6, '0');
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H);
  // rim band: lettering + accent dashes on carbon
  c.fillStyle = hex('rim'); c.fillRect(0, 0, W, 64);
  c.textBaseline = 'middle'; c.textAlign = 'center';
  c.font = 'italic 900 40px Arial, Helvetica, sans-serif';
  c.fillStyle = '#f4f6fa'; c.fillText('HORBURY', W * 0.42, 33);
  c.fillStyle = hex('accent'); c.fillText('58', W * 0.66, 33);
  c.fillRect(W * 0.12, 30, W * 0.12, 5); c.fillRect(W * 0.76, 30, W * 0.12, 5);
  // down tube: lettering on the frame blue with an accent slash block
  c.fillStyle = hex('frame'); c.fillRect(0, 64, W, 112);
  c.save(); c.translate(W * 0.52, 121); c.scale(1.25, 1);
  c.font = 'italic 900 78px Arial, Helvetica, sans-serif'; c.fillStyle = '#ffffff'; c.fillText('HORBURY', 0, 0);
  c.restore();
  c.fillStyle = hex('accent');
  for (let k = 0; k < 3; k++) { const x = 40 + k * 34; c.beginPath(); c.moveTo(x + 18, 80); c.lineTo(x + 36, 80); c.lineTo(x + 18, 162); c.lineTo(x, 162); c.fill(); }
  c.fillStyle = hex('navy'); c.fillRect(0, 166, W, 6);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

// hands: hood + lever geometry is placed in the (static) hand frames so the grip always fits
function bikeGeo(tier) {
  const Q = BIKE_Q[tier] || BIKE_Q.high;
  const G = [];
  const add = (g, col, paint) => G.push(fin(g, col, paint));
  const AT = (a, b, r0, r1, lat, deep, col, seg = Q.ts) => add(aeroTube(a, b, r0, r1, lat, deep, seg), col);
  const T = (a, b, r0, r1, col, seg = Q.ss) => add(tubeGeo(a, b, r0, r1, seg), col);
  const fr = 'frame', fd = 'frameDark';
  const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const ST = [0, 0.86, -0.27], HT0 = [0, 0.74, 0.37], HT1 = [0, 0.9, 0.36];

  // aero frame: deep, narrow tubes; dropped seat stays; black carbon fork and head tube
  AT(BB, ST, 0.018, 0.016, 0.72, 1.6, fr);                 // seat tube
  AT(BB, HT0, 0.027, 0.021, 0.68, 1.3, fr);                // down tube
  AT(ST, [0, 0.86, 0.36], 0.019, 0.017, 0.85, 1.12, fr);   // top tube
  AT(HT0, HT1, 0.024, 0.022, 0.82, 1.4, fd);               // head tube
  const stJ = lerp(BB, ST, 0.83);
  for (const s of [-1, 1]) {
    AT([s * 0.04, BB[1], BB[2]], [s * 0.065, RA[1], RA[2]], 0.012, 0.009, 1, 1.25, fr, Q.ss + 2);    // chainstay
    AT([s * 0.022, stJ[1], stJ[2]], [s * 0.065, RA[1] + 0.01, RA[2] + 0.005], 0.0095, 0.007, 0.6, 1.6, fr, Q.ss + 2);  // seatstay
    AT([s * 0.045, 0.74, 0.37], [s * 0.05, FA[1], FA[2]], 0.014, 0.009, 0.6, 1.55, fd, Q.ss + 2);    // fork blade
    T([s * 0.04, RA[1] + 0.008, RA[2] - 0.005], [s * 0.072, RA[1] + 0.008, RA[2] - 0.005], 0.009, 0.009, fr, Q.ss);  // dropout
  }
  AT([-0.045, 0.745, 0.372], [0.045, 0.745, 0.372], 0.017, 0.017, 1, 1.35, fd, Q.ss);   // fork crown
  T([-0.06, BB[1], BB[2]], [0.06, BB[1], BB[2]], 0.021, 0.021, 'alu', Q.ts);              // bottom bracket shell
  T([0, 0.9, 0.36], [0, 0.907, 0.3605], 0.024, 0.023, fd, Q.ts);                           // headset cover
  T([0, 0.907, 0.3605], [0, 0.9, 0.36].map((v, i) => v + [0, CKP_Y + 0.012, CKP_Y * -0.06][i]), 0.0175, 0.0175, fd, Q.ts);  // steerer spacers
  T([0, 0.9 + CKP_Y + 0.012, 0.358], [0, 0.9 + CKP_Y + 0.025, 0.357], 0.019, 0.018, fd, Q.ts);  // stem cap

  // down-tube lettering on both sides (flat decal quads just off the flat tube flanks)
  {
    const d = new THREE.Vector3(...HT0).sub(V(BB)).normalize(), up = new THREE.Vector3(0, d.z, -d.y);
    const at = (t) => V(lerp(BB, HT0, t)), rr = (t) => 0.027 + (0.021 - 0.027) * t;
    for (const s of [-1, 1]) {
      const pts = [], uvs = [];
      for (const [t, u] of s > 0 ? [[0.72, 0], [0.3, 1]] : [[0.3, 0], [0.72, 1]]) {
        for (const [h, v] of [[-1, ATLAS.dt[1]], [1, ATLAS.dt[0]]]) {
          const p = at(t).addScaledVector(up, h * 0.62 * rr(t) * 1.3); p.x = s * (rr(t) * 0.68 * 0.93 + 0.0012);
          pts.push(p.toArray()); uvs.push([u, v]);
        }
      }
      // order: p00 (u0,bottom) p10 (u1,bottom) p01 (u0,top) p11 (u1,top)
      G.push(fin(quad([pts[0], pts[2], pts[1], pts[3]], [uvs[0], uvs[2], uvs[1], uvs[3]], [s, 0, 0]), 'decal', null, true));
    }
  }

  // seatpost and saddle (tapered nose, flat top, kicked tail)
  AT(ST, [0, 0.975, -0.305], 0.0135, 0.0135, 0.6, 1.7, fd, Q.ss + 2);
  {
    const g = new THREE.SphereGeometry(1, Q.sph[0] + 8, Q.sph[1] + 2), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      const back = Math.min(1, Math.max(0, (0.75 - z) / 1.3));
      const w = 0.017 + 0.054 * back * back * (3 - 2 * back);
      const yy = (y > 0 ? 0.016 : 0.022) * y + 0.007 * Math.max(0, -z - 0.55);
      P.setXYZ(i, x * w, yy, z * 0.135);
    }
    g.computeVertexNormals(); xf(g, [0, 0.995, -0.285]);
    add(g, 'saddle', (x, y) => (y < 0.986 ? K.sole : (Math.abs(x) > 0.045 && y < 0.996 ? K.accent : null)));
  }
  for (const s of [-1, 1]) T([s * 0.018, 0.978, -0.34], [s * 0.018, 0.978, -0.24], 0.0035, 0.0035, 'alu', 4);

  // stem and drop handlebar with tape; hoods/levers in the hand frames
  const barR0 = [[0, 0.915, 0.465], [0.08, 0.915, 0.466], [0.15, 0.912, 0.478], [0.183, 0.905, 0.5], [0.195, 0.893, 0.53],
    [0.2, 0.872, 0.558], [0.205, 0.835, 0.566], [0.205, 0.792, 0.547], [0.2, 0.768, 0.505], [0.198, 0.765, 0.445]];
  const barR = barR0.map(([x, y, z]) => [x, y + CKP_Y, z + CKP_Z]);
  AT([0, 0.9 + CKP_Y + 0.02, 0.358], barR[0], 0.018, 0.016, 0.85, 1.15, fd, Q.ts);
  const mir = (p) => [-p[0], p[1], p[2]];
  const curve = (p) => new THREE.CatmullRomCurve3(p.map(V), false, 'centripetal');
  const barPts = [...barR.slice(1).map(mir).reverse(), ...barR];
  add(new THREE.TubeGeometry(curve(barPts), Q.bar, 0.0115, Q.br, false), fd);
  const tapeR = barR.slice(2);
  add(new THREE.TubeGeometry(curve(tapeR), Q.tape, 0.0135, Q.br, false), 'bartape');
  add(new THREE.TubeGeometry(curve(tapeR.map(mir)), Q.tape, 0.0135, Q.br, false), 'bartape');
  for (const k of [0, 1]) {
    const M = new THREE.Matrix4().compose(WRIST[k], GRIP_Q[k], ONE);
    const hood = [
      xf(new THREE.SphereGeometry(1, Q.sph[0], Q.sph[1]), [0, -0.046, 0.056], IDQ, [0.017, 0.024, 0.062]),
      xf(new THREE.SphereGeometry(1, Q.sph[0] - 4, Q.sph[1] - 2), [0, -0.031, 0.104], IDQ, [0.015, 0.017, 0.02]),
      new THREE.TubeGeometry(curve([[0, -0.05, 0.112], [0, -0.09, 0.122], [0, -0.14, 0.112], [0, -0.18, 0.085]]), Q.fine ? 16 : 8, 0.0065, Q.br - 1, false),
    ];
    for (const g of hood) add(g.applyMatrix4(M), fd);
  }

  // drivetrain (rider's right = -x): chainrings, front mech, chain, rear mech, disc calipers
  const cogR = 0.0346, cogX = -0.05;
  const JU = [-0.07, RA[1] - 0.058, RA[2] + 0.012], JL = [-0.07, RA[1] - 0.118, RA[2] + 0.034];
  T([-0.056, BB[1] + 0.1, BB[2]], [cogX, RA[1] + cogR, RA[2]], 0.0034, 0.0034, 'chain', 4);
  T([-0.056, BB[1] - 0.1, BB[2]], [-0.066, JL[1] - 0.013, JL[2] + 0.004], 0.0034, 0.0034, 'chain', 4);
  if (Q.fine) {
    T([-0.068, JL[1], JL[2] - 0.013], [-0.068, JU[1], JU[2] - 0.013], 0.0032, 0.0032, 'chain', 4);
    T([-0.068, JU[1] + 0.013, JU[2]], [cogX, RA[1] - cogR, RA[2]], 0.0032, 0.0032, 'chain', 4);
  }
  // rear derailleur: knuckle from the hanger, cage plates and two jockey wheels
  AT([-0.07, RA[1] - 0.005, RA[2] - 0.004], [-0.078, RA[1] - 0.045, RA[2] + 0.004], 0.011, 0.009, 0.7, 1.3, fd, Q.ss + 2);
  // cage: slim outer plate (dog-bone) with the toothed jockey wheels standing proud of it
  AT([-0.079, JU[1], JU[2]], [-0.079, JL[1], JL[2]], 0.0055, 0.0055, 0.4, 1.0, fd, Q.ss + 2);
  for (const j of [JU, JL]) {
    T([j[0] - 0.0125, j[1], j[2]], [j[0] - 0.0085, j[1], j[2]], 0.0085, 0.0085, fd, Q.ss + 2);                  // plate boss
    if (Q.fine) G.push(fin(gear(0.0155, 11, 0.005, [[0, 0, 0.004]], j[0] - 0.0025, j[1], j[2]), 'chain'));
    else T([j[0] - 0.0025, j[1], j[2]], [j[0] + 0.0025, j[1], j[2]], 0.014, 0.014, 'chain', Q.ts);
    T([j[0] - 0.004, j[1], j[2]], [j[0] + 0.004, j[1], j[2]], 0.005, 0.005, 'alu', 6);                          // bushing
  }
  // front derailleur cage just above the big ring, clamped to the seat tube
  add(xf(new THREE.BoxGeometry(0.012, 0.016, 0.056), [-0.048, BB[1] + 0.117, BB[2] - 0.004], new THREE.Quaternion().setFromAxisAngle(X, -0.12)), fd);
  T([-0.044, BB[1] + 0.12, BB[2] - 0.02], [0, BB[1] + 0.13, BB[2] - 0.038], 0.006, 0.006, fd, 5);
  // flat-mount disc calipers on the +x side
  add(xf(new THREE.BoxGeometry(0.016, 0.03, 0.052), [0.062, FA[1] + 0.055, FA[2] - 0.035], new THREE.Quaternion().setFromAxisAngle(X, 0.55)), fd);
  add(xf(new THREE.BoxGeometry(0.016, 0.03, 0.052), [0.068, RA[1] + 0.045, RA[2] + 0.055], new THREE.Quaternion().setFromAxisAngle(X, -0.75)), fd);

  // bottle and cage on the down tube
  const bc = [0.0, 0.5, 0.21];
  const bd = new THREE.Vector3(0, 0.47, 0.46).normalize();
  const bcV = V(bc).addScaledVector(new THREE.Vector3(0, bd.z, -bd.y), -0.055);
  const bq = new THREE.Quaternion().setFromUnitVectors(UP, bd);
  {
    const prof = [[0, -0.11], [0.026, -0.11], [0.0305, -0.1], [0.0305, 0.06], [0.026, 0.085], [0.012, 0.1], [0.011, 0.118], [0.006, 0.124], [0, 0.124]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    const g = new THREE.LatheGeometry(prof, Q.ts).applyQuaternion(bq).translate(bcV.x, bcV.y, bcV.z);
    add(g, 'bottle', (x, y, z) => (_t.set(x, y, z).sub(bcV).dot(bd) > 0.095 ? K.white : null));
  }
  if (Q.fine) for (const o of [-0.05, 0.05]) {
    const q = new THREE.Quaternion().setFromUnitVectors(Z, bd);
    const ring = new THREE.TorusGeometry(0.033, 0.0028, 5, 16).applyQuaternion(q).translate(bcV.x + bd.x * o, bcV.y + bd.y * o, bcV.z + bd.z * o);
    add(ring, 'cage');
  }
  return mergeGeometries(G);
}

// one wheel in its own frame (axle along x); deep-section carbon rim with lettering, spins as one mesh
function wheelGeo(rear, tier) {
  const Q = BIKE_Q[tier] || BIKE_Q.high;
  const G = [];
  const add = (g, col, paint) => G.push(fin(g, col, paint));
  const R = R_WHEEL;
  // tyre with a subtle tread band
  add(new THREE.TorusGeometry(R - 0.0125, 0.0125, Q.tyre, Q.wseg).rotateY(Math.PI / 2), 'tyre');
  // rim profile [x, r]: tyre bed -> brake-track shoulder -> widest -> blunt nose (repeated for creases)
  const D = 0.058;                                        // rim depth
  const side = [[0.0108, R - 0.02], [0.0128, R - 0.026], [0.0136, R - 0.032], [0.0132, R - 0.044], [0.0112, R - 0.058], [0.0072, R - 0.02 - D + 0.004], [0.0035, R - 0.02 - D]];
  const flank = Q.fine ? side : [side[0], side[2], side[3], side[4], side[6]];
  const prof = [...flank, [0, R - 0.0215 - D], ...flank.slice().reverse().map(([x, r]) => [-x, r])];
  add(revolveX(prof, Q.wseg), 'rim');
  // lettering bands on both rim flanks (3 repeats around), lifted 0.6 mm off the surface
  const reps = 3;
  for (const s of [-1, 1]) {
    const band = [side[2], side[3], side[4]].map(([x, r]) => [s * (x + 0.0006), r]);
    if (s < 0) band.reverse();          // keep the profile normal pointing out of the -x flank
    const r0 = side[2][1], r1 = side[4][1];
    const g = revolveX(band, Q.wseg, (j, u) => [(s > 0 ? -u : u) * reps, ATLAS.rim[1] + (ATLAS.rim[0] - ATLAS.rim[1]) * (band[j][1] - r1) / (r0 - r1)]);
    G.push(fin(g, 'decal', null, true));
  }
  // hub, flanges, thru-axle
  add(tubeGeo([-0.068, 0, 0], [0.068, 0, 0], 0.011, 0.011, Q.ss + 2), 'alu');
  for (const s of [-1, 1]) add(tubeGeo([s * 0.034, 0, 0], [s * 0.042, 0, 0], 0.022, 0.022, Q.ts), 'frameDark');
  // straight-pull spokes, two-cross look
  const n = Q.spokes, rHub = 0.02, rRim = R - 0.02 - D + 0.003;
  for (let i = 0; i < n; i++) {
    const sd = i & 1 ? 1 : -1;
    const a0 = (i / n) * TAU, a1 = a0 + sd * 0.9 * (TAU / n);
    add(tubeGeo([sd * 0.036, rHub * Math.sin(a0), -rHub * Math.cos(a0)], [sd * 0.004, rRim * Math.sin(a1), -rRim * Math.cos(a1)], 0.0012, 0.0012, 3), 'rim');
  }
  // disc rotor (+x) with a six-arm carrier
  const rot = [[0.0009, 0.08], [0.0009, 0.08], [0.0009, 0.064], [0.0009, 0.064], [-0.0009, 0.064], [-0.0009, 0.064], [-0.0009, 0.08], [-0.0009, 0.08], [0.0009, 0.08]];
  add(revolveX(rot, Q.fine ? 40 : 20).translate(0.056, 0, 0), 'alu');
  for (let k = 0; k < (Q.fine ? 6 : 3); k++) {
    const t = (k / (Q.fine ? 6 : 3)) * TAU;
    add(tubeGeo([0.052, 0.02 * Math.sin(t), -0.02 * Math.cos(t)], [0.056, 0.066 * Math.sin(t + 0.25), -0.066 * Math.cos(t + 0.25)], 0.004, 0.003, 4), 'frameDark');
  }
  // cassette (largest sprocket inboard)
  if (rear) {
    const teeth = [30, 25, 21, 17, 14, 12, 11], pick = Q.cogs >= 7 ? teeth : Q.cogs >= 4 ? [30, 21, 14, 11] : [21];
    pick.forEach((t, i) => {
      const r = 0.0127 / (2 * Math.sin(Math.PI / t)) + 0.0028;
      add(gear(r, Q.fine ? t : Math.min(t, 16), 0.0018, [[0, 0, 0.012]], -0.036 - i * (Q.cogs >= 7 ? 0.0038 : 0.0066) - 0.0018, 0, 0), i % 2 ? 'chain' : 'alu');
    });
  }
  return mergeGeometries(G);
}

function bikeMaterial() {
  const map = decalTexture();
  return patchMaterial(new THREE.MeshPhysicalMaterial({
    vertexColors: true, map, roughness: 0.4, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08,
  }), {
    key: 'riderBike2',
    fragmentPars: 'float bkSel;',
    fragment: {
      map_fragment: '$\n bkSel = vMapUv.y < 0.25 ? fract(vMapUv.x) : 0.5;',
      // rubber / metal / paint / carbon / satin
      roughnessmap_fragment: 'float roughnessFactor = bkSel < 0.2 ? 0.82 : bkSel < 0.4 ? 0.26 : bkSel < 0.6 ? 0.34 : bkSel < 0.8 ? 0.4 : 0.62;',
      metalnessmap_fragment: 'float metalnessFactor = bkSel < 0.2 ? 0.0 : bkSel < 0.4 ? 0.92 : bkSel < 0.6 ? 0.45 : bkSel < 0.8 ? 0.15 : 0.0;',
      lights_physical_fragment: '$\n material.clearcoat *= bkSel < 0.4 ? 0.0 : bkSel < 0.6 ? 1.0 : bkSel < 0.8 ? 0.75 : 0.0;',
    },
  });
}

// ---------------------------------------------------------------- body material
const hex3 = (c) => `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
function bodyMaterial() {
  return patchMaterial(new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.7, metalness: 0, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(1, 1, 1),
  }), {
    key: 'riderBody2',
    vertexPars: 'attribute float aMat; attribute vec3 aLoc; varying float vMat; varying vec3 vLoc;',
    vertex: { begin_vertex: '$\n vMat = aMat; vLoc = aLoc;' },
    fragmentPars: `varying float vMat; varying vec3 vLoc;
      int rbMat; float rbVent; float rbWet;
      float rbHash(vec3 p);
      float rbNoise(vec3 p) {
        vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(rbHash(i), rbHash(i + vec3(1, 0, 0)), f.x), mix(rbHash(i + vec3(0, 1, 0)), rbHash(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(rbHash(i + vec3(0, 0, 1)), rbHash(i + vec3(1, 0, 1)), f.x), mix(rbHash(i + vec3(0, 1, 1)), rbHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      float rbHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float rbSlot(vec2 p, vec2 c, vec2 h) { vec2 q = abs(p - c) - (h - h.x); return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - h.x; }`,
    fragment: {
      color_fragment: `$
        {
          rbMat = int(vMat + 0.5); rbVent = 0.0; rbWet = 0.0;
          if (rbMat == 11) {
            // face skin, per pixel in head-local reference units: blotchy albedo, flushed cheeks/nose/ears,
            // stubble on the jaw and upper lip, eyebrows over the glasses frame, the parted mouth, sweat mask
            vec3 p = vLoc / 0.92 + vec3(0.0, 0.011, 0.0); float ax = abs(p.x);   // landmarks of the (MakeHuman-derived) head mesh
            float grainFade = 1.0 - smoothstep(0.4, 1.0, length(fwidth(p * 1400.0)));
            diffuseColor.rgb *= 1.0 + 0.09 * (rbNoise(p * 120.0) - 0.5) + 0.05 * (rbNoise(p * 420.0) - 0.5) * grainFade;
            float flush = exp(-(pow((ax - 0.046) / 0.02, 2.0) + pow((p.y + 0.036) / 0.022, 2.0))) * smoothstep(0.03, 0.06, p.z)
              + exp(-(pow(ax / 0.012, 2.0) + pow((p.y + 0.03) / 0.022, 2.0))) * smoothstep(0.085, 0.1, p.z)
              + 0.8 * exp(-(pow((ax - 0.08) / 0.014, 2.0) + pow((p.y + 0.016) / 0.03, 2.0))) * (1.0 - smoothstep(-0.005, 0.015, p.z));
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 0.8, 0.74), clamp(flush, 0.0, 1.0) * 0.6);
            float jaw = smoothstep(-0.05, -0.08, p.y) * smoothstep(-0.015, 0.025, p.z) * (1.0 - smoothstep(-0.108, -0.135, p.y));
            float lipS = smoothstep(-0.043, -0.047, p.y) * smoothstep(-0.0555, -0.0525, p.y) * (1.0 - smoothstep(0.016, 0.024, ax)) * smoothstep(0.085, 0.095, p.z);
            float side = (1.0 - smoothstep(0.035, 0.06, p.y + 0.0)) * smoothstep(0.055, 0.07, ax) * smoothstep(-0.075, -0.05, p.y) * smoothstep(-0.01, 0.02, p.z) * 0.6;
            float stub = clamp(jaw + lipS + side, 0.0, 1.0);
            float dots = step(0.55, rbHash(floor(p * 1500.0)));
            diffuseColor.rgb *= 1.0 - stub * (0.2 + 0.3 * mix(0.5, dots, grainFade));
            float lift = 0.004 * pow((ax - 0.03) / 0.02, 2.0);
            float brow = (1.0 - smoothstep(0.0035, 0.0058, abs(p.y - 0.039 + lift))) * smoothstep(0.008, 0.015, ax) * (1.0 - smoothstep(0.046, 0.055, ax)) * smoothstep(0.065, 0.08, p.z);
            float hairStreak = rbHash(floor(vec3(p.x * 2600.0, p.y * 600.0, 0.0)));
            diffuseColor.rgb = mix(diffuseColor.rgb, ${hex3(K.hair)} * (0.7 + 0.5 * hairStreak), brow * 0.92);
            float mouth = (1.0 - smoothstep(0.016, 0.022, ax)) * smoothstep(-0.0715, -0.069, p.y) * (1.0 - smoothstep(-0.0665, -0.064, p.y)) * (1.0 - smoothstep(0.108, 0.113, p.z));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.02, 0.02), mouth * 0.9);
            rbWet = clamp(smoothstep(0.03, 0.045, p.y) * smoothstep(0.05, 0.08, p.z)
              + (1.0 - smoothstep(0.008, 0.014, ax)) * smoothstep(0.095, 0.105, p.z) * smoothstep(-0.045, -0.035, p.y)
              + exp(-(pow((ax - 0.05) / 0.014, 2.0) + pow((p.y + 0.02) / 0.012, 2.0))) * smoothstep(0.04, 0.06, p.z), 0.0, 1.0);
          }
          // knit / lycra micro texture: only while the cells are a few pixels wide (no shimmer far away)
          if (rbMat >= 1 && rbMat <= 5) {
            float sc = rbMat == 3 ? 900.0 : 1400.0;
            vec3 cp = vLoc * sc;
            float fw = length(fwidth(cp));
            float n = rbHash(floor(cp)) - 0.5;
            diffuseColor.rgb *= 1.0 + n * 0.07 * (1.0 - smoothstep(0.35, 0.9, fw));
          }
          if (rbMat == 4) {
            // short hair: fine streaks along the scalp
            vec3 hp = vLoc * vec3(900.0, 260.0, 900.0);
            float fwh = length(fwidth(hp));
            diffuseColor.rgb *= 0.82 + 0.36 * mix(rbHash(floor(hp)), 0.5, smoothstep(0.4, 1.0, fwh));
          }
          if (rbMat == 9) {
            // helmet: flush vent slots and twin pinstripes (helmet-local coordinates)
            vec3 hq = vLoc - vec3(0.0, 0.016, -0.014);
            vec2 p = vec2(abs(hq.x), hq.z);
            float d = rbSlot(vec2(hq.x, hq.z), vec2(0.0, 0.052), vec2(0.0065, 0.046));
            d = min(d, rbSlot(p, vec2(0.035, 0.036), vec2(0.0075, 0.056)));
            d = min(d, rbSlot(p, vec2(0.066, 0.012), vec2(0.0065, 0.042)));
            d = min(d, rbSlot(p, vec2(0.022, -0.094), vec2(0.0065, 0.036)));
            d = min(d, rbSlot(p, vec2(0.054, -0.088), vec2(0.006, 0.026)));
            float w = fwidth(d) * 0.8 + 1e-4;
            rbVent = (1.0 - smoothstep(-w, w, d)) * smoothstep(0.012, 0.03, hq.y);
            // rear exhaust ports low on the tail
            float dr = rbSlot(vec2(abs(hq.x), hq.y), vec2(0.026, -0.006), vec2(0.0085, 0.013));
            dr = min(dr, rbSlot(vec2(abs(hq.x), hq.y), vec2(0.06, -0.012), vec2(0.0075, 0.011)));
            float wr = fwidth(dr) * 0.8 + 1e-4;
            rbVent = max(rbVent, (1.0 - smoothstep(-wr, wr, dr)) * smoothstep(-0.07, -0.1, hq.z));
            float st = abs(abs(hq.x) - 0.0185) - 0.0022;
            float ws = fwidth(st) * 0.8 + 1e-4;
            float stripe = (1.0 - smoothstep(-ws, ws, st)) * smoothstep(-0.02, 0.0, hq.y);
            diffuseColor.rgb = mix(diffuseColor.rgb, ${hex3(K.jersey)}, stripe);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.013, 0.02), rbVent);
          }
        }`,
      roughnessmap_fragment: `float roughnessFactor = rbMat == 11 ? mix(0.6, 0.33, rbWet) : rbMat == 0 ? 0.6 : rbMat == 1 ? 0.8 : rbMat == 2 ? 0.52 : rbMat == 3 ? 0.92 : rbMat == 4 ? 0.7
        : rbMat == 5 ? 0.72 : rbMat == 6 ? 0.3 : rbMat == 7 ? 0.24 : rbMat == 8 ? 0.3 : rbMat == 9 ? mix(0.13, 0.75, rbVent) : 0.05;`,
      metalnessmap_fragment: 'float metalnessFactor = rbMat == 8 ? 0.9 : rbMat == 10 ? 0.85 : 0.0;',
      lights_physical_fragment: `$
        #ifdef USE_SHEEN
          {
            float sh = rbMat == 1 ? 0.9 : rbMat == 2 ? 0.55 : rbMat == 3 ? 1.0 : rbMat == 5 ? 0.5 : rbMat == 4 ? 0.3 : 0.0;
            material.sheenColor = (0.25 + 0.6 * diffuseColor.rgb) * sh;
          }
        #endif`,
      lights_fragment_end: `$
        if (rbMat == 10) {
          // sports-glasses lens: mirrored, iridescent coating reflecting a simple sky/horizon/ground environment
          vec3 vdir = normalize(vViewPosition);
          vec3 rv = reflect(vdir, normal);
          vec3 rw = normalize((vec4(rv, 0.0) * viewMatrix).xyz);
          float fres = pow(1.0 - clamp(dot(normal, -vdir), 0.0, 1.0), 3.0);
          vec3 env = mix(vec3(0.16, 0.15, 0.13), vec3(0.95, 0.9, 0.82), smoothstep(-0.08, 0.02, rw.y));
          env = mix(env, vec3(0.45, 0.66, 0.98), smoothstep(0.05, 0.6, rw.y));
          float ph = 1.6 * dot(normal, -vdir) + 0.6 * rw.y;
          vec3 irid = 0.55 + 0.45 * cos(6.2832 * (vec3(0.0, 0.33, 0.67) + ph));
          vec3 tintL = mix(vec3(0.25, 0.42, 1.0), irid, 0.55);
          reflectedLight.indirectSpecular += env * tintL * (0.55 + 0.45 * fres);
          reflectedLight.directDiffuse *= 0.3;
        }
        if (rbMat == 0 || rbMat == 11) {
          // skin: soft sky/bounce fill so the shadow side stays warm instead of going near-black
          float up = 0.5 + 0.5 * dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
          reflectedLight.indirectDiffuse += material.diffuseColor * mix(vec3(0.16, 0.11, 0.09), vec3(0.2, 0.21, 0.24), up) * 0.9;
        }
        #if NUM_DIR_LIGHTS > 0
          if (rbMat == 0 || rbMat == 11) {
            // skin: light wraps past the terminator with a warm red scatter
            float nl = dot(normal, directionalLights[0].direction);
            float wrap = max(0.0, (nl + 0.5) / 1.5) - max(nl, 0.0);
            reflectedLight.directDiffuse += wrap * directionalLights[0].color * RECIPROCAL_PI * material.diffuseColor * vec3(1.0, 0.42, 0.3) * 0.7;
          }
        #endif`,
    },
  });
}

// ---------------------------------------------------------------- public API
export function createRider(cfg) {
  const tier = (cfg && cfg.tier) || 'high';
  const root = new THREE.Group(); root.name = 'rider';
  const lean = new THREE.Group(); root.add(lean); // rolls around the contact line

  const bikeMat = bikeMaterial();

  // bind pose: symmetric legs (both at the crank-forward phase), no twist
  solvePose(0, 0, 0, { legPhase: Math.PI / 2 });
  for (let b = 0; b < NB; b++) Bm[b].copy(W[b]);

  // static bike: one mesh; wheels: one mesh each
  const bike = new THREE.Group(); lean.add(bike);
  const bikeMesh = new THREE.Mesh(bikeGeo(tier), bikeMat); bikeMesh.castShadow = true; bikeMesh.receiveShadow = true; bike.add(bikeMesh);
  const wR = new THREE.Group(), wF = new THREE.Group();
  wR.position.set(...RA); wF.position.set(...FA);
  for (const [w, rear] of [[wR, true], [wF, false]]) {
    const m = new THREE.Mesh(wheelGeo(rear, tier), bikeMat); m.castShadow = true; m.receiveShadow = true; w.add(m); bike.add(w);
  }

  // rider body: one GPU-skinned mesh with muscle-flex morph targets
  const bodyGeo = buildRiderBody({
    Bm, B, NB, tier, pal: K,
    dims: { L_TH: L_THIGH, L_SH: L_SHIN, L_UA: L_UP, L_FA: L_FORE, CRANK_ARM },
  });
  const bones = Array.from({ length: NB }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; b.matrixWorldAutoUpdate = false; return b; });
  const skeleton = new THREE.Skeleton(bones, Bm.map((m) => m.clone().invert()));
  const bodyMesh = new THREE.SkinnedMesh(bodyGeo, bodyMaterial());
  bodyMesh.bindMode = THREE.DetachedBindMode;
  bodyMesh.bind(skeleton, new THREE.Matrix4());
  bodyMesh.castShadow = true; bodyMesh.receiveShadow = true; bodyMesh.frustumCulled = false;
  bodyMesh.name = 'riderBody';
  lean.add(bodyMesh);
  const infl = bodyMesh.morphTargetInfluences;

  // muscle activation through the stroke (phase 0 = that foot at the top)
  const bump = (a, c, w) => { let d = ((a - c) % TAU + TAU) % TAU; if (d > Math.PI) d -= TAU; const x = Math.abs(d) / w; return x >= 1 ? 0 : Math.pow(Math.cos(x * Math.PI / 2), 1.5); };

  let crankA = 0, wheelA = 0, leanA = 0, standA = 0, clock = 0, effort = 0.5;
  function update(dt, speed, leanTarget, cadenceRpm, grade = 0) {
    clock += dt;
    crankA += (cadenceRpm / 60) * TAU * dt;
    wheelA += (speed / R_WHEEL) * dt;
    wR.rotation.x = wheelA; wF.rotation.x = wheelA;
    leanA += (leanTarget - leanA) * Math.min(1, dt * 4);
    lean.rotation.z = -leanA;

    // out of the saddle for a few seconds at a time on steep climbs (grade as a fraction, 0.08 = 8%)
    const climb = Math.min(1, Math.max(0, ((grade || 0) - 0.03) / 0.07));
    const standWant = (grade || 0) > 0.08 && clock % 30 < 9 ? 1 : 0;
    standA += (standWant - standA) * Math.min(1, dt * 2);
    const roll = Math.sin(crankA) * (0.015 + 0.03 * climb + 0.04 * standA) * Math.min(1, speed / 4);
    const pedalling = cadenceRpm > 1 ? 1 : 0;
    effort += ((pedalling ? 0.7 + 0.3 * climb + 0.2 * standA : 0.25) - effort) * Math.min(1, dt * 1.5);

    HEAD_YAW = 0.05 * Math.sin(clock * 0.31) * Math.sin(clock * 0.13 + 1.0);
    HEAD_NOD = 0.025 * Math.sin(clock * 0.23 + 2.0);
    const sway = -0.085 * Math.sin(crankA) * standA * Math.min(1, speed / 2);
    SWAY.makeRotationZ(sway); bike.rotation.z = sway;
    solvePose(crankA, standA, roll);
    for (let b = 0; b < NB; b++) bones[b].matrixWorld.copy(W[b]);

    // morphs: calves (0/1), quads (2/3), hamstrings (4/5) per leg [right, left]; breathing (6)
    for (let k = 0; k < 2; k++) {
      const a = crankA + (k ? Math.PI : 0);
      const act = pedalling ? effort : 0.3;
      infl[k] = Math.min(1, 0.15 + act * bump(a, 2.3, 1.9));
      infl[2 + k] = Math.min(1, 0.1 + act * bump(a, 0.45, 1.9));
      infl[4 + k] = Math.min(1, 0.05 + act * bump(a, 3.4, 1.6));
    }
    infl[6] = 0.5 + 0.5 * Math.sin(clock * TAU * (0.28 + 0.25 * effort));
  }
  update(0, 0, 0, 0);
  // first-person eye: just in front of the face in the rest pose (rider-local; steady, unaffected by pedalling)
  const eyeLocal = new THREE.Vector3().setFromMatrixPosition(Bm[B.HEAD]).add(new THREE.Vector3(0, 0.03, 0.17));
  return { root, update, body: bodyMesh, stats: bodyGeo.userData, _nm: NMORPH, eyeLocal };
}
