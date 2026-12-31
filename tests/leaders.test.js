// The leaderboards: who came where on a ride, everybody's best lap with yours among them (src/ui/placing.js, src/ui/leaders.js, src/ride/field.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { Route, Physics } from '../src/ride/route.js';
import { CLUB } from '../src/ride/club.js';
import { Field, Lane, bestLap, lapTime, wattsFor } from '../src/ride/field.js';
import { fmtGap, keepStanding, ordinal, readStanding, standing } from '../src/ui/placing.js';

const kept = new Map(); globalThis.localStorage = { getItem: (k) => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
const { lapLine, resultHtml, resultWords, withYou } = await import('../src/ui/leaders.js'), { createStatsStore } = await import('../src/ui/stats.js');

function loop() {
  const pts = [], n = 500; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, R = 320 + 34 * Math.sin(a * 5); pts.push([Math.cos(a) * R, 14 * (1 - Math.cos(a)) / 2, Math.sin(a) * R]); }
  return new Route({ pts }, { closed: true });
}
const route = loop(), lane = new Lane(route, 1.3), plain = (html) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
function ride(minutes, watts) {
  const field = new Field({ there: lane, crr: 0.01 }).lineUp(5), p = new Physics(), me = { s: 0, dist: 0, v: 2.5, off: 0, to: 0, turned: false, busy: false }; p.P = watts; p.m = 83; p.Crr = 0.01; p.v = 2.5;
  for (let t = 0; t < minutes * 60; t += 0.1) { me.v = p.step(0.1, route.gradient(me.s)); me.s = route.advance(me.s, me.v * 0.1); me.dist += me.v * 0.1; field.step(0.1, me); } return { field, me };
}

test('first, second, third, and the gaps', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 61, 101, 111, 112].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '61st', '101st', '111th', '112th']);
  assert.deepEqual([0.2, 4.4, 59.4, 59.6, 136, 3900, -7].map(fmtGap), ['0 s', '4 s', '59 s', '1:00', '2:16', '1 h 5', '7 s']);
});

test('who came where: in the order of the ride, kept small, and the same again when it is opened later', () => {
  const { field, me } = ride(18, 190), all = standing(field), mine = all.findIndex((x) => !x.who);
  assert.equal(all.length, CLUB.length + 1); assert.equal(mine + 1, field.place); assert.ok(field.place > 5 && field.place < 55, `${field.place}`); for (let i = 1; i < all.length; i++) assert.ok(all[i - 1].d >= all[i].d);
  const small = JSON.parse(JSON.stringify(keepStanding(field))); assert.ok(JSON.stringify(small).length < 1800); const back = readStanding(small, me.dist, field.place);
  assert.deepEqual(back.map((x) => x.who && x.who.id), all.map((x) => x.who && x.who.id)); back.forEach((x, i) => { if (x.who) assert.ok(i < mine ? x.gap >= -0.1 : x.gap <= 0.1, `${x.who.name} ${x.gap}`); });
  assert.ok(back[0].gap > back[mine - 1].gap && back[back.length - 1].gap < back[mine + 1].gap); assert.ok(back[0].gap > 60);
});

test('level within half a metre: the place that was noted counts', () => {
  const list = [[CLUB[40].id, 5000, 3], [CLUB[30].id, 4000, 0], [CLUB[2].id, 3000, -90]];
  assert.equal(readStanding(list, 4000.3, 3).findIndex((x) => !x.who), 2); assert.equal(readStanding(list, 4000.3).findIndex((x) => !x.who), 1); assert.equal(readStanding(list, 4000.3, 99).findIndex((x) => !x.who), 1);
});

test('nobody else there, or a list that is not whole: no leaderboard', () => {
  for (const x of [null, undefined, [], 'x', [[999, 1, 1]], [[CLUB[0].id, 'far', 1]], [[CLUB[0].id, 1, 1], [CLUB[0].id, 2, 2]], [null]]) assert.equal(readStanding(x, 100, 1), null);
});

test('best laps: the strong are quicker than the weak, and the watts for a lap are enough for it', () => {
  const laps = CLUB.map((who) => ({ who, time: bestLap(lane, who, 0.01) })).sort((a, b) => a.time - b.time); assert.ok(laps.every((x) => x.time > 120 && x.time < 900)); assert.ok(laps[0].who.w > 330 && laps[59].who.w < 130, `${laps[0].who.name} ${laps[59].who.name}`);
  const p = new Physics(); p.m = 84; p.Crr = 0.01; p.h = 1 / 40; let last = Infinity;
  for (const time of [600, 400, 300, 240]) { const w = wattsFor(lane, p, time), q = last; last = w; assert.equal(w % 5, 0); assert.ok(lapTime(lane, p, () => w) <= time, `${time}: ${w}`); assert.ok(lapTime(lane, p, () => w - 8) > time, `${time}: ${w} is more than needed`); assert.ok(q === Infinity || w > q); }
  assert.equal(wattsFor(lane, p, 60), null);
  const own = laps[20].time + 0.01, all = withYou(laps, own); assert.equal(all.findIndex((x) => !x.who), 21); assert.equal(withYou(laps, null), laps); assert.match(plain(lapLine(laps, own)), /^22nd of 61 on the leaderboard\. Next: /); assert.match(plain(lapLine(laps, null)), /^Leaderboard Fastest: /); assert.match(plain(lapLine(laps, 1)), /^1st of 61 .*Nobody is faster!$/);
});

test('the result in words, and the table', () => {
  const A = CLUB[40], B = CLUB[12], list = readStanding([[A.id, 5000, 74], [B.id, 3000, -0.4]], 4000, 2);
  assert.equal(plain(resultWords(2, 3, list)), `You finished 2nd of 3 riders. ${A.name} was 1 minute 14 seconds in front of you and ${B.name} less than a second behind.`);
  assert.equal(plain(resultWords(1, 2, readStanding([[A.id, 100, -3]], 200, 1))), `You finished first of 2 riders. ${A.name} was 3 seconds behind you.`); assert.equal(plain(resultWords(9, 61, null)), 'You finished 9th of 61 riders.');
  const own = plain(resultHtml({ list, time: 600, watts: 181.4, mine: true })), game = plain(resultHtml({ list, time: 600, watts: 220, mine: false })); assert.ok(own.includes(`${A.name} usually rides at about ${A.w} watts. You pushed 181 on average.`)); assert.ok(!game.includes('You pushed')); assert.ok(own.includes('▲ 1:14') && own.includes('▼ 0.4 s') && own.includes('made up by the game'));
});

test('the place stays with the ride', () => {
  kept.clear(); const store = createStatsStore(); store.save({ id: 'ride-aaaa', course: 'horbury', layout: 1, start: 1e12, time: 600, dist: 4000, avgW: 220, place: 24, of: 61 }); store.save({ id: 'ride-bbbb', course: 'horbury', layout: 1, start: 2e12, time: 600, dist: 4000, avgW: 220 }); store.save({ id: 'ride-cccc', course: 'horbury', layout: 1, start: 3e12, time: 600, dist: 4000, avgW: 220, place: 70, of: 61 });
  const all = createStatsStore().all(), of = (id) => all.find((r) => r.id === id); assert.deepEqual([of('ride-aaaa').place, of('ride-aaaa').of], [24, 61]); assert.equal(of('ride-bbbb').place, undefined); assert.equal(of('ride-cccc').place, undefined);
});
