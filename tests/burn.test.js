// Calories and chocolate bars (src/ui/burn.js), and what the ride history makes of them (src/ui/stats.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { BAR, SQUARES, bars, burnt, chocolate, fmtBars, fmtKcal, squaresLeft, wattsAt } from '../src/ui/burn.js';

const shelf = new Map(); globalThis.localStorage = { getItem: (k) => (shelf.has(k) ? shelf.get(k) : null), setItem: (k, v) => shelf.set(k, String(v)), removeItem: (k) => shelf.delete(k) };
globalThis.window = globalThis.window || {};
const { createStatsStore, summarize } = await import('../src/ui/stats.js'), { buildRegistry } = await import('../src/courses/registry.js');
const reg = buildRegistry([{ id: 'one', name: 'One', layout: 1 }]);
const ride = (id, kj, more = {}) => ({ id, start: Date.now() - 1000, time: 1200, dist: 8000, elev: 60, kj, maxV: 12, avgW: kj / 1.2, laps: 1, bestLap: 1190, course: 'one', layout: 1, ...more });

test('an hour at 200 W is about 720 calories and a good three bars', () => {
  const kj = 200 * 3600 / 1000; assert.equal(burnt({ kj }), 720); assert.equal(fmtKcal(kj), '720'); assert.equal(fmtBars(kj), '3.1');
});
test('a bar counts when all of it is gone, not before', () => {
  assert.equal(fmtBars(BAR - 0.5), '0.9'); assert.equal(fmtKcal(BAR - 0.5), String(BAR - 1)); assert.equal(fmtBars(BAR), '1.0'); assert.equal(fmtKcal(BAR), String(BAR));
  for (let k = 1; k <= 60; k++) assert.equal(fmtBars(k * BAR), k + '.0', `${k} bars`);
  assert.equal(fmtBars(100 * BAR + 100), '100'); assert.equal(fmtBars(1234 * BAR), (1234).toLocaleString());
});
test('nothing silly from odd numbers', () => {
  for (const x of [0, -5, NaN, undefined, null, Infinity, 'x']) { assert.equal(fmtBars(x), '0.0'); assert.equal(fmtKcal(x), '0'); assert.equal(bars(x), 0); assert.deepEqual(squaresLeft(x), Array(SQUARES).fill(1)); }
  assert.equal(burnt({}), 0); assert.equal(burnt({ kj: NaN, kcal: -3 }), 0);
});
test('the squares go one after the other, and a new bar is whole again', () => {
  assert.deepEqual(squaresLeft(0), [1, 1, 1, 1, 1, 1, 1, 1]);
  let before = SQUARES; for (let k = 0; k < BAR; k += 1.7) { const l = squaresLeft(k), sum = l.reduce((a, b) => a + b, 0); assert.ok(sum <= before + 1e-9); before = sum; assert.ok(l.filter((v) => v > 0 && v < 1).length <= 1, 'only one is being burnt'); assert.ok(l.every((v, i) => i === 0 || v >= l[i - 1]), 'in their order'); assert.ok(Math.abs(sum - SQUARES * (1 - k / BAR)) < 1e-6); }
  assert.deepEqual(squaresLeft(BAR), squaresLeft(0)); assert.deepEqual(squaresLeft(BAR * 7), squaresLeft(0));
});
test('the picture has a square for each part, and no ids or outside files', () => {
  const p = chocolate('big'); assert.equal((p.match(/class="sq"/g) || []).length, SQUARES); assert.match(p, /class="choc big"/); assert.doesNotMatch(p, /\sid=|url\(|href/);
  for (let i = 0; i < SQUARES; i++) assert.ok(p.includes(`--i:${i}"`));
});
test('a trainer that knows only its speed: watts like those of a flat road', () => {
  assert.equal(wattsAt(0, 84), 0); assert.equal(wattsAt(0.5, 84), 0); const w = wattsAt(30 / 3.6, 84); assert.ok(w > 120 && w < 180, `30 km/h: ${w.toFixed(0)} W`); assert.ok(wattsAt(40 / 3.6, 84) > w * 1.8); assert.ok(wattsAt(30 / 3.6, 100) > w);
});
test('old rides count from the work they have saved, and are left as they were', () => {
  shelf.clear(); const old = [ride('old00001', 300), ride('old00002', 160.5)]; shelf.set('hb.rides.v1', JSON.stringify(old)); const s = createStatsStore(() => {}); assert.deepEqual(s.all().map((r) => r.id).sort(), ['old00001', 'old00002']);
  for (const r of s.all()) { assert.deepEqual(r, old.find((x) => x.id === r.id), 'not a field more'); }
  const S = summarize(s.all(), reg); assert.equal(S.T.kcal, 460.5); assert.equal(S.week.kcal, 460.5); assert.equal(S.R.burn.r.id, 'old00001'); assert.equal(fmtBars(S.T.kcal), '2.0');
});
test('a ride with a number of its own keeps it, also after a restart', () => {
  shelf.clear(); const s = createStatsStore(() => {}); s.save(ride('speed001', 0, { kcal: 187.25 })); s.save(ride('power001', 240, { kcal: 0 })); const again = createStatsStore(() => {}).all(), by = (id) => again.find((r) => r.id === id);
  assert.equal(by('speed001').kcal, 187.25); assert.equal(burnt(by('speed001')), 187.25); assert.ok(!('kcal' in by('power001'))); assert.equal(burnt(by('power001')), 240); assert.equal(summarize(again, reg).T.kcal, 427.25); assert.equal(summarize(again, reg).T.kj, 240);
});
test('no rides yet', () => { const S = summarize([], reg); assert.equal(S.T.kcal, 0); assert.equal(S.R.burn, null); assert.equal(fmtBars(S.week.kcal), '0.0'); });
