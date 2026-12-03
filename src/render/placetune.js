// Location-aware tuning. A one-off pass over the route measures what surrounds every 25 m of it (building density,
// tree canopy, open countryside), smooths that over ~150 m, and turns it into small biases on shadow range, AO strength,
// tree distance, view distance and haze. AdaptiveQuality eases those biases in, and the device-budget ladder still has the
// final say (biases above 1 are only applied while the ladder is at level 0-1).
//   town centre / terraces : closer, sharper shadows, a touch more AO, shorter view distance, clearer air
//   open countryside       : longer view and tree distance, lighter AO, more atmospheric haze
//   under tree canopy      : tighter shadow range for better shadow resolution
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function buildPlaceProfile(route, features, hf, lc, step = 25) {
  const C = 70, cell = new Map();
  const key = (cx, cz) => cx * 73856093 ^ cz * 19349663;
  const put = (x, z, w, kind) => { const k = key(Math.floor(x / C), Math.floor(z / C)); let a = cell.get(k); if (!a) { a = []; cell.set(k, a); } a.push(x, z, w, kind); };
  for (const b of features.buildings) { if (!b.p || b.p.length < 3) continue; let x = 0, z = 0; for (const q of b.p) { x += q[0]; z += q[1]; } put(x / b.p.length, z / b.p.length, 1, 0); }
  for (const t of features.trees) put(t[0], t[2], t[4] > 2.2 ? 1 : 0.5, 1);
  const n = Math.max(2, Math.floor(route.length / step));
  const urban = new Float32Array(n), canopy = new Float32Array(n), open = new Float32Array(n);
  const P = { x: 0, y: 0, z: 0 }; const pv = { set(x, y, z) { P.x = x; P.y = y; P.z = z; return this; } };
  const lcAt = (x, z) => { const i = Math.round((x - hf.x0) / hf.res), j = Math.round((z - hf.z0) / hf.res); if (i < 0 || j < 0 || i >= hf.cols || j >= hf.rows) return 0; return lc[j * hf.cols + i]; };
  for (let i = 0; i < n; i++) {
    route.at(i * step, { set: (x, y, z) => { P.x = x; P.z = z; return null; } });
    const cx = Math.floor(P.x / C), cz = Math.floor(P.z / C);
    let bld = 0, tr30 = 0;
    for (let ax = -1; ax <= 1; ax++) for (let az = -1; az <= 1; az++) {
      const a = cell.get(key(cx + ax, cz + az)); if (!a) continue;
      for (let k = 0; k < a.length; k += 4) {
        const d = Math.hypot(a[k] - P.x, a[k + 1] - P.z);
        if (a[k + 3] === 0) { if (d < 70) bld += 1 - d / 140; }
        else if (d < 32) tr30 += a[k + 2];
      }
    }
    let op = 0, cnt = 0;
    for (let r = 60; r <= 180; r += 60) for (let q = 0; q < 8; q++) { const a = q * Math.PI / 4, c = lcAt(P.x + Math.cos(a) * r, P.z + Math.sin(a) * r); op += (c === 0 || c === 1 || c === 7) ? 1 : 0; cnt++; }
    urban[i] = clamp(bld / 10, 0, 1);
    canopy[i] = clamp(tr30 / 7, 0, 1);
    open[i] = clamp(op / cnt, 0, 1) * (1 - urban[i]) * (1 - canopy[i] * 0.7);
  }
  // circular moving average, +-3 samples twice (~150 m of riding)
  const blur = (a) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let k = -3; k <= 3; k++) s += a[(i + k + n * 4) % n]; o[i] = s / 7; } return o; };
  const U2 = blur(blur(urban)), C2 = blur(blur(canopy)), O2 = blur(blur(open));
  const out = { u: 0, c: 0, o: 0 };
  return {
    n, urban: U2, canopy: C2, open: O2,
    at(s) {
      const f = ((s % route.length) + route.length) % route.length / step, i = Math.floor(f) % n, j = (i + 1) % n, t = f - Math.floor(f);
      out.u = U2[i] + (U2[j] - U2[i]) * t; out.c = C2[i] + (C2[j] - C2[i]) * t; out.o = O2[i] + (O2[j] - O2[i]) * t;
      return out;
    },
  };
}

// biases for a given surrounding mix (multipliers around 1)
export function placeBias(p, out = {}) {
  out.shadow = clamp(1 - 0.30 * p.u - 0.35 * p.c + 0.22 * p.o, 0.6, 1.25);
  out.ao = clamp(1 + 0.25 * p.u - 0.45 * p.o, 0.55, 1.25);
  out.tree = clamp(1 - 0.12 * p.u + 0.28 * p.o, 0.85, 1.3);
  out.view = clamp(1 - 0.2 * p.u + 0.3 * p.o, 0.8, 1.3);
  out.haze = clamp(1 - 0.2 * p.u + 0.45 * p.o, 0.8, 1.45);
  return out;
}
