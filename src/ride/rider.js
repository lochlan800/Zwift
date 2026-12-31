import * as THREE from 'three';
import RIG from './rig.json';
import { MUSCLES } from './figure.js';
import { R_WHEEL, RA, FA, SEAT_UP, bikeGeo, wheelGeo, veilGeo, bikeMaterial } from './bike.js';
import { Legs, footAngle, restingFoot, kneeOut, toeOut } from './pedalling.js';

// The rider on the bike. Local frame: +z forward, +y up, +x = rider's left.
// Draw calls for the rider: bike (1), wheels (4), body (1). The bike is in bike.js. The body with its clothes, helmet, shoes, pedals and
// cranks is one GPU-skinned mesh (figure.js, rider.bin) driven by a small skeleton (spine, upper back, head,
// arms, legs, shoes, cranks, pedals) with muscle-flex morph targets. Nothing is allocated per frame.

const CRANK = RIG.crank, BB = RIG.bb;
const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), X = new THREE.Vector3(1, 0, 0), ONE = new THREE.Vector3(1, 1, 1);

// ---------------------------------------------------------------- rider skeleton
// joints, lengths and the riding position are in rig.json: the body builder (tools/rider) shapes the body in exactly this position

// bone indices (lean frame); arm/leg entries are [right, left] i.e. [s<0, s>0]
const B = { SPINE: 0, CHEST: 1, HEAD: 2, UA: [3, 4], FA: [5, 6], HAND: [7, 8], TH: [9, 10], SH: [11, 12], SHOE: [13, 14], PEDAL: [15, 16], CRANK: [17, 18] };
// (SEAT_UP: the body was built sitting a centimetre lower. With the saddle this much higher the knee is bent 27 degrees at the bottom of the turn and 108 at the top, as a rider is fitted to a bike)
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
// drive 0..1 how much they are pushing, beat = size of the bob of the shoulders, hill 0..1, low: how much further than you a racer leans forward (radians)
const MOVE = { drive: 0, beat: 0, hill: 0, low: 0 };

// pose all bones. crankA: crank angle (0 = right pedal at the top); how they move comes from MOVE.
// legPhase (bind only): force both legs to this phase so the rest pose is symmetric.
function solvePose(crankA, opt) {
  const bind = !!opt, { drive, beat, hill } = MOVE;
  // the hips stay quite still on the saddle, whatever the legs do and however steep the hill (asked for: no rocking, no standing up)
  _sp.fromArray(RIG.hip); if (!bind) _sp.y += SEAT_UP; W[B.SPINE].compose(_sp, _sq.setFromAxisAngle(X, RIG.phi + (bind ? 0 : MOVE.low)), ONE);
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

/** The same pedalling for everybody else on the course (fieldview.js), worked out once: `n` places of the pedals, one row each, and in it every bone as three rows of
 *  four numbers that take a point of the resting body to where it is then. out: room for n * BONES * 12 numbers from `from` on.
 *  -> { neck: where the neck is, for heads that turn; shoulder, arm: the left shoulder at rest and the way the upper arm goes from it, for the ends of sleeves } */
export const BONES = NB, BONE = B;
export function bakePose(n, low, out, from = 0) {
  const was = { ...MOVE }, look = [HEAD_YAW, HEAD_NOD, HEAD_ROLL], rest = new Array(NB), neck = new THREE.Vector3(), m = new THREE.Matrix4();
  solvePose(0, { legPhase: Math.PI / 2 }); for (let b = 0; b < NB; b++) rest[b] = W[b].clone().invert(); const u = [...W[B.UA[1]].elements], shoulder = [u[12], u[13], u[14]], arm = [u[4], u[5], u[6]];
  Object.assign(MOVE, { drive: 1, beat: 0.8, hill: 0.2, low }); HEAD_YAW = HEAD_NOD = HEAD_ROLL = 0;
  for (let i = 0, o = from; i < n; i++) {
    solvePose(i / n * TAU); for (let b = 0; b < NB; b++) { const e = m.multiplyMatrices(W[b], rest[b]).elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[o++] = e[c * 4 + r]; }
    neck.x += W[B.HEAD].elements[12] / n; neck.y += W[B.HEAD].elements[13] / n; neck.z += W[B.HEAD].elements[14] / n;
  }
  Object.assign(MOVE, was); [HEAD_YAW, HEAD_NOD, HEAD_ROLL] = look; return { neck, shoulder, arm };
}

// ---------------------------------------------------------------- shade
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
