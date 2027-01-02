// Rock: walls of limestone in layers along any line where the land drops away, a bow of it, a pillar; and what it looks like. Grown out of a few sums: nothing of it is a copy of
// a real place. (level 3: rocks.js, level 2: gorge.js)
import * as THREE from 'three';
import { COLS, HALF, RES, TAU, X, clamp, dice, ease, lerp } from './lay.js';

/** the kind of material it is (things.js) */
export const CLIFF = 24;
/** the small shapes of the rock that no triangle has bend the light. kQ: where on the wall, in metres; kT: how much of it is to be seen from here */
export const ROCK = /* glsl */`
vec2 kQ = vec2(0.0); float kT = 0.0; float rockUp(vec2 p) { return 0.66 * texture2D(uNoise, p / vec2(17.0, 11.0) + 0.37).g + 0.24 * texture2D(uNoise, p / 3.7 + 0.11).g + 0.05 * texture2D(uNoise, p / 3.7 + 0.11).b; }`, ROUGH = /* glsl */`$
      if (kK == ${CLIFF}.0 && kT > 0.01) { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float b0 = rockUp(kQ), bx = rockUp(kQ + dFdx(kQ)) - b0, by = rockUp(kQ + dFdy(kQ)) - b0, det = dot(sx, r1); normal = normalize(abs(det) * normal - kT * sign(det) * (bx * r1 + by * r2)); }`;
export const CLIFF_PAINT = /* glsl */`        else if (kK == ${CLIFF}.0) {   // limestone. kG: metres along the skin of the rock, which layer of it (a whole number: where one begins); kC: how far this place stands out (r, 0 in a cleft, 1 on a nose), metres up the skin / 64 (g)
          float h = kG.x, q = kG.y, k = floor(q), l = q - k, hard = fract(sin(k * 12.9898 + 4.1) * 43758.5453), up = normalize(vNormal * mat3(viewMatrix)).y * (gl_FrontFacing ? 1.0 : -1.0), top = smoothstep(0.55, 0.80, up), px = max(length(dFdx(w)), length(dFdy(w))); vec2 p = vec2(h, kC.g * 64.0); kQ = p; kT = (1.0 - top) * (1.0 - smoothstep(0.03, 0.26, px));
          vec4 a1 = mix(texture2D(uNoise, p / vec2(61.0, 47.0)), texture2D(uNoise, w.xz / 53.0), top), a2 = mix(texture2D(uNoise, p / vec2(17.0, 11.0) + 0.37), texture2D(uNoise, w.xz / 13.0), top), a3 = mix(texture2D(uNoise, p / 3.7 + 0.11), texture2D(uNoise, w.xz / 3.1), top), run = texture2D(uNoise, vec2(h / 43.0, w.y / 330.0));
          al = mix(vec3(0.235, 0.205, 0.160), vec3(0.415, 0.372, 0.298), 0.34 * hard + 0.40 * a1.g + 0.36 * a2.g);
          al = mix(al, vec3(0.360, 0.232, 0.116), smoothstep(0.50, 0.78, 0.62 * a1.r + 0.50 * run.g) * 0.55); al = mix(al, vec3(0.132, 0.126, 0.120), smoothstep(0.54, 0.78, 0.42 * run.b + 0.62 * run.r) * 0.50);   // rust, and dark where water runs down
          float lam = texture2D(uNoise, vec2(h / 90.0, q / 5.3)).b, gap = (1.0 - smoothstep(0.0, 0.05 + 0.14 * a2.g, l)) * smoothstep(0.44, 0.66, a2.b * 0.5 + a3.r * 0.5), c = h / 5.3 + 1.1 * (a1.g - 0.5), id = floor(c), f_ = abs(fract(c) - 0.5 - 0.34 * (fract(sin(id * 91.7) * 437.5) - 0.5) - 0.22 * (a2.g - 0.5) - 0.07 * (a3.g - 0.5)) * 5.3, crack = (1.0 - smoothstep(0.015, 0.075 + px, f_)) * smoothstep(0.50, 0.60, texture2D(uNoise, vec2(id * 0.137, w.y / 41.0)).g) * (1.0 - smoothstep(0.02, 0.13, px));
          al *= (0.84 + 0.30 * lam) * (1.0 - (0.46 * gap + 0.48 * crack) * (1.0 - top)) * (0.76 + 0.48 * a3.g) * mix(0.42, 1.14, smoothstep(0.05, 0.78, kC.r));
          float green = smoothstep(0.50, 0.86, up + 0.34 * (a2.g - 0.5)) * smoothstep(3.0, 6.0, w.y); al = mix(al, mix(vec3(0.245, 0.208, 0.108), vec3(0.092, 0.116, 0.040), a2.b) * (0.7 + 0.6 * a3.g), green * 0.90); float wet = smoothstep(1.25, 0.35, w.y + 1.1 * (a2.g - 0.5)); al = mix(al, al * 0.40 + vec3(0.010, 0.011, 0.004), wet * 0.9); kR = mix(0.94, 0.42, wet); por = 0.3; }
`;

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
export function skin(rows, { flip = false, pad = 0, loop = false } = {}) {
  const m = rows.length, c = rows[0].length, N = m * c, M = measure(rows, pad, c - 1 - pad, loop), P = new Float32Array(N * 3), C = new Float32Array(N * 3), K = new Float32Array(N * 4), I = [], J = []; rows.forEach((r, j) => r.forEach((p, i) => { const k = j * c + i; P[k * 3] = p[0]; P[k * 3 + 1] = p[1]; P[k * 3 + 2] = p[2]; C[k * 3] = p[5] ?? 0.5; C[k * 3 + 1] = M[k * 2 + 1] / 64; K[k * 4] = CLIFF; K[k * 4 + 2] = M[k * 2]; K[k * 4 + 3] = p[4] || 0; }));
  for (let j = 0; j + 1 < m; j++) for (let i = 0; i + 1 < c; i++) { const a = j * c + i, b = a + 1, d = a + c, e = d + 1, f = flip ? [a, d, b, b, d, e] : [a, b, d, b, e, d]; I.push(...f); if (i >= pad && i + 1 < c - pad) J.push(...f); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); g.setAttribute('aC', new THREE.BufferAttribute(C, 3)); g.setAttribute('aK', new THREE.BufferAttribute(K, 4)); g.setIndex(J);
  if (loop) { const n = g.attributes.normal; for (let j = 0; j < m; j++) { const a = j * c, b = a + c - 1, v = [n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)], l = Math.hypot(...v) || 1; n.setXYZ(a, v[0] / l, v[1] / l, v[2] / l); n.setXYZ(b, v[0] / l, v[1] / l, v[2] / l); } } g.computeBoundingSphere(); return g;
}

/** the lines along which numbers that belong to the points of the land (4 m apart) are `level`: v(k) is the number of point k. -> lists of [x, z, nx, nz] every `step` metres, n: where it goes up */
export function contour(v, level, { step = 4 } = {}) {
  const next = new Map(), P = new Map(), join = (a, b) => { for (const [p, q] of [[a, b], [b, a]]) { const l = next.get(p); if (l) l.push(q); else next.set(p, [q]); } }, cut = (id, k0, k1) => { if (P.has(id)) return id; const a = v(k0), b = v(k1), t = (level - a) / (b - a), i0 = k0 % COLS, j0 = (k0 / COLS) | 0, i1 = k1 % COLS, j1 = (k1 / COLS) | 0; P.set(id, [X(i0) + (X(i1) - X(i0)) * t, X(j0) + (X(j1) - X(j0)) * t]); return id; };
  for (let j = 0; j + 1 < COLS; j++) for (let i = 0; i + 1 < COLS; i++) {
    const k = j * COLS + i, K = [k, k + 1, k + COLS + 1, k + COLS], up = K.map((q) => v(q) > level), n = up[0] + up[1] + up[2] + up[3]; if (n === 0 || n === 4) continue; const E = []; if (up[0] !== up[1]) E.push(cut(k * 2, K[0], K[1])); if (up[1] !== up[2]) E.push(cut((k + 1) * 2 + 1, K[1], K[2])); if (up[2] !== up[3]) E.push(cut((k + COLS) * 2, K[3], K[2])); if (up[3] !== up[0]) E.push(cut(k * 2 + 1, K[0], K[3]));
    join(E[0], E[1]); if (E.length === 4) join(E[2], E[3]);
  }
  const at = (x, z) => { const i = clamp((x + HALF) / RES, 0, COLS - 1.001), j = clamp((z + HALF) / RES, 0, COLS - 1.001), a = i | 0, b = j | 0, k = b * COLS + a, f = i - a, g = j - b; return (v(k) * (1 - f) + v(k + 1) * f) * (1 - g) + (v(k + COLS) * (1 - f) + v(k + COLS + 1) * f) * g; };
  const out = [], seen = new Set(), walk = (from) => {
    const L = []; let p = from, was = -1; for (;;) { seen.add(p); L.push(P.get(p)); const q = next.get(p).find((e) => e !== was && !seen.has(e)); if (q === undefined) break; was = p; p = q; } if (L.length < 4) return; const s = [0]; for (let i = 1; i < L.length; i++) s.push(s[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]));
    const m = Math.round(s[s.length - 1] / step), R = []; let k = 0; for (let i = 0; i <= m; i++) { const d = s[s.length - 1] * i / m; while (k < L.length - 2 && s[k + 1] < d) k++; const t = (d - s[k]) / (s[k + 1] - s[k] || 1); R.push([lerp(L[k][0], L[k + 1][0], t), lerp(L[k][1], L[k + 1][1], t)]); }
    const S = R.map((_, i) => { let x = 0, z = 0, n = 0; for (let e = -2; e <= 2; e++) { const q = R[clamp(i + e, 0, m)]; x += q[0]; z += q[1]; n++; } return [x / n, z / n]; }), g = S.map(([x, z]) => { const a = at(x + 5, z) - at(x - 5, z), b = at(x, z + 5) - at(x, z - 5), l = Math.hypot(a, b) || 1; return [a / l, b / l]; });
    out.push(S.map(([x, z], i) => { let a = 0, b = 0; for (let e = -3; e <= 3; e++) { const q = g[clamp(i + e, 0, m)]; a += q[0]; b += q[1]; } const l = Math.hypot(a, b) || 1; return [x, z, a / l, b / l]; })); };
  for (const [p, l] of next) if (l.length === 1 && !seen.has(p)) walk(p); for (const p of next.keys()) if (!seen.has(p)) walk(p); return out;
}

/** walls along a line. line: every 4 m { x, z, foot (how low they begin), nx, nz (the way into the land) }; lim: how far they may come forward of the line (metres into the land); far: no wall further than
 *  that from the road; grain: metres across and up of one piece of its skin, near by and far away; close: how near one has to be for the first of them */
export function walls({ G, Y, line, closed = false, sea = true, far, lite, D, a0, lim = -7, grain = [[1.5, 1.0], [3, 2.3]], close = 260, twin = false }) {
  const H = G.H, S = stone(D, sea), N = line.length, at = (i) => line[closed ? ((i % N) + N) % N : clamp(i, 0, N - 1)], PIECE = 15, prof = new Float32Array(36); let made = 0, faces = 0;
  for (let i0 = 0; i0 < N - (closed ? 0 : 1); i0 += PIECE) {
    const mid = at(i0 + 7), d = G.offRoad(mid.x, mid.z); if (d > far) continue;
    for (const fine of lite ? [false] : [true, false]) {
      const [dx, dy] = grain[fine ? 0 : 1], cols = Math.round(PIECE * 4 / dx), C = []; let top = -9;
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
        const e = Math.max(q.k0, 1), free = clamp((G.offRoad(q.x + q.nx * e, q.z + q.nz * e) - (G.WIDE || 6.2) / 2 - 1.1) / 3.8, 0, 1); for (const [j, far_, lip] of [[1, 1.0, (0.34 + 0.30 * D.n(q.a / 2.9, 8.1)) * low - 0.5 * (1 - low)], [2, 3.8, -0.7]]) { const d_ = far_ * free, up = lerp(-0.6, lip, free);   // (where a road runs close to the edge the rock ends before it)
          const x = q.x + q.nx * (e + d_), z = q.z + q.nz * (e + d_), y = H(x, z) + up; R[rows + j].push([x, y, z, q.a, S.layer(q.a, y), 0.8]); }
      }
      const a = C[1], b = C[2], out = -(a.nx * -(b.z - a.z) + a.nz * (b.x - a.x)), g = skin(R, { flip: out > 0, pad: 1 }); faces += g.index.count / 3; Y.put(g, { near: lite ? 2600 : fine ? close : 2600, from: lite || fine ? -1e9 : close, shadow: fine || lite, name: 'cliffs', twin }); made++;
    }
  }
  return [made, faces];
}

/** a bow of rock. o: metres to the left of the line it stands across, y: metres above its foot, a: along the line. half, high: the opening; thick: of the rock; left, right: how far down its two feet go */
export function bow({ D, half, high, thick, long, left, right, spread = 0, spring = 0.35, lite }) {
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
export function stack({ D, r, h, lean = 0, lite }) {
  const { n } = D, S = stone(D, true), na = lite ? 14 : 30, dy = lite ? 2.3 : 0.9, ny = Math.round((h + 6) / dy), rows = []; for (let j = 0; j <= ny + 3; j++) {
    const t = Math.min(1, j / ny), y = j <= ny ? -6 + (h + 6) * t : h + [0.5, 0.9, 1.0][j - ny - 1], k = j <= ny ? 1 : [0.80, 0.45, 0.02][j - ny - 1], w = r * (1.16 - 0.34 * t + 0.13 * Math.sin(t * 5 + r)) * k;
    rows.push(Array.from({ length: na + 1 }, (_, i) => { const u = (i % na) / na * TAU, a = u * r * 0.9 + h * 7, L = S.layer(h * 7, y), rel = S.out(a, y, L), q = w * (1 + 0.42 * n(Math.sin(u) * 1.5 + r, Math.cos(u) * 1.5 + h)) + rel * 0.55 * k; return [q * Math.sin(u) + lean * t * t * h, y + (j === ny ? 0.6 * n(Math.sin(u) * 2 + 7, Math.cos(u) * 2) : 0), q * Math.cos(u), i / na * TAU * r + h * 7, L, clamp(0.55 + rel / 5.2, 0, 1)]; })); } return rows;
}

export const place = (rows, at) => { const c = Math.cos(at.yaw), s = Math.sin(at.yaw); return rows.map((r) => r.map(([o, y, a, ...more]) => [at.x + s * a + c * o, at.y + y, at.z + c * a - s * o, ...more])); };   // (yaw: which way the line runs; o: to its left)

