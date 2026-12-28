import { trunkSkin } from './treegen.js';

// =====================================================================================
// The skin of a tree: bark round the lines that treegen.js has grown. Plain numbers, no three.js, so it can be tested on its own.
//
// A limb is not a pipe stuck in a pole. Its skin starts on the skin of the trunk, on a patch taller than the limb is thick, leaves it without
// an edge (it sets off along the trunk and turns into the limb) and carries the trunk's light at its foot. That is the collar every real
// tree has. Close by it is drawn with several rings, further off with one.
// =====================================================================================
const TAU = Math.PI * 2;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const i8 = (v) => Math.max(-127, Math.min(127, Math.round(v * 127))), u8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

/**
 * sides: flat faces round the trunk, the limbs, the branches (0: leave them out)
 * step: take every step-th point of the lines. fine: rings of the trunk (1 close by, 0 far off), rings of a collar (3 close by, 1, 0: none)
 */
export function treeWood(tree, sides, step = 1, fine = 1, collar = 3) {
  const pos = [], nor = [], uv = [], sun = [], mis = [], idx = []; let v = 0; const skin = trunkSkin(tree), T = tree.tubes[0];
  const put = (p, n, u, w, light, ao, order, thick) => { pos.push(p[0], p[1], p[2]); nor.push(i8(n[0]), i8(n[1]), i8(n[2]), 0); uv.push(u, w); for (let q = 0; q < 4; q++) sun.push(u8(light[q])); mis.push(u8(ao), u8(order / 3), 0, u8(Math.min(1, thick / 0.12))); v++; };
  const sew = (S, back) => { for (let k = 1; k <= S; k++) { const a = v - S * 2 - 2 + k, b = v - S - 1 + k; if (back) idx.push(a, a - 1, b - 1, b, a, b - 1); else idx.push(a - 1, a, b - 1, a, b, b - 1); } };   // the ring just put is joined to the one before it

  // ---- the trunk
  {
    const S = sides[0], y0 = T.pts[0][1], y1 = T.pts[T.pts.length - 1][1], ys = [y0]; let y = y0;
    const next = fine ? (h) => (h < 0 ? 0.33 : h < 0.7 ? 0.24 : h < tree.H * 0.55 ? 0.42 : 0.8) / (fine < 1 ? fine : 1) : () => 2.2; while (y < y1 - 0.5) { y = Math.min(y1, y + next(y)); ys.push(y); } if (ys[ys.length - 1] < y1) ys.push(y1);
    const turns = Math.max(1, Math.round(TAU * T.r[3] / 0.9)); let len = 0, was = null;
    ys.forEach((h, w) => {
      const m = skin.mid(h), e = 0.12, up = skin.mid(h + e), dn = skin.mid(h - e), lx = (up.x - dn.x) / (2 * e), lz = (up.z - dn.z) / (2 * e), i = m.i, t = m.t; if (was) len += Math.hypot(m.x - was.x, h - was.h, m.z - was.z); was = { x: m.x, z: m.z, h };
      const ao = T.ao[i] + (T.ao[i + 1] - T.ao[i]) * t, light = [0, 1, 2, 3].map((q) => T.sun[i][q] + (T.sun[i + 1][q] - T.sun[i][q]) * t);
      for (let k = 0; k <= S; k++) {
        const a = (k % S) / S * TAU, c = Math.cos(a), s = Math.sin(a), r = skin.out(h, a, m.r), da = 0.14, dr = (skin.out(h, a + da, m.r) - skin.out(h, a - da, m.r)) / (2 * da), dy = (skin.out(h + e, a, up.r) - skin.out(h - e, a, dn.r)) / (2 * e) + lx * c + lz * s;
        let near = 0; if (fine) for (const j of skin.joins) { const d = h - j.y; let q = a - j.a; q -= Math.round(q / TAU) * TAU; near = Math.max(near, Math.exp(-(d * d * (d > 0 ? 0.5 : 0.2) + q * q * r * r * 0.6) / (j.r * j.r + 0.002))); }
        put([m.x + c * r, h, m.z + s * r], unit([c * r + s * dr, -dy * r, s * r - c * dr]), k / S * turns, len / 0.9, light, Math.max(0.34, ao) * (0.6 + 0.4 * clamp(h / 0.6, 0, 1)) * (1 - 0.34 * near), 0, m.r);
      }
      if (w) sew(S, true);   // (round the trunk the angle runs from x to z: the other way than round a limb)
    });
  }

  const lit = (h) => { const m = skin.mid(h), i = m.i; return { sun: [0, 1, 2, 3].map((q) => T.sun[i][q] + (T.sun[i + 1][q] - T.sun[i][q]) * m.t), ao: Math.max(0.34, T.ao[i] + (T.ao[i + 1] - T.ao[i]) * m.t) }; };

  // ---- limbs and branches
  for (const t of tree.tubes) {
    const S = sides[t.order]; if (!t.order || !S) continue; const j = t.join, full = collar && j && j.r > (tree.kind === 'conifer' ? 0.08 : 0.045) && j.y < tree.H * (collar > 1 ? 0.72 : 0.5), n = t.pts.length, keep = [];
    for (let i = full ? 2 : 0; i < n; i++) if (i % step === 0 || i === n - 1 || (full && i === 2) || (i < 2 && t.order === 1 && (step < 3 || !i))) keep.push(i);
    const dir = (i) => { const a = t.pts[Math.max(0, i - 1)], b = t.pts[Math.min(n - 1, i + 1)]; return unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]); };
    const d0 = dir(keep[0]); let up = Math.abs(d0[1]) > 0.97 ? [1, 0, 0] : [0, 1, 0]; if (j) up = unit([-Math.cos(j.a) * Math.cos(j.t) * 0.9, 1, -Math.sin(j.a) * Math.cos(j.t) * 0.9]);
    const turns = Math.max(1, Math.round(TAU * t.r[Math.min(3, n - 1)] / 0.9)), odd = (t.pts[0][0] * 5.1 + t.pts[0][1] * 3.7 + t.pts[0][2] * 7.9); let len = 0, last = null;
    keep.forEach((i, w) => {
      const p = t.pts[i], d = dir(i), x = unit(cross(up, d)), y = cross(d, x); up = y; if (last) len += Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]); last = p;
      const ring = []; for (let k = 0; k <= S; k++) { const a = (k % S) / S * TAU, c = Math.cos(a), s = Math.sin(a), m = [x[0] * c + y[0] * s, x[1] * c + y[1] * s, x[2] * c + y[2] * s], r = t.r[i] * (t.r[i] > 0.05 && S > 4 ? 1 + 0.055 * Math.cos(2 * a + odd + i * 0.5) + 0.04 * Math.cos(3 * a + odd * 1.7 - i * 0.4) : 1) * (1 + (t.r[i] > 0.03 ? 0.045 * Math.sin(i * 2.4 + odd) : 0)); ring.push({ p: [p[0] + m[0] * r, p[1] + m[1] * r, p[2] + m[2] * r], n: m, c, s }); }
      if (!w && full) {   // the collar: from the skin of the trunk to this first ring
        const R = skin.mid(j.y).r, wide = Math.min(j.r * 1.72, R * 0.92), sunk = collar > 1 ? 0.972 : 0.935, lift = 1 / Math.max(0.42, Math.sin(j.t)), E = skin.mid(j.y), Eo = skin.out(j.y, j.a, E.r), foot = ring.map((g) => {
          // (a turned sideways: which way round the trunk this side of the limb looks)
          const yy = Math.max(0.15, j.y + (g.s > 0 ? g.s * j.r * 1.05 * lift : g.s * j.r * 1.75 * lift)), side = -x[0] * Math.sin(j.a) + x[2] * Math.cos(j.a) > 0 ? 1 : -1, a = j.a + side * g.c * wide / R, m = skin.mid(yy), r = skin.out(yy, a, m.r), o = [Math.cos(a), 0, Math.sin(a)], q = [m.x + o[0] * r, yy, m.z + o[2] * r];
          return { l: lit(yy), q: [m.x + o[0] * r * sunk, yy, m.z + o[2] * r * sunk], o, to: [E.x + Math.cos(j.a) * Eo - q[0], j.y + j.r * 0.4 - yy, E.z + Math.sin(j.a) * Eo - q[2]] };
        });
        const span = t.r[2] * 2 + j.clear, at = (k, u) => { const f = foot[k], g = ring[k], l = Math.hypot(g.p[0] - f.q[0], g.p[1] - f.q[1], g.p[2] - f.q[2]), tn = dot(f.to, f.o), m0 = unit([f.to[0] - f.o[0] * tn + f.o[0] * 0.05, f.to[1], f.to[2] - f.o[2] * tn + f.o[2] * 0.05]), u2 = u * u, u3 = u2 * u, a = 2 * u3 - 3 * u2 + 1, b = u3 - 2 * u2 + u, c = 3 * u2 - 2 * u3, e = u3 - u2, L0 = Math.min(l * 0.95, Math.hypot(...f.to) * 0.9), L1 = l * 1.05; return [0, 1, 2].map((q) => a * f.q[q] + b * m0[q] * L0 + c * g.p[q] + e * d[q] * L1); };
        const long = Math.max(0.12, span * 0.8);
        for (let h = 0; h <= collar; h++) {
          const u = Math.pow(h / (collar + 1), 1.35);   // (closer together at the foot, where the light changes most)
          for (let k = 0; k <= S; k++) {
            const P = at(k, u), a = at(k, u + 0.04), b = at(k, Math.max(0, u - 0.04)), l = at((k % S + S - 1) % S, u), r = at((k % S + 1) % S, u); let m = unit(cross([r[0] - l[0], r[1] - l[1], r[2] - l[2]], [a[0] - b[0], a[1] - b[1], a[2] - b[2]])); if (dot(m, mix(foot[k].o, ring[k].n, u)) < 0) m = [-m[0], -m[1], -m[2]]; { const w = (1 - u) ** 3; m = unit(mix(m, foot[k].o, h ? w * 0.62 : 0.86)); }
            // (the light at its foot is the trunk's own light, or the foot would stand out as a patch)
            const deep = (ring[k].s > 0 ? 0.42 * ring[k].s : 0.10) + 0.14, L = foot[k].l; put(P, m, k / S * turns, (u - 1) * long / 0.9, L.sun.map((q, c) => q + (t.sun[2][c] - q) * u), (L.ao + (t.ao[2] - L.ao) * u) * (1 - deep * (1 - u) * (1 - u * 0.5)), 1, t.r[1]);
          }
          if (h) sew(S);
        }
      }
      const flare = !full && w < 2 && t.order === 1 && j ? (w ? 1.18 : 1.5) : 1;
      for (let k = 0; k <= S; k++) { const g = ring[k]; put(flare > 1 ? mix(p, g.p, flare) : g.p, g.n, k / S * turns, len / 0.9, t.sun[i], t.ao[i] * (full && !w ? 0.96 : 1), t.order, t.r[i]); }
      if (w || full) sew(S);
    });
  }
  return { pos: new Float32Array(pos), nor: new Int8Array(nor), uv: new Float32Array(uv), sun: new Uint8Array(sun), mis: new Uint8Array(mis), idx, corners: v };
}
