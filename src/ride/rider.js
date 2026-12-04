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
  bibs: 0x1a1e38, gripper: 0x2a3050, skin: 0xc8977c, blush: 0xc0705e, stubble: 0x8a6656, sock: 0xf2f3f6, glove: 0x1a1c22, palm: 0x4a4d55,
  helmet: 0x1c2140, hair: 0x3b2a1d, lip: 0xa0605a, lens: 0x30407a,
  frame: 0x2d6fe0, frameDark: 0x17191f, stripe: 0xffc93a, bartape: 0xf1f3f6,
  tyre: 0x161616, rim: 0x1b1d22, alu: 0xc9ced6, chain: 0x8e959f, saddle: 0x101216,
  shoe: 0xf4f6fa, sole: 0x15161a, pedal: 0x15161a, cleat: 0x2a2c33, crank: 0x2b2e35, bottle: 0x2aa3ff, cage: 0xc9ced6,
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
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 2 });
  return g.rotateY(Math.PI / 2).translate(ax, cy, cz);
}

// ---------------------------------------------------------------- rider skeleton
const PHI_REST = 0.98;                     // lower-back lean from vertical at rest (rad)
const CHEST_Y = 0.24;                      // spine height where the upper-back bone starts
const ROUND = 0.16;                        // upper back rounded forward (rad)
const SHOULDER_X = 0.158, SHOULDER_Y = 0.23;  // chest-local shoulder joint
const HEAD_LOCAL = [0, 0.53, 0.02];         // chest-local head centre
const HEAD_PITCH = -0.12;                  // head pitch in the world: looking slightly up the road
const L_THIGH = 0.445, L_SHIN = 0.445, L_UP = 0.29, L_FORE = 0.28;
const WRIST_X = 0.195, WRIST_Y = 0.955, WRIST_Z = 0.5;   // wrists just behind the brake hoods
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
const ARM_BEND = [new THREE.Vector3(-0.7, -0.3, -0.8).normalize(), new THREE.Vector3(0.7, -0.3, -0.8).normalize()];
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
  const phi = PHI_REST - stand * 0.35;
  _qz.setFromAxisAngle(Z, roll);
  _qx.setFromAxisAngle(X, phi);
  _sp.set(0, HIP[1] + stand * 0.03, HIP[2] + stand * 0.12);
  _sq.multiplyQuaternions(_qz, _qx);
  W[B.SPINE].compose(_sp, _sq, ONE);
  const breath = bind ? 0 : (opt === undefined ? 0 : 0);
  _cq.setFromAxisAngle(X, ROUND + breath + (bind ? 0 : 0.006 * Math.sin(2 * crankA)));          // slight torso bob twice per revolution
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
    ik(_hip, _ankle, L_THIGH, L_SHIN, KNEE_BEND, _knee);
    aimM(W[B.TH[k]], _hip, _knee);
    aimM(W[B.SH[k]], _knee, _ankle);
    W[B.SHOE[k]].compose(_shoe, _q3, ONE);
    W[B.PEDAL[k]].compose(_pedal, _q3, ONE);
    _axle.set(s * 0.045, BB[1], BB[2]);
    aimM(W[B.CRANK[k]], _axle, _pedal);
  }
  for (const s of [-1, 1]) {
    const k = s > 0 ? 1 : 0;
    _shJ.set(s * SHOULDER_X, SHOULDER_Y, 0).applyMatrix4(W[B.CHEST]);
    ik(_shJ, WRIST[k], L_UP, L_FORE, ARM_BEND[k], _elbow);
    aimM(W[B.UA[k]], _shJ, _elbow);
    aimM(W[B.FA[k]], _elbow, WRIST[k]);
    W[B.HAND[k]].compose(WRIST[k], GRIP_Q[k], ONE);
  }
}
let HEAD_YAW = 0, HEAD_NOD = 0;

// ---------------------------------------------------------------- bike
// hands: hood + lever geometry is placed in the (static) hand frames so the grip always fits
function bikeGeo() {
  const G = [];
  const add = (g) => G.push(g);
  const T = (a, b, r0, r1, col, seg) => add(finish(tubeGeo(a, b, r0, r1, seg), col));
  const fr = 'frame', fd = 'frameDark';

  // frame: pearl-blue metallic tubes, black head/fork
  T(BB, [0, 0.86, -0.27], 0.018, 0.016, fr, 12);          // seat tube
  T(BB, [0, 0.74, 0.37], 0.027, 0.02, fr, 12);             // down tube
  T([0, 0.86, -0.27], [0, 0.86, 0.36], 0.02, 0.017, fr, 12); // top tube
  T([0, 0.74, 0.37], [0, 0.9, 0.36], 0.022, 0.022, fd, 12);  // head tube
  for (const s of [-1, 1]) {
    T([s * 0.04, BB[1], BB[2]], [s * 0.065, RA[1], RA[2]], 0.012, 0.009, fr);    // chainstay
    T([s * 0.02, 0.8, -0.25], [s * 0.065, RA[1], RA[2]], 0.009, 0.006, fr);      // seatstay
    T([s * 0.045, 0.74, 0.37], [s * 0.05, FA[1], FA[2]], 0.014, 0.009, fd);      // fork blade
  }
  T([-0.045, 0.74, 0.37], [0.045, 0.74, 0.37], 0.015, 0.015, fd);                // fork crown
  T([-0.06, BB[1], BB[2]], [0.06, BB[1], BB[2]], 0.02, 0.02, 'alu', 12);         // bottom bracket shell

  const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const dtA = [0, 0.74, 0.37];
  T(lerp(BB, dtA, 0.3), lerp(BB, dtA, 0.72), 0.0255, 0.0225, 'stripe', 12);

  // seatpost, saddle, rails
  T([0, 0.86, -0.27], [0, 0.99, -0.305], 0.0135, 0.0135, fd);
  add(finish(xf(new THREE.SphereGeometry(1, 16, 8), [0, 0.99, -0.285], IDQ, [0.036, 0.02, 0.13]), 'saddle'));
  for (const s of [-1, 1]) T([s * 0.018, 0.975, -0.33], [s * 0.018, 0.975, -0.25], 0.0035, 0.0035, 'alu', 6);

  // stem and drop handlebar with tape; hoods/levers in the hand frames
  T([0, 0.9, 0.36], [0, 0.915, 0.41], 0.02, 0.018, fd, 10);
  T([0, 0.915, 0.41], [0, 0.915, 0.465], 0.016, 0.016, fd, 10);
  const barR = [[0, 0.915, 0.465], [0.08, 0.915, 0.466], [0.15, 0.912, 0.478], [0.183, 0.905, 0.5], [0.195, 0.893, 0.53],
    [0.2, 0.872, 0.558], [0.205, 0.835, 0.566], [0.205, 0.792, 0.547], [0.2, 0.768, 0.505], [0.198, 0.765, 0.445]];
  const mir = (p) => [-p[0], p[1], p[2]];
  const curve = (p) => new THREE.CatmullRomCurve3(p.map(V), false, 'centripetal');
  const barPts = [...barR.slice(1).map(mir).reverse(), ...barR];
  add(finish(new THREE.TubeGeometry(curve(barPts), 120, 0.0115, 8, false), fd));
  const tapeR = barR.slice(2);
  add(finish(new THREE.TubeGeometry(curve(tapeR), 50, 0.0135, 8, false), 'bartape'));
  add(finish(new THREE.TubeGeometry(curve(tapeR.map(mir)), 50, 0.0135, 8, false), 'bartape'));
  for (const k of [0, 1]) {
    const M = new THREE.Matrix4().compose(WRIST[k], GRIP_Q[k], ONE);
    const hood = [
      xf(new THREE.SphereGeometry(1, 16, 10), [0, -0.046, 0.056], IDQ, [0.017, 0.024, 0.062]),
      xf(new THREE.SphereGeometry(1, 12, 8), [0, -0.031, 0.104], IDQ, [0.015, 0.017, 0.02]),
      new THREE.TubeGeometry(curve([[0, -0.05, 0.112], [0, -0.09, 0.122], [0, -0.14, 0.112], [0, -0.18, 0.085]]), 16, 0.0065, 6, false),
    ];
    for (const g of hood) add(finish(g.applyMatrix4(M), fd));
  }

  // chainring with spider holes, chain run, bottle and cage on the down tube
  const holes = [[0, 0, 0.03]];
  for (let k = 0; k < 5; k++) { const t = (k * TAU) / 5 + 0.3; holes.push([Math.cos(t) * 0.068, Math.sin(t) * 0.068, 0.015]); }
  add(finish(gear(0.1, 46, 0.004, holes, -0.056, BB[1], BB[2]), 'alu'));
  for (const y of [1, -1]) T([-0.054, BB[1] + y * 0.1, BB[2]], [-0.066, RA[1] + y * 0.036, RA[2]], 0.0035, 0.0035, 'chain', 4);

  const bc = [0.06, 0.5, 0.2];
  const bd = new THREE.Vector3(0, 0.47, 0.46).normalize();
  const bcV = V(bc);
  T(bcV.clone().addScaledVector(bd, -0.11), bcV.clone().addScaledVector(bd, 0.11), 0.03, 0.028, 'bottle', 12);
  for (const o of [-0.05, 0.05]) {
    const q = new THREE.Quaternion().setFromUnitVectors(Z, bd);
    const ring = new THREE.TorusGeometry(0.038, 0.0028, 6, 18).applyQuaternion(q)
      .translate(bcV.x + bd.x * o, bcV.y + bd.y * o, bcV.z + bd.z * o);
    add(finish(ring, 'cage'));
  }
  return mergeGeometries(G);
}

// one wheel in its own frame (axle along x); spins as a single mesh with spokes
function wheelGeo(rear) {
  const G = [];
  const add = (g, col) => G.push(finish(g, col));
  add(new THREE.TorusGeometry(R_WHEEL - 0.0125, 0.0125, 10, 64).rotateY(Math.PI / 2), 'tyre');
  const rim = new THREE.TorusGeometry(R_WHEEL - 0.046, 0.021, 8, 64).scale(1, 1, 0.62).rotateY(Math.PI / 2);
  add(rim, 'rim');
  add(tubeGeo([-0.068, 0, 0], [0.068, 0, 0], 0.011, 0.011, 8), 'alu');
  for (const s of [-1, 1]) add(tubeGeo([s * 0.04, 0, 0], [s * 0.05, 0, 0], 0.02, 0.02, 10), 'alu');
  if (rear) add(gear(0.036, 11, 0.003, [[0, 0, 0.012]], -0.068, 0, 0), 'alu');
  const n = 36, rHub = 0.02, rRim = R_WHEEL - 0.06;
  for (let i = 0; i < n; i++) {
    const side = i & 1 ? 1 : -1;
    const a0 = (i / n) * TAU, a1 = a0 + side * 0.8 * (TAU / n);
    const p0 = [side * 0.035, rHub * Math.sin(a0), -rHub * Math.cos(a0)];
    const p1 = [side * 0.011, rRim * Math.sin(a1), -rRim * Math.cos(a1)];
    add(tubeGeo(p0, p1, 0.00095, 0.00095, 3), 'alu');
  }
  return mergeGeometries(G);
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
      int rbMat; float rbVent;
      float rbHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float rbSlot(vec2 p, vec2 c, vec2 h) { vec2 q = abs(p - c) - (h - h.x); return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - h.x; }`,
    fragment: {
      color_fragment: `$
        {
          rbMat = int(vMat + 0.5); rbVent = 0.0;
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
            float st = abs(abs(hq.x) - 0.0185) - 0.0022;
            float ws = fwidth(st) * 0.8 + 1e-4;
            float stripe = (1.0 - smoothstep(-ws, ws, st)) * smoothstep(-0.02, 0.0, hq.y);
            diffuseColor.rgb = mix(diffuseColor.rgb, ${hex3(K.jersey)}, stripe);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.013, 0.02), rbVent);
          }
        }`,
      roughnessmap_fragment: `float roughnessFactor = rbMat == 0 ? 0.5 : rbMat == 1 ? 0.8 : rbMat == 2 ? 0.52 : rbMat == 3 ? 0.92 : rbMat == 4 ? 0.7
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
        #if NUM_DIR_LIGHTS > 0
          if (rbMat == 0) {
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

  const bikeMat = patchMaterial(new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.4, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08,
  }), { key: 'riderBike' });

  // bind pose: symmetric legs (both at the crank-forward phase), no twist
  solvePose(0, 0, 0, { legPhase: Math.PI / 2 });
  for (let b = 0; b < NB; b++) Bm[b].copy(W[b]);

  // static bike: one mesh; wheels: one mesh each
  const bike = new THREE.Group(); lean.add(bike);
  const bikeMesh = new THREE.Mesh(bikeGeo(), bikeMat); bikeMesh.castShadow = true; bikeMesh.receiveShadow = true; bike.add(bikeMesh);
  const wR = new THREE.Group(), wF = new THREE.Group();
  wR.position.set(...RA); wF.position.set(...FA);
  for (const [w, rear] of [[wR, true], [wF, false]]) {
    const m = new THREE.Mesh(wheelGeo(rear), bikeMat); m.castShadow = true; m.receiveShadow = true; w.add(m); bike.add(w);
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
  return { root, update, body: bodyMesh, stats: bodyGeo.userData, _nm: NMORPH };
}
