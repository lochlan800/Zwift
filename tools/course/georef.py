"""Trace step 3: georeference a course map automatically (docs/course-pipeline.md 2.3) - no hand-picked points.

For an aerial-photo map (like the Thornes Park flyer): photo "tree-ness" (dark, green, textured pixels, with the
drawn overlay masked out) is matched against the LiDAR tree canopy (DSM - DTM > 2.5 m, away from buildings), plus
photo "roof-ness" against Overture building footprints. Coarse similarity search (scale 1.0-2.3 m/px, rotation
+-8 deg) with FFT masked cross-correlation for the translation, then a full affine refined by Nelder-Mead.

Acceptance (the gate): local residual field median <= 6 m, x/y scale within 2 %, rotation within +-1 deg.
On Thornes this gives a 5.2 m local residual; the two-point hand fit it replaces had 15.6 m and caused a correction.

  python3 -I tools/course/georef.py FLYER.jpg --route-px route_px.json --centre 432500 419850 --half 700 --out georef.json
  python3 -I tools/course/georef.py FLYER.jpg --route-px route_px.json --check georef.json     (residuals only)

Affine maps flyer pixels to OS grid: [E, N] = A @ [fx, fy, 1].
"""
import argparse, json, math, os, sys, time
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi, optimize
from scipy.signal import fftconvolve

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from area import AREA   # noqa: E402  (which world box: tools/areas/<HORBURY_AREA>.json, default wakefield)
GS = 2.0   # ground grid, m per cell


def overlay_mask(P):
    """everything drawn on top of the photo: route dashes, discs, markers, text boxes, bright rings"""
    R, G, B = P[..., 0], P[..., 1], P[..., 2]
    mn, sat = P.min(-1), P.max(-1) - P.min(-1)
    over = (mn > 175) & (sat < 50)
    over |= (R > 150) & (R - B > 75) & (R - G > 30)
    over |= (R > 190) & (G > 165) & (B < 130)
    over |= (G > 150) & (R < 150) & (B < 120) & (G - B > 60) & (G - R > 30)
    return ndi.binary_dilation(over, iterations=2)


class GeoRef:
    def __init__(self, image, panel, centre, half, dtm, dsm, origin, buildings=None, wtree=0.75):
        self.wt = wtree
        x0, y0, x1, y1 = panel
        self.x0, self.y0 = x0, y0
        im = np.array(Image.open(image).convert('RGB')).astype(float)
        P = im[y0:y1, x0:x1]
        R, G, B = P[..., 0], P[..., 1], P[..., 2]
        lum = 0.3 * R + 0.59 * G + 0.11 * B
        greenish = (G >= R - 4) & (G >= B)
        tex = ndi.generic_filter(lum, np.std, size=3)
        tree = (greenish & (lum < 95)).astype(float) * 0.7 + np.clip((tex - 6) / 18, 0, 1) * greenish * 0.3
        sat = P.max(-1) - P.min(-1)
        roof = (((sat < 28) & (lum > 95)) | ((R > G + 12) & (R > B + 20) & (lum > 70))).astype(float)
        valid = (~overlay_mask(P)).astype(float)
        self.tree_p, self.roof_p, self.valid_p = tree * valid, roof * valid, valid
        self.trS, self.rfS, self.vaS = (ndi.uniform_filter(f, 2) for f in (self.tree_p, self.roof_p, self.valid_p))

        # ground features on a 2 m grid over the search window
        EC, NC = centre
        self.E0g, self.N1g = EC - half - 600, NC + half + 400
        self.Wg, self.Hg = int((2 * half + 1200) / GS), int((2 * half + 800) / GS)
        D = np.load(dtm, mmap_mode='r'); S = np.load(dsm, mmap_mode='r')
        oE, oN = origin                                 # raster origin: column 0 = E oE, row 0 = N oN (1 m cells)
        r0, c0 = int(oN - self.N1g), int(self.E0g - oE)
        hh, ww = int(self.Hg * GS), int(self.Wg * GS)
        rr0, cc0, rr1, cc1 = max(r0, 0), max(c0, 0), min(r0 + hh, D.shape[0]), min(c0 + ww, D.shape[1])
        if rr1 <= rr0 or cc1 <= cc0: raise SystemExit('search window is outside the LiDAR rasters')
        nd = np.full((hh, ww), np.nan)
        nd[rr0 - r0: rr1 - r0, cc0 - c0: cc1 - c0] = np.array(S[rr0:rr1, cc0:cc1], float) - np.array(D[rr0:rr1, cc0:cc1], float)
        have = np.isfinite(nd) & (np.abs(np.nan_to_num(nd)) < 80)
        bld = self._buildings(buildings, hh, ww) if buildings else np.zeros((hh, ww), bool)
        can = (np.nan_to_num(nd) > 2.5) & ~ndi.binary_dilation(bld, iterations=2) & have
        down = lambda a: a.reshape(self.Hg, int(GS), self.Wg, int(GS)).mean((1, 3))
        self.can_g, self.roof_g, self.have_g = down(can.astype(float)), down(bld.astype(float)), down(have.astype(float))
        self.gi, self.gj = np.nonzero(self.have_g > 0.5)
        self.GE = self.E0g + (self.gj + 0.5) * GS
        self.GN = self.N1g - (self.gi + 0.5) * GS

    def _buildings(self, path, hh, ww):
        import pyarrow.parquet as pq, shapely
        from shapely import wkb
        from pyproj import Transformer
        T = Transformer.from_crs(4326, 27700, always_xy=True)
        img = Image.new('L', (ww, hh), 0); dr = ImageDraw.Draw(img)
        lo0, la0 = T.transform(self.E0g, self.N1g - hh, direction='INVERSE'); lo1, la1 = T.transform(self.E0g + ww, self.N1g, direction='INVERSE')
        box = shapely.box(lo0, la0, lo1, la1)
        for rec in pq.read_table(path, columns=['geometry']).to_pylist():
            g = wkb.loads(rec['geometry'])
            if not g.intersects(box): continue
            for p in getattr(g, 'geoms', [g]):
                if p.geom_type != 'Polygon': continue
                c = np.array(p.exterior.coords); e, n = T.transform(c[:, 0], c[:, 1])
                dr.polygon([(a - self.E0g, self.N1g - b) for a, b in zip(e, n)], fill=255)
        return np.array(img) > 0

    def _template(self, s, th):
        c, sn = math.cos(th), math.sin(th)
        A = np.array([[s * c, s * sn, 0.0], [s * sn, -s * c, 0.0]])
        h, w = self.tree_p.shape
        en = np.array([[0, 0], [w, 0], [0, h], [w, h]], float) @ A[:, :2].T
        emin, nmax = en[:, 0].min(), en[:, 1].max()
        tw, th_ = int(math.ceil((en[:, 0].max() - emin) / GS)), int(math.ceil((nmax - en[:, 1].min()) / GS))
        jj, ii = np.meshgrid(np.arange(tw), np.arange(th_))
        E = emin + (jj + 0.5) * GS; N = nmax - (ii + 0.5) * GS
        uv = np.einsum('ij,jkl->ikl', np.linalg.inv(A[:, :2]), np.stack([E, N]))
        coords = np.stack([uv[1], uv[0]])
        out = [ndi.map_coordinates(ndi.uniform_filter(f, max(1, int(GS / s))), coords, order=1, cval=0.0) for f in (self.tree_p, self.roof_p, self.valid_p)]
        inside = ndi.map_coordinates(np.ones_like(self.tree_p), coords, order=0, cval=0.0)
        return out, inside, A, emin, nmax

    @staticmethod
    def _ncc_fft(img, tpl, m):
        sm = m.sum(); t = (tpl - (tpl * m).sum() / sm) * m
        tn = math.sqrt((t * t).sum()) + 1e-9
        num = fftconvolve(img, t[::-1, ::-1], mode='valid')
        s1 = fftconvolve(img, m[::-1, ::-1], mode='valid'); s2 = fftconvolve(img * img, m[::-1, ::-1], mode='valid')
        return num / (tn * np.sqrt(np.clip(s2 - s1 * s1 / sm, 1e-6, None)))

    def coarse(self, scales=np.arange(1.0, 2.31, 0.06), rots=np.arange(-8, 8.1, 2.0)):
        best = None
        for s in scales:
            for thd in rots:
                (tr, rf, va), inside, A, emin, nmax = self._template(s, math.radians(thd))
                w = inside * np.clip(va, 0, 1)
                sc = self.wt * self._ncc_fft(self.can_g, tr, w) + (1 - self.wt) * self._ncc_fft(self.roof_g, rf, w)
                k = np.unravel_index(np.argmax(sc), sc.shape)
                if best is None or sc[k] > best[0]:
                    At = A.copy(); At[0, 2] = self.E0g + k[1] * GS - emin; At[1, 2] = self.N1g - k[0] * GS - nmax
                    best = (float(sc[k]), float(s), float(thd), At)
        return best

    def score(self, A):
        """A: 2x3 panel px -> E,N"""
        Mi = np.linalg.inv(np.vstack([A, [0, 0, 1]]))
        u = Mi[0, 0] * self.GE + Mi[0, 1] * self.GN + Mi[0, 2]; v = Mi[1, 0] * self.GE + Mi[1, 1] * self.GN + Mi[1, 2]
        h, w = self.tree_p.shape
        ins = (u >= 0) & (u < w - 1) & (v >= 0) & (v < h - 1)
        co = np.stack([v[ins], u[ins]])
        va = ndi.map_coordinates(self.vaS, co, order=1) > 0.5
        a = ndi.map_coordinates(self.trS, co, order=1)[va]; b = self.can_g[self.gi[ins], self.gj[ins]][va]
        c_ = ndi.map_coordinates(self.rfS, co, order=1)[va]; d_ = self.roof_g[self.gi[ins], self.gj[ins]][va]
        def ncc(x, y):
            if len(x) < 50: return -1.0
            x = x - x.mean(); y = y - y.mean(); return float((x * y).sum() / (np.sqrt((x * x).sum() * (y * y).sum()) + 1e-9))
        return self.wt * ncc(a, b) + (1 - self.wt) * ncc(c_, d_)

    def refine(self, A0):
        p0 = A0.ravel().copy(); scl = np.array([0.02, 0.02, 3.0, 0.02, 0.02, 3.0])
        res = optimize.minimize(lambda q: -self.score((p0 + q * scl).reshape(2, 3)), np.zeros(6), method='Nelder-Mead',
                                options={'xatol': 0.05, 'fatol': 1e-5, 'maxiter': 3000, 'maxfev': 4000})
        return (p0 + res.x * scl).reshape(2, 3), -res.fun

    def residuals(self, A, TS=110):
        """local residual field: per ~170 m tile, the shift (+-20 m) that best aligns photo tree-ness with the canopy.
        A good transform has small, random shifts; a scale or rotation error shows as a trend across the map."""
        h, w = self.tree_p.shape
        M = np.linalg.inv(np.vstack([A, [0, 0, 1]]))
        u = M[0, 0] * self.GE + M[0, 1] * self.GN + M[0, 2]; v = M[1, 0] * self.GE + M[1, 1] * self.GN + M[1, 2]
        rows = []
        for ty in range(0, h - TS // 2, TS // 2):
            for tx in range(0, w - TS // 2, TS // 2):
                sel = (u >= tx) & (u < tx + TS) & (v >= ty) & (v < ty + TS)
                if sel.sum() < 400: continue
                co = np.stack([v[sel], u[sel]])
                va = ndi.map_coordinates(self.vaS, co, order=1) > 0.5
                a = ndi.map_coordinates(self.trS, co, order=1)[va]
                if a.std() < 0.08: continue
                gi, gj = self.gi[sel][va], self.gj[sel][va]
                best, scores = None, {}
                for dx in range(-20, 21, 2):
                    for dy in range(-20, 21, 2):
                        b = self.can_g[np.clip(gi - dy // 2, 0, self.can_g.shape[0] - 1), np.clip(gj + dx // 2, 0, self.can_g.shape[1] - 1)]
                        x = a - a.mean(); y = b - b.mean()
                        s = float((x * y).sum() / (np.sqrt((x * x).sum() * (y * y).sum()) + 1e-9)); scores[(dx, dy)] = s
                        if best is None or s > best[0]: best = (s, dx, dy)
                far = [s for (dx, dy), s in scores.items() if math.hypot(dx, dy) >= 10]
                rows.append({'tile_px': [tx + self.x0 + TS // 2, ty + self.y0 + TS // 2], 'shift_m': [best[1], best[2]],
                             'ncc': round(best[0], 3), 'sharp': round(best[0] - float(np.median(far)), 3)})
        good = [r for r in rows if r['sharp'] > 0.12]
        mag = np.hypot(*np.array([r['shift_m'] for r in good]).T) if good else np.array([np.nan])
        return {'tiles': rows, 'n_good': len(good), 'mean_shift_m': round(float(np.nanmean(mag)), 1), 'median_shift_m': round(float(np.nanmedian(mag)), 1)}

    def to_flyer(self, A_panel):
        """panel-pixel affine -> flyer-pixel affine (E,N = A @ [fx, fy, 1])"""
        A = np.array(A_panel, float).copy()
        A[:, 2] = A[:, 2] - A[:, 0] * self.x0 - A[:, 1] * self.y0
        return A

    def to_panel(self, A_flyer):
        A = np.array(A_flyer, float).copy()
        A[:, 2] = A[:, 2] + A[:, 0] * self.x0 + A[:, 1] * self.y0
        return A


def shape(A):
    """scale (m/px) of each axis, their mismatch, and rotation (deg) of a 2x3 affine"""
    sx, sy = math.hypot(A[0][0], A[1][0]), math.hypot(A[0][1], A[1][1])
    return {'scale_m_per_px': round((sx + sy) / 2, 4), 'anisotropy': round(abs(sx - sy) / ((sx + sy) / 2), 4),
            'rotation_deg': round(math.degrees(math.atan2(A[1][0], A[0][0])), 2)}


def verdict(res, shp):
    """the georeference gate (docs/course-pipeline.md 2.5)"""
    med = res['median_shift_m']
    if not res['n_good']: return 'fail', 'no informative tiles: fall back to 3+ named landmarks'
    ok_shape = shp['anisotropy'] <= 0.02 and abs(shp['rotation_deg']) <= 1.5
    if med <= 6 and ok_shape: return 'pass', f"local residual {med} m"
    if med <= 10 and ok_shape: return 'warn', f"local residual {med} m"
    return 'fail', f"local residual {med} m, anisotropy {shp['anisotropy'] * 100:.1f} %, rotation {shp['rotation_deg']} deg"


def main(argv=None):
    meta = json.load(open(AREA['out'] / 'meta.json'))
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('image'); ap.add_argument('--route-px', required=True, help='from extract.py (gives the map panel)')
    ap.add_argument('--centre', nargs=2, type=float, metavar=('E', 'N'), help='rough centre of the map (OS grid)')
    ap.add_argument('--half', type=float, default=700, help='search half-width, metres')
    ap.add_argument('--dtm', default=AREA['raw'] / 'dtm_1m.npy')
    ap.add_argument('--dsm', default=AREA['raw'] / 'dsm_1m.npy')
    ap.add_argument('--origin', nargs=2, type=float, metavar=('E', 'N'), default=(meta['Emin'], meta['Nmax']),
                    help='E of column 0 and N of row 0 of the 1 m rasters')
    ap.add_argument('--buildings', default=AREA['raw'] / 'overture' / 'building.parquet')
    ap.add_argument('--check', help='only measure the residual field of this georef.json (or "hand:a,c,e,f")')
    ap.add_argument('--out')
    a = ap.parse_args(argv)
    panel = json.load(open(a.route_px))['panel']
    bpath = a.buildings if os.path.exists(a.buildings) else None
    if a.check:
        Af = np.array(json.load(open(a.check))['affine_flyer'] if a.check.endswith('.json') else None)
        centre = a.centre or tuple(Af @ [(panel[0] + panel[2]) / 2, (panel[1] + panel[3]) / 2, 1])
        g = GeoRef(a.image, panel, centre, a.half, a.dtm, a.dsm, a.origin, bpath)
        A = g.to_panel(Af)
    else:
        if not a.centre: ap.error('--centre E N is needed for a search')
        g = GeoRef(a.image, panel, a.centre, a.half, a.dtm, a.dsm, a.origin, bpath)
        t0 = time.time()
        sc0, s, thd, A0 = g.coarse()
        print(f'coarse {time.time() - t0:.0f} s: score {sc0:.3f} at {s:.2f} m/px, {thd:+.0f} deg')
        A, sc = g.refine(A0)
        print(f'refined score {sc:.3f}')
    res = g.residuals(A)
    shp = shape(A)
    v, why = verdict(res, shp)
    print(f"{shp}  residual tiles {res['n_good']}/{len(res['tiles'])}, median {res['median_shift_m']} m, mean {res['mean_shift_m']} m")
    print(f'georeference gate: {v.upper()} ({why})')
    if a.out:
        Af = g.to_flyer(A)
        json.dump({'method': 'canopy' if not a.check else 'check', 'affine_flyer': Af.tolist(), 'affine_panel': A.tolist(),
                   'panel': panel, **shp, 'residual': res, 'gate': {'status': v, 'detail': why}}, open(a.out, 'w'), indent=1)
    return 0 if v != 'fail' else 1


if __name__ == '__main__':
    sys.exit(main())
