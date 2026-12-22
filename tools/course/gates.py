"""Quality gates for a built course line (docs/course-pipeline.md section 2.5).

Runs on the line exactly as the game sees it (features.json, local metres: x = E - E0, z = N0 - N, y = height) and
reports pass / warn / fail per gate. A fail must be fixed before the user is shown anything; warns go into the
approval pack with their reason.

  python3 -I tools/course/gates.py --line xc --kind xc --stated-m 2000 --junction B
  python3 -I tools/course/gates.py --line route --kind road
  python3 -I tools/course/gates.py --course thornes          (reads src/courses/thornes.json for line/kind/topology)

Exit status: 0 = no fails, 1 = at least one fail, 2 = bad input.
"""
import argparse, json, math, os, sys
import numpy as np
from scipy.spatial import cKDTree

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from area import AREA   # noqa: E402  (which world box: tools/areas/<HORBURY_AREA>.json, default wakefield)

# thresholds per kind: (pass, warn); above warn = fail. Grades in %, distances in metres.
# Road courses ride real roads: a steep road or a tight junction is what it is, so those only warn (a fail there
# means a data fault, e.g. a bridge dipping into the river below it).
LIMITS = {
    'xc':   {'grade50': (15, 20), 'grade10': (22, 28), 'radius': (6, 4), 'trees100': (2, 5)},
    'road': {'grade50': (10, 25), 'grade10': (15, 30), 'radius': (10, 4), 'trees100': (2, 5)},
}
LIMITS['mtb'] = LIMITS['xc']
LIMITS['gravel'] = {**LIMITS['xc'], 'grade50': (12, 18), 'radius': (4.5, 3)}      # park paths: the bends are where the path has them


def resample(pts, step=2.0, closed=True):
    """pts [[x,y,z],...] -> arrays (s, x, y, z) every `step` metres along the 2-D line"""
    P = np.asarray(pts, float)
    if closed and np.hypot(*(P[0, [0, 2]] - P[-1, [0, 2]])) > 0.05:
        P = np.vstack([P, P[:1]])
    d = np.r_[0, np.cumsum(np.hypot(np.diff(P[:, 0]), np.diff(P[:, 2])))]
    s = np.arange(0, d[-1], step)
    return s, np.interp(s, d, P[:, 0]), np.interp(s, d, P[:, 1]), np.interp(s, d, P[:, 2]), float(d[-1])


def grade_max(s, y, window, closed):
    """steepest |grade| (%) over `window` metres, and where (lap metres)"""
    L = s[-1] + (s[1] - s[0])
    a, b = s - window / 2, s + window / 2
    if closed:
        ya, yb = np.interp(a % L, s, y, period=L), np.interp(b % L, s, y, period=L)
    else:
        ok = (a >= 0) & (b <= s[-1]); a, b = a[ok], b[ok]
        ya, yb = np.interp(a, s, y), np.interp(b, s, y)
        s = s[ok]
    g = (yb - ya) / window * 100
    if not len(g): return 0.0, 0.0, 0.0, 0.0
    i, j = int(np.argmax(g)), int(np.argmin(g))
    return float(g[i]), float(s[i]), float(g[j]), float(s[j])


def seg_cross(p1, p2, p3, p4):
    d = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    d1, d2, d3, d4 = d(p3, p4, p1), d(p3, p4, p2), d(p1, p2, p3), d(p1, p2, p4)
    return (d1 * d2 < 0) and (d3 * d4 < 0)


def self_crossings(x, z, s, closed, skip=10.0):
    """segment intersections between parts of the line more than `skip` metres apart along it"""
    n = len(x); P = np.c_[x, z]
    segs = n if closed else n - 1
    tree = cKDTree(P)
    out = []
    L = s[-1] + (s[1] - s[0])
    for i in range(segs):
        a, b = P[i], P[(i + 1) % n]
        for j in tree.query_ball_point((a + b) / 2, r=6.0):
            if j <= i + 1 or (closed and i == 0 and j >= n - 1): continue
            ds = abs(s[j] - s[i]); ds = min(ds, L - ds) if closed else ds
            if ds < skip: continue
            if j >= segs: continue
            c, e = P[j], P[(j + 1) % n]
            if seg_cross(a, b, c, e):
                out.append((float(s[i]), float(s[j]), float((a[0] + c[0]) / 2), float((a[1] + c[1]) / 2)))
    return out


def near_passes(x, z, s, closed, apart_along=60.0, within=8.0):
    """places where the line comes back within `within` m of itself after > apart_along m: returns runs
    [(s_from, s_to, s_other, min_gap)]"""
    P = np.c_[x, z]; L = s[-1] + (s[1] - s[0])
    tree = cKDTree(P)
    hits = []
    for i, p in enumerate(P):
        best = None
        for j in tree.query_ball_point(p, r=within):
            ds = abs(s[j] - s[i]); ds = min(ds, L - ds) if closed else ds
            if ds > apart_along:
                g = float(np.hypot(*(P[j] - p)))
                if best is None or g < best[0]: best = (g, j)
        if best: hits.append((i, best[1], best[0]))
    runs, cur = [], None
    for i, j, g in hits:
        if cur and i - cur[1] <= 2: cur[1] = i; cur[3] = min(cur[3], g)
        else:
            if cur: runs.append(cur)
            cur = [i, i, j, g]
    if cur: runs.append(cur)
    # each pass shows up twice (A near B, B near A): keep the one that comes first along the lap
    out = []
    for a, b, j, g in runs:
        if s[j] > s[a]: out.append((float(s[a]), float(s[b]), float(s[j]), g))
    return out


def corner_radius(x, z, s, half=5.0, closed=True):
    """radius at every sample the way the game measures it for cornering speed (Route.buildCornerLimits): heading
    change from the 5 m before to the 5 m after, R = 5 / |change|. Ends of an open line read as straight."""
    step = s[1] - s[0]; k = max(1, int(round(half / step))); n = len(x); i = np.arange(n)
    ia, ic = ((i - k) % n, (i + k) % n) if closed else (np.clip(i - k, 0, n - 1), np.clip(i + k, 0, n - 1))
    h1 = np.arctan2(x - x[ia], z - z[ia]); h2 = np.arctan2(x[ic] - x, z[ic] - z)
    dh = np.abs((h2 - h1 + np.pi) % (2 * np.pi) - np.pi)
    R = np.where(dh > 1e-6, half / np.maximum(dh, 1e-9), np.inf)
    if not closed: R[:k] = R[-k:] = np.inf
    return R


def bend(x, z, m, near, far, closed=True):
    """total heading change (degrees, 0..180) of the line around sample m: the direction it runs from `far` to `near`
    samples before m, against the direction from `near` to `far` samples after (the whole bend, however rounded)"""
    n = len(x)
    ix = (lambda j: j % n) if closed else (lambda j: min(max(j, 0), n - 1))
    a, b, c, d = ix(m - far), ix(m - near), ix(m + near), ix(m + far)
    u = np.array([x[b] - x[a], z[b] - z[a]]); v = np.array([x[d] - x[c], z[d] - z[c]])
    return math.degrees(math.acos(max(-1.0, min(1.0, float(u @ v) / (np.hypot(*u) * np.hypot(*v) + 1e-9)))))


def judge(value, lim, lower_is_better=True):
    p, w = lim
    if lower_is_better: return 'pass' if value <= p else 'warn' if value <= w else 'fail'
    return 'pass' if value >= p else 'warn' if value >= w else 'fail'


def run(features, line, kind='xc', topology='loop', stated_m=None, width=None, junctions=(), lap_test=None, stated_lead_m=None):
    if line not in features and line not in (features.get('courses') or {}):
        raise SystemExit(f'no line "{line}" in features')
    R = (features.get('courses') or {}).get(line) or features[line]
    if not R.get('lead'): return check(features, R, line, kind, topology, stated_m, width, junctions, lap_test)
    # a start section ridden once, then the lap: check the lap as a loop, and the start section as a line of its own
    k = R['lead']; cut = lambda a, b: {**{q: v for q, v in R.items() if q not in ('lead', 'leadLen', 'centre')}, 'pts': R['pts'][a:b]}
    rep = check(features, cut(k, None), line, kind, 'loop', stated_m, width, junctions, lap_test)
    st = check(features, cut(0, k + 1), line, kind, 'p2p', stated_lead_m, width, (), None)
    drop = ('Self-crossing', 'Close parallel')
    rep['gates'] += [{**g, 'gate': 'Start section: ' + g['gate']} for g in st['gates'] if not g['gate'].startswith(drop)]
    # it should reach the lap once, at its end: any earlier touch would be a crossing nobody drew
    P = np.asarray(R['pts'], float); lap = cKDTree(P[k:][:, [0, 2]]); w = rep['width_m']
    d, _ = lap.query(P[:k][:, [0, 2]]); on = np.where(d < w + 1)[0]
    runs = np.split(on, np.where(np.diff(on) > 5)[0] + 1) if len(on) else []
    s = np.r_[0, np.cumsum(np.hypot(np.diff(P[:k + 1, 0]), np.diff(P[:k + 1, 2])))]
    rep['gates'].append({'gate': 'Start section: joins the lap', 'status': 'pass' if len(runs) == 1 and runs[0][-1] >= k - 2 else 'fail',
                         'value': f'{len(runs)}x', 'detail': '; '.join(f'meets the lap at {s[r[0]]:.0f} m' for r in runs) or 'never reaches the lap'})
    rep['lead_m'] = st['length_m']
    return rep


def check(features, R, line, kind, topology, stated_m, width, junctions, lap_test):
    closed = topology == 'loop'
    lim = LIMITS.get(kind, LIMITS['road'])
    width = width or R.get('width') or (5.0 if kind != 'road' else 6.0)
    s, x, y, z, L = resample(R['pts'], 2.0, closed)
    G = []   # (gate, status, value, detail)

    g50 = grade_max(s, y, 50, closed); g10 = grade_max(s, y, 10, closed)
    v50 = max(abs(g50[0]), abs(g50[2])); v10 = max(abs(g10[0]), abs(g10[2]))
    G.append(('Sustained grade (50 m)', judge(v50, lim['grade50']), f'{v50:.1f} %',
              f'up {g50[0]:.1f} % at {g50[1]:.0f} m, down {g50[2]:.1f} % at {g50[3]:.0f} m'))
    G.append(('Peak grade (10 m)', judge(v10, lim['grade10']), f'{v10:.1f} %',
              f'up {g10[0]:.1f} % at {g10[1]:.0f} m, down {g10[2]:.1f} % at {g10[3]:.0f} m'))

    # self-crossings: allowed only at a declared junction (a mark with that letter, or x,z given)
    J = []
    marks = {m.get('l'): (m['x'], m['z']) for m in (R.get('marks') or []) if 'x' in m}
    for j in junctions:
        if j in marks: J.append(marks[j])
        else:
            try: J.append(tuple(float(v) for v in j.split(',')))
            except ValueError: raise SystemExit(f'junction {j}: not a mark on this line, and not "x,z"')
    X = self_crossings(x, z, s, closed)
    undeclared = [c for c in X if not any(math.hypot(c[2] - jx, c[3] - jz) < 12 for jx, jz in J)]
    G.append(('Self-crossing', 'fail' if undeclared else 'pass', str(len(undeclared)),
              '; '.join(f'{a:.0f} m crosses {b:.0f} m at ({cx:.0f}, {cz:.0f})' for a, b, cx, cz in undeclared[:5]) or
              (f'{len(X)} at declared junctions' if X else 'none')))

    # parts of the lap that come back close to each other (a junction visited twice, or two runs side by side)
    NP = near_passes(x, z, s, closed, within=width + 3)
    for jname, (jx, jz) in [(j, marks[j]) for j in junctions if j in marks]:
        # each visit to a declared junction: groups of samples within 25 m of it, more than 30 m apart along the lap
        d = np.hypot(x - jx, z - jz); idx = np.where(d < 25)[0]
        groups = np.split(idx, np.where(np.diff(s[idx]) > 30)[0] + 1) if len(idx) else []
        if closed and len(groups) > 1 and s[groups[0][0]] < 1 and s[groups[-1][-1]] > L - 30:
            groups = [np.r_[groups[-1], groups[0]]] + groups[1:-1]
        if len(groups) >= 2:
            # every visit should go through the junction. A pass that goes straight over stays on the point; one that
            # turns there rounds its bend, which takes it R (1 / cos(turn / 2) - 1) off the point at the radius limit
            # (about 2.5 m for a right angle on XC, 9 m for a hairpin), so two passes that turn at opposite corners
            # of a crossroads sit apart. Judge how far each visit strays beyond what its own bend needs: within a
            # trail width it still runs over the junction; up to four widths it has turned off early (trees or the
            # ground round the corner off before the point), which the approval pack asks about; beyond that the
            # pass has missed the junction.
            worst, parts = 0.0, []
            for g in groups[:4]:
                m = int(g[np.argmin(d[g])])
                turn = bend(x, z, m, 15, 25, closed)                # 2 m samples: 30-50 m either side (a rounded bend is long)
                allow = lim['radius'][0] * (1 / math.cos(math.radians(min(turn, 150)) / 2) - 1)
                worst = max(worst, d[m] - allow)
                parts.append(f'{s[m]:.0f} m ' + (f'turns {turn:.0f} deg, {d[m]:.1f} m off (its bend needs {allow:.1f})'
                                                 if turn > 30 else f'goes over, {d[m]:.1f} m off'))
            G.append((f'Junction {jname} visited {len(groups)}x', judge(worst, (width, 4 * width)), f'{max(worst, 0):.1f} m',
                      '; '.join(parts)))
        else:
            G.append((f'Junction {jname}', 'warn', f'{len(groups)} visit(s)', 'declared as a junction but visited once'))
    side = [p for p in NP if p[1] - p[0] > 20]
    G.append(('Close parallel passes (> 20 m)', 'warn' if side else 'pass', str(len(side)),
              '; '.join(f'{a:.0f}-{b:.0f} m runs {g:.1f} m from {o:.0f} m' for a, b, o, g in side[:4]) or 'none'))

    s1, x1, _, z1, _ = resample(R['pts'], 1.0, closed)
    R5 = corner_radius(x1, z1, s1, 5.0, closed)
    i = int(np.argmin(R5)); rmin = float(R5[i])
    if kind == 'road':
        # a road line follows mapped roads, so a tight corner is a real junction or a jog in the riding line, and the
        # game puts no cornering limit on roads: worth a look, never a reason to reject the course
        st = judge(rmin, lim['radius'], lower_is_better=False)
        G.append(('Corner radius', 'warn' if st == 'fail' else st, f'{rmin:.1f} m', f'tightest at {s1[i]:.0f} m (road: check it on the map)'))
    else:
        G.append(('Corner radius', judge(rmin, lim['radius'], lower_is_better=False), f'{rmin:.1f} m',
                  f'tightest at {s1[i]:.0f} m (taken at up to {math.sqrt(0.55 * 9.81 * rmin) * 3.6:.0f} km/h{" on grass" if kind == "xc" else ""})'))

    if stated_m:
        e = abs(L - stated_m) / stated_m * 100
        G.append(('Length vs stated', judge(e, (5, 10)), f'{L:.0f} m', f'map says {stated_m:.0f} m ({(L - stated_m) / stated_m * 100:+.1f} %)'))
    else:
        G.append(('Length', 'pass', f'{L:.0f} m', 'no stated length to compare'))

    # obstacles: buildings on the riding line, trees still standing on it, walls without a gap, water.
    # Off-road the whole taped width is the course; on a road the rider keeps left, so what matters is the riding line
    # (buildings and pavement trees at the roadside are fine; walls are cut by the game wherever they meet a road).
    from shapely.geometry import LineString, Polygon, Point
    from shapely.strtree import STRtree
    road = kind == 'road'
    cl = R.get('centre') or R['pts']
    cline = LineString([(p[0], p[2]) for p in cl] + ([(cl[0][0], cl[0][2])] if closed else []))
    rline = LineString([(p[0], p[2]) for p in R['pts']] + ([(R['pts'][0][0], R['pts'][0][2])] if closed else []))
    corridor = rline.buffer(1.2) if road else cline.buffer(width / 2 + 1.0)
    polys = []
    for b in features.get('buildings', []):
        try:
            pg = Polygon(b['p'])
            if pg.is_valid and not pg.is_empty: polys.append(pg)
        except Exception: pass
    tree = STRtree(polys)
    hit = [polys[k] for k in tree.query(corridor, predicate='intersects')]
    G.append(('Buildings on the line', 'fail' if hit else 'pass', str(len(hit)),
              '; '.join(f'({h.centroid.x:.0f}, {h.centroid.y:.0f})' for h in hit[:5]) or 'none'))
    T = np.asarray(features.get('trees') or np.zeros((0, 5)), float)
    if len(T):
        tt = cKDTree(T[:, [0, 2]])
        lt = cKDTree(np.c_[x, z])
        dd, _ = lt.query(T[:, [0, 2]], distance_upper_bound=1.5 if road else width / 2 + 0.5)
        on = T[np.isfinite(dd)]
        # a trunk in the taped lane (off-road) or within 1.5 m of the riding line (road): the rider would hit it
        G.append(('Trees on the line', 'fail' if len(on) else 'pass', str(len(on)),
                  '; '.join(f'({t[0]:.0f}, {t[2]:.0f}) {t[3]:.0f} m tall' for t in on[:5]) or 'none'))
    if road:
        G.append(('Walls crossed without a gap', 'pass', '-', 'not needed: the game cuts walls where they meet a road'))
    else:
        walls = [LineString([(p[0], p[-1]) for p in w['p']]) for w in features.get('walls', []) if len(w.get('p', [])) >= 2]
        wc = [w for w in walls if w.crosses(cline)]
        G.append(('Walls crossed without a gap', 'pass' if not wc else 'warn' if len(wc) <= 3 else 'fail', str(len(wc)),
                  '; '.join(f'({w.intersection(cline).centroid.x:.0f}, {w.intersection(cline).centroid.y:.0f})' for w in wc[:5]) or 'none'))
    wet = 0
    for w in features.get('water', []):
        try:
            rings = w['p'] if isinstance(w['p'][0][0], (list, tuple)) else [w['p']]
            pg = Polygon(rings[0], rings[1:])
            if pg.is_valid and pg.intersects(cline): wet += 1
        except Exception: pass
    G.append(('Water crossed', 'pass' if not wet else ('warn' if kind == 'road' else 'fail'), str(wet),
              'check each is a bridge' if wet and kind == 'road' else 'none' if not wet else 'XC line goes through water'))

    if lap_test:
        lt = json.load(open(lap_test))
        worst = min(r['minKmh'] for r in lt['riders'])
        stalls = sum(r.get('stalls', 0) for r in lt['riders'])
        # the lap test's own rule (tools/qa/laptest.mjs): any stall, or a 350 W rider under 6 km/h, is a fault; a
        # light-power rider crawling up a real steep hill is physics and only warns
        strong = min((r['minKmh'] for r in lt['riders'] if r['W'] >= 350), default=99)
        st = lt.get('verdict', 'FAIL' if stalls or strong < 6 else 'WARN' if worst < 4 else 'PASS').lower()
        G.append(('Lap test (test-rider grid)', st, f'min {worst:.1f} km/h',
                  f'{len(lt["riders"])} riders, {stalls} stalls, slowest 350 W rider {strong:.1f} km/h'))
    return {'line': line, 'kind': kind, 'topology': topology, 'length_m': round(L, 1), 'width_m': width,
            'gates': [{'gate': a, 'status': b, 'value': c, 'detail': d} for a, b, c, d in G]}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--features', default=AREA['out'] / 'features.json')
    ap.add_argument('--course', help='course id: read line, kind and topology from src/courses/<id>.json')
    ap.add_argument('--line'); ap.add_argument('--kind', default=None); ap.add_argument('--topology', default=None)
    ap.add_argument('--stated-lead-m', type=float, help='stated length of the start section, if the course has one')
    ap.add_argument('--stated-m', type=float); ap.add_argument('--width', type=float)
    ap.add_argument('--junction', action='append', default=[], help='mark letter on the line, or "x,z" (local metres)')
    ap.add_argument('--lap-test', help='JSON written by tools/qa/laptest.js')
    ap.add_argument('--json', help='write the report here')
    a = ap.parse_args(argv)
    line, kind, topo = a.line, a.kind, a.topology
    if a.course:
        spec = json.load(open(os.path.join(ROOT, 'src/courses', a.course + '.json')))
        line = line or spec['world']['line']; kind = kind or spec.get('kind', 'road'); topo = topo or spec.get('topology', 'loop')
        if spec['world'].get('from') or spec['world'].get('to'):
            print('note: this course rides part of its line; gates run on the whole line', file=sys.stderr)
    if not line: ap.error('give --line or --course')
    feats = json.load(open(a.features))
    rep = run(feats, line, kind or 'road', topo or 'loop', a.stated_m, a.width, a.junction, a.lap_test, a.stated_lead_m)
    w = max(len(g['gate']) for g in rep['gates'])
    print(f"{rep['line']} ({rep['kind']}, {rep['topology']}): {rep['length_m']:.0f} m")
    for g in rep['gates']:
        print(f"  {g['status'].upper():4}  {g['gate']:<{w}}  {g['value']:>10}   {g['detail']}")
    if a.json:
        json.dump(rep, open(a.json, 'w'), indent=1)
    return 1 if any(g['status'] == 'fail' for g in rep['gates']) else 0


if __name__ == '__main__':
    sys.exit(main())
