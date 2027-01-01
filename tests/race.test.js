// The levels: who may go on, how strong the others are, your rider alone without a trainer, the race itself and what there is to do along the road.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ load(url, ctx, next) { return url.endsWith('.json') ? next(url, { ...ctx, importAttributes: { type: 'json' } }) : next(url, ctx); } });
const L = await import('../src/race/levels.js'), { Alone } = await import('../src/race/alone.js'), { Race, soloTime } = await import('../src/race/race.js'), { rivals } = await import('../src/race/rivals.js'), { Moments, wakes } = await import('../src/race/moments.js');
const { Route, Physics } = await import('../src/ride/route.js'), { Lane, Field } = await import('../src/ride/field.js');

// a road of 2.4 km: flat, a hill, down again
const up = (s) => (s < 800 ? 0 : s < 1300 ? (s - 800) * 0.05 : s < 1900 ? 25 - (s - 1300) * 0.04 : 1), pts = []; for (let s = 0; s <= 2400; s += 4) pts.push([300 * Math.sin(s / 500), up(s), s]);
const route = new Route({ pts }, { closed: false }); route.buildCornerLimits(0.9); const lane = new Lane(route, 2.5), body = { kg: 84, crr: 0.004 }, GRID = [1.2, -1.15, -2.3, -3.45];
const race = (n, watts, seed = 3) => { const r = new Race({ field: new Field({ there: lane, who: rivals(n).who, crr: 0.004 }), n }); r.line({ watts, body, columns: GRID, seed }); return r; };
/** rides it at steady watts -> the result */
const ride = (r, watts, { dt = 0.05, air = 1 } = {}) => { r.begin(false); while (r.hold(dt, true)); const p = new Physics(); p.m = 84; p.v = 0; p.minV = 0; p.CdA = 0.32 * air; let s = 0; while (s < route.length) { p.P = watts; p.step(dt, route.gradient(s)); s += p.v * dt; r.field.step(dt, { s: Math.min(s, route.length), dist: s, v: p.v, off: 0, to: 0, turned: false, busy: false }); r.step(dt); } return r.finish(); };

test('ten worlds, one after the other, each of them longer, higher and with better riders', () => {
  assert.equal(L.WORLDS.length, 10); L.WORLDS.forEach((w, i) => { assert.equal(w.id, `level-${i + 1}`); assert.equal(L.numberOf(w.id), i + 1); assert.ok(w.name && w.who && w.line && w.when); if (i) { assert.ok(w.km >= L.WORLDS[i - 1].km); assert.ok(w.up > L.WORLDS[i - 1].up); } });
  for (let n = 2; n <= 10; n++) assert.ok(L.lineFor(n, 200) > L.lineFor(n - 1, 200), `${n}`);
  for (let n = 1; n <= 10; n++) { assert.ok(Math.abs(L.ratio(n, 10) - 1) < 1e-9); for (let k = 2; k <= 19; k++) assert.ok(L.ratio(n, k) < L.ratio(n, k - 1)); }
  assert.ok(L.lineFor(1, 20) >= 45);
});
test('how strong you are: from rides with a trainer, never from rides without one, or what you say yourself', () => {
  const pw = [0, 0, 0, 0, 240, 220, 200, 180]; assert.equal(L.strength([], null), null); assert.equal(L.strength([{ by: 0, pw }], null), null); assert.equal(L.strength([{ by: 1, pw }], null), 205); assert.equal(L.strength([], 200), 210); assert.equal(L.strength([], null, 150), 150); assert.equal(L.strength([{ by: 1, pw }], null, 260), 260); assert.equal(L.strength([], null, 5), null);
});
test('the first ten go through, and only then the next level opens', () => {
  const p = L.readLevels('null'); assert.equal(L.isOpen(p, 1), true); assert.equal(L.isOpen(p, 2), false);
  let r = L.record(p, 'level-1', { place: 11, time: 640 }); assert.deepEqual([r.passed, r.opened, r.stars], [false, null, 0]); assert.equal(L.isOpen(p, 2), false);
  r = L.record(p, 'level-1', { place: 10, time: 630, woke: 2 }); assert.equal(r.passed, true); assert.equal(r.first, true); assert.equal(r.opened.id, 'level-2'); assert.equal(r.stars, 1); assert.equal(L.isOpen(p, 2), true); assert.equal(L.isOpen(p, 3), false);
  r = L.record(p, 'level-1', { place: 14, time: 700, woke: 3 }); assert.equal(r.passed, false); assert.equal(r.better, false); assert.equal(L.starsOf(p, 'level-1').legs, 1); assert.equal(L.starsOf(p, 'level-1').woke, 3); assert.equal(L.isOpen(p, 2), true);   // (a bad day takes nothing away)
  r = L.record(p, 'level-1', { place: 1, time: 560 }); assert.deepEqual([r.first, r.better, r.stars], [false, true, 3]); assert.deepEqual(L.starsOf(p, 'level-1'), { legs: 3, hand: 0, woke: 3 }); assert.equal(p.done['level-1'].tries, 4);
  assert.equal(L.record(p, 'level-10', { place: 1, time: 900 }).opened, null);
  assert.deepEqual([1, 2, 3, 4, 10, 11, 20].map(L.starsFor), [3, 2, 2, 1, 1, 0, 0]);
});
test('the line of a level is settled once; only saying anew how strong you are changes it', () => {
  const p = L.readLevels('null'); assert.equal(L.settle(p, 1, 200), 124); assert.equal(L.settle(p, 1, 300), 124); assert.equal(L.settle(p, 1, 300, true), 186);
});
test('whatever lies in the store: only what makes sense is taken', () => {
  for (const bad of ['', 'x', '[]', '{"done":5}', '{"told":"much","done":{"level-1":7,"level-2":{"legs":{"place":0,"time":9}}}}', '{"done":{"__proto__":{"legs":{"place":1,"time":600}}}}']) { const p = L.readLevels(bad); assert.equal(p.told ?? null, null); assert.equal(L.isOpen(p, 2), false); }
  const p = L.readLevels('{"told":180,"done":{"level-1":{"tries":2,"line":{"legs":111},"legs":{"place":3,"time":601.5,"stars":3,"at":5,"woke":2}},"level-99":{"legs":{"place":1,"time":99}}}}'); assert.equal(p.told, 180); assert.equal(L.starsOf(p, 'level-1').legs, 2); assert.equal(L.settle(p, 1, 900), 111); assert.deepEqual(Object.keys(p.done), ['level-1']);
  const q = L.readLevels('{"told":180,"done":{"level-1":{"tries":1,"line":{"hand":140},"hand":{"place":2,"time":560,"at":5,"woke":3}}}}'); assert.equal(L.isOpen(q, 2), true); assert.deepEqual(L.starsOf(q, 'level-1'), { legs: 0, hand: 2, woke: 3 });   // (won with the button there used to be: it stays won)
});
test('a world that is still being built is not there, however well somebody rides', async () => {
  const { buildRegistry } = await import('../src/courses/registry.js'), { readFileSync } = await import('node:fs'), one = JSON.parse(readFileSync(new URL('../src/courses/level-1.json', import.meta.url), 'utf8')), next = structuredClone(one); next.id = 'level-2'; next.level = 2; next.picker.hidden = true; delete next.storage;
  const R = buildRegistry([one, next]); assert.equal(R.there('level-1'), true); assert.equal(R.there('level-2'), false); assert.equal(R.there('level-2', true), true); assert.equal(R.there('level-3', true), false); assert.ok(R.get('level-2'));
});
test('nineteen made-up riders in every world, all different, stronger from level to level', () => {
  const ids = new Set(); let sum = 0; for (let n = 1; n <= 10; n++) { const R = rivals(n); assert.equal(R.who.length, 19); assert.equal(new Set(R.who.map((r) => r.name)).size, 19); assert.equal(R.who.filter((r) => r.boss).length, 1); assert.equal(R.who[18], R.boss); for (const r of R.who) { assert.ok(!ids.has(r.id)); ids.add(r.id); assert.ok(R.kits[r.kit]); } const s = R.who.reduce((a, r) => a + r.w, 0); assert.ok(s > sum); sum = s; assert.deepEqual(rivals(n).who, R.who); }
});
test('the line is the line: just above it you go through, just below it you do not', () => {
  for (const n of [1, 5, 10]) { const w = L.lineFor(n, 220); const above = ride(race(n, w), w * 1.03), below = ride(race(n, w), w * 0.95), well = ride(race(n, w), w * L.ratio(n, 1) * 1.04); assert.ok(above.place <= 10 && above.place >= 5, `level ${n}: ${above.place}`); assert.ok(above.passed); assert.ok(below.place > 10 && below.place < 16, `level ${n}: ${below.place}`); assert.ok(!below.passed); assert.equal(well.place, 1); assert.equal(well.stars, 3); }
});
test('the list at the end has everybody once, in order, with you in your place', () => {
  const w = L.lineFor(1, 200), r = race(1, w), e = ride(r, w * 1.1); assert.equal(e.order.length, 20); assert.equal(e.order.filter((q) => !q.who).length, 1); assert.equal(e.order[e.place - 1].who, null); for (let i = 1; i < 20; i++) assert.ok(e.order[i].time >= e.order[i - 1].time - 0.5, `${i}: ${e.order[i - 1].time} ${e.order[i].time}`); assert.ok(Math.abs(r.goal.pass - soloTime(lane, body, w)) < 1e-9); assert.ok(r.goal.first < r.goal.three && r.goal.three < r.goal.pass);
});
test('nobody moves before the lights, and the lights wait for your first turn of the pedals', () => {
  const r = race(1, 124), seen = []; r.begin(true); for (let i = 0; i < 200; i++) assert.equal(r.hold(0.05, false, (k) => seen.push(k)), true); assert.deepEqual(seen, []); assert.equal(r.t, 0); let n = 0; while (r.hold(0.05, true, (k) => seen.push(k))) { n++; r.step(0.05); } assert.ok(n * 0.05 > 3.8 && n * 0.05 < 4.1); assert.deepEqual(seen, [3, 3, 2, 1, 0].slice(seen.length === 4 ? 1 : 0)); assert.equal(r.racing, true); assert.equal(r.place, 20);
});
test('the others do not wait for you and do not hurry because of you', () => {
  const w = 130, a = ride(race(1, w, 9), 90), b = ride(race(1, w, 9), 400), times = (e) => new Map(e.order.filter((q) => q.who).map((q) => [q.who.id, q.time])), A = times(a), B = times(b); let worst = 0; for (const [id, t] of A) worst = Math.max(worst, Math.abs(t - B.get(id))); assert.ok(worst < 9, `${worst.toFixed(1)} s`);
});
test('without a trainer your rider pedals on their own: well enough for everything along the road to happen', () => {
  const a = new Alone(), go = (secs, doing, left = 2000) => { let w = 0; for (let i = 0; i < secs * 20; i++) w = a.step(0.05, 120, doing, left); return w; };
  assert.ok(Math.abs(go(12, null) - 132) < 0.5); assert.ok(a.step(0.05, 120, { kind: 'wake', need: 200 }, 2000) - 132 < 5, 'no jump'); assert.ok(go(12, { kind: 'wake', need: 140 }) > 140); assert.ok(go(12, { kind: 'crane', need: 160 }) > 160); assert.ok(Math.abs(go(12, { kind: 'steady' }) - 124.8) < 0.5); assert.ok(go(12, null, 300) > 150); a.reset(); assert.equal(a.w, 0);
  const w = L.lineFor(2, 200), e = ride(race(2, w), w * 1.1); assert.ok(e.place >= 4 && e.place <= 10, `${e.place}`);
});
test('a part of the world wakes up in front of you when you push, and stays behind when you do not', () => {
  assert.ok(wakes(1) > 1 && wakes(0.9) < 1 && wakes(0) > 0); const list = [{ kind: 'wake', part: 0, s: 50, to: 400 }]; for (const [w, all] of [[150, true], [90, false]]) { let ended = null; const M = new Moments(list, (k) => 125 * k, { end: (m) => (ended = m) }); for (let t = 0, s = 0; s < 420; t += 0.05, s += 0.4) M.step(0.05, { s, v: 8, w, t }); assert.equal(M.woke, all ? 1 : 0); assert.ok(ended && ended.done === all); assert.ok(all || ended.share < 0.8); }
});
test('the crane: push and you have it, do not and it gets away; sprints are timed', () => {
  for (const [w, got] of [[190, 1], [100, 0]]) { const M = new Moments([{ kind: 'crane', s: 20 }, { kind: 'sprint', s: 500, to: 700 }], (k) => 125 * k); for (let t = 0, s = 0; s < 800; t += 0.05, s += 0.5) M.step(0.05, { s, v: 10, w, t }); assert.equal(M.caught, got); const q = M.list.find((m) => m.kind === 'sprint'); assert.ok(Math.abs(q.time - 20) < 0.11); }
});
test('the animals come along with even legs, whatever the pace, and not with restless or lazy ones', () => {
  const go = (w) => { let n = 0; const M = new Moments([{ kind: 'steady', s: 40, to: 400, of: 9 }], (k) => 125 * k, { step: (m) => (n = m.n) }); for (let t = 0, s = 0; s < 420; t += 0.05, s += 0.4) M.step(0.05, { s, v: 8, w: w(t), t }); const m = M.list[0]; assert.equal(m.state, 2); return { done: m.done, best: m.best, n, at: m.at }; };
  for (const w of [90, 150, 260]) assert.deepEqual([go(() => w).done, go(() => w).best], [true, 9], `${w} W`);
  assert.equal(go((t) => 150 + 14 * Math.sin(t * 2.1) + 9 * Math.sin(t * 5.3)).done, true, 'real legs are never quite even'); assert.ok(go((t) => (Math.floor(t / 5) % 2 ? 80 : 300)).best <= 3, 'push and rest in turn'); assert.equal(go(() => 30).best, 0, 'hardly pedalling'); assert.equal(go(() => 0).best, 0);
});
test('once you are over the line a stretch is measured against everybody, also against those who have not ridden it yet', () => {
  const r = race(1, 120, 5), e = ride(r, 260), slow = r.field.riders.filter((q) => q.d < 1300).length; assert.equal(e.place, 1); assert.ok(slow >= 3, `${slow} riders are still before the top`);
  const times = e.order.filter((q) => q.who), at = (t) => r.stretch(800, 1300, t); assert.equal(at(1).of, 20); assert.equal(at(1).place, 1); assert.equal(at(1e4).place, 20); let was = 0; for (let t = 40; t < 400; t += 5) { const p = at(t).place; assert.ok(p >= was); was = p; }
  for (const q of r.field.riders) { const a = r.field._when(q.marks, 800, Infinity), b = r.field._when(q.marks, 1300, Infinity), end = times.find((x) => x.who === q.who).time; assert.ok(b - a > 40 && b - a < 400 && b < end, `${q.who.name}: ${a.toFixed(0)} ${b.toFixed(0)} ${end.toFixed(0)}`); }
});
