// The second-by-second record of a ride and what it adds up to (src/ride/tape.js, sums.js, places.js). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Tape, read, MEASURED, FROM_SPEED, GAME, NO_CAD } from '../src/ride/tape.js';
import * as S from '../src/ride/sums.js';
import { streetsAlong, streetAt, climbsOf } from '../src/ride/places.js';
import { Route } from '../src/ride/route.js';
import { ridingLine } from '../src/ride/smoothline.js';
import { normalize } from '../src/courses/registry.js';

const near = (a, b, tol, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} is not ${b} (within ${tol})`);
// a pretend ride: how it goes is a function of the ride clock; `pace` gives the length of each step (s)
function ride(secs, how, pace = () => 0.25, info = {}) {
  const T = new Tape({ id: 'test', course: 'horbury', layout: 1, start: 1e12, lap: 0, lead: 0, closed: true, streets: [], climbs: [], ...info });
  let t = 0, d = 0, i = 0; const now = (w) => ({ y: 50, x: d, z: 0, g: 0, hr: null, cad: null, src: MEASURED, ...how(t, d), d, ...(w == null ? {} : { w }) });
  T.add(0, now(0), 1e12);
  while (t < secs - 1e-9) { const dt = Math.min(pace(i++), secs - t), a = how(t + dt / 2, d); d += (a.v ?? 8) * dt; t += dt; T.add(t, now(a.w ?? 0), 1e12 + t * 1000); }
  return T;
}
const kept = (T) => read(structuredClone(T.pack()));

test('one row for every second, the same at any pace of the screen', () => {
  const how = (t) => ({ w: 180 + 60 * Math.sin(t / 9), v: 7 + 2 * Math.sin(t / 20), hr: 120 + t / 10, cad: 85 });
  const fast = ride(300, how, () => 1 / 60), slow = ride(300, how, (i) => [0.3, 1.7, 0.11, 2.9][i % 4]);
  assert.equal(fast.n, 300); assert.equal(slow.n, 300);
  const a = kept(fast), b = kept(slow), sum = (T) => T.w.reduce((x, y) => x + y, 0);
  near(sum(a), sum(b), 300, 'work'); near(a.d[299], b.d[299], 4, 'distance'); near(a.w[100], b.w[100], 25, 'watts');
  let j = 0; for (let t = 0; t < 300; t += 0.01) j += how(t).w * 0.01; near(sum(a), j, 160, 'work against the sum of the watts');
  assert.equal(a.hr[250], 145); assert.equal(a.cad[7], 85);
});

test('the clock that stands still writes no rows, and a long stop is kept as a break', () => {
  const T = new Tape({ start: 0 }), s = { w: 200, d: 0, y: 1, x: 0, z: 0, g: 0, hr: 0, cad: null, src: 1 };
  T.add(0, s, 0); for (let t = 0.5; t <= 10; t += 0.5) T.add(t, { ...s, d: t * 5 }, t * 1000);
  T.add(10, { ...s, d: 50 }, 40000);                     // held: the clock does not move
  T.add(10.5, { ...s, d: 52.5 }, 135500); T.add(12, { ...s, d: 60 }, 137000);
  assert.equal(T.n, 12); assert.equal(T.stops.length, 1); assert.equal(T.stops[0][0], 10); near(T.stops[0][1], 125, 1);
  const k = kept(T); assert.equal(k.end, 137000); assert.equal(k.cad[3], NO_CAD);
});

test('a long ride grows with it and packs to about 80 kB an hour', () => {
  const T = ride(3 * 3600, () => ({ w: 150, v: 8 }), () => 1), p = T.pack(); assert.equal(p.n, 10800);
  const bytes = Object.values(p.cols).reduce((n, a) => n + a.byteLength, 0); assert.ok(bytes / 3 < 90000, String(bytes / 3));
});

test('what is read back is checked', () => {
  const good = ride(60, () => ({ w: 200 })).pack(); assert.ok(read(structuredClone(good)));
  const bad = (f) => { const o = structuredClone(good); f(o); return read(o); };
  assert.equal(read(null), null); assert.equal(read('x'), null); assert.equal(read({ n: 5 }), null);
  assert.equal(bad((o) => { o.n = 61; }), null); assert.equal(bad((o) => { delete o.cols.hr; }), null); assert.equal(bad((o) => { o.cols.w = [...o.cols.w]; }), null);
  assert.equal(bad((o) => { o.cols.d[30] = 0; }), null); assert.equal(bad((o) => { o.cols.y[3] = NaN; }), null); assert.equal(bad((o) => { o.n = 1e9; }), null);
  const odd = bad((o) => { o.laps = [[1, 2], 'x', [30, 30, 240]]; o.streets = [[0, '<b>'], 7]; o.climbs = [{ a: 5, b: 2, up: 1 }]; o.kg = 5; o.stops = 'no'; });
  assert.deepEqual(odd.laps, [[30, 30, 240]]); assert.deepEqual(odd.streets, [[0, '<b>']]); assert.deepEqual(odd.climbs, []); assert.equal(odd.kg, null); assert.deepEqual(odd.stops, []);
});

test('best efforts: the hardest stretch of each length, and only with real watts', () => {
  const how = (t) => ({ w: t >= 100 && t < 160 ? 400 : t >= 300 && t < 305 ? 900 : 150 }), T = kept(ride(900, how, () => 0.1));
  near(S.best(T, 5).w, 900, 5); near(S.best(T, 5).a, 300, 1); near(S.best(T, 60).w, 400, 5); near(S.best(T, 60).a, 100, 1); near(S.best(T, 300).w, (60 * 400 + 5 * 900 + 235 * 150) / 300, 3);
  assert.equal(S.best(T, 1200), null); assert.deepEqual(S.efforts(T).map((e) => e.secs), [5, 15, 30, 60, 300, 600]);
  const c = S.curve(T); assert.equal(c[0].secs, 1); assert.equal(c[c.length - 1].secs, 900); for (let i = 1; i < c.length; i++) assert.ok(c[i].w <= c[i - 1].w + 1e-6, 'the curve only falls');
  const mixed = kept(ride(400, (t) => ({ w: 220, src: t < 200 ? GAME : MEASURED }), () => 0.5)); assert.equal(S.best(mixed, 300), null); assert.ok(S.best(mixed, 60).a >= 199);
  const game = kept(ride(400, () => ({ w: 220, src: GAME }))); assert.deepEqual(S.efforts(game), []); assert.equal(S.digest(game).pw, undefined); assert.equal(S.digest(game).by, 0);
});

test('weighted average power: steady stays as it is, changing efforts count for more', () => {
  near(S.weighted(kept(ride(1200, () => ({ w: 200 })))), 200, 0.5);
  const T = kept(ride(1200, (t) => ({ w: Math.floor(t / 120) % 2 ? 300 : 100 }), () => 0.5)), w = S.weighted(T); assert.ok(w > 225 && w < 262, String(w)); near(S.part(T).w, 200, 1);
  assert.equal(S.weighted(kept(ride(60, () => ({ w: 200 })))), null);
  const hour = kept(ride(3600, () => ({ w: 250 }), () => 1)); near(S.strain(hour, 250).load, 100, 0.5); near(S.strain(hour, 500).hard, 0.5, 0.01); assert.equal(S.strain(hour, null), null);
});

test('time at each effort adds up to the ride', () => {
  const T = kept(ride(600, (t) => ({ w: t < 60 ? 0 : t < 300 ? 110 : 212, hr: t < 100 ? 0 : 150 }), () => 0.5)), b = S.bands(T, 'w', 25);
  near(b.rest, 60, 1); assert.equal(b.list.reduce((n, x) => n + x.secs, 0) + b.rest, 600); assert.equal(b.list[0].from, 100); assert.equal(b.list[b.list.length - 1].from, 200); near(b.list[0].secs, 240, 1);
  assert.deepEqual(S.bands(T, 'hr', 10).list.map((x) => x.from), [150]);
  const z = S.zones(T, 'w', 200, S.POWER_ZONES); assert.equal(z.reduce((n, x) => n + x.secs, 0), 600); near(z[4].secs, 300, 2, 'very hard'); assert.equal(z[5].to, null);
});

test('laps, climbs and splits', () => {
  const lap = 1000, climbs = [{ a: 200, b: 500, up: 15, name: 'Quarry Hill' }, { a: 900, b: 1100, up: 8, name: '' }];
  const T0 = ride(700, () => ({ w: 200, v: 5 }), () => 0.7, { lap, climbs, streets: [[0, 'High Street'], [600, 'Low Lane']] }); T0.lap(200, 200, 1000); T0.lap(400, 200, 2000); T0.lap(600, 199.6, 3000);
  const T = kept(T0), laps = S.lapsOf(T); assert.equal(laps.length, 4); assert.deepEqual(laps.map((l) => l.done), [true, true, true, false]); assert.equal(laps[2].time, 199.6); near(laps[1].dist, 1000, 1); near(laps[3].dist, 500, 1);
  const p = S.passes(T); assert.equal(p.filter((x) => x.climb === 0).length, 4); assert.equal(p.filter((x) => x.climb === 1).length, 3, 'a climb over the lap line'); for (const x of p) near(x.time, x.climb ? 40 : 60, 0.05);
  const km = S.splits(T, 1000); assert.deepEqual(km.map((x) => x.whole), [true, true, true, false]); near(km[3].dist, 500, 1); near(km.reduce((n, x) => n + x.time, 0), 700, 0.01);
  const five = S.splits(T, 300, false); assert.equal(five.length, 3); near(five[2].time, 100, 0.01); near(five.reduce((n, x) => n + x.dist, 0), 3500, 1);
  assert.equal(S.streetOf(T, 10), 'High Street'); assert.equal(S.streetOf(T, 130), 'Low Lane'); assert.equal(S.streetOf(T, 210), 'High Street', 'on the second lap'); assert.equal(S.streetOf(T, 330), 'Low Lane');
  near(S.timeAt(T, 1234), 246.8, 0.02); near(S.distAt(T, 246.8), 1234, 0.1); assert.equal(S.timeAt(T, 9999), null); assert.equal(S.distAt(T, 0), 0);
});

test('a start section ridden once comes before lap 1', () => {
  const T0 = ride(300, () => ({ w: 200, v: 5 }), () => 0.5, { lap: 500, lead: 250, climbs: [{ a: 100, b: 200, up: 9, name: '' }] }); T0.begin(50, 250); T0.lap(150, 100, 750); T0.lap(250, 100, 1250);
  const T = kept(T0), l = S.lapsOf(T); near(l[0].dist, 500, 1); assert.equal(l[0].a, 50); near(S.passes(T)[0].t0, 70, 0.05);
});

test('totals, the big moments and what stays with the ride', () => {
  const T = kept(ride(400, (t, d) => ({ w: t > 200 && t < 203 ? 700 : 180, v: t > 300 && t < 310 ? 15 : 6, y: 50 + 10 * Math.sin(d / 200), hr: t > 50 ? 140 + (t > 390 ? 20 : 0) : null, cad: t > 100 && t < 120 ? 0 : 90, g: t > 40 && t < 43 ? 0.09 : 0.01 }), () => 0.5));
  const p = S.part(T); near(p.w, 183.9, 1.5); near(p.dist, 6 * 390 + 15 * 10, 4); near(p.up - p.down, T.y[399] - T.y[0], 0.01); near(p.hr, 140.6, 0.6); assert.equal(p.hrMax, 160); near(p.cad, 90, 0.1); near(p.turns, 380 * 1.5, 3); near(p.legs, 400, 1);
  const m = Object.fromEntries(S.moments(T).map((x) => [x.of, x])); near(m.watts.t, 201.5, 2); near(m.speed.v, 15, 0.1); near(m.speed.t, 305, 6); assert.equal(m.heart.v, 160); near(m.steep.t, 41.5, 2); near(m.steep.v, 0.09, 0.002);
  const g = S.digest(T); assert.equal(g.by, MEASURED); assert.equal(g.pw.length, S.EFFORTS.length); assert.equal(g.pw[7], 0, 'no hour on a short ride'); assert.deepEqual(g.hr, [141, 160]); assert.deepEqual(g.cad, [90, 90]); assert.ok(g.wavg >= 180); assert.equal(g.all, 400);
  assert.equal(S.digest(kept(ride(100, () => ({ w: 150, src: FROM_SPEED })))).by, FROM_SPEED);
});

test('RPM: how fast the legs went round while they did, the most, all turns, and how long at each', () => {
  const how = (t) => ({ w: 200, v: 8, cad: t <= 20 ? null : t <= 40 ? 0 : t <= 100 ? 70 : 90 }), T = kept(ride(200, how)), L = S.legsOf(T);
  near(L.avg, (60 * 70 + 100 * 90) / 160, 0.6); assert.equal(L.top, 90); near(L.turns, (60 * 70 + 100 * 90) / 60, 2.5);
  const b = S.bands(T, 'cad', 10); near(b.rest, 20, 1); assert.deepEqual(b.list.map((q) => [q.from, q.to]), [[70, 80], [80, 90], [90, 100]]); near(b.list[0].secs, 60, 1); assert.equal(b.list[1].secs, 0); near(b.list[2].secs, 100, 1);
  // the same while the ride is still going on, for the pause card
  const live = ride(200, how), M = S.legsOf(live); near(M.avg, L.avg, 0.6); assert.equal(M.top, 90);
  assert.equal(S.legsOf(kept(ride(30, () => ({ w: 200, v: 8 })))), null, 'nobody counted'); assert.deepEqual(S.legsOf(kept(ride(30, () => ({ w: 0, v: 8, cad: 0 })))), { avg: 0, top: 0, turns: 0 });
});

test('averages for drawing: whole ride, a part of it, nothing where there was no strap', () => {
  const T = kept(ride(100, (t) => ({ w: t < 50 ? 100 : 300, v: 5, hr: t < 50 ? null : 130 }), () => 0.5)), at = [12.5, 37.5, 62.5, 87.5];
  assert.deepEqual([...S.thin(T, 'w', at)].map((v) => Math.round(v / 10) * 10), [100, 100, 300, 300]); assert.ok(Number.isNaN(S.thin(T, 'hr', at)[0])); near(S.thin(T, 'hr', at)[3], 130, 0.1); near(S.thin(T, 'v', at)[1], 5, 0.01);
  near(S.thin(T, 'w', [49.8, 50, 50.2], 10)[1], 200, 20);   // (at least so many seconds, also when it is drawn very large)
  assert.equal(S.thin(T, 'w', [0, 99.9]).length, 2);
});

const world = (id) => {
  const C = normalize(JSON.parse(readFileSync(new URL(`../src/courses/${id}.json`, import.meta.url), 'utf8'))), at = C.world.bundle === 'wakefield' ? '../src/data/' : `../src/areas/${C.world.bundle}/`;
  const f = JSON.parse(readFileSync(new URL(at + 'features.json', import.meta.url), 'utf8')), line = f.courses && f.courses[C.world.line] ? f.courses[C.world.line] : f[C.world.line];
  return { f, route: new Route(ridingLine(line, C).ride, { closed: C.topology === 'loop' }) };
};
test('streets and climbs of the Horbury Loop', () => {
  const { f, route } = world('horbury'), st = streetsAlong(route, f.roads), names = st.map((s) => s[1]);
  for (const n of ['Quarry Hill', 'Bridge Road', 'Storrs Hill Road', 'Manor Road', 'High Street']) assert.ok(names.includes(n), n + ' is missing: ' + names.join(', '));
  assert.ok(st.length < 24, `too many scraps: ${st.length}`); assert.equal(st[0][0], 0); assert.equal(streetAt(st, 400), 'Quarry Hill');
  const c = climbsOf(route, st); assert.ok(c.length >= 2 && c.length <= 4, String(c.length)); const storrs = c.find((x) => x.name === 'Storrs Hill Road'); assert.ok(storrs && storrs.up > 45 && storrs.up < 60, JSON.stringify(storrs));
  assert.ok(c.reduce((n, x) => n + x.up, 0) < route.climb + 1);
});
test('parks: climbs without a street name, each found once', () => {
  for (const id of ['thornes', 'middleton', 'rothwell']) {
    const { f, route } = world(id), c = climbsOf(route, streetsAlong(route, f.roads)); assert.ok(c.length >= 1 && c.length <= 6, `${id}: ${c.length}`);
    for (const [i, x] of c.entries()) { assert.ok(x.a < route.lap && x.b > x.a, id); if (i) assert.ok(x.a >= c[i - 1].b - 1, `${id}: climbs overlap`); } assert.ok(c[c.length - 1].b - route.lap <= c[0].a + 1, `${id}: the last climb runs into the first`);
  }
});
