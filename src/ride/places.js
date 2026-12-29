// What there is along a ride: the streets it follows and its climbs. For the page after the ride (ui/report.js), which then says where
// something was ("on Quarry Hill") instead of only when. Both are found from the course's own line and map, so they are the same on
// every lap and every ride, and times on a climb can be compared. Places are metres along the line, as in route.js.

const STEP = 8, NEAR = 11, CELL = 24;

// the named street under the line, as [from which metre on, name or ''] in riding order. roads: { k: kind, n: name, p: [[x, y, z], ...] }
// (off the road the line runs on a trail of the game's own, which is no street)
export function streetsAlong(route, roads) {
  const N = Math.max(2, Math.round(route.length / STEP)), P = [], p = { set(x, y, z) { this.x = x; this.z = z; return this; } }, cells = new Set(), key = (i, j) => i * 65536 + j;
  for (let k = 0; k <= N; k++) {
    const s = Math.min(route.length - 1e-3, (k / N) * route.length); route.at(s, p); const h = route.heading(s); P.push([p.x, p.z, Math.sin(h), Math.cos(h), s]);
    const i = Math.floor(p.x / CELL), j = Math.floor(p.z / CELL); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) cells.add(key(i + a, j + b));
  }
  // the pieces of named road that come anywhere near the line, by cell
  const at = new Map();
  for (const r of roads) if (r.n && r.p && r.k !== 'xc' && r.k !== 'stone') for (let i = 1; i < r.p.length; i++) {
    const a = r.p[i - 1], b = r.p[i], len = Math.hypot(b[0] - a[0], b[2] - a[2]); if (len < 0.1) continue;
    const seg = [a[0], a[2], b[0] - a[0], b[2] - a[2], len, r.n], seen = new Set();
    for (let d = 0; ; d += CELL / 2) { const t = Math.min(1, d / len), k = key(Math.floor((a[0] + seg[2] * t) / CELL), Math.floor((a[2] + seg[3] * t) / CELL)); if (cells.has(k) && !seen.has(k)) { seen.add(k); if (!at.has(k)) at.set(k, []); at.get(k).push(seg); } if (t >= 1) break; }
  }
  const name = P.map(([x, z, hx, hz]) => {
    let best = NEAR, n = ''; const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [ax, az, dx, dz, len, nm] of at.get(key(i + a, j + b)) || []) {
      if (Math.abs(dx * hx + dz * hz) / len < 0.8) continue;                              // only a road that runs the same way, not one that is crossed
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (len * len))), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < best) { best = d; n = nm; }
    }
    return n;
  });
  // stretches, without the scraps of a few metres at junctions
  let runs = []; name.forEach((n, i) => { const l = runs[runs.length - 1]; if (l && l.n === n) l.to = i; else runs.push({ n, from: i, to: i }); });
  const long = (r) => (r.to - r.from + 1) * STEP;
  for (const least of [16, 32, 56]) {
    runs = runs.filter((r, i, a) => a.length < 2 || long(r) >= (i && i < a.length - 1 && a[i - 1].n === a[i + 1].n ? least * 2.2 : least));   // (more, where the same street goes on behind it)
    const out = []; for (const r of runs) { const l = out[out.length - 1]; if (l && l.n === r.n) l.to = r.to; else out.push({ ...r }); } runs = out;
  }
  return runs.map((r, i) => [i ? Math.round(P[r.from][4]) : 0, r.n]);
}

// The climbs of one lap: { a, b: where they begin and end (metres from the lap line), up: metres gained, name }. b can lie past the end of
// the lap (a climb that goes on over the lap line). A short dip does not end a climb; flat ends are left off
export function climbsOf(route, streets = [], { least = 7, steep = 0.022 } = {}) {
  const D = 10, n = Math.round(route.lap / D), y = (i) => route.smoothY(route.closed ? route.wrapS(route.lead + (i % n) * D) : Math.min(route.length - 1e-3, i * D));
  let low = 0; if (route.closed) for (let i = 1; i < n; i++) if (y(i) < y(low)) low = i;      // round a loop: from its lowest point, which no climb goes over
  const h = Array.from({ length: n + 1 }, (_, i) => y(low + i)), out = [];
  for (let lo = 0, i = 1; i <= n; i++) {
    if (h[i] <= h[lo]) { lo = i; continue; }
    let top = i, j = i; for (; j <= n; j++) { if (h[j] > h[top]) top = j; else if (h[top] - h[j] > Math.max(2.5, (h[top] - h[lo]) * 0.2)) break; }
    let a = lo, b = lo, best = 0; for (let k = lo, from = lo; k <= top; k++) { const u = (m) => h[m] - 0.018 * D * m; if (u(k) < u(from)) from = k; if (u(k) - u(from) > best) { best = u(k) - u(from); a = from; b = k; } }   // (the stretch that gains the most on a gentle slope: no flat ends)
    const up = h[b] - h[a], len = (b - a) * D; if (up >= least && len >= 80 && up / len >= steep) { const s = ((low + a) % n) * D; out.push({ a: s, b: s + len, up: Math.round(up * 10) / 10 }); }
    lo = i = j;
  }
  const used = new Map();
  return out.sort((p, q) => p.a - q.a).map((c) => { const name = mainStreet(streets, route, route.lead + c.a, route.lead + c.b), k = (used.get(name) || 0) + 1; used.set(name, k); return { ...c, name: name && k > 1 ? `${name} (${k})` : name }; });
}
// the street most of a stretch is on
function mainStreet(streets, route, a, b) { const m = new Map(); for (let s = a; s < b; s += 10) { const n = streetAt(streets, route.wrapS(s)); if (n) m.set(n, (m.get(n) || 0) + 1); } let best = '', most = (b - a) / 10 * 0.3; for (const [n, c] of m) if (c > most) { most = c; best = n; } return best; }
/** the same streets in the order of the way back (wayback.js), in metres of that way */
export function streetsBack(route, streets) {
  const end = route.lead + route.lap, out = []; for (let i = streets.length - 1; i >= 0; i--) { const to = Math.min(end, i + 1 < streets.length ? streets[i + 1][0] : end); if (to > route.lead) out.push([Math.round(end - to), streets[i][1]]); } return out;
}
// the street at a place on the line (metres, 0 … length)
export function streetAt(streets, s) { let lo = 0, hi = streets.length - 1; if (hi < 0) return ''; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (streets[m][0] <= s) lo = m; else hi = m - 1; } return streets[lo][1]; }
