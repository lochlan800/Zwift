// The rocks of Turquoise Coast: walls of limestone in layers wherever the land ends high above the water and where the road down from the lighthouse was cut into it, the
// bow of rock that road goes through, and the pillars and the gate of rock that stand in the sea. All of it grown out of a few sums: nothing of it is a copy of a real place.
import * as THREE from 'three';
import { CLIFF } from './coast-houses.js';
import { STACKS } from './coast.js';
import { TAU, clamp, dice, ease, lerp } from './lay.js';

const BED = 2.3;   // metres: how thick a layer of the rock is
const bump = (v, w) => { const t = Math.min(1, Math.abs(v) / w); return 1 - t * t * (3 - 2 * t); }, hash = (k) => { const v = Math.sin(k * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
/** some layers are harder than others and stand out. q: which layer, and how far up in it */
const ledge = (q, k = Math.floor(q), l = q - k) => 0.95 * ((hash(k) - 0.35) * ease(0, 0.14, l) + (hash(k - 1) - 0.35) * (1 - ease(0, 0.14, l)));

/** how a wall of rock is made, a metres along it and y metres up: which layer that is, and how far it stands out: noses and the clefts between them, the layers; sea: a notch where the waves eat */
const stone = ({ n }, sea) => ({
  layer: (a, y) => (y + 0.045 * a) / BED + 0.75 * n(a / 19, 6.3),
  out(a, y, q) { const big = 2.3 * n(a / 16, 3.1 + y / 70) + 1.1 * n(a / 6.3, 9.4 + y / 31), cleft = -2.1 * bump(n(a / 8.1 + 0.22 * n(y / 7, a / 23), 5.7), 0.085) - 0.9 * bump(n(a / 3.3, 2.2 + y / 37), 0.07), notch = sea ? -0.7 * ease(2.8, 1.2, y) * ease(-1.6, 0.3, y) : 0; return big * 1.5 + cleft + ledge(q) + notch + 0.34 * n(a / 1.9, y / 1.4); },
});

/** how far it is along the skin itself, round the noses and into the clefts, so that no pattern on it is drawn out: [metres along the rows, metres up the columns], evened out between neighbours.
 *  i0, i1: between these two columns the length stays what it is on the line (the next piece goes on from there); loop: the pattern runs there and back again, so that its two ends meet */
function measure(rows, i0, i1, loop) {
  const m = rows.length, c = rows[0].length, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), A = new Float32Array(m * c), B = new Float32Array(m * c), out = new Float32Array(m * c * 2); for (let j = 0; j < m; j++) for (let i = 1; i < c; i++) A[j * c + i] = A[j * c + i - 1] + far(rows[j][i], rows[j][i - 1]); for (let i = 0; i < c; i++) for (let j = 1; j < m; j++) B[j * c + i] = B[(j - 1) * c + i] + far(rows[j][i], rows[j - 1][i]);
  for (let j = 0; j < m; j++) {
    let whole = 0, n = 0; const from = Math.max(0, j - 2), to = Math.min(m - 1, j + 2), part = (i) => { let s = 0; for (let k = from; k <= to; k++) s += (A[k * c + i] - A[k * c + i0]) / (A[k * c + i1] - A[k * c + i0] || 1); return s / (to - from + 1); }; for (let k = from; k <= to; k++) { whole += A[k * c + i1] - A[k * c + i0]; n++; } whole /= n;
    for (let i = 0; i < c; i++) { const t = part(i), p = rows[j], w = loop ? 2 : Math.max(0, Math.min(2, i - i0, i1 - i)); let v = 0; for (let k = -w; k <= w; k++) v += B[j * c + (loop ? (i + k + c - 1) % (c - 1) : i + k)]; out[(j * c + i) * 2] = loop ? (p[0][3] || 0) + whole * Math.abs(t - 0.5) : lerp(p[i0][3], p[i1][3], t); out[(j * c + i) * 2 + 1] = v / (2 * w + 1); }
  }
  return out;
}

/** a skin over rows of places ([x, y, z, metres along, which layer, how far it stands out 0..1]). pad: so many columns at both ends only help with the light; loop: the last column is the first one */
function skin(rows, { flip = false, pad = 0, loop = false } = {}) {
  const m = rows.length, c = rows[0].length, N = m * c, M = measure(rows, pad, c - 1 - pad, loop), P = new Float32Array(N * 3), C = new Float32Array(N * 3), K = new Float32Array(N * 4), I = [], J = []; rows.forEach((r, j) => r.forEach((p, i) => { const k = j * c + i; P[k * 3] = p[0]; P[k * 3 + 1] = p[1]; P[k * 3 + 2] = p[2]; C[k * 3] = p[5] ?? 0.5; C[k * 3 + 1] = M[k * 2 + 1] / 64; K[k * 4] = CLIFF; K[k * 4 + 2] = M[k * 2]; K[k * 4 + 3] = p[4] || 0; }));
  for (let j = 0; j + 1 < m; j++) for (let i = 0; i + 1 < c; i++) { const a = j * c + i, b = a + 1, d = a + c, e = d + 1, f = flip ? [a, d, b, b, d, e] : [a, b, d, b, e, d]; I.push(...f); if (i >= pad && i + 1 < c - pad) J.push(...f); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); g.setAttribute('aC', new THREE.BufferAttribute(C, 3)); g.setAttribute('aK', new THREE.BufferAttribute(K, 4)); g.setIndex(J);
  if (loop) { const n = g.attributes.normal; for (let j = 0; j < m; j++) { const a = j * c, b = a + c - 1, v = [n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)], l = Math.hypot(...v) || 1; n.setXYZ(a, v[0] / l, v[1] / l, v[2] / l); n.setXYZ(b, v[0] / l, v[1] / l, v[2] / l); } } g.computeBoundingSphere(); return g;
}

/** walls along a line. line: every 4 m { x, z, foot (how low they begin), nx, nz (the way into the land) }; lim: how far they may come forward of the line (metres into the land) */
function walls({ G, Y, line, closed = false, sea = true, far, lite, D, a0, lim = -7 }) {
  const H = G.H, S = stone(D, sea), N = line.length, at = (i) => line[closed ? ((i % N) + N) % N : clamp(i, 0, N - 1)], PIECE = 15, prof = new Float32Array(36); let made = 0, faces = 0;
  for (let i0 = 0; i0 < N - (closed ? 0 : 1); i0 += PIECE) {
    const mid = at(i0 + 7), d = sea ? G.offRoad(mid.x, mid.z) : 0; if (d > far) continue;
    for (const fine of lite ? [false] : [true, false]) {
      const dx = fine ? 1.5 : 3, dy = fine ? 1.0 : 2.3, cols = Math.round(PIECE * 4 / dx), C = []; let top = -9;
      for (let c = -1; c <= cols + 1; c++) {
        const t = i0 + c / cols * PIECE, i = Math.floor(t), f = t - i, a = at(i), b = at(i + 1), x = lerp(a.x, b.x, f), z = lerp(a.z, b.z, f), y0 = lerp(a.foot, b.foot, f); let nx = lerp(a.nx, b.nx, f), nz = lerp(a.nz, b.nz, f); const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
        // the land behind, step by step, and only its first wall: where it is flat again a road may run, or grass grow
        prof[0] = y0; for (let k = 1; k < 36; k++) prof[k] = Math.max(prof[k - 1], H(x + nx * k, z + nz * k)); let best = y0, k0 = 0; for (let k = 1; k < 32; k++) { const rise = prof[k] - prof[Math.max(0, k - 2)]; if (rise > 1.5) { best = prof[k]; k0 = k; } else if (k0 && prof[k + 3] - prof[k] < 1.5) break; }
        C.push({ x, z, nx, nz, y0, best, k0, prof: prof.slice(), a: a0 + t * 4 }); top = Math.max(top, best - Math.max(y0, 0));
      }
      if (top < 3.6) continue; const rows = Math.max(3, Math.round((top + 2.4) / dy)), R = Array.from({ length: rows + 3 }, () => []);
      for (const q of C) {
        const low = ease(2.0, 4.2, q.best - Math.max(q.y0, 0)), tall = Math.max(q.best, q.y0 + 2.6); let k = 0; for (let r = 0; r <= rows; r++) {
          const t = r / rows, y = lerp(q.y0, tall, t); while (k < 33 && q.prof[k + 1] < y) k++; const s = q.prof[k + 1] - q.prof[k], back = k + (s > 1e-3 ? clamp((y - q.prof[k]) / s, 0, 1) : 0), L = S.layer(q.a, y), rel = S.out(q.a, y, L), o = Math.max(1.15 + (sea ? 0.9 * ease(4.5, 1.5, y) : 0), 2.1 + rel + 0.6 * ease(0.72, 1.0, t)) * low - 1.6 * (1 - low), w = Math.max(lim, back - o); R[r].push([q.x + q.nx * w, y + (r === rows ? 0.4 * D.n(q.a / 2.3, 4.4) : 0), q.z + q.nz * w, q.a, L, clamp(0.55 + rel / 5.2, 0, 1)]);
        }
        const e = Math.max(q.k0, 1); for (const [j, d_, up] of [[1, 1.0, (0.34 + 0.30 * D.n(q.a / 2.9, 8.1)) * low - 0.5 * (1 - low)], [2, 3.8, -0.7]]) { const x = q.x + q.nx * (e + d_), z = q.z + q.nz * (e + d_), y = H(x, z) + up; R[rows + j].push([x, y, z, q.a, S.layer(q.a, y), 0.8]); }
      }
      const a = C[1], b = C[2], out = -(a.nx * -(b.z - a.z) + a.nz * (b.x - a.x)), g = skin(R, { flip: out > 0, pad: 1 }); faces += g.index.count / 3; Y.put(g, { near: lite ? 2600 : fine ? 260 : 2600, from: lite || fine ? -1e9 : 260, shadow: fine || lite, name: 'cliffs' }); made++;
    }
  }
  return [made, faces];
}

/** a bow of rock. o: metres to the left of the line it stands across, y: metres above its foot, a: along the line. half, high: the opening; thick: of the rock; left, right: how far down its two feet go */
function bow({ D, half, high, thick, long, left, right, spread = 0, spring = 0.35, lite }) {
  const { n } = D, hs = high * spring, ry = high - hs, arc = Math.PI * (half + ry) / 2, L = left + hs, R = right + hs, all = L + arc + R, nt = Math.round(all / (lite ? 2.2 : 0.85)), np = lite ? 14 : 30, rows = [], pow = (v, e) => Math.sign(v) * Math.abs(v) ** e;
  for (let j = 0; j <= nt; j++) {
    const s = j / nt * all; let o, y, no, ny, foot = 0; if (s < L) { o = half; y = s - left; no = 1; ny = 0; foot = clamp((hs - y) / L, 0, 1); o += spread * foot * foot; } else if (s > L + arc) { const q = s - L - arc; o = -half; y = hs - q; no = -1; ny = 0; foot = clamp(q / R, 0, 1); o -= spread * foot * foot; } else { const a = (s - L) / arc * Math.PI; o = half * Math.cos(a); y = hs + ry * Math.sin(a); const gx = Math.cos(a) / half, gy = Math.sin(a) / ry, g = Math.hypot(gx, gy); no = gx / g; ny = gy / g; }
    const T = thick * (1 + 0.75 * foot + 0.34 * n(s / 9, 3.3)), W = long * (1 + 0.45 * foot + 0.34 * n(s / 8, 7.9)), row = [];
    for (let i = 0; i <= np; i++) {
      const f = (i % np) / np * TAU, cx = pow(Math.cos(f), 0.72), cz = pow(Math.sin(f), 0.72), r = T / 2 * (1 - cx), a = W * cz, outer = (1 - cx) / 2, px = o + no * r, py = y + ny * r, q = (py + 60) / BED + 0.7 * n(px / 15 + 2, a / 15);
      const nose = 1.9 * n(px / 5.6 + py / 8.1, a / 5.1 + py / 10.3) + 0.55 * n(px / 1.9 + py / 2.3, a / 1.8 - py / 2.9), cleft = bump(n(px / 6.7 + 3.1, py / 11.3 + a / 15), 0.06), d = (nose + 0.75 * ledge(q) - 1.3 * cleft) * (0.22 + 0.78 * outer) + 0.15; row.push([px + no * -cx * d, py + ny * -cx * d * 0.8, a + cz * d * 1.3, i / np * 2.6 * (T + 2 * W) * 0.5 + px * 0.9, q, clamp(0.58 + (nose - 1.3 * cleft) / 4.4, 0, 1)]);
    }
    rows.push(row);
  }
  return rows;
}

/** a pillar of rock that stands in the water. Its foot is 6 m down */
function stack({ D, r, h, lean = 0, lite }) {
  const { n } = D, S = stone(D, true), na = lite ? 14 : 30, dy = lite ? 2.3 : 0.9, ny = Math.round((h + 6) / dy), rows = []; for (let j = 0; j <= ny + 3; j++) {
    const t = Math.min(1, j / ny), y = j <= ny ? -6 + (h + 6) * t : h + [0.5, 0.9, 1.0][j - ny - 1], k = j <= ny ? 1 : [0.80, 0.45, 0.02][j - ny - 1], w = r * (1.16 - 0.34 * t + 0.13 * Math.sin(t * 5 + r)) * k;
    rows.push(Array.from({ length: na + 1 }, (_, i) => { const u = (i % na) / na * TAU, a = u * r * 0.9 + h * 7, L = S.layer(h * 7, y), rel = S.out(a, y, L), q = w * (1 + 0.42 * n(Math.sin(u) * 1.5 + r, Math.cos(u) * 1.5 + h)) + rel * 0.55 * k; return [q * Math.sin(u) + lean * t * t * h, y + (j === ny ? 0.6 * n(Math.sin(u) * 2 + 7, Math.cos(u) * 2) : 0), q * Math.cos(u), i / na * TAU * r + h * 7, L, clamp(0.55 + rel / 5.2, 0, 1)]; })); } return rows;
}

const place = (rows, at) => { const c = Math.cos(at.yaw), s = Math.sin(at.yaw); return rows.map((r) => r.map(([o, y, a, ...more]) => [at.x + s * a + c * o, at.y + y, at.z + c * a - s * o, ...more])); };   // (yaw: which way the line runs; o: to its left)

export async function createRocks({ G, cfg, Y, rest = async () => {} }) {
  const lite = !!cfg.lite || cfg.tier === 'low', { S, way, coast: C, H, WIDE } = G, t0 = performance.now(); let pieces = 0, faces = 0; const add = ([a, b]) => { pieces += a; faces += b; };
  // ---- where the land ends above the sea: which way is inland, smoothed over some metres
  const shore = (L, closed) => { const N = L.length, at = (i) => L[closed ? ((i % N) + N) % N : clamp(i, 0, N - 1)], dry = (x, z) => H(x, z) > 0.2; return L.map((p, i) => { const a = at(i - 3), b = at(i + 3), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l; let s = 0; for (const d of [5, 9, 14]) s += (dry(p[0] + nx * d, p[1] + nz * d) ? 1 : 0) - (dry(p[0] - nx * d, p[1] - nz * d) ? 1 : 0); return { x: p[0], z: p[1], foot: -2.4, nx: s >= 0 ? nx : -nx, nz: s >= 0 ? nz : -nz }; }); };
  add(walls({ G, Y, line: shore(C.main, false), far: 400, lite, D: dice(4401), a0: 0 })); await rest(); add(walls({ G, Y, line: shore(C.rock, true), closed: true, far: 300, lite, D: dice(4402), a0: 9000 })); await rest();
  // ---- the wall on the other side of the road down, which was cut into the rock
  { const L = []; for (let s = S.down - 30; s < S.mouth + 20; s += 4) { const p = way.at(s, -(WIDE / 2 + 2.0)), r = way.at(s, -(WIDE / 2 + 12)), l = Math.hypot(r.x - p.x, r.z - p.z); L.push({ x: p.x, z: p.z, foot: Math.min(way.at(s, 0).y, H(p.x, p.z), H((p.x * 4 + r.x) / 5, (p.z * 4 + r.z) / 5)) - 1.0, nx: (r.x - p.x) / l, nz: (r.z - p.z) / l }); } add(walls({ G, Y, line: L, sea: false, far: 1e9, lite, D: dice(4403), a0: 20000, lim: -0.5 })); } await rest();
  const put = (rows, near, from, flip = true) => { const g = skin(rows, { flip, loop: true }); faces += g.index.count / 3; Y.put(g, { near, from, name: 'rock' }); }, both = (make, at, close, far) => { for (const simple of lite ? [true] : [false, true]) put(place(make(simple), at), simple ? far : close, simple && !lite ? close : -1e9); };
  const A = way.at(S.arch, 0), arch = { x: A.x, y: A.y, z: A.z, yaw: A.yaw, half: 5.6, high: 8.4 }; both((simple) => bow({ D: dice(4410), half: arch.half, high: arch.high, thick: 5.6, long: 6.0, left: A.y + 4, right: 5, spread: 6.5, lite: simple }), arch, 420, 2600);   // (its outer foot stands in the sea)
  // ---- out in the water: a gate that the waves have made, and the pillars that are left of older ones
  STACKS.forEach(([x, z, r, h, lean], i) => { if (h && !(H(x, z) > 0.2 || G.offRoad(x, z) < r + 9)) both((simple) => stack({ D: dice(4420 + i), r, h, lean, lite: simple }), { x, y: 0, z, yaw: i * 1.7 }, 380, 3000); });
  both((simple) => bow({ D: dice(4431), half: 9.5, high: 17, thick: 7.5, long: 6.5, left: 7, right: 7, spread: 2, spring: 0.45, lite: simple }), { x: -1118, y: 0, z: 786, yaw: 0.9 }, 420, 3000);
  console.info(`rocks: ${pieces} pieces of cliff, ${Math.round(faces / 1000)} thousand faces, ${(performance.now() - t0).toFixed(0)} ms`);
  // the camera stays under the bow as long as it is near it, and may be further off the further away it is
  const sn = Math.sin(arch.yaw), cs = Math.cos(arch.yaw), hall = (p, at) => {
    const rx = at.x - arch.x, rz = at.z - arch.z; if (rx * rx + rz * rz > 2500) return; const dx = p.x - arch.x, dz = p.z - arch.z, a = sn * dx + cs * dz, o = cs * dx - sn * dz, out = Math.max(0, Math.abs(a) - 8); if (out > 26 || Math.abs(o) > 50) return;
    const side = arch.half - 1.3 + out * 1.1, top = arch.y + arch.high - 1.7 + out * 1.1, no = clamp(o, -side, side); p.x += cs * (no - o); p.z -= sn * (no - o); if (p.y > top) p.y = top; };
  return { arch, hall };
}
