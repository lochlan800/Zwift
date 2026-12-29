// The ghost's sums (ride/trace.js): where it is at a time, and when it was at a place. They must be each other's opposite, or the gap on the
// screen and the ghost on the road tell different stories.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ghostDist, ghostTime, LapTrace } from '../src/ride/trace.js';

// a lap of `lap` metres ridden at speed v(t), kept every dt seconds in decimetres, with the finish as the last point (as main.js keeps it)
function ridden(lap, v, dt = 0.5) { const pts = [], step = 0.001; let d = 0, t = 0, next = 0; while (d < lap) { if (t >= next - 1e-9) { pts.push(Math.round(d * 10)); next += dt; } d += v(t) * step; t += step; } pts.push(Math.round(lap * 10)); return { lapTime: t, dt, pts }; }

test('the ghost is where it was ridden, and its time at a place is the time it was there', () => {
  for (const [lap, v] of [[2037, () => 8], [1776.6, (t) => 6 + 4 * Math.sin(t / 9)], [8783, (t) => 9 + 5 * Math.sin(t / 40)]]) {
    const g = ridden(lap, v); assert.equal(ghostDist(g, 0), 0); assert.equal(ghostDist(g, g.lapTime), g.pts.at(-1) / 10); assert.equal(ghostDist(g, g.lapTime + 60), g.pts.at(-1) / 10, 'it waits at the line');
    let last = -1; for (let t = 0; t <= g.lapTime; t += 0.137) { const d = ghostDist(g, t); assert.ok(d >= last - 1e-9, 'never backwards'); last = d; const back = ghostTime(g, d); assert.ok(back != null && Math.abs(back - t) < 0.12, `${t} s -> ${d} m -> ${back} s`); }
  }
});
test('past its finish there is no time any more, and standing still does not break the sums', () => {
  const g = ridden(500, (t) => (t > 20 && t < 40 ? 0 : 10)); assert.equal(ghostTime(g, 500.4), null); assert.ok(Math.abs(ghostDist(g, 30) - 200) < 0.6); const t = ghostTime(g, 200); assert.ok(t >= 19.4 && t <= 40.6, String(t)); assert.ok(Math.abs(ghostTime(g, 300) - 50) < 0.2);
});

// frames of very different lengths, as a slow laptop makes them
function frames(seed) { let k = seed; return () => { k = (k * 1103515245 + 12345) & 0x7fffffff; return [0.0167, 0.0167, 0.033, 0.1, 0.4, 1.7][Math.floor(k / 0x7fffffff * 6)]; }; }
test('the recorded lap is the ridden lap, however slow the frames are', () => {
  for (const seed of [1, 2, 3]) {
    const L = 1777.4, next = frames(seed), T = new LapTrace(0.5), v = (d) => 7 + 3 * Math.sin(d / 110), true_ = [[0, 0]]; let t = 0, d = 0; T.add(0, 0);
    for (;;) { const dt = next(), s = v(d); if (d + s * dt >= L) { t += (L - d) / s; break; } t += dt; d += s * dt; T.add(t, d); true_.push([t, d]); } true_.push([t, L]);
    const pts = T.end(t, L); assert.ok(pts); assert.equal(pts.length, Math.ceil(t / 0.5) + 1); assert.equal(pts[0], 0); assert.equal(pts.at(-1), L); const g = { lapTime: t, dt: 0.5, pts: pts.map((x) => Math.round(x * 10)) };
    for (const [a, b] of true_) assert.ok(Math.abs(ghostDist(g, a) - b) < 0.9, `${a.toFixed(2)} s: ${ghostDist(g, a)} m, ridden ${b}`);
  }
});
test('a steady rider and the ghost of the same ride stay side by side: no trembling', () => {
  const g = ridden(900, () => 8.37); let most = 0, last = null; for (let t = 2; t < g.lapTime - 2; t += 1 / 60) { const e = ghostDist(g, t) - 8.37 * t; assert.ok(Math.abs(e) < 0.06, `${e} m apart`); if (last != null) most = Math.max(most, Math.abs(e - last) * 60); last = e; } assert.ok(most < 0.13, `it moves ${most} m/s to and fro`);
});
test('a lap that was not ridden from line to line is not kept', () => {
  const T = new LapTrace(); T.add(1, 8); T.add(2, 300); assert.equal(T.end(100, 1000), null, 'moved ahead'); T.start(false); for (let t = 0; t < 100; t += 0.1) T.add(t, t * 10); assert.equal(T.end(100, 1000), null, 'began part-way'); T.start(); for (let t = 0; t < 100; t += 0.1) T.add(t, t * 10); assert.equal(T.end(100, 1000).length, 201);
});
