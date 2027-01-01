import * as THREE from 'three';
import { Flight } from './flight.js';
import { Sight } from './sight.js';
import { Drone } from './drone.js';
import { turnBy } from './route.js';
import { roundly } from './turn.js';

// Camera rig. The default close chase camera is spring-damped, looks ahead along the route and never clips into
// terrain or buildings. Further shots (close-up, side dolly, front, first person, drone, trackside TV and the slow
// cinematic flight, flight.js) share one eased transition: the previous view is frozen relative to the rider and blended into the new one.
export const CAM_MODES = [   // menu order; ids are stable (0 chase, 1 drone are used by test scripts)
  { id: 0, name: 'Chase', icon: 'chase' }, { id: 2, name: 'Close-up', icon: 'close' }, { id: 3, name: 'Side', icon: 'side' },
  { id: 4, name: 'Front', icon: 'front' }, { id: 5, name: 'First person', icon: 'fpv' }, { id: 1, name: 'Drone', icon: 'drone' },
  { id: 6, name: 'Trackside', icon: 'track' }, { id: 7, name: 'Cinematic', icon: 'cine' },
];
const SH = { CHASE: 0, DRONE: 1, CLOSE: 2, SIDE: 3, FRONT: 4, FPV: 5, TRACK: 6, FLY: 7 };   // shot ids
const FOV_S = { 0: 1, 1: 1, 2: 0.95, 3: 0.72, 4: 0.66, 5: 1.22, 6: 0.6, 7: 0.9 };
const GCLEAR = { 0: 1.1, 1: 1.1, 2: 0.55, 3: 0.7, 4: 0.55, 5: 0, 6: 1.1, 7: 0.4 };
// the lens of each shot: blur far behind the rider and close in front (share of the picture's height), shutter (seconds). What you ride by is sharp from edge to edge; only the
// shots of a film camera beside the road have a softer distance
const LENS = { 0: [0, 0, 0], 1: [0, 0, 0], 2: [0.0030, 0, 0], 3: [0.0046, 0, 0.0016], 4: [0.0040, 0, 0.0014], 5: [0, 0, 0], 6: [0.0036, 0, 0.0016], 7: [0.0032, 0, 0.0012] };
const CARRY = { 2: 1, 3: 1, 4: 1 };   // shots that travel with the rider
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);

export class ChaseCamera {
  constructor(camera, hf, buildingIndex, route) {
    this.cam = camera; this.hf = hf; this.bi = buildingIndex; this.route = route;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.look = new THREE.Vector3(); this.lookVel = new THREE.Vector3();
    this.desired = new THREE.Vector3(); this.target = new THREE.Vector3();
    this.tmp = new THREE.Vector3(); this.tmp2 = new THREE.Vector3(); this.fwd = new THREE.Vector3();
    this.rLine = new THREE.Vector3(); this.rOffX = 0; this.rOffZ = 0;
    this.dist = 3.4; this.height = 1.6; this.curDist = 3.4;   // close, low chase so the rider is big on screen
    this.initialized = false;
    this.orbit = 0;
    // drone mode
    this.mode = 0; this.blend = 0; // 0 = chase, 1 = drone
    this.dPos = new THREE.Vector3(); this.dVel = new THREE.Vector3();
    this.dLook = new THREE.Vector3(); this.dLookVel = new THREE.Vector3();
    this.cPos = new THREE.Vector3(); this.cLook = new THREE.Vector3();
    this.dDesired = new THREE.Vector3(); this.dTarget = new THREE.Vector3();
    this.drone = null; this.dK = 2; this.dT = -9;   // the drone's flight (drone.js), its height, and when it last flew
    // multi-shot rig
    this.shot = 0; this.prevShot = 0; this.blendT = 1; this.blendDur = 1.3; this.lift = 0; this.fresh = true; this.shotT = 0;
    this.sPos = new THREE.Vector3(); this.sVel = new THREE.Vector3(); this.sLook = new THREE.Vector3(); this.sLookVel = new THREE.Vector3();
    this.sDes = new THREE.Vector3(); this.sTar = new THREE.Vector3(); this.oLook = new THREE.Vector3();
    this.fOff = new THREE.Vector3(); this.fLookOff = new THREE.Vector3(); this.fFov = 1;
    this.cp = new THREE.Vector3(); this.cl = new THREE.Vector3();
    this.lens = { coc: 0, near: 0, shutter: 0 };
    this.baseFov = camera.fov; this.fovLive = 1; this.fovT = 1; this.fovOut = 1; this.gc = 1.1; this.near = camera.near;
    this.sg = 1; this.sgT = 0; this.sd = 3.5; this.ang = 0; this.bobPh = 0; this.clk = 0;
    this.bend = null; this.snap = this.swing = this.hold = false; this.holdT = 0; this.hP = new THREE.Vector3(); this.hL = new THREE.Vector3();   // turning round, see turnRound()
    this.spot = new THREE.Vector3(); this.spotN = 0; this.spotGo = 0; this.spotStay = 28; this.spotTick = 0; this.hidden = 0; this.unseen = false; this.sight = null;
    this.pending = -1; this.fade = 0; this.noPick = false; this.dR = new THREE.Vector3(); this.lean = 0; this.climbs = null; this.track = null; this.cars = null; this.fly = null; this.rush = 1; this.rough = 0; this.jolt = 0; this.vista = null; this.calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; this.cut = 0;   // track: where the side camera drives (sidetrack.js); cut: 1 while things between it and the rider are taken away
  }
  get high() { return this.mode === 1; }
  setMode(m) {
    if (m === this.mode && this.initialized) return;
    const old = this.mode; this.mode = m;
    if (!this.initialized) { this.shot = m; this.fresh = true; return; }
    // spot-planted trackside shots are far from the rider: dip to black through the cut instead of flying there
    if (m === SH.TRACK || this.shot === SH.TRACK) { this.pending = m; this.fade = Math.max(this.fade, 0.001); return; }
    this._begin(m, m === SH.FLY ? 3.2 : 1.3);
  }
  // The rider swings round in the road to ride back (t: turn.js). A camera close behind or before them comes round with them, one beside them stays on that side of the
  // road, one on its tripod films it. One in the air, or for someone who asks their device for little movement, keeps its place and watches; then the picture is cut to the new view
  turnRound(t) {
    const sh = this.shot; this.bend = t; this.drone = null; this.dT = -9; if (this.track) this.track.n = 0; if (!this.initialized) return; this.snap = true;
    if (sh === SH.TRACK) this.spotGo = Math.min(this.spotGo, 0);
    else if (sh === SH.DRONE || sh === SH.FLY || (this.calm && sh !== SH.FPV)) { this.hold = true; this.holdT = 0; this.hP.copy(this.cam.position); this.hL.copy(this.oLook); }
    else if (sh === SH.SIDE) {   // (if the other side has a lot more room for the way back, it goes round to there now, not over the rider in a moment)
      const here = -this.sg; let side = here; if (this.track) { this.track.start(t.s1, this.sd, here); side = this.track.at(t.s1 + 12).side; } this.sg = side; this.noPick = true; this._begin(sh, side === here ? 2.4 : 4, 0);
      if (side !== here) { this.swing = true; this.swingR = Math.hypot(this.fOff.x, this.fOff.z); }
    }
    else if (sh !== SH.FPV) { this._begin(sh, 4, 0.5); this.swing = true; this.swingR = Math.hypot(this.fOff.x, this.fOff.z); }
  }
  // from one place round the rider to another: about them, the way they come round themselves, not through them; nearer where a house stands in the way
  _round(out, look, rp, to, tl, e, dt) {
    const a = this.fOff, bx = to.x - rp.x, bz = to.z - rp.z, a0 = Math.atan2(a.x, a.z), r0 = Math.hypot(a.x, a.z), r1 = Math.hypot(bx, bz); let d = turnBy(Math.atan2(bx, bz) - a0); if (d > 1) d -= 2 * Math.PI;
    const b = a0 + d * e, r = r0 + (r1 - r0) * e, dx = Math.sin(b), dz = Math.cos(b), y = a.y + (to.y - rp.y - a.y) * e, free = this._clipDir(rp, dx, dz, r, 0.9, y, 1.2);
    this.swingR += (free - this.swingR) * (1 - Math.exp(-dt * (free < this.swingR ? 9 : 2.5))); const q = e > 0.98 ? this.swingR + (r - this.swingR) * (e - 0.98) / 0.02 : this.swingR; out.set(rp.x + dx * q, rp.y + y, rp.z + dz * q);
    // the look goes round at the same pace: the rider keeps their place in the picture
    const f = this.fLookOff, ux = f.x - a.x, uz = f.z - a.z, vx = tl.x - to.x, vz = tl.z - to.z, y0 = Math.atan2(ux, uz), D = Math.hypot(ux, uz) + (Math.hypot(vx, vz) - Math.hypot(ux, uz)) * e; let w = turnBy(Math.atan2(vx, vz) - y0); if (w > 1) w -= 2 * Math.PI;
    look.set(out.x + Math.sin(y0 + w * e) * D, rp.y + f.y + (tl.y - rp.y - f.y) * e, out.z + Math.cos(y0 + w * e) * D);
  }
  _begin(shot, dur, lift) {
    this.swing = this.hold = false;
    if (!this.initialized) { this.shot = shot; this.prevShot = shot; this.fresh = true; this.blendT = 1; return; }
    if (dur > 0) {
      this.fOff.subVectors(this.cam.position, this.prevRider); this.fLookOff.subVectors(this.oLook, this.prevRider); this.fFov = this.fovOut;
      this.blendT = 0; this.blendDur = dur;
    } else this.blendT = 1;
    this.lift = lift !== undefined ? lift : ((shot === SH.DRONE || this.shot === SH.DRONE) ? 25 : 0);
    this.prevShot = this.shot; this.shot = shot; this.fresh = true; this.shotT = 0;
  }
  _spring(p, v, target, omega, dt) {
    // critically damped spring (semi-implicit)
    const k = omega * omega, c = 2 * omega;
    this.tmp2.subVectors(target, p).multiplyScalar(k).addScaledVector(v, -c);
    v.addScaledVector(this.tmp2, dt);
    p.addScaledVector(v, dt);
  }
  /** a calm moment, at the top of a climb: the camera behind the rider rises (up), falls back (back) and turns a little towards what there is to see (turn: radians, + to the left; dip: metres it looks further down), and comes back again after secs */
  lookOut({ secs = 8.5, up = 3.0, back = 4.5, turn = 0, dip = 0.6 } = {}) { if (!this.calm) this.vista = { t: 0, secs, up, back, turn, dip }; }
  // clearance limit for camera at distance d behind rider along back vector
  _clipDistance(rider, back, maxD) {
    const bi = this.bi;
    let d = maxD;
    for (let t = 1.0; t <= maxD; t += 0.5) {
      const x = rider.x + back.x * t, z = rider.z + back.z * t, y = rider.y + 1.4 + (this.height - 1.4) * (t / maxD);
      const b = bi.find(x, z);
      if (b && y < b.b + b.h + 0.6) { d = Math.max(2.4, t - 0.8); break; }
    }
    return d;
  }
  update(dt, riderPos, s, speed) {
    const route = this.route;
    this.lastS = s; this.clk += dt;
    if (this.initialized && this.prevRider && this.prevRider.distanceToSquared(riderPos) > 400) this.initialized = false;   // (a picture that took seconds: start behind the rider again, rather than fly after them)
    if (this.initialized) {
      // fade-through-black cuts (before this frame's rider delta so snapshots stay consistent)
      if (this.pending >= 0) {
        this.fade += dt / 0.2;
        if (this.fade >= 1) { this.fade = 1; const m = this.pending; this.pending = -1; this._begin(m, 0, 0); }
      } else if (this.fade > 0) this.fade = Math.max(0, this.fade - dt / 0.45);
      if (this.shot === SH.SIDE && this.pending < 0 && (this.track ? this.shotT > 2.5 && this.track.at(s + speed * 0.5).side !== this.sg : this._pickSide(riderPos, 4, false))) { if (this.track) this.sg = -this.sg; this.noPick = true; this._begin(SH.SIDE, 2.2, 3.5); }   // other side has room: glide over the rider
    }
    // forward direction from route (smoothed over a few metres)
    route.at(s + 4, this.tmp); route.at(s - 4, this.tmp2);
    this.fwd.subVectors(this.tmp, this.tmp2); this.fwd.y = 0; this.fwd.normalize();
    // camera sits behind along the route path (follows the road around corners)
    this.dist = this.cam.aspect < 1 ? 3.0 : 3.4;   // portrait phones sit a little closer
    // back vector from the route line itself (route(s - d) - route(s)), not from the rider: when the rider swings out to
    // pass a car the camera then moves across with them, staying straight behind, instead of aiming back at the normal
    // riding line from a diagonal (which put the rider off the side of a portrait phone screen)
    route.at(s, this.rLine);
    this.rOffX = riderPos.x - this.rLine.x; this.rOffZ = riderPos.z - this.rLine.z;
    route.before(s, this.dist, this.desired);
    const back = this.tmp.subVectors(this.desired, this.rLine); back.y = 0;
    const bl = back.length() || 1; back.multiplyScalar(1 / bl);
    const maxD = this.dist + Math.min(0.55, speed * 0.04);
    const clip = this._clipDistance(riderPos, back, maxD);
    this.curDist += (clip - this.curDist) * Math.min(1, dt * (clip < this.curDist ? 8 : 1.5));
    // tight turns: raise and pull back a little, and keep the look target closer to the rider
    route.at(s + 18, this.tmp2); const ax = this.tmp2.x - riderPos.x, az = this.tmp2.z - riderPos.z;
    const turnA = Math.acos(Math.max(-1, Math.min(1, (ax * this.fwd.x + az * this.fwd.z) / (Math.hypot(ax, az) || 1))));
    const tk = Math.min(1, Math.max(0, (turnA - 0.25) / 0.8));
    this.turn = (this.turn || 0) + (tk - (this.turn || 0)) * Math.min(1, dt * 1.2);
    const lift = this.turn * 1.6;
    this.desired.set(riderPos.x + back.x * (this.curDist + this.turn * 1.5), riderPos.y + this.height + lift, riderPos.z + back.z * (this.curDist + this.turn * 1.5));
    // look-ahead target
    route.at(s + 10 + speed * 0.4, this.target);
    this.target.x += this.rOffX; this.target.z += this.rOffZ;   // look ahead along the rider's own line
    this.target.y = this.target.y * 0.35 + (riderPos.y + 1.1) * 0.65;
    this.target.lerp(this.tmp2.copy(riderPos).setY(riderPos.y + 1.2), 0.6 + 0.3 * (this.turn || 0));
    // drone: over the ride behind the rider, looking ahead of them (drone.js: as high as the view needs it)
    const flies = this.shot === SH.DRONE || (this.prevShot === SH.DRONE && this.blendT < 1) || (!this.initialized && this.mode === SH.DRONE); if (flies && !this.hold) {
      if (!this.drone || this.drone.track !== this.track) this.drone = new Drone({ route, hf: this.hf, bi: this.bi, track: this.track }); const k = this.drone.plan(s, speed), first = !this.initialized || !(this.clk - this.dT < 0.5); this.dK = first ? k : this.dK + (k - this.dK) * (1 - Math.exp(-dt * 1.5));
      const back = Drone.back(this.dK), was = this.dWas || (this.dWas = new THREE.Vector3()); was.copy(this.dDesired); route.at(route.closed ? route.advance(s, -back) : Math.max(0, s - back), this.dDesired); this.dDesired.y = Math.max(riderPos.y + Drone.up(this.dK), this.hf.sample(this.dDesired.x, this.dDesired.z) + 3);
      route.at(route.closed ? route.advance(s, 45) : Math.min(route.length - 1, s + 45), this.dTarget); this.dTarget.lerp(riderPos, 0.85); if (first || was.distanceToSquared(this.dDesired) > 900) { this.dPos.copy(this.dDesired); this.dLook.copy(this.dTarget); this.dVel.set(0, 0, 0); this.dLookVel.set(0, 0, 0); } else this.dPos.add(was.subVectors(this.dDesired, was));   // it flies along the ride, not straight after the rider: no short cuts through the trees inside a bend
    }
    if (!this.initialized) {
      this.pos.copy(this.desired); this.look.copy(this.target); this.vel.set(0, 0, 0); this.lookVel.set(0, 0, 0);
      this.initialized = true; this.fresh = true; this.blendT = 1; this.pending = -1; this.fade = 0;
      this.shot = this.mode; this.shotT = 0;
      this.prevRider = this.prevRider || new THREE.Vector3(); this.prevRider.copy(riderPos); this.fovLive = FOV_S[this.shot]; this.fovOut = this.fovLive;
    }
    // carry the camera along with the rider first, so the spring only smooths turns and bumps and the
    // camera doesn't trail further back the faster you ride
    if (this.prevRider && dt > 0) {
      this.tmp2.subVectors(riderPos, this.prevRider); this.dR.copy(this.tmp2);
      if (this.tmp2.lengthSq() < 400) { this.pos.add(this.tmp2); this.look.add(this.tmp2); if (flies) this.dLook.add(this.tmp2); }
    } else this.dR.set(0, 0, 0);
    (this.prevRider || (this.prevRider = new THREE.Vector3())).copy(riderPos);
    if (this.snap) { this.snap = false; this.pos.copy(this.desired); this.vel.set(0, 0, 0); this.look.copy(this.target); this.lookVel.set(0, 0, 0); }
    this._spring(this.pos, this.vel, this.desired, 3.2, dt);
    this._spring(this.look, this.lookVel, this.target, 4.5 - 1.8 * (this.turn || 0), dt);
    if (flies && !this.hold) { this._spring(this.dPos, this.dVel, this.dDesired, 2.2, dt); this._spring(this.dLook, this.dLookVel, this.dTarget, 2.0, dt); this.dT = this.clk; }
    this._ground(this.pos);
    // ---- generic shots + blend
    this.shotT += dt;
    const sh = this.shot;
    let lp = this.pos, ll = this.look;
    if (this.hold) {
      this.hL.lerp(_a.set(riderPos.x, riderPos.y + 1, riderPos.z), 1 - Math.exp(-dt * 2.2)); lp = this.hP; ll = this.hL;
      if (!(this.bend.phase === 2) && (this.holdT += dt) > 0.6 && this.pending < 0) { this.pending = sh; this.fade = Math.max(this.fade, 0.001); }
    } else if (sh === SH.DRONE) { lp = this.dPos; ll = this.dLook; }
    else if (sh === SH.FLY) {
      const F = this.fly || (this.fly = new Flight({ route, hf: this.hf, bi: this.bi, track: this.track, cars: this.cars, calm: this.calm })); if (this.fresh) F.on = false;
      F.update(dt, riderPos, s, speed, this.cam.aspect); lp = F.pos; ll = F.look; this.fovT = F.fov / this.baseFov; if (F.tired && this.pending < 0) { this.pending = SH.FLY; this.fade = Math.max(this.fade, 0.001); }
    } else if (sh !== SH.CHASE) { this._shot(sh, dt, riderPos, s, speed); lp = this.sPos; ll = this.sLook; }
    if (sh !== SH.TRACK && sh !== SH.SIDE && sh !== SH.FLY && !this.hold) this.fovT = FOV_S[sh];
    const cutT = sh === SH.SIDE ? 1 : sh === SH.FLY && this.fly ? smoother(Math.min(1, Math.max(0, (this.fly.across - 0.6) / 0.25))) : 0; this.cut += (cutT - this.cut) * (this.fresh && this.blendT >= 1 ? 1 : 1 - Math.exp(-dt * 3.5));
    if (this.fresh) this.fovLive = this.fovT;
    this.fovLive += (this.fovT - this.fovLive) * (1 - Math.exp(-dt * (sh === SH.SIDE || sh === SH.FLY ? 9 : 3)));
    // speed: the faster, the wider the view (the camera behind the rider moves in as it widens, so the rider stays as big as ever); a slow
    // climb draws the view in a little
    const fast = Math.min(1, Math.max(0, (speed - 3) / 13)), fs = fast * fast * (3 - 2 * fast), wide = sh === SH.CHASE ? 0.97 + 0.18 * fs : sh === SH.FPV ? 0.98 + 0.10 * fs : 1;
    this.rush += (wide - this.rush) * (this.fresh && this.blendT >= 1 ? 1 : 1 - Math.exp(-dt * 1.3));
    { const L = LENS[sh] || LENS[0], l = this.lens, e = this.fresh && this.blendT >= 1 ? 1 : 1 - Math.exp(-dt * 2.6); l.coc += (L[0] - l.coc) * e; l.near += (L[1] - l.near) * e; l.shutter += (L[2] - l.shutter) * e; }
    this.fresh = false;
    this.gc += (GCLEAR[sh] - this.gc) * (1 - Math.exp(-dt * 4));
    const cp = this.cp, cl = this.cl;
    if (this.blendT < 1) {
      this.blendT = Math.min(1, this.blendT + dt / this.blendDur);
      const e = this.swing ? roundly(this.blendT) : smoother(this.blendT);
      if (this.swing) this._round(cp, cl, riderPos, lp, ll, e, dt); else { cp.copy(riderPos).add(this.fOff).lerp(lp, e); cl.copy(riderPos).add(this.fLookOff).lerp(ll, e); }
      cp.y += Math.sin(e * Math.PI) * this.lift;
      this.fovOut = this.fFov + (this.fovLive - this.fFov) * e;
    } else { cp.copy(lp); cl.copy(ll); this.fovOut = this.fovLive; }
    if (this.vista) {
      const V = this.vista; V.t += dt; if (V.t >= V.secs) this.vista = null; else if (sh === SH.CHASE || sh === SH.CLOSE) {
        const k = smoother(Math.max(0, Math.min(1, V.t / 2.8, (V.secs - V.t) / 3.0))), dx = riderPos.x - cp.x, dz = riderPos.z - cp.z, r = Math.hypot(dx, dz) + V.back * k, yaw = Math.atan2(dx, dz) + V.turn * 0.72 * k, lx = cl.x - cp.x, lz = cl.z - cp.z, far = Math.hypot(lx, lz), y2 = Math.atan2(lx, lz) + V.turn * k, ly = cl.y - cp.y;
        cp.set(riderPos.x - Math.sin(yaw) * r, cp.y + V.up * k, riderPos.z - Math.cos(yaw) * r); cl.set(cp.x + Math.sin(y2) * (far + V.back * k), cp.y + ly - (V.up * 0.72 + V.dip) * k, cp.z + Math.cos(y2) * (far + V.back * k)); this.fovOut *= 1 + 0.10 * k;
      }
    }
    let roll = 0;
    // rough ground shakes the camera that rides along, a centimetre at most (not for people who ask their device for less movement)
    { const want = this.calm || !(sh === SH.CHASE || sh === SH.FPV || sh === SH.CLOSE) ? 0 : this.rough * Math.min(1, Math.max(0, (speed - 2) / 10)); this.jolt += (want - this.jolt) * (1 - Math.exp(-dt * 4)); }
    if (this.jolt > 0.01) {
      const t = this.clk, k = this.jolt, n1 = Math.sin(t * 37) * 0.45 + Math.sin(t * 59 + 1.3) * 0.30 + Math.sin(t * 21 + 0.4) * 0.45, n2 = Math.sin(t * 31 + 2.1) * 0.5 + Math.sin(t * 47 + 0.6) * 0.35 + Math.sin(t * 17) * 0.4, g = 0.55 + 0.45 * Math.sin(t * 1.7 + Math.sin(t * 0.61) * 2);   // g: it comes and goes
      cp.y += 0.0085 * k * g * n1; cl.y += 0.0085 * k * g * (n1 - 1.4 * n2); roll += 0.0017 * k * g * n2;
    }
    // chase: never let the rider slide out of frame (fast corners, swinging out round cars, narrow portrait screens).
    // If the rider sits more than ~60% of the way to the screen edge, swing the look direction toward them just enough.
    if (sh === SH.CHASE && (this.blendT >= 1 || this.swing) && !this.hold) {
      const lx = cl.x - cp.x, lz = cl.z - cp.z, rx = riderPos.x - cp.x, rz = riderPos.z - cp.z;
      const a = Math.atan2(lx * rz - lz * rx, lx * rx + lz * rz);          // signed angle look -> rider (about y)
      const halfH = Math.atan(Math.tan((this.cam.fov * Math.PI / 180) * 0.5) * this.cam.aspect);
      const lim = halfH * 0.6;
      if (Math.abs(a) > lim) {
        const r = a - Math.sign(a) * lim, c = Math.cos(r), s2 = Math.sin(r);
        // rotate (lx,lz) by r in the same sense as the cross-product sign above
        cl.x = cp.x + lx * c - lz * s2; cl.z = cp.z + lx * s2 + lz * c;
      }
    }
    if (!(sh === SH.FPV && this.blendT >= 1)) this._ground(cp, this.gc);
    if (this.hall) this.hall(cp, riderPos);   // (a made-up world with a road that has walls and a roof: the camera stays inside)
    this.oLook.copy(cl);
    const cam = this.cam;
    cam.position.copy(cp); cam.lookAt(cl);
    if (roll) cam.rotateZ(roll);
    const fov = Math.min(100, this.baseFov * this.fovOut * this.rush);
    const nearT = (sh === SH.FPV || (this.blendT < 1 && this.prevShot === SH.FPV)) ? 0.12 : 0.35;
    if (Math.abs(fov - cam.fov) > 0.01 || nearT !== this.near) { cam.fov = fov; cam.near = this.near = nearT; cam.updateProjectionMatrix(); }
  }
  // horizontal clearance along (dx,dz) from the rider at a camera height h0..h1 above it
  _clipDir(rp, dx, dz, maxD, h0, h1, minD) {
    const bi = this.bi, hf = this.hf;
    for (let t = 0.75; t <= maxD; t += 0.5) {
      const x = rp.x + dx * t, z = rp.z + dz * t, y = rp.y + h0 + (h1 - h0) * (t / maxD);
      const b = bi.find(x, z);
      if ((b && y < b.b + b.h + 0.6) || (t > 1.2 && y < hf.sample(x, z) + 0.15)) return Math.max(minD, t - 0.8);
    }
    return maxD;
  }
  // the climb festival (spectator crowds behind barriers on both verges) around route distance s
  _crowd(s) {
    const c = this.climbs, r = this.route; if (!c) return false;
    s = r.there ? r.there.wrapS(r.own(s)) : r.wrapS(s);
    for (let i = 0; i < c.length; i++) if (c[i].sz !== undefined && s >= c[i].sz - 15 && s <= c[i].s1 + 45) return true;
    return false;
  }
  // side of the road with room for a camera at lateral distance 'need' (+1 right of the rider, -1 left); keeps the current side if fine
  _pickSide(rp, need, force) {
    const rx = -this.fwd.z, rz = this.fwd.x;
    if (this._crowd(this.lastS)) { this.sg = 1; return false; }
    const cR = this._clipDir(rp, rx, rz, need, 1, 1, 0.8), cL = this._clipDir(rp, -rx, -rz, need, 1, 1, 0.8);
    const cur = this.sg > 0 ? cR : cL, oth = this.sg > 0 ? cL : cR;
    if (force) { this.sg = cR >= need - 0.3 ? 1 : (cL > cR ? -1 : 1); return true; }
    if (cur < need * 0.65 && oth > cur + 1.2 && this.shotT - this.sgT > 3) { this.sg = -this.sg; this.sgT = this.shotT; return true; }
    return false;
  }
  // where the trackside camera is set down next: beside the ride a little further on, wherever the rider can be seen best coming, passing and going
  _pickSpot(rp, s) {
    const route = this.route, n = this.spotN++, Ds = [46, 56, 40, 66, 34, 25], GOOD = 0.93, stay = 26 + (n % 3) * 4; if (!this.sight || this.sight.track !== this.track) this.sight = new Sight({ hf: this.hf, bi: this.bi, track: this.track });
    const S = this.sight, T = this.track, on = (x, v) => { route.at(x, v); if (T && T.offset) { const h = route.heading(x), o = T.offset(v.x, v.z); v.x += Math.cos(h) * o; v.z -= Math.sin(h) * o; } return v; };   // (the rider keeps a little left of the line)
    route.at(s + 50, _a); S.gather(_a.x - 90, _a.z - 90, _a.x + 90, _a.z + 90); let bx = 0, by = 0, bz = 0, best = -1, go = 0;
    for (let i = 0; i < Ds.length && best < GOOD; i++) for (let k = 0; k < 2 && best < GOOD; k++) {
      const D = Ds[i], sg = ((n + k) & 1) ? 1 : -1; if (!route.closed && s + D > route.length - 1) continue; route.at(s + D, _a); route.at(s + D + 3, _b); route.at(s + D - 3, _c);
      let tx = _b.x - _c.x, tz = _b.z - _c.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl; const y0 = _a.y, X = _a.x, Z = _a.z, crowd = this._crowd(s + D);
      for (const [off, h] of crowd ? [[7.2, 5.2]] : [[5.6 + (n % 3) * 0.9, 1.2 + ((n >> 1) % 3) * 0.7], [4.2, 1.5], [6.4, 4.6]]) {   // over the crowd's heads; from the grass; nearer; from up on a crane
        const x = X - tz * sg * off, z = Z + tx * sg * off, y = Math.max(this.hf.sample(x, z) + h, y0 + 0.8); if (!S.free(x, y, z)) continue;
        let see = 0, all = 0; for (let q = 4 - D; q <= stay; q += 3) { const w = q > -20 && q < 16 ? 2 : 1; all += w; on(s + D + q, _b); if (S.clear(x, y, z, _b.x, _b.y + 1, _b.z)) see += w; }
        const sc = see / all - i * 0.02 - (h > 4 && !crowd ? 0.05 : 0); if (sc > best) { best = sc; bx = x; by = y; bz = z; go = D; } if (sc >= GOOD) break;
      }
    }
    if (best < 0.3) { route.at(s + 46, _a); bx = _a.x; by = _a.y + 4.4; bz = _a.z; go = 46; }   // no room on either side: over the road
    this.spot.set(bx, by, bz); this.spotSees = best; this.spotGo = go; this.spotStay = stay; this.hidden = 0;
  }
  // the trackside camera is done with this place: the rider is well past it (by the way ridden: round a bend they can be gone and still be near), or went out of sight
  _spotDone(dt, rp) {
    this.spotGo -= Math.min(200, this.dR.length()); if (this.spotGo < -this.spotStay || this.spot.distanceTo(rp) > 120) return true;
    if ((this.spotTick = (this.spotTick + 1) % 5 || 0) === 0) this.unseen = !this.sight.clear(this.spot.x, this.spot.y, this.spot.z, rp.x, rp.y + 1, rp.z);
    this.hidden = this.unseen ? this.hidden + dt : 0; return this.hidden > (this.spotGo < 0 ? 0.45 : 3.5);
  }
  _shot(sh, dt, rp, s, speed) {
    const route = this.route, fwd = this.fwd, rx = -fwd.z, rz = fwd.x, des = this.sDes, tar = this.sTar;
    const fr = this.fresh;
    let om = 4, lom = 6, rigid = false;
    const turned = this.noPick; if (fr) { this.ang = 0.25; if (this.noPick) { this.noPick = false; this.sgT = 0; } else if (this.sgT = -9, sh === SH.SIDE || sh === SH.CLOSE) this._pickSide(rp, sh === SH.SIDE ? 4 : 2.5, true); }
    switch (sh) {
      case SH.SIDE: {
        // a long lens from a camera car: always about the same size of rider in the picture, however far away the car has to be, and a
        // slow drift forwards and back
        const T = this.track, t = T && T.at(s + speed * 0.5, fr && !turned); if (fr && T && !turned) this.sg = t.side;
        const c = T ? t.d : this._clipDir(rp, rx * this.sg, rz * this.sg, 4.2, 1, 1, 2.0), a = 0.15 + 0.75 * Math.sin(this.clk * 0.16 + 0.6), wide = this.cam.aspect > 1;
        this.sd += (c - this.sd) * Math.min(1, dt * (c < this.sd ? 3.5 : 1.6)); if (fr) this.sd = c;
        const tall = Math.max(2.72 * Math.pow(this.sd / 8.5, 0.12), 2.05 / this.cam.aspect), mid = wide ? tall * 0.5 - 0.27 : 1.02;
        des.set(rp.x + rx * this.sg * this.sd + fwd.x * a, rp.y + 1.05, rp.z + rz * this.sg * this.sd + fwd.z * a);
        tar.set(rp.x + fwd.x * 0.32, rp.y + mid, rp.z + fwd.z * 0.32);
        const D = fr ? this.sd : Math.max(1.5, Math.abs((this.sPos.x - rp.x) * rx + (this.sPos.z - rp.z) * rz)); this.fovT = 2 * Math.atan(tall / 2 / D) * 180 / Math.PI / this.baseFov;
        om = 4; lom = 7; break;
      }
      case SH.CLOSE: {
        if (!fr) this._pickSide(rp, 1.1, false);
        const side = this._clipDir(rp, rx * this.sg, rz * this.sg, 1.1, 0.7, 0.7, 0.45);
        const back = this._clipDir(rp, -fwd.x, -fwd.z, 2.3, 0.7, 0.7, 1.4);
        des.set(rp.x - fwd.x * back + rx * this.sg * side * 0.8, rp.y + 0.62, rp.z - fwd.z * back + rz * this.sg * side * 0.8);
        tar.set(rp.x + fwd.x * 0.1, rp.y + 0.72, rp.z + fwd.z * 0.1);
        om = 5; lom = 8; break;
      }
      case SH.FRONT: {
        route.at(s + 5, _a); _a.sub(rp); _a.y = 0; const l = _a.length() || 1; _a.multiplyScalar(1 / l);
        const d = this._clipDir(rp, _a.x, _a.z, 5, 0.8, 0.8, 2.6);
        const sw = Math.sin(this.clk * 0.45) * 0.5;
        des.set(rp.x + _a.x * d - _a.z * sw, rp.y + 0.8, rp.z + _a.z * d + _a.x * sw);
        tar.set(rp.x, rp.y + 1.3, rp.z);
        om = 4; lom = 7; break;
      }
      case SH.FPV: {
        // rider's-eye view from the head, looking straight down the road. Heading, pitch and height are each smoothed
        // so lane changes, kinks in the map line and small bumps don't shake the picture.
        const eye = this.eyeLocal || { y: 1.5, z: 0.25 };
        route.at(s + 10, _a); route.at(s - 2, this.tmp2);
        let dx = _a.x - this.tmp2.x, dz = _a.z - this.tmp2.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl; const bend = this.bend && this.bend.phase === 2; if (bend) { dx = Math.sin(this.bend.at.yaw); dz = Math.cos(this.bend.at.yaw); }
        const grade = (_a.y - this.tmp2.y) / 12;
        if (fr || !this.fpvInit) { this.fpvDx = dx; this.fpvDz = dz; this.fpvG = grade; this.fpvY = rp.y; this.fpvInit = true; }
        const kh = 1 - Math.exp(-dt * (bend ? 12 : 2.5)), kp = 1 - Math.exp(-dt * 1.5), ky = 1 - Math.exp(-dt * 6);
        this.fpvDx += (dx - this.fpvDx) * kh; this.fpvDz += (dz - this.fpvDz) * kh;
        const hl = Math.hypot(this.fpvDx, this.fpvDz) || 1; this.fpvDx /= hl; this.fpvDz /= hl;
        this.fpvG += (grade - this.fpvG) * kp;
        this.fpvY += (rp.y - this.fpvY) * ky;
        des.set(rp.x + this.fpvDx * eye.z, this.fpvY + eye.y, rp.z + this.fpvDz * eye.z);
        const look = 20;
        tar.set(des.x + this.fpvDx * look, des.y + (this.fpvG - 0.03) * look, des.z + this.fpvDz * look);   // a touch below level, following the slope
        rigid = true; lom = 30; break;
      }
      case SH.TRACK: {
        if (fr) { this._pickSpot(rp, s); this.sPos.copy(this.spot); this.sLook.set(rp.x, rp.y + 1.1, rp.z); this.sLookVel.set(0, 0, 0); }
        if (!fr && this._spotDone(dt, rp)) {    // rider has gone by: hard cut to a new spot ahead
          this._pickSpot(rp, s); this.sPos.copy(this.spot); this.sLook.set(rp.x, rp.y + 1.1, rp.z); this.sLookVel.set(0, 0, 0);
          this.blendT = 1; this.fovLive = this.fovT;
        }
        _a.subVectors(rp, this.sPos);
        this.fovT = Math.min(0.8, Math.max(0.18, 0.8 - (Math.hypot(_a.x, _a.z) - 6) * 0.0168));   // zoom in when far, ease out as it passes
        tar.set(rp.x + fwd.x * speed * 0.12, rp.y + 1.1, rp.z + fwd.z * speed * 0.12);
        des.copy(this.spot); om = 20; lom = 7; break;
      }
    }
    if (fr) { this.sPos.copy(des); this.sLook.copy(tar); this.sVel.set(0, 0, 0); this.sLookVel.set(0, 0, 0); }
    if (CARRY[sh] && !fr && this.dR.lengthSq() < 400) { this.sPos.add(this.dR); this.sLook.add(this.dR); }
    if (sh === SH.TRACK) this.sPos.copy(this.spot);
    else if (rigid) this.sPos.copy(des);
    else this._spring(this.sPos, this.sVel, des, om, dt);
    if (sh === SH.FPV) { this.sLook.copy(tar); this.sLookVel.set(0, 0, 0); }
    else this._spring(this.sLook, this.sLookVel, tar, lom, dt);
    if (sh !== SH.FPV && sh !== SH.TRACK) this._ground(this.sPos, GCLEAR[sh]);
  }
  _ground(p, clr = 1.1) {
    const g = this.hf.sample(p.x, p.z) + clr;
    if (p.y < g) { p.y = g; if (this.vel.y < 0) this.vel.y = 0; }
    const b = this.bi.find(p.x, p.z);
    if (b && p.y < b.b + b.h + 0.8) p.y = b.b + b.h + 0.8;   // rooftops
  }
  // title-screen orbit around a point
  orbitUpdate(dt, center, t) {
    const r = 120, a = 2.2 + t * 0.035;
    this.tmp.set(center.x + Math.cos(a) * r, 0, center.z + Math.sin(a) * r);
    this.tmp.y = Math.max(this.hf.sample(this.tmp.x, this.tmp.z), center.y) + 48;
    this.cam.position.copy(this.tmp);
    this.cam.lookAt(center.x, center.y + 4, center.z);
    this.initialized = false;
  }
}
