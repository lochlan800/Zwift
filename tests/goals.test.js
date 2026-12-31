// The goal for the week and the weeks in a row (src/ui/goals.js), and the badges (src/ui/badges.js).
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.TZ = 'Europe/London';   // (a place where the clocks change)
const shelf = new Map(); globalThis.localStorage = { getItem: (k) => (shelf.has(k) ? shelf.get(k) : null), setItem: (k, v) => shelf.set(k, String(v)), removeItem: (k) => shelf.delete(k) };
const { COUNTS, dayNo, goalIn, mondayOf, readGoals, setGoal, weekGoal, weekNo, weekday } = await import('../src/ui/goals.js'), { FAMILIES, badgeList, badgesOf, left, medal, stand, yours } = await import('../src/ui/badges.js');
const { buildRegistry } = await import('../src/courses/registry.js');

const at = (y, mo, d, h = 18, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime(); let id = 0;
const ride = (start, more = {}) => ({ id: `ride${String(++id).padStart(4, '0')}`, start, time: 1500, dist: 8800, elev: 100, kj: 300, maxV: 12, avgW: 190, laps: 1, bestLap: null, course: 'one', layout: 1, by: 1, ...more });
const reg = buildRegistry([{ id: 'one', name: 'One' }, { id: 'two', name: 'Two' }, { id: 'draft', name: 'Draft', picker: { hidden: true } }]);

test('days and weeks go by the calendar, also when the clocks change', () => {
  assert.equal(weekday(at(2026, 12, 28)), 0, 'a Monday'); assert.equal(weekday(at(2027, 1, 3, 23, 59)), 6, 'a Sunday, late'); assert.equal(weekNo(at(2027, 1, 3, 23, 59)), weekNo(at(2026, 12, 28, 0, 0))); assert.equal(weekNo(at(2027, 1, 4, 0, 1)), weekNo(at(2026, 12, 28)) + 1);
  assert.equal(new Date(mondayOf(weekNo(at(2026, 12, 31)))).getTime(), at(2026, 12, 28, 0, 0));
  for (const [y, m, d] of [[2026, 3, 29], [2026, 10, 25]]) { assert.equal(dayNo(at(y, m, d, 23, 30)) - dayNo(at(y, m, d, 0, 10)), 0); assert.equal(dayNo(at(y, m, d + 1, 0, 10)) - dayNo(at(y, m, d, 23, 50)), 1); assert.equal(weekday(at(y, m, d, 23, 30)), 6); }
});

test('the goal is kept, and a new one takes nothing away from the weeks before', () => {
  shelf.clear(); assert.deepEqual(readGoals(), []); const a = setGoal(2, [], at(2026, 11, 3)); assert.deepEqual(readGoals(), a);
  const b = setGoal(5, a, at(2026, 12, 1)); assert.equal(goalIn(b, weekNo(at(2026, 10, 1))), 2, 'before the first goal: that one'); assert.equal(goalIn(b, weekNo(at(2026, 11, 29))), 2); assert.equal(goalIn(b, weekNo(at(2026, 12, 2))), 5);
  assert.equal(setGoal(3, b, at(2026, 12, 4)).length, 2, 'changed again in the same week: only the last one counts'); shelf.set('hb.goal.v1', '{broken'); assert.deepEqual(readGoals(), []); shelf.set('hb.goal.v1', '[["x",3],[10,9],[5,2]]'); assert.deepEqual(readGoals(), [[5, 2]]);
});

test('weeks in a row: rest days are part of it, one week off does not end it, two do', () => {
  const G = [[0, 2]], now = at(2026, 12, 31), W = (k, ...days) => days.map((d) => ride(mondayOf(weekNo(now) + k) + d * 86400000 + 18 * 3600000));
  let g = weekGoal([...W(-3, 0, 4), ...W(-2, 1, 2), ...W(-1, 3, 5), ...W(0, 0)], G, now); assert.deepEqual([g.goal, g.done, g.reached, g.weeks, g.rest], [2, 1, false, 3, false], 'this week is not over yet, so it takes nothing away');
  g = weekGoal([...W(-3, 0, 4), ...W(-2, 1, 2), ...W(-1, 3, 5), ...W(0, 0, 2)], G, now); assert.deepEqual([g.reached, g.weeks, g.best], [true, 4, 4]); assert.deepEqual(g.days, [true, false, true, false, false, false, false]);
  g = weekGoal([...W(-3, 0, 4), ...W(-2, 1, 2), ...W(-1, 3)], G, now); assert.deepEqual([g.weeks, g.rest], [2, true], 'a week off: still going, if this one counts');
  g = weekGoal([...W(-4, 0, 4), ...W(-3, 1, 2), ...W(-2, 0)], G, now); assert.deepEqual([g.weeks, g.rest, g.best], [0, false, 2], 'two weeks off');
  g = weekGoal([...W(0, 1, 1, 1)], G, now); assert.deepEqual([g.done, g.reached], [1, false], 'three rides on one day are one day'); g = weekGoal([ride(now, { dist: COUNTS - 1 })], G, now); assert.equal(g.done, 0);
  g = weekGoal(W(-1, 1), [], now); assert.deepEqual([g.goal, g.weeks], [null, 1], 'without a goal a week with a ride counts');
});

test('badges come from the rides that were ridden, with the day they were reached', () => {
  const none = badgesOf([], reg); assert.equal(none.got.length, 0); assert.ok(none.next.length >= 3); assert.equal(new Set(none.next.map((b) => b.family)).size, none.next.length);
  const D = (k) => at(2026, 11, 2 + k), R = [ride(D(0), { by: 0, avgW: 220 }), ride(D(1), { bestLap: 1200 }), ride(D(2), { bestLap: 1210 }), ride(D(3), { bestLap: 1190, dist: 21000, time: 3700, wx: ['rain'] }), ride(D(4), { course: 'two', bestLap: 400, bestBack: 380, elev: 250 })], B = badgesOf(R, reg, [[0, 4]]), has = (x) => B.all.find((b) => b.id === x);
  assert.equal(has('first').at, D(0)); assert.equal(has('first').ride, R[0].id); assert.equal(has('legs').at, D(1), 'the first ride with a trainer'); assert.equal(has('lap-one').at, D(1)); assert.equal(has('every').at, D(4)); assert.equal(has('back').at, D(4)); assert.equal(has('backs').at, null); assert.equal(has('backs').now, 1);
  assert.equal(has('beat-1').at, D(3), 'quicker than before, on the third'); assert.equal(has('beat-5').now, 1); assert.equal(has('far-york').at, D(3)); assert.equal(has('far-sea').at, null); assert.equal(stand(has('far-sea')), '56 of 103 km'); assert.equal(left(has('far-sea')), '46 km to go');
  assert.equal(has('ride-20').at, D(3)); assert.equal(has('hour').at, D(3)); assert.equal(has('wet').at, D(3)); assert.equal(has('thunder').at, null); assert.equal(has("up-mast").at, D(3), "400 m by then"); assert.equal(stand(has('up-scafell')), '650 of 978 m'); assert.equal(has('week-1').at, D(3), 'the fourth day of that week'); assert.equal(stand(has('rides-25')), '5 of 25'); assert.equal(left(has('rides-25')), '20 to go');
  assert.equal(B.got[0].at, D(4)); assert.ok(!B.all.some((b) => /draft/i.test(b.id + b.how)), 'a draft course asks for nothing'); assert.deepEqual(badgesOf([...R].reverse(), reg, [[0, 4]]).got.map((b) => b.id).sort(), B.got.map((b) => b.id).sort(), 'the order of the list does not matter');
  for (const b of B.all) { assert.ok(FAMILIES.some(([f]) => f === b.family), b.id); assert.match(medal(b), /^<svg class="medal/); assert.ok(b.name && b.how && b.part >= 0 && b.part <= 1); } assert.equal(new Set(B.all.map((b) => b.id)).size, B.all.length);
});

test('whose ride it was', () => { assert.equal(yours({ by: 1, avgW: 220 }), true); assert.equal(yours({ by: 2, avgW: 100 }), true); assert.equal(yours({ by: 0, avgW: 100 }), false); assert.equal(yours({ avgW: 220 }), false); assert.equal(yours({ avgW: 187.3 }), true); });

test('every badge stays within reach: none asks for watts or speed', () => { for (const b of badgeList(reg)) assert.doesNotMatch(b.how, /watt|km\/h|\bW\b/i); });
