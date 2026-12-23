import { test } from 'node:test'; import assert from 'node:assert/strict';
import { RideGround, meetRide, surfaceAt, tiltAt } from '../src/world/crossings.js'; import { Route } from '../src/ride/route.js';
import { readFileSync } from 'node:fs'; import { ridingLine, moveTrail } from '../src/ride/smoothline.js'; import { normalize } from '../src/courses/registry.js'; import { SegmentIndex } from '../src/world/heightfield.js'; import { buildGraph, edgeAt } from '../src/world/lifeutil.js';
const groundOf = (pts, closed = false, lead = 0) => new RideGround(new Route({ pts, lead }, { closed }));

// a ride that climbs 12 % towards +z along x = 0, with a point every 2 m
const climb = (z) => 50 + 0.12 * z, ride = Array.from({ length: 101 }, (_, i) => [0, climb(i * 2), i * 2]);
const heightAt = (r, x) => { for (let i = 0; i + 1 < r.p.length; i++) { const a = r.p[i], b = r.p[i + 1], t = (x - a[0]) / (b[0] - a[0]); if (t >= 0 && t <= 1) return a[1] + (b[1] - a[1]) * t; } };
const path = (z, up, w = 1.8, more = {}) => ({ k: 'footway', _w: w, p: [-30, -20, -10, -1, 9, 19, 29].map((x) => [x, climb(z) + up, z]), ...more });

test('a path that crosses too high comes down to the ride, lies in its slope, and keeps its own height further away', () => {
  const r = path(100, 0.6), done = meetRide([r], groundOf(ride));
  assert.equal(done.roads, 1); assert.ok(Math.abs(done.most - 0.6) < 1e-6);
  for (const x of [-2.5, -1, 0, 1, 2.5]) assert.ok(Math.abs(heightAt(r, x) - climb(100)) < 0.03, 'level with the ride at ' + x + ': ' + (heightAt(r, x) - climb(100)));
  for (const x of [-30, -20, 19, 29]) assert.ok(Math.abs(heightAt(r, x) - climb(100) - 0.6) < 1e-9, 'its own height at ' + x);
  for (let x = -29; x < 28; x += 0.5) assert.ok(Math.abs(heightAt(r, x + 0.5) - heightAt(r, x)) < 0.07, 'no steps at ' + x);
  const i = r.p.findIndex((q) => Math.abs(q[0]) < 1.6), side = 0.9; assert.ok(Math.abs(tiltAt(r, i, 0, side) - 0.12 * side) < 0.01); assert.ok(Math.abs(tiltAt(r, i, 0, -side) + 0.12 * side) < 0.01); assert.equal(tiltAt(r, 0, 0, side), 0);
  assert.ok(done.points < 20, 'few extra points: ' + done.points); assert.ok(r.p.every((q) => q[2] === 100 && Number.isFinite(q[1]))); assert.equal(r.p[0][0], -30); assert.equal(r.p[r.p.length - 1][0], 29);
});

test('one that passes below comes up; bridges and underpasses stay where they are; far roads are not touched', () => {
  const low = path(60, -0.4), over = path(60, 5), under = path(60, -4), far = { k: 'residential', _w: 5.5, p: [[200, 60, 0], [200, 61, 90]] }, tunnel = path(60, 0.5, 5, { tu: 1 }), was = JSON.stringify([over.p, under.p, far.p, tunnel.p]);
  const done = meetRide([low, over, under, far, tunnel], groundOf(ride)); assert.equal(done.roads, 1); assert.ok(Math.abs(heightAt(low, 0) - climb(60)) < 0.03); assert.equal(JSON.stringify([over.p, under.p, far.p, tunnel.p]), was); assert.equal(over._meet, undefined);
});

test('a road that runs along under the ride takes its height all the way, without leaning over', () => {
  const r = { k: 'service', _w: 3.5, p: Array.from({ length: 21 }, (_, i) => [0.4, climb(i * 10) - 0.4 * Math.sin(i / 3), i * 10]) }; meetRide([r], groundOf(ride));
  for (const q of r.p) assert.ok(Math.abs(q[1] - climb(q[2])) < 0.03, 'at ' + q[2]); r.p.forEach((_, i) => assert.equal(tiltAt(r, i, 1.7, 0), 0));
});

test('a side road that ends on the ride: its round end lies in the slope of the ride', () => {
  const r = { k: 'residential', _w: 5.5, p: [[0, climb(80) + 0.2, 80], [6, climb(80) + 0.5, 80], [16, climb(80) + 1, 80], [30, climb(80) + 2, 80]] }; meetRide([r], groundOf(ride), { half: 3.3 });
  assert.ok(Math.abs(r.p[0][1] - climb(80)) < 1e-6); assert.ok(Math.abs(tiltAt(r, 0, 0, 2.75, true) - 0.12 * 2.75) < 0.01); assert.equal(tiltAt(r, r.p.length - 1, 0, 2.75, true), 0); assert.ok(Math.abs(r.p[r.p.length - 1][1] - climb(80) - 2) < 1e-9);
});

test('a path that crosses the ride twice, close together, has no step in between', () => {
  const loop = [...ride, ...Array.from({ length: 101 }, (_, i) => [14, climb(200 - i * 2) - 0.7, 200 - i * 2])], r = path(100, 0.3); meetRide([r], groundOf(loop));
  assert.ok(Math.abs(heightAt(r, 0) - climb(100)) < 0.03); assert.ok(Math.abs(heightAt(r, 14) - climb(100) + 0.7) < 0.03); for (let x = -20; x < 28; x += 0.5) assert.ok(Math.abs(heightAt(r, x + 0.5) - heightAt(r, x)) < 0.12, 'at ' + x);
});

test('roads that join each other beside the ride stay joined, also when only one of them reaches it', () => {
  // a side road crosses the ride; a footpath leaves it 5 m beside the ride, and a second one leaves that one after another 4 m
  const y = climb(100), side = { k: 'residential', _w: 5.5, p: [-12, -6, 0, 5, 10, 20, 30].map((x) => [x, y + 0.7, 100]) }, foot = { k: 'footway', _w: 1.8, p: [100, 104, 114, 124].map((z) => [5, y + 0.7, z]) }, lane = { k: 'path', _w: 1.6, p: [5, 15, 25].map((x) => [x, y + 0.7, 104]) };
  meetRide([side, foot, lane], groundOf(ride)); const at = (r, x, z) => r.p.find((q) => Math.hypot(q[0] - x, q[2] - z) < 0.01)[1];
  assert.ok(at(side, 5, 100) < y + 0.6, 'the side road has moved there'); assert.ok(Math.abs(at(side, 5, 100) - at(foot, 5, 100)) < 0.03, 'side road and footpath'); assert.ok(Math.abs(at(foot, 5, 104) - at(lane, 5, 104)) < 0.03, 'both paths');
  assert.ok(Math.abs(at(lane, 25, 104) - y - 0.7) < 0.02 && Math.abs(at(foot, 5, 124) - y - 0.7) < 0.02, 'their own height again further on');
});

test('on a road course the ride follows the height of its roads, smoothly from one to the next, and its distances stay the same', () => {
  // the line's heights come in steps of 10 cm; the first road lies 5 cm higher than the line, the next one 30 cm; a cross road does not count, nor does a gap
  const line = ride.map(([x, y, z]) => [x, Math.round(y * 10) / 10, z]), route = new Route({ pts: line }, { closed: false }), was = [route.length, route.climb, route.gradient(100)], ground = new RideGround(route);
  const first = { k: 'primary', _w: 7.3, p: [0, 20, 40, 60, 80].map((z) => [-1.4, climb(z) + 0.05, z]) }, next = { k: 'tertiary', _w: 6.5, p: [90, 110, 130, 150, 170, 200].map((z) => [-1.4, climb(z) + 0.3, z]) }, cross = { k: 'primary', _w: 7.3, p: [[-20, climb(50) + 0.8, 50], [20, climb(50) + 0.8, 50]] };
  ground.follow([first, next, cross]); const above = (z) => route.groundY(z * Math.hypot(1, 0.12)) - climb(z);
  for (const z of [10, 30, 50, 70]) assert.ok(Math.abs(above(z) - 0.05) < 0.02, `${z}: ${above(z)}`); for (const z of [100, 140, 190]) assert.ok(Math.abs(above(z) - 0.3) < 0.02, `${z}: ${above(z)}`);
  for (let z = 1; z < 198; z++) assert.ok(Math.abs(above(z + 1) - above(z)) < 0.05, `smooth at ${z}: ${above(z)} -> ${above(z + 1)}`); assert.deepEqual([route.length, route.climb, route.gradient(100)], was);
  assert.ok(Math.abs(ground.at(0, 140, climb(140)).y - climb(140) - 0.3) < 0.02); meetRide([first, next, cross], ground, { half: 3.3 }); assert.ok(Math.abs(first.p[1][1] - climb(20) - 0.05) < 0.02, 'the road itself stays'); assert.ok(Math.abs(heightAt(cross, 0) - climb(50) - 0.05) < 0.03);
});

test('the lap line of a loop is part of the ride too', () => {
  const ring = Array.from({ length: 60 }, (_, i) => [40 * Math.cos(i / 60 * 2 * Math.PI), 20, 40 * Math.sin(i / 60 * 2 * Math.PI)]), a = -Math.PI / 60, x = 40 * Math.cos(a), z = 40 * Math.sin(a); assert.ok(groundOf(ring, true).at(x, z, 20).d < 0.1); assert.ok(groundOf(ring).at(x, z, 20).d > 1.5);
});

// ---- the real maps
const J = (f) => JSON.parse(readFileSync(new URL('../src/' + f, import.meta.url)));
const files = { wakefield: 'data/features.json', middleton: 'areas/middleton/features.json', rothwell: 'areas/rothwell/features.json' }, LIFT = { primary: 0.07, secondary: 0.07, tertiary: 0.065, unclassified: 0.06, residential: 0.06, service: 0.055, track: 0.04, footway: 0.045, cycleway: 0.045, path: 0.035, stone: 0.045, xc: 0.03 };
const load = (id) => {
  const C = normalize(J(`courses/${id}.json`)), F = J(files[C.world.bundle]), line = (F.courses || {})[C.world.line] || F[C.world.line], { whole, ride: def } = ridingLine(line, C); if (whole !== line) moveTrail(F.roads, line.pts, whole.pts);
  for (const r of F.roads) r._w = Math.max(1.2, r.w || 4); const route = new Route(def, { closed: C.topology === 'loop' }), ground = new RideGround(route); return { C, F, route, ground };
};
// how high the surface of any road stands over the ground the ride is on, within 0.6 m of its line
const highest = (roads, ground) => {
  let top = { up: -9 }; const q = { seg: null, d: 0, t: 0, y: 0 };
  for (const r of roads) { if (r.tu || !LIFT[r.k]) continue; for (let i = 0; i + 1 < r.p.length; i++) {
    const a = r.p[i], b = r.p[i + 1]; if (!ground.passes(a, b)) continue; const L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, nx = (b[2] - a[2]) / L, nz = -(b[0] - a[0]) / L, hw = r._w / 2, n = Math.ceil(L / 0.5);
    for (const o of [-hw, -hw / 2, 0, hw / 2, hw]) { const ya = a[1] + tiltAt(r, i, nx * o, nz * o), yb = b[1] + tiltAt(r, i + 1, nx * o, nz * o); for (let k = 0; k <= n; k++) { const t = k / n, x = a[0] + (b[0] - a[0]) * t + nx * o, z = a[2] + (b[2] - a[2]) * t + nz * o, y = ya + (yb - ya) * t, h = ground.at(x, z, y, q); if (h && h.d < 0.6 && y - h.y > top.up) top = { up: y - h.y, k: r.k, x: Math.round(x), z: Math.round(z) }; } }
  } }
  return top;
};
// the surface under the wheels, at every point of the ride: the furthest that the top one lies below it and above it
const under = (roads, { route, ground }) => {
  const idx = new SegmentIndex(24); for (const r of roads) if (!r.tu && LIFT[r.k]) for (let i = 0; i + 1 < r.p.length; i++) { const a = r.p[i], b = r.p[i + 1]; if (ground.passes(a, b)) idx.add(a[0], a[1], a[2], b[0], b[1], b[2], r._w / 2, { r, i }); }
  let low = 0, high = 0, bare = 0; for (let n = 0; n < route.n; n++) {
    const x = route.x[n], z = route.z[n], y = route.ry[n]; let top = null;
    for (const s of idx.map.get(idx._key(Math.floor(x / 24), Math.floor(z / 24))) || []) {
      const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz || 1, t = ((x - s.ax) * dx + (z - s.az) * dz) / l2; if (t < 0 || t > 1) continue; const ox = x - s.ax - dx * t, oz = z - s.az - dz * t; if (Math.hypot(ox, oz) > s.hw) continue;
      const { r, i } = s.ref, h = (s.ay + tiltAt(r, i, ox, oz)) * (1 - t) + (s.by + tiltAt(r, i + 1, ox, oz)) * t; if (Math.abs(h - y) < 1.5 && (top == null || h > top)) top = h;
    }
    if (top == null) { bare++; continue; } low = Math.min(low, top - y); high = Math.max(high, top - y);
  }
  return { low, high, bare };
};
// where another road lies on the one that carries the ride: the share of that area where the wrong one of the two shows
const through = (roads, ground) => {
  const idx = new SegmentIndex(24); for (const r of roads) if (r._meet) for (let i = 0; i + 1 < r.p.length; i++) if (r._meet.carries[i] && r._meet.carries[i + 1]) { const a = r.p[i], b = r.p[i + 1]; idx.add(a[0], a[1], a[2], b[0], b[1], b[2], r._w / 2, { r, i }); }
  let all = 0, wrong = 0, worst = 0, at = null; for (const r of roads) if (r._meet) for (let i = 0; i + 1 < r.p.length; i++) if (!r._meet.carries[i] && !r._meet.carries[i + 1] && r._meet.tilt[i] === 1 && r._meet.tilt[i + 1] === 1) {
    const a = r.p[i], b = r.p[i + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, nx = (b[2] - a[2]) / L, nz = -(b[0] - a[0]) / L, hw = r._w / 2;
    for (let k = 0; k < L; k += 0.4) for (const o of [-0.95 * hw, -0.5 * hw, 0, 0.5 * hw, 0.95 * hw]) {
      const t = k / L, x = a[0] + (b[0] - a[0]) * t + nx * o, z = a[2] + (b[2] - a[2]) * t + nz * o, y = (a[1] + tiltAt(r, i, nx * o, nz * o)) * (1 - t) + (b[1] + tiltAt(r, i + 1, nx * o, nz * o)) * t + LIFT[r.k];
      for (const s of idx.map.get(idx._key(Math.floor(x / 24), Math.floor(z / 24))) || []) {
        const c = s.ref.r, dx = s.bx - s.ax, dz = s.bz - s.az, u = ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1); if (c === r || c.k === r.k || u < 0 || u > 1 || Math.hypot(x - s.ax - dx * u, z - s.az - dz * u) > s.hw) continue;
        const e = (y - s.ay - (s.by - s.ay) * u - LIFT[c.k]) * (LIFT[r.k] >= LIFT[c.k] ? 1 : -1); if (Math.abs(e) > 1) continue; all++; if (e < 0) { wrong++; if (e < worst) { worst = e; at = [r.k, c.k, Math.round(x), Math.round(z)]; } }
      }
    }
  }
  return { all, wrong: all ? wrong / all : 0, worst, at };
};
for (const id of ['horbury', 'thornes', 'middleton', 'rothwell']) test(`${id}: no road or path is drawn over the wheels, and the traffic has the same roads as before`, () => {
  const { C, F, route, ground } = load(id), was = [route.length, route.lap, route.climb], graph = () => buildGraph(F).edges.map((e) => { const o = {}; return { l: e.len, k: e.k, c: Math.min(...e.cap), h: [0.2, 0.5, 0.8].map((t) => { edgeAt(e, 1, e.len * t, o); return [o.x, o.z, o.tx, o.tz]; }), y: [0.2, 0.5, 0.8].map((t) => edgeAt(e, 1, e.len * t, o).y) }; }), g0 = graph();
  if (!C.surface.cornerMu) ground.follow(F.roads); const before = highest(F.roads, ground), off = under(F.roads, { route, ground }), done = meetRide(F.roads, ground, { half: C.surface.cornerMu ? 2.5 : 3.3, lift: (r) => LIFT[r.k] || 0 }), after = highest(F.roads, ground), left = under(F.roads, { route, ground }), g1 = graph();
  assert.ok(before.up > 0.07, `there was something to mend: ${JSON.stringify([before, off])}`); assert.ok(after.up < 0.075, JSON.stringify(after)); assert.ok(left.high < 0.09 && left.low > -0.06, 'the wheels stay on the ground: ' + JSON.stringify(left)); assert.equal(left.bare, off.bare);
  const show = through(F.roads, ground); if (process.env.SHOW) console.log(id, done, JSON.stringify(show)); assert.ok(show.all > 20 && show.wrong < 0.01, 'one shows through the other: ' + JSON.stringify(show)); assert.ok(done.most < 1.3, 'nothing moves far: ' + done.most); assert.deepEqual([route.length, route.lap, route.climb], was);
  let gap = 0; for (let d = 0; d < route.length; d += 0.5) { const y = route.groundY(d), p = route.tilt(d); if (d > 0.5 && d < route.length - 0.5) gap = Math.max(gap, Math.abs(route.groundY(d + 0.5) - y - 0.5 * p), Math.abs(route.groundY(d - 0.5) - y + 0.5 * p)); } assert.ok(gap < 0.05, 'both wheels on the ground: ' + gap);
  const idx = new SegmentIndex(24), P = { set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, stand = { least: 9, most: -9, none: 0 }; for (const r of F.roads) if (!r.tu) for (let i = 0; i + 1 < r.p.length; i++) { const a = r.p[i], b = r.p[i + 1]; idx.add(a[0], a[1], a[2], b[0], b[1], b[2], r._w / 2, r).i = i; }
  for (let d = 0; d < route.length; d += 1) { route.at(d, P); const y = route.groundY(d), h = surfaceAt(idx, P.x, P.z, y, (r) => LIFT[r.k] ?? 0.06); if (h === null) stand.none++; else { stand.least = Math.min(stand.least, h - y); stand.most = Math.max(stand.most, h - y); } } if (process.env.SHOW) console.log(id, JSON.stringify(stand));
  assert.ok(stand.least > -0.02 && stand.most < 0.15, 'the bike stands on the road, not in it and not above it: ' + JSON.stringify(stand));
  assert.equal(g1.length, g0.length); g0.forEach((a, i) => { const b = g1[i]; assert.equal(b.k, a.k); assert.ok(Math.abs(a.l - b.l) < 1e-3 && Math.abs(a.c - b.c) < 1e-3, `edge ${i}`); a.h.forEach((h, j) => h.forEach((v, m) => assert.ok(Math.abs(v - b.h[j][m]) < 2e-3, `edge ${i}: ${h} / ${b.h[j]}`))); a.y.forEach((v, j) => assert.ok(Math.abs(v - b.y[j]) < 1.3)); });
});
