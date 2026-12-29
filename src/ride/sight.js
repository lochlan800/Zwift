// What one would see of the ride from a place beside it. Houses, the land, trunks and crowns, bushes, garden walls and hedges, parked cars, lamp
// posts and signs, and people all hide a rider. The trackside camera asks before it is set down (camera.js), so that the rider does not ride past
// behind a hedge. The trees, posts and people of a stretch are gathered once and then looked past many times.
export class Sight {
  // bi: buildings; trees: { each(x0, z0, x1, z1, cb(x, z, height, radius)) }; track: a SideTrack, which knows walls, cars and people
  constructor({ hf, bi, track = null, trees = null }) { this.hf = hf; this.bi = bi; this.track = track; this.trees = trees || (track && track.trees); this.T = []; this.F = []; this.D = []; this.q = { seg: null, d: 0, t: 0, y: 0 }; }
  gather(x0, z0, x1, z1) {
    const { T, F, D, hf } = this; T.length = F.length = D.length = 0; if (this.trees) this.trees.each(x0, z0, x1, z1, (x, z, H, R) => { T.push(x, z, H, R, hf.sample(x, z)); }); if (this.track && this.track.folk) this.track.folk(x0, z0, x1, z1, (x, z) => { F.push(x, z, hf.sample(x, z)); });
    if (this.track && !this.track.sIdx && this.track._things) this.track._things();
    const I = this.track && this.track.sIdx; if (I && I.each) I.each(x0, z0, x1, z1, (g) => { if (g.ref.dot) D.push(g.ax, g.az, g.ay + g.ref.h); });
  }
  // is a place free to put a camera there? r: room round it
  free(x, y, z, r = 1.2) {
    const { T, F, D, bi } = this, b = bi && bi.find(x, z, r); if (b && y < b.b + b.h + 1.2) return false; const I = this.track && this.track.sIdx; if (I) { const w = I.query(x, z, 0.35, (g) => !g.ref.dot && g.ay + g.ref.h > y - 0.4, this.q); if (w) return false; }
    for (let i = 0; i < T.length; i += 5) { const H = T[i + 2], d = Math.hypot(T[i] - x, T[i + 1] - z), k = (y - T[i + 4] - 0.58 * H) / (0.46 * H); if (d < 0.05 * H + 0.5 || (k * k < 1 && d < T[i + 3] * Math.sqrt(1 - k * k) + 0.4)) return false; }
    for (let i = 0; i < D.length; i += 3) if (D[i + 2] > y - 0.4 && Math.hypot(D[i] - x, D[i + 1] - z) < 2.2) return false;   // (a lamp post right before the lens is as wide as a house)
    for (let i = 0; i < F.length; i += 3) if (Math.hypot(F[i] - x, F[i + 1] - z) < 1.5 && y - F[i + 2] < 2.3) return false; return true;
  }
  // how many lamp posts and poles stand round a place, nearer than r and as high as that place
  posts(x, y, z, r) { const D = this.D; let n = 0; for (let i = 0; i < D.length; i += 3) if (D[i + 2] > y - 1.5 && Math.hypot(D[i] - x, D[i + 1] - z) < r) n++; return n; }
  // nothing between (ax, ay, az) and (bx, by, bz)?
  clear(ax, ay, az, bx, by, bz) {
    const { T, F, D, hf, bi } = this, dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dz), L2 = L * L || 1, I = this.track && this.track.sIdx, n = Math.max(2, Math.ceil(L / 1.4));
    for (let i = 1; i < n; i++) {
      const t = i / n, x = ax + dx * t, y = ay + dy * t, z = az + dz * t, b = bi && bi.find(x, z); if ((b && y < b.b + b.h + 0.3) || y < hf.sample(x, z) + 0.2) return false;
      if (I && L * (1 - t) > 1.3 && L * t > 0.6 && I.query(x, z, 0.1, (g) => !g.ref.dot && g.ay + g.ref.h > y, this.q)) return false;
    }
    for (let i = 0; i < T.length; i += 5) {
      const px = T[i] - ax, pz = T[i + 1] - az, t = (px * dx + pz * dz) / L2; if (t < 0.02 || t > 1) continue; const d = Math.abs(px * dz - pz * dx) / (L || 1), H = T[i + 2], y = ay + dy * t - T[i + 4]; if (y > H) continue;
      if (H < 5.6 ? d < T[i + 3] * 0.72 && y < H * 0.95 : d < 0.035 * H + 0.12) return false; const k = (y - 0.58 * H) / (0.46 * H); if (k * k < 1 && d < T[i + 3] * 0.8 * Math.sqrt(1 - k * k)) return false;
    }
    for (let i = 0; i < D.length; i += 3) { const px = D[i] - ax, pz = D[i + 1] - az, t = (px * dx + pz * dz) / L2; if (t > 0.02 && t < 0.97 && Math.abs(px * dz - pz * dx) / (L || 1) < 0.17 && ay + dy * t < D[i + 2]) return false; }
    for (let i = 0; i < F.length; i += 3) { const px = F[i] - ax, pz = F[i + 1] - az, t = (px * dx + pz * dz) / L2; if (t < 0.02 || t > 0.97) continue; if (Math.abs(px * dz - pz * dx) / (L || 1) < 0.4 && ay + dy * t - F[i + 2] < 2.15) return false; }
    return true;
  }
}
