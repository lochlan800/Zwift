import * as THREE from 'three';
import { patchMaterial, U } from './shared.js';
import { edgeAt, setPose, depthMaterialFor } from './lifeutil.js';
import { dogGeometry, DOG_PARS, DOG_NORMAL, DOG_BEGIN } from './bodies.js';
import { mulberry32 } from './heightfield.js';

// ---------------------------------------------------------------------------------------------
// People out and about, and their dogs. This file decides who is where: they walk the pavements on both sides of the real road
// edges, some stand chatting or look at their phone, some cross at the zebra crossings (traffic stops for them).
// How they look and move is in src/people (humans.js draws them, crowd.js picks clothes, walk and where they look).
// ---------------------------------------------------------------------------------------------

export const WALKERS = { low: 18, medium: 34, high: 56 };
const DOGS = [['#7a5a35', '#e6dcc4'], ['#1a1a1a', '#6b6b6b'], ['#c9a46a', '#efe3c8'], ['#3b2a1f', '#8c6a45'], ['#e4ded2', '#bfb6a4']];
const col3 = (h) => new THREE.Color(h);

export function createPeople(scene, graph, features, cfg, ctx = {}) {
  const traffic = ctx.traffic || null, { humans, crowd } = ctx;
  const crossings = (traffic && traffic.crossings) || ctx.crossings || [];
  const nWalk = WALKERS[cfg.tier];
  const nDog = cfg.tier === 'low' ? 3 : cfg.tier === 'medium' ? 6 : 10;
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

  // dogs: one instanced mesh, legs moved in the vertex shader; the lead is a strip from hand to collar that sags in the middle
  const dogMesh = (() => {
    const geo = dogGeometry(), mesh = new THREE.InstancedMesh(geo, null, nDog); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); const attrs = {};
    for (const [k, n] of [['aMisc', 4], ['aShirt', 3], ['aTrou', 3]]) { attrs[k] = new THREE.InstancedBufferAttribute(new Float32Array(nDog * n), n); attrs[k].setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, attrs[k]); }
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
    patchMaterial(mat, { key: 'dogs', vertexPars: DOG_PARS, vertex: { beginnormal_vertex: DOG_NORMAL, begin_vertex: DOG_BEGIN }, fragmentPars: 'flat varying vec3 vMatCol; flat varying float vRough;',
      fragment: { color_fragment: 'diffuseColor.rgb *= vMatCol;', roughnessmap_fragment: 'float roughnessFactor = vRough;' } });
    mesh.material = mat; mesh.customDepthMaterial = depthMaterialFor(DOG_PARS, DOG_BEGIN, DOG_NORMAL, {});
    mesh.frustumCulled = false; mesh.castShadow = cfg.tier !== 'low'; mesh.receiveShadow = true; mesh.count = 0; mesh.name = 'dogs'; scene.add(mesh); return { mesh, attrs };
  })();
  const lead = (() => {
    const geo = new THREE.InstancedBufferGeometry(), p = [], ix = [], n = 10; for (let i = 0; i <= n; i++) { p.push(-1, 0, i / n, 1, 0, i / n); if (i) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setIndex(ix); const A = new THREE.InstancedBufferAttribute(new Float32Array(nDog * 3), 3), B = new THREE.InstancedBufferAttribute(new Float32Array(nDog * 3), 3); geo.setAttribute('aA', A); geo.setAttribute('aB', B); geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: `attribute vec3 aA; attribute vec3 aB; void main() { float t = position.z; vec3 p = mix(aA, aB, t); p.y -= 0.16 * 4.0 * t * (1.0 - t); vec4 a = projectionMatrix * viewMatrix * vec4(p, 1.0);
      vec4 q = viewMatrix * vec4(p, 1.0), e = viewMatrix * vec4(p + (aB - aA), 1.0); vec2 d = normalize((e.xy - q.xy) + 1e-5); q.xy += vec2(-d.y, d.x) * position.x * 0.0055; gl_Position = projectionMatrix * q; }`, fragmentShader: 'void main() { gl_FragColor = vec4(0.03, 0.027, 0.025, 1.0); }' });
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.name = 'leads'; scene.add(mesh); return { mesh, geo, A, B };
  })();

  const peds = [];
  for (let i = 0; i < N; i++) {
    peds.push({ on: false, cross: i >= nWalk, a: null, e: null, dir: 1, s: 0, side: 1, off: 0, sp: 1.3, x: 0, y: 0, z: 0, yaw: 0, stand: 0, dog: -1, state: 0, t: 0, cx: 0, ax: 0, az: 0, bx: 0, bz: 0, ci: 0, tx: 0, tz: 1, v: 0 });
  }
  const dogs = [];
  for (let i = 0; i < nDog; i++) dogs.push({ on: false, owner: -1, ph: rnd() * 6.28, x: 0, y: 0, z: 0, yaw: 0, scale: 1, c1: col3('#7a5a35'), c2: col3('#e6dcc4') });
  const out = { x: 0, y: 0, z: 0, tx: 0, tz: 1, sl: 0, cap: 99, i: 0 };
  // height of what is under foot, measured from the middle of the road: pavement where there is one, the side road's surface where it stops
  const lift = ctx.lift || (() => 0.06), ground = ctx.ground || ((x, z, y) => y + 0.06), STEP = 0.7;
  function footing(e, side, i, x, y, z) { const k = e.road._kept && e.road._kept[side], q = e.first + i; return k && k[q] && k[q + 1] ? lift(e.road) + 0.12 : ground(x, z, y) - y; }
  const settle = (up, want, dt) => (up == null || !(dt > 0) ? want : up + Math.max(-STEP * dt, Math.min(STEP * dt, want - up)));

  // a new person: body, clothes and walk come from the cast
  function enter(p) { p.sp = 1.05 + rnd() * 0.45; p.v = 0; p.up = null; p.a = humans ? humans.claim() : null; if (p.a) crowd.walker(p.a, p.idx, seed++, clock); }
  function leave(p) { p.on = false; if (p.a) humans.release(p.a); p.a = null; if (p.dog >= 0) { dogs[p.dog].on = false; p.dog = -1; } }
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
    enter(p); p.on = true; p.stand = 0; p.state = 0; p.dog = -1; p.fy = undefined;
    // chatting pair in the centre (second person is the next free walker slot)
    if (e.road._tc && rnd() < 0.3) {
      p.stand = 1; p.t = 0; p.fy = Math.atan2(out.tx, out.tz);
      const q = peds.find((o) => !o.on && !o.cross && o !== p);
      if (q) { q.e = e; q.dir = p.dir; q.side = p.side; q.off = p.off; q.s = Math.min(e.len - 0.3, p.s + 0.95); enter(q); q.on = true; q.stand = 1; q.dog = -1; q.fy = p.fy + Math.PI; q.t = 0; if (p.a) crowd.standing(p.a, 'talk'); if (q.a) crowd.standing(q.a, 'listen'); }
    }
    else if (e.road._tc && rnd() < 0.12) { p.stand = 1; p.t = 0; p.fy = rnd() * 6.283; if (p.a) crowd.standing(p.a, 'text'); }
    else if (rnd() < nDog / Math.max(1, nWalk) * 1.4) {
      const di = dogs.findIndex((g) => !g.on);
      if (di >= 0) { const g = dogs[di]; g.on = true; g.owner = p.idx; p.dog = di; const dc = DOGS[(rnd() * DOGS.length) | 0]; g.c1.set(dc[0]); g.c2.set(dc[1]); g.breed = (rnd() * 3) | 0; g.scale = g.breed === 1 ? 0.72 + rnd() * 0.1 : g.breed === 2 ? 0.85 + rnd() * 0.1 : 1.0 + rnd() * 0.12; }
    }
    return true;
  }
  peds.forEach((p, i) => { p.idx = i; });

  function walkerPos(p, dt) {
    edgeAt(p.e, p.dir, p.s, out);
    p.tx = out.tx; p.tz = out.tz;
    const lat = p.dir * p.side * p.off;
    p.x = out.x + out.tz * lat; p.z = out.z - out.tx * lat; p.up = settle(p.up, footing(p.e, p.side, out.i, p.x, out.y, p.z), dt); p.y = out.y + p.up;
    p.yaw = p.stand && p.fy !== undefined ? p.fy : Math.atan2(out.tx, out.tz);
  }

  function stepWalker(p, dt) {
    if (p.stand) {
      p.v = 0; p.t += dt;
      // chatters face along the road, slightly toward the shop side; gentle idle sway handled by phase 0
      return;
    }
    p.v = p.sp;
    p.s += p.sp * dt;
    if (p.s >= p.e.len) {
      const e = p.e, node = graph.nodes[p.dir > 0 ? e.b : e.a];
      const opts = [];
      for (const c of node.out) if (c.e !== e && c.e.road._pave > 0 && !(c.e.road._verge > 0) && c.e.len >= 8) opts.push(c);
      if (!opts.length) { p.dir = -p.dir; p.s = 0; p.side = p.e.road._paveSide || p.side; /* turn round, stay on the same polyline side */ }
      else { const c = opts[(rnd() * opts.length) | 0]; const tl = p.side * p.dir; p.e = c.e; p.dir = c.dir; p.s = 0; p.off = offsetFor(c.e); p.side = c.e.road._paveSide || tl * c.dir; }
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
    if (jumped) { for (const q of peds) if (!q.cross && q.on) leave(q); for (const g of dogs) g.on = false; }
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
    // tell the bodies where they are; people at a crossing only exist while it is within sight
    live = 0;
    for (const p of peds) {
      if (!p.on) continue;
      if (p.cross) { const c = crossings[p.ci], dx = c.x - camP.x, dz = c.z - camP.z, far = dx * dx + dz * dz > 260 * 260; if (far) { if (p.a) { humans.release(p.a); p.a = null; } continue; } if (!p.a && humans) { p.a = humans.claim(); if (p.a) crowd.walker(p.a, p.idx, seed++, clock); } }
      if (p.a) { crowd.stroll(p.a, clock, p.x, p.y, p.z, p.yaw, paused ? 0 : p.v); live++; }
    }
    // dogs trot a little ahead of their owner and to the left, on the lead
    const dA = dogMesh.mesh.instanceMatrix.array, aD = dogMesh.attrs;
    for (let i = 0; i < nDog; i++) {
      const g = dogs[i]; if (!g.on) continue;
      const o = peds[g.owner];
      if (!o.on || o.dog !== i) { g.on = false; continue; }
      g.x = o.x + o.tx * 1.05 + o.tz * 0.32; g.z = o.z + o.tz * 1.05 - o.tx * 0.32; g.yaw = o.yaw;
      edgeAt(o.e, o.dir, Math.min(o.e.len, o.s + 1.05), out); g.up = settle(g.owned === o ? g.up : null, footing(o.e, o.side, out.i, g.x, out.y, g.z), dt); g.owned = o; g.y = out.y + g.up; if (dt > 0) g.ph += o.sp * dt * 4.8;
      setPose(dA, dl * 16, g.x, g.y, g.z, g.yaw, 0);
      const o4 = dl * 4, o3 = dl * 3;
      aD.aMisc.array[o4] = g.ph; aD.aMisc.array[o4 + 1] = 1; aD.aMisc.array[o4 + 2] = g.scale; aD.aMisc.array[o4 + 3] = g.breed || 0;
      aD.aShirt.array[o3] = g.c1.r; aD.aShirt.array[o3 + 1] = g.c1.g; aD.aShirt.array[o3 + 2] = g.c1.b;
      aD.aTrou.array[o3] = g.c2.r; aD.aTrou.array[o3 + 1] = g.c2.g; aD.aTrou.array[o3 + 2] = g.c2.b;
      if (o.a && humans.hand(o.a, 'L', hand)) { lead.A.setXYZ(dl, hand.x, hand.y, hand.z); lead.B.setXYZ(dl, g.x + Math.sin(g.yaw) * 0.27 * g.scale, g.y + 0.56 * g.scale, g.z + Math.cos(g.yaw) * 0.27 * g.scale); } else { lead.A.setXYZ(dl, g.x, g.y, g.z); lead.B.setXYZ(dl, g.x, g.y, g.z); }
      dl++;
    }
    dogMesh.mesh.count = dl; dogMesh.mesh.instanceMatrix.needsUpdate = true; for (const k in aD) aD[k].needsUpdate = true;
    lead.geo.instanceCount = dl; lead.mesh.visible = dl > 0; lead.A.needsUpdate = true; lead.B.needsUpdate = true;
  }
  return { update, count: () => live, dogCount: () => dogMesh.mesh.count, peds, dogs };
}
