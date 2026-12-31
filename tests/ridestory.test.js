// The ride in plain words (src/ui/ridestory.js): whatever the ride was like, every sentence has to be whole. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Tape, read, MEASURED, FROM_SPEED, GAME } from '../src/ride/tape.js';
import { lapsOf } from '../src/ride/sums.js';
import { climbWords, clock, heartWords, lapWords, legWords, placeWords, powerWords, spell, story, tall } from '../src/ui/ridestory.js';

const whole = (s, what) => { assert.equal(typeof s, 'string', what); assert.doesNotMatch(s, /NaN|undefined|null|Infinity|\[object|  | ,|\.\./, `${what}: ${s}`); assert.equal((s.match(/<b>/g) || []).length, (s.match(/<\/b>/g) || []).length, what); };
const ride = (secs, { w = 180, hr = null, cad = 85, src = MEASURED, v = 8, lap = 0, climbs = [], streets = [], turns = [] } = {}) => {
  const T = new Tape({ id: 'x', course: 'horbury', layout: 1, start: 1e12, lap, lead: 0, closed: lap > 0, streets, climbs });
  for (let t = 0; t <= secs; t++) T.add(t, { w: typeof w === 'function' ? w(t) : w, y: 50 + t / 20, x: t * v, z: 0, g: 0.01, hr: hr && hr(t), cad: typeof cad === 'function' ? cad(t) : cad, src, d: t * v }, 1e12 + t * 1000);
  for (const [t, d, u, way] of turns) T.turn(t, d, u, way); return read(structuredClone(T.pack()));
};
const saved = (secs, o = {}) => ({ id: 'x', course: 'horbury', layout: 1, start: 1e12, time: secs, dist: secs * 8, elev: secs / 20, avgW: 180, laps: 0, bestLap: null, by: 1, ...o });

test('times and heights in words', () => {
  assert.deepEqual([0, 9, 61, 3599, 3600, 7325, -4].map(clock), ['0:00', '0:09', '1:01', '59:59', '1:00:00', '2:02:05', '0:00']);
  assert.deepEqual([0, 1, 45, 60, 61, 1063, 3600, 4320, 7199].map(spell), ['0 seconds', '1 second', '45 seconds', '1 minute', '1 minute 1 second', '17 minutes 43 seconds', '1 hour', '1 hour 12 minutes', '2 hours']);
  for (let m = 5; m < 9000; m = m * 1.07 + 1) { whole(tall(m), `${m} m`); assert.ok(tall(m).length > 5, `${m}`); } assert.equal(tall(3), ''); assert.match(tall(330), /about as high as the Emley Moor mast/);
});

test('first, second, eleventh, twenty-first ride', () => {
  const said = (n) => { const list = Array.from({ length: n }, (_, i) => ({ id: `r${i}`, start: i, avgW: 200 - (i % 7) })); return placeWords(list[n - 1], list, 'power', (r) => r.avgW, (w) => `${Math.round(w)} W`); };
  for (const [n, x] of [[1, '1st'], [2, '2nd'], [3, '3rd'], [4, '4th'], [11, '11th'], [12, '12th'], [13, '13th'], [21, '21st'], [22, '22nd'], [111, '111th'], [101, '101st']]) { const s = said(n); whole(s, x); assert.ok(s.includes(`<b>${x}</b>`), s); }
  const a = { id: 'a', start: 1, bestLap: 300 }, b = { id: 'b', start: 2, bestLap: 280 }; assert.match(placeWords(b, [a, b], 'lap', (r) => r.bestLap, clock), /the best you have ever done here/); assert.match(placeWords(a, [a, b], 'lap', (r) => r.bestLap, clock), /Your best here is <b>4:40<\/b>/);
});

test('whole sentences for every kind of ride', () => {
  const climbs = [{ a: 100, b: 700, up: 24, name: 'Quarry Hill' }, { a: 900, b: 1200, up: 9, name: 'Cluntergate' }], streets = [[0, 'Cluntergate'], [2000, 'O’Connor <b>Street</b>']], tapes = { none: null, short: ride(8), minute: ride(70), long: ride(1500, { w: (t) => 150 + 90 * Math.sin(t / 30), hr: (t) => 110 + t / 40, streets }), game: ride(600, { src: GAME, w: 220 }), guess: ride(600, { src: FROM_SPEED }), idle: ride(400, { w: 0, v: 0 }), laps: ride(1500, { lap: 4000, streets, climbs }), turned: ride(1500, { lap: 4000, turns: [[300, 2400, 2400, 1]] }), back: ride(900, { lap: 4000, turns: [[0, 0, 0, 1]] }) };
  const olds = { first: [], many: Array.from({ length: 7 }, (_, i) => saved(900, { id: `o${i}`, start: 1e12 - i * 1e8, bestLap: 520 + i, bestBack: 530 + i, laps: 2 })) }, kinds = { plain: {}, lap: { bestLap: 505, laps: 1 }, laps: { bestLap: 505, laps: 3 }, slower: { bestLap: 700, laps: 2 }, back: { bestBack: 505, laps: 1 }, heart: { hr: [131, 166] }, tiny: { dist: 3, time: 0, elev: 0, avgW: 0 } };
  let n = 0; for (const [tn, T] of Object.entries(tapes)) for (const [on, old] of Object.entries(olds)) for (const [kn, k] of Object.entries(kinds)) {
    const what = `${tn} ${on} ${kn}`, laps = T ? lapsOf(T) : [], said = story({ R: saved(T ? T.n : 900, k), T, laps, old, kcal: '212', bars: '0.9' }); assert.ok(said.length >= 2, what); for (const s of said) { whole(s.html, what); assert.ok(s.html.endsWith('.'), `${what}: ${s.html}`); n++; }
    whole(lapWords(laps), what); if (T) { whole(powerWords(T), what); whole(heartWords(T), what); if (tn === 'laps') { const c = climbWords(T, (i) => T.climbs[i].name); whole(c, what); assert.match(c, /Quarry Hill<\/b>: <b>24 metres<\/b> up\. You rode it 3 times/); } }
  }
  assert.ok(n > 400, `${n} sentences`);
});

test('how fast the legs went round, in words', () => {
  const story1 = (T, r = {}) => story({ R: saved(T.n, r), T, laps: [], old: [], kcal: '212', bars: '0.9' }).map((s) => s.html).join(' ');
  const T = ride(900, { cad: (t) => (t < 100 ? 0 : t < 300 ? 72 : t === 500 ? 104 : 88) }), s = legWords(T, 1); whole(s, 'legs'); assert.match(s, /Most of the time your legs turned between <b>80<\/b> and <b>90<\/b> times a minute\. The fastest was <b>/);
  assert.match(story1(T), /Your legs went round <b>8\d<\/b> times a minute on average \(that is the RPM\), and <b>1,\d{3}<\/b> times in all\./); assert.match(story1(T, { by: 0 }), /The rider’s legs went round/); assert.match(legWords(T, 0), /the rider’s legs/);
  for (const cad of [null, 0]) { const U = ride(300, { cad }); assert.doesNotMatch(story1(U), /RPM/); whole(legWords(U, 1) || 'x', 'nothing to say'); }
  whole(legWords(ride(20), 1), 'a very short ride');
});

test('names from the map cannot become part of the page', () => {
  const T = ride(400, { streets: [[0, '<img src=x>']], w: (t) => (t > 100 && t < 170 ? 400 : 150) }), s = story({ R: saved(400), T, laps: [], old: [], kcal: '100', bars: '0.4' }).map((x) => x.html).join(' ') + powerWords(T); assert.doesNotMatch(s, /<img/);
});
