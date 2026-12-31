// The other riders: made up, all of different strength, and never in your way (src/ride/field.js, club.js, room.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { Route, Physics } from '../src/ride/route.js';
import { wayBack, bothWays } from '../src/ride/wayback.js';
import { CLUB, KITS } from '../src/ride/club.js';
import { Field, Lane, bestLap, effort, BIKE_KG, STEP } from '../src/ride/field.js';

// a loop of about 2 km with a hill, bends, and (if wanted) a start section of 300 m
function loop({ lead = 0, high = 14, r = 320 } = {}) {
  const pts = [], n = 500; for (let i = 0; i < lead / 4; i++) pts.push([r + 0.001 * i, 0, -lead + i * 4]);
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, R = r + 34 * Math.sin(a * 5); pts.push([Math.cos(a) * R, high * (1 - Math.cos(a)) / 2, Math.sin(a) * R]); }
  return new Route({ pts, lead: lead ? lead / 4 : undefined }, { closed: true });
}
const lap = (route, room) => ({ route, there: new Lane(route, room), back: null });
// somebody rides on `ride` with so many watts for so many seconds; look(field, me, t) after every step
function go({ ride, field, watts = 200, seconds, dt = 0.05, look = null, seed = 7, off = () => 0, crr = 0.01, mu = false }) {
  const p = new Physics(); p.P = watts; p.m = 83; p.Crr = crr; p.v = 2.5; const me = { s: 0, dist: 0, v: 2.5, off: 0, turned: false, busy: false }; field.lineUp(seed);
  for (let t = 0; t < seconds; t += dt) {
    const v = typeof watts === 'function' ? watts(t) : p.step(dt, ride.gradient(me.s)); p.v = v; if (mu) p.v = Math.min(p.v, ride.vmax(me.s)); me.v = p.v; me.s = ride.advance(me.s, me.v * dt); me.dist += me.v * dt; me.off = off(t, me); me.to = off(t + 1.2, me); const was = { ...me };
    field.step(dt, me); assert.deepEqual(me, was, 'your own ride is never touched'); if (look) look(field, me, t);
  }
  return me;
}

test('everybody in the club has a name, a strength and a kit of their own', () => {
  assert.ok(CLUB.length >= 55); assert.equal(new Set(CLUB.map((c) => c.name)).size, CLUB.length); assert.equal(new Set(CLUB.map((c) => c.w)).size, CLUB.length);
  for (const c of CLUB) { assert.ok(c.w >= 70 && c.w <= 400 && c.kg >= 50 && c.kg <= 96, c.name); assert.ok(c.cda > 0.27 && c.cda < 0.38, `${c.name} ${c.cda}`); assert.ok(KITS[c.kit] && c.skin >= 0 && c.skin <= 4 && c.size > 0.93 && c.size < 1.06, c.name); assert.match(c.name, /^[A-Z][a-z]+ [A-Z]$/); }
  for (let i = 1; i < CLUB.length; i++) assert.ok(CLUB[i].w > CLUB[i - 1].w);
  const mid = CLUB.filter((c) => c.w >= 130 && c.w <= 260).length; assert.ok(mid >= 30, 'most of them are as strong as most people');
});

test('they push harder up a hill, ease off down it, and stop pedalling when they are too fast', () => {
  assert.equal(effort(0, 8), 1); assert.ok(effort(0.06, 4) > 1.2); assert.ok(effort(-0.03, 9) < 0.75 && effort(-0.03, 9) > 0.55); assert.ok(effort(-0.08, 9) < 0.1); assert.equal(effort(0, 16), 0);
});

test('the start: nobody stands on you or on each other, half in front of you and half behind', () => {
  const { there } = lap(loop()); for (const seed of [1, 2, 3, 77]) {
    const f = new Field({ there }).lineUp(seed), R = f.riders; assert.equal(R.filter((r) => r.rel > 0).length, Math.ceil(R.length / 2));
    for (const r of R) { assert.ok(!r.off && r.show === 1); assert.ok(Math.abs(r.rel) > 1.9 || Math.abs(r.o) >= 0.9, `${r.who.name} ${r.rel} ${r.o}`); for (const q of R) if (q !== r) assert.ok(Math.abs(q.rel - r.rel) > 1.7 || Math.abs(q.o - r.o) > 0.7); }
    assert.ok(f.place > 20 && f.place < 40);
  }
  // with a start section there is nothing behind the start: they all stand in front
  const g = new Field({ there: lap(loop({ lead: 300 })).there }).lineUp(3); assert.ok(g.riders.every((r) => r.d > 0 && !r.off)); assert.equal(g.place, g.riders.length + 1);
});

test('they wait for you, ride on when you stop, and the strong ones get further', () => {
  const ride = loop(), f = new Field({ there: new Lane(ride) }); f.lineUp(5); const d0 = f.riders.map((r) => r.d);
  for (let i = 0; i < 100; i++) f.step(0.1, { s: 0, dist: 0, v: 0, off: 0, turned: false, busy: false }); assert.deepEqual(f.riders.map((r) => r.d), d0); assert.equal(f.t, 0);
  go({ ride, field: f, watts: (t) => (t < 300 ? 7 : 0), seconds: 900, dt: 0.1, seed: 5 }); assert.ok(Math.abs(f.t - 900) < 0.2); assert.ok(f.riders.every((r) => r.d > 2500), 'nobody waits');
  const by = [...f.riders].sort((a, b) => a.d - b.d).map((r) => r.who.id), n = by.length; let up = 0; by.forEach((id, i) => { up += Math.abs(id - i); }); assert.ok(up / n < 9, `the order is far from the order of strength: ${up / n}`);
  assert.ok(f.riders.find((r) => r.who.id === n - 1).d > 1.45 * f.riders.find((r) => r.who.id === 0).d); assert.equal(f.place, n + 1 - f.riders.filter((r) => r.d < f.dist).length);
});

test('the same day gives the same race, another day another one', () => {
  const run = (seed) => { const ride = loop(), f = new Field({ there: new Lane(ride) }); go({ ride, field: f, seconds: 200, dt: 0.1, seed }); return f.riders.map((r) => r.d.toFixed(3)).join(); };
  assert.equal(run(11), run(11)); assert.notEqual(run(11), run(12));
});

for (const [name, watts, opt] of [['a beginner', 95, {}], ['somebody in the middle', 205, {}], ['a strong rider', 330, {}], ['a road where the kerb is near', 205, { room: { left: 0.6, right: 1.1 } }], ['somebody who swings out round cars', 205, { off: (t) => (Math.sin(t / 9) > 0.6 ? -2.4 * Math.min(1, (Math.sin(t / 9) - 0.6) * 5) : 0) }], ['somebody who stops and starts', (t) => (t % 40 < 25 ? 8 : t % 40 < 27 ? 4 : t % 40 < 36 ? 0 : 4), {}]]) {
  test(`nobody rides through ${name}, or through each other`, () => {
    const ride = loop(), n = Math.floor(ride.length / STEP) + 1, room = opt.room ? { left: new Float32Array(n).fill(opt.room.left), right: new Float32Array(n).fill(opt.room.right), road: true } : 1.3, f = new Field({ there: new Lane(ride, room) });
    let hit = 0, seen = 0, close = 0, steps = 0, past = 0, pairs = 0, touch = 0, least = 9; const side = new Map();
    go({ ride, field: f, watts, seconds: 1500, dt: 0.05, seed: 21, off: opt.off, look: (F, me) => {
      steps++; const near = F.riders.filter((r) => !r.off && Math.abs(r.rel) < 40);
      for (const r of near) { const o = Math.abs(r.o - me.off); if (Math.abs(r.rel) < 1.7) { least = Math.min(least, o); if (o < 0.5) { if (r.thin > 0.6) seen++; else hit++; } else if (o < 0.72) close++; } const was = side.get(r); if (was && Math.sign(was) !== Math.sign(r.rel)) past++; side.set(r, r.rel); }
      for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) { const a = near[i], b = near[j]; pairs++; if (Math.abs(a.rel - b.rel) < 1.6 && Math.abs(a.o - b.o) < 0.4) touch++; }
    } });
    console.log(`   ${name}: ${past} went past, nearest ${least.toFixed(2)} m, ${hit} touching, ${seen} seen through and ${close} close of ${steps}; each other ${touch} of ${pairs}`);
    assert.ok(past > 10); assert.equal(hit, 0); assert.ok(close < steps * 0.02, `${close} of ${steps}`); assert.ok(seen < steps * 0.004, `${seen} of ${steps}`); assert.ok(touch < pairs * 0.002, `${touch} of ${pairs}`);
  });
}

test('the gaps in seconds are true, and what is almost a lap ahead is just behind', () => {
  const ride = loop(), f = new Field({ there: new Lane(ride) }), at = new Map(); let looked = 0;
  go({ ride, field: f, seconds: 700, dt: 0.1, seed: 9, look: (F, me, t) => {
    if (t % 5 < 0.1) at.set(t, [me.dist, F.riders.map((r) => r.d)]);
    if (t > 600 && t % 7 < 0.1) for (const r of F.riders.slice(20, 40)) {   // where was the one in front when it was where the other is now?
      const g = F.gap(r), [a, b] = r.d > me.dist ? [me.dist, (e) => e[1][r.n]] : [r.d, (e) => e[0]]; let before = null, after = null; for (const [T, e] of at) if (b(e) <= a) before = T; else if (after == null) after = T; if (before == null || after == null) continue; looked++;
      assert.ok(F.t - Math.abs(g) >= before - 0.5 && F.t - Math.abs(g) <= after + 0.5, `${r.who.name} ${g} ${before} ${after} ${F.t}`); assert.equal(Math.sign(g), Math.sign(r.d - me.dist)); assert.ok(Math.abs(r.rel) <= ride.lap / 2 + 1e-6);
    }
  } }); assert.ok(looked > 100);
});

test('a start section is ridden once', () => {
  const ride = loop({ lead: 300 }), f = new Field({ there: new Lane(ride) }); let n = 0; assert.ok(Math.abs(ride.lead - 300) < 6);
  go({ ride, field: f, seconds: 1500, dt: 0.1, watts: 240, seed: 4, look: (F) => { for (const r of F.riders) if (!r.off) { if (r.d >= ride.lead) { assert.ok(r.s >= ride.lead - 1e-6, `${r.d} ${r.s}`); n++; } else assert.ok(Math.abs(r.s - r.d) < 0.5, `${r.d} ${r.s}`); } } }); assert.ok(n > 1e5);
});

test('you turn round: they fade, and ride your way with the same gaps', () => {
  const there = loop(), back = wayBack(there), ride = bothWays(there, back), f = new Field({ there: new Lane(there), back: () => new Lane(back) }); f.lineUp(6);
  const me = { s: 0, dist: 0, v: 7, off: 0, turned: false, busy: false }, one = (n) => { for (let i = 0; i < n; i++) { me.s = ride.advance(me.s, 0.7); me.dist += 0.7; f.step(0.1, me); } }; one(1200);
  const order = [...f.riders].sort((a, b) => b.d - a.d).map((r) => r.n); me.busy = true; one(15); assert.ok(f.riders.every((r) => r.show < 0.05)); const s = ride.across(me.s); ride.turn(true); me.s = s; me.turned = true; one(1);
  assert.equal(f.lane.line, back); assert.ok(f.riders.every((r) => r.show < 0.05)); for (const r of f.riders) { const g = r.d - me.dist, w = g - there.lap * Math.round(g / there.lap); assert.ok(Math.abs(r.rel - w) < 1e-6); assert.ok(Math.abs(back.wrapS(me.s + w) - r.s) < 1e-6); if (Math.abs(r.rel) < 1.7) assert.ok(Math.abs(r.o) > 0.7); }
  me.busy = false; one(30); assert.ok(f.riders.every((r) => r.show > 0.95)); const now = [...f.riders].sort((a, b) => b.d - a.d).map((r) => r.n); let moved = 0; now.forEach((n, i) => { if (Math.abs(order.indexOf(n) - i) > 2) moved++; }); assert.ok(moved < 4);
});

test('best laps: the strong are faster, and nobody needs a weight or a table for it', () => {
  const ride = loop(); ride.buildCornerLimits(0.4); const lane = new Lane(ride), T = CLUB.map((c) => bestLap(lane, c, 0.01)); assert.ok(T.every((t) => t > 120 && t < 700)); assert.ok(T[0] > 1.35 * T[T.length - 1]);
  // as fast as somebody of that strength really rides the lap (their own body, a steady push)
  const c = CLUB[30], p = new Physics(); p.m = c.kg + BIKE_KG; p.CdA = c.cda; p.Crr = 0.01; p.P = c.w * 1.03; let s = 0, d = 0, t = 0; p.v = 6; while (d < ride.lap * 2) { p.step(0.05, ride.gradient(s)); p.v = Math.min(p.v, ride.vmax(s)); s = ride.advance(s, p.v * 0.05); d += p.v * 0.05; if (d > ride.lap) t += 0.05; } assert.ok(Math.abs(t / T[30] - 1) < 0.05, `${t} ${T[30]}`);
});
