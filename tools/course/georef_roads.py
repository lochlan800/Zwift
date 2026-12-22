"""Trace step 3 for a drawn map: line a screenshot of an online street map up with the real roads.

georef.py matches aerial photos by their trees. A street map has none, but it draws every road in one colour, north up,
in Web Mercator. So the only unknowns are the scale and where the picture sits: search those near a rough anchor, then
refine them until the mapped roads (Overture) lie on the picture's road pixels.

  python3 -I tools/course/georef_roads.py MAP.png --anchor X,Y,E,N --mpp 1.6 --top 245 --bottom 1665 --out georef.json

--anchor  a road junction read off the picture (px) and its OS grid position, within about 40 px
--mpp     Web Mercator metres per pixel, a guess within about 15 % (ground metres are about 0.59 of that at 54 degrees N)
--road    the map's road colour (r,g,b); the default is Google's light grey-blue
--top/--bottom  rows of the picture that show the map, without the phone's bars and panels

Paint out anything private in the picture first (the dot for where the person is). Gate: 90 % of the road length within
6 px, or it fails. Writes the same georef.json as georef.py (affine_flyer: OS grid [E, N] = A @ [x, y, 1]).
"""
import argparse, json, os, sys
import numpy as np
import pyarrow.parquet as pq
import shapely
from PIL import Image
from pyproj import Transformer
from scipy import ndimage as ndi, optimize

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from area import AREA   # noqa: E402  (which world box: tools/areas/<HORBURY_AREA>.json, default wakefield)
T = Transformer.from_crs(4326, 27700, always_xy=True)
RE = 6378137.0


def merc(lon, lat): return RE * np.radians(lon), RE * np.log(np.tan(np.pi / 4 + np.radians(lat) / 2))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('map'); ap.add_argument('--anchor', required=True); ap.add_argument('--mpp', type=float, required=True)
    ap.add_argument('--road', default='215,224,232'); ap.add_argument('--top', type=int, default=0); ap.add_argument('--bottom', type=int)
    ap.add_argument('--out', required=True)
    a = ap.parse_args(argv)
    ax, ay, ae, an = (float(v) for v in a.anchor.split(','))
    im = np.array(Image.open(a.map).convert('RGB')).astype(int); H, W = im.shape[:2]; bot = a.bottom or H
    col = np.array([int(v) for v in a.road.split(',')])
    road = (np.abs(im - col) < (18, 14, 14)).all(-1); road[:a.top] = False; road[bot:] = False
    if road.sum() < 2000: raise SystemExit(f'only {road.sum()} road-coloured pixels: check --road')
    dt = np.minimum(ndi.distance_transform_edt(~road), 25)
    pts = []
    for s in pq.read_table(os.path.join(AREA['raw'], 'overture', 'segment.parquet'), columns=['geometry', 'class']).to_pylist():
        if s['class'] in ('primary', 'secondary', 'tertiary', 'residential', 'unclassified'):
            c = shapely.get_coordinates(shapely.segmentize(shapely.from_wkb(s['geometry']), 5e-5)); pts.append(np.c_[merc(c[:, 0], c[:, 1])])
    P = np.concatenate(pts); lo, la = T.transform(ae, an, direction='INVERSE'); o = np.array(merc(lo, la))

    def dist(p):
        k, x0, y0 = p; x = (P[:, 0] - o[0]) / k + x0; y = y0 - (P[:, 1] - o[1]) / k
        ok = (x > 2) & (x < W - 2) & (y > a.top + 5) & (y < bot - 5)
        return dt[y[ok].astype(int), x[ok].astype(int)] if ok.sum() >= 200 else np.array([99.0])
    cost = lambda p: float(dist(p).mean())
    best = min((cost((k, ax + dx, ay + dy)), k, ax + dx, ay + dy) for k in a.mpp * np.linspace(0.86, 1.14, 17)
               for dx in range(-40, 41, 10) for dy in range(-40, 41, 10))[1:]
    sim = [best] + [tuple(np.array(best) + d) for d in ((0.01, 0, 0), (0, 4, 0), (0, 0, 4))]
    k, x0, y0 = optimize.minimize(cost, best, method='Nelder-Mead', options=dict(xatol=1e-4, fatol=1e-5, maxiter=2000, initial_simplex=sim)).x
    d = dist((k, x0, y0)); within = float((d < 6).mean())
    gx, gy = np.meshgrid(np.linspace(0, W - 1, 9), np.linspace(a.top, bot, 13)); gx, gy = gx.ravel(), gy.ravel()
    mx, my = o[0] + (gx - x0) * k, o[1] - (gy - y0) * k
    EN = np.array(T.transform(np.degrees(mx / RE), np.degrees(2 * np.arctan(np.exp(my / RE)) - np.pi / 2)))
    G = np.c_[gx, gy, np.ones(gx.size)]; A = np.linalg.lstsq(G, EN.T, rcond=None)[0]
    gsd = float(np.hypot(*A.T[:, 0])); p90 = float(np.percentile(d, 90))
    print(f'{gsd:.3f} m per px; mapped roads against the picture: mean {d.mean():.1f} px, 90 % within {p90:.1f} px ({p90 * gsd:.1f} m), {within * 100:.0f} % within 6 px')
    if within < 0.9: raise SystemExit('FAIL: the roads do not lie on the picture (check the anchor, the scale and the area box)')
    json.dump({'affine_flyer': A.T.tolist(), 'panel': [0, a.top, W - 1, bot], 'residual': {'median_shift_m': round(float(d.mean()) * gsd, 1), 'p90_m': round(p90 * gsd, 1)},
               'method': 'mapped roads matched to the picture (Web Mercator, north up)'}, open(a.out, 'w'))
    return 0


if __name__ == '__main__':
    sys.exit(main())
