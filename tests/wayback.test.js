// Turning round on a ride (ride/wayback.js): the same loop the other way, on the other lane, with every place as far from the lap line as before
import test from 'node:test';
import assert from 'node:assert/strict';
import { Route } from '../src/ride/route.js';
import { bothWays, otherLane, wayBack } from '../src/ride/wayback.js';
import { SegmentIndex } from '../src/world/heightfield.js';

const N = 400, R = 160;   // a round loop of about a kilometre with one hill, ridden to the left (against the clock seen from above, x to the right and z towards the viewer)
const ring = (r = R, n = N) => Array.from({ length: n + 1 }, (_, i) => { const a = (i % n) / n * Math.PI * 2; return [r * Math.cos(a), 20 + 12 * Math.sin(a) ** 2 * (a < Math.PI ? 1 : 0), -r * Math.sin(a)]; });
const loop = () => new Route({ pts: ring() }, { closed: true });
const P = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } });
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('the way back is as long, and every place is as far from the lap line', () => {
  const there = loop(), W = bothWays(there, wayBack(there)), a = P(), b = P();
  for (const s of [0, 1, 250, 499.5, 800, there.lap - 1]) { W.turn(false); const u = W.across(s); W.at(s, a); W.turn(true); W.at(u, b); assert.ok(far(a, b) < 0.02, `${s} -> ${u}: ${far(a, b)}`); assert.ok(Math.abs(a.y - b.y) < 0.01); assert.ok(Math.abs(W.own(u) - (s || W.lap)) < 1e-6); assert.ok(Math.abs(((W.across(u) - s) % W.lap + W.lap) % W.lap) < 1e-6); }
  assert.equal(W.lap, there.lap); assert.equal(W.length, there.length);
});
test('what goes up on the way there goes down on the way back, and it points the other way', () => {
  const there = loop(), W = bothWays(there, wayBack(there));
  for (const s of [60, 130, 300, 420]) { const g = there.gradient(s), h = there.heading(s), k = there.bend(s); W.turn(true); const u = W.lap - s; assert.ok(Math.abs(W.gradient(u) + g) < 1e-3, `${W.gradient(u)} ${g}`); const d = W.heading(u) - h; assert.ok(Math.abs(Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) - Math.PI) < 0.02); assert.ok(Math.abs(W.bend(u) + k) < 1e-3); W.turn(false); }
  assert.ok(Math.abs(W.back.climb - there.climb) < 0.2, 'as much climbing in a lap');
});
test('turned round and back again it is the ride it was', () => { const there = loop(), W = bothWays(there, wayBack(there)), a = P(), b = P(); W.turn().turn(); for (const s of [3, 333, 900]) { there.at(s, a); W.at(s, b); assert.equal(far(a, b), 0); assert.equal(W.gradient(s), there.gradient(s)); assert.equal(W.own(s), s); } });
test('a start section is only ridden the usual way: from there no turning, and afterwards back on the loop alone', () => {
  const L = ring(), lead = Array.from({ length: 60 }, (_, i) => [R, 20, 120 - i * 2]), there = new Route({ pts: [...lead, ...L], lead: 60 }, { closed: true }), W = bothWays(there, wayBack(there)), a = P(), b = P();
  assert.ok(there.lead > 100); assert.equal(W.across(40), null); const s = there.lead + 200; W.at(s, a); const u = W.across(s); W.turn(); W.at(u, b); assert.ok(far(a, b) < 0.02); assert.equal(W.lead, 0); assert.equal(W.length, there.lap); assert.ok(Math.abs(W.own(u) - s) < 1e-6);
  const t = W.across(u); assert.ok(t >= there.lead + there.lap, 'from the second lap on, so that looking back never sees the start section'); W.turn(); W.at(t, b); assert.ok(far(a, b) < 0.02);
});
test('a ride with a finish goes one way', () => { const there = loop(), W = bothWays(there); assert.equal(W.across(100), null); W.turn(); assert.equal(W.turned, false); });
test('on a road the way back keeps to the other lane; on a path both share the line', () => {
  const roads = new SegmentIndex(24), mid = ring(R - 1.2, 200); for (let i = 0; i < 200; i++) { const a = mid[i], b = mid[i + 1], ref = { _w: i < 100 ? 6.5 : 2.2 }; roads.add(a[0], a[1], a[2], b[0], b[1], b[2], ref._w / 2, ref); }
  // (ridden against the clock the left lane is the inner one: here the line runs 1.2 m outside the middle, so it is on the right; turn the ring round to be on the left)
  const there = new Route({ pts: ring().reverse() }, { closed: true }), o = otherLane(there, roads), back = wayBack(there, o), b = P(), c = P(); let most = 0;
  for (let s = 0; s < there.lap; s += 7) { there.at(there.lap - s, c); back.at(s, b); const r = Math.hypot(b.x, b.z), half = -Math.atan2(b.z, b.x) > 0; if (half && Math.abs(b.z) > 40) assert.ok(Math.abs(r - (R - 2.4)) < 0.15, `${s}: ${r}`); if (!half && Math.abs(b.z) > 40) assert.ok(Math.abs(r - R) < 0.1, `${s}: ${r}`); most = Math.max(most, far(b, c)); }
  assert.ok(most < 2.6);
});
