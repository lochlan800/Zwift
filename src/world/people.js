import * as THREE from 'three';
import { U } from './shared.js';
import { mulberry32 } from './heightfield.js';

// ---------------------------------------------------------------------------------------------
// People out and about, and their dogs. This file decides who is where: they walk the pavements and round their corners (footways.js),
// some stand chatting or look at their phone, some cross a side street at the dropped kerbs or the main road at a zebra crossing: cars stop
// for them, and they themselves wait at the kerb until the rider has gone past. Nobody walks on a road in any other way.
// How they look and move is in src/people (humans.js draws them, crowd.js picks clothes, walk and where they look; dogs.js draws the dogs).
// ---------------------------------------------------------------------------------------------

export const WALKERS = { low: 18, medium: 34, high: 56 };
export const DOGS = { low: 3, medium: 6, high: 10 };

export function createPeople(scene, cfg, ctx = {}) {
  const traffic = ctx.traffic || null, { humans, crowd, dogs, route, foot } = ctx, place = foot.place;
  const crossings = (traffic && traffic.crossings) || ctx.crossings || [];
  const nWalk = WALKERS[cfg.tier];
  const nDog = DOGS[cfg.tier];
  const nCross = crossings.length * 2;
  const N = nWalk + nCross;
  const rnd = mulberry32(777);
  const R_SPAWN = [50, 210], R_DESPAWN = 250;
  let clock = 0, seed = 1;

  // the lead is a strip from hand to collar that sags as much as it has length to spare
  const lead = (() => {
    const geo = new THREE.InstancedBufferGeometry(), p = [], ix = [], n = 10; for (let i = 0; i <= n; i++) { p.push(-1, 0, i / n, 1, 0, i / n); if (i) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setIndex(ix); const A = new THREE.InstancedBufferAttribute(new Float32Array(nDog * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(nDog * 3), 3); A.setUsage(THREE.DynamicDrawUsage); B.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aA', A); geo.setAttribute('aB', B); geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: `attribute vec4 aA; attribute vec3 aB; void main() { float t = position.z; vec3 p = mix(aA.xyz, aB, t); p.y -= aA.w * 4.0 * t * (1.0 - t); vec4 a = projectionMatrix * viewMatrix * vec4(p, 1.0);
      vec4 q = viewMatrix * vec4(p, 1.0), e = viewMatrix * vec4(p + (aB - aA.xyz), 1.0); vec2 d = normalize((e.xy - q.xy) + 1e-5); q.xy += vec2(-d.y, d.x) * position.x * 0.0065; gl_Position = projectionMatrix * q; }`, fragmentShader: 'void main() { gl_FragColor = vec4(0.03, 0.027, 0.025, 1.0); }' });
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.name = 'leads'; scene.add(mesh); return { mesh, geo, A, B };
  })();

  const peds = [];
  for (let i = 0; i < N; i++) {
    peds.push({ on: false, cross: i >= nWalk, a: null, way: null, dir: 1, s: 0, lat: 0, lane: 0, sp: 1.3, x: 0, y: 0, z: 0, yaw: 0, stand: 0, dog: null, mode: 0, spot: null, seen: null, g: 0, state: 0, t: 0, cx: 0, ax: 0, az: 0, bx: 0, bz: 0, ci: 0, tx: 0, tz: 1, v: 0, ev: 0, want: 0 });
  }
  const out = { x: 0, y: 0, z: 0, tx: 0, tz: 1, w: 2 }, out2 = { ...out }, clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const lift = ctx.lift || (() => 0.06), ground = ctx.ground || ((x, z, y) => y + 0.06), STEP = 0.7;
  const settle = (up, want, dt) => (up == null || !(dt > 0) ? want : up + Math.max(-STEP * dt, Math.min(STEP * dt, want - up)));

  // ---- the rider: the line they are about to ride. Nobody steps off a kerb near it until they have gone past
  const ahead = [], A3 = new THREE.Vector3(); let nAhead = 0, still = 0;
  function lookAhead(s, v, dt, riders) {
    nAhead = 0; if (!route || !(s >= 0)) return; still = v < 0.5 ? still + dt : 0; const far = still > 4 ? 28 : clamp(50 + v * 12, 100, 200);
    for (let d = -9; d <= far; d += 7) { route.at(s + d, A3); const o = ahead[nAhead] || (ahead[nAhead] = { x: 0, z: 0 }); o.x = A3.x; o.z = A3.z; nAhead++; }
    // and the same for the other riders near you, those who are not on that stretch of the line already
    for (const q of riders) { const r = q.r.rel; if (r > -5 && r < far - 25) continue; for (let d = -3; d <= 32; d += 7) { route.at(s + r + d, A3); const o = ahead[nAhead] || (ahead[nAhead] = { x: 0, z: 0 }); o.x = A3.x; o.z = A3.z; nAhead++; } }
  }
  const coming = (x, z, r) => { for (let i = 0; i < nAhead; i++) { const dx = ahead[i].x - x, dz = ahead[i].z - z; if (dx * dx + dz * dz < r * r) return true; } return false; };

  // where spectators stand: walkers turn back before they get there
  const taken = new Set(), CELL = 1.2, ck = (x, z) => Math.round(x / CELL) * 100003 + Math.round(z / CELL);
  function keepClear(xs, zs, n) { for (let i = 0; i < n; i++) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) taken.add(ck(xs[i] + a * CELL, zs[i] + b * CELL)); }
  function crowded(p, s) { if (!taken.size) return false; place(p.way, clamp(s, 0, p.way.len), p.lat, out2); return taken.has(ck(out2.x, out2.z)); }

  // a new person: body, clothes and walk come from the cast
  function enter(p) { p.sp = 1.05 + rnd() * 0.45; p.v = 0; p.mode = 0; p.spot = p.seen = null; p.t = 0; p.back = -9; p.ev = p.want = 0; p.dog = null; p.fy = undefined; p.on = true; p.stand = 0; p.a = humans ? humans.claim() : null; if (p.a) crowd.walker(p.a, p.idx, seed++, clock); }
  function leave(p) { p.on = false; if (p.a) humans.release(p.a); p.a = null; if (p.dog) { dogs.release(p.dog); p.dog = null; } }
  function giveDog(p) { const g = dogs && dogs.claim(); if (!g) return; p.dog = g; g.fresh = true; g.ahead = 0.45 + rnd() * 0.4; g.side = 0.40 + rnd() * 0.14; }      // on the left: the lead is in the left hand

  function spawnWalker(p, cx, cz, seed) {
    const c = foot.find(cx, cz, seed ? 14 : R_SPAWN[0], seed ? 120 : R_SPAWN[1], rnd); if (!c) return false; let ok = false; const w = p.way = c.w;
    for (let t = 0; t < 10 && !ok; t++) { p.s = c.s0 + rnd() * (c.s1 - c.s0); place(w, p.s, 0, out); const d = Math.hypot(out.x - cx, out.z - cz); ok = seed ? d > 18 && d < 120 : d > R_SPAWN[0] * 0.8; }
    if (!ok) return false; p.dir = rnd() < 0.5 ? 1 : -1; p.lat = p.lane = (rnd() - 0.5) * 0.3 * w.w;
    if (crowded(p, p.s) || crowded(p, p.s + 3 * p.dir)) return false;
    enter(p); put(p);
    // chatting pair in the centre (second person is the next free walker slot)
    const room = w.len > 7 && p.s > 2.5 && p.s < w.len - 3.5 && !w.spots.some((o) => Math.abs(o.s - p.s) < 2.5) && !w.gates.some((g) => p.s > g[0] - 2 && p.s < g[1] + 1);
    if (w.tc && room && rnd() < 0.3) {
      p.stand = 1; p.lat = p.lane = 0.12 * w.w; put(p); p.fy = Math.atan2(out.tx, out.tz);
      const q = peds.find((o) => !o.on && !o.cross && o !== p);
      if (q) { q.way = w; q.dir = -1; q.s = p.s + 0.95; q.lat = q.lane = p.lat; enter(q); q.stand = 1; q.fy = p.fy + Math.PI; put(q); if (p.a) crowd.standing(p.a, 'talk'); if (q.a) crowd.standing(q.a, 'listen'); }
    }
    else if (w.tc && room && rnd() < 0.12) { p.stand = 1; p.fy = rnd() * 6.283; if (p.a) crowd.standing(p.a, 'text'); if (rnd() < 0.4) giveDog(p); }
    else if (rnd() < nDog / Math.max(1, nWalk) * 1.4) giveDog(p);
    return true;
  }
  peds.forEach((p, i) => { p.idx = i; });

  // from where they are on their way to a place in the world
  function put(p) {
    const room = p.way.w / 2, lat = p.mode === 3 ? p.lat : clamp(p.lat + p.ev * p.dir * p.way.left, 0.32 - room, room - 0.25); place(p.way, p.s, lat, out); p.at = lat;
    p.x = out.x; p.y = out.y; p.z = out.z; p.tx = out.tx * p.dir; p.tz = out.tz * p.dir; if (p.mode < 2) p.yaw = p.fy !== undefined ? p.fy : Math.atan2(p.tx, p.tz);
  }
  const KERB = 0.42;                                              // how far from the edge they wait
  function turnBack(p) { p.dir = -p.dir; p.ev = -p.ev; p.want = -p.want; }

  function stepWalker(p, dt) {
    if (p.stand) { p.v = 0; return; }
    const w = p.way;
    if (p.mode === 2) {                                           // at the kerb, looking across
      p.v = 0; p.t += dt; const c = p.spot.c; if (p.t > p.pause && !coming(c.x, c.z, 19) && !(traffic && traffic.carNear(c.x, c.z, 17))) { p.mode = 3; p.g = 0; p.v = p.sp; }
      else if (p.t > 45) { p.mode = 0; p.spot = null; p.fy = undefined; }
      return;
    }
    if (p.mode === 3) {                                           // over the road: straight across, from one dropped kerb to the other
      const c = p.spot.c, o = p.spot, A = p.from, B = o.to, d = A.q.hw + B.q.hw + 2 * KERB, v = coming(c.x, c.z, 15) ? 2.1 : Math.max(1.3, p.sp); p.v = v; p.g = Math.min(d, p.g + v * dt); if (traffic && traffic.someoneAt) traffic.someoneAt(c, 0.7);
      const u = A.q.a + o.s + (B.q.a + o.s2 - A.q.a - o.s) * p.g / d; if (p.g < d / 2) { p.way = A; p.s = u - A.q.a; p.lat = KERB - A.w / 2 - p.g; } else { p.way = B; p.s = u - B.q.a; p.lat = KERB - B.w / 2 - (d - p.g); }
      if (p.g >= d) { p.mode = 0; p.s = clamp(p.s, 0, B.len); p.seen = c; p.spot = null; p.fy = undefined; p.ev = p.want = 0; p.dir = (p.s < B.len / 2) === (rnd() < 0.75) ? -1 : 1; p.lane = (rnd() - 0.5) * 0.3 * B.w; }
      return;
    }
    if (p.t > 0) { p.t -= dt; p.v = 0; return; }                  // looks about for a moment
    if (crowded(p, p.s + 2.5 * p.dir)) {
      if (clock - p.back < 3) { p.v = 0; return; }                // hemmed in: wait a moment
      p.back = clock; turnBack(p);
    }
    // where the ride goes over the pavement
    for (const g of w.gates) { const to = p.dir > 0 ? g[0] - p.s : p.s - g[1]; if (to > -0.05 && to < 0.9 && coming(p.x, p.z, 9)) { p.v = 0; return; } }
    const s0 = p.s; p.v = p.sp; p.s += p.dir * p.sp * dt;
    // to the other side here? Decided once for every crossing place they come by
    if (!p.spot) for (const o of w.spots) if (o.c !== p.seen && (o.s - p.s) * p.dir > 0 && Math.abs(o.s - p.s) < 1.6) { p.seen = o.c; if (rnd() < 0.55) p.spot = o; }
    if (p.spot && (p.spot.s - s0) * (p.spot.s - p.s) <= 0) { p.s = p.spot.s; p.from = w; p.lat = p.at; p.ev = 0; p.mode = 2; p.t = 0; p.pause = 0.5 + rnd(); place(w, p.s, -1, out); place(p.spot.to, p.spot.s2, -1, out2); p.yaw = p.fy = Math.atan2(out2.x - out.x, out2.z - out.z); return; }
    // on to what comes next: round the corner, or back again where the pavement ends
    const over = p.dir > 0 ? p.s - w.len : -p.s;
    if (over > 0) {
      const n = w.ends[p.dir > 0 ? 1 : 0]; if (n) { const k = p.dir * w.left; p.way = n.way; p.dir = n.at ? -1 : 1; p.s = clamp(n.at ? n.way.len - over : over, 0, n.way.len); if (p.dir * p.way.left !== k) p.ev = -p.ev; if (n.way.q && w.C) p.seen = p.seen && n.way.spots.some((o) => o.c === p.seen) ? p.seen : null; }
      else { p.s = p.dir > 0 ? w.len : 0; turnBack(p); p.seen = null; p.t = 0.8 + rnd() * 2.2; p.v = 0; }
    }
  }
  function walkerPos(p, dt) {
    if (p.mode === 2) p.lat += clamp(KERB - p.way.w / 2 - p.lat, -0.5 * dt, 0.5 * dt); else if (p.mode === 0) p.lat += clamp((p.spot ? KERB - p.way.w / 2 : p.lane) - p.lat, -0.45 * dt, 0.45 * dt); put(p);
  }

  // whoever meets or overtakes somebody moves over in good time, and round a dog
  function makeRoom(dt) {
    for (const p of peds) {
      if (!p.on || p.cross || p.stand || p.mode) continue; let w = 0;
      const past = (x, z, r, share) => { const dx = x - p.x, dz = z - p.z, a = dx * p.tx + dz * p.tz; if (a < -0.4 || a > 4) return; const b = dx * p.tz - dz * p.tx, gap = r - Math.abs(b); if (gap > 0) w -= (b === 0 ? 1 : Math.sign(b)) * gap * share * (a > 3 ? 4 - a : 1); };
      for (const q of peds) { if (q === p || !q.on || Math.abs(q.x - p.x) > 5 || Math.abs(q.z - p.z) > 5) continue; past(q.x, q.z, 0.85, q.cross || q.stand || q.mode ? 1 : 0.7); if (q.dog && !q.dog.fresh) past(q.dog.x, q.dog.z, 0.7, 1); }
      p.want = Math.max(-0.65, Math.min(0.65, w)); p.ev += Math.max(-0.75 * dt, Math.min(0.75 * dt, p.want - p.ev));
    }
  }

  // crossers: wait on one kerb, cross when neither the rider nor a car is coming, linger, return
  function initCrosser(p, ci, k) {
    const c = crossings[ci];
    p.on = true; p.cross = true; p.ci = ci; p.state = 0; p.t = rnd() * 6; p.sp = 1.3;
    const nx = c.tz, nz = -c.tx, half = c.w * 0.5 + (c.pave || 2) * 0.35;
    const sgn = k ? 1 : -1;
    p.ax = c.x + nx * half * sgn + c.tx * (k ? 1.2 : -1.2); p.az = c.z + nz * half * sgn + c.tz * (k ? 1.2 : -1.2);
    p.bx = c.x - nx * half * sgn + c.tx * (k ? 1.2 : -1.2); p.bz = c.z - nz * half * sgn + c.tz * (k ? 1.2 : -1.2);
    p.x = p.ax; p.z = p.az; p.up = null; p.y = c.y + 0.18; p.yaw = Math.atan2(p.bx - p.ax, p.bz - p.az); p.cx = 0; p.stand = 1;
  }
  function stepCrosser(p, dt, camP) {
    const c = crossings[p.ci];
    const dxc = c.x - camP.x, dzc = c.z - camP.z;
    if (dxc * dxc + dzc * dzc > 300 * 300) { p.v = 0; return; }
    if (p.state === 0) { // waiting at kerb
      p.v = 0; p.t -= dt;
      if (p.t <= 0 && !coming(c.x, c.z, 14) && !(traffic && traffic.carNear(c.x, c.z, 16))) { p.state = 1; p.cx = 0; }   // the rider first
    } else if (p.state === 1) { // crossing
      const L = Math.hypot(p.bx - p.ax, p.bz - p.az);
      p.v = coming(c.x, c.z, 12) ? 2.1 : 1.3; p.cx += p.v * dt / L;
      if (traffic && traffic.requestStop) traffic.requestStop(p.ci, true, 2.0); else c.timer = 2.0;
      p.x = p.ax + (p.bx - p.ax) * Math.min(1, p.cx); p.z = p.az + (p.bz - p.az) * Math.min(1, p.cx);
      p.yaw = Math.atan2(p.bx - p.ax, p.bz - p.az);
      if (p.cx >= 1) { p.state = 2; p.t = 4 + rnd() * 8; }
    } else { // wait on far kerb, then swap ends and cross back
      p.v = 0; p.t -= dt;
      if (p.t <= 0) { const tx = p.ax, tz = p.az; p.ax = p.bx; p.az = p.bz; p.bx = tx; p.bz = tz; p.state = 0; p.t = 2 + rnd() * 6; p.yaw = Math.atan2(p.bx - p.ax, p.bz - p.az); }
    }
    const road = Math.abs((p.x - c.x) * c.tz - (p.z - c.z) * c.tx) < c.w * 0.5;             // between the kerbs
    p.up = settle(p.up, road ? ground(p.x, p.z, c.y) - c.y : lift(c.road) + 0.12, dt); p.y = c.y + p.up;
  }

  let crossInit = false;
  const lastCam = new THREE.Vector3();
  const camP = new THREE.Vector3();
  let spawnT = 0, live = 0;
  const hand = new THREE.Vector3();
  function update(dt, camPos, riderS, riderSpeed, paused, people = 0, riders = []) {      // riderS: metres along the ride; people: the clock everybody moves by (main.js); riders: the other riders near you
    clock = people; if (!paused) lookAhead(riderS, riderSpeed, Math.min(dt, 0.1), riders);
    // (re)seed the crowd near the camera on first frame or after a teleport (route jump)
    const jumped = !lastCam.initd || lastCam.distanceTo(camPos) > 150;
    lastCam.copy(camPos); lastCam.initd = true;
    camP.copy(camPos);
    if (jumped) { for (const q of peds) if (!q.cross && q.on) leave(q); }
    if (dt > 0.1) dt = 0.1;
    if (paused) dt = 0;
    if (!crossInit && crossings.length) {
      crossInit = true;
      for (let i = 0; i < crossings.length; i++) { initCrosser(peds[nWalk + i * 2], i, 0); initCrosser(peds[nWalk + i * 2 + 1], i, 1); }
    }
    spawnT -= dt;
    // WEATHER: fewer people out in the rain; umbrellas up once it is properly raining
    const rainK = Math.min(1, U.uRain.value * 1.2), maxWalk = nWalk * (1 - 0.7 * rainK), umbOn = U.uRain.value > 0.3;
    let onN = 0;
    for (let i = 0; i < nWalk; i++) if (peds[i].on) onN++;
    let dl = 0;
    const R2 = R_DESPAWN * R_DESPAWN;
    for (let i = 0; i < N; i++) {
      const p = peds[i];
      if (!p.on) {
        if (!p.cross && (spawnT <= 0 || jumped || onN < maxWalk * 0.6) && dt > 0 && onN < maxWalk) { if (spawnWalker(p, camP.x, camP.z, jumped || onN < maxWalk * 0.6)) { spawnT = 0.12; onN++; } }
        continue;
      }
      if (p.cross) { if (dt > 0) stepCrosser(p, dt, camP); }
      else {
        if (dt > 0) stepWalker(p, dt);
        walkerPos(p, dt);
        const dx = p.x - camP.x, dz = p.z - camP.z;
        if ((dx * dx + dz * dz > R2) || (onN > maxWalk + 1 && dt > 0 && rnd() < 0.02 && dx * dx + dz * dz > 40 * 40)) { onN--; leave(p); continue; }
      }
    }
    if (dt > 0) makeRoom(dt);
    // tell the bodies where they are; people at a crossing only exist while it is within sight
    live = 0;
    for (const p of peds) {
      if (!p.on) continue;
      if (p.cross) { const c = crossings[p.ci], dx = c.x - camP.x, dz = c.z - camP.z, far = dx * dx + dz * dz > 260 * 260; if (far) { if (p.a) { humans.release(p.a); p.a = null; } continue; } if (!p.a && humans) { p.a = humans.claim(); if (p.a) crowd.walker(p.a, p.idx, seed++, clock); } }
      if (p.a) { crowd.stroll(p.a, clock, p.x, p.y, p.z, p.yaw, paused ? 0 : p.v); live++; }
    }
    if (dogs) for (const p of peds) if (p.on && p.dog) heel(p, dt);
  }

  // a dog goes a little ahead of its owner, to the left, now further, now nearer; it runs on to catch up at corners and stands when they stand
  const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
  function heel(o, dt) {
    const g = o.dog, still = o.stand || o.v < 0.05, fx = Math.sin(o.yaw), fz = Math.cos(o.yaw), t = clock + g.hash * 50;
    const ahead = still ? g.ahead * 0.7 : g.ahead + 0.25 * Math.sin(t * 0.23) + o.v / 3.5, side = g.side + (still ? 0.1 : 0.07 * Math.sin(t * 0.31)), x = o.x + fx * ahead + fz * side, z = o.z + fz * ahead - fx * side;
    if (g.fresh) { g.x = x; g.z = z; g.yaw = o.yaw + (still ? rnd() * 1.6 - 0.8 : 0); g.v = still ? 0 : o.v; g.up = g.up2 = null; g.fresh = false; }
    else if (dt > 0) {
      let dx = x - g.x, dz = z - g.z; const far = Math.hypot(dx, dz), v = Math.min(2.4, far * (1 - Math.exp(-3.5 * dt)) / dt), m = far > 1e-6 ? v * dt / far : 0; if (far > 6) { g.fresh = true; return; } dx *= m; dz *= m; g.x += dx; g.z += dz; g.v += ((v < 0.06 ? 0 : v) - g.v) * Math.min(1, dt * 7);
      if (v > 0.25) g.yaw += Math.max(-3.5 * dt, Math.min(3.5 * dt, wrap(Math.atan2(dx, dz) - g.yaw) * Math.min(1, dt * 8)));
    }
    // front and back paws each on their own ground: it tips forward as it steps off a kerb
    const sx = Math.sin(g.yaw), sz = Math.cos(g.yaw), F = 0.20 * g.size, B = -0.32 * g.size, w = o.way, h = (k, l) => { const dx = g.x + sx * l - o.x, dz = g.z + sz * l - o.z, tx = o.tx * o.dir, tz = o.tz * o.dir, at = place(w, o.s + dx * tx + dz * tz, o.at + (dx * tz - dz * tx) * w.left, out).y - o.y; g[k] = settle(g[k], at, dt); return o.y + g[k]; }, hf = h('up', F), hb = h('up2', B);
    g.slope = Math.max(-0.4, Math.min(0.4, (hf - hb) / (F - B))); g.y = hf - g.slope * F;
  }
  // after people and dogs have taken their pose: hand to collar
  function leads() {
    let n = 0;
    if (dogs) for (const p of peds) {
      const g = p.on && p.dog; if (!g || g.y < -9000 || !p.a || !humans.hand(p.a, 'L', hand)) continue; const r = g.ring, d = Math.hypot(r[0] - hand.x, r[1] - hand.y, r[2] - hand.z); if (d > 3) continue;
      lead.A.setXYZW(n, hand.x, hand.y, hand.z, Math.min(0.26, Math.sqrt(0.375 * d * Math.max(0.01, 1.3 - d)))); lead.B.setXYZ(n, r[0], r[1], r[2]); n++;
    }
    lead.geo.instanceCount = n; lead.mesh.visible = n > 0; if (n) { lead.A.needsUpdate = true; lead.B.needsUpdate = true; }
  }
  return { update, leads, keepClear, count: () => live, dogCount: () => (dogs ? dogs.stats.shown : 0), peds };
}
