// The drone looks ahead (ride/drone.js): it climbs over lamp posts and roofs in time, comes down under crowns, and keeps its usual height where nothing is in the way
import test from 'node:test';
import assert from 'node:assert/strict';
import { Drone } from '../src/ride/drone.js';
import { SegmentIndex } from '../src/world/heightfield.js';

const hf = { sample: () => 0 };
// a straight ride along z, 1000 m long, that is ridden again and again (the way back to the start is not looked at)
const line = (closed, lead = 0) => ({ closed, lead, length: 1000, lap: 1000 - lead, wrapS(s) { return closed ? ((s % 1000) + 1000) % 1000 : Math.max(0, Math.min(999, s)); }, advance(s, d) { return this.wrapS(s + d); }, at(s, v) { return v.set(0, 0, this.wrapS(s)); } });
const drone = ({ lamps = [], house = null, trees = [], closed = true } = {}) => {
  const I = new SegmentIndex(16); for (const [x, z, h] of lamps) I.add(x, 0, z, x, 0, z, 1.7, { h, dot: 1 });
  const bi = { find: (x, z, m = 0) => (house && Math.abs(x - house.x) < house.r + m && Math.abs(z - house.z) < house.r + m ? { b: 0, h: house.h } : null) };
  return new Drone({ route: line(closed), hf, bi, track: { sIdx: I, trees: { each(x0, z0, x1, z1, cb) { for (const t of trees) if (t[0] >= x0 && t[0] <= x1 && t[1] >= z0 && t[1] <= z1) cb(...t); } }, folk: () => [] } });
};
const fly = (D, from, to, v = 9) => { const out = []; for (let s = from; s <= to; s += v * 0.1) out.push([s, D.plan(s, v)]); return out; };
// the height it has when the rider is at s: the camera follows the plan about a second later
const near = (F, s0, s = s0 - 10) => F.reduce((a, b) => (Math.abs(b[0] - s) < Math.abs(a[0] - s) ? b : a))[1];

test('nothing in the way: always the usual height', () => { for (const [, k] of fly(drone(), 100, 400)) assert.equal(k, 2); assert.equal(Drone.up(2), 9); assert.equal(Drone.back(2), 24); });
test('over a lamp post it is up in time, and comes down again', () => {
  const F = fly(drone({ lamps: [[4, 276, 10.2]] }), 100, 420), up = Drone.up(near(F, 300));   // the drone passes the lamp post when the rider is 24 m further on
  assert.ok(up > 11.5, `${up} m when passing it`); assert.equal(near(F, 220), 2, 'usual height long before it'); assert.equal(near(F, 400), 2, 'and after it');
});
test('over a house that stands in its way it climbs higher', () => { const F = fly(drone({ house: { x: 0, z: 300, r: 6, h: 11 } }), 100, 460); assert.ok(Drone.up(near(F, 326)) > 12.5, `${Drone.up(near(F, 326))} m`); assert.equal(near(F, 440), 2); });
test('under big crowns it comes down', () => {
  const wood = []; for (let z = 260; z <= 400; z += 9) for (const x of [-7, 7]) wood.push([x, z, 24, 9]);
  const F = fly(drone({ trees: wood }), 100, 560), k = near(F, 330); assert.ok(Drone.up(k) < 6 || Drone.up(k) > 19, `${Drone.up(k)} m in the wood`);
  const ks = F.filter(([s]) => s > 310 && s < 380).map((f) => f[1]); assert.ok(Math.max(...ks) - Math.min(...ks) < 0.01, 'and stays there, no bobbing');
});
test('it never jumps: less than half a height in a tenth of a second', () => {
  const lamps = []; for (let z = 0; z < 1000; z += 37) lamps.push([z % 2 ? 4 : -4, z, z % 3 ? 6 : 10.2]); const F = fly(drone({ lamps }), 0, 990); for (let i = 1; i < F.length; i++) assert.ok(Math.abs(F[i][1] - F[i - 1][1]) < 0.5, `${F[i - 1]} -> ${F[i]}`);
});
test('round the end of a lap and on a ride with an end it keeps flying', () => { const D = drone(); for (let s = 900; s < 1100; s += 3) assert.equal(D.plan(s % 1000, 9), 2); const E = drone({ closed: false }); for (const [, k] of fly(E, 0, 999)) assert.ok(k >= 0 && k <= 5); });
