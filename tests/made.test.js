// The heart rate ride (src/made/): its land, its hills, how they get into the picture, and the steering by the heart.
import * as THREE from 'three';
import { createTraffic } from '../src/world/traffic.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const shelf = new Map(); globalThis.localStorage = { getItem: (k) => (shelf.has(k) ? shelf.get(k) : null), setItem: (k, v) => shelf.set(k, String(v)), removeItem: (k) => shelf.delete(k) };
const { makeLand, WIDE, LEVEL } = await import('../src/made/land.js'), { Hills } = await import('../src/made/hills.js'), { Lift, lifted, way, N } = await import('../src/made/lift.js'), { Steer, Pretend, NEAR } = await import('../src/made/steer.js'), { aimOf, counted, share, real } = await import('../src/made/aim.js');
const { mulberry32 } = await import('../src/world/heightfield.js'), { buildRegistry } = await import('../src/courses/registry.js'), { badgesOf } = await import('../src/ui/badges.js'), { summarize } = await import('../src/ui/stats.js');

const LANDS = [1, 22, 4711, 90210, 3735928559].map(makeLand), dist = (x, z, p, q) => { const ex = q[0] - p[0], ez = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * ex + (z - p[1]) * ez) / (ex * ex + ez * ez || 1))); return Math.hypot(p[0] + ex * t - x, p[1] + ez * t - z); };

test('the road goes once round and meets itself, with bends one can ride', () => {
  for (const { ring, seed } of LANDS) {
    const { P, n, len } = ring; assert.ok(len > 6800 && len < 8800, `land ${seed}: ${len} m`); let last = Math.atan2(P[0][1], P[0][0]), sum = 0;
    for (let i = 0; i < n; i++) {
      const p = P[i], q = P[(i + 1) % n], o = P[(i + n - 5) % n], s = P[(i + 5) % n], d = Math.hypot(q[0] - p[0], q[1] - p[1]); assert.ok(d > 1.7 && d < 2.3, `land ${seed}: a gap of ${d} m`); const a = Math.atan2(q[1], q[0]), t = Math.atan2(Math.sin(a - last), Math.cos(a - last)); assert.ok(t > 0, `land ${seed}: turns back at ${i}`); sum += t; last = a;
      const bend = Math.abs(Math.asin(Math.max(-1, Math.min(1, ((p[0] - o[0]) * (s[1] - p[1]) - (p[1] - o[1]) * (s[0] - p[0])) / (Math.hypot(p[0] - o[0], p[1] - o[1]) * Math.hypot(s[0] - p[0], s[1] - p[1])))))) / 10; assert.ok(bend < 1 / 33, `land ${seed}: a bend of ${(1 / bend).toFixed(0)} m`);
    }
    assert.ok(Math.abs(sum - Math.PI * 2) < 1e-6);
  }
});

test('the road is level as built, and nothing stands on it', () => {
  for (const L of LANDS) {
    const { ring, features: F, meta, height: h, seed } = L, H = (x, z) => h[Math.round((z + 1900) / 4) * meta.cols + Math.round((x + 1900) / 4)];
    for (let s = 0; s < ring.len; s += 7) for (const o of [-WIDE / 2, 0, WIDE / 2]) { const p = ring.place(s, o); assert.ok(Math.abs(H(p[0], p[1]) - LEVEL) < 0.75, `land ${seed}: ${(H(p[0], p[1]) - LEVEL).toFixed(2)} m at ${s}`); }
    for (const p of F.courses.heart.pts) assert.equal(p[1], LEVEL);
    for (const t of F.trees) assert.ok(Math.abs(ring.off(t[0], t[2])) > WIDE / 2 + 1, `land ${seed}: a tree on the road`);
    for (const b of F.buildings) for (const [x, z] of b.p) assert.ok(Math.abs(ring.off(x, z)) > 14, `land ${seed}: a building at the road`);
    for (const w of F.walls) for (const [x, , z] of w.p) assert.ok(Math.abs(ring.off(x, z)) > WIDE / 2 + 0.9, `land ${seed}: a ${w.k} on the road`);
    for (const r of F.roads) if (r.k === 'track') { assert.equal(r.open, 1); for (const [x, , z] of r.p) for (const w of F.walls) for (let i = 0; i + 1 < w.p.length; i++) assert.ok(dist(x, z, [w.p[i][0], w.p[i][2]], [w.p[i + 1][0], w.p[i + 1][2]]) > 1.5, `land ${seed}: a ${w.k} across a track`); }
  }
});

test('there are farms, woods, walls and herds, and no wall through a herd', () => {
  for (const { features: F, farms, woods, herds, ring, landcover: lc, meta, seed } of LANDS) {
    assert.equal(farms.length, 9); assert.ok(woods.length > 9 && F.trees.length > 4000 && F.trees.length < 12000, `land ${seed}: ${F.trees.length} trees`); assert.ok(F.walls.length > 80); const big = herds.filter((h) => h.k !== 'squirrel'); assert.ok(big.length >= 5, `land ${seed}: ${big.length} herds`);
    for (const h of big) {
      const p = ring.place(h.s, h.o); assert.ok(Math.hypot(p[0] - h.x, p[1] - h.z) < 0.5); assert.ok(Math.abs(h.o) > 13 && Math.abs(h.o) < 22); assert.notEqual(lc[Math.round((h.z + 1900) / 4) * meta.cols + Math.round((h.x + 1900) / 4)], 2, 'not in a wood'); assert.ok(!['deer'].includes(h.k));
      for (const w of F.walls) for (const [x, , z] of w.p) assert.ok(Math.hypot(x - h.x, z - h.z) > Math.min(h.r, Math.abs(h.o) - 6), `land ${seed}: a ${w.k} through the ${h.k}`);
    }
  }
});

test('the same number gives the same land', () => { const a = LANDS[1], b = makeLand(22); assert.deepEqual(a.ring.P, b.ring.P); assert.deepEqual(a.features.walls, b.features.walls); assert.deepEqual(a.herds, b.herds); assert.notDeepEqual(a.ring.P.slice(0, 50), LANDS[0].ring.P.slice(0, 50)); });

// ---------------------------------------------------------------- hills
const roll = (want, minutes, v = 7, seed = 1) => { const H = new Hills(mulberry32(seed)); let d = 0; H.want = want; for (let i = 0; i < minutes * 600; i++) { d += v * 0.1; H.step(0.1, d, v); } return { H, d }; };

test('hills grow to the slope that is wanted, and the road may go up for ever', () => {
  for (const [want, lo, hi] of [[0.08, 0.055, 0.105], [0, -0.022, 0.022], [-0.05, -0.075, -0.025]]) { const { H, d } = roll(want, 5); let sum = 0; for (let x = 0; x < 150; x += 5) { const g = H.slope(d + x - 150); assert.ok(g > lo && g < hi, `wanted ${want}: ${g.toFixed(3)}`); sum += g / 30; } assert.ok(Math.abs(sum - want) < 0.018, `wanted ${want}: ${sum.toFixed(3)} on average`); }
  const { H, d } = roll(0.08, 90); assert.ok(H.height(d) > 2000, 'an hour and a half uphill'); assert.ok(Number.isFinite(H.shown(300)));
});

test('the road right in front of the wheel never moves, and never has a step in it', () => {
  const H = new Hills(mulberry32(7)); let d = 0; const v = 8; for (let i = 0; i < 3000; i++) {
    H.want = 0.09 * Math.sign(Math.sin(i / 90)); const next = d + v * 0.1, ahead = [0, 3, 6, 9, 16].map((x) => H.height(next + x) - H.height(next)); H.step(0.1, next, v); d = next;
    [0, 3, 6, 9, 16].forEach((x, k) => assert.ok(Math.abs(H.height(d + x) - H.height(d) - ahead[k]) < (x < 10 ? 1e-9 : 0.004), `moved ${x} m ahead`)); if (i % 50 === 0) for (let x = -200; x < 600; x += 5) assert.ok(Math.abs(H.slope(d + x + 5) - H.slope(d + x)) < 0.0062, 'a step in the road');
  }
  assert.equal(H.shown(1500), 0); assert.equal(H.shown(-1500), 0); assert.equal(H.shown(0), 0);
});

// ---------------------------------------------------------------- into the picture
test('the way round is counted from 0 to 4 without a jump, and the rider stays at zero', () => {
  let last = way(1000, 0); assert.equal(last, 0); for (let i = 1; i < 720; i++) { const a = i / 720 * Math.PI * 2, q = way(Math.cos(a) * 900, Math.sin(a) * 900); assert.ok(q > last && q - last < 0.02); last = q; } assert.ok(last < 4);
  let sent = null; const L = new Lift((v) => { sent = v; }), up = Array.from({ length: N }, (_, i) => 60 * Math.sin((i + 0.5) / N * Math.PI * 2)); L.set(up, 1100, 0); assert.ok(Math.abs(L.at(1100, 0)) < 1e-6); assert.ok(Math.abs(L.at(0, 1100) - 60) < 0.2, 'a quarter round: 60 m up'); assert.equal(L.at(100, 100), 0, 'nothing in the middle of the land'); assert.equal(L.at(1890, 0), 0, 'nor at its edge'); assert.equal(sent, null);
});

test('only the programs that lay things out through the camera are changed', () => {
  const plain = 'uniform mat4 projectionMatrix;\nvoid main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', real_ = 'uniform mat4 projectionMatrix, modelViewMatrix;\nvoid main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  assert.equal(lifted(plain), plain); const l = lifted(real_.replace(', modelViewMatrix', '')); assert.match(l, /void hbMain\(\)/); assert.equal(l.match(/void\s+main\s*\(/g).length, 1); assert.match(l, /HbLift/);
});

// ---------------------------------------------------------------- the steering
class Rider { constructor(o) { Object.assign(this, { rest: 65, per: 0.42, base: 130, up: 18, late: 40, hr: 88, w: 130 }, o); } step(dt, slope) { this.w += (this.base + this.up * slope * 100 - this.w) * (1 - Math.exp(-dt / 5)); this.hr += (this.rest + this.per * this.w - this.hr) * (1 - Math.exp(-dt / this.late)); return Math.round(this.hr); } }
const go = (target, rider, minutes, seed = 3) => { const S = new Steer(target), H = new Hills(mulberry32(seed)), log = []; let d = 0; for (let i = 0; i < minutes * 600; i++) { const slope = H.slope(d), v = Math.max(1.5, Math.min(16, rider.w ? 7.5 - slope * 62 : 7)); d += v * 0.1; H.want = S.step(0.1, rider.step(0.1, slope)); H.step(0.1, d, v); if (i % 10 === 0) log.push({ t: i / 10, hr: S.now, slope, want: S.want, word: S.word }); } return { S, log }; };

test('the road brings all kinds of hearts to the number and keeps them there', () => {
  for (const [name, target, o] of [['usual', 140, {}], ['strong', 140, { per: 0.30, base: 200, up: 25, w: 200 }], ['weak', 130, { per: 0.75, base: 70, up: 12, w: 70 }], ['quick heart', 140, { late: 25 }], ['slow heart', 140, { late: 70 }], ['easy ride', 110, { base: 90, w: 90 }]]) {
    const { log } = go(target, new Rider(o), 25), late = log.filter((q) => q.t > 540), on = late.filter((q) => Math.abs(q.hr - target) <= NEAR).length / late.length; assert.ok(on > 0.85, `${name}: ${(on * 100).toFixed(0)} % of the time`);
    for (const q of log) { assert.ok(q.want <= 0.09 + 1e-9 && q.want >= -0.05 - 1e-9, `${name}: ${q.want}`); if (q.t < 60) assert.ok(q.want <= 0.0221, `${name}: a hill in the warm-up`); }
  }
});

test('too fast a heart gets an easier road at once, too slow a one a hill, and the right words', () => {
  const S = new Steer(140), sit = (hr, secs) => { for (let i = 0; i < secs * 10; i++) S.step(0.1, hr); return S; }; sit(120, 100); assert.equal(S.word, 'faster'); assert.ok(S.want > 0.02); sit(120, 200); assert.ok(S.want > 0.05, `${S.want}`);
  sit(140, 60); assert.equal(S.word, 'perfect'); sit(156, 25); assert.equal(S.word, 'slower'); assert.ok(S.want < 0.004, `never uphill with a heart that is much too fast: ${S.want}`); sit(156, 60); assert.ok(S.want < -0.02); assert.ok(S.why.length > 0); const T = S.time; assert.ok(T.faster > 150 && T.perfect > 40 && T.slower > 60 && T.warm > 50, JSON.stringify(T));
});

test('no heartbeat: the road goes level, and it says so; it goes on when the strap is back', () => {
  const S = new Steer(140); for (let i = 0; i < 4000; i++) S.step(0.1, 128); assert.ok(S.want > 0.04); for (let i = 0; i < 70; i++) S.step(0.1, null); assert.notEqual(S.word, 'lost', 'a few seconds are nothing'); for (let i = 0; i < 300; i++) S.step(0.1, null); assert.equal(S.word, 'lost'); assert.ok(Math.abs(S.want) < 1e-9); const lost = S.time.lost; assert.ok(lost > 20);
  for (let i = 0; i < 100; i++) S.step(0.1, 139); assert.equal(S.word, 'perfect'); assert.ok(Math.abs(S.now - 139) < 1); assert.ok(S.time.lost - lost < 3);
});

test('a word does not flicker at the edge, and no time goes by while the rider waits', () => {
  const S = new Steer(140); let was = 'wait', changes = 0; for (let i = 0; i < 6000; i++) { S.step(0.1, 145 + (Math.floor(i / 10) % 2 ? 1 : -1)); if (S.word !== was) { changes++; was = S.word; } } assert.ok(changes <= 3, `${changes} changes`);
  const before = { ...S.time }, t = S.t; for (let i = 0; i < 200; i++) S.step(0.1, 120, false); assert.deepEqual(S.time, before); assert.equal(S.t, t); assert.equal(S.word, 'wait');
});

test('the pretend heart follows the legs and is brought to the number too', () => {
  const rnd = mulberry32(11), P = new Pretend(140, 200, rnd), S = new Steer(140), H = new Hills(mulberry32(5)); let d = 0, on = 0, n = 0; for (let i = 0; i < 15000; i++) { const g = H.slope(d), v = 7.5 - g * 60; d += v * 0.1; const hr = P.step(0.1, g); assert.ok(hr >= 60 && hr <= 175); H.want = S.step(0.1, hr); H.step(0.1, d, v); if (i > 5400) { n++; on += Math.abs(hr - 140) <= NEAR ? 1 : 0; } } assert.ok(on / n > 0.6, `${(on / n * 100).toFixed(0)} %`);
});

// ---------------------------------------------------------------- what is kept of it
test('what comes out of storage is checked', () => {
  assert.equal(aimOf(null), null); assert.equal(aimOf('x'), null); assert.equal(aimOf({ at: 20 }), null); assert.equal(aimOf({ at: '<b>' }), null); assert.deepEqual(aimOf({ at: 140.4, perfect: 600.4, faster: '120', slower: -3, warm: null, lost: 1e12, more: 1 }), { at: 140, perfect: 600, faster: 120, slower: 0, warm: 0, lost: 0 });
  const a = aimOf({ at: 150, perfect: 900, faster: 60, slower: 40, warm: 70, pretend: true }); assert.equal(a.pretend, 1); assert.equal(counted(a), 1000); assert.equal(share(a), 0.9); assert.equal(share(aimOf({ at: 150 })), 0); assert.equal(real({ aim: a }), false); assert.equal(real({}), false);
});

test('badges and records: only with a heart of one\'s own', () => {
  const reg = buildRegistry([{ id: 'one', name: 'One' }, { id: 'heart', name: 'Heart rate ride', made: true }]), now = new Date(2026, 11, 31, 18).getTime(), ride = (k, aim) => ({ id: `ride000${k}`, start: now + k * 1e6, time: 2400, dist: 14000, elev: 200, kj: 400, maxV: 12, avgW: 190, laps: 0, bestLap: null, course: 'heart', layout: 1, by: 1, aim });
  assert.deepEqual(reg.visible().map((c) => c.id), ['one'], 'not among the real rides'); assert.deepEqual(reg.made().map((c) => c.id), ['heart']);
  const has = (R, id) => badgesOf(R, reg).all.find((b) => b.id === id), pre = [ride(1, { at: 140, perfect: 2000, faster: 10, slower: 10, warm: 60, lost: 0, pretend: 1 })], own = [...pre, ride(2, { at: 140, perfect: 700, faster: 10, slower: 10, warm: 60, lost: 0 })];
  assert.equal(has(pre, 'heart').at, null); assert.equal(has(pre, 'perfect-10').at, null); assert.equal(has(own, 'heart').at, own[1].start); assert.equal(has(own, 'perfect-10').at, own[1].start); assert.equal(has(own, 'perfect-30').at, null);
  assert.equal(summarize(pre, reg).R.perfect, null); assert.equal(summarize(own, reg).R.perfect.v, 700); assert.ok(!badgesOf([], buildRegistry([{ id: 'one', name: 'One' }])).all.some((b) => b.family === 'heart'), 'a game without the ride has no badges for it');
});

test('cars on the quiet road: quick, few, never in the rider\'s way, and the rider keeps to their own side', () => {
  const L = makeLand(22), fleet = { types: [{ wheel: [0, 1.4, -1.3, 0.33] }], moving: [], pick: (rnd) => ({ type: 0, c: new THREE.Color(), c2: new THREE.Color(), seed: rnd(), len: 4.4, half: 0.92, high: 1.5 }) };
  for (const kmh of [22, 40]) {
    const T = createTraffic(new THREE.Scene(), L.features, null, { tier: 'medium' }, { tc: { crossings: [] }, fleet, quiet: true }), dt = 1 / 30, v = kmh / 3.6, cam = new THREE.Vector3(), P = new THREE.Vector3(); let s = 0, touched = 0, out = 0, sum = 0, n = 0, passed = 0; const was = new Map();
    for (let i = 0; i < 480 / dt; i++) {
      s += v * dt; const [x, z, tx, tz] = L.ring.place(s, 1.35); P.set(x, 200, z); cam.set(x - tx * 6, 202, z - tz * 6); T.riderCtl.applied = 0; T.update(dt, cam, P, Math.atan2(tx, tz), v, false); if (T.riderCtl.shift < -0.3) out++;
      for (const c of T.vehicles) { if (!c.on) { was.delete(c); continue; } const dx = c.x - x, dz = c.z - z, al = dx * c.tx + dz * c.tz, la = dx * c.tz - dz * c.tx, same = c.tx * tx + c.tz * tz > 0; if (Math.abs(al) < c.len / 2 + 0.9 && Math.abs(la) < c.hw + 0.28) touched++; if (same && was.get(c) < 0 && al >= 0 && al < 5) passed++; was.set(c, al); sum += c.v; n++; }
    }
    assert.equal(touched, 0, `${kmh} km/h: no car touches the rider`); assert.equal(out, 0, `${kmh} km/h: the rider never has to swing out`); assert.ok(sum / n * 3.6 > 45, `cars at ${(sum / n * 3.6).toFixed(0)} km/h`); if (kmh === 22) assert.ok(passed >= 5, `${passed} cars went by`);
  }
});
