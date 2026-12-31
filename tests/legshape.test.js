import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { along, shinShift, FRONT, BACK, straightLegs } from '../src/ride/legshape.js';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b} (within ${tol})`);

test('the front of the shin is a straight line from below the knee to above the ankle', () => {
  const y0 = 0.06, y1 = 0.36, a = along(FRONT, y0), b = along(FRONT, y1); for (let y = y0; y <= y1; y += 0.01) near(along(FRONT, y), a + (b - a) * (y - y0) / (y1 - y0), 0.0055, `front at ${y.toFixed(2)}`);
});
test('the calf stands out behind it a third of the way down, and the leg is slim above the ankle', () => {
  let at = 0, most = 0; for (let y = 0; y <= 0.4; y += 0.005) if (-along(BACK, y) > most) { most = -along(BACK, y); at = y; } assert.ok(at > 0.10 && at < 0.17, `calf at ${at}`); assert.ok(most > 0.08 && most < 0.09);
  const deep = (y) => along(FRONT, y) - along(BACK, y); assert.ok(deep(0.13) > 0.12 && deep(0.34) < 0.09, `${deep(0.13)} ${deep(0.34)}`);
});
test('points inside the leg keep their order from back to front, and nothing far from the leg moves', () => {
  for (let y = -0.03; y < 0.42; y += 0.02) { let was = -1; for (let z = -0.09; z < 0.06; z += 0.005) { const now = z + shinShift(0, y, z); assert.ok(now > was, `at ${y} ${z}`); was = now; assert.ok(Math.abs(now - z) < 0.016); } }
  assert.equal(shinShift(0.12, 0.2, 0), 0); assert.equal(shinShift(0, 0.5, 0), 0);
});
test('a whole leg: the points move, their directions stay one long, and the other leg and the trunk stay', () => {
  const B = { TH: [0, 2], SH: [1, 3] }, Bm = [0, 1, 2, 3].map((i) => new THREE.Matrix4().makeTranslation(i < 2 ? -0.1 : 0.1, i % 2 ? 0.445 : 0, 0)), pos = [], nor = [], bi = [], bw = [];
  for (let y = 0.45; y < 0.85; y += 0.02) for (let a = 0; a < 12; a++) { const t = a / 12 * 6.283; pos.push(-0.1 + 0.05 * Math.cos(t), y, -0.015 + 0.06 * Math.sin(t)); nor.push(Math.cos(t), 0, Math.sin(t)); bi.push(1, 0, 0, 0); bw.push(255, 0, 0, 0); }
  const n = pos.length / 3; pos.push(0, 0.3, 0.05); nor.push(0, 0, 1); bi.push(4, 0, 0, 0); bw.push(255, 0, 0, 0);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(bi), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(bw), 4, true));
  straightLegs(g, Bm, B, { thigh: 0.445 }); const P = g.attributes.position, N = g.attributes.normal; let moved = 0; for (let i = 0; i < n; i++) { near(Math.hypot(N.getX(i), N.getY(i), N.getZ(i)), 1, 1e-4, 'length'); near(P.getX(i), pos[i * 3], 1e-6, 'x'); near(P.getY(i), pos[i * 3 + 1], 1e-6, 'y'); moved = Math.max(moved, Math.abs(P.getZ(i) - pos[i * 3 + 2])); }
  assert.ok(moved > 0.008 && moved < 0.02, `moved ${moved}`); near(P.getZ(n), 0.05, 1e-7, 'the trunk');
});
