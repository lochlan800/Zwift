"""Trace step 1b: a course drawn as a solid line of straight edges (a Google Earth path, a line tool on a photo).

extract.py is for dashed lines with checkpoint discs. Here Claude reads rough corner positions off the picture
(vision, a few px out); each edge between two corners is then fitted to the pixels of the line's own colour, and
neighbouring edges are intersected, which puts every corner within about a pixel. Edges with too few coloured
pixels (hidden under another line, or a gap in the drawing) keep the read position and are reported.

Several legs may be given, each with its own colour and corners, e.g. a start section ridden once and then a loop:

  python3 -I tools/course/corners.py FLYER.png --legs legs.json --out corners.json [--debug corners.png]

legs.json: {"legs": [{"id": "loop", "colour": "rgb:55,62,150:70", "closed": true, "px": [[x,y], ...]}, ...]}
A leg may give "colours" (one per edge) when it runs along lines of different colours; null means nothing is drawn.
"""
import argparse, importlib.util, json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw

_s = importlib.util.spec_from_file_location('course_extract', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'extract.py'))
X = importlib.util.module_from_spec(_s); _s.loader.exec_module(X)


def fit_edge(mask_xy, a, b, reach, trim=6.0):
    """robust line through the coloured pixels lying within `reach` px of segment a-b: (point, unit direction,
    share of the edge covered, spread px) or None"""
    d = b - a; L = np.hypot(*d); u = d / L; n = np.array([-u[1], u[0]])
    if L < 2 * trim + 4: trim = max(0.0, (L - 6) / 2)
    rel = mask_xy - a; s, t = rel @ u, rel @ n
    p = mask_xy[(s > trim) & (s < L - trim) & (np.abs(t) < reach)]
    if len(p) < 6: return None
    for _ in range(4):
        c = p.mean(0); w, v = np.linalg.eigh(np.cov((p - c).T)); u2 = v[:, 1] * np.sign(v[:, 1] @ u); n2 = np.array([-u2[1], u2[0]])
        off = np.abs((p - c) @ n2); q = p[off < max(1.6, 2.0 * np.median(off))]
        if len(q) < 6 or len(q) == len(p): break
        p = q
    if abs(u2 @ u) < math.cos(math.radians(25)): return None
    cover = len(np.unique(np.round((p - a) @ u))) / max(1.0, L - 2 * trim)
    return c, u2, float(min(1, cover)), float(np.sqrt(np.mean(((p - c) @ n2) ** 2)))


def refine(P, leg, reach=7.0, rounds=3):
    px = np.array(leg['px'], float); n = len(px); closed = leg.get('closed', False); m = n if closed else n - 1
    cols = leg.get('colours') or [leg['colour']] * m
    if len(cols) != m: raise SystemExit(f"leg {leg['id']}: {len(cols)} edge colours for {m} edges")
    xy = {c: np.argwhere(X.colour_mask(P, c))[:, ::-1].astype(float) for c in set(cols) if c}
    read = px.copy()
    for r in range(rounds):
        E = [fit_edge(xy[cols[i]], px[i], px[(i + 1) % n], reach if r == 0 else 4.0) if cols[i] else None for i in range(m)]
        new = px.copy()
        for i in range(n):
            ein, eout = (E[(i - 1) % m] if closed or i > 0 else None), (E[i] if closed or i < n - 1 else None)
            if ein and eout:
                M = np.array([ein[1], -eout[1]]).T
                if abs(np.linalg.det(M)) > 0.17:                      # edges at least 10 degrees apart: intersect
                    t = np.linalg.solve(M, eout[0] - ein[0]); q = ein[0] + ein[1] * t[0]
                else: q = (ein[0] + ein[1] * ((px[i] - ein[0]) @ ein[1]) + eout[0] + eout[1] * ((px[i] - eout[0]) @ eout[1])) / 2
            elif ein or eout: e = ein or eout; q = e[0] + e[1] * ((px[i] - e[0]) @ e[1])
            else: q = px[i]
            if np.hypot(*(q - read[i])) < 14: new[i] = q                # never run away from what was read
        px = new
    rep = [{'edge': i, 'px': round(float(np.hypot(*(px[(i + 1) % n] - px[i]))), 1), 'cover': round(E[i][2], 2) if E[i] else 0,
            'spread': round(E[i][3], 2) if E[i] else None} for i in range(m)]
    return px, rep, np.hypot(*(px - read).T)


def corners_of(tr, closed, least=35.0):
    """indices of the points of a drawn line where it turns by at least `least` degrees"""
    out = []
    for i in range(1, len(tr) - 1):
        u, v = tr[i] - tr[i - 1], tr[i + 1] - tr[i]
        if math.degrees(math.acos(max(-1.0, min(1.0, float(u @ v) / (np.hypot(*u) * np.hypot(*v) + 1e-9))))) >= least: out.append(i)
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('image'); ap.add_argument('--legs', required=True); ap.add_argument('--out', required=True); ap.add_argument('--debug')
    ap.add_argument('--georef', help='with this, also write order_<leg>.json (the order of travel snap.py reads) next to --out')
    a = ap.parse_args(argv)
    im = Image.open(a.image).convert('RGB'); P = np.array(im).astype(int)
    legs = json.load(open(a.legs))['legs']; out = {'image': a.image, 'size': list(im.size), 'legs': []}; bad = 0
    for leg in legs:
        px, rep, moved = refine(P, leg)
        L = sum(e['px'] for e in rep); weak = [e['edge'] for e in rep if e['cover'] < 0.4]; bad += len(weak)
        out['legs'].append({**{k: v for k, v in leg.items() if k != 'px'}, 'px': np.round(px, 2).tolist(), 'read_px': leg['px'], 'edges': rep, 'length_px': round(L, 1)})
        print(f"{leg['id']}: {len(px)} corners, {L:.0f} px{' round' if leg.get('closed') else ''}; corners moved median {np.median(moved):.1f}, "
              f"most {moved.max():.1f} px; edge spread {np.median([e['spread'] for e in rep if e['spread'] is not None] or [0]):.2f} px; weak edges {weak or 'none'}")
    json.dump(out, open(a.out, 'w'), indent=1)
    if a.georef:
        A = np.array(json.load(open(a.georef))['affine_flyer'])
        for leg in out['legs']:
            px = np.array(leg['px']); en = np.c_[px, np.ones(len(px))] @ A.T
            closed = leg.get('closed', False); tr = np.vstack([en, en[:1]]) if closed else en
            names = {'Start': en[0]} if closed else {'Start': en[0], 'End': en[-1]}
            L = float(np.hypot(*np.diff(tr, axis=0).T).sum())
            o = {'sequence': list(names), 'letters': {k: {'en': np.round(v, 1).tolist()} for k, v in names.items()}, 'stated_m': leg.get('stated_m'),
                 'best': {'trail_en': np.round(tr, 2).tolist(), 'length_m': round(L, 1), 'junctions_twice': [],
                          # every real corner of the drawing is somewhere the race goes round: the snapped line has to visit it
                          'corners': [np.round(tr[i], 2).tolist() for i in corners_of(tr, closed)]}, 'question': False}
            json.dump(o, open(os.path.join(os.path.dirname(os.path.abspath(a.out)), f"order_{leg['id']}.json"), 'w'), indent=1)
            print(f"  {leg['id']} on the ground: {L:.0f} m" + (f" (the map says {leg['stated_m']:.0f} m)" if leg.get('stated_m') else ''))
    if a.debug:
        Z = 2; d = Image.fromarray((P * 0.45).astype(np.uint8)).resize((im.width * Z, im.height * Z), Image.NEAREST); g = ImageDraw.Draw(d)
        pal = [(90, 200, 255), (255, 220, 70), (255, 90, 220), (120, 255, 120)]
        for k, leg in enumerate(out['legs']):
            q = [(x * Z + 1, y * Z + 1) for x, y in leg['px']]
            g.line(q + (q[:1] if leg.get('closed') else []), fill=pal[k % 4], width=2)
            for i, (x, y) in enumerate(q): g.ellipse([x - 4, y - 4, x + 4, y + 4], outline=(255, 255, 255)); g.text((x + 6, y - 12), str(i), fill=(255, 255, 255))
        d.save(a.debug)
    return 0


if __name__ == '__main__':
    sys.exit(main())
