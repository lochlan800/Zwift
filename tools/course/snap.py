"""Trace step 4: snap the traced line onto rideable ground (docs/course-pipeline.md 2.3).

The georeferenced line from order.py follows the map's drawing, which is schematic and a few metres out. This finds
the cheapest rideable line close to it on a 2 m lattice, between hard via points (the checkpoint letters, every
junction visited twice - one shared point for both passes - and the user's overrides) and soft vias every ~150 m
(each moved to the cheapest cell near the drawn point, so the line keeps following the drawing).

Cost per metre (off-road): surface (mapped path 0.8, open ground 1.0, paved road 2.0) x tree canopy off a path (x5)
x slope (1 + (slope / 0.15)^2) x distance from the drawn line (1 + 6 (d / sigma)^2); buildings and water are
impassable, a wall or fence costs 20 m to cross (the builder cuts a gap). Road courses use only the road layer.
Park-path courses (--kind gravel) stay on the mapped paths and service drives (open ground x6, for a missing link), and
the line is then pulled on to the paths' own centre lines, so the strip the game draws is where the path really is.

  python3 -I tools/course/snap.py --order order.json --georef georef.json --kind xc --out trace.json
          [--via "E,N:reason" ...] [--sigma 6]

Writes trace.json: {"closed", "en": [[E,N],...] every 2 m, "letters": {L: [E,N]}, "junctions": [...], "overrides"}.
"""
import argparse, heapq, json, math, os, sys
import numpy as np
from scipy import ndimage as ndi

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from area import AREA   # noqa: E402  (which world box: tools/areas/<HORBURY_AREA>.json, default wakefield)
CELL = 2.0
PATHS = {'footway', 'path', 'track', 'cycleway', 'bridleway', 'steps'}


def raster_lines(shape, lines, width_cells, value=1):
    """burn polylines (in grid cells, float) of a given width into a bool raster"""
    from PIL import Image, ImageDraw
    img = Image.new('L', (shape[1], shape[0]), 0); d = ImageDraw.Draw(img)
    for L in lines:
        if len(L) >= 2: d.line([tuple(p) for p in L], fill=value, width=max(1, int(round(width_cells))))
    return np.array(img) > 0


def raster_polys(shape, polys):
    from PIL import Image, ImageDraw
    img = Image.new('L', (shape[1], shape[0]), 0); d = ImageDraw.Draw(img)
    for P in polys:
        if len(P) >= 3: d.polygon([tuple(p) for p in P], fill=1)
    return np.array(img) > 0


class Lattice:
    def __init__(self, trace_en, kind, sigma, features, meta, dtm, dsm, origin, margin=None):
        self.kind, self.sigma = kind, sigma
        margin = margin or (3 * sigma + 40)
        T = np.asarray(trace_en, float)
        self.E0 = math.floor((T[:, 0].min() - margin) / CELL) * CELL
        self.N1 = math.ceil((T[:, 1].max() + margin) / CELL) * CELL
        W = int(math.ceil((T[:, 0].max() + margin - self.E0) / CELL)); H = int(math.ceil((self.N1 - (T[:, 1].min() - margin)) / CELL))
        self.shape = (H, W)
        lE0, lN0 = meta['E0'], meta['N0']                   # features.json local metres: x = E - E0, z = N0 - N
        to_cell = lambda x, z: ((x + lE0 - self.E0) / CELL, (self.N1 - (lN0 - z)) / CELL)
        # LiDAR: canopy and slope at 2 m (block means of the 1 m rasters)
        D = np.load(dtm, mmap_mode='r'); S = np.load(dsm, mmap_mode='r')
        r0, c0 = int(origin[1] - self.N1), int(self.E0 - origin[0])
        hh, ww = H * 2, W * 2
        if r0 < 0 or c0 < 0 or r0 + hh > D.shape[0] or c0 + ww > D.shape[1]: raise SystemExit('the course runs off the edge of the LiDAR rasters')
        dt = np.array(D[r0:r0 + hh, c0:c0 + ww], float); ds = np.array(S[r0:r0 + hh, c0:c0 + ww], float)
        blk = lambda a: a.reshape(H, 2, W, 2).mean((1, 3))
        self.dtm = blk(dt)
        nd = blk(ds - dt)
        gy, gx = np.gradient(ndi.gaussian_filter(self.dtm, 1.0), CELL)
        self.slope = np.hypot(gx, gy)
        cell = lambda pts: [to_cell(p[0], p[2]) if len(p) == 3 else to_cell(p[0], p[1]) for p in pts]
        roads = features.get('roads', [])
        self.path = raster_lines(self.shape, [cell(r['p']) for r in roads if r.get('k') in PATHS], 2.5 / CELL)
        self.paved = raster_lines(self.shape, [cell(r['p']) for r in roads if r.get('k') not in PATHS and r.get('k') != 'xc'], 5.0 / CELL)
        self.road_any = raster_lines(self.shape, [cell(r['p']) for r in roads if r.get('k') != 'xc'], 4.0 / CELL)
        self.bld = ndi.binary_dilation(raster_polys(self.shape, [cell(b['p']) for b in features.get('buildings', [])]), iterations=1)
        wat = []
        for w in features.get('water', []):
            rings = w['p'] if w['p'] and isinstance(w['p'][0][0], (list, tuple)) else [w['p']]
            wat.append(cell(rings[0]))
        self.water = raster_polys(self.shape, wat) & ~self.road_any       # bridges: a road over the water stays open
        self.wall = raster_lines(self.shape, [cell(w['p']) for w in features.get('walls', [])], 1)
        self.canopy = (nd > 2.5) & ~self.bld
        # distance to the drawn line, in metres
        drawn = raster_lines(self.shape, [[((e - self.E0) / CELL, (self.N1 - n) / CELL) for e, n in T]], 1)
        self.d = ndi.distance_transform_edt(~drawn) * CELL
        self.base = self._cost()
        self.cost = self.with_corridor(self.d)

    def with_corridor(self, d):
        """base cost x pull towards a drawn line (d = metres from it); impassable beyond the corridor"""
        c = self.base * (1 + 3 * (d / self.sigma) ** 2)
        c[d > 3 * self.sigma + 25] = np.inf
        return c

    def leg_cost(self, drawn_en):
        """cost for one leg: distance to that leg's own stretch of drawing only, so a leg can't wander off along
        another part of the course (e.g. retrace a loop to reach a junction from the open side)"""
        m = raster_lines(self.shape, [[((e - self.E0) / CELL, (self.N1 - n) / CELL) for e, n in drawn_en]], 1)
        return self.with_corridor(ndi.distance_transform_edt(~m) * CELL)

    def _cost(self):
        if self.kind == 'road':
            c = np.where(self.road_any, 1.0, np.inf)
        elif self.kind == 'gravel':
            c = np.full(self.shape, 6.0)
            c = np.where(self.paved, 1.6, c)
            c = np.where(self.path, 0.8, c)
            c = c * np.where(self.canopy & ~self.path, 3.0, 1.0)
            c = c + np.where(self.wall & ~self.path, 10.0, 0.0)
        else:
            c = np.ones(self.shape)
            c = np.where(self.path, 0.8, c)
            c = np.where(self.paved & ~self.path, 2.0, c)
            c = c * np.where(self.canopy & ~self.path, 10.0, 1.0)
            c = c * (1 + (self.slope / 0.15) ** 2)
            c = c + np.where(self.wall, 10.0, 0.0)                        # x 2 m cell = about 20 m to cross a wall
        c[self.bld | self.water] = np.inf
        return c

    def ij(self, en): return int(round((self.N1 - en[1]) / CELL - 0.5)), int(round((en[0] - self.E0) / CELL - 0.5))
    def en(self, ij): return (self.E0 + (ij[1] + 0.5) * CELL, self.N1 - (ij[0] + 0.5) * CELL)

    def nearest_open(self, en, radius):
        """the cheapest cell within radius metres of en (a soft via, or a hard via that landed on something impassable)"""
        i, j = self.ij(en); r = int(math.ceil(radius / CELL))
        H, W = self.shape
        best = None
        for di in range(-r, r + 1):
            for dj in range(-r, r + 1):
                ii, jj = i + di, j + dj
                if not (0 <= ii < H and 0 <= jj < W) or di * di + dj * dj > r * r: continue
                c = self.cost[ii, jj] * (1 + 0.02 * (di * di + dj * dj))
                if np.isfinite(c) and (best is None or c < best[0]): best = (c, (ii, jj))
        return best[1] if best else None

    def path_between(self, a, b, C=None):
        """A* over the 8-connected lattice, edge = step length x mean cell cost"""
        H, W = self.shape; C = self.cost if C is None else C
        steps = [(-1, 0, 1.0), (1, 0, 1.0), (0, -1, 1.0), (0, 1, 1.0), (-1, -1, 1.4142), (-1, 1, 1.4142), (1, -1, 1.4142), (1, 1, 1.4142)]
        cmin = 0.8 * CELL
        h = lambda p: math.hypot(p[0] - b[0], p[1] - b[1]) * cmin
        g = {a: 0.0}; prev = {}; pq = [(h(a), a)]; done = set()
        while pq:
            _, u = heapq.heappop(pq)
            if u in done: continue
            if u == b: break
            done.add(u)
            for di, dj, L in steps:
                v = (u[0] + di, u[1] + dj)
                if not (0 <= v[0] < H and 0 <= v[1] < W) or v in done: continue
                cv = C[v]
                if not np.isfinite(cv): continue
                nd = g[u] + L * CELL * 0.5 * (C[u] + cv)
                if nd < g.get(v, np.inf): g[v] = nd; prev[v] = u; heapq.heappush(pq, (nd + h(v), v))
        if b not in g: return None, np.inf
        out = [b]
        while out[-1] != a: out.append(prev[out[-1]])
        return out[::-1], g[b]


def densify(P, step):
    P = np.asarray(P, float)
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
    s = np.arange(0, d[-1] + 1e-9, step)
    return np.c_[np.interp(s, d, P[:, 0]), np.interp(s, d, P[:, 1])], s, d[-1]


def smooth_line(P, fixed, iters=6, closed=True):
    """light smoothing of a lattice path (removes the 45-degree staircase); fixed indices (hard vias) don't move"""
    P = P.copy(); fx = np.zeros(len(P), bool); fx[list(fixed)] = True
    for _ in range(iters):
        Q = P.copy()
        if closed: Q = (np.roll(P, 1, 0) + 2 * P + np.roll(P, -1, 0)) / 4
        else: Q[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4
        Q[fx] = P[fx]; P = Q
    return P


def bend_angle(Q, m, near, far, closed=True):
    """total heading change (radians, 0..pi) of the line around vertex m: the direction it runs from `far` to `near`
    vertices before m, against the direction from `near` to `far` vertices after"""
    n = len(Q)
    ix = (lambda j: j % n) if closed else (lambda j: min(max(j, 0), n - 1))
    u, v = Q[ix(m - near)] - Q[ix(m - far)], Q[ix(m + far)] - Q[ix(m + near)]
    return math.acos(max(-1.0, min(1.0, float(u @ v) / (math.hypot(*u) * math.hypot(*v) + 1e-9))))


def pull_to_paths(P, features, meta, reach=3.0):
    """move each point of a park-path line on to the nearest mapped path or drive within reach (metres), easing in and
    out where the line leaves the paths. P is in OS metres."""
    from shapely import STRtree, LineString, Point
    lines = [LineString([(p[0] + meta['E0'], meta['N0'] - p[2]) for p in r['p']]) for r in features.get('roads', [])
             if (r.get('k') in PATHS or r.get('k') == 'service') and len(r['p']) > 1]
    tree = STRtree(lines); D = np.zeros_like(P); hit = np.zeros(len(P))
    H = np.roll(P, -3, 0) - np.roll(P, 3, 0); H /= np.hypot(*H.T)[:, None] + 1e-9
    for i, p in enumerate(P):
        q = Point(p); best = None
        for k in tree.query(q.buffer(reach)):                   # only a path that runs the way the line runs: not a side path at a junction
            l = lines[k]; t = l.project(q); c, a, b = l.interpolate(t), l.interpolate(max(0, t - 1.5)), l.interpolate(min(l.length, t + 1.5))
            d, L = c.distance(q), math.hypot(b.x - a.x, b.y - a.y)
            if d > reach or L < 0.1 or t < 0.05 or t > l.length - 0.05: continue
            along = abs((b.x - a.x) * H[i, 0] + (b.y - a.y) * H[i, 1]) / L
            if along > 0.8 and (best is None or d < best[0]): best = (d, c.x - p[0], c.y - p[1])
        if best: D[i] = best[1:]; hit[i] = 1
    # where no path fits (rounding a corner between two of them) the shift runs on evenly from one side to the other
    ok = np.where(hit > 0)[0]
    if not len(ok): return P
    n = len(P); gap = np.abs(np.arange(n)[:, None] - ok[None]); near = np.minimum(gap, n - gap).min(1)
    S = np.c_[np.interp(np.arange(n), ok, D[ok, 0], period=n), np.interp(np.arange(n), ok, D[ok, 1], period=n)]
    Q = P + S * np.clip(1 - (near - 4) / 6, 0, 1)[:, None]
    # a short bump off the path and back (the first metres of a side path): if the path itself runs straight across, so do we
    for u, v in zip(ok, np.r_[ok[1:], ok[0] + n]):
        if not 1 < v - u <= 16: continue
        A, B = Q[u], Q[v % n]; mid = [Point(A + (B - A) * t) for t in (0.25, 0.5, 0.75)]
        if all(tree.query_nearest(m, max_distance=0.8).size for m in mid):
            for i in range(u + 1, v): Q[i % n] = A + (B - A) * (i - u) / (v - u)
    return Q


def relax_corners(P, rmin, closed=True, iters=4000, pins=()):
    """ease every bend tighter than rmin by local smoothing on a 1 m resampling. Radius is measured the way the game
    measures it for cornering speed: heading change from the 5 m before to the 5 m after, R = 5 / change.
    Pins (junctions visited twice) hold one vertex of each pass near the junction point: a straight-through pass stays
    on it, a pass that turns there is free to round its bend (a hairpin at a junction starts bending well before it).
    Runs until no bend is tighter than rmin (a sharp hairpin takes a few thousand of these light passes)."""
    Q, _, _ = densify(np.vstack([P, P[:1]]) if closed else P, 1.0)
    if closed: Q = Q[:-1]
    n = len(Q); k = 5; idx = np.arange(n)
    fixed = np.zeros(n, bool)
    if not closed: fixed[0] = fixed[-1] = True
    held = []
    for pin in np.asarray(pins, float).reshape(-1, 2):
        d = np.hypot(*(Q - pin).T); near = np.where(d < 4.0)[0]
        for g in np.split(near, np.where(np.diff(near) > 3)[0] + 1) if len(near) else []:
            m = g[np.argmin(d[g])]; Q[m] = pin
            # a pass that goes over the junction stays on it; one that turns there (more than 50 degrees, measured
            # 20-30 m either side) is left to round its bend at rmin, which takes it off the point (gates.py judges
            # how far against what the bend needs), but never more than 15 m
            turn = math.degrees(bend_angle(Q, m, 20, 30, closed))
            held.append((m, pin, 1.5 if turn < 50 else 15.0))
    ia = (idx - k) % n if closed else np.clip(idx - k, 0, n - 1)
    ic = (idx + k) % n if closed else np.clip(idx + k, 0, n - 1)
    for _ in range(iters):
        a, c = Q[ia], Q[ic]
        h1 = np.arctan2(*(Q - a).T); h2 = np.arctan2(*(c - Q).T)
        dh = np.abs((h2 - h1 + np.pi) % (2 * np.pi) - np.pi)
        # by real distance, not by vertex count: smoothing bunches the vertices up round a bend
        half = (np.hypot(*(Q - a).T) + np.hypot(*(c - Q).T)) / 2
        R = np.where(dh > 1e-6, half / np.maximum(dh, 1e-9), np.inf)
        if not closed: R[:k] = R[-k:] = np.inf
        bad = R < rmin
        if not bad.any(): break
        w = (np.convolve(np.r_[bad[-5:], bad, bad[:5]], np.ones(11), 'same')[5:-5] > 0) if closed else ndi.binary_dilation(bad, iterations=5)
        w &= ~fixed
        nb = (np.roll(Q, 1, 0) + np.roll(Q, -1, 0)) / 2 if closed else np.vstack([Q[:1], (Q[:-2] + Q[2:]) / 2, Q[-1:]])
        Q[w] = Q[w] * 0.5 + nb[w] * 0.5
        for m, pin, lim in held:
            v = Q[m] - pin; L_ = math.hypot(*v)
            if L_ > lim: Q[m] = pin + v * (lim / L_)
    return Q


def snap(order, georef, kind='xc', overrides=(), sigma=None, features=None, meta=None, dtm=None, dsm=None, origin=None,
         soft_every=150.0, closed=True):
    trail = np.asarray(order['best']['trail_en'], float)
    gap = float(np.hypot(*(trail[-1] - trail[0])))
    if closed and gap > 2.0:
        # a loop whose drawing doesn't quite join up (a short spur into the finish missed by the extractor): close it
        # with a straight chord, so the last leg goes straight back to the start instead of retracing the drawing
        trail = np.vstack([trail, trail[:1]])
    # a user correction replaces the drawing where it applies: each via point is spliced into the drawn line at its
    # place along it (so the corridor follows the correction, not the map's sketch)
    def along(P, q):
        best = None; acc = 0.0
        for k in range(len(P) - 1):
            a_, b_ = P[k], P[k + 1]; v = b_ - a_; l2 = float(v @ v) or 1e-9
            t = max(0.0, min(1.0, float((q - a_) @ v) / l2)); dist = float(np.hypot(*(a_ + v * t - q)))
            if best is None or dist < best[0]: best = (dist, k, acc + t * math.sqrt(l2))
            acc += math.sqrt(l2)
        return best
    if overrides:
        # consecutive vias (within 250 m of each other along the line) are one correction: the drawn stretch between
        # where the first and the last of them project is replaced by the vias themselves
        pos = sorted(((along(trail, np.array(o['en'], float))[2], o) for o in overrides), key=lambda t: t[0])
        groups = []
        for sv, o in pos:
            if groups and sv - groups[-1][-1][0] < 250: groups[-1].append((sv, o))
            else: groups.append([(sv, o)])
        cum = np.r_[0, np.cumsum(np.hypot(*np.diff(trail, axis=0).T))]
        out, k = [], 0
        for g in groups:
            s_a, s_b = g[0][0], g[-1][0]
            while k < len(trail) and cum[k] <= s_a: out.append(trail[k]); k += 1
            out += [np.array(o['en'], float) for _, o in g]
            while k < len(trail) and cum[k] < s_b: k += 1          # drop the drawn vertices the correction replaces
        out += list(trail[k:])
        trail = np.array(out)
    # a street map's own line cuts the corners of the path it follows, so a path course gets a looser pull to the drawing
    sigma = sigma or 10.0 if kind == 'gravel' else sigma or max(5.0, min(10.0, float(georef.get('residual', {}).get('median_shift_m') or 6.0)))
    lat = Lattice(trail, kind, sigma, features, meta, dtm, dsm, origin)
    dense, s, L = densify(trail, 2.0)
    # hard vias: letters (in sequence), junctions visited twice (each visit), overrides - placed by position along the trail
    hard = []
    seq = order['sequence']; letters = {k: v['en'] for k, v in order['letters'].items()}
    pos_used = 0.0
    for name in seq:
        p = np.array(letters[name]); dd = np.hypot(*(dense - p).T); dd[s < pos_used - 1] = np.inf
        k = int(np.argmin(dd)); hard.append((s[k], p, name)); pos_used = s[k]
    for j in order['best'].get('junctions_twice', []):
        p = np.array(j['en']); dd = np.hypot(*(dense - p).T)
        for k in np.where(dd < 15)[0]:
            if not any(abs(s[k] - h[0]) < 40 for h in hard if h[2] == j['name']): hard.append((s[k], p, j['name']))
    for o in overrides:
        p = np.array(o['en']); k = int(np.argmin(np.hypot(*(dense - p).T))); hard.append((s[k], p, 'via:' + o.get('reason', '')))
    hard.sort(key=lambda t: t[0])
    # soft vias every soft_every metres between the hard ones
    vias = []
    corner_s = []
    for p in order['best'].get('corners', []): corner_s.append(float(s[int(np.argmin(np.hypot(*(dense - np.array(p, float)).T)))]))
    corner_s.sort()
    for (sa, pa, na), (sb, pb, nb) in zip(hard, hard[1:] + ([(hard[0][0] + L, hard[0][1], hard[0][2])] if closed else [])):
        vias.append(('hard', pa, na, sa))
        # the drawing's own corners (corners.py) are visited one by one; between them, a via every soft_every metres
        cs = [c for c in corner_s if sa + 8 < c < sb - 8]
        marks_ = [sa] + cs + [sb]
        ss_all = []
        for c0, c1 in zip(marks_[:-1], marks_[1:]):
            if kind == 'gravel':                               # aim at the middle of each drawn stretch; the path decides its own corners
                n = int((c1 - c0) // soft_every) + 1
                if c1 - c0 > 30: ss_all += [c0 + (c1 - c0) * (q + 0.5) / n for q in range(n)]
                continue
            n = int((c1 - c0) // soft_every)
            ss_all += [c0 + (c1 - c0) * q / (n + 1) for q in range(1, n + 1)] + ([c1] if c1 != sb else [])
        for ss in ss_all:
            vias.append(('soft', dense[int(np.argmin(np.abs(s - (ss % L))))], '', ss))
    if not closed: vias.append(('hard', hard[-1][1], hard[-1][2], hard[-1][0]))
    cells = []
    for kind_, p, name, sv in vias:
        c = lat.nearest_open(p, sigma + 5 if kind_ == 'soft' else 4.0)
        if c is None: raise SystemExit(f'no rideable ground near {"via " + name if name else "the drawn line"} at {p.round(1).tolist()}')
        cells.append((c, kind_, name, sv))
    if closed: cells.append(cells[0][:3] + (cells[0][3] + L,))
    def leg_ks(sa, sb):
        return np.where(((s >= sa - 10) & (s <= sb + 10)) | ((s + L >= sa - 10) & (s + L <= sb + 10)) if closed else (s >= sa - 10) & (s <= sb + 10))[0]

    if kind == 'gravel':
        # a guide point can land on the first metres of a side path and put a bump in the line: leave out every one the
        # line doesn't need, i.e. where going straight past it stays within 8 m of going through it
        i = 1
        while i < len(cells) - 1:
            (a, _, _, sa), (m, km_, _, sm), (b, _, _, sb) = cells[i - 1:i + 2]
            if km_ == 'soft':
                C = lat.leg_cost(dense[leg_ks(sa, sb)])
                p1, p2, q = lat.path_between(a, m, C)[0], lat.path_between(m, b, C)[0], lat.path_between(a, b, C)[0]
                if p1 and p2 and q:
                    far = np.min(np.hypot(*(np.array(p1 + p2)[:, None] - np.array(q)[None]).transpose(2, 0, 1)), axis=1).max() * CELL
                    if far < 8: del cells[i]; continue
            i += 1
    path, fixed, total = [], [], 0.0
    for (a, ka, na, sa), (b, kb, nb, sb) in zip(cells[:-1], cells[1:]):
        ks = leg_ks(sa, sb)
        seg, cost = lat.path_between(a, b, lat.leg_cost(dense[ks]) if len(ks) >= 2 else None)
        if seg is None: raise SystemExit(f'no rideable way from {na or "a soft via"} to {nb or "the next soft via"}')
        if ka == 'hard': fixed.append(len(path))
        path += seg[:-1]
        total += cost
    if not closed: path.append(cells[-1][0]); fixed.append(len(path) - 1)
    if kind == 'gravel':                                      # cut any short way up a side path and back (under about 30 m)
        out, i = [], 0
        while i < len(path):
            out.append(path[i])
            back = [j for j in range(i + 4, min(i + 16, len(path))) if math.hypot(path[j][0] - path[i][0], path[j][1] - path[i][1]) < 1.6]
            i = back[-1] if back else i + 1
        path, fixed = out, []
    P = np.array([lat.en(c) for c in path])
    P = smooth_line(P, fixed, closed=closed)
    if kind == 'gravel': P = smooth_line(pull_to_paths(P, features, meta), [], 2, closed=closed)
    pins = []
    for j in order['best'].get('junctions_twice', []):
        c = lat.nearest_open(np.array(j['en'], float), 4.0)
        if c: pins.append(lat.en(c))
    P = relax_corners(P, {'road': 10.0, 'gravel': 5.0}.get(kind, 7.0), closed, pins=pins)   # a little above the gate (XC 6 m, road 10 m, path 4.5 m)
    out, s2, L2 = densify(np.vstack([P, P[:1]]) if closed else P, 2.0)
    if closed: out = out[:-1]
    marks = {}
    for name in seq:
        p = np.array(letters[name]); marks[name] = out[int(np.argmin(np.hypot(*(out - p).T)))].round(1).tolist()
    dev = lat.d[tuple(np.array([lat.ij(e) for e in out]).T)]
    return {'closed': closed, 'kind': kind, 'sigma_m': sigma, 'length_m': round(float(L2), 1), 'en': out.round(2).tolist(),
            'letters': marks, 'junctions': [{'name': j['name'], 'en': j['en']} for j in order['best'].get('junctions_twice', [])],
            'overrides': list(overrides), 'drawn_length_m': round(float(L), 1), 'closing_chord_m': round(gap, 1) if closed and gap > 2 else 0,
            'deviation_m': {'p50': round(float(np.percentile(dev, 50)), 1), 'p95': round(float(np.percentile(dev, 95)), 1), 'max': round(float(dev.max()), 1)},
            'canopy_off_path_pct': round(float(np.mean([lat.canopy[lat.ij(e)] and not lat.path[lat.ij(e)] for e in out]) * 100), 1)}


def main(argv=None):
    meta = json.load(open(AREA['out'] / 'meta.json'))
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--order', required=True); ap.add_argument('--georef', required=True)
    ap.add_argument('--kind', default='xc'); ap.add_argument('--open', action='store_true', help='point to point (default: a loop)')
    ap.add_argument('--via', action='append', default=[], help='"E,N:reason" - a point the line must pass (a user correction)')
    ap.add_argument('--sigma', type=float)
    ap.add_argument('--features', default=AREA['out'] / 'features.json')
    ap.add_argument('--dtm', default=AREA['raw'] / 'dtm_1m.npy'); ap.add_argument('--dsm', default=AREA['raw'] / 'dsm_1m.npy')
    ap.add_argument('--origin', nargs=2, type=float, default=(meta['Emin'], meta['Nmax']))
    ap.add_argument('--out', required=True)
    a = ap.parse_args(argv)
    ov = []
    for v in a.via:
        xy, _, why = v.partition(':'); e, n = (float(t) for t in xy.split(',')); ov.append({'en': [e, n], 'reason': why or 'user via', 'source': 'user'})
    res = snap(json.load(open(a.order)), json.load(open(a.georef)), a.kind, ov, a.sigma, json.load(open(a.features)), meta,
               a.dtm, a.dsm, a.origin, closed=not a.open)
    json.dump(res, open(a.out, 'w'))
    print(f"snapped {res['kind']} line: {res['length_m']:.0f} m (drawn {res['drawn_length_m']:.0f} m), sigma {res['sigma_m']} m; "
          f"from the drawn line p50 {res['deviation_m']['p50']} m, p95 {res['deviation_m']['p95']} m, max {res['deviation_m']['max']} m; "
          f"canopy off path {res['canopy_off_path_pct']} %")
    return 0


if __name__ == '__main__':
    sys.exit(main())
