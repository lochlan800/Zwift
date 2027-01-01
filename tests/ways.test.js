// What the roads of the made-up worlds are made of: how hard they roll, where they begin and end, and that the four real rides and the first two levels ride as they always did.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ load(url, ctx, next) { return url.endsWith('.json') ? next(url, { ...ctx, importAttributes: { type: 'json' } }) : next(url, ctx); } });
const { WAYS, createWays } = await import('../src/worlds/ways.js'), { Lane, bestLap } = await import('../src/ride/field.js'), { Route } = await import('../src/ride/route.js'), { CLUB } = await import('../src/ride/club.js');
const courses = fs.readdirSync(new URL('../src/courses/', import.meta.url)).filter((f) => /^level-\d+\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(new URL(`../src/courses/${f}`, import.meta.url), 'utf8')));

test('every kind of road has a name and is ridden, not fought', () => {
  for (const [k, W] of Object.entries(WAYS)) { assert.ok(W.name.length > 3, k); assert.ok(W.crr > -0.0015 && W.crr <= 0.005, `${k}: ${W.crr}`); assert.ok(W.shake >= 0 && W.shake <= 0.7, `${k} shakes too much`); if (W.look) { assert.equal(W.a.length, 3); assert.equal(W.b.length, 3); assert.ok(!/\/\//.test(W.look), `${k}: a comment would switch off the rest of its line`); } if (W.knock) assert.ok(W.knock.every || W.knock.grains); }
});
test('one kind passes into the next without a jump', () => {
  const w = createWays([{ s: 100, to: 300, kind: 'cobbles' }, { s: 300, to: 420, kind: 'sand' }]); assert.equal(w.drag(50), 0); assert.ok(Math.abs(w.drag(200) - WAYS.cobbles.crr) < 1e-9); assert.ok(Math.abs(w.drag(360) - WAYS.sand.crr) < 1e-9); assert.equal(w.drag(500), 0);
  for (let s = 80; s < 450; s += 0.5) { const d = w.drag(s); assert.ok(d >= 0 && d <= WAYS.cobbles.crr + 1e-9, `${d} at ${s}`); assert.ok(Math.abs(w.drag(s + 0.5) - d) < 0.0008, `a jump at ${s}`); }
  assert.equal(w.at(99), null); assert.equal(w.at(100).name, 'Cobbles'); assert.equal(w.at(350).name, 'Sand on the road'); assert.equal(w.at(420), null);
  for (const k of w.kinds) assert.equal((w.words.match(new RegExp(`void way_${k}\\(`, 'g')) || []).length, 1, k);
});
test('everybody feels it: a rider on gravel needs longer, and nothing changes where a road has no kinds', () => {
  const road = () => new Route({ pts: Array.from({ length: 251 }, (_, i) => [i * 4, i * 0.04, 0]) }, { closed: false }), a = new Lane(road()), r = road(); r.drag = () => WAYS.gravel.crr; const b = new Lane(r), q = road(); q.drag = null; const c = new Lane(q);
  assert.ok(Math.abs(b.g[100] - a.g[100] - WAYS.gravel.crr) < 1e-6); assert.equal(c.g[100], a.g[100]); assert.ok(bestLap(b, CLUB[20], 0.004) > bestLap(a, CLUB[20], 0.004) * 1.02);
});
for (const c of courses) {
  const W = await import(`../src/worlds/${c.world.line}.js`); if (!W.ways) continue;
  test(`${c.level} ${c.name}: its road`, () => {
    const G = W.land(), list = W.ways(G), w = createWays(list, c.level < 3); let was = -1e9; for (const q of w.list) { assert.ok(WAYS[q.kind], q.kind); assert.ok(q.to > q.s + 10, `${q.name} is ${q.to - q.s} m long`); assert.ok(q.s >= was - 1e-6, `${q.name} begins inside another one`); was = q.to; }
    if (c.level < 3) assert.equal(w.drag, null, 'the times of the first two levels must stay what they are'); else assert.ok(Math.max(...Array.from({ length: 200 }, (_, i) => w.drag(G.S.start + i * (G.S.finish - G.S.start) / 200))) > 0);
  });
}
