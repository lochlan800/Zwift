import * as THREE from 'three';
import { U } from './shared.js';
import { edgeAt } from './lifeutil.js';
import { mulberry32 } from './heightfield.js';

// ---------------------------------------------------------------------------------------------
// People out and about, and their dogs. This file decides who is where: they walk the pavements on both sides of the real road
// edges, some stand chatting or look at their phone, some cross at the zebra crossings (traffic stops for them).
// How they look and move is in src/people (humans.js draws them, crowd.js picks clothes, walk and where they look; dogs.js draws the dogs).
// ---------------------------------------------------------------------------------------------

export const WALKERS = { low: 18, medium: 34, high: 56 };
export const DOGS = { low: 3, medium: 6, high: 10 };

export function createPeople(scene, graph, features, cfg, ctx = {}) {
  const traffic = ctx.traffic || null, { humans, crowd, dogs } = ctx;
  const crossings = (traffic && traffic.crossings) || ctx.crossings || [];
  const nWalk = WALKERS[cfg.tier];
  const nDog = DOGS[cfg.tier];
  const nCross = crossings.length * 2;
  const N = nWalk + nCross;
  const rnd = mulberry32(777);
  const R_SPAWN = [50, 210], R_DESPAWN = 250;
  let clock = 0, seed = 1;

  // ---- paved edges grid
  const G = graph.G, grid = new Map(), gk = graph.gk;
  for (const e of graph.edges) {
    if (!(e.road._pave > 0) || e.road._verge > 0 || e.len < 8) continue;   // paved footways only (no grass verges)
    const m = e.n >> 1, k = gk(Math.floor(e.x[m] / G), Math.floor(e.z[m] / G));
    let a = grid.get(k); if (!a) { a = []; grid.set(k, a); } a.push(e);
  }

  // the lead is a strip from hand to collar that sags as much as it has length to spare
  const lead = (() => {
    const geo = new THREE.InstancedBufferGeometry(), p = [], ix = [], n = 10; for (let i = 0; i <= n; i++) { p.push(-1, 0, i / n, 1, 0, i / n); if (i) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setIndex(ix); const A = new THREE.InstancedBufferAttribute(new Float32Array(nDog * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(nDog * 3), 3); geo.setAttribute('aA', A); geo.setAttribute('aB', B); geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: `attribute vec4 aA; attribute vec3 aB; void main() { float t = position.z; vec3 p = mix(aA.xyz, aB, t); p.y -= aA.w * 4.0 * t * (1.0 - t); vec4 a = projectionMatrix * viewMatrix * vec4(p, 1.0);
      vec4 q = viewMatrix * vec4(p, 1.0), e = viewMatrix * vec4(p + (aB - aA.xyz), 1.0); vec2 d = normalize((e.xy - q.xy) + 1e-5); q.xy += vec2(-d.y, d.x) * position.x * 0.0065; gl_Position = projectionMatrix * q; }`, fragmentShader: 'void main() { gl_FragColor = vec4(0.03, 0.027, 0.025, 1.0); }' });
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.name = 'leads'; scene.add(mesh); return { mesh, geo, A, B };
  })();

  const peds = [];
  for (let i = 0; i < N; i++) {
    peds.push({ on: false, cross: i >= nWalk, a: null, e: null, dir: 1, s: 0, side: 1, off: 0, sp: 1.3, x: 0, y: 0, z: 0, yaw: 0, stand: 0, dog: null, state: 0, t: 0, cx: 0, ax: 0, az: 0, bx: 0, bz: 0, ci: 0, tx: 0, tz: 1, v: 0, sx: 0, sz: 0, lx: 0, lz: 0, nx: undefined, cut: 0, ev: 0, want: 0 });
  }
  const out = { x: 0, y: 0, z: 0, tx: 0, tz: 1, sl: 0, cap: 99, i: 0 };
  // height of what is under foot, measured from the middle of the road: pavement where there is one, the side road's surface where it stops
  const lift = ctx.lift || (() => 0.06), ground = ctx.ground || ((x, z, y) => y + 0.06), STEP = 0.7;
  function footing(e, side, i, x, y, z) { const k = e.road._kept && e.road._kept[side], q = e.first + i; return k && k[q] && k[q + 1] ? lift(e.road) + 0.12 : ground(x, z, y) - y; }
  const settle = (up, want, dt) => (up == null || !(dt > 0) ? want : up + Math.max(-STEP * dt, Math.min(STEP * dt, want - up)));

  // where spectators stand: walkers turn back before they get there
  const taken = new Set(), CELL = 1.2, ck = (x, z) => Math.round(x / CELL) * 100003 + Math.round(z / CELL);
  function keepClear(xs, zs, n) { for (let i = 0; i < n; i++) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) taken.add(ck(xs[i] + a * CELL, zs[i] + b * CELL)); }
  function crowded(p, s) { if (!taken.size) return false; edgeAt(p.e, p.dir, Math.min(p.e.len, s), out); const lat = p.dir * p.side * p.off; return taken.has(ck(out.x + out.tz * lat, out.z - out.tx * lat)); }

  // a new person: body, clothes and walk come from the cast
  function enter(p) { p.sp = 1.05 + rnd() * 0.45; p.v = 0; p.up = null; p.a = humans ? humans.claim() : null; if (p.a) crowd.walker(p.a, p.idx, seed++, clock); }
  function leave(p) { p.on = false; if (p.a) humans.release(p.a); p.a = null; if (p.dog) { dogs.release(p.dog); p.dog = null; } }
  function giveDog(p) { const g = dogs && dogs.claim(); if (!g) return; p.dog = g; g.fresh = true; g.ahead = 0.45 + rnd() * 0.4; g.side = 0.40 + rnd() * 0.14; }      // on the left: the lead is in the left hand
  const offsetFor = (e) => e.w * 0.5 + (e.road._verge || 0) + (e.road._pave || 2) * (0.35 + rnd() * 0.3);
  const sideFor = (e) => e.road._paveSide || (rnd() < 0.5 ? 1 : -1); // side in the road polyline frame (+ = left of polyline direction)

  // seeding: any paved edge in the cells around the camera (so the crowd is visible immediately), town-centre first
  function pickNear(cx, cz) {
    const k = Math.ceil(120 / G), gx = Math.floor(cx / G), gz = Math.floor(cz / G);
    let pick = null, n = 0;
    for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) {
      const l = grid.get(gk(gx + i, gz + j)); if (!l) continue;
      for (const e of l) { const w = e.road._tc ? 4 : 1; n += w; if (rnd() * n < w) pick = e; }
    }
    return pick;
  }
  function pickEdge(cx, cz, seed) {
    if (seed) { const e = pickNear(cx, cz); if (e) return e; }
    for (let t = 0; t < 14; t++) {
      const a = rnd() * 6.283, r = seed ? 20 + rnd() * 100 : R_SPAWN[0] + rnd() * (R_SPAWN[1] - R_SPAWN[0]);
      const list = grid.get(gk(Math.floor((cx + Math.cos(a) * r) / G), Math.floor((cz + Math.sin(a) * r) / G)));
      if (list && list.length) {
        // town-centre streets are busier: weight them
        for (let k = 0; k < 3; k++) { const e = list[(rnd() * list.length) | 0]; if (e.road._tc || rnd() < 0.5) return e; }
        return list[(rnd() * list.length) | 0];
      }
    }
    return null;
  }

  function spawnWalker(p, cx, cz, seed) {
    const e = pickEdge(cx, cz, seed);
    if (!e) return false;
    p.e = e; p.dir = rnd() < 0.5 ? 1 : -1; p.s = rnd() * e.len; p.side = sideFor(e);
    p.off = offsetFor(e);
    edgeAt(e, p.dir, p.s, out);
    if (seed) {   // slide along the edge until the person stands 18-120 m from the camera
      let ok = false;
      for (let t = 0; t < 10 && !ok; t++) {
        p.s = rnd() * e.len; edgeAt(e, p.dir, p.s, out);
        const dd = Math.hypot(out.x - cx, out.z - cz); ok = dd > 18 && dd < 120;
      }
      if (!ok) return false;
    }
    const x = out.x + out.tz * p.dir * p.side * p.off, z = out.z - out.tx * p.dir * p.side * p.off;
    const d = Math.hypot(x - cx, z - cz);
    if (d < (seed ? 12 : R_SPAWN[0] * 0.8)) return false;
    if (crowded(p, p.s) || crowded(p, p.s + 3)) return false;
    enter(p); p.on = true; p.stand = 0; p.state = 0; p.back = -9; p.x = x; p.z = z; p.sx = p.sz = p.ev = p.want = 0; p.nx = undefined; p.dog = null; p.fy = undefined;
    // chatting pair in the centre (second person is the next free walker slot)
    if (e.road._tc && rnd() < 0.3) {
      p.stand = 1; p.t = 0; p.fy = Math.atan2(out.tx, out.tz);
      const q = peds.find((o) => !o.on && !o.cross && o !== p);
      if (q) { q.e = e; q.dir = p.dir; q.side = p.side; q.off = p.off; q.s = Math.min(e.len - 0.3, p.s + 0.95); enter(q); q.on = true; q.stand = 1; q.sx = q.sz = q.ev = q.want = 0; q.nx = undefined; q.dog = null; q.fy = p.fy + Math.PI; q.t = 0; if (p.a) crowd.standing(p.a, 'talk'); if (q.a) crowd.standing(q.a, 'listen'); }
    }
    else if (e.road._tc && rnd() < 0.12) { p.stand = 1; p.t = 0; p.fy = rnd() * 6.283; if (p.a) crowd.standing(p.a, 'text'); if (rnd() < 0.4) giveDog(p); }
    else if (rnd() < nDog / Math.max(1, nWalk) * 1.4) giveDog(p);
    return true;
  }
  peds.forEach((p, i) => { p.idx = i; });

  // where the walking line runs: beside the road, straight on past its ends where a corner has to be rounded
  function line(p) { edgeAt(p.e, p.dir, p.s, out); const over = p.s < 0 ? p.s : Math.max(0, p.s - p.e.len), lat = p.dir * p.side * p.off + p.ev; p.lx = out.x + out.tx * over + out.tz * lat; p.lz = out.z + out.tz * over - out.tx * lat; }
  const e1 = { ...out }, e2 = { ...out };
  // the next stretch of pavement, and where the two walking lines meet
  function plan(p) {
    const e = p.e, node = graph.nodes[p.dir > 0 ? e.b : e.a], opts = []; p.nx = null; p.cut = 0;
    for (const c of node.out) if (c.e !== e && c.e.road._pave > 0 && !(c.e.road._verge > 0) && c.e.len >= 8) opts.push(c);
    if (!opts.length) return; const c = opts[(rnd() * opts.length) | 0], side = c.e.road._paveSide || p.side * p.dir * c.dir, off = offsetFor(c.e), a = p.dir * p.side * p.off, b = c.dir * side * off;
    edgeAt(e, p.dir, e.len, e1); edgeAt(c.e, c.dir, 0, e2); const dx = e2.x + e2.tz * b - e1.x - e1.tz * a, dz = e2.z - e2.tx * b - e1.z + e1.tx * a, cr = e1.tx * e2.tz - e1.tz * e2.tx; let t = 0, u = 0;
    if (Math.abs(cr) > 0.25) { t = (dx * e2.tz - dz * e2.tx) / cr; u = (dx * e1.tz - dz * e1.tx) / cr; if (t > 12 || t < -Math.min(12, e.len * 0.45) || u < -12 || u > Math.min(12, c.e.len * 0.45)) t = u = 0; }
    p.cut = t; p.nx = { e: c.e, dir: c.dir, side, off, s: u };
  }

  function walkerPos(p, dt) {
    line(p); p.tx = out.tx; p.tz = out.tz; const x0 = p.x, z0 = p.z, sl = Math.hypot(p.sx, p.sz);
    if (sl > 0) { const k = Math.max(0, 1 - 0.95 * dt / sl); p.sx *= k; p.sz *= k; }                    // still on the way over from the last pavement
    p.x = p.lx + p.sx; p.z = p.lz + p.sz; p.up = settle(p.up, footing(p.e, p.side, out.i, p.x, out.y, p.z), dt); p.y = out.y + p.up;
    p.yaw = p.stand && p.fy !== undefined ? p.fy : sl > 0.3 && dt > 0 ? Math.atan2(p.x - x0, p.z - z0) : Math.atan2(out.tx, out.tz);
  }

  function stepWalker(p, dt) {
    if (p.stand) {
      p.v = 0; p.t += dt;
      // chatters face along the road, slightly toward the shop side; gentle idle sway handled by phase 0
      return;
    }
    if (crowded(p, p.s + 2.5)) {
      if (clock - p.back < 3) { p.v = 0; return; }                    // hemmed in: wait a moment
      p.back = clock; p.dir = -p.dir; p.s = p.e.len - p.s; p.nx = undefined;
    }
    if (p.nx === undefined) plan(p);
    p.v = p.sp; p.s += p.sp * dt * (Math.hypot(p.sx, p.sz) > 0.3 ? 0.4 : 1);
    if (p.s >= p.e.len + p.cut) {
      const c = p.nx; if (c) { p.e = c.e; p.dir = c.dir; p.side = c.side; p.off = c.off; p.s = c.s; } else { p.dir = -p.dir; p.s = 0; p.side = p.e.road._paveSide || p.side; /* turn round, stay on the same polyline side */ }
      p.nx = undefined; line(p); p.sx = p.x - p.lx; p.sz = p.z - p.lz; if (Math.hypot(p.sx, p.sz) > 14) p.sx = p.sz = 0;
    }
  }

  // whoever meets or overtakes somebody moves over in good time, and round a dog
  function makeRoom(dt) {
    for (const p of peds) {
      if (!p.on || p.cross || p.stand) continue; let w = 0;
      const past = (x, z, r, share) => { const dx = x - p.x, dz = z - p.z, a = dx * p.tx + dz * p.tz; if (a < -0.4 || a > 4) return; const b = dx * p.tz - dz * p.tx, gap = r - Math.abs(b); if (gap > 0) w -= (b === 0 ? 1 : Math.sign(b)) * gap * share * (a > 3 ? 4 - a : 1); };
      for (const q of peds) { if (q === p || !q.on || Math.abs(q.x - p.x) > 5 || Math.abs(q.z - p.z) > 5) continue; past(q.x, q.z, 0.85, q.cross || q.stand ? 1 : 0.7); if (q.dog && !q.dog.fresh) past(q.dog.x, q.dog.z, 0.7, 1); }
      p.want = Math.max(-0.65, Math.min(0.65, w)); p.ev += Math.max(-0.75 * dt, Math.min(0.75 * dt, p.want - p.ev));
    }
  }

  // crossers: wait on one kerb, cross when no car is close, linger, return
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
      if (p.t <= 0 && !(traffic && traffic.carNear(c.x, c.z, 16))) { p.state = 1; p.cx = 0; }
    } else if (p.state === 1) { // crossing
      const L = Math.hypot(p.bx - p.ax, p.bz - p.az);
      p.cx += 1.3 * dt / L; p.v = 1.3;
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
  function update(dt, camPos, riderPos, riderYaw, riderSpeed, paused, people = 0) {      // people: the clock everybody moves by (main.js)
    clock = people;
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
    const sx = Math.sin(g.yaw), sz = Math.cos(g.yaw), F = 0.20 * g.size, B = -0.32 * g.size, h = (k, l) => { const x1 = g.x + sx * l, z1 = g.z + sz * l; edgeAt(o.e, o.dir, o.s + (x1 - o.x) * o.tx + (z1 - o.z) * o.tz, out); g[k] = settle(g[k], footing(o.e, o.side, out.i, x1, out.y, z1), dt); return out.y + g[k]; }, hf = h('up', F), hb = h('up2', B);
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
