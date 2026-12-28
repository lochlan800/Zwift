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
