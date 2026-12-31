import test from 'node:test';
import assert from 'node:assert/strict';
import { sky, Round, most, starsFor, heightFor, wattsFor, kind, CLOUD, GOLD, SQUARE, PIECES } from '../src/play/kite.js';
import { tidy, table, challengeText, readChallenge } from '../src/play/scores.js';

const days = Array.from({ length: 60 }, (_, i) => 20800 + i);
// somebody who sees what comes and answers a little late, by hand
const player = (R, late = 0.12, sure = 1) => { let hold = false, wait = 0; return (dt) => { wait -= dt; const o = R.items.slice(R.next).find((x) => x.k !== CLOUD), soon = o ? o.h : 0.4, at = R.h + R.v * 0.16; if (wait <= 0) { hold = at < soon + (1 - sure) * 0.3 * Math.sin(R.t * 3); wait = late; } return hold; }; };
const fly = (R, input) => { while (!R.over) { R.step(1 / 60, input(1 / 60)); R.news.length = 0; } return R; };

test('the same day gives everyone the same sky, another day another one', () => {
  assert.deepEqual(sky(20817, false), sky(20817, false)); assert.notDeepEqual(sky(20817, false), sky(20818, false)); assert.notDeepEqual(sky(20817, false).map((o) => o.h), sky(20817, true).map((o) => o.h));
});
test('every sky is in order, inside the sky, long enough and never steeper than the kite can fly', () => {
  for (const legs of [false, true]) for (const d of days) {
    const K = kind(legs), S = sky(d, legs), c = S.filter((o) => o.k !== CLOUD); let gap = 0;
    assert.ok(S.every((o, i) => o.h >= 0.05 && o.h <= 0.95 && o.t > 2 && o.t < K.secs - 1 && (!i || o.t >= S[i - 1].t)), `${d} ${legs}`); assert.ok(c.length > (legs ? 95 : 95) && c.length < 260, `${d} ${legs}: ${c.length} squares`); assert.ok(S.some((o) => o.k === GOLD) && S.some((o) => o.k === CLOUD), `${d} ${legs}: gold and clouds`);
    for (let i = 1; i < c.length; i++) { const dt = c[i].t - c[i - 1].t, dh = Math.abs(c[i].h - c[i - 1].h); gap = Math.max(gap, dt); if (dt > 1e-6) assert.ok(dh - 2 * K.reach * 0.6 <= K.slope * 1.75 * dt, `${d} ${legs}: too steep at ${c[i].t.toFixed(1)} s (${dh.toFixed(2)} in ${dt.toFixed(2)} s)`); }
    assert.ok(gap < (legs ? 9 : 3.2), `${d} ${legs}: ${gap.toFixed(1)} s without anything`);
  }
});
test('a careful player gets two or three stars, a poor one fewer, one who does nothing none', () => {
  let sum = 0;
  for (const d of days.slice(0, 12)) {
    const top = most(d, false), R = new Round({ seed: d }), g = fly(R, player(R)); sum += g.score / top; assert.ok(starsFor(g.score, top) >= 2, `${d}: ${g.score} of ${top}, ${g.caught} caught, ${g.missed} missed`); assert.ok(g.score <= top);
    const Q = new Round({ seed: d }), q = fly(Q, player(Q, 0.45, 0.2)); assert.ok(q.score < g.score, `${d}: careless ${q.score}, careful ${g.score}`);
    const N = fly(new Round({ seed: d }), () => false); assert.ok(starsFor(N.score, top) === 0 && N.h === 0, `${d}: nothing done ${N.score} of ${top}`); const U = fly(new Round({ seed: d }), () => true); assert.ok(starsFor(U.score, top) <= 1, `${d}: held all the time ${U.score} of ${top}`);
  }
  assert.ok(sum / 12 > 0.8, `on average ${(sum / 12).toFixed(2)}`);
});
test('with a trainer: your own pace is what counts, not how strong you are', () => {
  const ride = (base, d) => { const R = new Round({ seed: d, legs: true, base }); return fly(R, () => { const o = R.items.slice(R.next).find((x) => x.k !== CLOUD && x.t > R.t + 0.9), want = o ? wattsFor(o.h, base) : base; R._w = (R._w ?? base) + Math.max(-base / 100, Math.min(base / 100, want - (R._w ?? base))); return R._w; }); };   // (legs need a second to answer)
  for (const d of days.slice(0, 8)) { const a = ride(110, d), b = ride(260, d), top = most(d, true); assert.ok(Math.abs(a.score - b.score) < 0.03 * top, `${d}: ${a.score} and ${b.score}`); assert.equal(starsFor(a.score, top), 3, `${d}: ${a.score} of ${top}, missed ${a.missed} of ${a.missed + a.caught}`); }
});
test('watts and heights belong together', () => {
  for (const base of [40, 90, 150, 300]) for (const h of [0, 0.2, 0.44, 0.7, 1]) assert.ok(wattsFor(h, base) === 0 || Math.abs(heightFor(wattsFor(h, base), base) - h) < 1e-9, `${base} ${h}`); assert.equal(heightFor(2000, 150), 1); assert.equal(heightFor(0, 150), 0); assert.ok(Math.abs(wattsFor(1, 200) - 300) < 1e-9);
});
test('eight in a row make a whole bar and count for more; a miss costs a step, a cloud everything', () => {
  const R = new Round({ seed: 1 }); R.items = [...Array.from({ length: 20 }, (_, i) => ({ t: 1 + i * 0.1, h: 0, k: SQUARE })), { t: 3.2, h: 0.9, k: SQUARE }, { t: 3.3, h: 0, k: SQUARE }, { t: 3.4, h: 0.05, k: CLOUD }, { t: 3.5, h: 0.05, k: GOLD }]; const seen = []; while (R.t < 3.8) { R.step(1 / 30, false); seen.push(...R.news.splice(0)); }
  assert.equal(seen.filter((e) => e.whole).length, 2); assert.equal(seen.find((e) => e.k === 'miss').down, true); assert.equal(seen.filter((e) => e.k === 'wet').length, 1); assert.equal(R.caught, 22); assert.equal(R.longest, 20); assert.equal(R.bars, 2);
  // 7 at 1, 8 at 2, 5 at 3, a miss (back to 2), 1 at 2 (9 in a row), a cloud, a golden one at 1
  assert.equal(R.score, 7 * 10 + 8 * 20 + 5 * 30 + 2 * 50 + 20 + 50); assert.equal(PIECES, 8);
});
test('slow pictures give nearly the same flight as quick ones', () => { const a = new Round({ seed: 5 }), b = new Round({ seed: 5 }); for (let i = 0; i < 600; i++) a.step(1 / 60, Math.floor(i / 30) % 2 === 0); for (let i = 0; i < 100; i++) b.step(0.1, Math.floor(i / 5) % 2 === 0); assert.ok(Math.abs(a.h - b.h) < 0.03 && Math.abs(a.score - b.score) <= 40, `${a.h} ${b.h}, ${a.score} ${b.score}`); });
test('names, the list and a challenge in a link', () => {
  assert.equal(tidy('  Mum <b> \u202e & Dad   and everybody else '), 'Mum b & Dad and'); const r = (n, s, m = 0, d = 1) => ({ t: s, s, q: 1, m, n, d, r: 1, p: 0 });
  assert.deepEqual(table([r('Mum', 100), r('mum', 300), r('Dad', 200), r('Dad', 900, 1), r('', 50)], false).map((x) => [x.n, x.s]), [['mum', 300], ['Dad', 200], ['', 50]]); assert.deepEqual(table([r('A', 10, 0, 1), r('A', 20, 0, 2)], false, 1).map((x) => x.s), [10]);
  const c = { d: 20817, s: 3420, m: 1, n: 'Zoë & J. 100%' }; assert.deepEqual(readChallenge('?q=low&kite=' + challengeText(c)), c); assert.equal(readChallenge('?kite=1.2'), null); assert.equal(readChallenge(''), null); assert.equal(readChallenge('?kite=1.99999999.h.x'), null); assert.equal(readChallenge('?kite=5.10.h.%3Cimg%20src%3Dx%3E').n, 'img src=x');
});
