#!/usr/bin/env python3
"""What shape the real houses along the rides have.

The map only knows outlines. The 1 m laser survey also knows every roof: this reads the roof of each building near a ride and
splits the outline into the parts it is really made of (the house itself, a lower wing at the back, a lean-to at the side, a
garage built on), each with the height of its walls, the height of its ridge and the way its roof runs. The game builds the
parts one by one, so an L-shaped house gets two roofs and not one big one cut to an L.

  python3 -I tools/house_parts.py <folder with the unpacked or zipped survey tiles> [--area wakefield] [--write] [--stats]

--write puts the parts into the area's features.json (key "q" of a building: [[x,z ×4], eaves, ridge, roof, axis] per part,
the biggest first; roof 0 flat, 1 gabled, 2 hipped, 3 leaning away from the house; axis 0: the ridge runs along the first
side of the four corners, 1: across it). Heights are metres above the building's own "b".
Laser survey: Environment Agency, Open Government Licence v3.0 (credited in the page).
"""
import argparse, io, json, math, os, sys, zipfile
from pathlib import Path
sys.path[:0] = [p for p in os.environ.get("HP_LIB", "").split(":") if p]
import numpy as np
import tifffile

ROOT = Path(__file__).resolve().parent.parent
AREAS = {"wakefield": "src/data", "middleton": "src/areas/middleton", "rothwell": "src/areas/rothwell"}
TILES = {"SE21ne": (425000, 415000), "SE31nw": (430000, 415000), "SE32ne": (435000, 425000), "SE32nw": (430000, 425000), "SE22se": (425000, 420000), "SE32sw": (430000, 420000)}


class Survey:
    """1 m heights over the 5 km tiles that are there; row 0 is the northern edge"""
    def __init__(self, d):
        self.a = {}
        for t in TILES:
            for k, pat in (("dsm", "lidar_composite_first_return_dsm"), ("dtm", "lidar_composite_dtm")):
                z = Path(d) / f"{pat}-{t}.zip"; npy = Path(d) / f"{k}_{t}.npy"
                if not npy.exists():
                    if not z.exists(): continue
                    with zipfile.ZipFile(z) as f:
                        n = next(i for i in f.infolist() if i.filename.lower().endswith((".tif", ".tiff")))
                        a = tifffile.imread(io.BytesIO(f.read(n))).astype(np.float32)
                    assert a.shape == (5000, 5000), a.shape
                    a[a < -100] = np.nan; np.save(npy, a)
                self.a[k, t] = np.load(npy, mmap_mode="r")

    def patch(self, k, E, N, r):
        """square of side 2r+1 cells around a place: heights and the place of its north-west cell's middle"""
        for t, (e0, n0) in TILES.items():
            if (k, t) in self.a and e0 + r + 2 <= E < e0 + 5000 - r - 2 and n0 + r + 2 <= N < n0 + 5000 - r - 2:
                c, w = int(E - e0), int(n0 + 5000 - N); a = self.a[k, t][w - r:w + r + 1, c - r:c + r + 1]
                return np.array(a), e0 + c - r + 0.5, n0 + 5000 - (w - r) - 0.5
        return None


def bilinear(a, x, y):
    x = np.clip(x, 0, a.shape[1] - 1.001); y = np.clip(y, 0, a.shape[0] - 1.001); i, j = x.astype(int), y.astype(int); f, g = x - i, y - j
    return a[j, i] * (1 - f) * (1 - g) + a[j, i + 1] * f * (1 - g) + a[j + 1, i] * (1 - f) * g + a[j + 1, i + 1] * f * g


def inside(P, x, z):
    r = np.zeros(x.shape, bool); n = len(P)
    for i in range(n):
        (ax, az), (bx, bz) = P[i], P[(i + 1) % n]
        if az == bz: continue
        c = ((az > z) != (bz > z)) & (x < (bx - ax) * (z - az) / (bz - az) + ax); r ^= c
    return r


def main_axis(P):
    """direction most of the outline runs along (or square to)"""
    s = c = 0.0
    for i in range(len(P)):
        dx, dz = P[(i + 1) % len(P)][0] - P[i][0], P[(i + 1) % len(P)][1] - P[i][1]; l = math.hypot(dx, dz)
        if l < 0.3: continue
        a = 4 * math.atan2(dz, dx); s += l * math.sin(a); c += l * math.cos(a)
    a = math.atan2(s, c) / 4
    # the longer way of the box is the first axis
    ux, uz = math.cos(a), math.sin(a); u = [q[0] * ux + q[1] * uz for q in P]; v = [-q[0] * uz + q[1] * ux for q in P]
    if max(u) - min(u) < max(v) - min(v): ux, uz = -uz, ux
    return ux, uz


def cuts(vals, gap=0.7):
    vals = sorted(vals); g = [[vals[0]]]
    for q in vals[1:]:
        if q - g[-1][-1] < gap: g[-1].append(q)
        else: g.append([q])
    return [sum(q) / len(q) for q in g]


def rects(uv):
    """the outline as rectangles along its own axes, biggest first; None when it isn't made of right angles"""
    U, V = cuts([q[0] for q in uv]), cuts([q[1] for q in uv])
    if len(U) < 2 or len(V) < 2 or len(U) > 14 or len(V) > 14: return None
    P = np.array(uv); cu, cv = [(a + b) / 2 for a, b in zip(U, U[1:])], [(a + b) / 2 for a, b in zip(V, V[1:])]
    G = np.array([[bool(inside(uv, np.array([x]), np.array([y]))[0]) for x in cu] for y in cv]); area = sum((U[i + 1] - U[i]) * (V[j + 1] - V[j]) for j in range(len(cv)) for i in range(len(cu)) if G[j, i])
    true = abs(sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P)))) / 2
    if abs(area - true) > 0.09 * true: return None
    out = []
    while G.any() and len(out) < (10 if true > 220 else 6):
        best = None
        for j0 in range(len(cv)):
            for j1 in range(j0, len(cv)):
                run = None
                for i in range(len(cu) + 1):
                    if i < len(cu) and G[j0:j1 + 1, i].all(): run = i if run is None else run
                    elif run is not None:
                        a = (U[i] - U[run]) * (V[j1 + 1] - V[j0]); r = min(U[i] - U[run], V[j1 + 1] - V[j0]); s = a * (1 if r > 3 else 0.5)
                        if best is None or s > best[0]: best = (s, run, i, j0, j1 + 1)
                        run = None
        _, i0, i1, j0, j1 = best; G[j0:j1, i0:i1] = False; out.append((U[i0], U[i1], V[j0], V[j1]))
    return out


# --- one roof over one rectangle ------------------------------------------------------------------
def fit(u, v, h, R, lean=None):
    """best simple roof for points (u, v, h) over the rectangle: (error, kind, axis, eaves, ridge, side)"""
    u0, u1, v0, v1 = R; res = []
    def cost(d, n):
        d = np.sort(np.abs(d)); k = max(4, int(len(d) * 0.86)); return d[:k].mean() + 0.03 * n
    def solve(x):   # h = e + s * x, robust
        A = np.stack([np.ones_like(x), x], 1); w = np.ones(len(x))
        for _ in range(6):
            q, *_ = np.linalg.lstsq(A * w[:, None], h * w, rcond=None); d = h - A @ q; w = 1 / np.sqrt(np.maximum(0.08, np.abs(d)))
        return q, d
    e = np.median(h); res.append((cost(h - e, 0), 0, 0, e, e, 0))
    du, dv = np.minimum(u - u0, u1 - u), np.minimum(v - v0, v1 - v); L, W = u1 - u0, v1 - v0
    for ax, x, half in ((0, dv, W / 2), (1, du, L / 2)):
        q, d = solve(x)
        if q[1] > 0.18: res.append((cost(d, 1), 1, ax, q[0], q[0] + q[1] * half, 0))
    x = np.minimum(du, dv); q, d = solve(x)
    if q[1] > 0.18: res.append((cost(d, 1.3), 2, 0 if L >= W else 1, q[0], q[0] + q[1] * min(L, W) / 2, 0))
    for side, x, w in ((1, v - v0, W), (2, v1 - v, W), (3, u - u0, L), (4, u1 - u, L)):
        q, d = solve(x)
        if q[1] > 0.10 and w < 7: res.append((cost(d, 1), 3, 0 if side < 3 else 1, q[0], q[0] + q[1] * w, side))
    return min(res, key=lambda r: r[0])


def split(u, v, h, R, depth=0):
    """cuts a rectangle in two where the roof really changes height"""
    one = fit(u, v, h, R); u0, u1, v0, v1 = R; best = None
    if depth < (4 if len(h) > 700 else 2) and len(h) >= 40:
        for ax, a, b, x in ((0, u0, u1, u), (1, v0, v1, v)):
            for c in np.arange(a + 2.0, b - 1.99, 0.5):
                m = x < c
                if m.sum() < 14 or (~m).sum() < 14: continue
                R1, R2 = ((u0, c, v0, v1), (c, u1, v0, v1)) if ax == 0 else ((u0, u1, v0, c), (u0, u1, c, v1))
                f1, f2 = fit(u[m], v[m], h[m], R1), fit(u[~m], v[~m], h[~m], R2); k = (f1[0] * m.sum() + f2[0] * (~m).sum()) / len(m)
                if best is None or k < best[0]: best = (k, ax, c, m, R1, R2, f1, f2)
    if best:
        k, ax, c, m, R1, R2, f1, f2 = best; low, high = sorted((f1, f2), key=lambda f: f[3])
        if one[0] - k > max(0.10, 0.28 * one[0]) and (high[3] - low[3] > 0.9 or high[4] - low[4] > 1.2):
            return split(u[m], v[m], h[m], R1, depth + 1) + split(u[~m], v[~m], h[~m], R2, depth + 1)
    return [(R, one, len(h))]


def joined(A, B, tol=0.8):
    """the rectangle two rectangles make together, or None when they don't line up"""
    if abs(A[2] - B[2]) < tol and abs(A[3] - B[3]) < tol and (abs(A[1] - B[0]) < 0.05 or abs(B[1] - A[0]) < 0.05): return (min(A[0], B[0]), max(A[1], B[1]), min(A[2], B[2]), max(A[3], B[3]))
    if abs(A[0] - B[0]) < tol and abs(A[1] - B[1]) < tol and (abs(A[3] - B[2]) < 0.05 or abs(B[3] - A[2]) < 0.05): return (min(A[0], B[0]), max(A[1], B[1]), min(A[2], B[2]), max(A[3], B[3]))
    return None


def tidy(L):
    """L: [rectangle, roof, u, v, h, points that count]. The laser smears a wall over a metre or two: a strip along the edge that
    looks like a very steep roof is no roof. And two pieces that one roof explains as well belong together."""
    side = lambda R: min(R[1] - R[0], R[3] - R[2])
    def smear(p):
        R, f = p[0], p[1]; w = (R[3] - R[2]) if f[2] == 0 else (R[1] - R[0]); return (f[1] == 3 and w <= 3.1 and (f[4] - f[3] > 0.95 * w or f[3] < 0.9)) or (side(R) < 1.6)
    again = True
    while again and len(L) > 1:
        again = False
        for i in range(len(L)):
            for j in range(len(L)):
                if i == j: continue
                R = joined(L[i][0], L[j][0])
                if not R: continue
                a, b = L[i], L[j]; sa, sb = smear(a), smear(b)
                if sa and not sb: continue          # the good one first
                if sb and not sa: ok = (*fit(a[2][a[5]], a[3][a[5]], a[4][a[5]], a[0]),); n = [R, None, np.r_[a[2], b[2]], np.r_[a[3], b[3]], np.r_[a[4], b[4]], np.r_[a[5], np.zeros(len(b[5]), bool)]]
                else: n = [R, None, np.r_[a[2], b[2]], np.r_[a[3], b[3]], np.r_[a[4], b[4]], np.r_[a[5], b[5]]]
                m = n[5]
                if m.sum() < 8: continue
                if sb and not sa: n[1] = a[1]; L = [q for t, q in enumerate(L) if t not in (i, j)] + [n]; again = True; break
                f = fit(n[2][m], n[3][m], n[4][m], R); k = (a[1][0] * len(a[4]) + b[1][0] * len(b[4])) / (len(a[4]) + len(b[4]))
                if (not sb and f[0] < k + 0.12 and f[0] < 0.45) or (sa and sb): n[1] = f; L = [q for t, q in enumerate(L) if t not in (i, j)] + [n]; again = True; break
            if again: break
    return L


def backs(L):
    """two slopes that lean against each other are one gabled roof, unless their walls differ a lot (a long low slope at the back)"""
    for i in range(len(L)):
        for j in range(len(L)):
            a, b = L[i], L[j]; fa, fb = a[1], b[1]
            if i == j or fa[1] != 3 or fb[1] != 3 or fa[2] != fb[2] or (fa[5], fb[5]) not in ((1, 2), (3, 4)): continue
            R = joined(a[0], b[0])
            if not R or abs(fa[4] - fb[4]) > 0.9: continue
            wa, wb = ((x[0][3] - x[0][2]) if fa[2] == 0 else (x[0][1] - x[0][0]) for x in (a, b))
            if (a[0][3] > b[0][2] + 0.5 if fa[2] == 0 else a[0][1] > b[0][0] + 0.5) or abs(fa[3] - fb[3]) > 3.2 or not 0.35 < wa / wb < 2.8: continue
            top = (fa[4] * wa + fb[4] * wb) / (wa + wb); f = ((fa[0] + fb[0]) / 2, 1, fa[2], (fa[3] + fb[3]) / 2, top, 0, round(wa / (wa + wb), 2), fa[3], fb[3]); return backs([q for t, q in enumerate(L) if t not in (i, j)] + [[R, f, np.r_[a[2], b[2]], np.r_[a[3], b[3]], np.r_[a[4], b[4]], np.r_[a[5], b[5]]]])
    return L


def ridge(at, xz, sx, sz, R, ax, base):
    """how far the ridge lies above or below a straight one, in cm, every four metres or so (chimneys left out)"""
    u0, u1, v0, v1 = R; a0, a1, c, w = (u0, u1, (v0 + v1) / 2, v1 - v0) if ax == 0 else (v0, v1, (u0 + u1) / 2, u1 - u0); l = a1 - a0
    if l < 5 or w < 4: return None
    a = np.arange(a0 + 0.6, a1 - 0.59, 0.5); o = np.arange(-min(1.5, w / 4), min(1.5, w / 4) + 0.01, 0.5); A, O = np.meshgrid(a, o); u, v = (A, c + O) if ax == 0 else (c + O, A); x, z = xz(u.ravel(), v.ravel())
    h = (at(x + sx, z + sz) - base).reshape(A.shape).max(0); m = np.median(h); ok = (h < m + 0.35) & (h > m - 0.55)
    if ok.mean() < 0.55: return None
    n = max(2, round(l / 4)); out = []
    for k in range(n + 1):
        q = a0 + l * k / n; w8 = ok * np.maximum(0, 1 - np.abs(a - q) / 2.6)
        if w8.sum() < 0.8: out.append(None); continue
        out.append(float((w8 * h).sum() / w8.sum()) - m)
    have = [q for q in out if q is not None]
    if len(have) < 2: return None
    k = sum(have) / len(have); return [0 if q is None else int(round(max(-16, min(16, (q - k) * 100)))) for q in out]


def shape(b, S, E0, N0):
    """[{p: four corners, e, h, r, a, ...}] or a word that says why not"""
    P = b["p"]; cx, cz = sum(q[0] for q in P) / len(P), sum(q[1] for q in P) / len(P); r = int(max(math.hypot(q[0] - cx, q[1] - cz) for q in P)) + 6
    if r > 150: return "far too big"
    D, T = S.patch("dsm", E0 + cx, N0 - cz, r), S.patch("dtm", E0 + cx, N0 - cz, r)
    if D is None or T is None or np.isnan(D[0]).mean() > 0.02: return "no survey"
    dsm = np.nan_to_num(D[0], nan=float(np.nanmedian(D[0]))); ox, oy = D[1], D[2]; at = lambda x, z: bilinear(dsm, E0 + x - ox, oy - (N0 - z))
    grd = np.nan_to_num(T[0], nan=float(np.nanmedian(T[0]))); gat = lambda x, z: bilinear(grd, E0 + x - ox, oy - (N0 - z))
    ux, uz = main_axis(P); uv = [(q[0] * ux + q[1] * uz, -q[0] * uz + q[1] * ux) for q in P]; R = rects(uv)
    if not R:   # corners cut off, walls that bend with the street: the box round it, when the outline fills most of that
        U, V = [q[0] for q in uv], [q[1] for q in uv]; box = (min(U), max(U), min(V), max(V)); true = abs(sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P)))) / 2
        if true < 0.62 * (box[1] - box[0]) * (box[3] - box[2]): return "not square"
        R = [box]
    # the outline and the laser picture can lie a little apart: the shift with walls where the heights jump
    us, vs = [q[0] for q in uv], [q[1] for q in uv]; gu, gv = np.meshgrid(np.arange(min(us) - 2, max(us) + 2.01, 0.5), np.arange(min(vs) - 2, max(vs) + 2.01, 0.5)); gu, gv = gu.ravel(), gv.ravel(); ins = inside(uv, gu, gv)
    xz = lambda u, v: (u * ux - v * uz, u * uz + v * ux); best = None
    for sx in np.arange(-1.5, 1.51, 0.5):
        for sz in np.arange(-1.5, 1.51, 0.5):
            x, z = xz(gu, gv); hh = at(x + sx, z + sz) - gat(x + sx, z + sz) > 1.9; k = hh[ins].mean() - 0.6 * hh[~ins].mean() - 0.02 * (abs(sx) + abs(sz))
            if best is None or k > best[0]: best = (k, sx, sz)
    if best[0] < 0.35: return "trees over it, or pulled down"
    _, sx, sz = best; base = b["b"]; L = []
    for q in R:
        su, sv = np.meshgrid(np.arange(q[0] + 0.35, q[1] - 0.34, 0.5), np.arange(q[2] + 0.35, q[3] - 0.34, 0.5)); su, sv = su.ravel(), sv.ravel()
        if len(su) < 8: continue
        k = inside(uv, su, sv); su, sv = su[k], sv[k]
        if len(su) < 8: continue
        x, z = xz(su, sv); h = at(x + sx, z + sz) - base
        for (R1, f, n) in split(su, sv, h, q):
            m = (su >= R1[0]) & (su <= R1[1]) & (sv >= R1[2]) & (sv <= R1[3]); L.append([R1, f, su[m], sv[m], h[m], np.ones(int(m.sum()), bool)])
    L = backs(tidy(L)); out = []
    for R1, f, su, sv, h, m in L:
        k, kind, ax, e, top, side, *off = f; w, d = R1[1] - R1[0], R1[3] - R1[2]
        if top < 1.9 or min(w, d) < 1.2: continue             # a yard, a step in the outline
        if kind == 3 and top - e < 0.35: kind, e, top = 0, (e + top) / 2, (e + top) / 2
        if kind in (1, 2): half = (d if ax == 0 else w) / 2 if kind == 1 else min(w, d) / 2; s = min(1.35, max(0.3, (top - e) / half)); e = top - s * half
        c = [xz(R1[0], R1[2]), xz(R1[1], R1[2]), xz(R1[1], R1[3]), xz(R1[0], R1[3])]
        # how uneven the ridge is: the highest line, metre by metre, against a straight one
        out.append(dict(p=[[round(float(q), 1) for q in r] for r in c], e=round(float(max(1.9 if kind else 2.0, e)), 1), h=round(float(max(top, 2.0)), 1), r=int(kind), a=int(ax), side=int(side), err=round(float(k), 2), w=round(float(w), 1), d=round(float(d), 1)))
        if off: out[-1]["o"] = [off[0], round(float(max(1.9, off[1])), 1), round(float(max(1.9, off[2])), 1)]   # where the ridge runs across the depth, and the walls on either side
        if kind == 1 and w * d > 25: out[-1]["y"] = ridge(at, xz, sx, sz, R1, ax, base)
    if not out: return "nothing stands there"
    out.sort(key=lambda o: -o["w"] * o["d"] * (1 if o["h"] > 3.4 else 0.4)); return out


def write(path, f, files):
    """measured shapes into the map: only where one roof or a few explain what the laser saw, and cover most of the outline"""
    n = p = 0
    for b in f["buildings"]: b.pop("q", None)
    for file in files:
        for i, q in json.load(open(file)).items():
            b = f["buildings"][int(i)]; P = b["p"]; q = [x for x in q if 1.4 < x["h"] < max(16, 1.8 * b["h"] + 4)]   # a bird, a crane, a hole in the survey
            if not q: continue
            area = abs(sum(P[k][0] * P[(k + 1) % len(P)][1] - P[(k + 1) % len(P)][0] * P[k][1] for k in range(len(P)))) / 2
            big = area > 220; good = sum(x["w"] * x["d"] for x in q if x["err"] < 0.62)
            if (good < 0.6 * area if big else q[0]["err"] > 0.62) or sum(x["w"] * x["d"] for x in q) < 0.7 * area or q[0]["w"] * q[0]["d"] < (0.08 if big else 0.3) * area: continue
            b["q"] = [{"v": [c for r in x["p"] for c in r] + [x["e"], x["h"], x["r"], x["a"], x["side"]] + x.get("o", []), **({"y": x["y"]} if x.get("y") else {})} for x in q[:14 if big else 7]]; n += 1; p += len(b["q"])
            m = q[0]
            if m["r"] or b["r"] == "flat" or m["h"] < 3.6: b["h"], b["e"], b["r"] = max(m["h"], 2.0), m["e"], ("flat", "gabled", "hipped", "gabled")[m["r"]]
    json.dump(f, open(path, "w"), separators=(",", ":"), ensure_ascii=False); print(n, "buildings with their measured shape,", p, "parts", path.stat().st_size)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("dir"); ap.add_argument("--area", default="wakefield"); ap.add_argument("--near"); ap.add_argument("--out"); ap.add_argument("--part", default="0/1"); ap.add_argument("--write", nargs="+"); a = ap.parse_args()
    d = ROOT / AREAS[a.area]; text = open(d / "features.json").read(); f = json.loads(text)
    if a.write: return write(d / "features.json", f, a.write)
    m = json.load(open(d / "meta.json")); S = Survey(a.dir); near = json.load(open(a.near))["near"]; k, n = map(int, a.part.split("/")); res, why = {}, {}
    for i in near[k::n]:
        try: q = shape(f["buildings"][i], S, m["E0"], m["N0"])
        except Exception as e: q = type(e).__name__ + " " + str(e)[:80]
        if isinstance(q, str): why[q] = why.get(q, 0) + 1
        else: res[i] = q
    json.dump(res, open(a.out, "w")); print(len(near[k::n]), "asked", len(res), "measured", sum(len(q) for q in res.values()), "parts", why)


if __name__ == "__main__":
    main()
