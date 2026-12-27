import * as THREE from 'three';

// Camera rig. The default close chase camera is spring-damped, looks ahead along the route and never clips into
// terrain or buildings. Further shots (close-up, side dolly, front, first person, drone, trackside TV and an auto
// director) share one eased transition: the previous view is frozen relative to the rider and blended into the new one.
export const CAM_MODES = [   // menu order; ids are stable (0 chase, 1 drone are used by test scripts)
  { id: 0, name: 'Chase', icon: 'chase' }, { id: 2, name: 'Close-up', icon: 'close' }, { id: 3, name: 'Side', icon: 'side' },
  { id: 4, name: 'Front', icon: 'front' }, { id: 5, name: 'First person', icon: 'fpv' }, { id: 1, name: 'Drone', icon: 'drone' },
  { id: 6, name: 'Trackside', icon: 'track' }, { id: 7, name: 'Cinematic', icon: 'cine' },
];
// shot ids (the cinematic director, mode 7, picks among the shots)
const SH = { CHASE: 0, DRONE: 1, CLOSE: 2, SIDE: 3, FRONT: 4, FPV: 5, TRACK: 6, ORBIT: 8, LOW: 9, CRANE: 10, WIDE: 11 };
const FOV_S = { 0: 1, 1: 1, 2: 0.95, 3: 0.72, 4: 0.66, 5: 1.22, 6: 0.6, 8: 0.95, 9: 1.05, 10: 0.9, 11: 1.12 };
const GCLEAR = { 0: 1.1, 1: 1.1, 2: 0.55, 3: 0.7, 4: 0.55, 5: 0, 6: 1.1, 8: 0.9, 9: 0.3, 10: 0.9, 11: 1.1 };
// the lens of each shot: blur far behind the rider and close in front (share of the picture's height), shutter (seconds)
const LENS = { 0: [0, 0, 0.0028], 1: [0, 0, 0.002], 2: [0.0085, 0.020, 0.009], 3: [0.0165, 0.034, 0.0125], 4: [0.013, 0.026, 0.010], 5: [0, 0, 0.0028], 6: [0.013, 0.030, 0.012], 8: [0.0115, 0.026, 0.012], 9: [0.012, 0.030, 0.013], 10: [0.006, 0.020, 0.010], 11: [0.0035, 0.012, 0.008] };
const CARRY = { 2: 1, 3: 1, 4: 1, 8: 1, 9: 1, 10: 1, 11: 1 };   // shots that travel with the rider
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const rnd = Math.random;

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
    this.droneHeight = 9; this.droneBack = 10;   // low enough to see the rider clearly, high enough to see the area
    // multi-shot rig
    this.shot = 0; this.prevShot = 0; this.blendT = 1; this.blendDur = 1.3; this.lift = 0; this.fresh = true; this.shotT = 0; this.shotDur = 8;
    this.sPos = new THREE.Vector3(); this.sVel = new THREE.Vector3(); this.sLook = new THREE.Vector3(); this.sLookVel = new THREE.Vector3();
    this.sDes = new THREE.Vector3(); this.sTar = new THREE.Vector3(); this.oLook = new THREE.Vector3();
    this.fOff = new THREE.Vector3(); this.fLookOff = new THREE.Vector3(); this.fFov = 1;
    this.cp = new THREE.Vector3(); this.cl = new THREE.Vector3();
    this.lens = { coc: 0, near: 0, shutter: 0 };
    this.baseFov = camera.fov; this.fovLive = 1; this.fovT = 1; this.fovOut = 1; this.gc = 1.1; this.near = camera.near;
    this.sg = 1; this.sgT = 0; this.sd = 3.5; this.ang = 0; this.bobPh = 0; this.clk = 0;
    this.spot = new THREE.Vector3(); this.spotDir = new THREE.Vector3(); this.spotN = 0;
    this.pending = -1; this.fade = 0; this.dirT = 0; this.dirLast = -1; this.noPick = false; this.dR = new THREE.Vector3(); this.cine = 0; this.lean = 0; this.place = null; this.climbs = null; this.track = null; this.rush = 1; this.rough = 0; this.jolt = 0; this.calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; this.cut = 0;   // track: where the side camera drives (sidetrack.js); cut: 1 while things between it and the rider are taken away
  }
  get high() { return this.mode === 1; }
  setMode(m) {
    if (m === this.mode && this.initialized) return;
    const old = this.mode; this.mode = m;
    if (!this.initialized) { this.shot = m === 7 ? SH.WIDE : m; this.fresh = true; this.dirT = 0; return; }
    if (m === 7) { this.dirT = 0; this.dirLast = -1; this._direct(this.lastS || 0, 0, true); return; }
    // spot-planted trackside shots are far from the rider: dip to black through the cut instead of flying there
    if (m === SH.TRACK || this.shot === SH.TRACK) { this.pending = m; this.fade = Math.max(this.fade, 0.001); return; }
    this._begin(m, 1.3);
  }
  _begin(shot, dur, lift) {
    if (!this.initialized) { this.shot = shot; this.prevShot = shot; this.fresh = true; this.blendT = 1; return; }
    if (dur > 0) {
      this.fOff.subVectors(this.cam.position, this.prevRider); this.fLookOff.subVectors(this.oLook, this.prevRider); this.fFov = this.fovOut;
      this.blendT = 0; this.blendDur = dur;
    } else this.blendT = 1;
    this.lift = lift !== undefined ? lift : ((shot === SH.DRONE || this.shot === SH.DRONE) ? 25 : 0);
    this.prevShot = this.shot; this.shot = shot; this.fresh = true; this.shotT = 0;
  }
  // choose the next cinematic shot
  _direct(s, speed, first) {
    const grade = this.route.gradient(s), pl = this.place ? this.place.at(s) : null;
    const scen = Math.min(1, Math.max(0, (grade - 0.025) / 0.04)) + (pl ? pl.u : 0);   // climbs and the town centre want wide, scenic framing
    const w = [[SH.WIDE, 1 + 2.2 * scen], [SH.CRANE, 1 + 1.6 * scen], [SH.ORBIT, 1 + 0.4 * scen], [SH.TRACK, first ? 0 : 1.2], [SH.FRONT, 0.9], [SH.SIDE, 1], [SH.LOW, 1]];
    let tot = 0;
    for (let i = 0; i < w.length; i++) { if (w[i][0] === this.dirLast || (first && w[i][0] === SH.LOW)) w[i][1] = 0; tot += w[i][1]; }
    let r = rnd() * tot, pick = SH.WIDE;
    for (let i = 0; i < w.length; i++) { r -= w[i][1]; if (r <= 0) { pick = w[i][0]; break; } }
    const dur = pick === SH.ORBIT ? 8 + rnd() * 3 : pick === SH.CRANE ? 8 + rnd() * 4 : pick === SH.LOW ? 6 + rnd() * 2.5 : pick === SH.TRACK ? 11 : 6 + rnd() * 6;
    const cut = pick === SH.TRACK || this.shot === SH.TRACK;
    this._begin(pick, cut ? 0 : 1.3, 0);
    this.shotDur = dur; this.dirT = dur; this.dirLast = pick;
  }
  _spring(p, v, target, omega, dt) {
    // critically damped spring (semi-implicit)
    const k = omega * omega, c = 2 * omega;
    this.tmp2.subVectors(target, p).multiplyScalar(k).addScaledVector(v, -c);
    v.addScaledVector(this.tmp2, dt);
    p.addScaledVector(v, dt);
  }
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
    if (this.initialized) {
      // fade-through-black cuts, then the auto director (both before this frame's rider delta so snapshots stay consistent)
      if (this.pending >= 0) {
        this.fade += dt / 0.2;
        if (this.fade >= 1) { this.fade = 1; const m = this.pending; this.pending = -1; this._begin(m, 0, 0); }
      } else if (this.fade > 0) this.fade = Math.max(0, this.fade - dt / 0.45);
      if (this.shot === SH.SIDE && this.pending < 0 && (this.track ? this.shotT > 2.5 && this.track.at(s + speed * 0.5).side !== this.sg : this._pickSide(riderPos, 4, false))) { if (this.track) this.sg = -this.sg; this.noPick = true; this._begin(SH.SIDE, 2.2, 3.5); }   // other side has room: glide over the rider
      if (this.mode === 7) { this.dirT -= dt; if (this.dirT <= 0) this._direct(s, speed, false); }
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
    route.at(s - this.dist, this.desired);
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
    // drone: high, ~55 deg down, behind along the route heading, looking ahead
    route.at(s - 60, this.dDesired);
    this.tmp.subVectors(riderPos, this.dDesired); this.tmp.y = 0;
    if (this.tmp.lengthSq() < 1) this.tmp.copy(this.fwd);
    this.tmp.normalize();
    this.dDesired.set(riderPos.x - this.tmp.x * this.droneBack, riderPos.y + this.droneHeight, riderPos.z - this.tmp.z * this.droneBack);
    route.at(s + 45, this.dTarget);
    this.dTarget.lerp(riderPos, 0.85);
    if (!this.initialized) {
      this.pos.copy(this.desired); this.look.copy(this.target); this.vel.set(0, 0, 0); this.lookVel.set(0, 0, 0);
      this.dPos.copy(this.dDesired); this.dLook.copy(this.dTarget); this.dVel.set(0, 0, 0); this.dLookVel.set(0, 0, 0);
      this.initialized = true; this.fresh = true; this.blendT = 1; this.pending = -1; this.fade = 0;
      this.shot = this.mode === 7 ? (this.shot === 0 ? SH.WIDE : this.shot) : this.mode; this.shotT = 0; this.dirT = this.shotDur;
      this.prevRider = this.prevRider || new THREE.Vector3(); this.prevRider.copy(riderPos); this.fovLive = FOV_S[this.shot]; this.fovOut = this.fovLive;
    }
    // carry the camera along with the rider first, so the spring only smooths turns and bumps and the
    // camera doesn't trail further back the faster you ride
    if (this.prevRider && dt > 0) {
      this.tmp2.subVectors(riderPos, this.prevRider); this.dR.copy(this.tmp2);
      if (this.tmp2.lengthSq() < 400) { this.pos.add(this.tmp2); this.look.add(this.tmp2); }
    } else this.dR.set(0, 0, 0);
    (this.prevRider || (this.prevRider = new THREE.Vector3())).copy(riderPos);
    this._spring(this.pos, this.vel, this.desired, 3.2, dt);
    this._spring(this.look, this.lookVel, this.target, 4.5 - 1.8 * (this.turn || 0), dt);
    this._spring(this.dPos, this.dVel, this.dDesired, 1.2, dt);
    this._spring(this.dLook, this.dLookVel, this.dTarget, 2.0, dt);
    this._ground(this.pos);
    // ---- generic shots + blend
    this.shotT += dt;
    const sh = this.shot;
    let lp = this.pos, ll = this.look;
    if (sh === SH.DRONE) { lp = this.dPos; ll = this.dLook; }
    else if (sh !== SH.CHASE) { this._shot(sh, dt, riderPos, s, speed); lp = this.sPos; ll = this.sLook; }
    if (sh !== SH.TRACK && sh !== SH.SIDE) this.fovT = FOV_S[sh];
    this.cut += ((sh === SH.SIDE ? 1 : 0) - this.cut) * (this.fresh && this.blendT >= 1 ? 1 : 1 - Math.exp(-dt * 3.5));
    if (this.fresh) this.fovLive = this.fovT;
    this.fovLive += (this.fovT - this.fovLive) * (1 - Math.exp(-dt * (sh === SH.SIDE ? 9 : 3)));
    // speed: the faster, the wider the view (the camera behind the rider moves in as it widens, so the rider stays as big as ever) and the
    // longer the streaks at the sides; a slow climb draws the view in a little
    const fast = Math.min(1, Math.max(0, (speed - 3) / 13)), fs = fast * fast * (3 - 2 * fast), wide = sh === SH.CHASE ? 0.97 + 0.18 * fs : sh === SH.FPV ? 0.98 + 0.10 * fs : 1;
    this.rush += (wide - this.rush) * (this.fresh && this.blendT >= 1 ? 1 : 1 - Math.exp(-dt * 1.3));
    { const L = LENS[sh] || LENS[0], l = this.lens, e = this.fresh && this.blendT >= 1 ? 1 : 1 - Math.exp(-dt * 2.6); l.coc += (L[0] - l.coc) * e; l.near += (L[1] - l.near) * e; l.shutter += ((sh === SH.CHASE || sh === SH.FPV ? L[2] + 0.0040 * fs : L[2]) - l.shutter) * e; }
    this.fresh = false;
    this.gc += (GCLEAR[sh] - this.gc) * (1 - Math.exp(-dt * 4));
    const cp = this.cp, cl = this.cl;
    if (this.blendT < 1) {
      this.blendT = Math.min(1, this.blendT + dt / this.blendDur);
      const e = smoother(this.blendT);
      cp.copy(riderPos).add(this.fOff).lerp(lp, e); cl.copy(riderPos).add(this.fLookOff).lerp(ll, e);
      cp.y += Math.sin(e * Math.PI) * this.lift;
      this.fovOut = this.fFov + (this.fovLive - this.fFov) * e;
    } else { cp.copy(lp); cl.copy(ll); this.fovOut = this.fovLive; }
    // handheld sway for the cinematic mode
    this.cine += ((this.mode === 7 ? 1 : 0) - this.cine) * (1 - Math.exp(-dt * 1.5));
    let roll = 0;
    if (this.cine > 0.01) {
      const t = this.clk, k = this.cine;
      cp.x += (Math.sin(t * 1.3) * 0.6 + Math.sin(t * 2.7 + 1.0) * 0.4) * 0.04 * k;
      cp.y += (Math.sin(t * 1.1 + 2.0) * 0.6 + Math.sin(t * 2.3 + 0.4) * 0.4) * 0.035 * k;
      cp.z += (Math.sin(t * 1.5 + 4.0) * 0.6 + Math.sin(t * 3.1) * 0.4) * 0.04 * k;
      cl.x += Math.sin(t * 1.9 + 0.7) * 0.12 * k; cl.y += Math.sin(t * 1.6 + 3.0) * 0.1 * k; cl.z += Math.sin(t * 2.1 + 5.0) * 0.12 * k;
      roll += Math.sin(t * 0.9 + 1.0) * 0.006 * k;
    }
    // rough ground shakes the camera that rides along, a centimetre at most (not for people who ask their device for less movement)
    { const want = this.calm || !(sh === SH.CHASE || sh === SH.FPV || sh === SH.CLOSE) ? 0 : this.rough * Math.min(1, Math.max(0, (speed - 2) / 10)); this.jolt += (want - this.jolt) * (1 - Math.exp(-dt * 4)); }
    if (this.jolt > 0.01) {
      const t = this.clk, k = this.jolt, n1 = Math.sin(t * 37) * 0.45 + Math.sin(t * 59 + 1.3) * 0.30 + Math.sin(t * 21 + 0.4) * 0.45, n2 = Math.sin(t * 31 + 2.1) * 0.5 + Math.sin(t * 47 + 0.6) * 0.35 + Math.sin(t * 17) * 0.4, g = 0.55 + 0.45 * Math.sin(t * 1.7 + Math.sin(t * 0.61) * 2);   // g: it comes and goes
      cp.y += 0.0085 * k * g * n1; cl.y += 0.0085 * k * g * (n1 - 1.4 * n2); roll += 0.0017 * k * g * n2;
    }
    // chase: never let the rider slide out of frame (fast corners, swinging out round cars, narrow portrait screens).
    // If the rider sits more than ~60% of the way to the screen edge, swing the look direction toward them just enough.
    if (sh === SH.CHASE && this.blendT >= 1) {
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
  // true when the straight line between two points is free of buildings and terrain
  _los(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, n = Math.max(2, Math.ceil(Math.hypot(dx, dy, dz) / 1.5));
    for (let i = 1; i < n; i++) {
      const t = i / n, x = ax + dx * t, y = ay + dy * t, z = az + dz * t, b = this.bi.find(x, z);
      if ((b && y < b.b + b.h + 0.3) || y < this.hf.sample(x, z) + 0.2) return false;
    }
    return true;
  }
  // the climb festival (spectator crowds behind barriers on both verges) around route distance s
  _crowd(s) {
    const c = this.climbs; if (!c) return false;
    s = this.route.wrapS(s);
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
  _pickSpot(rp, s) {
    const route = this.route, n = this.spotN++;
    const Ds = [46, 56, 40, 66, 36];
    let bx = 0, by = 0, bz = 0, bdx = 0, bdz = 1, best = -1;
    for (let i = 0; i < Ds.length; i++) for (let k = 0; k < 2; k++) {
      const D = Ds[i], sg = ((n + k) & 1) ? 1 : -1;
      route.at(s + D, _a); route.at(s + D + 3, _b); route.at(s + D - 3, _c);
      let tx = _b.x - _c.x, tz = _b.z - _c.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const crowd = this._crowd(s + D), off = crowd ? 7.2 : 5.6 + (n % 3) * 0.9, h = crowd ? 3.6 : 1.2 + ((n >> 1) % 3) * 0.7;   // over the crowd's heads
      const x = _a.x - tz * sg * off, z = _a.z + tx * sg * off;
      if (this.bi.find(x, z, 1.2)) continue;
      const y = Math.max(this.hf.sample(x, z) + h, _a.y + 0.8);
      let sc = 1 - i * 0.12;
      for (let q = -22; q <= 14; q += 18) { route.at(s + D + q, _b); if (this._los(x, y, z, _b.x, _b.y + 1, _b.z)) sc += 2; }
      if (sc > best) { best = sc; bx = x; by = y; bz = z; bdx = tx; bdz = tz; if (sc > 6) { i = 99; break; } }
    }
    if (best < 0) { route.at(s + 46, _a); bx = _a.x; by = _a.y + 3.2; bz = _a.z; }   // everything blocked: sit above the road
    this.spot.set(bx, by, bz); this.spotDir.set(bdx, 0, bdz);
  }
  _shot(sh, dt, rp, s, speed) {
    const route = this.route, fwd = this.fwd, rx = -fwd.z, rz = fwd.x, des = this.sDes, tar = this.sTar;
    const fr = this.fresh;
    let om = 4, lom = 6, rigid = false;
    const turned = this.noPick; if (fr) { this.ang = 0.25; if (this.noPick) { this.noPick = false; this.sgT = 0; } else if (this.sgT = -9, sh === SH.SIDE || sh === SH.CLOSE || sh === SH.LOW || sh === SH.CRANE || sh === SH.ORBIT) this._pickSide(rp, sh === SH.SIDE ? 4 : 2.5, true); }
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
        let dx = _a.x - this.tmp2.x, dz = _a.z - this.tmp2.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
        const grade = (_a.y - this.tmp2.y) / 12;
        if (fr || !this.fpvInit) { this.fpvDx = dx; this.fpvDz = dz; this.fpvG = grade; this.fpvY = rp.y; this.fpvInit = true; }
        const kh = 1 - Math.exp(-dt * 2.5), kp = 1 - Math.exp(-dt * 1.5), ky = 1 - Math.exp(-dt * 6);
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
        _a.subVectors(rp, this.spot);
        const past = _a.x * this.spotDir.x + _a.z * this.spotDir.z, dist = Math.hypot(_a.x, _a.y, _a.z);
        if (!fr && (past > 28 + (this.spotN % 3) * 4 || dist > 110)) {    // rider has gone by: hard cut to a new spot ahead
          this._pickSpot(rp, s); this.sPos.copy(this.spot); this.sLook.set(rp.x, rp.y + 1.1, rp.z); this.sLookVel.set(0, 0, 0);
          this.blendT = 1; this.fovLive = this.fovT;
          if (this.mode === 7) this.dirT = Math.min(this.dirT, 0);   // the director moves on after the pass
        }
        _a.subVectors(rp, this.sPos);
        this.fovT = Math.min(0.8, Math.max(0.18, 0.8 - (Math.hypot(_a.x, _a.z) - 6) * 0.0168));   // zoom in when far, ease out as it passes
        tar.set(rp.x + fwd.x * speed * 0.12, rp.y + 1.1, rp.z + fwd.z * speed * 0.12);
        des.copy(this.spot); om = 20; lom = 7; break;
      }
      case SH.ORBIT: {
        this.ang += dt * 0.32;
        const sa = Math.sin(this.ang) * this.sg, ca = Math.cos(this.ang);
        _a.set(-fwd.x * ca + rx * sa, 0, -fwd.z * ca + rz * sa);
        const d = this._clipDir(rp, _a.x, _a.z, 5.2, 1.5, 1.5, 2.4);
        this.sd += (d - this.sd) * Math.min(1, dt * (d < this.sd ? 8 : 1.5)); if (fr) this.sd = d;
        des.set(rp.x + _a.x * this.sd, rp.y + 1.4 + 0.5 * Math.sin(this.ang), rp.z + _a.z * this.sd);
        tar.set(rp.x, rp.y + 1.05, rp.z);
        om = 6; lom = 8; break;
      }
      case SH.LOW: {
        const k = Math.min(1, this.shotT / this.shotDur), fo = 3.2 - 6 * smoother(k);
        const c = this._clipDir(rp, rx * this.sg, rz * this.sg, 2.3, 0.4, 0.4, 1.4);
        des.set(rp.x + fwd.x * fo + rx * this.sg * c, rp.y + 0.38, rp.z + fwd.z * fo + rz * this.sg * c);
        tar.set(rp.x, rp.y + 0.6, rp.z);
        om = 4.5; lom = 8; break;
      }
      case SH.CRANE: {
        const k = smoother(Math.min(1, this.shotT / this.shotDur));
        const back = 4.5 + 3.5 * k, side = this.sg * (3.2 - 1.2 * k);
        const dd = this._clipDir(rp, -fwd.x, -fwd.z, back, 1.3, 1.3, 2.4);
        des.set(rp.x - fwd.x * dd + rx * side, rp.y + 1.1 + 9 * k, rp.z - fwd.z * dd + rz * side);
        tar.set(rp.x + fwd.x * (1 + 3 * k), rp.y + 1.0, rp.z + fwd.z * (1 + 3 * k));
        om = 5; lom = 6; break;
      }
      case SH.WIDE: {
        route.at(s - 9, _a); _a.sub(rp); _a.y = 0; const l = _a.length() || 1; _a.multiplyScalar(1 / l);
        const d = this._clipDir(rp, _a.x, _a.z, 9, 3.4, 3.4, 3.6);
        this.sd += (d - this.sd) * Math.min(1, dt * (d < this.sd ? 8 : 1.2)); if (fr) this.sd = d;
        des.set(rp.x + _a.x * this.sd, rp.y + 3.4, rp.z + _a.z * this.sd);
        route.at(s + 14, tar); tar.y = tar.y * 0.4 + (rp.y + 1.3) * 0.6;
        om = 3; lom = 4; break;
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
