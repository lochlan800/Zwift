import * as THREE from 'three';
import { sent } from '../render/diet.js';
import { patchMaterial } from '../world/shared.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tubeGeo } from './bodykit.js';
import RIG from './rig.json';
import { MUSCLES } from './figure.js';
import { Legs, footAngle, restingFoot, kneeOut, toeOut } from './pedalling.js';

// Procedural road bike and rider (original design). Local frame: +z forward, +y up, +x = rider's left.
// Draw calls for the rider: bike (1), wheels (2), body (1). The body with its clothes, helmet, shoes, pedals and
// cranks is one GPU-skinned mesh (figure.js, rider.bin) driven by a small skeleton (spine, upper back, head,
// arms, legs, shoes, cranks, pedals) with muscle-flex morph targets. Nothing is allocated per frame.

const R_WHEEL = 0.336;                    // 700c, 0.67 m diameter
const CRANK = RIG.crank, BB = RIG.bb;
const RA = [0, R_WHEEL, -0.505];          // rear axle; wheelbase 0.99 m
const FA = [0, R_WHEEL, 0.485];
const TAU = Math.PI * 2;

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
// joints, lengths and the riding position are in rig.json: the body builder (tools/rider) shapes the body in exactly this position

// bone indices (lean frame); arm/leg entries are [right, left] i.e. [s<0, s>0]
const B = { SPINE: 0, CHEST: 1, HEAD: 2, UA: [3, 4], FA: [5, 6], HAND: [7, 8], TH: [9, 10], SH: [11, 12], SHOE: [13, 14], PEDAL: [15, 16], CRANK: [17, 18] };
// The body was built sitting a centimetre lower. With the saddle this much higher the knee is bent 27 degrees at the bottom of the turn and 108 at the top, as a rider is fitted to a bike.
const SEAT_UP = 0.010;
const NB = 19;
const W = Array.from({ length: NB }, () => new THREE.Matrix4());   // current bone matrices
const Bm = Array.from({ length: NB }, () => new THREE.Matrix4());  // bind (rest) matrices

const _m = new THREE.Matrix4(), _sq = new THREE.Quaternion();
const _cq = new THREE.Quaternion(), _hq = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _sp = new THREE.Vector3(), _c0 = new THREE.Vector3(), _c1 = new THREE.Vector3(), _c2 = new THREE.Vector3();
const _t = new THREE.Vector3(), _b = new THREE.Vector3(), _ax = new THREE.Vector3(), _ay = new THREE.Vector3(), _az = new THREE.Vector3();
const _hx = new THREE.Vector3(), _toe = new THREE.Quaternion(), _pq = new THREE.Quaternion();
const _hip = new THREE.Vector3(), _pedal = new THREE.Vector3(), _ankle = new THREE.Vector3(), _knee = new THREE.Vector3();
const _axle = new THREE.Vector3(), _shJ = new THREE.Vector3(), _elbow = new THREE.Vector3(), _shoe = new THREE.Vector3();
const NEG_X = new THREE.Vector3(-1, 0, 0);
const KNEE_BEND = new THREE.Vector3(0, 0.3, 1).normalize();
// elbows point back and down, only slightly out: a relaxed road position on the hoods, not chicken wings
const ARM_BEND = [-1, 1].map((s) => new THREE.Vector3(s * RIG.armBend[0], RIG.armBend[1], RIG.armBend[2]).normalize());
const WRIST = [-1, 1].map((s) => new THREE.Vector3(s * RIG.wrist[0], RIG.wrist[1], RIG.wrist[2]));   // just behind the brake hoods
// hands on the hoods: fingers forward and slightly down/in, backs of the hands rolled outward
const GRIP_Q = [-1, 1].map((s) => new THREE.Quaternion().setFromEuler(new THREE.Euler(RIG.grip[0], s * RIG.grip[1], s * RIG.grip[2], 'YXZ')));
const ANKLE = new THREE.Vector3(...RIG.ankle);           // ankle joint in shoe space (shoe origin = cleat)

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
// one leg: hip and ankle are given, the knee bends like a hinge. out: how far (m) the knee stands off to the side, away from the bike.
// Thigh and shin share the hinge, so the kneecap always looks the way the knee bends.
function legM(mTh, mSh, hip, ankle, s, out) {
  const l1 = RIG.thigh, l2 = RIG.shin;
  _t.subVectors(ankle, hip);
  const d = _t.length(), dd = Math.min(d, l1 + l2 - 1e-3), x = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd), h = Math.sqrt(Math.max(1e-9, l1 * l1 - x * x));
  _t.multiplyScalar(1 / d);
  _b.copy(KNEE_BEND).addScaledVector(_t, -KNEE_BEND.dot(_t)).normalize();
  _hx.crossVectors(_t, _b);                                                                       // the hinge, towards the rider's right
  const sn = s * Math.max(-0.5, Math.min(0.5, out / h)), cs = Math.sqrt(1 - sn * sn);
  _c2.copy(_b).multiplyScalar(cs).addScaledVector(_hx, -sn);
  _hx.multiplyScalar(cs).addScaledVector(_b, sn);
  _knee.copy(hip).addScaledVector(_t, x).addScaledVector(_c2, h);
  _ay.subVectors(_knee, hip).normalize(); mTh.makeBasis(_hx, _ay, _az.crossVectors(_hx, _ay)).setPosition(hip);
  _ay.subVectors(ankle, _knee).normalize(); mSh.makeBasis(_hx, _ay, _az.crossVectors(_hx, _ay)).setPosition(_knee);
}
// how far the toes point down in the rest pose the body was built in (tools/rider/rig.py)
const restFoot = (a) => RIG.foot[0] + RIG.foot[1] * Math.cos(a - RIG.foot[2]);

// What the pose needs besides the crank angle, set by update() (so nothing is made per frame):
// drive 0..1 how much they are pushing, beat = size of the bob of the shoulders, hill 0..1
const MOVE = { drive: 0, beat: 0, hill: 0 };

// pose all bones. crankA: crank angle (0 = right pedal at the top); how they move comes from MOVE.
// legPhase (bind only): force both legs to this phase so the rest pose is symmetric.
function solvePose(crankA, opt) {
  const bind = !!opt, { drive, beat, hill } = MOVE;
  // the hips stay quite still on the saddle, whatever the legs do and however steep the hill (asked for: no rocking, no standing up)
  _sp.fromArray(RIG.hip); if (!bind) _sp.y += SEAT_UP; W[B.SPINE].compose(_sp, _sq.setFromAxisAngle(X, RIG.phi), ONE);
  // only the shoulders bob slightly, twice per turn
  _cq.setFromAxisAngle(X, RIG.round + (bind ? 0 : 0.006 * beat * Math.sin(2 * crankA)));
  W[B.CHEST].multiplyMatrices(W[B.SPINE], _m.compose(_c0.set(0, RIG.chestY, 0), _cq, ONE));
  // head: held still whatever the shoulders do, looking up the road and into the bends, eyes kept nearly level when the bike
  // leans, with a small slow scanning motion
  _hq.multiplyQuaternions(_sq, _cq).invert();
  if (!bind) _hq.multiply(_q2.setFromAxisAngle(Z, HEAD_ROLL)).multiply(_q2.setFromAxisAngle(UP, HEAD_YAW));
  _hq.multiply(_q2.setFromAxisAngle(X, RIG.headPitch + (bind ? 0 : HEAD_NOD)));
  W[B.HEAD].multiplyMatrices(W[B.CHEST], _m.compose(_c1.fromArray(RIG.head), _hq, ONE));

  for (const s of [-1, 1]) {
    const k = s > 0 ? 1 : 0;
    const a = bind ? opt.legPhase : crankA + (s > 0 ? Math.PI : 0);
    _hip.set(s * RIG.hipX, 0, 0).applyMatrix4(W[B.SPINE]);
    _pedal.set(s * RIG.stance, BB[1] + Math.cos(a) * CRANK, BB[2] + Math.sin(a) * CRANK);
    // pushing, the foot follows the stroke: heels a little lower on a hill
    _q3.setFromAxisAngle(X, bind ? restFoot(a) : restingFoot(a) + (footAngle(a) - 0.05 * hill - restingFoot(a)) * drive);
    _pq.copy(_q3); if (!bind) _q3.premultiply(_toe.setFromAxisAngle(UP, s * toeOut(a)));                  // the pedal stays square to the bike, the foot does not
    _shoe.set(0, RIG.cleat, 0).applyQuaternion(_q3).add(_pedal);
    _ankle.copy(ANKLE).applyQuaternion(_q3).add(_shoe);
    legM(W[B.TH[k]], W[B.SH[k]], _hip, _ankle, s, bind ? 0 : kneeOut(a) * (0.4 + 0.6 * drive));
    W[B.SHOE[k]].compose(_shoe, _q3, ONE);
    W[B.PEDAL[k]].compose(_pedal, _pq, ONE);
    _axle.set(s * RIG.axle, BB[1], BB[2]); _pedal.x = _axle.x;                            // the crank turns parallel to the bike
    aimM(W[B.CRANK[k]], _axle, _pedal);
  }
  for (const s of [-1, 1]) {
    const k = s > 0 ? 1 : 0;
    _shJ.set(s * RIG.shoulder[0], RIG.shoulder[1], RIG.shoulder[2]).applyMatrix4(W[B.CHEST]);
    ik(_shJ, WRIST[k], RIG.upper, RIG.fore, ARM_BEND[k], _elbow);
    aimM(W[B.UA[k]], _shJ, _elbow);
    aimM(W[B.FA[k]], _elbow, WRIST[k]);
    W[B.HAND[k]].compose(WRIST[k], GRIP_Q[k], ONE);
  }
}
let HEAD_YAW = 0, HEAD_NOD = 0, HEAD_ROLL = 0;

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

// the same, but its last 30 % curves sideways by `side` metres, square into whatever it joins there
function bentTube(a, b, r0, r1, lat, deep, seg, side) {
  const g = new THREE.CylinderGeometry(r1, r0, 1, seg, 4, false), P = g.attributes.position, len = V(a).distanceTo(V(b)), share = (y) => { const t = y + 0.5; return t <= 0.25 ? t * 2.8 : 0.7 + (t - 0.25) * 0.4; };     // five rings, four of them in the curve
  for (let i = 0; i < P.count; i++) P.setY(i, share(P.getY(i)) * len);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, _t.subVectors(V(b), V(a)).normalize()), d = _t.clone(), n = new THREE.Vector3(), t = Array.from({ length: P.count }, (_, i) => Math.max(0, P.getY(i) / len - 0.7) / 0.3);
  g.scale(lat, 1, deep).applyMatrix4(new THREE.Matrix4().compose(V(a), q, ONE)); const N = g.attributes.normal;
  for (let i = 0; i < P.count; i++) { P.setX(i, P.getX(i) + side * t[i] * t[i] * (3 - 2 * t[i])); n.fromBufferAttribute(N, i); n.addScaledVector(d, -n.x * side * 6 * t[i] * (1 - t[i]) / (0.3 * len)).normalize(); N.setXYZ(i, n.x, n.y, n.z); }
  return g;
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
  return sent(t);
}

// saddle: rows across from tail to nose. y = height of the top where the rider sits, z0 = tail, len = length
const SADDLE = { y: RIG.saddle[0] + SEAT_UP, z0: RIG.saddle[1], len: RIG.saddle[2] };
function saddleGeo(Q) {
  const rows = Q.fine ? 22 : 12, cols = Q.fine ? 20 : 10, P = [], I = [], at = (t, pts) => { let i = 0; while (i < pts.length - 2 && t > pts[i + 1][0]) i++; const [a, u] = pts[i], [b, v] = pts[i + 1], s = Math.min(1, Math.max(0, (t - a) / (b - a))); return u + (v - u) * s * s * (3 - 2 * s); };
  for (let j = 0; j <= rows; j++) {
    const t = j / rows, z = SADDLE.z0 + t * SADDLE.len, half = at(t, [[0, 0.030], [0.05, 0.052], [0.22, 0.071], [0.34, 0.068], [0.62, 0.030], [0.92, 0.0175], [1, 0.010]]), top = SADDLE.y + at(t, [[0, 0.007], [0.2, 0.001], [0.55, -0.001], [0.9, 0.0], [1, -0.006]]), deep = at(t, [[0, 0.012], [0.12, 0.022], [0.5, 0.026], [0.95, 0.018], [1, 0.010]]), rim = Math.min(1, Math.min(t, 1 - t) * rows * 0.9);
    for (let i = 0; i <= cols; i++) {                      // round the section: over the top, then back underneath
      const a = (i / cols) * TAU, c = Math.cos(a), s = Math.sin(a), x = half * Math.sign(c) * Math.pow(Math.abs(c), 0.75), over = s >= 0, u = Math.abs(x) / half, groove = over ? 0.0035 * Math.exp(-((x / 0.008) ** 2)) * at(t, [[0, 0], [0.12, 1], [0.8, 1], [0.95, 0]]) : 0;
      P.push(x, over ? top - 0.010 * u * u * u - groove : top - 0.010 - (deep - 0.010) * Math.pow(-s, 0.6) * (0.35 + 0.65 * u), z - (1 - rim) * 0.0);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1; I.push(a, b, c, b, d, c); }
  for (const j of [0, rows]) { const m = P.length / 3, o = j * (cols + 1); let y = 0; for (let i = 0; i < cols; i++) y += P[(o + i) * 3 + 1] / cols; P.push(0, y, P[o * 3 + 2]); for (let i = 0; i < cols; i++) I.push(...(j ? [m, o + i, o + i + 1] : [m, o + i + 1, o + i])); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  const N = g.attributes.normal, X0 = Math.floor(rows / 2) * (cols + 1) + Math.floor(cols / 4); if (N.getY(X0) < 0) { for (let k = 0; k < I.length; k += 3) { const t = I[k + 1]; I[k + 1] = I[k + 2]; I[k + 2] = t; } g.setIndex(I); g.computeVertexNormals(); }
  return g;
}

function bikeGeo(tier) {
  const Q = BIKE_Q[tier] || BIKE_Q.high;
  const G = [];
  const add = (g, col, paint) => G.push(fin(g, col, paint));
  const AT = (a, b, r0, r1, lat, deep, col, seg = Q.ts) => add(aeroTube(a, b, r0, r1, lat, deep, seg), col);
  const T = (a, b, r0, r1, col, seg = Q.ss) => add(tubeGeo(a, b, r0, r1, seg), col);
  const fr = 'frame', fd = 'frameDark';
  const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const ST = [0, 0.775, -0.2468], HT0 = [0, 0.74, 0.37], HT1 = [0, 0.904, 0.360], sy = SADDLE.y - 0.039, SP = [0, sy, -0.2468 - (sy - 0.775) * 0.311];   // seat tube top, head tube, seat post top
  const gy = RIG.wrist[1] - 0.985, gz = RIG.wrist[2] - 0.462;               // the bar was drawn for hands at (0.985, 0.462): it goes where the hands go

  // aero frame: deep, narrow tubes; dropped seat stays; black carbon fork and head tube
  AT(BB, ST, 0.018, 0.016, 0.72, 1.6, fr);                 // seat tube
  AT(BB, HT0, 0.027, 0.021, 0.68, 1.3, fr);                // down tube
  AT([0, ST[1] - 0.012, ST[2]], [0, 0.852, 0.362], 0.017, 0.018, 0.9, 1.15, fr);   // top tube, sloping
  AT(HT0, HT1, 0.024, 0.022, 0.82, 1.4, fd);               // head tube
  const stJ = lerp(BB, ST, 0.83);
  for (const s of [-1, 1]) {
    AT([s * 0.04, BB[1], BB[2]], [s * 0.065, RA[1], RA[2]], 0.012, 0.009, 1, 1.25, fr, Q.ss + 2);    // chainstay
    add(bentTube([s * 0.065, RA[1] + 0.01, RA[2] + 0.005], [s * 0.022, stJ[1], stJ[2]], 0.007, 0.0095, 0.6, 1.6, Q.ss + 2, s * -0.017), fr);  // seatstay: past the tyre with room to spare, then in to the seat tube
    AT([s * 0.045, 0.74, 0.37], [s * 0.05, FA[1], FA[2]], 0.014, 0.009, 0.6, 1.55, fd, Q.ss + 2);    // fork blade
    T([s * 0.04, RA[1] + 0.008, RA[2] - 0.005], [s * 0.072, RA[1] + 0.008, RA[2] - 0.005], 0.009, 0.009, fr, Q.ss);  // dropout
  }
  AT([-0.045, 0.745, 0.372], [0.045, 0.745, 0.372], 0.017, 0.017, 1, 1.35, fd, Q.ss);   // fork crown
  T([-0.06, BB[1], BB[2]], [0.06, BB[1], BB[2]], 0.021, 0.021, 'alu', Q.ts);              // bottom bracket shell
  T(HT1, [0, 0.911, 0.3596], 0.0235, 0.0215, fd, Q.ts);                                     // headset cover
  T([0, 0.911, 0.3596], [0, 0.944 + gy, 0.3575], 0.0165, 0.0165, fd, Q.ts);                      // steerer spacers
  T([0, 0.944 + gy, 0.3575], [0, 0.953 + gy, 0.357], 0.019, 0.018, fd, Q.ts);                         // stem cap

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

  // seatpost and saddle: short nose, wide where the sit bones rest, a groove down the middle
  AT(ST, SP, 0.0135, 0.0135, 0.6, 1.7, fd, Q.ss + 2);
  T([0, ST[1] - 0.004, ST[2] + 0.001], [0, ST[1] + 0.012, ST[2] - 0.004], 0.0205, 0.0185, fd, Q.ts);                    // clamp
  AT([0, SP[1] - 0.006, SP[2] - 0.018], [0, SP[1] - 0.006, SP[2] + 0.020], 0.011, 0.011, 1.5, 0.8, fd, Q.ss + 2);
  add(saddleGeo(Q), 'saddle', (x, y, z) => (z < SADDLE.z0 + 0.012 && y > SADDLE.y - 0.018 ? K.jersey : null));
  for (const s of [-1, 1]) add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[s * 0.024, SADDLE.y - 0.022, SADDLE.z0 + 0.027], [s * 0.021, SADDLE.y - 0.033, SADDLE.z0 + 0.057], [s * 0.021, SADDLE.y - 0.035, SADDLE.z0 + 0.157], [s * 0.012, SADDLE.y - 0.023, SADDLE.z0 + 0.202]].map(V)), Q.fine ? 12 : 6, 0.0035, 5, false), 'alu');

  // stem and drop handlebar with tape; hoods/levers in the hand frames
  const barR = [[0, 0.925, 0.445], [0.08, 0.925, 0.446], [0.138, 0.922, 0.456], [0.166, 0.915, 0.476], [0.181, 0.902, 0.502], [0.187, 0.880, 0.526],
    [0.191, 0.845, 0.538], [0.197, 0.808, 0.526], [0.200, 0.785, 0.492], [0.200, 0.780, 0.432]].map(([x, y, z]) => [x, y + gy, z + gz]);
  AT([0, 0.932 + gy, 0.352], barR[0], 0.0175, 0.0165, 0.85, 1.1, fd, Q.ts);
  const mir = (p) => [-p[0], p[1], p[2]];
  const curve = (p) => new THREE.CatmullRomCurve3(p.map(V), false, 'centripetal');
  const barTop = barR.slice(0, 4), barPts = [...barTop.slice(1).map(mir).reverse(), ...barTop];                   // (the drops are all tape)
  add(new THREE.TubeGeometry(curve(barPts), Math.ceil(Q.bar / 2), 0.0115, Q.br, false), fd);
  const tapeR = barR.slice(2);
  add(new THREE.TubeGeometry(curve(tapeR), Q.tape, 0.0135, Q.br, false), 'bartape');
  add(new THREE.TubeGeometry(curve(tapeR.map(mir)), Q.tape, 0.0135, Q.br, false), 'bartape');
  for (const k of [-1, 1]) T([k * 0.200, 0.780 + gy, 0.434 + gz], [k * 0.200, 0.7797 + gy, 0.4285 + gz], 0.0148, 0.0135, fd, Q.br + 2);                                  // end plugs
  // (hoods and levers are part of the rider's mesh: they are moulded round the hands, tools/rider/parts.py)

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

  // bottle and cage on the down tube, inside the frame
  const bd = new THREE.Vector3(...HT0).sub(V(BB)).normalize();
  const bcV = V(BB).addScaledVector(bd, 0.275).addScaledVector(new THREE.Vector3(0, bd.z, -bd.y), 0.067);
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
// (apart: what one can tell the turning by, spokes, arms of the disc and lettering, comes on its own as [wheel, that])
function wheelGeo(rear, tier, apart = false) {
  const Q = BIKE_Q[tier] || BIKE_Q.high;
  const G = [], T = apart ? [] : G;
  const add = (g, col, paint, to = G) => to.push(fin(g, col, paint));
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
    T.push(fin(g, 'decal', null, true));
  }
  // hub, flanges, thru-axle
  add(tubeGeo([-0.068, 0, 0], [0.068, 0, 0], 0.011, 0.011, Q.ss + 2), 'alu');
  for (const s of [-1, 1]) add(tubeGeo([s * 0.034, 0, 0], [s * 0.042, 0, 0], 0.022, 0.022, Q.ts), 'frameDark');
  // straight-pull spokes, two-cross look
  const n = Q.spokes, rHub = 0.02, rRim = R - 0.02 - D + 0.003;
  for (let i = 0; i < n; i++) {
    const sd = i & 1 ? 1 : -1;
    const a0 = (i / n) * TAU, a1 = a0 + sd * 0.9 * (TAU / n);
    add(tubeGeo([sd * 0.036, rHub * Math.sin(a0), -rHub * Math.cos(a0)], [sd * 0.004, rRim * Math.sin(a1), -rRim * Math.cos(a1)], 0.0012, 0.0012, 3), 'rim', null, T);
  }
  // disc rotor (+x) with a six-arm carrier
  const rot = [[0.0009, 0.08], [0.0009, 0.08], [0.0009, 0.064], [0.0009, 0.064], [-0.0009, 0.064], [-0.0009, 0.064], [-0.0009, 0.08], [-0.0009, 0.08], [0.0009, 0.08]];
  add(revolveX(rot, Q.fine ? 40 : 20).translate(0.056, 0, 0), 'alu');
  for (let k = 0; k < (Q.fine ? 6 : 3); k++) {
    const t = (k / (Q.fine ? 6 : 3)) * TAU;
    add(tubeGeo([0.052, 0.02 * Math.sin(t), -0.02 * Math.cos(t)], [0.056, 0.066 * Math.sin(t + 0.25), -0.066 * Math.cos(t + 0.25)], 0.004, 0.003, 4), 'frameDark', null, T);
  }
  // cassette (largest sprocket inboard)
  if (rear) {
    const teeth = [30, 25, 21, 17, 14, 12, 11], pick = Q.cogs >= 7 ? teeth : Q.cogs >= 4 ? [30, 21, 14, 11] : [21];
    pick.forEach((t, i) => {
      const r = 0.0127 / (2 * Math.sin(Math.PI / t)) + 0.0028;
      add(gear(r, Q.fine ? t : Math.min(t, 16), 0.0018, [[0, 0, 0.012]], -0.036 - i * (Q.cogs >= 7 ? 0.0038 : 0.0066) - 0.0018, 0, 0), i % 2 ? 'chain' : 'alu');
    });
  }
  return apart ? [mergeGeometries(G), mergeGeometries(T)] : mergeGeometries(G);
}

// what the eye sees of all that in a wheel that turns fast: a faint veil between hub and rim, denser towards the hub, and pale rings where the lettering runs round.
// (Drawn one by one, spokes that jump half their distance from picture to picture leave nothing but dark specks.)
function veilGeo(tier) {
  const Q = BIKE_Q[tier] || BIKE_Q.high, G = [], n = Q.wseg, R = R_WHEEL, rim = R - 0.02 - 0.058;
  const ring = (x, list, seen) => { const g = revolveX(list.map((r) => [x(r), r]), n), c = new Float32Array(g.attributes.position.count * 4), P = g.attributes.position.array; for (let i = 0; i < c.length / 4; i++) c.set(seen(Math.hypot(P[i * 3 + 1], P[i * 3 + 2])), i * 4); const f = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(f.attributes)) if (k !== 'position' && k !== 'normal') f.deleteAttribute(k); const o = g.index ? new Float32Array(g.index.count * 4) : c; if (g.index) for (let i = 0; i < g.index.count; i++) for (let k = 0; k < 4; k++) o[i * 4 + k] = c[g.index.array[i] * 4 + k]; f.setAttribute('color', new THREE.BufferAttribute(o, 4)); G.push(f); };
  ring(() => 0, [0.024, 0.036, 0.052, 0.080, 0.13, rim + 0.002], (r) => [0.10, 0.105, 0.115, Math.min(0.55, 24 * 0.0026 / (TAU * r) * 2.4)]);                    // 24 thin spokes, a little more of them than there would be, or the wheel looks empty
  ring(() => 0.054, [0.022, 0.036, 0.052, 0.064], (r) => [0.05, 0.052, 0.056, Math.min(0.45, 6 * 0.007 / (TAU * r) * 1.3)]);                                             // the arms of the brake disc
  for (const s of [-1, 1]) ring((r) => s * (r > R - 0.038 ? 0.0144 : 0.0135), [R - 0.033, R - 0.039, R - 0.050, R - 0.056].slice().reverse(), (r) => [0.62, 0.55, 0.42, 0.13 * Math.max(0, 1 - Math.abs(r - (R - 0.0445)) / 0.0125)]);
  return mergeGeometries(G);
}

/** the same bike without its rider, for a rack: corners, colours and what each piece is made of (0 rubber, 1 metal, 2 paint, 3 carbon, 4 satin); t marks the frame, which gets a colour of its own */
export function plainBike(tier = 'low') {
  const o = { p: [], n: [], c: [], t: [], m: [] }, f = K.frame, near = (a, b) => Math.abs(a - b) < 1e-3;
  for (const g of [bikeGeo(tier), wheelGeo(true, tier).translate(...RA), wheelGeo(false, tier).translate(...FA)]) {
    const P = g.attributes.position.array, N = g.attributes.normal.array, C = g.attributes.color.array, T = g.attributes.uv.array;
    for (let i = 0; i < P.length / 3; i += 3) { if (C[i * 3] > 0.999 && C[i * 3 + 1] > 0.999 && C[i * 3 + 2] > 0.999) continue;   // lettering
      for (let j = i; j < i + 3; j++) { const k = j * 3, fr = near(C[k], f.r) && near(C[k + 1], f.g) && near(C[k + 2], f.b), u = T[j * 2] - Math.floor(T[j * 2]); o.p.push(P[k], P[k + 1], P[k + 2]); o.n.push(N[k], N[k + 1], N[k + 2]); if (fr) o.c.push(1, 1, 1); else o.c.push(C[k], C[k + 1], C[k + 2]); o.t.push(fr ? 1 : 0); o.m.push(u < 0.2 ? 0 : u < 0.4 ? 1 : u < 0.6 ? 2 : u < 0.8 ? 3 : 4); } }
  }
  return o;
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

// Soft shade on the ground: dark where the tyres touch, faint under the bike and rider. The sun's own shadow is too coarse for the first
// and is missing under trees and cloud, where the bike would seem to hover. (Share of the sky a tyre hides from a point x beside it.)
function contactShade() {
  const g = new THREE.PlaneGeometry(1.1, 2.3).rotateX(-Math.PI / 2).translate(0, 0.012, 0);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
    vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      varying vec2 vP;
      float tyre(float z) { float c = 0.015 + z * z * ${(0.5 / R_WHEEL).toFixed(3)}; return 0.017 * c / (vP.x * vP.x + c * c); }
      void main() {
        float a = min(max(tyre(vP.y - ${FA[2].toFixed(3)}), tyre(vP.y - (${RA[2].toFixed(3)}))), 1.0) * 0.85, b = 0.26 * exp(-vP.x * vP.x * 14.0 - vP.y * vP.y * 1.9);
        vec2 e = smoothstep(vec2(0.55, 1.15), vec2(0.30, 0.80), abs(vP)); gl_FragColor = vec4(0.0, 0.0, 0.0, (1.0 - (1.0 - a) * (1.0 - b)) * e.x * e.y);
      }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 3; mesh.name = 'riderShade'; return mesh;
}

// ---------------------------------------------------------------- public API
// figure: the loaded body (figure.js); several riders can share it
export function createRider(cfg, figure, { shade = true, spokes = true } = {}) {
  const tier = (cfg && cfg.tier) || 'high';
  const root = new THREE.Group(); root.name = 'rider';
  const lean = new THREE.Group(); root.add(lean); // rolls around the contact line
  if (shade) root.add(contactShade());

  const bikeMat = bikeMaterial();

  // bind pose: symmetric legs (both at the crank-forward phase), no twist
  solvePose(0, { legPhase: Math.PI / 2 });
  for (let b = 0; b < NB; b++) Bm[b].copy(W[b]);

  // static bike: one mesh; wheels: one mesh each
  const bike = new THREE.Group(); lean.add(bike);
  const bikeMesh = new THREE.Mesh(bikeGeo(tier), bikeMat); bikeMesh.castShadow = true; bikeMesh.receiveShadow = true; bike.add(bikeMesh);
  const wR = new THREE.Group(), wF = new THREE.Group(), turning = [], veils = [], veil = veilGeo(tier), veilMat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, roughness: 0.75, metalness: 0 });
  wR.position.set(...RA); wF.position.set(...FA);
  for (const [w, rear] of [[wR, true], [wF, false]]) {
    for (const [i, g] of wheelGeo(rear, tier, true).entries()) { if (i && !spokes) break; const m = new THREE.Mesh(g, bikeMat); m.castShadow = true; m.receiveShadow = true; w.add(m); if (i) turning.push(m); }
    bike.add(w); if (!spokes) continue; const v = new THREE.Mesh(veil, veilMat); v.position.copy(w.position); v.receiveShadow = true; v.visible = false; v.renderOrder = 2; bike.add(v); veils.push(v);
  }

  // rider body: one GPU-skinned mesh with muscle-flex morph targets
  figure.addMuscles(Bm, B, RIG);
  const bones = Array.from({ length: NB }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; b.matrixWorldAutoUpdate = false; return b; });
  const skeleton = new THREE.Skeleton(bones, Bm.map((m) => m.clone().invert()));
  const bodyMesh = new THREE.SkinnedMesh(figure.geometry, figure.material);
  bodyMesh.bindMode = THREE.DetachedBindMode;
  bodyMesh.bind(skeleton, new THREE.Matrix4());
  bodyMesh.castShadow = true; bodyMesh.receiveShadow = true; bodyMesh.frustumCulled = false;
  bodyMesh.name = 'riderBody';
  lean.add(bodyMesh);
  const infl = bodyMesh.morphTargetInfluences;

  // muscle activation through the stroke (phase 0 = that foot at the top)
  const bump = (a, c, w) => { let d = ((a - c) % TAU + TAU) % TAU; if (d > Math.PI) d -= TAU; const x = Math.abs(d) / w; return x >= 1 ? 0 : Math.pow(Math.cos(x * Math.PI / 2), 1.5); };

  const legs = new Legs();
  let wheelA = 0, leanA = 0, lookA = 0, rolling = 0, clock = 0, effort = 0.5;
  // cadenceRpm: how fast the legs are asked to go round (0 = freewheel, null = hold still); grade: slope of the road, 0.08 = 8 %
  // turn: how far the road ahead turns away from straight on (radians, + = left)
  function update(dt, speed, leanTarget, cadenceRpm, grade = 0, turn = 0) {
    clock += dt;
    legs.step(dt, cadenceRpm, grade);
    const { a: crankA, drive, hill } = legs;
    wheelA += (speed / R_WHEEL) * dt;
    wR.rotation.x = wheelA; wF.rotation.x = wheelA;
    if (spokes) { const fast = turning[0].visible ? speed > 2.7 : speed > 2.3; for (const m of turning) m.visible = !fast; for (const v of veils) v.visible = fast; }
    leanA += (leanTarget - leanA) * Math.min(1, dt * 4);
    lean.rotation.z = -leanA;

    effort += (0.25 + drive * (0.45 + 0.3 * hill) - effort) * Math.min(1, dt * 1.5);
    // no two strokes are quite the same size
    if (cadenceRpm != null) rolling += (Math.min(1, speed / 3) - rolling) * Math.min(1, dt * 4);
    const live = 1 + 0.14 * Math.sin(clock * 0.53) * Math.sin(clock * 0.19 + 1);
    MOVE.drive = drive; MOVE.hill = hill; MOVE.beat = drive * live * (0.45 + 0.55 * rolling) * (1 + 0.35 * hill);

    lookA += (Math.max(-0.42, Math.min(0.42, turn * 0.55)) - lookA) * Math.min(1, dt * 2.2);
    HEAD_YAW = lookA + 0.05 * Math.sin(clock * 0.31) * Math.sin(clock * 0.13 + 1.0); HEAD_ROLL = leanA * 0.6;
    HEAD_NOD = 0.025 * Math.sin(clock * 0.23 + 2.0);
    solvePose(crankA);
    for (let b = 0; b < NB; b++) bones[b].matrixWorld.copy(W[b]);

    // morphs: calves (0/1), quads (2/3), hamstrings (4/5) per leg [right, left]; breathing (6)
    for (let k = 0; k < 2; k++) {
      const a = crankA + (k ? Math.PI : 0);
      const act = 0.3 + (effort - 0.3) * drive;
      infl[k] = Math.min(1, 0.15 + act * bump(a, 2.3, 1.9));
      infl[2 + k] = Math.min(1, 0.1 + act * bump(a, 0.45, 1.9));
      infl[4 + k] = Math.min(1, 0.05 + act * bump(a, 3.4, 1.6));
    }
    infl[6] = 0.5 + 0.5 * Math.sin(clock * TAU * (0.28 + 0.25 * effort));
  }
  update(0, 0, 0, 0);
  // first-person eye: just in front of the glasses in the rest pose (rider-local; steady, unaffected by pedalling)
  const eyeLocal = figure.lens.clone().add(new THREE.Vector3(0, 0.01 + SEAT_UP, 0.03));
  return { root, update, legs, body: bodyMesh, stats: figure.stats, _nm: MUSCLES, eyeLocal };
}
