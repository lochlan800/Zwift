// A course with a start section ridden once, then a lap that repeats (route.js lead-in). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Route, sliceLine } from '../src/ride/route.js';

// a start section coming in from the east, joining a 400 m square lap at its south-east corner; the lap line is 25 m on
const loop = [], N = 200;
for (let k = 0; k < N; k++) {   // clockwise square, 100 m sides, starting 25 m along the south side (heading west)
  const d = (25 + k * 2) % 400, e = d % 100, side = Math.floor(d / 100);
  loop.push(side === 0 ? [100 - e, 100] : side === 1 ? [0, 100 - e] : side === 2 ? [e, 0] : [100, e]);
}
const lead = []; for (let k = 0; k < 100; k++) lead.push([300 - k * 2, 100]);     // 200 m to the corner
for (let k = 0; k < 13; k++) lead.push([100 - k * 2, 100]);                       // and on to the lap line
const y = (x, z) => 50 + 0.05 * z;
const P3 = (a) => a.map(([x, z]) => [x, y(x, z), z]);
const def = { pts: [...P3(lead), ...P3(loop)], lead: lead.length };
const V = () => ({ set(x, yy, z) { this.x = x; this.y = yy; this.z = z; return this; } });

test('lengths: the lead-in is ridden once and is not part of the lap', () => {
  const r = new Route(def, { closed: true });
  assert.ok(Math.abs(r.lead - 225) < 1.5, `lead ${r.lead}`);
  assert.ok(Math.abs(r.lap - 400) < 3, `lap ${r.lap}`);
  assert.ok(Math.abs(r.length - r.lead - r.lap) < 1e-9);
  assert.equal(r.lapsAt(0), 0); assert.equal(r.lapsAt(r.lead + r.lap - 1), 0); assert.equal(r.lapsAt(r.lead + r.lap + 1), 1); assert.equal(r.lapsAt(r.lead + 7.5 * r.lap), 7);
});

test('riding on goes round the lap for ever and never back to the start', () => {
  const r = new Route(def, { closed: true }), p = V(), q = V();
  r.at(0, p); assert.ok(p.x > 299);
  let s = 0, dist = 0; r.at(s, q);
  while (dist < r.lead + 6 * r.lap) {
    s = r.advance(s, 1.7); dist += 1.7; r.at(s, p);
    assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < 1.9, `jump at ${dist}`);
    if (dist > r.lead) { assert.ok(p.x < 101, `back on the start section at ${dist}`); assert.ok(Math.abs((r.wrapS(s) - r.lead) - (dist - r.lead) % r.lap) < 1e-6); }
    q.set(p.x, p.y, p.z);
  }
  // looking back from just past the lap line on a later lap sees the end of the lap, not the start section
  r.at(r.advance(0, r.lead + r.lap + 1) - 30, p); assert.ok(p.x < 100.5 && p.z < 100, JSON.stringify(p));
  r.at(r.lead + 1 - 30, p); assert.ok(p.x > 100, 'first time round it is the start section');
});

test('no step in height, slope or corner speed across the lap line', () => {
  const r = new Route(def, { closed: true }); r.buildCornerLimits(0.55);
  for (const s0 of [r.lead, r.length, r.lead + 2 * r.lap]) {
    assert.ok(Math.abs(r.smoothY(s0 - 0.01) - r.smoothY(s0 + 0.01)) < 0.02);
    assert.ok(Math.abs(r.gradient(s0 - 0.5) - r.gradient(s0 + 0.5)) < 0.01);
    assert.ok(Math.abs(r.vmax(s0 - 0.5) - r.vmax(s0 + 0.5)) < 2);
  }
});

test('plain loops and open lines are untouched', () => {
  const a = new Route({ pts: P3(loop) }, { closed: true }), b = new Route({ pts: P3(lead) }, { closed: false });
  assert.equal(a.lead, 0); assert.equal(a.lap, a.length); assert.equal(a.wrapS(-5), a.length - 5); assert.equal(a.advance(a.length - 1, 3), 2);
  assert.equal(b.lead, 0); assert.equal(b.lap, b.length); assert.ok(b.wrapS(1e6) < b.length);
  assert.equal(sliceLine(def, 10, 100).lead, undefined);
});

test('the camera behind the rider has somewhere to stand at the very start', () => {
  for (const [route, name] of [[new Route(def, { closed: true }), 'with a start section'], [new Route({ pts: P3(loop) }, { closed: true }), 'a plain lap'], [new Route({ pts: P3(lead) }, { closed: false }), 'from A to B']]) for (const s of [0, 0.5, 2, 3.4, 10]) {
    const at = { set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, you = { set: at.set }; route.before(s, 3.4, at); route.at(s, you);
    const d = Math.hypot(at.x - you.x, at.z - you.z); assert.ok(d > 3.2 && d < 3.5, `${name}, ${s} m from the start: ${d.toFixed(2)} m behind`);
  }
});
