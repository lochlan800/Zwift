// Both wheels on the ground (src/ride/wheels.js): never in it, never hanging above it, whatever steps lie in the way. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FRONT, REAR, Wheels } from '../src/ride/wheels.js';

const R = 0.336, near = (a, b, d, what) => assert.ok(Math.abs(a - b) <= d, `${what || ''} ${a} should be ${b}`);
// how far a wheel standing at c with its lowest point at height h is above the ground, at its nearest place (below 0: in the ground)
const clear = (c, h, ground) => { let m = Infinity; for (let u = -0.3; u <= 0.3; u += 0.005) { const d = h + R - Math.sqrt(R * R - u * u) - ground(c + u); if (d < m) m = d; } return m; };
const ride = (ground, a, b, step, grade = () => 0) => { const w = new Wheels(), out = []; for (let s = a; s <= b; s += step) { const y = w.place(s, 0, ground, grade(s)); out.push({ s, y, front: w.front, rear: w.rear, tilt: w.tilt }); } return out; };

test('on flat ground and on an even slope the wheels stand on it, and the bike leans with it', () => {
  for (const q of ride(() => 50, 0, 4, 0.031)) { near(q.y, 50, 1e-4); near(q.tilt, 0, 1e-4); }
  for (const g of [0.05, -0.12, 0.2]) for (const q of ride((s) => 50 + g * s, 0, 6, 0.037, () => g)) { near(q.front, 50 + g * (q.s + FRONT), 0.002, `slope ${g}`); near(q.rear, 50 + g * (q.s + REAR), 0.002); near(q.y, 50 + g * q.s, 0.002); near(q.tilt, g, 0.002); }
});

test('a path that lies 5 cm on the mud: each wheel climbs it by itself, is never in it, and comes down behind it', () => {
  const ground = (s) => (s > 10 && s < 12 ? 50.05 : 50), all = ride(ground, 8, 14, 0.013);
  for (const q of all) for (const [w, h] of [[FRONT, q.front], [REAR, q.rear]]) { const d = clear(q.s + w, h, ground); assert.ok(d > -0.008, `in the ground by ${-d} at ${q.s}`); assert.ok(d < 0.02, `above the ground by ${d} at ${q.s}`); }
  const at = (s) => all.reduce((a, b) => (Math.abs(b.s - s) < Math.abs(a.s - s) ? b : a));
  near(at(10 - FRONT + 0.3).front, 50.05, 0.001, 'the front wheel is up'); near(at(10 - FRONT + 0.3).rear, 50, 0.001, 'the back wheel still down'); assert.ok(at(10 - FRONT + 0.3).tilt > 0.04); near(at(11).y, 50.05, 0.001); near(at(13.5).y, 50, 0.001);
  // no jerks: at 30 km/h and 60 pictures a second a wheel never moves more than about 4 cm from one picture to the next
  const fast = ride(ground, 8, 14, 0.139); for (let i = 1; i < fast.length; i++) assert.ok(Math.abs(fast[i].front - fast[i - 1].front) < 0.045);
});

test('small bumps, holes and rough ground: always on top', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, k = Array.from({ length: 400 }, () => rnd() * 0.05), ground = (s) => { const x = s / 0.12, i = Math.floor(x), t = x - i; return 50 + k[(i + 400) % 400] * (1 - t) + k[(i + 401) % 400] * t; };
  for (const q of ride(ground, 2, 40, 0.057)) for (const [w, h] of [[FRONT, q.front], [REAR, q.rear]]) { const d = clear(q.s + w, h, ground); assert.ok(d > -0.012 && d < 0.02, `${d} at ${q.s}`); }
});

test('the same place always gives the same height, however the bike came there; reset() and a step to the side look again', () => {
  let asked = 0; const ground = (s, off) => { asked++; return 50 + 0.03 * Math.sin(s * 3) + off * 0.1; }, a = new Wheels(), b = new Wheels();
  for (let s = 0; s < 5; s += 0.1) a.place(s, 0, ground); const y = a.place(5, 0, ground); near(b.place(5, 0, ground), y, 1e-6); for (let s = 9; s > 5; s -= 0.1) b.place(s, 0, ground); near(b.place(5, 0, ground), y, 1e-6);
  asked = 0; b.place(5, 0, ground); b.place(5, 0.01, ground); assert.equal(asked, 0, 'standing still costs nothing'); near(b.place(5, 0.5, ground), y + 0.05, 1e-3); assert.ok(asked > 10); asked = 0; b.reset(); b.place(5, 0.5, ground); assert.ok(asked > 10);
  asked = 0; for (let s = 5; s < 6; s += 0.14) a.place(s, 0, ground); assert.ok(asked / 8 < 6, `${asked / 8} looks a picture`);
});

test('turning round: standing at any place, pointing anywhere', () => {
  const w = new Wheels(); for (const yaw of [0, 1, 2.5, -2]) { near(w.stand(10, 20, yaw, () => 50), 50, 1e-9); near(w.tilt, 0, 1e-9); }
  near(w.stand(0, 0, Math.PI / 2, (x) => 50 + 0.1 * x), 50, 0.004); near(w.tilt, 0.1, 0.002); w.stand(0, 0, -Math.PI / 2, (x) => 50 + 0.1 * x); near(w.tilt, -0.1, 0.002);
  w.stand(0, 0, 0, (x, z) => (z > 0.4 ? 50.05 : 50)); assert.ok(w.front > 50.045 && w.rear < 50.001);
});

test('a step is taken without a jerk: up within two or three pictures, down about as fast as things fall, and slopes are followed at once', () => {
  const w = new Wheels(), ground = (s) => (s > 10 && s < 12 ? 50.05 : 50), dt = 1 / 60, v = 8.3, F = []; for (let s = 9; s < 14; s += v * dt) { w.place(s, 0, ground); w.settle(dt, 50, 0); F.push([s + FRONT, w.front]); }
  const at = (x) => F.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a))[1]; assert.ok(at(10.3) > 50.046, `up: ${at(10.3)}`); assert.ok(at(12.25) > 50.015 && at(12.25) < 50.05, `on its way down: ${at(12.25)}`); assert.ok(at(13.2) < 50.004, `down: ${at(13.2)}`);
  for (const g of [0.1, -0.14]) { const u = new Wheels(), hill = (s) => 50 + g * s; for (let s = 0; s < 20; s += 0.25) { u.place(s, 0, hill, g); const y = u.settle(dt, 50 + g * s, g); near(y, 50 + g * s, 0.002, 'no lag on a hill'); near(u.tilt, g, 0.002); } }
  const j = new Wheels(); j.place(5, 0, ground); j.settle(dt, 50, 0); j.place(11, 0, ground); near(j.settle(0, 50, 0), 50.05, 1e-4, 'put down somewhere else');
});
