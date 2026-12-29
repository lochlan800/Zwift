// Turning round in the road (ride/turn.js): slow down, half a circle to the right, away on the other side. Every metre counts, and nothing jumps
import test from 'node:test';
import assert from 'node:assert/strict';
import { Route } from '../src/ride/route.js';
import { bothWays, wayBack } from '../src/ride/wayback.js';
import { TURN, UTurn } from '../src/ride/turn.js';

const N = 400, R = 160, P = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } });
const ring = (r = R, n = N) => Array.from({ length: n + 1 }, (_, i) => { const a = (i % n) / n * Math.PI * 2; return [r * Math.cos(a), 20 + 12 * Math.sin(a) ** 2 * (a < Math.PI ? 1 : 0), -r * Math.sin(a)]; });
const ride = (beside = 0, lead = 0) => {
  const L = ring(), S = Array.from({ length: lead }, (_, i) => [R, 20, 2 * (lead - i)]), there = new Route(lead ? { pts: [...S, ...L], lead } : { pts: L }, { closed: true });
  return bothWays(there, wayBack(there, beside ? new Float64Array(there.n).fill(beside) : null));
};
const by = (e) => Math.atan2(Math.sin(e), Math.cos(e));
// ride on in steps of 3 to 30 cm, or whatever is wanted; gives every place the rider was at
function away(W, T, s, v, metres, { off = 0, step = 0.05, clear = null } = {}) {
  const out = [], p = P(); let done = 0, x = off;
  while (done < metres - 1e-6) {
    const m = Math.min(step, metres - done); v = Math.min(v, T.limit); if (T.phase === 1) x += Math.max(-0.01, Math.min(0.01, T.side - x)); s = T.go(s, m, x, clear); done += m;
    if (T.done) x = T.end; let yaw = W.heading(s), px, pz;
    if (T.phase === 2) { px = T.at.x; pz = T.at.z; yaw = T.at.yaw; } else { W.at(s, p); px = p.x + Math.cos(yaw) * x; pz = p.z - Math.sin(yaw) * x; }
    out.push({ s, x: px, z: pz, yaw, v, phase: T.phase, done: T.done, began: T.began, turned: W.turned, off: x, ridden: done });
  }
  return out;
}

test('round to the right in the road, without a jump, and back the way they came', () => {
  for (const beside of [0, 2.2, 3.4]) {
    const W = ride(beside), T = new UTurn(W); assert.ok(T.ask(300, 8)); const way = away(W, T, 300, 8, 40); let turned = 0;
    for (let i = 1; i < way.length; i++) { const a = way[i - 1], b = way[i], d = Math.hypot(a.x - b.x, a.z - b.z); assert.ok(d < 0.09 && d > 0.02, `a step of ${d} m at ${b.ridden}, ${beside}`); const y = by(b.yaw - a.yaw); if (b.phase === 2) { assert.ok(y < 1e-6, 'always to the right'); turned -= y; } assert.ok(Math.abs(y) < 0.06, `${y} at ${b.ridden}`); }
    assert.ok(Math.abs(turned - Math.PI) < 0.06, `turned by ${turned}`); assert.equal(way.filter((q) => q.began).length, 1); assert.equal(way.filter((q) => q.done).length, 1); assert.ok(W.turned);
    const end = way.find((q) => q.done), start = way.find((q) => q.began), wide = Math.hypot(end.x - start.x, end.z - start.z); assert.ok(wide > TURN.TIGHT - 0.1 && wide < 4.2, `${wide} m wide`);
    assert.ok(end.off >= -1e-6 && end.off < 1.6, `it ends ${end.off} m left of the way back`);
  }
});
test('the place on the way back is the one beside it, and every metre ridden counts', () => {
  const W = ride(2.4), T = new UTurn(W), s0 = 300, way = (T.ask(s0, 6), away(W, T, s0, 6, 60)), begin = way.find((q) => q.began), end = way[way.length - 1], at = W.own(end.s);
  const out = begin.ridden, bend = way.filter((q) => q.phase === 2).length * 0.05; assert.ok(Math.abs(at - (s0 + out - (60 - out - bend))) < 0.3, `${at}`); assert.ok(bend > 3 && bend < 7, `${bend} m of bend`);
});
test('the speed comes down gently to a walking pace', () => {
  const W = ride(), T = new UTurn(W); T.ask(100, 12); let v = 12, s = 100, t = 0; const dt = 1 / 30, V = [v];
  while (!T.done && t < 30) { const w = Math.min(v, T.limit); assert.ok(v - w < 3.6 * dt + 0.02, `${v} -> ${w}`); v = w; s = T.go(s, v * dt); V.push(v); t += dt; } assert.ok(T.done && t < 9, `${t} s`); assert.ok(Math.min(...V) >= TURN.PACE - 1e-9);
});
test('just before the lap line the lap is ridden out first', () => { const W = ride(), T = new UTurn(W), s = W.lap - 20; T.ask(s, 7); const way = away(W, T, s, 7, 40), q = way.find((p) => p.began); assert.ok(q.ridden > 20 && q.ridden < 24, `${q.ridden}`); });
test('a start section is no place to turn, and a second lap of such a ride is', () => {
  const W = ride(0, 60), T = new UTurn(W); assert.equal(T.ask(50, 6), false); assert.equal(T.phase, 0); const s = W.lead + W.lap + 200; assert.ok(T.ask(s, 6)); away(W, T, s, 6, 30); assert.ok(W.turned);
  assert.ok(T.ask(500, 6)); const way = away(W, T, 500, 6, 40); assert.equal(W.turned, false); assert.ok(way[way.length - 1].s > W.lead + W.lap);
});
test('it waits a little for a car, not for ever', () => {
  const W = ride(), T = new UTurn(W); T.ask(300, 6); const plain = away(W, T, 300, 6, 60).find((q) => q.began).ridden;
  const seen = [], V = ride(), U = new UTurn(V); U.ask(300, 6); let cars = 6; const later = away(V, U, 300, 6, 60, { clear: (o) => { seen.push(o); return --cars < 0; } }).find((q) => q.began).ridden; assert.ok(Math.abs(later - plain - 6) < 0.11, `${later} ${plain}`); assert.ok(Number.isFinite(seen[0].x + seen[0].z + seen[0].yaw));
  const Z = ride(), X = new UTurn(Z); X.ask(300, 6); const q = away(Z, X, 300, 6, 80, { clear: () => false }).find((p) => p.began); assert.ok(q && q.ridden - plain < 26, 'it goes round all the same');
});
test('it can be called off before it begins, and a slow frame gets through it whole', () => {
  const W = ride(), T = new UTurn(W); T.ask(300, 6); assert.ok(T.drop()); assert.equal(T.limit, Infinity); assert.equal(T.go(300, 5), 305); assert.equal(W.turned, false);
  T.ask(300, 6); const s = T.go(300, 45); assert.ok(T.done && W.turned); assert.equal(T.phase, 0); const out = 45 - T.past - T.len; assert.ok(out > 5 && T.past > 20); assert.ok(Math.abs(W.own(s) - (300 + out - T.past)) < 0.1, `${W.own(s)}`);
});
