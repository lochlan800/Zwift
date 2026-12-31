// Rides that go from one place to another by copy and paste (src/ui/moverides.js, and what stats.js keeps of them).
import test from 'node:test';
import assert from 'node:assert/strict';
import { MARK, packRides, unpackRides } from '../src/ui/moverides.js';

const shelf = new Map(); globalThis.localStorage = { getItem: (k) => (shelf.has(k) ? shelf.get(k) : null), setItem: (k, v) => shelf.set(k, String(v)), removeItem: (k) => shelf.delete(k) };
globalThis.window = globalThis.window || {};
const { createStatsStore } = await import('../src/ui/stats.js'), { buildRegistry } = await import('../src/courses/registry.js');
const reg = buildRegistry([{ id: 'one', name: 'One', layout: 2 }, { id: 'two', name: 'Two', layout: 1 }]);
const ride = (id, dist, more = {}) => ({ id, start: 1.7e12 + dist, time: dist / 7, dist, elev: 12.5, kj: 90, maxV: 11.2, avgW: 187.3, laps: 1, bestLap: 300.5, course: 'one', layout: 2, ...more });
const lap = (course, layout, lapTime, n = 60) => ({ course, layout, lapTime, dt: 0.5, date: 1.7e12, pts: Array.from({ length: n }, (_, i) => i * 35 + (i % 3)) });
const place = () => { shelf.clear(); let drawn = 0; const s = createStatsStore(() => drawn++); return { s, drawn: () => drawn }; };

test('a copy of rides comes back as it was', async () => {
  const all = { rides: [ride('ride0001', 8800), ride('ride0002', 2100.25)], ghosts: [lap('one', 2, 1234.5, 3000)], kg: 71.5 }, t = await packRides(all);
  assert.ok(t.startsWith(MARK) && !/\s/.test(t)); assert.ok(t.length < 9000, 'short: ' + t.length); assert.deepEqual(await unpackRides(t), all);
  assert.deepEqual(await unpackRides('\n ' + t.replace(/(.{76})/g, '$1\r\n') + ' '), all, 'also after a mail or a note broke it into lines');
});
test('anything else is not taken for rides', async () => {
  const t = await packRides({ rides: [ride('ride0001', 8800)], ghosts: [], kg: null });
  for (const x of ['', null, 'hello', MARK, MARK + '!!!!', MARK + btoa('hello'), t.slice(0, -9), t.replace(MARK, 'x'), MARK + 'A'.repeat(7e6)]) assert.equal(await unpackRides(x), null, String(x).slice(0, 30));
  const zeros = new Uint8Array(await new Response(new Blob([new Uint8Array(3e7)]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()); let s = ''; for (const b of zeros) s += String.fromCharCode(b);
  assert.equal(await unpackRides(MARK + btoa(s)), null, 'a small text that would grow without end');
});
test('new rides and better laps are kept, the others are left alone', async () => {
  const { s, drawn } = place(); s.save(ride('mine0001', 5000)); s.save(ride('both0001', 4000)); shelf.set(reg.get('one').ghostKey, JSON.stringify(lap('one', 2, 900))); shelf.set(reg.get('two').ghostKey, JSON.stringify(lap('two', 1, 400)));
  const before = drawn(), n = s.takeAll({ rides: [ride('new00001', 3000), ride('both0001', 4000), ride('tiny0001', 50), { id: 'x' }, null], ghosts: [lap('one', 2, 800), lap('two', 1, 500), lap('two', 9, 100), lap('gone', 1, 100), { course: 'one', layout: 2, lapTime: 5, dt: 0.5, pts: [] }] }, reg);
  assert.deepEqual(n, { rides: 1, laps: 1 }); assert.equal(drawn(), before + 1); assert.deepEqual(s.all().map((r) => r.id).sort(), ['both0001', 'mine0001', 'new00001']);
  assert.equal(JSON.parse(shelf.get(reg.get('one').ghostKey)).lapTime, 800); assert.equal(JSON.parse(shelf.get(reg.get('two').ghostKey)).lapTime, 400); assert.equal(JSON.parse(shelf.get('hb.rides.v1')).length, 3);
  assert.deepEqual(s.takeAll({ rides: s.all(), ghosts: [lap('one', 2, 800)] }, reg), { rides: 0, laps: 0 }, 'a second time there is nothing new'); assert.equal(drawn(), before + 1);
});
test('from one place to the other and back', async () => {
  const a = place(); a.s.save(ride('ride0001', 8800)); shelf.set(reg.get('one').ghostKey, JSON.stringify(lap('one', 2, 777))); const t = await packRides({ ...(await a.s.giveAll(reg)), kg: 80 });
  const b = place(); assert.equal(b.s.all().length, 0); const got = await unpackRides(t); assert.deepEqual(b.s.takeAll(got, reg), { rides: 1, laps: 1 }); assert.equal(got.kg, 80);
  assert.deepEqual(b.s.all(), a.s.all()); const back = await b.s.giveAll(reg); assert.equal(back.ghosts.length, 1); assert.equal(back.ghosts[0].lapTime, 777); assert.deepEqual(back.ghosts[0].pts, lap('one', 2, 777).pts);
});

test('your own best lap is kept apart from the one of the game’s own rider', async () => {
  const one = reg.get('one'), pts = (n) => Array.from({ length: n }, (_, i) => i * 4), { s } = place(); s.setCourse(one);
  s.rider(false); assert.equal(s.offerLap(300, 0.5, pts(600)), true); assert.equal(s.ghost().lapTime, 300);
  s.rider(true); assert.equal(s.ghost(), null, 'nobody to race yet'); assert.equal(s.offerLap(380, 0.5, pts(760)), true, 'slower than the game’s rider, and still your best'); assert.equal(s.offerLap(390, 0.5, pts(780)), false); assert.equal(s.ghost().lapTime, 380);
  s.way(1); assert.equal(s.ghost(), null); assert.equal(s.offerLap(400, 0.5, pts(800)), true); s.way(0); s.rider(false); assert.equal(s.ghost().lapTime, 300, 'the old one is as it was');
  assert.deepEqual([...shelf.keys()].filter((k) => k.startsWith(one.ghostKey)).sort(), [one.ghostKey, `${one.ghostKey}.me`, `${one.ghostKey}.me.back`].sort());
  const all = await s.giveAll(reg); assert.deepEqual(all.ghosts.map((g) => [g.course, g.lapTime]), [['one', 300], ['one~me', 380], ['one~me~back', 400]]);
  const b = place(); assert.deepEqual(b.s.takeAll({ rides: [], ghosts: [...all.ghosts, { ...all.ghosts[0], course: 'one~else' }] }, reg), { rides: 0, laps: 3 }); assert.equal(JSON.parse(shelf.get(`${one.ghostKey}.me`)).lapTime, 380);
});

test('a best lap from before that is yours when the ride it comes from was', () => {
  const one = reg.get('one'), put = (rides) => { shelf.clear(); shelf.set('hb.rides.v1', JSON.stringify(rides)); shelf.set(one.ghostKey, JSON.stringify(lap('one', 2, 300.5))); const s = createStatsStore(() => {}); s.setCourse(one); s.rider(true); return s.ghost(); };
  assert.equal(put([ride('mine0001', 5000)]).lapTime, 300.5, '187 W: pedalled'); assert.equal(put([ride('game0001', 5000, { avgW: 220 })]), null, '220 W all the way: the game’s rider'); assert.equal(put([ride('game0002', 5000, { by: 0 })]), null); assert.equal(put([]), null);
});

test('records are from your own rides, and a lap of the game’s rider only stands where there is no other', async () => {
  const { summarize } = await import('../src/ui/stats.js'), S = summarize([ride('game0001', 9000, { avgW: 220, bestLap: 280 }), ride('mine0001', 5000, { by: 1, bestLap: 350 }), ride('game0002', 7000, { by: 0, course: 'two', layout: 1, bestLap: 200 })], reg);
  assert.equal(S.R.bestLapBy.one.v, 350); assert.equal(S.R.bestLapBy.two.v, 200); assert.equal(S.R.longest.v, 5000); assert.equal(S.T.rides, 3); assert.equal(S.T.dist, 21000); assert.equal(S.own, 1);
  assert.equal(summarize([ride('game0001', 9000, { avgW: 220, bestLap: 280 })], reg).R.longest.v, 9000, 'before the first own ride everything stands as it did');
});
