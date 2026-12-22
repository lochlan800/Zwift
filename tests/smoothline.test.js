import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { Route, turnBy } from '../src/ride/route.js'; import { ridingLine, moveTrail } from '../src/ride/smoothline.js'; import { normalize } from '../src/courses/registry.js';
const J = (f) => JSON.parse(readFileSync(new URL('../src/' + f, import.meta.url)));
const files = { wakefield: J('data/features.json'), middleton: J('areas/middleton/features.json'), rothwell: J('areas/rothwell/features.json') };
const turn = (e) => Math.atan2(Math.sin(e), Math.cos(e));
// how much the bend changes from point to point: a traced line that wanders has a lot of it
const wander = (r) => { let a = 0, n = 0; for (let i = r.i0 + 3; i < r.n - 3; i++) { a += (r.k[i + 1] - r.k[i]) ** 2; n++; } return Math.sqrt(a / n); };

for (const id of ['horbury', 'thornes', 'middleton', 'rothwell']) {
  test(`${id}: the riding line is smooth, close to the traced one, and just as long`, () => {
    const C = normalize(J(`courses/${id}.json`)), F = files[C.world.bundle], line = (F.courses || {})[C.world.line] || F[C.world.line], reach = C.surface.cornerMu ? Math.min(0.85, (line.width || 5) * 0.21) : 0.7;
    const { ride, whole } = ridingLine(line, C), a = new Route(line, { closed: true }), b = new Route(ride, { closed: true });
    assert.equal(ride.pts.length, line.pts.length);
    assert.ok(Math.abs(a.lap - b.lap) < 1e-6 && Math.abs(a.lead - b.lead) < 1e-6, 'same distances: best times and ghosts still fit');
    const moved = ride.pts.map((p, i) => Math.hypot(p[0] - line.pts[i][0], p[2] - line.pts[i][2]));
    assert.ok(Math.max(...moved) < reach * 1.2, `moved ${Math.max(...moved).toFixed(2)} m`);
    assert.ok(wander(b) < wander(a) * (id === 'middleton' ? 0.45 : 0.65), `${wander(a).toFixed(4)} -> ${wander(b).toFixed(4)}`);
    // no kink anywhere, over the lap line and where a start section joins the lap included (roads have real staggered junctions)
    for (let s = 0; s < b.length + 40; s += 1) assert.ok(Math.abs(turn(b.heading(s + 1) - b.heading(s))) < (C.surface.cornerMu ? 0.2 : 0.35), `kink at ${s} m`);
    // the bike follows the line's direction lap after lap without ever spinning round
    let s = 0, h = b.heading(0); for (let d = 0; d < b.lead + 3.2 * b.lap; d += 0.25) { s = b.advance(s, 0.25); const e = turnBy(b.heading(s) - h); assert.ok(Math.abs(e) < 1, `spins at ${d} m`); h += e * 0.3; }
    if (C.surface.cornerMu) {
      const roads = F.roads.filter((r) => r.k === 'xc' || r.k === 'stone').map((r) => ({ k: r.k, p: r.p.map((p) => [...p]) }));
      assert.ok(roads.length > 0 && moveTrail(roads, line.pts, whole.pts) > 100);
      for (const r of roads) for (const p of r.p) assert.ok(whole.pts.some((q) => Math.hypot(p[0] - q[0], p[2] - q[2]) < 1e-9), 'the painted trail lies under the riding line');
    }
  });
}

test('bend and direction: + is to the left, and a circle bends by one over its radius', () => {
  const pts = Array.from({ length: 200 }, (_, i) => { const a = (i / 200) * Math.PI * 2; return [-Math.cos(a) * 60, 0, Math.sin(a) * 60]; });   // from +z heading round to the right of -x: clockwise seen from above is + x = left
  const r = new Route({ pts }, { closed: true });
  assert.ok(Math.abs(r.heading(0)) < 0.02);
  for (const s of [0, 50, 200, r.length - 1]) assert.ok(Math.abs(Math.abs(r.bend(s)) - 1 / 60) < 2e-4);
  assert.ok(Math.sign(r.bend(10)) === Math.sign(turn(r.heading(20) - r.heading(0))));
});
