import * as THREE from 'three';
import { U } from './shared.js';
import { buildGraph, edgeAt, curveLimit, buildCrossings, BUS_NAMES } from './lifeutil.js';
import { mulberry32 } from './heightfield.js';

// ---------------------------------------------------------------------------------------------
// Moving traffic: cars, vans and small buses on the real road graph, driving on the LEFT.
// This file decides where every vehicle is and which lights are on; src/cars/cars.js draws them.
// ---------------------------------------------------------------------------------------------

export function createTraffic(scene, features, hf, cfg, ctx = {}) {
  const graph = buildGraph(features);
  const crossings = ctx.crossings || buildCrossings(ctx.tc);
  const held = [...crossings], fixed = held.length;            // places where cars wait while somebody is on the road: the zebra crossings, then side streets somebody walks over
  const quiet = !!ctx.quiet;                                  // one lonely road (the heart rate ride): a car now and then, no buses
  const nCars = quiet ? 5 : cfg.tier === 'low' ? 14 : cfg.tier === 'medium' ? 26 : 38;
  const nBus = quiet ? 0 : cfg.tier === 'low' ? 2 : cfg.tier === 'medium' ? 3 : 4;
  const N = nCars + nBus;
  const R_SPAWN = quiet ? [360, 470] : [110, 380], R_DESPAWN = quiet ? 550 : 470;   // (quiet: one sees far, and a driver who passes the rider must know what is coming)

  const fleet = ctx.fleet, types = fleet.types;

  // ---- headlight pools on the road (one instanced additive quad per vehicle; only drawn when lights are on)
  const poolGeo = new THREE.PlaneGeometry(1, 1); poolGeo.rotateX(-Math.PI / 2); poolGeo.translate(0, 0, 0.5);
  const poolMat = new THREE.ShaderMaterial({
    uniforms: { uK: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, fog: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uK; varying vec2 vUv;
      void main() { float t = 1.0 - vUv.y; float x = abs(vUv.x - 0.5) * 2.0;
        float a = smoothstep(0.35 + 0.65 * t, 0.15 * t, x) * pow(1.0 - t, 1.6) * smoothstep(0.0, 0.06, t);
        gl_FragColor = vec4(vec3(1.0, 0.9, 0.72) * a * 0.42 * uK, 1.0); }`,
  });
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, N);
  pools.instanceMatrix.setUsage(THREE.DynamicDrawUsage); pools.frustumCulled = false; pools.count = 0; pools.renderOrder = 2; pools.name = 'traffic-headlight-pools';
  scene.add(pools);
  const _pm = new THREE.Matrix4(), _pq = new THREE.Quaternion(), _pe = new THREE.Euler(0, 0, 0, 'YXZ'), _ps = new THREE.Vector3(), _pp = new THREE.Vector3();
  const nodeRes = new Map();          // junction node -> { id: vehicle index, t: seconds left }
  let blinkT = 0, darkK = 0, lightsWanted = false;
  const AHEAD = 0.6;   // seconds: how long before a touch that nobody can avoid a vehicle turns see-through
  // rider interaction output, read by main.js each frame: lateral shift (m, negative = towards the road centre) and a speed cap (m/s)
  const riderCtl = { shift: 0, cap: Infinity, passing: null, blockedT: 0, applied: 0 };

  // ---- vehicles (pool)
  const rnd = mulberry32(4242);
  const veh = [];
  for (let i = 0; i < N; i++) {
    veh.push({ on: false, bus: i >= nCars, type: 0, e: null, dir: 1, s: 0, off: 0, offT: 0, v: 0, vf: 1, x: 0, y: 0, z: 0, yaw: 0, pitch: 0,
      bx: 0, bz: 0, byaw: 0, len: 4, hw: 0.9, half: 0.9, high: 1.5, gone: 0, spin: 0, steer: 0, lod: 2, c: null, c2: null, seed: 0, stall: 0, ghost: 0, stop: 0, stopped: new Set(), lastStopE: -1, overtaking: false, slot: -1, idx: i,
      next: null, nextFor: null, turn: 0, indT: 0, indDir: 0, brakeT: 0, prevV: 0, res: -1, lights: false, lightsT: 0, wasStopped: false, flags: 0 });
  }
  // bus stops: a few along named main roads (one is on mid High Street, where the shelter is)
  const stops = [];
  for (const e of graph.edges) {
    if (!e.bus || e.len < 40 || !(BUS_NAMES.has(e.name))) continue;
    if (hashI(e.id) % 4 === 0 || (e.name === 'High Street')) stops.push({ e, s: e.len * 0.5 });
  }
  function hashI(i) { return (Math.imul(i, 2654435761) >>> 0) >>> 3; }

  const out = { x: 0, y: 0, z: 0, tx: 0, tz: 1, sl: 0, cap: 99 };
  const camP = new THREE.Vector3();
  const rider = { x: 0, z: 0, yaw: 0, v: 0, hw: 0.3, len: 1.8 };
  let timeSpawn = 0;

  // The other riders (src/ride/others.js). pack: those near you, { x, z, tx, tz, v }. While they are about, the side of the road they ride on is kept free of
  // cars, as at a race: nobody starts on it and nobody turns into it. race: { line: the way there, on(): whether that holds now, back(): whether it is ridden the other way }
  let pack = [], ways = null; const race = ctx.race || null, WALKED = 1, BACK = 2;
  /** which way the ride goes along every street: 1 from a to b, 2 from b to a, 3 both */
  function waysOf(line) {
    const to = new Uint8Array(graph.edges.length), G = 12, grid = new Map(), key = (x, z) => Math.round(x / G) * 100003 + Math.round(z / G), p = new THREE.Vector3(), o = { x: 0, y: 0, z: 0, tx: 0, tz: 1, sl: 0, cap: 99 };
    for (let s = 0; s < line.length; s += 4) { line.at(s, p); const h = line.heading(s), k = key(p.x, p.z), c = grid.get(k), q = { x: p.x, y: p.y, z: p.z, tx: Math.sin(h), tz: Math.cos(h) }; if (c) c.push(q); else grid.set(k, [q]); }
    graph.edges.forEach((e, i) => {
      let there = 0, back = 0; const reach = Math.max(4, e.w * 0.5 + 1);
      for (const f of [0.2, 0.5, 0.8]) {
        edgeAt(e, 1, e.len * f, o); let a = 0, b = 0;
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const c = grid.get(key(o.x + i * G, o.z + j * G)); if (c) for (const q of c) { if (Math.abs(q.y - o.y) > 3 || Math.hypot(q.x - o.x, q.z - o.z) > reach) continue; const d = q.tx * o.tx + q.tz * o.tz; if (d > 0.8) a = 1; else if (d < -0.8) b = 1; } }
        there += a; back += b;
      }
      to[i] = (there > 1 ? WALKED : 0) | (back > 1 ? BACK : 0);
    });
    return to;
  }
  function closed(e, dir) { if (!race || !race.on()) return false; if (!ways) ways = waysOf(race.line); return !!(ways[e.id] & ((dir > 0) !== race.back() ? WALKED : BACK)); }

  function pickEdge(map, cx, cz) {
    const G = graph.G;
    for (let t = 0; t < 10; t++) {
      const a = rnd() * Math.PI * 2, r = R_SPAWN[0] + rnd() * (R_SPAWN[1] - R_SPAWN[0]);
      const gx = Math.floor((cx + Math.cos(a) * r) / G), gz = Math.floor((cz + Math.sin(a) * r) / G);
      const list = map.get(graph.gk(gx, gz));
      if (list && list.length) return list[(rnd() * list.length) | 0];
    }
    return null;
  }
  function laneOff(e) { return Math.min(2.0, Math.max(1.1, e.w * 0.26)); }

  // pick an edge near a point 70-210 m ahead of the rider so traffic is always visible on the street being ridden
  function pickAhead(map) {
    const G = graph.G, ah = 70 + rnd() * 140, lat = (rnd() - 0.5) * 50;
    const px = rider.x + Math.sin(rider.yaw) * ah + Math.cos(rider.yaw) * lat, pz = rider.z + Math.cos(rider.yaw) * ah - Math.sin(rider.yaw) * lat;
    let best = null, bd = 60;
    const cx = Math.floor(px / G), cz = Math.floor(pz / G);
    for (let ax = -1; ax <= 1; ax++) for (let az = -1; az <= 1; az++) {
      const list = map.get(graph.gk(cx + ax, cz + az)); if (!list) continue;
      for (const e of list) { const m = e.n >> 1, d = Math.hypot(e.x[m] - px, e.z[m] - pz); if (d < bd && rnd() < 0.7) { bd = d; best = e; } }
    }
    return best;
  }
  function spawn(v, cx, cz) {
    if (quiet && veh.some((o) => o.on && o.overtaking)) return false;   // (nobody comes towards a driver who is out passing)
    const ahead = !quiet && rnd() < 0.55 && rider.v >= 0;
    const e = (ahead && pickAhead(v.bus ? graph.busGrid : graph.grid)) || pickEdge(v.bus ? graph.busGrid : graph.grid, cx, cz);
    if (!e) return false;
    const dir = rnd() < 0.5 ? 1 : -1, s = rnd() * e.len; if (closed(e, dir)) return false;
    edgeAt(e, dir, s, out);
    const dc = Math.hypot(out.x - cx, out.z - cz);
    // never pop in right in front of the camera; ahead spawns may be much closer than the general ring
    if (dc < (ahead ? 75 : R_SPAWN[0] * 0.9) || dc > R_DESPAWN - 30) return false;
    for (const o of veh) if (o.on && o !== v && Math.hypot(o.x - out.x, o.z - out.z) < 16) return false;
    v.on = true; v.e = e; v.dir = dir; v.s = s;
    v.off = laneOff(e); v.offT = v.off; v.offV = 0; v.sqT = 0; v.yaw = undefined; v.v = quiet ? e.lim * 0.8 : Math.min(e.lim * 0.6, 6); v.bx = v.bz = v.byaw = 0;
    v.stall = 0; v.ghost = 0; v.stop = 0; v.overtaking = false; v.lastStopE = -1; v.yieldR = 0;
    v.next = null; v.nextFor = null; v.turn = 0; v.indT = 0; v.brakeT = 0; v.prevV = v.v; v.res = -1; v.lights = lightsWanted; v.lightsT = 0; v.wasStopped = false; v.ghostR = 0; v.w = 0;
    const p = fleet.pick(rnd, v.bus ? 'bus' : 'moving'); v.type = p.type; v.c = p.c; v.c2 = p.c2; v.seed = p.seed; v.len = p.len; v.half = v.hw = p.half; v.high = p.high; v.vf = v.bus ? 0.9 : 0.82 + rnd() * 0.3; v.steer = 0; v.lod = 2;
    v.px = undefined;
    place(v, 0, true);
    return true;
  }

  function place(v, dt, snap) {
    const e = v.e;
    edgeAt(e, v.dir, v.s, out);
    const yaw = Math.atan2(out.tx, out.tz);
    if (snap) { v.bx = v.bz = v.byaw = 0; }
    else { const d = Math.exp(-dt * 3.5); v.bx *= d; v.bz *= d; v.byaw *= d; }
    // smooth the pose: the road polylines have corners every few metres, so the raw heading / slope / height step
    const ty = out.y + 0.06, tp = Math.atan(out.sl);
    if (snap || v.yaw === undefined) { v.y = ty; v.yaw = yaw; v.pitch = tp; }
    else {
      let dy = yaw - v.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      v.yaw += dy * (1 - Math.exp(-dt * (4 + v.v * 0.5)));
      v.pitch += (tp - v.pitch) * (1 - Math.exp(-dt * 3));
      v.y += (ty - v.y) * (1 - Math.exp(-dt * 6));
    }
    // lane offset along the smoothed heading's left vector (the raw segment normal kinks at every polyline corner)
    const o = v.off, lx = snap ? out.tz : Math.cos(v.yaw), lz = snap ? -out.tx : -Math.sin(v.yaw);
    v.x = out.x + lx * o + v.bx; v.z = out.z + lz * o + v.bz;
    // the front wheels point where the car is going
    if (snap || v.lastYaw === undefined) v.lastYaw = v.yaw;
    if (dt > 0) { const w = types[v.type].wheel, t = Math.atan((v.yaw - v.lastYaw + (v.offV || 0) * dt / 6) / dt * (w[1] - w[2]) / Math.max(1.5, v.v)); v.steer += (Math.max(-0.55, Math.min(0.55, t)) - v.steer) * Math.min(1, dt * 5); v.w += (Math.max(-1.5, Math.min(1.5, (v.yaw - v.lastYaw) / dt)) - v.w) * Math.min(1, dt * 6); v.lastYaw = v.yaw; }
    v.tx = out.tx; v.tz = out.tz;
  }

  function release(v) { if (v.res >= 0) { const r = nodeRes.get(v.res); if (r && r.id === v.idx) nodeRes.delete(v.res); v.res = -1; } }
  function despawn(v) { release(v); if (riderCtl.passing === v) riderCtl.passing = null; v.on = false; }
  // +1 right turn, -1 left turn, 0 straight on (for the indicators)
  const _t1 = { x: 0, y: 0, z: 0, tx: 0, tz: 1, sl: 0, cap: 99 }, _t2 = { x: 0, y: 0, z: 0, tx: 0, tz: 1, sl: 0, cap: 99 };
  function turnOf(v, c) {
    if (!c || c.e === v.e) return 0;
    edgeAt(v.e, v.dir, Math.max(0, v.e.len - 3), _t1); edgeAt(c.e, c.dir, Math.min(8, c.e.len * 0.5), _t2);
    const cr = _t1.tx * _t2.tz - _t1.tz * _t2.tx;      // left vector is (tz, -tx): left . t2 = -cr
    return -cr > 0.42 ? -1 : cr > 0.42 ? 1 : 0;
  }
  function nextEdge(v) {
    const e = v.e, node = graph.nodes[v.dir > 0 ? e.b : e.a];
    let best = null, tot = 0;
    const cand = node.out;
    for (let i = 0; i < cand.length; i++) {
      const c = cand[i];
      if (c.e === e && cand.length > 1) continue;
      if (v.bus && !c.e.bus) continue;
      const w = (c.e.name && c.e.name === e.name ? 2.2 : 1) * (0.6 + c.e.rank * 0.25) * (v.bus ? 1.5 : 1) * (closed(c.e, c.dir) ? 0.002 : 1);
      tot += w; cand[i]._w = w;
    }
    let r = rnd() * tot;
    for (let i = 0; i < cand.length; i++) {
      const c = cand[i];
      if (c.e === e && cand.length > 1) continue;
      if (v.bus && !c.e.bus) continue;
      r -= c._w; if (r <= 0) { best = c; break; }
    }
    return best;
  }

  /** near: the other riders near you, { x, z, tx, tz, v } each */
  function update(dt, camPos, riderPos, riderYaw, riderSpeed, paused, near = []) {
    camP.copy(camPos); pack = near;
    rider.x = riderPos.x; rider.z = riderPos.z; rider.yaw = riderYaw; rider.v = riderSpeed;
    if (dt > 0.1) dt = 0.1;
    if (paused) dt = 0;
    // crossing timers (set by people) decay
    for (const c of held) if (c.timer > 0) c.timer = Math.max(0, c.timer - dt);
    timeSpawn -= dt;
    blinkT += dt;
    for (const [k, r] of nodeRes) { r.t -= dt; if (r.t <= 0) nodeRes.delete(k); }
    // headlights: when it is dark (low sun, storm gloom) or raining, like UK drivers; hysteresis so they do not flicker
    {
      const sunI = U.uSunI ? U.uSunI.value : 6, sunY = U.uSunDir ? U.uSunDir.value.y : 1, rain = U.uRain ? U.uRain.value : 0;
      const dark = sunI < 3.4 || sunY < 0.1 || rain > 0.35, light = sunI > 4.2 && sunY > 0.14 && rain < 0.2;
      if (dark) lightsWanted = true; else if (light) lightsWanted = false;
      darkK += ((lightsWanted ? 1 : 0) - darkK) * Math.min(1, dt * 0.8);
    }
    for (let n = 0; n < N; n++) {
      const v = veh[n];
      if (!v.on) {
        if (timeSpawn <= 0 && dt > 0) { if (spawn(v, camP.x, camP.z)) timeSpawn = 0.15; }
        continue;
      }
      if (dt > 0) step(v, dt);
      if (!v.on) { despawn(v); continue; }
      if (race && closed(v.e, v.dir) && Math.hypot(v.x - camP.x, v.z - camP.z) > 150) { despawn(v); continue; }      // (still on their side of the road from before, and too far off for anybody to see it go)
      if (Math.hypot(v.x - camP.x, v.z - camP.z) > R_DESPAWN) { despawn(v); continue; }
      // lamps: each driver switches on/off a moment apart
      if (v.lights !== lightsWanted) { v.lightsT += dt; if (v.lightsT > 0.4 + (v.idx * 0.37 % 1) * 3) { v.lights = lightsWanted; v.lightsT = 0; } } else v.lightsT = 0;
      const acc = dt > 0 ? (v.v - v.prevV) / dt : 0; v.prevV = v.v;
      if (acc < -0.7 || (v.v < 0.3 && v.stop <= 0) || v.stop > 0) v.brakeT = 0.35; else v.brakeT = Math.max(0, v.brakeT - dt);
      let ind = v.indT > 0 ? v.indDir : v.turn;
      if (v.indT > 0) v.indT -= dt;
      const blink = (blinkT * 1.5 + v.idx * 0.31) % 1 < 0.5;
      if (v.forceFlags !== undefined) { v.flags = v.forceFlags; continue; }
      v.flags = (v.brakeT > 0 ? 1 : 0) + (ind < 0 && blink ? 2 : 0) + (ind > 0 && blink ? 4 : 0) + (v.lights ? 8 : 0) + (v.ghostR > 0 ? 16 : 0) + 32;
    }
    if (dt > 0) riderControl(dt);
    // headlight pools
    poolMat.uniforms.uK.value = darkK;
    let pc = 0;
    if (darkK > 0.02) for (const v of veh) {
      if (!v.on || !v.lights) continue;
      const dx = v.x - camP.x, dz = v.z - camP.z; if (dx * dx + dz * dz > 160 * 160) continue;
      const half = v.len * 0.5, sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
      _pp.set(v.x + sy * (half - 0.2), v.y + 0.04 + Math.sin(v.pitch) * half, v.z + cy * (half - 0.2));
      _pe.set(-v.pitch, v.yaw, 0); _pq.setFromEuler(_pe); _ps.set(v.bus ? 4.2 : 3.8, 1, v.bus ? 17 : 15);
      _pm.compose(_pp, _pq, _ps); _pm.toArray(pools.instanceMatrix.array, pc * 16); pc++;
    }
    pools.count = pc; pools.visible = pc > 0; pools.instanceMatrix.needsUpdate = true;
  }

  // The rider (auto-steered, speed from physics / a smart trainer later) overtakes slower vehicles when the other side of the
  // road is clear, and otherwise eases off and sits a few metres behind. Oncoming drivers see the rider in their lane and brake.
  // The rider's speed is NEVER changed by traffic (physics / a smart trainer decide it). Instead the rider steers round
  // slower vehicles, and drivers give way: oncoming cars brake and tuck in, the car being passed hugs the kerb,
  // right-turners wait, side-road traffic waits at the junction.
  function riderControl(dt) {
    const fx = Math.sin(rider.yaw), fz = Math.cos(rider.yaw);
    const lat = (o) => (o.x - rider.x) * fz - (o.z - rider.z) * fx;        // + = left of the rider (rider.x/z include the shift)
    const alo = (o) => (o.x - rider.x) * fx + (o.z - rider.z) * fz;
    const applied = riderCtl.applied || 0;
    const look = 10 + rider.v * 2.2;
    // vehicles in the rider's normal lane ahead (or alongside) that the rider is catching
    let P = null, pg = 1e9;
    const committed = (riderCtl.commit || 0) < -0.3;     // already out: keep treating the queue as "being passed" (hysteresis)
    for (const v of veh) {
      if (!v.on || v.tx * fx + v.tz * fz < 0.3) continue;
      const al = alo(v), la = lat(v) + applied;
      if (al < -(v.len * 0.5 + 2.5) || al - v.len * 0.5 > look) continue;
      if (Math.abs(la) > v.hw + 0.9 + (committed ? 0.6 : 0)) continue;
      if (v.v > rider.v + (committed ? 1.5 : 0.5) && al - v.len * 0.5 > (committed ? 8 : 3)) continue;   // pulling away: no need to pass
      const g = al - v.len * 0.5;
      if (g < pg) { pg = g; P = v; }
    }
    riderCtl.passing = P;
    let shift = 0;
    if (P) {
      // widest lateral need among everything we are passing (a queue), then squeeze between it and oncoming traffic
      let need = 0;
      for (const v of veh) {
        if (!v.on || v.tx * fx + v.tz * fz < 0.3) continue;
        const al = alo(v), la = lat(v) + applied;
        if (al < -(v.len * 0.5 + 2.5) || al - v.len * 0.5 > look || la < -0.8 || la > v.hw + 0.9 + 1.2) continue;
        need = Math.min(need, la - v.hw - 1.25);
      }
      shift = need;
    } else {
      // don't cut back in while something is still alongside in our lane
      for (const v of veh) {
        if (!v.on || v.tx * fx + v.tz * fz < 0.3) continue;
        const al = alo(v), la = lat(v) + applied;
        if (Math.abs(al) < v.len * 0.5 + 2.5 && Math.abs(la) < v.hw + 1.1) { shift = Math.min(applied, 0); break; }
      }
    }
    // decisive: once out, hold the widest line needed for the whole pass (no in-and-out weaving along a queue), and
    // stay out ~1.2 s after the last vehicle is clear before moving back in, in one smooth go
    let target = Math.max(-3.2, Math.min(0, shift));
    // like a real rider: only pull out when the other side of the road is clear for the whole pass. Oncoming vehicles
    // that would meet us out there (closing speed x time to get past, plus margin) block the move; if one turns up before
    // we've drawn alongside, tuck back in behind. While blocked, the vehicle ahead picks its speed up (yieldR) so it
    // stays in front of the rider instead of being ridden into (the rider's speed is never changed by traffic).
    // room on the right: never ride further out than the near edge of oncoming traffic close by, so with queues on both
    // sides (junctions) the rider filters through the gap between them instead of swinging into the oncoming cars
    let oncLim = -3.2;
    for (const o of veh) {
      if (!o.on || o.tx * fx + o.tz * fz > -0.3) continue;
      const al = alo(o), la = lat(o) + applied;
      if (la > 0.5 || al < -(o.len * 0.5 + 2) || al - o.len * 0.5 > 6 + (rider.v + o.v) * 1.6) continue;
      oncLim = Math.max(oncLim, Math.min(0, la + o.hw + 0.55));
    }
    if (P && target < -0.3) {
      const rel = Math.max(0.6, rider.v - P.v);
      const T = Math.min(10, (Math.max(0, pg) + P.len + 8) / rel);
      const alongside = pg < 1.5;
      // a vehicle stopped/crawling or held at a junction can't speed up out of the way: pass it like a real rider would
      // and let oncoming drivers hold back (they brake for a rider in their path); only an oncoming car already too close
      // to stop blocks the move
      const stuck = P.v < 3 || (P.remainJ !== undefined && P.remainJ < 30) || P.stop > 0;
      const line = Math.max(target, oncLim);                             // where we'd actually ride
      let blocked = !stuck && (quiet || line > target + 0.25);           // not enough room to pass a moving car cleanly (on the quiet road they just drive on)
      if (!blocked) for (const o of veh) {
        if (!o.on || o.tx * fx + o.tz * fz > -0.3) continue;            // oncoming only
        const al = alo(o), la = lat(o) + applied;
        if (la > 0.8 || la + o.hw + 0.4 < line - 0.35) continue;        // its near edge stays clear of our line
        const reach = stuck ? (committed ? 0 : rider.v * 1.2 + o.v * 0.7 + o.v * o.v / 9 + 6)
          : (rider.v + o.v) * (committed ? (alongside ? 0 : 2.5) : T) + (committed ? 6 : 15);
        if (al > -(o.len * 0.5 + 1) && al < reach) { blocked = true; break; }
      }
      if (blocked && (!committed || !alongside)) {
        target = 0; riderCtl.commit = 0; riderCtl.hold = 0;
        P.yieldR = 1.5;
        riderCtl.waiting = P;
        P = null;
      } else riderCtl.waiting = null;
    } else riderCtl.waiting = null;
    if (riderCtl.waiting) { /* held in behind */ }
    else if (P && target < -0.3) { riderCtl.commit = Math.min(riderCtl.commit || 0, target); riderCtl.hold = 1.2; target = riderCtl.commit; }
    else if ((riderCtl.hold || 0) > 0 && (riderCtl.commit || 0) < 0) { riderCtl.hold -= dt; target = Math.min(target, riderCtl.commit); }
    else riderCtl.commit = 0;
    target = Math.max(target, oncLim);
    riderCtl.shift = target;
    riderCtl.cap = Infinity;
    // last resort (no room to steer round, rider speed is fixed): the vehicle turns see-through and the rider rides through it. Looked at for the
    // next moment with both going on round their own bend: where the road turns, the oncoming lane lies straight in front of a rider, and still nobody is in the way
    const dy = rider.yaw - (riderCtl.yaw ?? rider.yaw), w = Math.atan2(Math.sin(dy), Math.cos(dy)) / dt; riderCtl.yaw = rider.yaw; riderCtl.w = (riderCtl.w || 0) + (Math.max(-1.5, Math.min(1.5, w)) - (riderCtl.w || 0)) * Math.min(1, dt * 6);
    for (const v of veh) {
      if (!v.on) continue;
      if (v.ghostR > 0) v.ghostR -= dt;
      const dx = v.x - rider.x, dz = v.z - rider.z, far = v.len * 0.5 + 2 + (rider.v + v.v) * AHEAD; if (dx * dx + dz * dz > far * far) continue;
      for (let t = 0; t <= AHEAD + 0.01; t += 0.1) {
        const a = rider.yaw + riderCtl.w * t * 0.5, b = v.yaw + (v.w || 0) * t * 0.5, y = v.yaw + (v.w || 0) * t, r = rider.yaw + riderCtl.w * t - y, sn = Math.abs(Math.sin(r)), cs = Math.abs(Math.cos(r));
        const ox = Math.sin(a) * rider.v * t - dx - Math.sin(b) * v.v * t, oz = Math.cos(a) * rider.v * t - dz - Math.cos(b) * v.v * t;   // the rider as seen from the vehicle, t seconds from now
        if (Math.abs(ox * Math.sin(y) + oz * Math.cos(y)) < v.len * 0.5 + 0.95 * cs + 0.45 * sn && Math.abs(ox * Math.cos(y) - oz * Math.sin(y)) < v.hw + 0.45 * cs + 0.95 * sn) { v.ghostR = 1.2; break; }
      }
    }
  }



  const fx0 = (v) => v.tx, fz0 = (v) => v.tz;
  function step(v, dt) {
    const e = v.e;
    // --- target speed
    let vt = e.lim * v.vf;
    if (v.bus) vt = Math.min(vt, 11.5);
    const left = v.dir > 0 ? e.len - v.s : v.s; // not used directly: s is distance travelled along dir
    void left;
    const remain = e.len - v.s;
    const node = graph.nodes[v.dir > 0 ? e.b : e.a];
    const junction = node.out.length >= 3;
    v.remainJ = junction ? remain : 99;
    if (remain < 40 && !(e.road.pace && node.out.length === 2)) vt = Math.min(vt, Math.sqrt((junction ? 3.5 : 6) ** 2 + 2 * 2.5 * Math.max(0, remain - 4)));
    // choose the turn early so the indicator comes on before the junction
    if (remain < 45 && v.nextFor !== e) { v.next = nextEdge(v); v.nextFor = e; v.turn = junction ? turnOf(v, v.next) : 0; }
    if (remain >= 45 && v.nextFor !== e) v.turn = 0;
    // release a junction once clear of it
    if (v.res >= 0 && v.res !== (v.dir > 0 ? e.b : e.a) && v.s > v.len + 4) release(v);
    vt = Math.min(vt, curveLimit(e, v.dir, v.s, 45, v.v));
    // a cyclist closing from behind: don't dawdle (the rider has no avoidance, so slow cars would be ridden through)
    v.closing = false; v.rAlong = 99;
    { const rdx = v.x - rider.x, rdz = v.z - rider.z, ra = rdx * fx0(v) + rdz * fz0(v);
      if (ra > 0 && ra < (quiet ? 90 : 45) && Math.abs(rdx * fz0(v) - rdz * fx0(v)) < (quiet ? 6 : 3.2) && rider.v > v.v - (quiet ? 4 : 0.5)) {
        v.closing = true; v.rAlong = ra;
        vt = Math.max(vt, Math.min(e.lim * (quiet ? 1.4 : 1.1), rider.v + (quiet ? 5 : 2.5)));
        if (v.stop > 0 && ra < 70) v.stop = 0;           // buses and cars cancel a stop in the rider's path
      } }
    // the rider is held in behind (oncoming traffic, can't pass): keep ahead of them rather than be ridden into
    if (v.yieldR > 0) {
      v.yieldR -= dt;
      const rdx = v.x - rider.x, rdz = v.z - rider.z, ra = rdx * fx0(v) + rdz * fz0(v);
      if (ra > 0 && ra < 60) { vt = Math.max(vt, rider.v + 1.8 + Math.max(0, 14 - ra) * 0.25); if (v.stop > 0) v.stop = 0; }
    }
    if (v.stop > 0) { vt = 0; v.stop -= dt; v.wasStopped = true; if (v.stop < 2) { v.indT = 0.1; v.indDir = 1; } }
    else if (v.wasStopped) { v.wasStopped = false; v.indT = 2.0; v.indDir = 1; }
    else if (v.bus) {
      for (const st of stops) {
        if (st.e !== e || v.lastStopE === e.id) continue;
        const sPos = v.dir > 0 ? st.s : e.len - st.s;
        const d = sPos - v.s;
        if (d > -1 && d < 35) { vt = Math.min(vt, Math.sqrt(2 * 2.2 * Math.max(0, d - 0.5)) + 0.4); v.indT = 0.1; v.indDir = -1; }
        if (d <= 1.0 && v.v < 0.8) { v.lastStopE = e.id; const rd = Math.hypot(rider.x - v.x, rider.z - v.z); if (rd > 90) v.stop = 6 + rnd() * 5; }
      }
    }
    // --- obstacles (cars, buses, rider): nearest in front inside a lateral window
    let gap = 1e9, bv = 0, blockRider = false, gapO = 1e9, bvO = 0, squeeze = false;
    const fx = v.tx, fz = v.tz;
    const lookRange = 14 + v.v * 1.8;
    {
      for (let n = -2; n < N; n++) {
        let ox, oz, ov, ohw, olen, isRider = false, oncR = false;
        if (v.ghost > 0 && n >= 0) continue; // ghost mode (deadlock breaker) only ignores other vehicles, never the rider
        if (n === -2) { // the chase camera sits behind the rider: same-direction traffic must not drive into it
          if (v.tx * Math.sin(rider.yaw) + v.tz * Math.cos(rider.yaw) < 0.5) continue;
          ox = camP.x; oz = camP.z; ov = rider.v; ohw = 1.0; olen = 1.5;
        } else if (n === -1) { ox = rider.x; oz = rider.z; ov = rider.v; ohw = rider.hw; olen = rider.len; isRider = true;
          if (v.tx * Math.sin(rider.yaw) + v.tz * Math.cos(rider.yaw) < 0.3) { ov = 0; ohw = rider.hw - 0.15; oncR = true;
            const ddx = ox - v.x, ddz = oz - v.z, al2 = ddx * fx + ddz * fz;
            // closing at both speeds: see a rider out passing early enough to brake and tuck in to the kerb
            if (al2 > -4 && al2 < Math.max(45, (v.v + rider.v) * 3.2) && Math.abs(ddx * fz - ddz * fx) < v.hw + 2.2) squeeze = true; } }   // oncoming: stop for a rider truly in its path
        else { const o = veh[n]; if (o === v || !o.on) continue; ox = o.x; oz = o.z; ov = o.v; ohw = o.hw; olen = o.len;
          if (o.tx * fx + o.tz * fz < -0.5) { const ddx = ox - v.x, ddz = oz - v.z, al2 = ddx * fx + ddz * fz;
            if (al2 > -4 && al2 < 30 && Math.abs(ddx * fz - ddz * fx) < v.hw + ohw + 1.2) squeeze = true; } }
        const dx = ox - v.x, dz = oz - v.z;
        const along = dx * fx + dz * fz;
        if (along < 0.5 || along > (oncR ? Math.max(lookRange, (v.v + rider.v) * 2.4 + 12) : lookRange) + olen) continue;
        const lat = Math.abs(dx * fz - dz * fx);
        if (lat > v.hw + ohw + 0.35) continue;
        const sameR = isRider && v.tx * Math.sin(rider.yaw) + v.tz * Math.cos(rider.yaw) > 0.3;
        const g = along - (v.len + olen) * 0.5 - (sameR ? 11 : oncR ? 4 + rider.v * 1.6 : isRider ? 4 : 0); // keep clear of the chase camera (up to ~9 m behind the rider)
        if (g < gap) { gap = g; bv = ov; blockRider = sameR; }
        if (!isRider && n >= 0 && g < gapO) { gapO = g; bvO = ov; }
      }
      // the other riders: follow whoever is in front, stop for whoever crosses, and keep to the kerb for those who come the other way
      for (const q of pack) {
        const dx = q.x - v.x, dz = q.z - v.z; if (dx > 60 || dx < -60 || dz > 60 || dz < -60) continue; const along = dx * fx + dz * fz, lat = Math.abs(dx * fz - dz * fx), way = q.tx * fx + q.tz * fz; if (along < 0.5) continue;
        if (way < -0.3 && along < Math.max(45, (v.v + q.v) * 3.2) && lat < v.hw + 1.9) squeeze = true;
        if (lat > v.hw + (way < -0.3 ? 0.42 : 0.65) || along > (way < -0.3 ? Math.max(lookRange, (v.v + q.v) * 2 + 8) : lookRange) + 1.8) continue;
        const g = along - (v.len + 1.8) * 0.5 - (way < -0.3 ? 3 + q.v : 3.5), b = way > 0.3 ? q.v : 0; if (g < gap) { gap = g; bv = b; blockRider = false; } if (g < gapO) { gapO = g; bvO = b; }
      }
      // round the corner: vehicles just onto the edge we are about to take
      let exitBlocked = false;
      if (remain < 30 && v.next && v.nextFor === e && v.next.e !== e) {
        for (const o of veh) {
          if (!o.on || o === v || o.e !== v.next.e || o.dir !== v.next.dir) continue;
          const g = remain + o.s - (v.len + o.len) * 0.5 - 1.5;
          if (g < gapO) { gapO = g; bvO = o.v; } if (g < gap) { gap = g; bv = o.v; blockRider = false; }
          if (o.s < v.len + 3 && o.v < 2) exitBlocked = true;
        }
      }
      // junctions: only one vehicle in the box at a time; wait at the line otherwise. The rider always has priority.
      const nId = v.dir > 0 ? e.b : e.a;
      if (junction && remain < 16 + v.v * 1.2 && v.res !== nId) {
        const r = nodeRes.get(nId);
        const rdx = rider.x - node.x, rdz = rider.z - node.z, rd = Math.hypot(rdx, rdz);
        const rFx = Math.sin(rider.yaw), rFz = Math.cos(rider.yaw);
        const toward = rdx * rFx + rdz * rFz < 0;                          // the junction is ahead of the rider
        const ra = (v.x - rider.x) * rFx + (v.z - rider.z) * rFz;
        const rl = (v.x - rider.x) * rFz - (v.z - rider.z) * rFx;
        const riderBehindSameWay = ((v.tx * rFx + v.tz * rFz) > 0.6 && ra > 0) || (ra > 0 && Math.abs(rl) < 3.2);   // already in front of the rider: go
        const riderComing = !riderBehindSameWay && (rd < 9 || (toward && rd < 14 + rider.v * 2.6));
        let packComing = false; for (const q of pack) { const px = q.x - node.x, pz = q.z - node.z, d = Math.hypot(px, pz); if (d > 60) continue; const ax = v.x - q.x, az = v.z - q.z, a = ax * q.tx + az * q.tz, behind = a > 0 && (v.tx * q.tx + v.tz * q.tz > 0.6 || Math.abs(ax * q.tz - az * q.tx) < 1.6); if (!behind && (d < 7 || (px * q.tx + pz * q.tz < 0 && d < 9 + q.v * 2.4))) { packComing = true; break; } }
        if ((!r || r.id === v.idx) && !riderComing && !packComing && !exitBlocked) { release(v); nodeRes.set(nId, { id: v.idx, t: 9 }); v.res = nId; }
        else {
          if (node.hw === undefined) { node.hw = 0; for (const c of node.out) node.hw = Math.max(node.hw, (c.e.w || 7) * 0.5); }
          const g = remain - v.len * 0.5 - (node.hw + 2.2);
          if (g < gap) { gap = Math.max(-1, g); bv = 0; blockRider = false; } if (g < gapO) { gapO = Math.max(-1, g); bvO = 0; } }
      }
      // zebra crossings with someone on them
      if (v.ghost <= 0) for (const c of held) {
        if (c.timer <= 0 && !c.hold) continue;
        const dx = c.x - v.x, dz = c.z - v.z;
        const along = dx * fx + dz * fz;
        if (along < 1 || along > 30) continue;
        if (Math.abs(dx * fz - dz * fx) > 6 || Math.abs(c.tx * fx + c.tz * fz) < 0.6) continue;
        const g = along - v.len * 0.5 - 3.2;
        if (g < gap) { gap = g; bv = 0; blockRider = false; } if (g < gapO) { gapO = g; bvO = 0; }
      }
    }
    if (riderCtl.passing === v && v.turn === 1 && remain < 30) { const g = remain - v.len * 0.5 - 6; if (g < gap) { gap = g; bv = 0; } if (g < gapO) { gapO = g; bvO = 0; } }
    // --- overtake a slow cyclist when the oncoming lane is clear
    const lane = laneOff(e);
    if (blockRider && gap < 24 && rider.v < v.v * 0.8 + 3 && !v.bus && !v.overtaking && v.ghost <= 0) {
      // (quiet: they go faster, so look as far as somebody coming could get to while this one passes; there is no other road they could be on)
      const vp = Math.max(e.lim * v.vf, Math.min(e.lim * 1.25, rider.v + 5)), clearOf = quiet ? Math.min(500, (vp + 18) * (48 / Math.max(1.5, vp - rider.v) + 1.5)) : 90;
      let clear = true;
      for (const o of veh) {
        if (!o.on || o === v) continue;
        const dx = o.x - v.x, dz = o.z - v.z, al = dx * fx + dz * fz;
        if (al > -10 && al < clearOf && Math.abs(dx * fz - dz * fx) < (quiet ? 240 : 9) && (o.tx * fx + o.tz * fz) < 0.3) { clear = false; break; }
      }
      if (clear) { v.overtaking = true; v.offT = -Math.max(lane + 0.55, v.hw + 1.15); v.indT = 2.2; v.indDir = 1; }   // >= ~2 m clear of rider and chase camera
    }
    if (v.overtaking) {
      const dx = rider.x - v.x, dz = rider.z - v.z, al = dx * fx + dz * fz;
      let abort = false;
      if (al > v.len * 0.5 + rider.len * 0.5 + 3) for (const o of veh) {   // something coming the other way and not yet alongside the rider: tuck back in
        if (!o.on || o === v || (o.tx * fx + o.tz * fz) > -0.3) continue;
        const ox = o.x - v.x, oz = o.z - v.z, oa = ox * fx + oz * fz;
        if (oa > 0 && oa < (quiet ? 90 : 40) && Math.abs(ox * fz - oz * fx) < (quiet ? 12 : 4)) { abort = true; break; }
      }
      if (al < -8 || Math.hypot(dx, dz) > 60 || abort) { v.overtaking = false; v.offT = lane; v.indT = 1.4; v.indDir = -1; }
    } else v.offT = (v.closing || (v.sqT = squeeze ? 2.5 : Math.max(0, (v.sqT || 0) - dt)) > 0) ? Math.max(lane, Math.min(lane + 0.9, e.w * 0.5 - v.hw - 0.05)) : lane;   // hug the kerb for a closing cyclist / oncoming car on a narrow road
    // lateral: critically damped spring (no jerky steps), speed-limited
    const wn = v.overtaking || quiet ? 2.2 : 1.4;
    v.offV = (v.offV || 0) + ((v.offT - v.off) * wn * wn - 2 * wn * (v.offV || 0)) * dt;
    const latV = v.overtaking || quiet ? 2.2 : 1.1;
    v.offV = Math.max(-latV, Math.min(latV, v.offV));
    v.off += v.offV * dt;
    // --- car following
    const follow = (g, b) => Math.max(0, b * 0.9 + (g - (2.2 + v.v * 0.45)) * 1.1);
    if (v.overtaking) {                                           // finish the pass promptly, but never into anything ahead
      vt = Math.max(vt, Math.min(e.lim * 1.25, rider.v + 5));
      if (gapO < 1e8) vt = Math.min(vt, follow(gapO, bvO));
    } else if (gap < 1e8) vt = Math.min(vt, follow(gap, bv));
    const a = vt > v.v ? (v.bus ? 1.2 : 2.0) : 6.5;
    v.v += Math.max(-a * dt, Math.min((vt > v.v ? 1 : 1) * 2.4 * dt, vt - v.v));
    if (v.v < 0) v.v = 0;
    if (v.v < 0.25 && gap < 6 && v.stop <= 0) { v.stall += dt; if (v.stall > 25 && Math.hypot(v.x - camP.x, v.z - camP.z) > 70) { v.on = false; return; } } else v.stall = Math.max(0, v.stall - dt * 2);
    if (v.ghost > 0) v.ghost -= dt;
    if (Math.min(v.overtaking ? gapO : gap, gapO) < 0.6 && v.v > 0) v.v = Math.min(v.v, Math.max(0, (Math.min(gap, gapO) - 0.1) / Math.max(dt, 1e-3) * 0.5));
    const ds = v.v * dt;
    v.s += ds; v.gone += ds; v.spin = (v.gone / types[v.type].wheel[3]) % (Math.PI * 2);
    if (v.s >= e.len) {
      const pickN = (v.nextFor === e && v.next) ? v.next : nextEdge(v);
      if (v.turn) { v.indT = 1.0; v.indDir = v.turn; }
      v.turn = 0; v.nextFor = null;
      const ox = v.x, oz = v.z, oyaw = v.yaw;
      if (!pickN) { v.on = false; return; }
      if (v.res >= 0) { const r = nodeRes.get(v.res); if (r && r.id === v.idx) r.t = Math.max(r.t, 3); }   // keep the box until clear of it
      const over = v.s - e.len;
      // U-turn at dead ends flips lane
      const uturn = pickN.e === e;
      v.e = pickN.e; v.dir = pickN.dir; v.s = Math.min(over, 4);
      void uturn; // lane offset stays on the left of the NEW travel direction
      // keep the pose (heading, height, tilt) continuous; place with dt = 0 so nothing smooths this frame, then blend the position
      v.bx = v.bz = v.byaw = 0; v.yaw = oyaw;
      place(v, 0, false);
      v.bx = Math.max(-6, Math.min(6, ox - v.x)); v.bz = Math.max(-6, Math.min(6, oz - v.z));
      v.x += v.bx; v.z += v.bz;
    } else place(v, dt, false);
  }

  // does any vehicle sit within r of (x,z)? (used by pedestrians before they step on a crossing)
  function carNear(x, z, r) {
    for (const v of veh) if (v.on && Math.hypot(v.x - x, v.z - z) < r) return true;
    return false;
  }
  // API for the pedestrian system: crossings are indexed like ctx.tc.crossings (see buildCrossings).
  //   requestStop(i, true)  -> cars approaching crossing i brake to a halt before it; requestStop(i, false) releases them
  //   requestStop(i, true, seconds) -> auto-release after `seconds` (refresh each frame while someone is on the crossing)
  function requestStop(i, on, seconds = 0) {
    const c = crossings[i]; if (!c) return;
    if (on && seconds > 0) { c.timer = seconds; c.hold = false; } else { c.hold = !!on; if (!on) c.timer = 0; }
  }
  /** somebody is walking over a side street at c = { x, z, tx, tz }: cars wait for them. Said again and again while it lasts */
  function someoneAt(c, seconds) {
    let o = null; for (let i = fixed; i < held.length; i++) if (held[i].c === c || (!o && held[i].timer <= 0)) o = held[i]; if (!o) held.push(o = { c: null, x: 0, z: 0, tx: 0, tz: 1, timer: 0, hold: false });
    if (o.c !== c) { o.c = c; o.x = c.x; o.z = c.z; o.tx = c.tx; o.tz = c.tz; } o.timer = seconds;
  }
  fleet.moving.push(...veh);
  return { update, riderCtl, carNear, requestStop, someoneAt, crossings, graph, count: () => veh.reduce((a, v) => a + (v.on ? 1 : 0), 0), vehicles: veh };
}
