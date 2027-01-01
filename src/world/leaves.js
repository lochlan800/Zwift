import * as THREE from 'three';
import { mulberry32 } from './heightfield.js';
import { hdBlob } from '../render/hd.js';
import { sent, packs, openStack, openPicture } from '../render/diet.js';
import { cutPicture, packLevels, packWhole } from '../render/bc.js';

// =====================================================================================
// Leaves and bark for the trees, bushes and hedges.
//
// A "spray" is the end of a branch: a twig, its side twigs and a hundred or so leaves with the real outline of that kind of
// tree. The leaves are little 3D shapes (folded along the midrib, each tilted its own way), and the graphics card takes one
// picture of every spray when the game loads: one picture of colour and cover, one of which way each leaf faces. The tree
// cards wear those pictures, so near the path you see single leaves catching the light instead of a flat green stamp.
//
// The atlas is 4 x 4 cells:  0,1 oak  2,3 sycamore  4,5 ash  6,7 birch  8,9 beech  10,11 conifer  12,13 hawthorn
//                            14 hedge face, small leaves (repeats)  15 hedge face, broad leaves (repeats)
// =====================================================================================
export const LEAF_CELLS = 4;
export const CELL_OF = { oak: 0, sycamore: 2, ash: 4, birch: 6, beech: 8, conifer: 10, thorn: 12 };
const TAU = Math.PI * 2, clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// half width of a leaf (share of its length) along the midrib, t = 0 stalk .. 1 tip
export const OUTLINE = {
  oak: (t) => 0.31 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.8) * (0.70 + 0.30 * Math.cos(t * Math.PI * 8.6 + 0.5)) * (0.55 + 0.45 * Math.min(1, t * 2.2)),
  birch: (t) => 0.40 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.52)), 1.1) * (1 + 0.10 * Math.cos(t * Math.PI * 24)),
  beech: (t) => 0.31 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.80)), 0.9) * (1 + 0.05 * Math.cos(t * Math.PI * 14)),
  leaflet: (t) => 0.185 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.78)), 0.95) * (1 + 0.05 * Math.cos(t * Math.PI * 18)),
  lobe: (t) => 0.27 * Math.pow(Math.sin(Math.PI * Math.pow(t * 0.94 + 0.06, 0.62)), 1.1) * (1 + 0.16 * Math.cos(t * Math.PI * 9)),
  thorn: (t) => 0.36 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.95)), 0.8) * (0.72 + 0.28 * Math.cos(t * Math.PI * 6.4 + 2.6)),
  privet: (t) => 0.24 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.9)), 0.8),
};
const STEPS = { oak: 20, birch: 13, beech: 11, leaflet: 7, lobe: 9, thorn: 12, privet: 6 };

// albedo (linear) of the leaves and how they are set on the twigs. size: leaf length as a share of the spray
export const LOOK = {
  oak:      { col: [0.060, 0.100, 0.021], size: 0.118, n: 9, gap: 0.040, spread: 1.00, tilt: 0.60, tuft: 4, sub: 2 },
  sycamore: { col: [0.050, 0.094, 0.025], size: 0.118, n: 8, gap: 0.070, spread: 1.02, tilt: 0.48, tuft: 3, sub: 1 },
  ash:      { col: [0.062, 0.110, 0.028], size: 0.200, n: 7, gap: 0.120, spread: 0.95, tilt: 0.45, tuft: 2, sub: 0 },
  birch:    { col: [0.070, 0.116, 0.030], size: 0.062, n: 10, gap: 0.027, spread: 0.95, tilt: 0.75, tuft: 2, sub: 3 },
  beech:    { col: [0.054, 0.096, 0.021], size: 0.084, n: 9, gap: 0.035, spread: 0.92, tilt: 0.45, tuft: 2, sub: 2 },
  conifer:  { col: [0.034, 0.064, 0.027], size: 0.046, n: 10, gap: 0.0062, spread: 0.86, tilt: 0.5, tuft: 0, sub: 0 },
  thorn:    { col: [0.052, 0.092, 0.022], size: 0.060, n: 9, gap: 0.027, spread: 1.02, tilt: 0.78, tuft: 3, sub: 3 },
};

class Mesh {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; this.v = 0; }
  vert(p, n, u, c) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.u.push(u[0], u[1], u[2], u[3]); this.c.push(c[0], c[1], c[2]); return this.v++; }
  tri(a, b, c) { this.i.push(a, b, c); }
}

// one leaf: foot, angle in the picture, length, tilt towards / away, roll about the midrib, fold of the two halves
function leaf(M, kind, x, y, z, ang, L, pitch, roll, fold, col, curl = 0) {
  const N = STEPS[kind], w = OUTLINE[kind], ca = Math.cos(ang), sa = Math.sin(ang), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const f = [ca * cp, sa * cp, sp]; let s = [-sa, ca, 0], n = [f[1] * s[2] - f[2] * s[1], f[2] * s[0] - f[0] * s[2], f[0] * s[1] - f[1] * s[0]];
  { const c = Math.cos(roll), q = Math.sin(roll), s0 = s, n0 = n; s = s0.map((v, i) => v * c + n0[i] * q); n = n0.map((v, i) => v * c - s0[i] * q); }
  const cf = Math.cos(fold), sf = Math.sin(fold), wood = 0; let pl = 0, pm = 0, pr = 0;
  for (let i = 0; i <= N; i++) {
    const t = i / N, h = Math.max(0.004, w(t)) * L, d = -curl * L * t * t, b = [x + f[0] * L * t + n[0] * d, y + f[1] * L * t + n[1] * d, z + f[2] * L * t + n[2] * d];
    const nl = n.map((v, k) => v * cf + s[k] * sf), nr = n.map((v, k) => v * cf - s[k] * sf);
    const l = M.vert(b.map((v, k) => v + (s[k] * cf - n[k] * -sf) * h), nl, [t, 1, h / L, wood], col), m = M.vert(b, n, [t, 0, h / L, wood], col), r = M.vert(b.map((v, k) => v - (s[k] * cf + n[k] * -sf) * h), nr, [t, -1, h / L, wood], col);
    if (i) { M.tri(pl, pm, l); M.tri(l, pm, m); M.tri(pm, pr, m); M.tri(m, pr, r); }
    pl = l; pm = m; pr = r;
  }
}
function twig(M, pts, r0, r1, col) {
  let a = 0, b = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)], dx = q[0] - o[0], dy = q[1] - o[1], l = Math.hypot(dx, dy) || 1, r = r0 + (r1 - r0) * i / (pts.length - 1);
    const u = M.vert([p[0] - dy / l * r, p[1] + dx / l * r, p[2]], [-dy / l * 0.8, dx / l * 0.8, 0.6], [0, 1, 0.1, 1], col), v = M.vert([p[0] + dy / l * r, p[1] - dx / l * r, p[2]], [dy / l * 0.8, -dx / l * 0.8, 0.6], [0, -1, 0.1, 1], col);
    if (i) { M.tri(a, b, u); M.tri(u, b, v); } a = u; b = v;
  }
}

// a bunch of flowers instead of a leaf (the trees of a made-up world, worlds/dress.js): each has its petals round a darker heart, and looks its own way.
// flower: { n: flowers in a bunch, petals, cup: how far they close, notch: of the petals' tips, wide: of a petal, heart: its colour, leaf: now and then a young leaf of this colour, much: how often }
function flowers(M, x, y, z, ang, L, rnd, look) {
  const F = look.flower, j = (a) => (rnd() * 2 - 1) * a; if (F.leaf && rnd() < F.much) { const k = 0.8 + rnd() * 0.4; leaf(M, 'beech', x, y, z, ang, L * (F.long || 1.5), j(0.5), j(0.6), 0.2, F.leaf.map((v) => v * k), 0.1); return; }
  for (let q = 0; q < F.n; q++) {
    const a = ang + j(0.9), st = L * (0.35 + rnd() * 0.75), cx = x + Math.cos(a) * st, cy = y + Math.sin(a) * st, cz = z + j(0.045), R = L * 0.5 * (0.80 + rnd() * 0.36), k = 0.86 + rnd() * 0.20, w = rnd(), turn = rnd() * TAU;
    twig(M, [[x, y, z], [cx, cy, cz]], 0.0013, 0.0011, F.stalk || [0.070, 0.075, 0.030]);
    // the way it looks: mostly towards us, some seen from the side
    const ux = j(0.75), uy = j(0.75), uz = Math.sqrt(Math.max(0.12, 1 - ux * ux - uy * uy)), l = Math.hypot(ux, uy, uz), N = [ux / l, uy / l, uz / l]; let A = [1, 0, -N[0] / N[2]]; { const m = Math.hypot(...A); A = A.map((v) => v / m); } const B = [N[1] * A[2] - N[2] * A[1], N[2] * A[0] - N[0] * A[2], N[0] * A[1] - N[1] * A[0]];
    const at = (r, t, h) => { const c = Math.cos(t) * r, s = Math.sin(t) * r; return [cx + A[0] * c + B[0] * s + N[0] * h, cy + A[1] * c + B[1] * s + N[1] * h, cz + A[2] * c + B[2] * s + N[2] * h]; }, look3 = (t, tilt) => { const c = Math.cos(t) * tilt, s = Math.sin(t) * tilt, v = [N[0] - A[0] * c - B[0] * s, N[1] - A[1] * c - B[1] * s, N[2] - A[2] * c - B[2] * s], m = Math.hypot(...v); return v.map((e) => e / m); };
    const C = look.col, out = [C[0] * k, C[1] * k * (0.90 + 0.20 * w), C[2] * k * (0.94 + 0.12 * w)], inn = F.heart.map((v, i) => v * k * 0.75 + out[i] * 0.25), cup = F.cup * (0.6 + rnd() * 0.8), hi = R * cup;
    for (let p = 0; p < F.petals; p++) {
      const t = turn + (p + j(0.08)) * TAU / F.petals, W = F.wide * Math.PI / F.petals, n = look3(t, cup * 1.3), lift = (p % 2) * 0.0012, P = (r, o, c) => M.vert(at(R * r, t + o * W, hi * r * r + lift), n, [r, o * 0.9, 0.4, 0], c), mid = out.map((v, i) => v * 0.72 + inn[i] * 0.28);
      const a0 = P(0.10, 0, inn), b0 = P(0.48, -0.78, mid), b1 = P(0.48, 0.78, mid), c0 = P(0.86, -0.80, out), c1 = P(0.86, 0.80, out), d0 = P(1.0, -0.34, out), d1 = P(1.0, 0.34, out), e = P(1 - F.notch, 0, out); M.tri(a0, b0, b1); M.tri(b0, c0, e); M.tri(b0, e, b1); M.tri(b1, e, c1); M.tri(c0, d0, e); M.tri(e, d1, c1);
    }
    for (let p = 0; p < 6; p++) { const t = turn + p * TAU / 6 + 0.4, r0 = R * 0.07, r1 = R * (0.22 + rnd() * 0.16), c = p % 2 ? F.heart : [0.80, 0.62, 0.30], v = M.vert(at(r0, t - 0.5, hi * 0.2 + 0.004), N, [0.2, 0, 0.4, 0], F.heart), u = M.vert(at(r0, t + 0.5, hi * 0.2 + 0.004), N, [0.2, 0, 0.4, 0], F.heart), o = M.vert(at(r1, t, hi * 0.3 + 0.006), N, [0.2, 0, 0.4, 0], c); M.tri(v, u, o); }   // stamens
  }
}

// a leaf (or the many leaflets of an ash leaf, the lobes of a sycamore leaf) at the end of a short stalk
function organ(M, kind, x, y, z, ang, L, rnd, look, wrap) {
  if (look.flower && !wrap) return flowers(M, x, y, z, ang, L, rnd, look);
  const j = (a) => (rnd() * 2 - 1) * a, k = 0.72 + rnd() * 0.56, yl = rnd(), old = rnd() < 0.006;
  // each leaf its own green: some yellower and lighter (young), some bluer and darker
  const c0 = look.col, col = old ? [0.115, 0.095, 0.028] : [c0[0] * k * (0.86 + 0.42 * yl), c0[1] * k * (0.96 + 0.10 * yl), c0[2] * k * (1.18 - 0.36 * yl)];
  const st = L * 0.16, pitch = j(look.tilt), roll = j(look.tilt * 1.2), fold = 0.10 + rnd() * 0.30;
  const put = (dx, dy) => {
    const X = x + dx, Y = y + dy, bx = X + Math.cos(ang) * st, by = Y + Math.sin(ang) * st;
    twig(M, [[X, Y, z], [bx, by, z]], 0.0016, 0.0012, [0.07, 0.085, 0.025]);
    if (kind === 'sycamore') {
      const cr = 0.10 + 0.2 * roll; for (const [a, s, f] of [[0, 1, 0.12], [0.72, 0.88, 0.12], [-0.72, 0.88, 0.12], [1.42, 0.58, 0.10], [-1.42, 0.58, 0.10]]) leaf(M, 'lobe', bx, by, z + 0.002 * s, ang + a, L * s, pitch * Math.cos(a) + roll * Math.sin(a), f * roll, 0.10, col, cr);
    } else if (kind === 'ash') {
      const n = 4, e = [bx + Math.cos(ang) * L * 0.74, by + Math.sin(ang) * L * 0.74]; twig(M, [[bx, by, z], [e[0], e[1], z + pitch * L * 0.5]], 0.0022, 0.0012, [0.08, 0.10, 0.03]);
      for (let q = 0; q < n; q++) for (const s of [-1, 1]) { const t = (q + 0.55) / n; leaf(M, 'leaflet', bx + (e[0] - bx) * t, by + (e[1] - by) * t, z + pitch * L * 0.5 * t, ang + s * (0.95 + j(0.12)), L * 0.40 * (0.80 + 0.3 * Math.sin(Math.PI * t)), pitch * 0.5 + j(0.25), roll * 0.6 + j(0.3), fold, col, 0.12); }
      leaf(M, 'leaflet', e[0], e[1], z + pitch * L * 0.5, ang + j(0.1), L * 0.42, pitch, roll, fold, col, 0.12);
    } else leaf(M, kind, bx, by, z, ang, L, pitch, roll, fold, col, 0.06 + rnd() * 0.16);
  };
  if (!wrap) put(0, 0);
  else for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) if (x + dx > -0.5 - L * 1.3 && x + dx < 0.5 + L * 1.3 && y + dy > -L * 1.3 && y + dy < 1 + L * 1.3) put(dx, dy);
}

function sprayMesh(kind, seed) {
  const M = new Mesh(), rnd = mulberry32(seed * 977 + kind.length * 31 + kind.charCodeAt(0) * 7), j = (a) => (rnd() * 2 - 1) * a, look = LOOK[kind], con = kind === 'conifer';
  const wood = kind === 'birch' ? [0.055, 0.036, 0.028] : con ? [0.075, 0.050, 0.030] : [0.070, 0.058, 0.040];
  // the twig in the middle, bending a little, and side twigs left and right by turns
  const bend = j(0.10), wave = j(0.025), main = (t) => [bend * t * t + wave * Math.sin(t * 6), 0.015 + t * 0.90, 0];
  const mp = []; for (let i = 0; i <= 10; i++) mp.push(main(i / 10)); twig(M, mp, con ? 0.007 : 0.0085, 0.0025, wood);
  const twigs = [{ at: main, L: 0.90, from: 0.30, ang: (t) => Math.PI / 2 - (2 * bend * t + 6 * wave * Math.cos(6 * t)) }]; let side = rnd() < 0.5 ? 1 : -1;
  for (let i = 0; i < look.n; i++) {
    side = -side; const t0 = (con ? 0.05 : 0.10) + (con ? 0.80 : 0.72) * (i + 0.5 + j(0.25)) / look.n, a = Math.PI / 2 - side * (look.spread * (1.02 - 0.30 * t0) + j(0.12)), o = main(t0);
    const L = Math.min((con ? 0.50 : 0.53) * (1.06 - 0.55 * t0) * (0.82 + rnd() * 0.34), (0.465 - look.size * 0.5 - Math.abs(o[0])) / Math.max(0.25, Math.abs(Math.cos(a))), (1.0 - look.size * 0.8 - o[1]) / Math.max(0.3, Math.sin(a))), up = side * (0.22 + rnd() * 0.25), z0 = j(0.10);
    const at = (t) => [o[0] + Math.cos(a + up * t * 0.5) * L * t, o[1] + Math.sin(a + up * t * 0.5) * L * t, z0 * t]; const pts = []; for (let q = 0; q <= 6; q++) pts.push(at(q / 6)); twig(M, pts, 0.0048, 0.0018, wood);
    twigs.push({ at, L, from: con ? 0 : 0.14, ang: (t) => a + up * t });
    for (let q = 0; q < look.sub; q++) { const t = 0.30 + 0.62 * (q + rnd() * 0.6) / look.sub, s2 = q % 2 ? 1 : -1, p = at(t), a2 = a + up * t + s2 * (0.75 + j(0.15)), L2 = Math.min(L * 0.42 * (1.15 - 0.6 * t), 0.5 - Math.abs(p[0]) - look.size); if (L2 < 0.03) continue; const at2 = (u) => [p[0] + Math.cos(a2) * L2 * u, p[1] + Math.sin(a2) * L2 * u, p[2]]; twig(M, [at2(0), at2(1)], 0.0026, 0.0014, wood); twigs.push({ at: at2, L: L2, from: 0.25, ang: () => a2 }); }
    if (con) { for (let q = 0; q < 6; q++) { const t = 0.12 + q * 0.14, s2 = q % 2 ? 1 : -1, p = at(t), a2 = a + up * t + s2 * 0.75, L2 = L * 0.30 * (1.1 - t); const at2 = (u) => [p[0] + Math.cos(a2) * L2 * u, p[1] + Math.sin(a2) * L2 * u, p[2] + j(0.0)]; twig(M, [at2(0), at2(1)], 0.003, 0.0014, wood); twigs.push({ at: at2, L: L2, from: 0, ang: () => a2 }); } }
  }
  if (con) {
    // needles: short, stiff, all round the shoot, lighter at the growing tip
    for (const T of twigs) for (let s = T.L * T.from; s < T.L; s += look.gap) { const t = s / T.L, p = T.at(t), a = T.ang(t); for (const q of [-1, 1]) { const l = look.size * (0.75 + rnd() * 0.5) * (1.1 - 0.35 * t), an = a + q * (0.95 - 0.45 * t + j(0.25)), k = (0.62 + rnd() * 0.6) * (0.9 + 0.5 * t * t), c = look.col.map((v, i) => v * k * (i === 2 ? 1.1 - 0.3 * t : 1)); const z = p[2] + j(0.03), e = [p[0] + Math.cos(an) * l, p[1] + Math.sin(an) * l, z + j(0.03)], w = 0.0024, nx = -Math.sin(an) * w, ny = Math.cos(an) * w; const A = M.vert([p[0] - nx, p[1] - ny, z], [-nx / w * 0.5, -ny / w * 0.5, 0.8], [0.3, 0.6, 0.05, 0], c), B = M.vert([p[0] + nx, p[1] + ny, z], [nx / w * 0.5, ny / w * 0.5, 0.8], [0.3, -0.6, 0.05, 0], c), C = M.vert(e, [0, 0, 1], [0.9, 0, 0.05, 0], c); M.tri(A, B, C); } }
    return M;
  }
  for (const T of twigs) {
    let sd = rnd() < 0.5 ? 1 : -1;
    for (let s = T.L * T.from + rnd() * look.gap; s < T.L; s += look.gap * (0.75 + rnd() * 0.5)) {
      sd = -sd; const t = s / T.L, p = T.at(t), a = T.ang(t) + sd * (0.85 + j(0.45)), L = look.size * (0.72 + rnd() * 0.5) * (1.06 - 0.22 * t);
      organ(M, kind, p[0], p[1], p[2] + j(0.05), a, L, rnd, look);
    }
    for (let q = 0; q <= look.tuft; q++) { const p = T.at(1); organ(M, kind, p[0], p[1], p[2] + j(0.05), T.ang(1) + (q === 0 ? j(0.2) : (q % 2 ? 1 : -1) * (0.55 + rnd() * 0.6)), look.size * (0.8 + rnd() * 0.4), rnd, look); }
  }
  return M;
}

// keep the whole spray inside its picture, or leaves would be cut off in a straight line
function fit(M, wide = 1) {
  let x = 0, y = 0; for (let i = 0; i < M.p.length; i += 3) { x = Math.max(x, Math.abs(M.p[i])); y = Math.max(y, M.p[i + 1]); }
  const k = Math.min(0.985 / y, 0.492 / x * (wide > 1 ? 9 : 1)), kx = Math.min(0.492 / x, k * wide); for (let i = 0; i < M.p.length; i += 3) { M.p[i] *= kx; M.p[i + 1] = M.p[i + 1] * k; M.p[i + 2] *= k; }
  return M;
}

// the face of a clipped hedge: leaves packed edge to edge, all the way round, so the picture can repeat
function hedgeMesh(kind, seed, n, size, col) {
  const M = new Mesh(), rnd = mulberry32(seed), look = { ...LOOK[kind === 'privet' ? 'thorn' : kind], col, tilt: 0.75 }, L = [];
  for (let i = 0; i < n; i++) L.push([rnd() - 0.5, rnd(), Math.pow(rnd(), 0.7) * 0.30 - 0.20]);
  L.sort((a, b) => a[2] - b[2]); for (const p of L) organ(M, kind, p[0], p[1], p[2], rnd() * TAU, size * (0.7 + rnd() * 0.6), rnd, look, true);
  return M;
}

const VERT = /* glsl */`
in vec3 position; in vec3 normal; in vec4 aU; in vec3 aCol; uniform vec4 uCell; out vec3 vN; out vec4 vU; out vec3 vC; out float vZ;
void main() { vN = normal; vU = aU; vC = aCol; vZ = position.z; vec2 q = vec2(position.x + 0.5, position.y); gl_Position = vec4((uCell.xy + q * uCell.zw) * 2.0 - 1.0, -clamp(position.z, -0.45, 0.45), 1.0); }`;
const FRAG = /* glsl */`precision highp float;
in vec3 vN; in vec4 vU; in vec3 vC; in float vZ; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; uniform float uVein;
void main() {
  vec3 n = normalize(vN); vec3 c = vC; float back = 0.0;
  if (n.z < 0.0) { n = -n; back = 1.0 - vU.w; }                                      // the pale underside of a leaf that is turned over
  if (vU.w < 0.5) {
    float a = abs(vU.y), t = vU.x, mid = 1.0 - smoothstep(0.03, 0.11, a);
    float v = abs(fract(t * uVein - a * 1.35) - 0.5) * 2.0, lat = (1.0 - smoothstep(0.0, 0.34, v)) * smoothstep(0.05, 0.2, a) * (1.0 - smoothstep(0.75, 1.0, a));
    c *= mix(1.0, 0.80, smoothstep(0.55, 1.0, a)); c = mix(c, c * vec3(1.75, 1.45, 1.5) + vec3(0.012, 0.012, 0.004), mid * 0.75 + lat * 0.24);
    c = mix(c, vec3(dot(c, vec3(0.3, 0.6, 0.1))) * vec3(0.95, 1.18, 0.78) + 0.018, back * 0.55);
    n.xy += vec2(sign(vU.y) * (v - 0.5) * 0.10);                                     // the leaf bulges between its side veins
    n = normalize(n);
  }
  float ao = mix(0.42, 1.0, smoothstep(-0.13, 0.07, vZ));
  c = clamp(c, 0.0, 1.0); c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  o0 = vec4(c, 1.0); o1 = vec4(n.xy * 0.5 + 0.5, ao, 1.0 - vU.w);
}`;

// ---- picture sizes smaller than the first one. Averaging leaf cover makes far leaves melt away; each size is topped up so that it
// covers as much as the full-size picture does, and colour comes only from real leaf pixels
const RAG = 0.62;
export function coverMips(A, B, W, cellsX, cellsY, H = W, cut = 0.5, extra = []) {
  const all = [A, B, ...extra], out = all.map((d) => [{ data: d, width: W, height: H }]), CW = W / cellsX, CH = H / cellsY;
  const count = (d, w, x0, y0, cw, ch, k) => { let n = 0; for (let y = y0; y < y0 + ch; y++) for (let x = x0, o = (y * w + x0) * 4 + 3; x < x0 + cw; x++, o += 4) if (d[o] * k > cut * 255) n++; return n / (cw * ch); };
  const want = []; for (let cy = 0; cy < cellsY; cy++) for (let cx = 0; cx < cellsX; cx++) want.push(count(A, W, cx * CW, cy * CH, CW, CH, 1));
  let w = W, h = H; const stop = 4;
  while (Math.min(w / cellsX, h / cellsY) > stop) {
    const nw = w >> 1, nh = h >> 1, src = out.map((l) => l[l.length - 1].data), dst = src.map(() => new Uint8Array(nw * nh * 4)), a = src[0];
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      const p = (y * 2 * w + x * 2) * 4, q = p + 4, r = p + w * 4, s = r + 4, o = (y * nw + x) * 4, wp = a[p + 3] + 1, wq = a[q + 3] + 1, wr = a[r + 3] + 1, ws = a[s + 3] + 1, W4 = 1 / (wp + wq + wr + ws);
      for (let k = 0; k < src.length; k++) { const S = src[k], D = dst[k]; for (let c = 0; c < (k ? 4 : 3); c++) D[o + c] = (S[p + c] * wp + S[q + c] * wq + S[r + c] * wr + S[s + c] * ws) * W4 + 0.5; }
      let z = Math.imul(x + 1, 0x27d4eb2d) ^ Math.imul(y + 1, 0x165667b1) ^ Math.imul(w, 0x9e3779b1); z = Math.imul(z ^ (z >>> 15), 0x85ebca6b); z ^= z >>> 13; const pick = a[[p, q, r, s][z & 3] + 3];
      dst[0][o + 3] = (a[p + 3] + a[q + 3] + a[r + 3] + a[s + 3]) * 0.25 * (1 - RAG) + pick * RAG;
    }
    const cw = nw / cellsX, ch = nh / cellsY, D = dst[0];
    for (let cy = 0; cy < cellsY; cy++) for (let cx = 0; cx < cellsX; cx++) {
      const goal = want[cy * cellsX + cx]; if (goal <= 0 || goal >= 0.999) continue; let lo = 0.5, hi = 6;
      for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (count(D, nw, cx * cw, cy * ch, cw, ch, m) < goal) lo = m; else hi = m; }
      const k = (lo + hi) / 2; for (let y = cy * ch; y < (cy + 1) * ch; y++) for (let x = cx * cw, o = (y * nw + x) * 4 + 3; x < (cx + 1) * cw; x++, o += 4) D[o] = Math.min(255, D[o] * k);
    }
    dst.forEach((d, k) => out[k].push({ data: d, width: nw, height: nh })); w = nw; h = nh;
  }
  return out;
}
// colours come back mixed with the empty background at the edges of leaves: undo that, and give empty pixels the average colour of their cell
export function tidyCells(A, others, W, H, cellsX, cellsY) {
  const cw = W / cellsX, ch = H / cellsY;
  for (let cy = 0; cy < cellsY; cy++) for (let cx = 0; cx < cellsX; cx++) {
    const all = [A, ...others], sum = all.map(() => [0, 0, 0, 0]); let n = 0;
    for (let y = cy * ch; y < (cy + 1) * ch; y++) for (let x = cx * cw, o = (y * W + x) * 4; x < (cx + 1) * cw; x++, o += 4) if (A[o + 3] > 250) { n++; for (let k = 0; k < all.length; k++) for (let c = 0; c < 4; c++) sum[k][c] += all[k][o + c]; }
    const avg = sum.map((s) => s.map((v) => v / Math.max(1, n)));
    for (let y = cy * ch; y < (cy + 1) * ch; y++) for (let x = cx * cw, o = (y * W + x) * 4; x < (cx + 1) * cw; x++, o += 4) {
      const a = A[o + 3]; if (a > 250) continue; const f = a / 255;
      for (let k = 0; k < all.length; k++) for (let c = 0; c < (k ? 4 : 3); c++) { const v = all[k][o + c]; all[k][o + c] = f > 0.02 ? Math.min(255, v / f) : avg[k][c]; }
    }
  }
}
export function mipTexture(levels, aniso, srgb = false) {
  const t = new THREE.DataTexture(levels[0].data, levels[0].width, levels[0].height, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.mipmaps = levels; t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return sent(t);
}

// a colour picture with its own smaller sizes: packed where the chip can read that (it is there when t.ready says so)
export function sizedPicture(renderer, levels, aniso) {
  const { width: w, height: h } = levels[0]; if (packs(renderer) && w % 4 === 0 && h % 4 === 0) return openPicture(renderer, w, h, levels.length, 3, { anisotropy: aniso }, packLevels(levels, 3));
  const t = mipTexture(levels, aniso, true); renderer.initTexture(t); return t;
}

let _atlas = null;
// Draws a sheet of cols x rows small pictures, `cw` x `ch` pixels each, one row at a time in a strip of its own (a sheet with four samples to a
// pixel takes 200 MB while it is made, a strip a tenth of that), and gives back the bytes of its `count` layers. fill(row, put): put(mesh, col, set)
// adds a mesh to picture `col`; set() fills in the values of its material just before it is drawn. drop: the shapes are not needed again.
export async function stripSheet(renderer, cols, rows, cw, ch, count, fill, drop = false) {
  const W = cols * cw, rt = new THREE.WebGLRenderTarget(W, ch, { count, samples: 4, depthBuffer: true, resolveDepthBuffer: false, type: THREE.UnsignedByteType, format: THREE.RGBAFormat, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const out = Array.from({ length: count }, () => new Uint8Array(W * ch * rows * 4)), cam = new THREE.Camera(), box = new THREE.Vector4(), cc = new THREE.Color();
  for (let r = 0; r < rows; r++) {
    const scene = new THREE.Scene(), done = []; fill(r, (m, c, set) => { m.frustumCulled = false; m.onBeforeRender = () => { set(); m.material.uniformsNeedUpdate = true; box.set(c * cw, 0, cw, ch); renderer.state.viewport(box); renderer.state.scissor(box); renderer.state.setScissorTest(true); }; m.onAfterRender = () => renderer.state.setScissorTest(false); scene.add(m); done.push(m); });   // (the box must be off again before the four samples are put together: only what is inside it would arrive)
    const old = renderer.getRenderTarget(), auto = renderer.autoClear, ca = renderer.getClearAlpha(); renderer.getClearColor(cc);
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.autoClear = false; renderer.render(scene, cam);
    for (let i = 0; i < count; i++) renderer.readRenderTargetPixels(rt, 0, 0, W, ch, out[i].subarray(r * W * ch * 4, (r + 1) * W * ch * 4), undefined, i);
    renderer.state.setScissorTest(false); renderer.setRenderTarget(old); renderer.setClearColor(cc, ca); renderer.autoClear = auto; if (drop) for (const m of done) m.geometry.dispose();
    await new Promise((ok) => setTimeout(ok));
  }
  rt.dispose(); return out;
}

export async function leafAtlas(renderer, size = 2048) {
  if (_atlas) return _atlas;
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'precision highp float;\n' + VERT, fragmentShader: FRAG, uniforms: { uCell: { value: new THREE.Vector4(0, 0, 1, 1) }, uVein: { value: 6 } }, side: THREE.DoubleSide, depthTest: true, depthWrite: true });
  const kinds = ['oak', 'oak', 'sycamore', 'sycamore', 'ash', 'ash', 'birch', 'birch', 'beech', 'beech', 'conifer', 'conifer', 'thorn', 'thorn'];
  const [A, B] = await stripSheet(renderer, 4, 4, size / 4, size / 4, 2, (row, put) => {
    for (let c = 0; c < 4; c++) {
      const i = row * 4 + c, M = i < 14 ? fit(sprayMesh(kinds[i], 11 + i), kinds[i] === 'conifer' ? 1.45 : 1) : i === 14 ? hedgeMesh('privet', 5, 900, 0.085, [0.050, 0.092, 0.022]) : hedgeMesh('beech', 9, 420, 0.125, [0.048, 0.090, 0.020]);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(M.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(M.n, 3)); g.setAttribute('aU', new THREE.Float32BufferAttribute(M.u, 4)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(M.c, 3)); g.setIndex(M.i);
      put(new THREE.Mesh(g, mat), c, () => { mat.uniforms.uVein.value = kinds[i] === 'beech' || i === 15 ? 9 : kinds[i] === 'birch' ? 7 : 6; });
    }
  }, true);
  mat.dispose();
  // empty pixels carry no cover in the second picture: work it out before the colours are tidied
  tidyCells(A, [B], size, size, 4, 4);
  const [la, lb] = coverMips(A, B, size, 4, 4);
  _atlas = { color: sizedPicture(renderer, la, 4), facing: mipTexture(size > 1024 ? lb.slice(1) : lb, 2), size }; renderer.initTexture(_atlas.facing); await _atlas.color.ready;
  return _atlas;
}

// ---------------------------------------------------------------- hedges, ivy and bushes wear the same leaves
export function foliageTexture() { if (!_atlas) throw new Error('leafAtlas() comes first'); return _atlas.color; }
export const HEDGE_SMALL = '14.0', HEDGE_BROAD = '15.0';
export const FOLIAGE_GLSL = /* glsl */`
uniform sampler2D uFoliage;
vec4 foliageTap(vec2 u, float cell) { return textureGrad(uFoliage, (vec2(mod(cell, 4.0), floor(cell / 4.0)) + 0.004 + 0.992 * fract(u)) * 0.25, dFdx(u) * 0.25, dFdy(u) * 0.25); }
vec4 foliageTri(vec3 w, vec3 n, float cell, float scale) {
  vec3 an = pow(abs(n), vec3(4.0)); an /= (an.x + an.y + an.z + 1e-4);
  return an.x * foliageTap((w.zy + w.yz * vec2(0.31, 0.0)) / scale, cell) + an.y * foliageTap(w.xz / scale, cell) + an.z * foliageTap((w.xy + w.yx * vec2(0.31, 0.0)) / scale, cell);
}
// leafy surface: linear colour, cover in .a (gaps show dark twigs)
vec4 foliageSurface(vec3 w, float cell, float scale, vec3 tint) {
  vec3 n = cross(dFdx(w), dFdy(w)); n = dot(n, n) > 1e-24 ? normalize(n) : vec3(0.0, 1.0, 0.0);
  vec4 a = foliageTri(w, n, cell, scale), b = foliageTri(w + vec3(0.37, 0.21, 0.53), n, cell, scale * 0.61);
  float cov = clamp(a.a * 0.8 + b.a * 0.5, 0.0, 1.0); vec3 leaf = mix(b.rgb * 0.62, a.rgb, smoothstep(0.35, 0.65, a.a)) * tint;
  leaf *= 0.70 + 0.60 * clamp(foliageTri(w + 3.1, n, cell, scale * 4.3).g * 8.0, 0.0, 1.0);
  return vec4(mix(vec3(0.020, 0.026, 0.011), leaf, smoothstep(0.2, 0.55, cov)), cov);
}`;

// ---------------------------------------------------------------- bark
// six photographs side by side down one picture (colour on the left, how deep the cracks are on the right):
// 0 oak  1 sycamore  2 ash  3 birch  4 beech  5 pine. Without the pictures: plain bark drawn by code.
export async function barkTexture(renderer, size = 512) {
  const L = 6, blob = await hdBlob('bark.webp'), S = openStack(renderer, size, size, L, 3, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 }); let done = false;
  if (blob) try { (await cutPicture(blob, size * 2, size * L, Array.from({ length: L }, (_, l) => ({ w: size, h: size, rgb: [0, l * size], a: [size, l * size], how: 3 })), S.packed)).forEach((x, l) => S.layer(l, x)); done = true; } catch (e) { console.warn('bark: picture cannot be read', e); }
  if (!done) {
    const col = [[104, 92, 76], [128, 118, 104], [138, 132, 112], [206, 200, 188], [130, 126, 116], [122, 92, 74]];
    for (let l = 0; l < L; l++) {
      const rnd = mulberry32(l + 3), ph = [], N = 9, data = new Uint8Array(size * size * 4); for (let i = 0; i < N; i++) ph.push([Math.floor(6 + rnd() * 26), rnd() * TAU, 1 + Math.floor(rnd() * 5), rnd() * TAU, 0.5 + rnd()]);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { let v = 0; for (const p of ph) v += Math.sin(x / size * TAU * p[0] + p[1] + p[4] * 1.4 * Math.sin(y / size * TAU * p[2] + p[3])) * p[4]; v = clamp(0.5 + v / N * 0.9, 0, 1); const o = (y * size + x) * 4, k = 0.62 + 0.55 * v; for (let c = 0; c < 3; c++) data[o + c] = clamp(col[l][c] * k, 0, 255); data[o + 3] = v * 255; }
      S.layer(l, S.packed ? await packWhole(data, size, size, 3, true) : data);
    }
  }
  return S.done();
}
