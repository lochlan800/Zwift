"""Trims building footprints that poke into a drivable carriageway (map building outlines and road centre lines
don't always agree), so no house stands on the road. Only buildings that actually overlap the carriageway are
touched; they're cut back to the kerb plus a 1.5 m pavement. The largest remaining piece is kept (with the original
winding); tiny leftovers are dropped.

Run:  python3 -I tools/trim_buildings_off_roads.py   (idempotent)"""
import json, os
from shapely.geometry import Polygon, LineString, MultiPolygon
from shapely.strtree import STRtree
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "src", "data", "features.json")
NONDRIVE = {"footway", "path", "steps", "track", "cycleway", "pedestrian", "bridleway", "service"}
PAVE = 1.5


def signed_area(p):
    return sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p))) / 2


def main():
    f = json.load(open(OUT))
    roads = [r for r in f["roads"] if r["k"] not in NONDRIVE and not r.get("tu") and not r.get("br") and len(r["p"]) > 1]
    carr, keep = [], []
    for r in roads:
        ln = LineString([(q[0], q[2]) for q in r["p"]])
        w = r.get("w", 6) / 2
        carr.append(ln.buffer(w, cap_style=2, join_style=2))
        keep.append(ln.buffer(w + PAVE, cap_style=2, join_style=2))
    T = STRtree(carr)
    B = f["buildings"]
    out, trimmed, dropped = [], 0, 0
    for b in B:
        try:
            poly = Polygon(b["p"]).buffer(0)
        except Exception:
            out.append(b); continue
        hits = [int(j) for j in T.query(poly) if poly.intersection(carr[int(j)]).area > 0.3]
        if not hits or b.get("landmarkModel"):
            out.append(b); continue
        cut = poly.difference(unary_union([keep[j] for j in hits]))
        if isinstance(cut, MultiPolygon):
            cut = max(cut.geoms, key=lambda g: g.area)
        if cut.is_empty or cut.area < 15 or cut.area < 0.4 * poly.area:
            dropped += 1
            continue
        cut = cut.simplify(0.05)
        pts = [[round(x, 1), round(z, 1)] for x, z in list(cut.exterior.coords)[:-1]]
        if (signed_area(pts) > 0) != (signed_area(b["p"]) > 0):
            pts.reverse()
        nb = dict(b); nb["p"] = pts
        out.append(nb); trimmed += 1
    f["buildings"] = out
    json.dump(f, open(OUT, "w"), separators=(",", ":"), ensure_ascii=False)
    print(f"trimmed {trimmed} buildings back off the road, dropped {dropped} slivers")


if __name__ == "__main__":
    main()
