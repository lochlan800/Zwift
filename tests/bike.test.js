import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

// (the game's builder reads json files by itself, node wants to be told)
registerHooks({ load: (url, about, next) => (url.endsWith('.json') ? { format: 'module', source: 'export default ' + readFileSync(new URL(url), 'utf8'), shortCircuit: true } : next(url, about)) });
const { bikeGeo, wheelGeo, veilGeo, plainBike, RA, FA, R_WHEEL, SADDLE } = await import('../src/ride/bike.js'), RIG = (await import('../src/ride/rig.json')).default;

const TIERS = ['low', 'medium', 'high'], tris = (g) => g.attributes.position.count / 3;
const each = (g, f) => { const P = g.attributes.position.array; for (let i = 0; i < P.length; i += 3) f(P[i], P[i + 1], P[i + 2], i / 3); };

test('every number of the bike is a number, and every surface direction is one long', () => {
  for (const t of TIERS) for (const g of [bikeGeo(t), wheelGeo(true, t), wheelGeo(false, t)]) { for (const k of ['position', 'normal', 'color', 'uv']) assert.ok(g.attributes[k].array.every(Number.isFinite), `${t} ${k}`); const N = g.attributes.normal.array; for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]); assert.ok(Math.abs(l - 1) < 0.02, `${t} direction ${i / 3} is ${l} long`); } }
});
test('it stays light enough: the more so on a phone', () => {
  const n = TIERS.map((t) => tris(bikeGeo(t)) + tris(wheelGeo(true, t)) + tris(wheelGeo(false, t))); assert.ok(n[0] < 11000 && n[1] < 22000 && n[2] < 36000, n.join()); assert.ok(plainBike().t.length / 3 < 5000);
});
test('nothing of the frame touches the tyres: they turn freely', () => {
  // points of frame, fork and bottles inside the room a turning wheel needs (a tyre is 28 mm wide)
  for (const t of TIERS) each(bikeGeo(t), (x, y, z) => { for (const [, ay, az] of [RA, FA]) { const d = Math.hypot(y - ay, z - az); if (d < R_WHEEL + 0.002 && d > R_WHEEL - 0.028) assert.ok(Math.abs(x) > 0.0142, `${t}: a point at ${[x, y, z].map((v) => v.toFixed(3))} is in the tyre`); } });
});
test('the front wheel can be steered a little without touching the frame, and the feet clear the frame', () => {
  each(bikeGeo('high'), (x, y, z) => { if (z < 0.24 && z > -0.1 && y < 0.6) assert.ok(Math.hypot(y - FA[1], z - FA[2]) > R_WHEEL + 0.010, 'gap between tyre and down tube'); });
  // the crank arms turn 53 mm and more from the middle: nothing but the chain and the gear mech reaches out there
  each(bikeGeo('high'), (x, y, z) => { if (Math.hypot(y - RIG.bb[1], z - RIG.bb[2]) < 0.18 && z > RIG.bb[2] + 0.03) assert.ok(Math.abs(x) < 0.05, `sticks out ${x} at ${y} ${z}`); });
});
test('saddle and bar are where the rider sits and holds on', () => {
  let top = 0, bar = -1; each(bikeGeo('high'), (x, y, z) => { if (z < SADDLE.z0 + 0.12 && Math.abs(x) < 0.06) top = Math.max(top, y); if (Math.abs(x - 0.18) < 0.02 && z > 0.45) bar = Math.max(bar, y); });
  assert.ok(Math.abs(top - (RIG.saddle[0] + 0.010 + 0.007)) < 0.004, `saddle at ${top}`); assert.ok(Math.abs(bar - (RIG.wrist[1] - 0.055)) < 0.02, `bar at ${bar}, hands at ${RIG.wrist[1]}`);
});
test('the veil of a fast wheel lies inside the rim, and a parked bike has a frame to be painted', () => {
  each(veilGeo('low'), (x, y, z) => assert.ok(Math.hypot(y, z) < R_WHEEL && Math.abs(x) < 0.06)); const b = plainBike(); assert.ok(b.t.filter(Boolean).length > 1500); assert.ok(Math.min(...b.p.filter((_, i) => i % 3 === 1)) > -0.001); for (const k of ['p', 'n', 'c']) assert.equal(b[k].length, b.t.length * 3); assert.ok(b.m.every((k) => k >= 0 && k <= 4));
});
