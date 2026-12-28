import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Flight, VIEWS } from '../src/ride/flight.js';

// a made-up winding road, 3 km, flat, with room beside it as told
function road() {
  const pts = []; let x = 0, z = 0, a = 0; for (let i = 0; i <= 3000; i++) { pts.push([x, 0, z]); a = 0.9 * Math.sin(i / 90) + (i % 700 > 650 ? (i % 700 - 650) * 0.03 : i > 700 ? 1.5 * Math.floor(i / 700) : 0) * 0; x += Math.sin(a); z += Math.cos(a); }
  const L = pts.length - 1; return { closed: false, length: L, at(s, o) { s = Math.max(0, Math.min(L - 1e-6, s)); const i = Math.floor(s), t = s - i, p = pts[i], q = pts[i + 1]; return o.set(p[0] + (q[0] - p[0]) * t, 0, p[2] + (q[2] - p[2]) * t); }, groundY: () => 0 };
}
const seeded = (n) => () => ((n = (n * 16807) % 2147483647) / 2147483647);
function fly(room, { secs = 240, v = 8, seed = 7, cars = null, calm = false, bump = 0 } = {}) {
  const route = road(), hf = { sample: () => 0 }, track = { trees: { each() {} }, at() {}, room }, F = new Flight({ route, hf, bi: { find: () => null }, track, cars, calm, rnd: seeded(seed) }), P = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }, A = { ...P, set: P.set }, B = { ...P, set: P.set }, dt = 1 / 30, out = []; let last = null;
  for (let i = 0; i < secs * 30; i++) {
    const s = 20 + i * dt * v; route.at(s, P); const rp = { x: P.x, y: P.y + bump * Math.sin(i * 1.9), z: P.z }; F.update(dt, rp, s, v, 16 / 9); route.at(s + 2, A); route.at(s - 2, B); const l = Math.hypot(A.x - B.x, A.z - B.z), fx = (A.x - B.x) / l, fz = (A.z - B.z) / l, dx = F.pos.x - rp.x, dz = F.pos.z - rp.z;
    const yaw = Math.atan2(F.look.x - F.pos.x, F.look.z - F.pos.z), road_ = Math.atan2(fx, fz), o = { s, view: F.view, u: dx * fx + dz * fz, w: -dx * fz + dz * fx, y: F.pos.y, fov: F.fov, yaw, road: road_, d: Math.hypot(dx, dz) }; if (last) { const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)); o.turn = Math.abs(wrap(yaw - last.yaw)) / dt * 180 / Math.PI; o.bend = Math.abs(wrap(road_ - last.road)) / dt * 180 / Math.PI; o.move = Math.hypot(o.u - last.u, o.w - last.w, o.y - last.y) / dt; } last = o; out.push(o);
  }
  return out.slice(1);
}

test('the cinematic camera drifts slowly, without a jump, and visits several views', () => {
  const T = fly(() => 6); assert.ok(T.every((o) => Number.isFinite(o.yaw + o.fov + o.y))); assert.ok(new Set(T.map((o) => o.view)).size >= 4);
  assert.ok(Math.max(...T.map((o) => o.turn - o.bend)) < 30, 'turning'); assert.ok(Math.max(...T.map((o) => o.move)) < 5, 'moving past the rider'); const t = T.map((o) => o.turn).sort((a, b) => a - b); assert.ok(t[Math.floor(t.length / 2)] < 9);
  for (const o of T) { assert.ok(o.d > 2, 'never on top of the rider'); assert.ok(o.fov >= 26 && o.fov <= 74); }
});
test('it stays inside the room beside the road and is back over the line when the room ends', () => {
  const room = (s, len, side) => (side < 0 ? 0.5 : s + len > 700 && s < 1000 ? 0.8 : 5); for (const seed of [3, 11, 99]) for (const o of fly(room, { seed })) { if (o.s > 712 && o.s < 990) assert.ok(Math.abs(o.w) < 2.4 && o.w > -1.5, `at ${o.s.toFixed(0)}: ${o.w.toFixed(1)} m out (${o.view})`); assert.ok(o.w > -1.8, 'not on the side without room'); }
});
test('bumps of the ground do not shake it', () => { const a = fly(() => 6, { secs: 20 }), b = fly(() => 6, { secs: 20, bump: 0.05 }); let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i].y - b[i].y)); assert.ok(m < 0.012, `${(m * 100).toFixed(1)} cm`); });
test('somebody who wants less movement gets only the views from behind', () => { for (const o of fly(() => 6, { calm: true })) assert.ok(['behind', 'high', 'quarter'].includes(o.view)); });
test('every view can be left again', () => { for (const k in VIEWS) { assert.ok(Object.keys(VIEWS[k].next).length); for (const n in VIEWS[k].next) assert.ok(VIEWS[n], n); } });
