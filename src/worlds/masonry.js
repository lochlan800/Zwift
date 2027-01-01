// Pieces that houses of the south are made of: a wall with a hole for a window or a door, frames and shutters, flowers on a sill, a climbing plant, a roof of round tiles,
// a chimney, an arch of stone; and lights and flags on a line. The villages of several worlds are built from them.
import { PLANT, GLAZE, IRON } from '../world/kit.js';
import { PAINT, WOOD, CLOTH, SLATE, TILE, GLOW, STONE, PAPER, LIME, SLAT, sheet } from './things.js';

const TAU = Math.PI * 2;
export const PALE = [0.56, 0.485, 0.365], CUT = [0.66, 0.585, 0.455], TERRA = [0.50, 0.235, 0.120], DARK = [0.055, 0.045, 0.040], OAK = [0.25, 0.155, 0.085], WARM = [1.0, 0.60, 0.24], GREEN = [0.055, 0.088, 0.024];

export const dice = (q) => () => ((q = (q * 16807) % 2147483647) / 2147483647);

// ---- walls. In here x runs along the wall, y up, and its outside looks towards +z
export const plate = (K, x0, x1, y0, y1, col, kind, z = 0, o = 0) => K.face([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], col, kind, { uv: [x0 + o, y1, x1 + o, y0] });
/** a piece of wall with a hole from a to b and c to d, `deep` into it; round: its top is an arch */
export function hole(K, [x0, x1, y0, y1], [a, b, c, d], deep, col, kind, o = 0, round = false) {
  plate(K, x0, a, y0, y1, col, kind, 0, o); plate(K, b, x1, y0, y1, col, kind, 0, o); if (c > y0 + 0.01) plate(K, a, b, y0, c, col, kind, 0, o); if (d < y1 - 0.01) plate(K, a, b, d, y1, col, kind, 0, o);
  const e = -deep, side = (p, q, r, s, l, h) => K.face(p, q, r, s, [col[0] * 0.92, col[1] * 0.92, col[2] * 0.92], kind, { uv: [0, h, l, 0] }); side([a, c, 0], [a, c, e], [a, d, e], [a, d, 0], deep, d - c); side([b, c, e], [b, c, 0], [b, d, 0], [b, d, e], deep, d - c); side([a, d, e], [b, d, e], [b, d, 0], [a, d, 0], b - a, deep); side([a, c, 0], [b, c, 0], [b, c, e], [a, c, e], b - a, deep);
  if (round) { const r = (b - a) / 2, m = (a + b) / 2, N = 5; for (const s of [-1, 1]) for (let i = 0; i < N; i++) { const p = i / N * Math.PI / 2, q = (i + 1) / N * Math.PI / 2, x = (t) => m + s * r * Math.cos(t), y = (t) => d - r + r * Math.sin(t); K.face([x(p), y(p), 0.004], [m + s * r, i === 0 ? y(p) : d, 0.004], [m + s * r, d, 0.004], [x(q), y(q), 0.004], col, kind, { uv: [0, r, r, 0] }); if (i) K.face([x(p), y(p), 0.004], [m + s * r, d, 0.004], [x(q), y(q), 0.004], [x(q), y(q), 0.004], col, kind, { uv: [0, r, r, 0] }); } }
}
export const lit = (r) => [1.0, 0.56 + 0.10 * r, 0.20 + 0.10 * r];
/** a window with its frame; on: somebody is at home */
export function pane(K, a, b, c, d, z, on, r, wood = [0.60, 0.56, 0.48]) { if (on) plate(K, a, b, c, d, lit(r), PAPER, z); else plate(K, a, b, c, d, [0.045, 0.055, 0.070], GLAZE, z); const t = 0.045, m = (a + b) / 2; plate(K, m - t, m + t, c, d, wood, PAINT, z + 0.03); for (const y of [c + t, c + (d - c) * 0.36, c + (d - c) * 0.68, d - t]) plate(K, a, b, y - t * 0.7, y + t * 0.7, wood, PAINT, z + 0.032); for (const x of [a + t, b - t]) plate(K, x - t, x + t, c, d, wood, PAINT, z + 0.03); }
export const shutters = (K, a, b, c, d, col, w = (b - a) / 2) => { for (const s of [-1, 1]) { const x = s < 0 ? a - w / 2 - 0.02 : b + w / 2 + 0.02; K.box(w, d - c + 0.04, 0.045, x, (c + d) / 2, 0.045, [col[0] * 0.8, col[1] * 0.8, col[2] * 0.8], PAINT); for (const [p, q] of [[c + 0.06, c + (d - c) * 0.48], [c + (d - c) * 0.54, d - 0.06]]) plate(K, x - w / 2 + 0.05, x + w / 2 - 0.05, p, q, col, SLAT, 0.072); } };
/** geraniums on a window sill, or a pot with a small bush */
export function flowers(K, x, y, z, w, r, col) { K.box(w, 0.16, 0.20, x, y, z, [0.40, 0.17, 0.085], PAINT); const n = Math.round(w / 0.16); for (let i = 0; i < n; i++) { const q = x + (i + 0.5 - n / 2) * 0.16; K.ball(0.12, q, y + 0.16 + 0.03 * (i % 2), z + 0.02, GREEN, PLANT, 5, 3); for (let k = 0; k < 3; k++) K.ball(0.048, q + (r() - 0.5) * 0.17, y + 0.21 + 0.09 * r(), z + 0.05 + 0.10 * r(), [col[0] * (0.7 + 0.5 * r()), col[1], col[2]], PAINT, 4, 3); } }
/** flowers that climb up a wall */
export function creeper(K, x, y0, y1, w, r, col) { for (let i = 0; i < 150; i++) { const t = Math.pow(r(), 0.7), q = x + (r() - 0.5) * w * (0.45 + 0.9 * t), y = y0 + (y1 - y0) * t, s = 0.10 + 0.12 * r(), a = r() * TAU, z = 0.07 + 0.16 * r(), c = Math.cos(a) * s, d = Math.sin(a) * s, leaf = r() < 0.34, v = 0.7 + 0.5 * r(); K.face([q - c, y - d, z], [q + d, y - c, z + 0.07], [q + c, y + d, z], [q - d, y + c, z + 0.07], leaf ? GREEN.map((k) => k * v * 1.2) : col.map((k) => k * v), PLANT); } for (const s of [-1, 1]) K.pipe([[x + s * 0.1, 0, 0.06], [x - s * 0.15, y0 * 0.5 + 0.4, 0.07], [x + s * w * 0.3, (y0 + y1) / 2, 0.07]], 0.03, OAK, WOOD, 5, 8); }

/** a roof of round tiles: two flat slopes that reach out over the walls, rows of tiles under its edge, a ridge (along x). gable: what its ends are made of */
export function tiles(K, { w, d, y, h, out = 0.40, end = 0.16, col = TERRA, kind = TILE, gable = null, thick = 0.10 }) {
  const L = Math.hypot(d / 2, h), ux = d / 2 / L, uy = h / L, lo = [y - uy * out, d / 2 + ux * out], S = L + out, W = w / 2 + end; for (const s of [1, -1]) {
    const A = [-s * W, lo[0] + thick, s * lo[1]], B = [s * W, lo[0] + thick, s * lo[1]], C = [s * W, y + h + thick, 0], D = [-s * W, y + h + thick, 0], dn = (p) => [p[0], p[1] - thick, p[2]]; K.face(A, B, C, D, col, kind, { uv: [0, 0, 2 * W, S] }); K.face(dn(B), dn(A), dn(D), dn(C), [0.22, 0.155, 0.10], WOOD, { uv: [0, 0, 2 * W, S] });
    K.face(dn(A), dn(B), B, A, [col[0] * 0.62, col[1] * 0.62, col[2] * 0.62], PAINT); K.face(dn(B), dn(C), C, B, [col[0] * 0.8, col[1] * 0.8, col[2] * 0.8], PAINT); K.face(dn(D), dn(A), A, D, [col[0] * 0.8, col[1] * 0.8, col[2] * 0.8], PAINT);
    K.box(w, 0.13, 0.20, 0, y - 0.10, s * (d / 2 + 0.09), [col[0] * 0.86, col[1] * 0.9, col[2]], TILE); K.box(w, 0.12, 0.12, 0, y - 0.22, s * (d / 2 + 0.05), [col[0] * 0.86, col[1] * 0.9, col[2]], TILE);
    if (gable) { const x = s * w / 2; K.face([x, y, s * d / 2], [x, y, -s * d / 2], [x, y + h, 0], [x, y + h, 0], gable[0], gable[1], { uv: [0, h, d, 0] }); }
  }
  K.rod([-W, y + h + thick + 0.02, 0], [W, y + h + thick + 0.02, 0], 0.11, [col[0] * 0.9, col[1] * 0.9, col[2] * 0.9], SLATE, 7, { caps: true }); return K;
}
export const chimney = (K, x, y, z, h) => { K.box(0.62, h, 0.50, x, y + h / 2, z, PALE, LIME); K.box(0.76, 0.10, 0.64, x, y + h, z, CUT, STONE); for (const q of [-0.15, 0.15]) K.cyl(0.11, 0.10, 0.28, x + q, y + h + 0.05, z, TERRA, PAINT, 7); };

/** a wall with a round arch in it: span wide, its feet `spring` high; w and h of the whole, `deep` along z */
export function archway(K, { span, spring, w, h, deep, col = PALE, kind = LIME, ringed = true, n = 12 }) {
  const r = span / 2, P = []; for (let i = 0; i <= n; i++) { const a = Math.PI * i / n; P.push([-Math.cos(a) * r, spring + Math.sin(a) * r]); }
  for (const s of [1, -1]) K.at(0, 0, s * deep / 2, s > 0 ? 0 : Math.PI, () => { plate(K, -w / 2, -r, 0, h, col, kind); plate(K, r, w / 2, 0, h, col, kind); for (let i = 0; i < n; i++) { const [a, b] = P[i], [c, d] = P[i + 1]; K.face([a, b, 0], [c, d, 0], [c, h, 0], [a, h, 0], col, kind, { uv: [a, h, c, (b + d) / 2] }); } if (ringed) for (let i = 0; i < n + 3; i++) { const a = Math.PI * (i + 0.05) / (n + 3), b = Math.PI * (i + 0.95) / (n + 3), q = (t, k) => [-Math.cos(t) * k, spring + Math.sin(t) * k, 0.05], c = CUT.map((v) => v * (0.88 + 0.24 * ((i * 0.618) % 1))); K.face(q(b, r), q(a, r), q(a, r + 0.55), q(b, r + 0.55), c, STONE); } });
  sheet(K, [[[-r, 0, -deep / 2], ...P.map(([x, y]) => [x, y, -deep / 2]), [r, 0, -deep / 2]], [[-r, 0, deep / 2], ...P.map(([x, y]) => [x, y, deep / 2]), [r, 0, deep / 2]]], [col[0] * 0.9, col[1] * 0.9, col[2] * 0.9], kind, (i, j) => [j * deep, i * 1.1]); for (const s of [-1, 1]) K.at(s * w / 2, 0, 0, s * Math.PI / 2, () => plate(K, -deep / 2, deep / 2, 0, h, col, kind)); return K;
}
/** small warm lights on a line between two points, and cloth flags on another */
export const hang = (a, b, t, sag) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
export function lights(K, a, b, n, sag = 0.5) { const P = []; for (let i = 0; i <= 12; i++) P.push(hang(a, b, i / 12, sag)); K.pipe(P, 0.011, DARK, IRON, 3, 14); for (let i = 0; i < n; i++) { const p = hang(a, b, (i + 0.5) / n, sag); K.ball(0.058, p[0], p[1] - 0.09, p[2], [1.0, 0.60, 0.25], GLOW, 6, 4); } }
export function flags(K, a, b, n, sag, cols) { const P = []; for (let i = 0; i <= 10; i++) P.push(hang(a, b, i / 10, sag)); K.pipe(P, 0.008, [0.5, 0.46, 0.4], CLOTH, 3, 12); for (let i = 0; i < n; i++) { const p = hang(a, b, (i + 0.14) / n, sag), q = hang(a, b, (i + 0.86) / n, sag), m = hang(a, b, (i + 0.5) / n, sag); K.face(p, [m[0], m[1] - 0.44, m[2]], [m[0], m[1] - 0.44, m[2]], q, cols[i % cols.length], CLOTH); } }
