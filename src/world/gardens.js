import { SegmentIndex, hash2 } from './heightfield.js';

// The hard ground in front gardens (kind: 0 tarmac, 1 concrete, 2 gravel): a drive from every dropped kerb to the house (or past the side of it) and a paved strip round
// the walls of the houses. The ground (ground.js) paints them and lets no grass grow there, the street (streetlife.js) parks cars.
// which 6 m of a street have a dropped kerb (u: metres along it, hw: half its width)
export function isDriveway(u, side, hw) {
  const x = Math.sin((Math.floor(u / 6) + side * 0.37 + hw * 1.7) * 12.9898) * 43758.5453;
  return x - Math.floor(x) < 0.14;
}
const DEEP = 13;
export function layGardens(features, hf, roadIdx, bIdx) {
  const drives = [], idx = new SegmentIndex(16), tmp = { seg: null, d: 0, t: 0, y: 0 };
  for (const r of features.roads) {
    if (r.tu || r.br || !r._pave || r._tc || r._verge || r.k !== 'residential') continue;   // the streets that have dropped kerbs
    const o = r._w / 2 + r._pave;
    for (const side of [-1, 1]) {
      if (r._paveSide && side !== r._paveSide) continue;
      let acc = 0, next = 3;   // the middle of every 6 m
      for (let i = 0; i + 1 < r.p.length; i++) {
        const a = r.p[i], b = r.p[i + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]); if (L < 1e-3) continue; const tx = (b[0] - a[0]) / L, tz = (b[2] - a[2]) / L, nx = tz * side, nz = -tx * side;
        for (; next <= acc + L; next += 6) {
          if (!isDriveway(next, side, r._w / 2)) continue;
          const t = (next - acc) / L, x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, at = (d, e = 0) => [x + nx * (o + d) + tx * e, z + nz * (o + d) + tz * e];
          let deep = DEEP, house = null, clear = true;
          for (let d = 0.4; d < DEEP && clear; d += 0.4) { const q = at(d), h = bIdx.find(q[0], q[1]); if (h) { deep = d; house = h; break; } if (roadIdx.query(q[0], q[1], 0.6, (s) => s.ref !== r, tmp)) clear = false; }
          if (!clear || deep < 2.4) continue;
          // no house at the end: the drive runs along the side of one that stands next to it
          if (!house) { for (const e of [-4, 4, -6.5, 6.5]) for (const d of [4, 7, 10]) house = house || bIdx.find(...at(d, e)); if (!house) continue; deep = 10.5; }
          if (!(house.k === 'house' || house.k === 'terrace' || house.k === 'residential' || house.k === 'garage')) continue;
          const p = at(-0.1), q = at(deep - 0.1), h = hash2(p[0], p[1]), D = { x: p[0], z: p[1], nx, nz, deep, kind: h < 0.45 ? 0 : h < 0.72 ? 1 : 2 }; drives.push(D);
          idx.add(p[0], 0, p[1], q[0], 0, q[1], 1.5, D);
        }
        acc += L;
      }
    }
  }
  return { drives, idx };
}

// how wide the paved strip round a building is (m)
export const STRIP = (b) => (b.k === 'shed' || b.k === 'garage' || b.k === 'greenhouse' ? 0 : b.k === 'house' || b.k === 'terrace' || b.k === 'residential' ? 0.55 + 0.5 * hash2(b.p[0][0], b.p[0][1]) : 1.4);
