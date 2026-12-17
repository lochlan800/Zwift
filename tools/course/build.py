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
sys.path.insert(0, os.path.dirname(HERE))
import build_features as B   # noqa: E402  (LiDAR sampling, resampling, smoothing helpers)

r1 = lambda v: round(float(v), 1)


def build(f, trace, cid, name, width=5.0, surface='grass', alias=None):
    E0, N0 = B.E0, B.N0
    closed = trace['closed']
    en = np.asarray(trace['en'], float)
    xz0 = np.c_[en[:, 0] - E0, N0 - en[:, 1]]
    xz, L = B.resample(xz0, 2.0, closed=closed)
    if closed and 'Start' in trace['letters']:
        s0 = trace['letters']['Start']; p0 = (s0[0] - E0, N0 - s0[1])
        xz = np.roll(xz, -int(np.argmin(np.hypot(xz[:, 0] - p0[0], xz[:, 1] - p0[1]))), axis=0)
    nx = np.roll(xz[:, 1], -1) - np.roll(xz[:, 1], 1); nz = -(np.roll(xz[:, 0], -1) - np.roll(xz[:, 0], 1))
    nl = np.hypot(nx, nz) + 1e-9; nx /= nl; nz /= nl
    y = (B.ground(xz[:, 0], xz[:, 1]) * 2 + B.ground(xz[:, 0] + nx * 1.2, xz[:, 1] + nz * 1.2)
         + B.ground(xz[:, 0] - nx * 1.2, xz[:, 1] - nz * 1.2)) / 4
    y = B.ma_smooth(y, 3, closed=closed)
    pts = [[r1(x), round(float(yy), 2), r1(z)] for (x, z), yy in zip(xz, y)]
    # where the course passes over itself, the second pass sits 2 cm higher so the strips do not flicker
    S = np.r_[0, np.cumsum(np.hypot(*np.diff(xz, axis=0).T))]
    for i in range(len(xz)):
        d = np.hypot(xz[:i, 0] - xz[i, 0], xz[:i, 1] - xz[i, 1])
        if len(d) and ((d < width + 1) & (S[i] - S[:i] > 60)).any(): pts[i][1] = round(pts[i][1] + 0.02, 2)
    climb = float(np.clip(np.diff(np.r_[y, y[:1]] if closed else y), 0, None).sum())
    marks = [{'l': k, 'x': r1(v[0] - E0), 'z': r1(N0 - v[1])} for k, v in trace['letters'].items()]
    rec = {'name': name, 'len': round(float(L), 1), 'side': 'centre', 'surface': surface, 'closed': closed, 'pts': pts, 'marks': marks}
    f.setdefault('courses', {})[cid] = rec
    if alias: f[alias] = rec
    f['roads'] = [r for r in f['roads'] if not (r.get('k') == 'xc' and r.get('id', r.get('n')) in (cid, name))]
    f['roads'].append({'k': 'xc', 'w': width, 'n': name, 'id': cid, 'p': pts + ([pts[0]] if closed else [])})
    course = LineString([(p[0], p[2]) for p in pts + ([pts[0]] if closed else [])])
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
        run = []
        for p in w['p']:
            if gap.contains(Point(p[0], p[2])):
                cut += 1
                if len(run) >= 2: walls.append({**w, 'p': run})
                run = []
            else: run.append(p)
        if len(run) >= 2: walls.append({**w, 'p': run})
    f['walls'] = walls
    g = np.gradient(B.ma_smooth(y, 5, closed=closed), 2.0)
    return {'id': cid, 'length_m': round(float(L), 1), 'points': len(pts), 'climb_m': round(climb, 1),
            'steepest_pct': [round(float(g.max() * 100), 1), round(float(g.min() * 100), 1)],
            'trees_removed': removed, 'trees_removed_per_100m': round(removed / max(L, 1) * 100, 2), 'crowns_cut': slim, 'wall_points_cut': cut}


def draft_spec(trace, rep, cid, name, region, bundle, surface, blurb=None):
    """src/courses/<id>.json for a course built from a trace: hidden (a draft) until the user approves it"""
    kind = trace.get('kind', 'xc'); road = kind == 'road'; loop = bool(trace.get('closed', True))
    km = rep['length_m'] / 1000
    what = ('road loop' if road else 'cross-country lap') if loop else ('point-to-point road ride' if road else 'point-to-point off-road ride')
    return {
        'id': cid, 'name': name, 'region': region, 'kind': kind, 'topology': 'loop' if loop else 'p2p', 'laps': 0 if loop else 1,
        'surface': {'crr': 0.004 if road else 0.012 if kind == 'gravel' else 0.022, 'cornerMu': None if road else 0.55},
        'world': {'bundle': bundle, 'line': cid}, 'layout': 1, 'storage': None,
        'dressing': {'riderAvoidsTraffic': road, 'xcCourse': not road},
        'hud': {'lapCounter': loop},
        'picker': {'label': name, 'sub': surface.capitalize() if not road else 'Road',
                   'badge': ('Road' if road else 'Cross country') if loop else 'Point to point',
                   'icon': 'p2p' if not loop else 'road' if road else 'xc', 'order': 50, 'hidden': True,
                   'desc': f'Ride the {km:.1f}&nbsp;km {what} at {name}, {region}, rebuilt from 1&nbsp;m LiDAR.'
                           + (' The lap repeats for as long as you ride.' if loop else ''),
                   'blurb': blurb or f'a {what} at {name}'},
        'stats': {'lengthM': round(rep['length_m']), 'climbM': round(rep['climb_m'])},
        'source': {'flyer': 'course map (reference only, never shipped)', 'built': time.strftime('%Y-%m-%d'), 'approved': None},
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--trace', required=True); ap.add_argument('--id', required=True); ap.add_argument('--name', required=True)
    ap.add_argument('--width', type=float, default=5.0); ap.add_argument('--surface', default='grass')
    ap.add_argument('--alias', help='also write the line under this top-level key (legacy "xc")')
    ap.add_argument('--features', default=os.path.join(B.HERE, '..', 'src', 'data', 'features.json'))
    ap.add_argument('--out', required=True, help='features.json to write (a draft copy until approved)')
    ap.add_argument('--report')
    ap.add_argument('--spec-out', help='also write a draft course spec (hidden until approved) here')
    ap.add_argument('--region', default=''); ap.add_argument('--bundle', default='wakefield'); ap.add_argument('--blurb')
    a = ap.parse_args(argv)
    B.LID = B.Lidar()
    if not B.LID.ok: raise SystemExit('needs the area LiDAR rasters (data/raw/dtm_1m.npy)')
    f = json.load(open(a.features))
    tr = json.load(open(a.trace))
    rep = build(f, tr, a.id, a.name, a.width, a.surface, a.alias)
    json.dump(f, open(a.out, 'w'), separators=(',', ':'))
    if a.spec_out:
        json.dump(draft_spec(tr, rep, a.id, a.name, a.region, a.bundle, a.surface, a.blurb), open(a.spec_out, 'w'), indent=2)
    if a.report: json.dump(rep, open(a.report, 'w'), indent=1)
    print(f"{a.name} ({a.id}): {rep['length_m']:.0f} m, climb {rep['climb_m']:.0f} m, steepest {rep['steepest_pct'][0]}% / {rep['steepest_pct'][1]}%; "
          f"trees removed {rep['trees_removed']} ({rep['trees_removed_per_100m']}/100 m), crowns cut back {rep['crowns_cut']}, wall points cut {rep['wall_points_cut']}")
    return 0


if __name__ == '__main__':
    sys.exit(main())
