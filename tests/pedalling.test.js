import { test } from 'node:test'; import assert from 'node:assert/strict';
import * as THREE from 'three';
import { stillSeat } from '../src/ride/figure.js';
import { easyCadence, footAngle, kneeOut, hillness, Legs, Freewheel, DeadRhythm } from '../src/ride/pedalling.js';

const TAU = Math.PI * 2, deg = (r) => r * 180 / Math.PI;
// rides for some seconds; rpm may be a function of the time. Returns every step.
function ride(legs, secs, rpm, grade = 0, dt = 1 / 30) {
  const out = []; for (let t = 0; t < secs; t += dt) { const from = legs.a; legs.step(dt, typeof rpm === 'function' ? rpm(t) : rpm, grade); out.push({ t, turn: legs.a - from, rate: legs.rate, drive: legs.drive }); } return out;
}

test('the rhythm: brisk on the flat, slower uphill, never faster than the gears allow', () => {
  assert.ok(easyCadence(6.4) > 75 && easyCadence(6.4) < 85); assert.equal(easyCadence(20), 98); assert.equal(easyCadence(0), 0);
  assert.ok(easyCadence(1) < 25, 'setting off is slow'); assert.ok(easyCadence(2, 0.12) > 45 && easyCadence(2, 0.12) < 58, 'grinding up a steep hill');
  for (const g of [-0.1, 0, 0.05, 0.12]) for (let v = 0; v < 16; v += 0.1) assert.ok(easyCadence(v + 0.1, g) >= easyCadence(v, g) - 1e-9, 'speeding up never slows the legs');
  assert.equal(hillness(-0.05), 0); assert.equal(hillness(0.2), 1);
});

test('one turn: heels sink in front and rise behind, knees come in on the push and out on the way up', () => {
  const at = (f, d) => f(d / 180 * Math.PI);
  assert.ok(deg(at(footAngle, 95)) > 4 && deg(at(footAngle, 95)) < 9); assert.ok(deg(at(footAngle, 285)) > 29 && deg(at(footAngle, 285)) < 35); assert.ok(at(footAngle, 180) > at(footAngle, 90) && at(footAngle, 180) < at(footAngle, 270));
  assert.ok(at(kneeOut, 95) < 0 && at(kneeOut, 280) > 0.015); for (let d = 0; d < 360; d += 5) assert.ok(Math.abs(at(kneeOut, d)) < 0.025);
});

test('the legs wind up and ease off, and keep the rhythm asked for', () => {
  for (const dt of [1 / 60, 1 / 30, 0.1]) {
    const l = new Legs(), start = ride(l, 3, 85, 0, dt); for (let i = 1; i < start.length; i++) assert.ok(start[i].rate - start[i - 1].rate < 30 * dt, 'no jerk at the start');
    const a = l.a; ride(l, 20, 85, 0, dt); const rpm = (l.a - a) / TAU * 3; assert.ok(Math.abs(rpm - 85) < 2.5, `${rpm.toFixed(1)} rpm at ${(1 / dt).toFixed(0)} pictures a second`);
    const h = new Legs(); ride(h, 6, 50, 0.12, dt); const b = h.a; ride(h, 24, 50, 0.12, dt); const up = (h.a - b) / TAU * 2.5; assert.ok(Math.abs(up - 50) < 2.5, `${up.toFixed(1)} rpm uphill`);
  }
  // a trainer that reports in steps, once a second, still gives an even turn
  const t = new Legs(); ride(t, 4, 80); const o = ride(t, 10, (s) => 70 + 10 * (Math.floor(s) % 3)); for (let i = 1; i < o.length; i++) assert.ok(Math.abs(o[i].rate - o[i - 1].rate) < 0.03 * o[i].rate);
});

test('stopping: never backwards, pedals level within two seconds, then quite still', () => {
  for (let k = 0; k < 24; k++) for (const dt of [1 / 60, 0.1]) {
    const l = new Legs(); ride(l, 2 + k / 12, 60 + k, 0, dt); const o = ride(l, 2, 0, 0, dt);
    if (dt < 0.02) for (let i = 1; i < o.length; i++) assert.ok(o[i - 1].rate - o[i].rate < 0.4, 'eases off, no jolt');
    assert.ok(o.every((x) => x.turn >= 0)); assert.ok(Math.abs(Math.cos(l.a)) < 0.02, `rests at ${deg(l.a % TAU).toFixed(0)}`); assert.equal(ride(l, 0.5, 0, 0, dt).reduce((s, x) => s + x.turn, 0), 0);
  }
  const p = new Legs(); ride(p, 2, 80); const a = p.a; ride(p, 1, null); assert.equal(p.a, a, 'paused: held'); const still = new Legs(), s = still.a; ride(still, 5, 0); assert.equal(still.a, s, 'waiting at the start: nothing moves');
});

test('freewheeling: only with the brakes on or flat out downhill, and never a flicker', () => {
  const f = new Freewheel(), go = (secs, v, slowing) => { const o = []; for (let t = 0; t < secs; t += 1 / 30) o.push(f.step(1 / 30, v, slowing)); return o; };
  assert.ok(go(5, 8, 0).every((x) => !x)); assert.ok(go(0.15, 8, 2).every((x) => !x), 'a touch of the brakes is ignored'); go(1, 8, 0);
  const b = go(1.5, 7, 2); assert.ok(b.pop()); assert.ok(go(1, 7, 0).pop() === false, 'pedals again out of the bend');
  assert.ok(go(1, 15, 0).pop()); assert.ok(go(1, 14, 0).pop(), 'stays easy while still fast'); assert.ok(!go(1, 13, 0).pop());
  const flick = new Freewheel(); let n = 0, last = false; for (let i = 0; i < 900; i++) { const on = flick.step(1 / 30, 8, i % 9 < 4 ? 2 : 0); if (on !== last) n++; last = on; } assert.ok(n < 60 && n % 1 === 0);
});

test('a trainer that always says rhythm 0: not believed for long while the power says otherwise', () => {
  const run = (d, secs, rpm, watts) => { let r; for (let t = 0; t < secs; t += 1 / 30) r = d.step(1 / 30, rpm, watts); return r; };
  const d = new DeadRhythm(); assert.equal(run(d, 2, 0, 200), false); assert.equal(run(d, 1, 0, 200), true); assert.equal(run(d, 5, 0, 0), true, 'still no use when they stop'); assert.equal(run(d, 0.1, 80, 200), false, 'a real reading counts at once');
  const e = new DeadRhythm(); run(e, 20, 85, 220); assert.equal(run(e, 1.5, 0, 150), false, 'stopping, with the power still dying away'); assert.equal(run(e, 60, 0, 0), false, 'a real stop is a real stop');
  assert.equal(run(new DeadRhythm(), 10, null, 200), false, 'no reading at all is nothing to doubt');
});

test('the hips stay put: on the saddle the shorts hang on the pelvis alone, further down they go with the leg', () => {
  const B = { SPINE: 0, TH: [9, 10] }, Bm = Array.from({ length: 11 }, () => new THREE.Matrix4()); for (const s of [0, 1]) Bm[B.TH[s]].makeRotationX(2.2).setPosition(s ? 0.09 : -0.09, 1.04, -0.31);
  // points at so many metres down the thigh from the hip joint, each hanging on [bone, share] four times
  const down = [-0.12, 0, 0.04, 0.095, 0.15, 0.3, 0, 0.095], hang = [[0, 200, 9, 30, 10, 25, 0, 0], [0, 128, 10, 127, 0, 0, 0, 0], [9, 255, 0, 0, 0, 0, 0, 0], [0, 55, 10, 200, 0, 0, 0, 0], [0, 55, 9, 200, 0, 0, 0, 0], [10, 255, 0, 0, 0, 0, 0, 0], [9, 100, 1, 100, 2, 30, 3, 25], [1, 55, 9, 200, 0, 0, 0, 0]];
  const at = down.flatMap((y, i) => new THREE.Vector3(0, y, 0.05).applyMatrix4(Bm[hang[i].includes(10) ? 10 : 9]).toArray()), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(hang.flatMap((h) => [h[0], h[2], h[4], h[6]]), 4)); geo.setAttribute('skinWeight', new THREE.Uint8BufferAttribute(hang.flatMap((h) => [h[1], h[3], h[5], h[7]]), 4, true));
  stillSeat(geo, Bm, B); const I = geo.attributes.skinIndex.array, S = geo.attributes.skinWeight.array, share = (i, ...bones) => [0, 1, 2, 3].reduce((n, a) => n + (bones.includes(I[i * 4 + a]) ? S[i * 4 + a] : 0), 0);
  for (let i = 0; i < down.length; i++) assert.equal(share(i, 0, 1, 2, 3, 9, 10), 255, 'every point still hangs on something, no more and no less');
  assert.deepEqual([0, 1, 2, 6].map((i) => share(i, 9, 10)), [0, 0, 0, 0]); assert.equal(share(6, 0), 100); assert.deepEqual([3, 7].map((i) => share(i, 9, 10)), [100, 100]); assert.equal(share(7, 0), 100); assert.equal(share(4, 9), 200); assert.equal(share(5, 10), 255);
});
