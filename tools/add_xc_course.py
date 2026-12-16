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
# Traced from the flyer, then each corner nudged (<= 12 m) onto open ground with the 2022 LiDAR: least course under tree
# canopy (nDSM > 2.5 m) and alongside paved drives, for the least movement. As riders who know the course describe it:
#  - at A the lap swings round the end of the first clump of trees and climbs the far (east) side of the tree avenue, then
#    takes the footpath through the trees to the B junction at the top and turns right (west);
#  - it goes round the south-west loop anticlockwise to the bottom corner, climbs Lowe Hill along its tree line to the
#    shoulder (~61 m, below the steep motte top) and comes down the footpath to B again, turning east this time.
# The flyer only sketches the Lowe Hill part as a straight line.
CORNERS = [
    (432346, 420009, "Start"), (432465, 419966, ""), (432595, 419924, "A"), (432635, 419925, ""), (432628, 419889, ""),
    (432611, 419859, ""), (432616, 419828, ""), (432605, 419800, ""), (432433, 419763, ""), (432506, 419696, ""),
    (432529, 419667, ""), (432552, 419651, ""), (432589, 419661, ""), (432626, 419683, ""), (432640, 419691, ""),
    (432630, 419722, ""), (432619, 419748, ""), (432617, 419791, "B"), (432670, 419805, ""), (432670, 419921, "C"),
    (432725, 419949, ""), (432815, 419899, ""), (432860, 419843, ""), (432878, 419921, "D"), (432763, 419974, ""),
    (432636, 419938, ""), (432595, 419953, ""), (432473, 420017, ""), (432346, 420056, "E"),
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
    # if the lap ever passes over itself, the second pass sits 2 cm higher so the strips do not flicker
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
    # trees beside the course keep their height, but crowns are cut back to overhang the tape by at most 0.5 m
    # (a conifer's low skirt would sweep the riders); one that would end up too slim goes instead
    bx0, bz0, bx1, bz1 = course.bounds
    keep, slim = [], 0
    for t in f["trees"]:
        if bx0 - 12 < t[0] < bx1 + 12 and bz0 - 12 < t[2] < bz1 + 12:
            room = course.distance(Point(t[0], t[2])) - WIDTH / 2 + 0.5
            if room < t[4]:
                if room < max(2.2, 0.55 * t[4]): continue
                t = t[:4] + [round(room, 1)] + t[5:]; slim += 1
        keep.append(t)
    f["trees"] = keep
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
          f"steepest {g.max() * 100:.1f}% / {g.min() * 100:.1f}%; trees removed {n0 - len(f["trees"])}, crowns cut back {slim}, wall points cut {cut}")


if __name__ == "__main__":
    main()
