// The bike: a road race bike of our own design, with a made-up name on it. Deep, narrow frame tubes that hug the wheels, dropped seat stays, a straight fork that
// flows out of the head tube, bar and stem in one piece without a cable in sight, disc brakes, deep carbon wheels, black drivetrain, two bottles, a race number.
// Every tube is drawn through sections (loft). Local directions as the rider's: +z forward, +y up, +x = the rider's left; metres.
import * as THREE from 'three';
import { sent } from '../render/diet.js';
import { patchMaterial } from '../world/shared.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tubeGeo } from './bodykit.js';
import { REAR, FRONT, RADIUS } from './wheels.js';
import RIG from './rig.json';

export const R_WHEEL = RADIUS, RA = [0, RADIUS, REAR], FA = [0, RADIUS, FRONT];   // wheels of 700 x 28 mm, and where their axles are
export const SEAT_UP = 0.010;              // the rider was built sitting a centimetre lower (rider.js)
const BB = RIG.bb, TAU = Math.PI * 2, WIDE = 0.014;   // WIDE: half a tyre
const UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), ONE = new THREE.Vector3(1, 1, 1), V = (a) => (a instanceof THREE.Vector3 ? a : new THREE.Vector3(...a)), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- how finely it is drawn
// ring: points round a tube · rows: how many sections between two that are given · wheel: corners of a wheel · small: points round small parts
const FINE = {
  high: { ring: 24, rows: 4, wheel: 96, tyre: 10, small: 12, drop: 40, spokes: 24, cogs: 7, teeth: 1, fine: true },
  medium: { ring: 16, rows: 3, wheel: 64, tyre: 8, small: 9, drop: 24, spokes: 20, cogs: 5, teeth: 0.6, fine: true },
  low: { ring: 12, rows: 2, wheel: 44, tyre: 6, small: 6, drop: 14, spokes: 16, cogs: 3, teeth: 0, fine: false },
  rack: { ring: 8, rows: 1, wheel: 22, tyre: 4, small: 5, drop: 8, spokes: 10, cogs: 1, teeth: 0, fine: false },     // one that stands about somewhere
  field: { ring: 8, rows: 1, wheel: 24, tyre: 4, small: 4, drop: 6, spokes: 12, cogs: 1, teeth: 0, fine: false },    // those of the other riders, from near by
};

// ---------------------------------------------------------------- colours and what things are made of
// Painted parts carry shares of the three team colours (red, green, blue of the point's colour or of the picture), the others their own colour.
const c3 = (h) => new THREE.Color(h);
const STUFF = {            // [colour, finish]
  a: [[1, 0, 0], 'PAINT'], b: [[0, 1, 0], 'PAINT'], c: [[0, 0, 1], 'PAINT'], pic: [[1, 1, 1], 'PIC'],
  carbon: [c3(0x121317), 'CARBON'], matt: [c3(0x15161a), 'SATIN'], rubber: [c3(0x141414), 'RUBBER'], tape: [c3(0x17181b), 'SATIN'], saddle: [c3(0x101114), 'SATIN'],
  steel: [c3(0xb4bac2), 'METAL'], dark: [c3(0x3a3e45), 'METAL'], chain: [c3(0x858b94), 'METAL'], cage: [c3(0x141518), 'CARBON'], disc: [c3(0x8d939b), 'METAL'],
};
const FIN = { RUBBER: 0.1, METAL: 0.3, PAINT: 0.5, CARBON: 0.7, SATIN: 0.9 }, KIND = ['RUBBER', 'METAL', 'PAINT', 'CARBON', 'SATIN'];
const WHITE_V = 0.06;                      // the strip of the picture that plain parts look at: across it, what they are made of
// the picture: rows from the top, in 512ths
const PIC = { rim: [0, 64], downR: [64, 176], downL: [176, 288], topR: [288, 336], topL: [336, 384], small: [384, 448] }, SMALL = { number: [0, 96], badge: [96, 160], screen: [160, 224], bottle: [224, 480], sail: [480, 736] };   // small: columns in 1024ths
const vAt = (row, t) => 1 - mix(row[0], row[1], t) / 512;

/** a finished piece: no index, with place, direction, colour and place in the picture. col: name in STUFF, paint(x, y, z) may name another one for the triangle with its middle there; uv kept if it is a picture */
function piece(g, col, { paint = null, keep = false } = {}) {
  if (g.index) g = g.toNonIndexed(); if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count, P = g.attributes.position.array, C = new Float32Array(n * 3), T = keep ? g.attributes.uv.array.slice() : new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const t = i - i % 3, at = (a) => (P[t * 3 + a] + P[t * 3 + 3 + a] + P[t * 3 + 6 + a]) / 3, [c, f] = STUFF[(paint && paint(at(0), at(1), at(2))) || col]; if (c.isColor) c.toArray(C, i * 3); else C.set(c, i * 3); if (!keep) { T[i * 2] = FIN[f]; T[i * 2 + 1] = WHITE_V; } }
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.BufferAttribute(T, 2)); g.morphAttributes = {}; g.userData = {}; g.name = col; return g;
}

// ---------------------------------------------------------------- shapes
/**
 * A body through sections. Each has its middle c, two directions across it u and v, half its size along u (a), how far it reaches along v (f) and against it (b),
 * and how square its corners are on either side (pf, pb: 2 = round, 4 = nearly a box). n: points round it (a multiple of 4), ends: which ends are closed.
 * Its uv: how far along it a point is, and how far across (0 at -v, 1 at +v).
 */
function loft(S, n, ends = [false, false]) {
  const P = [], T = [], I = [], far = [0]; for (let j = 1; j < S.length; j++) far.push(far[j - 1] + Math.hypot(...S[j].c.map((v, i) => v - S[j - 1].c[i]))); const len = far[far.length - 1];
  const bend = (x, p) => Math.sign(x) * Math.abs(x) ** (2 / p);
  S.forEach(({ c, u, v, a, f, b, pf, pb }, j) => { for (let i = 0; i < n; i++) { const t = i / n * TAU, co = Math.abs(Math.cos(t)) < 1e-9 ? 0 : Math.cos(t), si = Math.abs(Math.sin(t)) < 1e-9 ? 0 : Math.sin(t), p = si >= 0 ? pf : pb, x = a * bend(co, p), y = (si >= 0 ? f : b) * bend(si, p); P.push(c[0] + u[0] * x + v[0] * y, c[1] + u[1] * x + v[1] * y, c[2] + u[2] * x + v[2] * y); T.push(far[j] / len, (y + b) / (f + b)); } });
  for (let j = 0; j + 1 < S.length; j++) for (let i = 0; i < n; i++) { const k = (i + 1) % n, a = j * n + i, b = j * n + k, c = a + n, d = b + n; I.push(a, b, c, b, d, c); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); outward(P, I); g.setIndex(I); g.computeVertexNormals(); g = g.toNonIndexed();
  const lids = ends.map((on, e) => { if (!on) return null; const j = e ? S.length - 1 : 0, s = S[j], q = S[e ? j - 1 : 1], o = j * n, p = [], i3 = [], d = s.c.map((v, i) => v - q.c[i]), l = Math.hypot(...d), N = []; p.push(...s.c); for (let i = 0; i < n; i++) p.push(P[(o + i) * 3], P[(o + i) * 3 + 1], P[(o + i) * 3 + 2]); for (let i = 0; i < n; i++) i3.push(0, 1 + i, 1 + (i + 1) % n);
    for (let i = 0; i <= n; i++) N.push(...d.map((v) => v / l)); const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); h.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); h.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((n + 1) * 2).fill(e), 2)); facing(p, i3, d); h.setIndex(i3); return h.toNonIndexed(); }).filter(Boolean);
  return lids.length ? mergeGeometries([g, ...lids]) : g;
}
const flip = (I) => { for (let k = 0; k < I.length; k += 3) { const t = I[k + 1]; I[k + 1] = I[k + 2]; I[k + 2] = t; } };
/** turns all triangles round if the body is inside out */
function outward(P, I) { let v = 0; const m = [0, 0, 0]; for (let i = 0; i < P.length; i++) m[i % 3] += P[i] / (P.length / 3); const p = (k, a) => P[k * 3 + a] - m[a]; for (let k = 0; k < I.length; k += 3) { const [a, b, c] = [I[k], I[k + 1], I[k + 2]]; v += p(a, 0) * (p(b, 1) * p(c, 2) - p(b, 2) * p(c, 1)) + p(a, 1) * (p(b, 2) * p(c, 0) - p(b, 0) * p(c, 2)) + p(a, 2) * (p(b, 0) * p(c, 1) - p(b, 1) * p(c, 0)); } if (v < 0) flip(I); }
/** the same for a flat piece that faces along d */
function facing(P, I, d) { const e = (a, b) => [0, 1, 2].map((i) => P[I[b] * 3 + i] - P[I[a] * 3 + i]), p = e(0, 1), q = e(0, 2); if ((p[1] * q[2] - p[2] * q[1]) * d[0] + (p[2] * q[0] - p[0] * q[2]) * d[1] + (p[0] * q[1] - p[1] * q[0]) * d[2] < 0) flip(I); }

/** rows of numbers, with `k` smooth steps between two of them */
function smooth(rows, k) {
  if (k < 2) return rows; const out = []; for (let i = 0; i + 1 < rows.length; i++) { const a = rows[Math.max(0, i - 1)], b = rows[i], c = rows[i + 1], d = rows[Math.min(rows.length - 1, i + 2)]; for (let s = 0; s < k; s++) { const t = s / k; out.push(b.map((v, j) => { const m0 = (c[j] - a[j]) / 2, m1 = (d[j] - v) / 2, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * v + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[j] + (t3 - t2) * m1; })); } }
  out.push(rows[rows.length - 1].slice()); return out;
}
/** a tube seen from the side: rows of [x, y, z, half its width, reach towards `to` (1 = up, 2 = forward), reach the other way, corners on that side, corners on the other] */
const tube = (rows, to = 2) => rows.map((r, i) => { const p = rows[Math.max(0, i - 1)], q = rows[Math.min(rows.length - 1, i + 1)], l = Math.hypot(q[1] - p[1], q[2] - p[2]), dy = (q[1] - p[1]) / l, dz = (q[2] - p[2]) / l, v = [0, dz, -dy], s = v[to] < 0 ? -1 : 1; return { c: r.slice(0, 3), u: [1, 0, 0], v: v.map((x) => x * s), a: r[3], f: r[4], b: r[5], pf: r[6], pb: r[7] }; });
/** a beam from side to side: rows of [x, y, z, half its length fore and aft, reach up, reach down, corners above, corners below]; tilt: how far its front looks up */
const beam = (rows, tilt = 0) => rows.map((r) => ({ c: r.slice(0, 3), u: [0, Math.sin(tilt), Math.cos(tilt)], v: [0, Math.cos(tilt), -Math.sin(tilt)], a: r[3], f: r[4], b: r[5], pf: r[6], pb: r[7] }));
const mirror = (rows) => rows.map((r) => [-r[0], ...r.slice(1)]);

/** surface of revolution round the x axis from a line of [x, r] (a place given twice makes an edge) */
function turned(prof, seg, uvOf) {
  const m = prof.length, cols = seg + 1, sn = []; for (let j = 0; j + 1 < m; j++) { const dx = prof[j + 1][0] - prof[j][0], dr = prof[j + 1][1] - prof[j][1], l = Math.hypot(dx, dr); sn.push(l < 1e-9 ? [0, 0] : [-dr / l, dx / l]); }
  const P = [], N = [], T = [], I = [];
  for (let j = 0; j < m; j++) { const a = sn[j - 1] || [0, 0], b = sn[j] || [0, 0]; let nx = a[0] + b[0], nr = a[1] + b[1]; const l = Math.hypot(nx, nr) || 1; nx /= l; nr /= l; for (let i = 0; i < cols; i++) { const t = i / seg * TAU, s = Math.sin(t), c = -Math.cos(t); P.push(prof[j][0], prof[j][1] * s, prof[j][1] * c); N.push(nx, nr * s, nr * c); T.push(...(uvOf ? uvOf(j, i / seg) : [0, 0])); } }
  for (let j = 0; j + 1 < m; j++) { if (!sn[j][0] && !sn[j][1]) continue; for (let i = 0; i < seg; i++) { const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1; I.push(a, b, c, b, d, c); } }
  { const [a, b, c] = I, e = (p, q) => [0, 1, 2].map((i) => P[q * 3 + i] - P[p * 3 + i]), p = e(a, b), q = e(a, c), d = [0, 1, 2].map((i) => N[a * 3 + i] + N[b * 3 + i] + N[c * 3 + i]); if ((p[1] * q[2] - p[2] * q[1]) * d[0] + (p[2] * q[0] - p[0] * q[2]) * d[1] + (p[0] * q[1] - p[1] * q[0]) * d[2] < 0) flip(I); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); return g;
}
/** a flat piece with corners p00 p10 p01 p11, facing d */
function sheet(p, uv, d) { const P = p.flat(), I = [0, 1, 2, 1, 3, 2]; facing(P, I, d); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([d, d, d, d].flat(), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv.flat(), 2)); g.setIndex(I); return g; }
/** a toothed wheel square to x, from x on, `deep` thick */
function gear(r, teeth, deep, hole, x, y, z) {
  const s = new THREE.Shape(), n = teeth * 2; for (let i = 0; i < n; i++) { const t = i / n * TAU, q = i % 2 ? r - 0.0045 : r; if (i) s.lineTo(Math.cos(t) * q, Math.sin(t) * q); else s.moveTo(q, 0); }
  if (hole) { const p = new THREE.Path(); p.absarc(0, 0, hole, 0, TAU, true); s.holes.push(p); } return new THREE.ExtrudeGeometry(s, { depth: deep, bevelEnabled: false, curveSegments: 6 }).rotateY(Math.PI / 2).translate(x, y, z);
}
const boxAt = (w, h, d, [x, y, z], tilt = 0) => new THREE.BoxGeometry(w, h, d).applyQuaternion(new THREE.Quaternion().setFromAxisAngle(X, tilt)).translate(x, y, z);

// ---------------------------------------------------------------- the main lines
const steer = (y) => FA[2] - 0.0446 - (y - FA[1]) * 0.277;                  // the line the fork turns about: 74.5 degrees, 43 mm behind the axle
const seatZ = (y) => BB[2] - (y - BB[1]) * 0.311;                          // the seat tube's line
export const SADDLE = { y: RIG.saddle[0] + SEAT_UP, z0: RIG.saddle[1], len: RIG.saddle[2] };   // top where the rider sits, tail, length
const SEAT_TOP = 0.824;                                                   // of the frame; from there the seat post
/** how far the seat tube may reach back at this height: it follows the round of the rear wheel at a finger's breadth */
function cutOut(y, most) { const ny = -0.297, nz = -0.955, vy = y - RA[1], vz = seatZ(y) - RA[2], q = vy * ny + vz * nz, d = q * q - (vy * vy + vz * vz - (R_WHEEL + 0.013) ** 2); return d < 0 ? most : Math.min(most, -q - Math.sqrt(d)); }

function saddleGeo(Q) {
  const rows = Q.fine ? 22 : Q.ring > 8 ? 14 : 9, cols = Q.fine ? 20 : Q.ring > 8 ? 14 : 8, P = [], I = [], at = (t, pts) => { let i = 0; while (i < pts.length - 2 && t > pts[i + 1][0]) i++; const [a, u] = pts[i], [b, v] = pts[i + 1], s = clamp((t - a) / (b - a), 0, 1); return u + (v - u) * s * s * (3 - 2 * s); };
  for (let j = 0; j <= rows; j++) {
    const t = j / rows, z = SADDLE.z0 + t * SADDLE.len, half = at(t, [[0, 0.034], [0.05, 0.055], [0.22, 0.072], [0.36, 0.068], [0.66, 0.031], [0.92, 0.0195], [1, 0.012]]), top = SADDLE.y + at(t, [[0, 0.007], [0.2, 0.001], [0.55, -0.001], [0.9, 0.0], [1, -0.006]]), deep = at(t, [[0, 0.012], [0.12, 0.021], [0.5, 0.024], [0.95, 0.017], [1, 0.010]]);
    for (let i = 0; i <= cols; i++) {                      // round the section: over the top, then back underneath
      const a = i / cols * TAU, c = Math.cos(a), s = Math.sin(a), x = half * Math.sign(c) * Math.abs(c) ** 0.75, over = s >= 0, u = Math.abs(x) / half, groove = over ? 0.0075 * Math.exp(-((x / 0.0095) ** 2)) * at(t, [[0, 0], [0.16, 1], [0.78, 1], [0.95, 0]]) : 0;
      P.push(x, over ? top - 0.010 * u * u * u - groove : top - 0.010 - (deep - 0.010) * (-s) ** 0.6 * (0.35 + 0.65 * u), z);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1; I.push(a, b, c, b, d, c); }
  for (const j of [0, rows]) { const m = P.length / 3, o = j * (cols + 1); let y = 0; for (let i = 0; i < cols; i++) y += P[(o + i) * 3 + 1] / cols; P.push(0, y, P[o * 3 + 2]); for (let i = 0; i < cols; i++) I.push(...(j ? [m, o + i, o + i + 1] : [m, o + i + 1, o + i])); }
  outward(P, I); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}

/** the uv of a painted tube: a row of the picture for its right side and one for its left, both as one sees them from there. fore: its first section is the one further forward; up: +v is up */
function painted(g, right, left, fore, up) {
  const P = g.attributes.position.array, T = g.attributes.uv.array; for (let i = 0; i < P.length / 3; i += 3) { const l = P[i * 3] + P[i * 3 + 3] + P[i * 3 + 6] > 0, row = l ? left : right; for (let j = i; j < i + 3; j++) { const t = T[j * 2], ahead = fore ? 1 - t : t, high = up ? T[j * 2 + 1] : 1 - T[j * 2 + 1]; T[j * 2] = mix(0.002, 0.998, l ? 1 - ahead : ahead); T[j * 2 + 1] = vAt(row, mix(0.985, 0.015, high)); } } return g;
}

/** everything that does not turn, piece by piece */
function bikeParts(tier) {
  const Q = FINE[tier] || FINE.high, G = [], n = Q.ring, add = (g, col, o) => G.push(piece(g, col, o)), T = (a, b, r0, r1, col, seg = Q.small) => add(tubeGeo(a, b, r0, r1, seg), col), run = (rows, k = Q.rows) => smooth(rows, k);
  const line = (a, b, list) => list.map(([t, ...r]) => [0, mix(a[0], b[0], t), mix(a[1], b[1], t), ...r]);

  // the front triangle
  add(painted(loft(tube(run(line([0.742, 0.332], [0.262, -0.088], [[-0.05, 0.0190, 0.022, 0.018, 2.4, 3], [0.03, 0.0215, 0.030, 0.031, 2.4, 3], [0.14, 0.0225, 0.033, 0.034, 2.4, 3.4], [0.42, 0.0235, 0.036, 0.036, 2.4, 3.8], [0.76, 0.0260, 0.037, 0.038, 2.4, 3.8], [1, 0.0310, 0.034, 0.034, 2.4, 3]]))), n), PIC.downR, PIC.downL, true, false), 'pic', { keep: true });
  add(painted(loft(tube(run(line([0.860, 0.322], [0.802, -0.246], [[0, 0.0205, 0.0205, 0.0280, 3, 2.6], [0.16, 0.0182, 0.0180, 0.0215, 3.2, 2.8], [0.6, 0.0158, 0.0155, 0.0170, 3.2, 2.8], [1, 0.0138, 0.0150, 0.0195, 3.2, 2.8]]))  , 1), n), PIC.topR, PIC.topL, true, true), 'pic', { keep: true });
  add(loft(tube(run([0.690, 0.722, 0.780, 0.840, 0.894].map((y, i) => [0, y, steer(y), [0.0325, 0.0275, 0.0205, 0.0205, 0.0230][i], [0.035, 0.036, 0.035, 0.033, 0.030][i], [0.034, 0.037, 0.037, 0.037, 0.031][i], 2.1, 2.6]))), n), 'b');
  add(loft(tube(run([0.258, 0.300, 0.350, 0.400, 0.460, 0.520, 0.580, 0.640, 0.700, 0.760, SEAT_TOP].map((y, i) => [0, y, seatZ(y), [0.0300, 0.0245, 0.0205, 0.0185, 0.0172, 0.0162, 0.0154, 0.0148, 0.0142, 0.0138, 0.0135][i], [0.030, 0.026, 0.024, 0.023, 0.0225, 0.022, 0.0215, 0.021, 0.021, 0.021, 0.021][i], cutOut(y, [0.030, 0.036, 0.040, 0.042, 0.044, 0.046, 0.046, 0.044, 0.040, 0.034, 0.027][i]), 2.3, 3.6]))), n, [false, true]), 'a');
  add(loft(beam([-0.0435, -0.038, -0.018, 0.018, 0.038, 0.0435].map((x, i) => { const r = [0.0235, 0.0275, 0.0290, 0.0290, 0.0275, 0.0235][i]; return [x, BB[1], BB[2], r, r, r, 2, 2]; })), n, [true, true]), 'a', { paint: (x) => (Math.abs(x) > 0.0432 ? 'carbon' : null) });
  // stays: past the tyre with a few millimetres to spare, then out to the axle
  for (const s of [-1, 1]) {
    const seat = [[0.0030, 0.700, -0.226], [0.0105, 0.668, -0.244], [0.0225, 0.632, -0.268], [0.0298, 0.592, -0.298], [0.0385, 0.510, -0.366], [0.0510, 0.420, -0.441], [0.0640, 0.343, -0.506]].map(([x, y, z], i) => [s * x, y, z, [0.0070, 0.0082, 0.0076, 0.0068, 0.0062, 0.0058, 0.0055][i], ...[0.0110, 0.0145, 0.0140, 0.0128, 0.0112, 0.0098, 0.0088].slice(i, i + 1).flatMap((d) => [d, d]), 2.6, 2.6]);
    const chain = [[0.0290, 0.268, -0.100], [0.0320, 0.276, -0.165], [0.0415, 0.297, -0.270], [0.0540, 0.318, -0.390], [0.0655, 0.336, -0.500]].map(([x, y, z], i) => [s * x, y, z, [0.0105, 0.0088, 0.0078, 0.0070, 0.0065][i], ...[0.0205, 0.0185, 0.0150, 0.0125, 0.0110].slice(i, i + 1).flatMap((d) => [d, d]), 2.8, 2.8]);
    add(loft(tube(run(seat)), Math.max(8, n - 4)), 'a'); add(loft(tube(run(chain), 1), Math.max(8, n - 4)), 'a');
    T([s * 0.0585, RA[1], RA[2]], [s * 0.0725, RA[1], RA[2]], 0.0150, 0.0135, 'a'); T([s * 0.0725, RA[1], RA[2]], [s * 0.0745, RA[1], RA[2]], 0.0085, 0.0080, 'dark');
    // fork leg: down the line it turns about, then forward to the axle
    const leg = [[-0.07, 0.0090, 0.0110, 0.0220], [0.04, 0.0222, 0.0128, 0.0325], [0.14, 0.0292, 0.0112, 0.0330], [0.28, 0.0358, 0.0099, 0.0300], [0.5, 0.0424, 0.0089, 0.0255], [0.75, 0.0482, 0.0081, 0.0198], [0.93, 0.0521, 0.0077, 0.0147], [1, 0.0532, 0.0074, 0.0125]].map(([t, x, a, d]) => { const q = (p0, p1, p2) => (1 - t) * (1 - t) * p0 + 2 * t * (1 - t) * p1 + t * t * p2; return [s * x, q(0.700, 0.500, FA[1] - 0.004), q(steer(0.700), steer(0.500) + 0.006, FA[2] - 0.002), a, d, d * 0.98, 2.1, 2.8]; });
    add(loft(tube(run(leg)), Math.max(8, n - 4), [false, true]), 'b'); T([s * 0.0455, FA[1], FA[2]], [s * 0.0600, FA[1], FA[2]], 0.0140, 0.0125, 'b'); T([s * 0.0600, FA[1], FA[2]], [s * 0.0620, FA[1], FA[2]], 0.0080, 0.0075, 'dark');
  }
  add(loft(beam([-0.030, -0.020, 0, 0.020, 0.030].map((x, i) => [x, [0.676, 0.688, 0.694, 0.688, 0.676][i], steer(0.684), [0.0220, 0.0285, 0.0305, 0.0285, 0.0220][i], [0.012, 0.018, 0.020, 0.018, 0.012][i], [0.016, 0.022, 0.0255, 0.022, 0.016][i], 2.6, 2.6]), 0.27), n, [true, true]), 'b');   // the fork's crown, a bridge between the legs

  // seat post, clamp, saddle on its rails
  const sy = SADDLE.y - 0.036; add(loft(tube([SEAT_TOP - 0.02, mix(SEAT_TOP, sy, 0.5), sy].map((y) => [0, y, seatZ(y), 0.0112, 0.0180, 0.0205, 2.2, 3.8])), Math.max(8, n - 4), [false, true]), 'carbon');
  add(loft(beam([-0.030, -0.024, 0.024, 0.030].map((x, i) => [x, sy + 0.002, seatZ(sy), i % 3 ? 0.0165 : 0.0135, 0.0065, 0.0075, 2.6, 2.6])), 8, [true, true]), 'matt');
  add(saddleGeo(Q), 'saddle', { paint: (x, y, z) => (z < SADDLE.z0 + 0.012 && y > SADDLE.y - 0.018 ? 'b' : null) });
  if (Q.fine) for (const s of [-1, 1]) add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.024, -0.021, 0.027], [0.021, -0.034, 0.060], [0.021, -0.035, 0.160], [0.012, -0.023, 0.205]].map(([x, y, z]) => new THREE.Vector3(s * x, SADDLE.y + y, SADDLE.z0 + z))), 12, 0.0036, 5, false), 'carbon');

  // bar and stem in one piece. The bar was drawn for hands at (0.985, 0.462): it goes where the hands go
  const gy = RIG.wrist[1] - 0.985, gz = RIG.wrist[2] - 0.462, by = 0.925 + gy, bz = 0.445 + gz;
  add(loft(tube(run([[0, 0.9000, steer(0.90) - 0.031, 0.0170, 0.0090, 0.0090, 3, 3], [0, 0.9010, steer(0.90) - 0.018, 0.0225, 0.0130, 0.0135, 3, 3], [0, 0.9035, steer(0.90) + 0.022, 0.0215, 0.0130, 0.0145, 3, 3], [0, mix(0.9035, by, 0.6), mix(steer(0.90), bz, 0.58), 0.0200, 0.0120, 0.0135, 3, 3], [0, by - 0.001, bz - 0.022, 0.0255, 0.0100, 0.0115, 3, 3], [0, by, bz + 0.006, 0.0400, 0.0085, 0.0095, 3, 3], [0, by, bz + 0.017, 0.0440, 0.0050, 0.0055, 3, 3]]), 1), n, [true, true]), 'carbon');
  const wing = [[0, by, bz, 0.0225, 0.0092, 0.0102], [0.060, by, bz, 0.0222, 0.0092, 0.0102], [0.108, by - 0.0006, bz + 0.0042, 0.0200, 0.0095, 0.0102], [0.136, by - 0.0028, bz + 0.0110, 0.0160, 0.0108, 0.0110], [0.158, by - 0.0080, bz + 0.0235, 0.0125, 0.0115, 0.0115]].map((r) => [...r, 2.3, 2.3]);
  add(loft(beam(run([...mirror(wing.slice(1)).reverse(), ...wing], Q.fine ? 2 : 1)), Math.max(8, n - 4)), 'carbon');
  const bend = [[0.144, 0.9190, 0.4585], [0.166, 0.9145, 0.4770], [0.181, 0.9020, 0.5020], [0.187, 0.8800, 0.5260], [0.191, 0.8450, 0.5380], [0.197, 0.8080, 0.5260], [0.200, 0.7850, 0.4920], [0.200, 0.7800, 0.4320]].map(([x, y, z]) => [x, y + gy, z + gz]);
  for (const s of [-1, 1]) { const p = bend.map(([x, y, z]) => new THREE.Vector3(s * x, y, z)); add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p, false, 'centripetal'), Q.drop, 0.0142, Math.max(5, Q.small), false), 'tape'); T([s * 0.200, 0.7800 + gy, 0.4330 + gz], [s * 0.200, 0.7797 + gy, 0.4275 + gz], 0.0150, 0.0130, 'b'); }
  // a little computer on an arm in front of the bar
  if (n > 8) { add(loft(tube([[0, by - 0.004, bz + 0.012, 0.0100, 0.0030, 0.0040, 3, 3], [0, by + 0.001, bz + 0.040, 0.0085, 0.0030, 0.0035, 3, 3], [0, by + 0.004, bz + 0.070, 0.0140, 0.0030, 0.0035, 3, 3]], 1), 8), 'matt'); const t = -0.16, at = [0, by + 0.0145, bz + 0.076], up = [0, Math.cos(t), -Math.sin(t)], ah = [0, Math.sin(t), Math.cos(t)].map((v, i) => (i ? v : 0)), q = (x, z) => [x, at[1] + up[1] * 0.0072 - Math.sin(t) * z * -1, at[2] + up[2] * 0.0072 + ah[2] * z];
    add(loft([-0.0415, -0.038, 0.038, 0.0415].map((z, i) => ({ c: [0, at[1] + Math.sin(t) * z, at[2] + Math.cos(t) * z], u: [1, 0, 0], v: up, a: i % 3 ? 0.0255 : 0.0225, f: i % 3 ? 0.0070 : 0.0050, b: i % 3 ? 0.0070 : 0.0050, pf: 4, pb: 4 })), 12, [true, true]), 'matt');
    const u = SMALL.screen.map((x) => x / 1024), p = (x, z) => [x, at[1] + Math.sin(t) * z + up[1] * 0.0074, at[2] + Math.cos(t) * z + up[2] * 0.0074]; add(sheet([p(0.0200, -0.0290), p(-0.0200, -0.0290), p(0.0200, 0.0310), p(-0.0200, 0.0310)], [[u[0], vAt(PIC.small, 1)], [u[1], vAt(PIC.small, 1)], [u[0], vAt(PIC.small, 0)], [u[1], vAt(PIC.small, 0)]], up), 'pic', { keep: true }); }

  // drivetrain, on the rider's right (-x): chain, both gear mechs. The cranks and chainrings are part of the rider's mesh, as they turn with the feet
  const cogR = 0.0346, cogX = -0.050, JU = [-0.068, RA[1] - 0.062, RA[2] + 0.010], JL = [-0.068, RA[1] - 0.120, RA[2] + 0.034], ch = (a, b) => T(a, b, 0.0036, 0.0036, 'chain', 4);
  ch([-0.054, BB[1] + 0.1015, BB[2]], [cogX, RA[1] + cogR, RA[2]]); ch([-0.054, BB[1] - 0.1015, BB[2]], [-0.066, JL[1] - 0.0135, JL[2] + 0.004]);
  if (Q.fine) { ch([-0.067, JL[1], JL[2] - 0.013], [-0.067, JU[1], JU[2] - 0.013]); ch([-0.067, JU[1] + 0.013, JU[2]], [cogX, RA[1] - cogR, RA[2]]); }
  add(loft([[-0.0700, RA[1] - 0.004, RA[2] - 0.004, 0.0115], [-0.0800, RA[1] - 0.022, RA[2] - 0.012, 0.0135], [-0.0865, RA[1] - 0.044, RA[2] - 0.004, 0.0150], [-0.0800, RA[1] - 0.062, RA[2] + 0.008, 0.0125]].map(([x, y, z, r]) => ({ c: [x, y, z], u: [1, 0, 0], v: [0, 0.25, 0.97], a: r * 0.72, f: r, b: r, pf: 2.8, pb: 2.8 })), 8, [true, true]), 'matt');
  { const d = new THREE.Vector3(...JL).sub(V(JU)), v = [0, d.z, -d.y].map((x) => x / d.length()); for (const x of [-0.0755, -0.0605]) add(loft([[-0.22, 0.008], [0, 0.0145], [0.5, 0.0095], [1, 0.0150], [1.22, 0.008]].map(([t, r]) => ({ c: [x, mix(JU[1], JL[1], t), mix(JU[2], JL[2], t)], u: [1, 0, 0], v, a: 0.0012, f: r, b: r, pf: 2.6, pb: 2.6 })), 8, [true, true]), 'carbon'); }
  for (const j of [JU, JL]) if (Q.fine) add(gear(0.0158, 12, 0.0045, 0.004, j[0] - 0.0022, j[1], j[2]), 'dark'); else T([j[0] - 0.0022, j[1], j[2]], [j[0] + 0.0022, j[1], j[2]], 0.0145, 0.0145, 'dark');
  add(loft([[-0.052, 0.128, 0.022], [-0.053, 0.119, 0.026], [-0.053, 0.108, 0.027]].map(([x, y, r]) => ({ c: [x, BB[1] + y, BB[2] - 0.006], u: [1, 0, 0], v: [0, 0.12, 0.99], a: 0.0085, f: r, b: r * 1.1, pf: 4, pb: 3 })), 8, [true, true]), 'matt'); T([-0.046, BB[1] + 0.124, BB[2] - 0.022], [-0.010, BB[1] + 0.134, BB[2] - 0.036], 0.0075, 0.0085, 'matt');
  // disc brakes (left side), their pads close to the disc
  for (const [x, y, z, t] of [[0.0600, FA[1] + 0.058, FA[2] - 0.040, 0.42], [0.0655, RA[1] + 0.034, RA[2] + 0.068, -1.05]]) add(loft([-0.030, -0.024, 0.024, 0.030].map((d, i) => ({ c: [x, y + Math.cos(t) * d, z - Math.sin(t) * d], u: [1, 0, 0], v: [0, Math.sin(t), Math.cos(t)], a: i % 3 ? 0.0115 : 0.0085, f: i % 3 ? 0.0155 : 0.0115, b: i % 3 ? 0.0155 : 0.0115, pf: 3.2, pb: 3.2 })), 8, [true, true]), 'matt');

  // two bottles in their cages
  const down = V([0, 0.742 - 0.262, 0.332 + 0.088]).normalize(), seat = V([0, 1, -0.311]).normalize(), foot = V([0, 0.262, -0.088]);
  for (const [from, d, out, up, off] of [[foot, down, V([0, down.z, -down.y]), 0.300, 0.0815], [V([0, BB[1], BB[2]]), seat, V([0, -seat.z, seat.y]), 0.272, 0.0650]]) {
    const at = from.clone().addScaledVector(d, up).addScaledVector(out, off), q = new THREE.Quaternion().setFromUnitVectors(UP, d), prof = [[0, -0.098], [0.031, -0.098], [0.0360, -0.092], [0.0365, 0.020], [0.0335, 0.028], [0.0335, 0.038], [0.0365, 0.046], [0.0365, 0.070], [0.0350, 0.076], [0.0350, 0.088], [0.020, 0.096], [0.0125, 0.098], [0.0120, 0.112], [0.0075, 0.118], [0, 0.118]];
    add(new THREE.LatheGeometry((Q.fine ? prof : prof.filter((_, i) => ![2, 5, 8, 11, 13].includes(i))).map(([r, y]) => new THREE.Vector2(r, y)), Q.fine ? 18 : n > 8 ? 12 : 8).applyQuaternion(q).translate(at.x, at.y, at.z), 'c', { paint: (x, y, z) => { const h = (x - at.x) * d.x + (y - at.y) * d.y + (z - at.z) * d.z; return h > 0.0755 ? 'matt' : h > 0.0200 && h < 0.0460 ? 'b' : null; } });
    if (Q.fine) { for (const o of [-0.060, 0.012]) add(new THREE.TorusGeometry(0.0382, 0.0026, 5, 20).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d)).translate(at.x + d.x * o, at.y + d.y * o, at.z + d.z * o), 'cage'); const b = at.clone().addScaledVector(out, -0.0385); T(b.clone().addScaledVector(d, -0.085), b.clone().addScaledVector(d, 0.035), 0.0060, 0.0060, 'cage', 5); }
  }
  // the race number behind the seat post, to be read from both sides
  if (n > 8) { const y0 = SEAT_TOP + 0.012, y1 = y0 + 0.056, z = (y, k) => seatZ(y) - 0.0195 - k, u = SMALL.number.map((x) => x / 1024), v0 = vAt(PIC.small, 1), v1 = vAt(PIC.small, 0); for (const s of [-1, 1]) add(sheet([[s * 0.0014, y0, z(y0, 0)], [s * 0.0014, y0, z(y0, 0.070)], [s * 0.0014, y1, z(y1, 0)], [s * 0.0014, y1, z(y1, 0.070)]], (s > 0 ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[1, 0], [0, 0], [1, 1], [0, 1]]).map(([a, b]) => [mix(u[0], u[1], a), mix(v0, v1, b)]), [s, 0, 0]), 'pic', { keep: true }); }
  return G;
}
export const bikeGeo = (tier) => mergeGeometries(bikeParts(tier));

/** one wheel round its own axle (x): a deep carbon rim with the name on it. still: what looks the same however it turns; turns: spokes, arms of the disc and the name */
function wheelParts(rear, tier) {
  const Q = FINE[tier] || FINE.high, G = [], T = [], add = (g, col, o, to = G) => to.push(piece(g, col, o)), R = R_WHEEL, n = Q.wheel, D = 0.062, bed = R - 0.0215;
  add(new THREE.TorusGeometry(R - WIDE, WIDE, Q.tyre, n).rotateY(Math.PI / 2), 'rubber');
  // from the tyre's bed over the widest place down to the blunt inner edge
  const side = [[0.0118, bed + 0.003], [0.0140, bed - 0.003], [0.0152, bed - 0.012], [0.0150, bed - 0.024], [0.0128, bed - 0.040], [0.0085, bed - 0.054], [0.0040, bed - D + 0.0015]], flank = Q.fine ? side : Q.ring > 8 ? [side[0], side[2], side[3], side[4], side[6]] : [side[0], side[2], side[4], side[6]];
  add(turned([...flank, [0, bed - D], ...flank.slice().reverse().map(([x, r]) => [-x, r])], n), 'carbon');
  for (const s of [-1, 1]) { const band = [side[2], side[3], side[4]].map(([x, r]) => [s * (x + 0.0006), r]), r0 = side[2][1], r1 = side[4][1]; if (s < 0) band.reverse(); add(turned(band, n, (j, u) => [(s > 0 ? -u : u) * 3, vAt(PIC.rim, 1 - (band[j][1] - r1) / (r0 - r1))]), 'pic', { keep: true }, T); }   // three times round, half a millimetre off the rim
  // hub with its flanges
  add(tubeGeo([-0.058, 0, 0], [0.058, 0, 0], 0.0105, 0.0105, Q.small + 2), 'matt'); if (Q.ring > 8) add(turned([[0.041, 0.010], [0.040, 0.0205], [0.037, 0.0205], [0.030, 0.0125], [-0.030, 0.0125], [-0.037, 0.0205], [-0.040, 0.0205], [-0.041, 0.010]], Q.small * 2), 'matt');
  for (let i = 0; i < Q.spokes; i++) { const sd = i & 1 ? 1 : -1, a = i / Q.spokes * TAU, b = a + sd * 0.9 * TAU / Q.spokes, r = bed - D + 0.003; add(tubeGeo([sd * 0.037, 0.019 * Math.sin(a), -0.019 * Math.cos(a)], [sd * 0.004, r * Math.sin(b), -r * Math.cos(b)], 0.0013, 0.0013, 3), 'matt', undefined, T); }
  // disc (left side) on its black carrier
  add(turned([[0.0009, 0.0800], [0.0009, 0.0800], [0.0009, 0.0655], [0.0009, 0.0655], [-0.0009, 0.0655], [-0.0009, 0.0655], [-0.0009, 0.0800], [-0.0009, 0.0800], [0.0009, 0.0800]], Q.fine ? 48 : n > 24 ? 28 : 16).translate(0.054, 0, 0), 'disc');
  const arms = Q.fine ? 6 : 5; if (n > 24) for (let k = 0; k < arms; k++) { const t = k / arms * TAU; add(tubeGeo([0.0525, 0.019 * Math.sin(t), -0.019 * Math.cos(t)], [0.054, 0.067 * Math.sin(t + 0.32), -0.067 * Math.cos(t + 0.32)], 0.0052, 0.0036, 4), 'matt', undefined, T); }
  if (rear) { const teeth = [30, 26, 22, 19, 16, 13, 11], pick = Q.cogs >= 7 ? teeth : Q.cogs === 5 ? [30, 24, 19, 14, 11] : Q.cogs === 3 ? [30, 20, 12] : [21], step = 0.0266 / pick.length; pick.forEach((t, i) => { const r = 0.0127 / (2 * Math.sin(Math.PI / t)) + 0.0028, x = -0.036 - i * step; if (Q.teeth) add(gear(r, Math.round(t * Q.teeth), 0.0018, 0.010, x - 0.0018, 0, 0), i % 2 ? 'chain' : 'steel'); else add(tubeGeo([x - 0.0018, 0, 0], [x, 0, 0], r - 0.002, r - 0.002, 14), 'steel'); }); if (!Q.fine) add(tubeGeo([-0.063, 0, 0], [-0.036, 0, 0], 0.019, 0.045, 10), 'dark'); }
  return [G, T];
}
/** apart: what one can tell the turning by comes on its own, as [wheel, that] */
export function wheelGeo(rear, tier, apart = false) { const [G, T] = wheelParts(rear, tier); return apart ? [mergeGeometries(G), mergeGeometries(T)] : mergeGeometries([...G, ...T]); }

// what the eye sees of all that in a wheel that turns fast: a faint veil between hub and rim, denser towards the hub, and pale rings where the lettering runs round.
// (Drawn one by one, spokes that jump half their distance from picture to picture leave nothing but dark specks.)
export function veilGeo(tier) {
  const Q = FINE[tier] || FINE.high, G = [], R = R_WHEEL, bed = R - 0.0215, rim = bed - 0.062;
  const ring = (x, list, seen) => { const g = turned(list.map((r) => [x(r), r]), Q.wheel).toNonIndexed(), P = g.attributes.position.array, c = new Float32Array(P.length / 3 * 4); for (let i = 0; i < c.length / 4; i++) c.set(seen(Math.hypot(P[i * 3 + 1], P[i * 3 + 2])), i * 4); g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(c, 4)); G.push(g); };
  ring(() => 0, [0.024, 0.036, 0.052, 0.080, 0.13, rim + 0.002], (r) => [0.045, 0.048, 0.055, Math.min(0.55, 24 * 0.0026 / (TAU * r) * 2.4)]);        // a little more of the spokes than there would be, or the wheel looks empty
  ring(() => 0.0535, [0.022, 0.036, 0.052, 0.0655], (r) => [0.03, 0.032, 0.036, Math.min(0.5, 6 * 0.009 / (TAU * r) * 1.4)]);                          // the arms of the brake disc
  for (const s of [-1, 1]) ring((r) => s * mix(0.0154, 0.0160, clamp((r - (bed - 0.036)) / 0.020, 0, 1)), [bed - 0.036, bed - 0.030, bed - 0.020, bed - 0.014], (r) => [0.62, 0.62, 0.64, 0.12 * Math.max(0, 1 - Math.abs(r - (bed - 0.025)) / 0.013)]);
  return mergeGeometries(G);
}

/** the same bike without its rider, for a rack: corners, colours and what each piece is made of (0 rubber, 1 metal, 2 paint, 3 carbon, 4 satin); t marks the frame, which gets a colour of its own */
export function plainBike(tier = 'rack') {
  const o = { p: [], n: [], c: [], t: [], m: [] }, put = (g, dx = [0, 0, 0]) => {
    const P = g.attributes.position.array, N = g.attributes.normal.array, C = g.attributes.color.array, T = g.attributes.uv.array;
    for (let i = 0; i < P.length / 3; i++) { const pic = T[i * 2 + 1] > 0.13, k = pic ? 2 : KIND.findIndex((f) => Math.abs(FIN[f] - T[i * 2]) < 0.05), own = k === 2, white = own && !pic && C[i * 3 + 2] > 0.5; o.p.push(P[i * 3] + dx[0], P[i * 3 + 1] + dx[1], P[i * 3 + 2] + dx[2]); o.n.push(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); o.c.push(...(own ? (white ? [0.8, 0.8, 0.8] : [1, 1, 1]) : [C[i * 3], C[i * 3 + 1], C[i * 3 + 2]])); o.t.push(own && !white ? 1 : 0); o.m.push(k); }
  };
  for (const g of bikeParts(tier)) put(g); for (const [rear, at] of [[true, RA], [false, FA]]) for (const g of wheelParts(rear, tier).flat()) if (g.name !== 'pic') put(g, at); return o;
}

// ---------------------------------------------------------------- the bikes of the other riders (fieldview.js)
/** corners that are the same in everything become one, with an index */
function weld(g) {
  const at = Object.entries(g.attributes), n = g.attributes.position.count, seen = new Map(), keep = [], ix = new Uint16Array(n);
  for (let i = 0; i < n; i++) { let k = ''; for (const [name, a] of at) { const f = name === 'position' ? 2e4 : name === 'normal' ? 60 : 1e3; for (let c = 0; c < a.itemSize; c++) k += Math.round(a.array[i * a.itemSize + c] * f) + ','; } let j = seen.get(k); if (j === undefined) { j = keep.length; seen.set(k, j); keep.push(i); } ix[i] = j; }
  const o = new THREE.BufferGeometry(); for (const [name, a] of at) { const d = new a.array.constructor(keep.length * a.itemSize); keep.forEach((i, j) => { for (let c = 0; c < a.itemSize; c++) d[j * a.itemSize + c] = a.array[i * a.itemSize + c]; }); o.setAttribute(name, new THREE.BufferAttribute(d, a.itemSize, a.normalized)); } o.setIndex(new THREE.BufferAttribute(ix, 1)); return o;
}
/** One of them from near by, all in one: aPart 0 the frame, 1 and 2 the rear and the front wheel, 3 and 4 what one can tell their turning by. The place of an axle: AXLES */
export const AXLES = [RA, FA];
export function fieldBike() {
  const G = [], put = (list, part, at) => { for (const g of list) { if (at) g.translate(...at); g.setAttribute('aPart', new THREE.BufferAttribute(new Uint8Array(g.attributes.position.count).fill(part), 1)); G.push(g); } };
  put(bikeParts('field'), 0); for (const [rear, at, k] of [[true, RA, 1], [false, FA, 2]]) { const [still, turns] = wheelParts(rear, 'field'); put(still, k, at); put(turns, k + 2, at); } return weld(mergeGeometries(G));
}
/** One of them from further off, with few corners: color = shares of the three team colours where aPaint is 1, else a colour of its own. far: from so far that a wheel is a ring and the frame a few sticks */
export function sketchBike(far) {
  const o = { p: [], n: [], c: [], m: [] }, put = (g, col) => { if (g.index) g = g.toNonIndexed(); const [c, f] = STUFF[col], own = c.isColor ? [c.r, c.g, c.b] : c; o.p.push(...g.attributes.position.array); o.n.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) { o.c.push(...own); o.m.push(f === 'PAINT' ? 1 : 0); } };
  // a tube from a to b, `thin` times as wide as it is deep
  const T = (a, b, r0, r1, col, thin = 1, seg = far ? 3 : 5) => { a = V(a); b = V(b); const l = a.distanceTo(b), g = new THREE.CylinderGeometry(r1, r0, l, seg, 1, true).translate(0, l / 2, 0).scale(1, 1, 1), q = new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize()); g.applyMatrix4(new THREE.Matrix4().compose(a, q, ONE)); if (thin !== 1) { const m = (a.x + b.x) / 2; g.translate(-m, 0, 0).scale(thin, 1, 1).translate(m, 0, 0); } put(g, col); };
  const gy = RIG.wrist[1] - 0.985, gz = RIG.wrist[2] - 0.462, by = 0.925 + gy, bz = 0.445 + gz, two = (f) => [-1, 1].forEach(f);
  T([0, 0.742, 0.332], [0, 0.262, -0.088], 0.036, 0.038, 'a', 0.66); T([0, 0.860, 0.322], [0, 0.802, -0.246], 0.021, 0.018, 'a', 0.85); T([0, 0.258, seatZ(0.258)], [0, SEAT_TOP, seatZ(SEAT_TOP)], 0.033, 0.026, 'a', 0.56);
  if (far) {
    T([0, 0.900, steer(0.9)], [0, FA[1], FA[2]], 0.036, 0.020, 'b', 0.9); T([0, 0.690, -0.236], [0, RA[1], RA[2]], 0.018, 0.016, 'a', 2.6); T([0, 0.268, -0.09], [0, RA[1], RA[2]], 0.018, 0.016, 'a', 2.6);
    T([-0.19, by - 0.03, bz + 0.04], [0.19, by - 0.03, bz + 0.04], 0.026, 0.026, 'tape'); T([0, 0.925, -0.434], [0, 0.930, -0.172], 0.035, 0.016, 'saddle', 1.5);
  } else {
    T([0, 0.690, steer(0.69)], [0, 0.894, steer(0.894)], 0.036, 0.033, 'b', 0.7); T([0, SEAT_TOP - 0.02, seatZ(SEAT_TOP - 0.02)], [0, 0.920, seatZ(0.92)], 0.019, 0.019, 'carbon', 0.6);
    T([0, 0.929, -0.434], [0, 0.930, -0.300], 0.030, 0.034, 'saddle', 1.9); T([0, 0.930, -0.300], [0, 0.929, -0.172], 0.034, 0.012, 'saddle', 1.5);
    two((s) => {
      T([s * 0.012, 0.680, -0.240], [s * 0.062, 0.343, -0.506], 0.012, 0.010, 'a', 0.8); T([s * 0.030, 0.268, -0.100], [s * 0.066, 0.336, -0.500], 0.018, 0.013, 'a', 0.6); T([s * 0.024, 0.690, steer(0.69)], [s * 0.053, FA[1], FA[2]], 0.028, 0.013, 'b', 0.5);
      T([s * 0.130, by - 0.002, bz + 0.010], [s * 0.187, by - 0.045, bz + 0.081], 0.014, 0.015, 'tape'); T([s * 0.187, by - 0.045, bz + 0.081], [s * 0.200, by - 0.145, bz - 0.013], 0.015, 0.015, 'tape');
    });
    T([0, 0.900, steer(0.9)], [0, by, bz], 0.017, 0.013, 'carbon'); T([-0.14, by, bz], [0.14, by, bz], 0.013, 0.013, 'carbon');
    T([0, 0.420, 0.006], [0, 0.590, 0.155], 0.035, 0.034, 'c'); T([0, 0.455, -0.082], [0, 0.655, -0.144], 0.034, 0.033, 'c'); T([-0.058, RA[1], RA[2]], [0.058, RA[1], RA[2]], 0.026, 0.026, 'matt'); T([-0.05, FA[1], FA[2]], [0.05, FA[1], FA[2]], 0.018, 0.018, 'matt');
  }
  // the wheels: tyre and rim in one ring
  const R = R_WHEEL, ring = far ? [[0.004, R - 0.078], [0.016, R - 0.020], [0, R], [-0.016, R - 0.020], [-0.004, R - 0.078]].filter((_, i) => i % 2 === 0) : [[0.004, R - 0.082], [0.0152, R - 0.034], [0.0135, R - 0.009], [0, R], [-0.0135, R - 0.009], [-0.0152, R - 0.034], [-0.004, R - 0.082]];
  for (const at of [RA, FA]) put(turned(ring, far ? 10 : 18).translate(...at), 'rubber');
  const g = new THREE.BufferGeometry(), f = (a, k) => new THREE.BufferAttribute(new Float32Array(a), k); g.setAttribute('position', f(o.p, 3)); g.setAttribute('normal', f(o.n, 3)); g.setAttribute('color', f(o.c, 3)); g.setAttribute('aPaint', f(o.m, 1)); return weld(g);
}

// ---------------------------------------------------------------- the picture: lettering and paint, as shares of the three team colours
// Our own letters, drawn as lines on a grid 1 high: the same on every computer, whatever writing it has
const ROUND = 0.26, ABC = {
  H: [0.80, (p) => { p([0, 0], [0, 1]); p([0.80, 0], [0.80, 1]); p([0, 0.5], [0.80, 0.5]); }],
  O: [0.86, (p) => p([0, 0.5], [0, 0, 1], [0.86, 0, 1], [0.86, 1, 1], [0, 1, 1], [0, 0.45])],
  R: [0.80, (p) => { p([0, 1], [0, 0], [0.80, 0, 1], [0.80, 0.56, 1], [0, 0.56]); p([0.38, 0.56], [0.80, 1]); }],
  B: [0.80, (p) => { p([0, 0.47], [0, 0], [0.76, 0, 1], [0.76, 0.48, 0.8], [0, 0.48]); p([0, 0.40], [0, 1], [0.80, 1, 1], [0.80, 0.48, 0.8], [0.30, 0.48]); }],
  U: [0.82, (p) => p([0, 0], [0, 1, 1], [0.82, 1, 1], [0.82, 0])],
  Y: [0.86, (p) => { p([0, 0], [0.43, 0.54], [0.86, 0]); p([0.43, 0.50], [0.43, 1]); }],
  5: [0.74, (p) => p([0.74, 0], [0, 0], [0, 0.45], [0.74, 0.45, 1], [0.74, 1, 1], [0, 1])],
  8: [0.76, (p) => { p([0.38, 0], [0.76, 0, 1], [0.76, 0.48, 1], [0, 0.48, 1], [0, 0, 1], [0.40, 0]); p([0.38, 0.48], [0.76, 0.48, 1], [0.76, 1, 1], [0, 1, 1], [0, 0.48, 1], [0.40, 0.48]); }],
  2: [0.74, (p) => p([0, 0], [0.74, 0, 1], [0.74, 0.48, 1], [0, 0.48, 1], [0, 1], [0.74, 1])],
  1: [0.30, (p) => p([0, 0.10], [0.30, 0], [0.30, 1])],
  C: [0.78, (p) => p([0.78, 0.24], [0.78, 0, 1], [0, 0, 1], [0, 1, 1], [0.78, 1, 1], [0.78, 0.76])],
  A: [0.90, (p) => { p([0, 1], [0.45, 0], [0.90, 1]); p([0.18, 0.68], [0.72, 0.68]); }],
  L: [0.68, (p) => p([0, 0], [0, 1], [0.68, 1])],
  D: [0.82, (p) => p([0.30, 1], [0, 1], [0, 0], [0.82, 0, 1], [0.82, 1, 1], [0.26, 1])],
  N: [0.82, (p) => p([0, 1], [0, 0], [0.82, 1], [0.82, 0])],
  I: [0.04, (p) => p([0.02, 0], [0.02, 1])],
};
/** writes a word: x, y = its middle, h = height of the letters, slant = how far they lean, wide = stretched by, bold = thickness of the strokes as a share of h. Gives its width */
function word(c, text, x, y, h, { slant = 0.2, wide = 1, bold = 0.21, gap = 0.36, at = 0.5 } = {}) {
  const L = [...text].map((k) => ABC[k]), w = L.reduce((s, l) => s + l[0], 0) + gap * (L.length - 1), k = h * (1 - bold), all = w * k * wide; c.save(); c.translate(x - all * at + slant * h * 0.5, y - k / 2); c.transform(1, 0, -slant, 1, 0, 0); c.scale(k * wide, k); c.lineWidth = bold / (1 - bold); c.lineJoin = 'miter'; c.lineCap = 'butt'; let o = 0;
  for (const [lw, draw] of L) { draw((...pts) => { c.beginPath(); pts.forEach(([px, py, r], i) => { if (!i) c.moveTo(o + px, py); else if (r && i + 1 < pts.length) c.arcTo(o + px, py, o + pts[i + 1][0], pts[i + 1][1], ROUND * r); else c.lineTo(o + px, py); }); c.stroke(); }); o += lw + gap; }
  c.restore(); return all;
}
const A = '#ff0000', B = '#00ff00', C = '#0000ff', K = '#000000';
/** paints it all. number: the race number, name: what the bike is called (letters of ABC) */
export function paintBike(c, { number = '21', name = 'HORBURY' } = {}) {
  const W = 1024, bar = (x, y, w, h, lean, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(x + lean, y); c.lineTo(x + w + lean, y); c.lineTo(x + w, y + h); c.lineTo(x, y + h); c.fill(); };
  c.fillStyle = A; c.fillRect(0, 0, W, 512);
  // rims
  { const [y0, y1] = PIC.rim, m = (y0 + y1) / 2; c.fillStyle = K; c.fillRect(0, y0, W, y1 - y0); c.strokeStyle = C; word(c, name, W * 0.36, m, 40, { wide: 1.3 }); c.strokeStyle = B; word(c, '58', W * 0.63, m, 40, { wide: 1.2 }); bar(W * 0.72, m - 4, W * 0.14, 8, 3, B); }
  // tubes: right side and left side, each as one sees it from there. The front end is in the second colour, cut off slanting behind two thin lines
  for (const [row, left] of [[PIC.downR, false], [PIC.downL, true], [PIC.topR, false], [PIC.topL, true]]) {
    const [y0, y1] = row, h = y1 - y0, big = h > 60; c.save(); c.beginPath(); c.rect(0, y0, W, h); c.clip(); const F = (x) => (left ? W - x : x), lean = (left ? -1 : 1) * h * 0.55, slab = (x0, x1, col) => { const a = Math.min(F(x0), F(x1)), w = Math.abs(x1 - x0); bar(a - lean / 2, y0, w, h, lean, col); };
    slab(big ? 862 : 780, 1200, B); slab(big ? 838 : 760, big ? 850 : 770, C); slab(big ? 814 : 740, big ? 826 : 750, B); c.strokeStyle = C;
    if (big) word(c, name, left ? W - 536 : 536, (y0 + y1) / 2 + 2, 66, { wide: 0.98 }); else word(c, name, left ? W - 190 : 190, (y0 + y1) / 2, 22, { wide: 1.2, bold: 0.2 }); c.restore();
  }
  // small things
  const [y0, y1] = PIC.small, h = y1 - y0, S = (k, f) => { const [a, b] = SMALL[k]; c.save(); c.beginPath(); c.rect(a, y0, b - a, h); c.clip(); f(a, b - a); c.restore(); };
  S('number', (x, w) => { c.fillStyle = C; c.fillRect(x, y0, w, h); c.strokeStyle = K; word(c, number, x + w / 2, y0 + h * 0.48, h * 0.58, { slant: 0, wide: 1.1, bold: 0.24 }); c.fillStyle = B; c.fillRect(x, y0 + h - 7, w, 7); });
  S('screen', (x, w) => { c.fillStyle = K; c.fillRect(x, y0, w, h); c.fillStyle = C; c.fillRect(x + 8, y0 + 8, w * 0.55, 14); c.fillStyle = B; for (let i = 0; i < 7; i++) c.fillRect(x + 8 + i * 7, y0 + 54 - [10, 16, 12, 22, 18, 26, 20][i], 5, [10, 16, 12, 22, 18, 26, 20][i]); });
  c.fillStyle = '#ffffff'; c.fillRect(0, 448, W, 64);
}
export function bikePicture({ scale = 1, ...o } = {}) {
  if (typeof document === 'undefined') { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; }
  const cv = document.createElement('canvas'), c = cv.getContext('2d'); cv.width = 1024 * scale; cv.height = 512 * scale; c.scale(scale, scale); paintBike(c, o); const t = new THREE.CanvasTexture(cv); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return sent(t);
}

// ---------------------------------------------------------------- the material
/** the team's colours: main, second, letters */
export const TEAM = [0x13225a, 0xf2580d, 0xf4f6fa];
export const bikeHooks = {
  fragmentPars: 'uniform vec3 uTeamA, uTeamB, uTeamC; float bkSel;',
  fragment: {
    map_fragment: 'vec3 bkPic = texture2D( map, vMapUv ).rgb; bool bkPlain = vMapUv.y < 0.125; bkSel = bkPlain ? fract( vMapUv.x ) : 0.5;',
    color_fragment: '{ vec3 m = bkPlain ? vColor.rgb : bkPic * vColor.rgb; diffuseColor.rgb = bkPlain && ( bkSel < 0.4 || bkSel > 0.6 ) ? vColor.rgb : uTeamA * m.r + uTeamB * m.g + uTeamC * m.b + vec3( 0.006 ); }',
    // rubber / metal / paint / carbon / satin
    roughnessmap_fragment: 'float roughnessFactor = bkSel < 0.2 ? 0.82 : bkSel < 0.4 ? 0.30 : bkSel < 0.6 ? 0.30 : bkSel < 0.8 ? 0.36 : 0.62;',
    metalnessmap_fragment: 'float metalnessFactor = bkSel < 0.2 ? 0.0 : bkSel < 0.4 ? 0.92 : bkSel < 0.6 ? 0.35 : bkSel < 0.8 ? 0.10 : 0.0;',
    lights_physical_fragment: '$\n material.clearcoat *= bkSel < 0.4 ? 0.0 : bkSel < 0.6 ? 1.0 : bkSel < 0.8 ? 0.7 : 0.0;',
  },
};
// in the light way of drawing the lacquer needs a mirror of its own: sky and dark ground, and the sun as a small bright spot, worked out for every dot (the bike covers only few of them)
export const SHINE = /* glsl */`{ vec3 wn = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz ), rd = normalize( vAerialWorld - cameraPosition ), R = reflect( rd, wn ); float coat = bkSel < 0.2 || bkSel > 0.8 ? 0.0 : bkSel < 0.4 ? 0.35 : bkSel < 0.6 ? 1.0 : 0.8, F = 0.05 + 0.95 * pow( 1.0 - clamp( -dot( rd, wn ), 0.0, 1.0 ), 5.0 );
  roughnessFactor = mix( roughnessFactor, 0.75, coat ); totalEmissiveRadiance += coat * ( F * mix( uSkyAmb * vec3( 0.10, 0.11, 0.07 ), skyLUT( R ), smoothstep( -0.10, 0.18, R.y ) ) + uLSun * ( 0.35 * pow( max( dot( R, uSunDir ), 0.0 ), 180.0 ) * vLb.x ) ); }`;
export function bikeMaterial(team = TEAM, o = {}) {
  const [a, b, c] = team.map((h) => new THREE.Color(h));
  return patchMaterial(new THREE.MeshPhysicalMaterial({ vertexColors: true, map: bikePicture(o), roughness: 0.4, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.06 }), { key: 'riderBike3', uniforms: { uTeamA: { value: a }, uTeamB: { value: b }, uTeamC: { value: c } }, ...bikeHooks, lite: { finish: SHINE } });
}
