"""Adds the Thornes Park cross-country course (the large lap: Start-A-B-C-D-E-Finish, ~2 km) to features.json
without a full rebuild:
 - features.xc: the closed riding line, ~2 m spacing, y from the 1 m LiDAR DTM (lightly smoothed, real bumps kept)
 - one 'xc' road record (5 m): the renderer draws it as worn grass with a muddy racing line, the terrain is
   conformed under it and the rider rides on it
 - LiDAR trees standing on the course are removed, and walls/fences that cross it get a gap

The corners were read off the published course map and registered to the OS grid with two features visible on both
(the Thornes Park Stadium track and the round old-college car park, ~1.5 m per map pixel, north up), then each
straight was nudged so it runs over open grass in the LiDAR canopy model rather than through tree crowns.
Order: start line on the lower field -> A -> south past B and round the southern loop -> B -> east, north to C ->
the large-lap loop south-east and out to D -> back west along the top of the park -> E -> down to the start.

Run:  python3 -I tools/add_xc_course.py   (idempotent; run after build_features.py and the other add_/fix_ tools)"""
import sys, os, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import build_features as B

OUT = os.path.join(B.HERE, "..", "src", "data", "features.json")
NAME = "Thornes Park XC"
WIDTH = 5.0
# (E, N, label) corners on the OS grid
CORNERS = [
    (432346, 420009, "Start"), (432465, 419966, ""), (432589, 419921, "A"), (432592, 419857, ""), (432598, 419803, ""),
    (432603, 419758, ""), (432495, 419694, ""), (432424, 419770, ""), (432613, 419795, "B"), (432678, 419797, ""),
    (432678, 419924, "C"), (432719, 419939, ""), (432813, 419896, ""), (432861, 419842, ""), (432878, 419921, "D"),
    (432760, 419976, ""), (432626, 419943, ""), (432600, 419957, ""), (432473, 420017, ""), (432346, 420056, "E"),
]
SHIFT = (0.0, 0.0)   # global (dE, dN) fine registration, metres
RADIUS = 7.0         # corner fillet radius (tight XC bends), reduced where the straights are short


def fillet(poly, R, step=1.0):
    """closed polygon -> corners replaced by circular arcs of radius <= R"""
    n = len(poly); out = []
    for i in range(n):
        a, p, c = np.array(poly[i - 1]), np.array(poly[i]), np.array(poly[(i + 1) % n])
        u, w = a - p, c - p
        lu, lw = np.hypot(*u), np.hypot(*w)
        u, w = u / lu, w / lw
        th = math.acos(max(-1.0, min(1.0, float(u @ w))))           # interior angle
        if th > math.pi - 0.05: out.append(p); continue
        t = min(R / math.tan(th / 2), 0.45 * lu, 0.45 * lw)          # tangent length
        r = t * math.tan(th / 2)
        p0, p1 = p + u * t, p + w * t
        bis = (u + w) / np.hypot(*(u + w)); cen = p + bis * (r / math.sin(th / 2))
        a0, a1 = math.atan2(*(p0 - cen)[::-1]), math.atan2(*(p1 - cen)[::-1])
        da = a1 - a0
        if da > math.pi: da -= 2 * math.pi
        if da < -math.pi: da += 2 * math.pi
        k = max(2, int(abs(da) * r / step))
        for j in range(k + 1):
            ang = a0 + da * j / k
            out.append(cen + r * np.array([math.cos(ang), math.sin(ang)]))
    return np.array(out)


def main():
    B.LID = B.Lidar()
    assert B.LID.ok, "needs data/raw/dtm_1m.npy (tools/fetch_lidar.py)"
    f = json.load(open(OUT))
    E0, N0 = B.E0, B.N0
    poly = [(e + SHIFT[0] - E0, N0 - (n + SHIFT[1])) for e, n, _ in CORNERS]
    line = fillet(poly, RADIUS)
    xz, L = B.resample(line, 2.0, closed=True)
    # start the lap exactly on the start line (first corner), heading for A
    d0 = np.hypot(xz[:, 0] - poly[0][0], xz[:, 1] - poly[0][1]); i0 = int(np.argmin(d0))
    xz = np.roll(xz, -i0, axis=0)
    # height: 1 m DTM under a 3 m footprint (mean of centre and +-1.2 m across), then a light along-track smooth
    nx = np.roll(xz[:, 1], -1) - np.roll(xz[:, 1], 1); nz = -(np.roll(xz[:, 0], -1) - np.roll(xz[:, 0], 1))
    nl = np.hypot(nx, nz) + 1e-9; nx /= nl; nz /= nl
    y = (B.ground(xz[:, 0], xz[:, 1]) * 2 + B.ground(xz[:, 0] + nx * 1.2, xz[:, 1] + nz * 1.2)
         + B.ground(xz[:, 0] - nx * 1.2, xz[:, 1] - nz * 1.2)) / 4
    y = B.ma_smooth(y, 3, closed=True)
    pts = [[B.r1(x), round(float(yy), 2), B.r1(z)] for (x, z), yy in zip(xz, y)]
    # where the lap crosses itself (just west of B) the second pass sits 2 cm higher so the strips don't flicker
    S = np.r_[0, np.cumsum(np.hypot(*np.diff(xz, axis=0).T))]
    for i in range(len(xz)):
        d = np.hypot(xz[:i, 0] - xz[i, 0], xz[:i, 1] - xz[i, 1])
        if len(d) and ((d < WIDTH + 1) & (S[i] - S[:i] > 60)).any(): pts[i][1] = round(pts[i][1] + 0.02, 2)
    climb = float(np.clip(np.diff(np.r_[y, y[:1]]), 0, None).sum())
    f["xc"] = {"name": NAME, "len": round(float(L), 1), "side": "centre", "surface": "grass", "pts": pts,
               "marks": [{"l": lab, "x": B.r1(x), "z": B.r1(z)} for (x, z), (_, _, lab) in zip(poly, CORNERS) if lab]}
    f["roads"] = [r for r in f["roads"] if r.get("k") != "xc"]
    f["roads"].append({"k": "xc", "w": WIDTH, "n": NAME, "p": pts + [pts[0]]})
    # clear the course: trees whose trunk is on it, and gaps in any wall / fence that crosses it
    from shapely.geometry import LineString, Point
    course = LineString([(p[0], p[2]) for p in pts + [pts[0]]])
    zone = course.buffer(WIDTH / 2 + 1.5)
    n0 = len(f["trees"])
    f["trees"] = [t for t in f["trees"] if not zone.contains(Point(t[0], t[2]))]
    gap = course.buffer(WIDTH / 2 + 0.8)
    walls, cut = [], 0
    for w in f.get("walls", []):
        run = []
        for p in w["p"]:
            if gap.contains(Point(p[0], p[2])):
                cut += 1
                if len(run) >= 2: walls.append({**w, "p": run})
                run = []
            else: run.append(p)
        if len(run) >= 2: walls.append({**w, "p": run})
    f["walls"] = walls
    json.dump(f, open(OUT, "w"), separators=(",", ":"))
    g = np.gradient(B.ma_smooth(y, 5, closed=True), 2.0)
    print(f"{NAME}: {L:.0f} m lap, {len(pts)} pts, climb {climb:.0f} m per lap, y {y.min():.1f}-{y.max():.1f} m, "
          f"steepest {g.max() * 100:.1f}% / {g.min() * 100:.1f}%; trees removed {n0 - len(f['trees'])}, wall points cut {cut}")


if __name__ == "__main__":
    main()
