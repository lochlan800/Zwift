// What grows and turns beside the shore road of Turquoise Coast: agaves, some of them with their tall flower, prickly pears, and the windmills on the hill.
import * as THREE from 'three';
import { Kit, PAINT, WOOD, CLOTH, PLANT } from '../world/kit.js';
import { THATCH, WASH, sheet } from './things.js';
import { TAU, dice } from './lay.js';

const mix3 = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);
/** an agave: a rosette of thick, pointed leaves, grey-green with a pale edge. kind 2 has its flower: a stalk as tall as a house */
export function agave(kind = 0) {
  const K = new Kit(), { rnd } = dice(311 + kind * 17), n = [26, 20, 24][kind % 3], size = [1.0, 0.72, 1.12][kind % 3];
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1), a = i * 2.39996 + 0.3 * rnd(), up = 0.16 + 1.22 * k ** 1.25 + 0.10 * (rnd() - 0.5), L = size * (1.02 - 0.34 * k) * (0.9 + 0.2 * rnd()), w = size * (0.125 - 0.030 * k), c = Math.cos(a), s = Math.sin(a), base = mix3([0.128, 0.192, 0.158], [0.190, 0.262, 0.204], rnd()), old = i < 3 ? [0.300, 0.235, 0.120] : base;
    // five places along it: it rises, then bends over a little; each of them three points wide, like a gutter
    const rows = []; for (let j = 0; j < 5; j++) { const t = j / 4, r = L * t * Math.cos(up) * (1 + 0.10 * t) + 0.05, y = L * t * Math.sin(up) - 0.16 * L * t * t * Math.cos(up) + 0.05, q = w * [0.80, 1.06, 1.0, 0.66, 0.02][j], deep = 0.30 * q; rows.push([-1, 0, 1].map((e) => [c * r - s * q * e, y + (e ? deep : 0), s * r + c * q * e])); }
    sheet(K, rows, old, PLANT, (u, v) => [u * 0.3 + i, v * 0.2], { smooth: true });
    K.rod(rows[4][1], [rows[4][1][0] + c * 0.05 * size, rows[4][1][1] + 0.015, rows[4][1][2] + s * 0.05 * size], 0.006, [0.10, 0.045, 0.025], PAINT, 4, { r1: 0.001 });
  }
  if (kind % 3 === 2) {
    const H = 4.9, lean = 0.22; K.pipe([[0, 0.1, 0], [lean * 0.25, H * 0.5, 0.03], [lean, H, 0.05]], 0.052, [0.250, 0.262, 0.130], PLANT, 7, 8);
    for (let i = 0; i < 15; i++) { const t = 0.56 + 0.44 * (i / 14), a = i * 2.39996, y = H * t, l = 0.78 * (1.12 - t) + 0.12, x0 = lean * t * t, x = x0 + Math.cos(a) * l, z = Math.sin(a) * l, yy = y + 0.10 + 0.10 * (1 - t); K.pipe([[x0, y - 0.05, 0.03], [x0 + Math.cos(a) * l * 0.6, y - 0.02, Math.sin(a) * l * 0.6], [x, yy, z]], 0.016, [0.250, 0.255, 0.120], PLANT, 5, 3); K.ball(0.15 - 0.045 * t, x, yy + 0.05, z, i % 3 ? [0.560, 0.470, 0.080] : [0.440, 0.420, 0.120], PLANT, 7, 5, { sy: 0.55 }); }
  }
  return K;
}
/** a prickly pear: flat green hands that grow out of each other, red fruit on their edges */
export function pear(seed = 0) {
  const K = new Kit(), { rnd, pick } = dice(77 + seed * 29), up = new THREE.Vector3(0, 1, 0), pad = (at, dir, face, r, deep) => {
    const q = new THREE.Quaternion().setFromUnitVectors(up, dir), turn = new THREE.Quaternion().setFromAxisAngle(up, face), g = new THREE.SphereGeometry(r, 7, 5), long = 1.34, c = mix3([0.108, 0.168, 0.066], [0.176, 0.236, 0.092], rnd()); g.scale(1, long, 0.17); g.translate(0, r * long * 0.94, 0); g.applyQuaternion(turn).applyQuaternion(q); g.translate(at.x, at.y, at.z); K.add(g, c, PLANT, { tint: 1 });
    const edge = (a) => new THREE.Vector3(Math.sin(a) * r, r * long * (0.94 + Math.cos(a)), 0).applyQuaternion(turn).applyQuaternion(q).add(at); if (deep > 1 || rnd() < 0.3) for (let i = 0; i < 4; i++) { if (rnd() < 0.35) continue; const p = edge(pick(-0.9, 0.9)); K.ball(0.036, p.x, p.y + 0.02, p.z, rnd() < 0.75 ? [0.560, 0.085, 0.100] : [0.720, 0.330, 0.060], PAINT, 6, 5, { sy: 1.35 }); }
    if (deep >= 3) return; const n = deep === 0 ? 3 : 2 + (rnd() < 0.3 ? 1 : 0) - (rnd() < 0.25 ? 1 : 0); for (let i = 0; i < n; i++) { const a = (n === 1 ? pick(-0.5, 0.5) : (i / (n - 1) - 0.5) * 1.7) + pick(-0.2, 0.2), p = edge(a), d = dir.clone().addScaledVector(new THREE.Vector3(Math.sin(a), 0.25, 0).applyQuaternion(turn).applyQuaternion(q), 0.85).add(new THREE.Vector3(pick(-0.3, 0.3), 0.15, pick(-0.3, 0.3))).normalize(); if (d.y < 0.05) d.y = 0.05; pad(p.addScaledVector(d, -0.03), d.normalize(), face + pick(-1.1, 1.1), r * pick(0.78, 0.96), deep + 1); }
  };
  for (let i = 0; i < 3; i++) { const a = i * 2.1 + seed; pad(new THREE.Vector3(Math.cos(a) * 0.22, -0.05, Math.sin(a) * 0.22), new THREE.Vector3(Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35).normalize(), rnd() * TAU, pick(0.17, 0.215), 0); }
  return K;
}
const HUB = [0, 6.35, 3.55];
/** a round white mill with a cap of straw; its front (+z) has the axle. far: what one sees of it from the road below */
export function mill(far = false) {
  const K = new Kit(), seg = far ? 12 : 22, WHITE = [0.840, 0.820, 0.770], BLUE = [0.060, 0.200, 0.420];
  K.lathe([[3.55, -1.2], [3.50, 0], [3.34, 0.9], [3.10, 3.2], [2.95, 5.9], [3.02, 6.0], [3.02, 6.18], [2.80, 6.20]], 0, 0, 0, WHITE, WASH, seg); K.lathe([[3.42, 5.96], [3.30, 6.22], [2.30, 7.42], [1.10, 8.46], [0.16, 9.06], [0.02, 9.1]], 0, 0, 0, [0.400, 0.310, 0.180], THATCH, seg); K.ball(0.16, 0, 9.18, 0, WHITE, WASH, 7, 5);
  // the door with its stones, little windows, a bench of stone round the foot
  K.box(1.06, 2.02, 0.16, 0, 1.00, 3.32, BLUE, WOOD, { order: 'YXZ' }); K.box(1.42, 0.22, 0.34, 0, 2.14, 3.24, [0.520, 0.470, 0.390], WASH); K.box(1.9, 0.16, 0.9, 0, 0.02, 3.85, [0.520, 0.470, 0.390], WASH);
  for (const [a, y] of [[1.25, 4.3], [-1.25, 4.3], [2.4, 2.9], [-2.6, 3.4], [Math.PI, 4.6]]) { const r = 3.01 + 0.045 * (5 - y); K.box(0.56, 0.74, 0.20, Math.sin(a) * r, y, Math.cos(a) * r, BLUE, WOOD, { ry: a }); }
  if (!far) { K.lathe([[3.60, 0], [3.94, 0], [3.94, 0.42], [3.48, 0.46]], 0, 0, 0, [0.640, 0.600, 0.520], WASH, seg); K.rod([0, 6.28, 1.2], [HUB[0], HUB[1], HUB[2] + 0.5], 0.17, [0.170, 0.115, 0.070], WOOD, 9); }
  return K;
}
/** its wheel: ten poles with a three-cornered sail each, ropes from tip to tip; it turns round its own +z */
export function wheel() {
  const K = new Kit(), n = 10, R = 4.55, W = [0.170, 0.115, 0.070], P = (a, r, z) => [Math.sin(a) * r, Math.cos(a) * r, z]; K.rod([0, 0, -0.5], [0, 0, 1.35], 0.15, W, WOOD, 8);
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, b = (i + 1) / n * TAU; K.rod(P(a, 0.05, 0), P(a, R, 0), 0.050, W, WOOD, 6, { r1: 0.030 }); K.rod(P(a, R, 0), P(b, R, 0), 0.014, [0.30, 0.26, 0.20], PAINT, 4); K.rod(P(a, R, 0), [0, 0, 1.3], 0.012, [0.30, 0.26, 0.20], PAINT, 4);
    // the sail: along its pole, its loose corner held by the next one; it bellies out in the wind
    const A = P(a, 0.85, 0.02), B = P(a, R - 0.25, 0.02), C = P(a + 0.50 / n * TAU * 1.35, 2.35, 0.10), at = (u, v) => { const t = u, q = [0, 1, 2].map((k) => (A[k] * (1 - t) + B[k] * t) * (1 - v) + (C[k] * 0.92 + A[k] * (1 - t) * 0.08 + B[k] * t * 0.08) * v); q[2] += 0.30 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v * 0.8); return q; };
    const rows = []; for (let j = 0; j <= 3; j++) rows.push(Array.from({ length: 5 }, (_, u) => at(u / 4, j / 3))); sheet(K, rows, i === 3 ? [0.780, 0.300, 0.170] : [0.860, 0.830, 0.760], CLOTH, (u, v) => [u * 0.9 + i, v * 0.7], { smooth: true });
  }
  return K;
}
export { HUB };
