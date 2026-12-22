"""Build step: turn a snapped course line (snap.py trace.json) into a rideable course in an area's world data
(docs/course-pipeline.md 2.4). Generalises tools/add_xc_course.py.

 - features.courses[id]: the riding line every 2 m with LiDAR DTM heights (3 m footprint, lightly smoothed), the
   checkpoint marks, surface and side; the app finds it through the course spec's world.line (= id)
 - a road record (k "xc", 5 m) so the renderer draws worn grass with a racing line and conforms the terrain
 - clearing: trees standing on the course go, crowns beside it are cut back to overhang the tape by <= 0.5 m,
   walls and fences that cross it get a gap

  python3 -I tools/course/build.py --trace trace.json --id thornes-auto --name "Thornes Park XC" \\
        --features src/data/features.json --out DRAFT_DIR/features.json

Drafts are built into a copy of the area data (--out), never into src/data, until the user has approved them.
"""
import argparse, json, math, os, sys, time
import numpy as np
from shapely.geometry import LineString, Point

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.dirname(HERE)]
import build_features as B   # noqa: E402  (LiDAR sampling, resampling, smoothing helpers)

r1 = lambda v: round(float(v), 1)


def build(f, trace, cid, name, width=5.0, surface='grass', alias=None, lead=None):
    """lead: trace of a start section ridden once before the lap (its last point is where it meets the lap)"""
    E0, N0 = B.E0, B.N0
    nlead = 0
    if lead:
        rmin = 10.0 if trace.get('kind') == 'road' else 7.0
        head, ring = join_lead(lead['en'], trace['en'], rmin=rmin)
        trace = {**trace, 'en': ring.tolist(), 'letters': {k: v for k, v in trace['letters'].items() if k != 'Start'}}
    closed = trace['closed']
    en = np.asarray(trace['en'], float)
    xz0 = np.c_[en[:, 0] - E0, N0 - en[:, 1]]
    xz, L = B.resample(xz0, 2.0, closed=closed)
    if closed and 'Start' in trace['letters']:
        s0 = trace['letters']['Start']; p0 = (s0[0] - E0, N0 - s0[1])
        xz = np.roll(xz, -int(np.argmin(np.hypot(xz[:, 0] - p0[0], xz[:, 1] - p0[1]))), axis=0)
    ends = None
    if lead:                                                  # the lead-in goes in front; the line then closes on the lap line
        hz, _ = B.resample(np.vstack([np.c_[head[:, 0] - E0, N0 - head[:, 1]], xz[:1]]), 2.0, closed=False)
        nlead = len(hz) - 1; xz = np.vstack([hz[:-1], xz]); closed = False
        ends = xz[nlead:nlead + 1]
    nx = np.roll(xz[:, 1], -1) - np.roll(xz[:, 1], 1); nz = -(np.roll(xz[:, 0], -1) - np.roll(xz[:, 0], 1))
    if not closed: nx[0], nz[0], nx[-1], nz[-1] = nx[1], nz[1], nx[-2], nz[-2]
    nl = np.hypot(nx, nz) + 1e-9; nx /= nl; nz /= nl
    y = (B.ground(xz[:, 0], xz[:, 1]) * 2 + B.ground(xz[:, 0] + nx * 1.2, xz[:, 1] + nz * 1.2)
         + B.ground(xz[:, 0] - nx * 1.2, xz[:, 1] - nz * 1.2)) / 4
    y = B.ma_smooth(y, 3, closed=closed)
    pts = [[r1(x), round(float(yy), 2), r1(z)] for (x, z), yy in zip(xz, y)]
    # where the course passes over itself, the second pass sits 2 cm higher so the strips do not flicker
    S = np.r_[0, np.cumsum(np.hypot(*np.diff(xz, axis=0).T))]
    for i in range(len(xz)):
        d = np.hypot(xz[:i, 0] - xz[i, 0], xz[:i, 1] - xz[i, 1])
        if lead and len(d) and d.min() < 1.3: continue        # the stretch the start section shares with the lap: one strip
        if len(d) and ((d < width + 1) & (S[i] - S[:i] > 60)).any(): pts[i][1] = round(pts[i][1] + 0.02, 2)
    if lead:                                                  # same ground, same height, both times over the shared stretch
        lap = np.array([[p[0], p[1], p[2]] for p in pts[nlead:]])
        for i in range(nlead):
            d = np.hypot(lap[:, 0] - pts[i][0], lap[:, 2] - pts[i][2]); m = int(np.argmin(d))
            if d[m] < 1.3: pts[i][1] = round(float(lap[m, 1]), 2)
    loop_y = np.r_[y[nlead:], y[nlead:nlead + 1]] if (closed or lead) else y
    climb = float(np.clip(np.diff(loop_y), 0, None).sum())
    marks = [{'l': k, 'x': r1(v[0] - E0), 'z': r1(N0 - v[1])} for k, v in trace['letters'].items()]
    rec = {'name': name, 'len': round(float(L), 1), 'side': 'centre', 'surface': surface, 'closed': closed or bool(lead), 'pts': pts, 'marks': marks}
    if lead:
        rec['lead'] = nlead; rec['leadLen'] = round(float(np.hypot(*np.diff(np.vstack([xz[:nlead], ends]), axis=0).T).sum()), 1)
    f.setdefault('courses', {})[cid] = rec
    if alias: f[alias] = rec
    f['roads'] = [r for r in f['roads'] if not (r.get('k') == 'xc' and r.get('id', r.get('n')) in (cid, name))]
    # the strip on the ground: the lap, and the start section only as far as where it meets the lap
    f['roads'].append({'k': 'xc', 'w': width, 'n': name, 'id': cid, 'p': pts[nlead:] + ([pts[nlead]] if closed or lead else [])})
    if lead:
        own = next((i for i in range(nlead) if np.hypot(xz[nlead:, 0] - xz[i, 0], xz[nlead:, 1] - xz[i, 1]).min() < 1.0), nlead)
        f['roads'].append({'k': 'xc', 'w': width, 'n': name, 'id': cid, 'p': pts[:own + 1]})
    course = LineString([(p[0], p[2]) for p in pts + ([pts[nlead]] if closed or lead else [])])
    zone = course.buffer(width / 2 + 1.5)
    n0 = len(f['trees'])
    f['trees'] = [t for t in f['trees'] if not zone.contains(Point(t[0], t[2]))]
    bx0, bz0, bx1, bz1 = course.bounds
    keep, slim = [], 0
    for t in f['trees']:
        if bx0 - 12 < t[0] < bx1 + 12 and bz0 - 12 < t[2] < bz1 + 12:
            room = course.distance(Point(t[0], t[2])) - width / 2 + 0.5
            if room < t[4]:
                if room < max(2.2, 0.55 * t[4]): continue
                t = t[:4] + [round(room, 1)] + t[5:]; slim += 1
        keep.append(t)
    removed = n0 - len(keep)
    f['trees'] = keep
    gap = course.buffer(width / 2 + 0.8)
    walls, cut = [], 0
    for w in f.get('walls', []):
        ln = LineString([(p[0], p[2]) for p in w['p']])
        if not ln.intersects(gap): walls.append(w); continue
        cut += 1                                                 # what is left either side of the gap, heights as they were
        d = np.r_[0, np.cumsum(np.hypot(*np.diff(np.array([(p[0], p[2]) for p in w['p']], float), axis=0).T))]
        left = ln.difference(gap)
        for part in (left.geoms if hasattr(left, 'geoms') else [left]):
            if part.is_empty or part.length < 0.5: continue
            walls.append({**w, 'p': [[round(x, 1), round(float(np.interp(ln.project(Point(x, z)), d, [p[1] for p in w['p']])), 1), round(z, 1)] for x, z in part.coords]})
    f['walls'] = walls
    g = np.gradient(B.ma_smooth(y[nlead:], 5, closed=closed or bool(lead)), 2.0)
    return {**({'lead_m': rec['leadLen'], 'lead_climb_m': round(float(np.clip(np.diff(y[:nlead + 1]), 0, None).sum()), 1)} if lead else {}), 'id': cid, 'length_m': round(float(L), 1), 'points': len(pts), 'climb_m': round(climb, 1),
            'steepest_pct': [round(float(g.max() * 100), 1), round(float(g.min() * 100), 1)],
            'trees_removed': removed, 'trees_removed_per_100m': round(removed / max(L, 1) * 100, 2), 'crowns_cut': slim, 'walls_cut': cut}


def join_lead(lead_en, loop_en, on=25.0, rmin=7.0):
    """a start section ridden once, joined on to a lap that repeats. lead_en runs from the start to where it meets the
    lap; loop_en is the closed lap in the direction ridden. The rider turns on to the lap there (rounded to rmin) and
    follows it to the lap line, `on` metres further round: past the bend, so the arch over the line leaves the way in
    clear, and the last stretch of the start section lies exactly on the lap. Returns (lead-in points up to the lap
    line, lap points starting on it), both every 2 m."""
    from snap import relax_corners, densify
    loop = np.asarray(loop_en, float); lead = np.asarray(lead_en, float)
    d = np.hypot(*(loop - lead[-1]).T); j = int(np.argmin(d))
    loop, _, _ = densify(np.vstack([np.roll(loop, -j, axis=0), loop[j:j + 1]]), 2.0); loop = loop[:-1]
    k = int(round(on / 2.0))
    # where the start section first comes within 3 m of the lap it has arrived; round the corner between there and the line
    near = np.where(np.min(np.hypot(lead[:, None, 0] - loop[None, :, 0], lead[:, None, 1] - loop[None, :, 1]), axis=1) < 3.0)[0]
    head = lead[:int(near[0]) + 1] if len(near) else lead
    P = np.vstack([head, loop[2:k + 1]])
    P = relax_corners(P, rmin, closed=False)
    P, _, _ = densify(P, 2.0)
    # and settle exactly on to the lap over the last 12 m
    line = loop[: k + 1]
    s_to_end = np.r_[np.cumsum(np.hypot(*np.diff(P, axis=0).T)[::-1])[::-1], 0]
    for i in np.where(s_to_end < 16)[0]:
        q = line[int(np.argmin(np.hypot(*(line - P[i]).T)))]; w = min(1.0, (16 - s_to_end[i]) / 8.0)
        P[i] = P[i] * (1 - w) + q * w
    return P[:-1] if np.hypot(*(P[-1] - loop[k])) < 1.0 else P, np.roll(loop, -k, axis=0)


def draft_spec(trace, rep, cid, name, region, bundle, surface, blurb=None, banner=None):
    """src/courses/<id>.json for a course built from a trace: hidden (a draft) until the user approves it"""
    kind = trace.get('kind', 'xc'); road = kind == 'road'; loop = bool(trace.get('closed', True))
    km = rep['length_m'] / 1000
    what = ('road loop' if road else 'cross-country lap') if loop else ('point-to-point road ride' if road else 'point-to-point off-road ride')
    return {
        'id': cid, 'name': name, 'region': region, 'kind': kind, 'topology': 'loop' if loop else 'p2p', 'laps': 0 if loop else 1,
        'surface': {'crr': 0.004 if road else 0.012 if kind == 'gravel' else 0.022, 'cornerMu': None if road else 0.55},
        'world': {'bundle': bundle, 'line': cid}, 'layout': 1, 'storage': None,
        'dressing': {'riderAvoidsTraffic': road, 'xcCourse': not road, **({} if road else {'crowd': True}), **({'banner': banner} if banner else {})},
        'hud': {'lapCounter': loop},
        'picker': {'label': name, 'sub': surface.capitalize() if not road else 'Road',
                   'badge': ('Road' if road else 'Cross country') if loop else 'Point to point',
                   'icon': 'p2p' if not loop else 'road' if road else 'xc', 'order': 50, 'hidden': True,
                   'desc': f'Ride the {km:.1f}&nbsp;km {what} at {name}, {region}, rebuilt from 1&nbsp;m LiDAR.'
                           + (f' You ride the {round(rep["lead_m"], -1):.0f}&nbsp;m start section once, then the lap repeats for as long as you like.' if rep.get('lead_m')
                              else ' The lap repeats for as long as you ride.' if loop else ''),
                   'blurb': blurb or f'a {what} at {name}'},
        'stats': {'lengthM': round(rep['length_m']), 'climbM': round(rep['climb_m'])},
        'source': {'flyer': 'course map (reference only, never shipped)', 'built': time.strftime('%Y-%m-%d'), 'approved': None},
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--trace', required=True); ap.add_argument('--id', required=True); ap.add_argument('--name', required=True)
    ap.add_argument('--lead', help='trace of a start section ridden once before the lap (snap.py --open; ends where it meets the lap)')
    ap.add_argument('--width', type=float, default=5.0); ap.add_argument('--surface', default='grass')
    ap.add_argument('--alias', help='also write the line under this top-level key (legacy "xc")')
    ap.add_argument('--features', default=os.path.join(B.OUT, 'features.json'))
    ap.add_argument('--out', required=True, help='features.json to write (a draft copy until approved)')
    ap.add_argument('--report')
    ap.add_argument('--spec-out', help='also write a draft course spec (hidden until approved) here')
    ap.add_argument('--region', default=''); ap.add_argument('--bundle', default='wakefield'); ap.add_argument('--blurb'); ap.add_argument('--banner', help='text under START on the arch (default: the name)')
    a = ap.parse_args(argv)
    B.LID = B.Lidar()
    if not B.LID.ok: raise SystemExit(f'needs the area LiDAR rasters ({B.RAW}/dtm_1m.npy)')
    f = json.load(open(a.features))
    tr = json.load(open(a.trace))
    rep = build(f, tr, a.id, a.name, a.width, a.surface, a.alias, json.load(open(a.lead)) if a.lead else None)
    json.dump(f, open(a.out, 'w'), separators=(',', ':'))
    if a.spec_out:
        json.dump(draft_spec(tr, rep, a.id, a.name, a.region, a.bundle, a.surface, a.blurb, a.banner), open(a.spec_out, 'w'), indent=2)
    if a.report: json.dump(rep, open(a.report, 'w'), indent=1)
    if a.lead: print(f"start section ridden once: {rep['lead_m']:.0f} m, climb {rep['lead_climb_m']:.0f} m")
    print(f"{a.name} ({a.id}): {rep['length_m']:.0f} m, climb {rep['climb_m']:.0f} m, steepest {rep['steepest_pct'][0]}% / {rep['steepest_pct'][1]}%; "
          f"trees removed {rep['trees_removed']} ({rep['trees_removed_per_100m']}/100 m), crowns cut back {rep['crowns_cut']}, walls given a gap {rep['walls_cut']}")
    return 0


if __name__ == '__main__':
    sys.exit(main())
