// Ride physics: a pedalling rider never stalls on a climb, and normal speeds are unaffected by the low-speed floor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/ride/route.js';

const settle = (P, kg, grade, crr) => { const ph = new Physics(); ph.P = P; ph.m = kg + 9; ph.Crr = crr; ph.minV = 0; ph.v = 2.5; for (let i = 0; i < 4000; i++) ph.step(0.1, grade); return ph.v; };

test('a heavy rider at 150 W keeps moving up every grade to 20 %, on road and on grass', () => {
  for (const crr of [0.004, 0.022]) for (let g = 0; g <= 0.2001; g += 0.01) {
    const v = settle(150, 100, g, crr);
    assert.ok(v > 0.4, `stalled at ${(g * 100).toFixed(0)} % (crr ${crr}): ${v.toFixed(2)} m/s`);
  }
});

test('steady speeds match the power balance P = F v above walking pace', () => {
  for (const [P, kg, g] of [[350, 75, 0], [220, 75, 0.05], [150, 60, 0.08], [350, 100, 0.12]]) {
    const v = settle(P, kg, g, 0.004), th = Math.atan(g), m = kg + 9;
    const F = 0.5 * 1.225 * 0.32 * v * v + 0.004 * m * 9.81 * Math.cos(th) + m * 9.81 * Math.sin(th);
    assert.ok(Math.abs(F * v - P) / P < 0.01, `P=${P} kg=${kg} g=${g}: F·v=${(F * v).toFixed(1)}`);
  }
});

test('350 W on the flat is about 41 km/h for a 75 kg rider', () => {
  const kmh = settle(350, 75, 0, 0.004) * 3.6;
  assert.ok(kmh > 39 && kmh < 43, kmh.toFixed(1));
});
