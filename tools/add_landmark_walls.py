"""Adds hand-curated boundary features to features.json without a full rebuild:
 - 'sandstone': coursed sandstone wall round Carr Lodge Park
 - 'oldfence': weathered post-and-rail fence along the farmland edges beside Hall Cliffe Road
Run from tools/:  python3 add_landmark_walls.py"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_features as B
import shapely
from shapely import wkb
from shapely.geometry import LineString, Polygon

OUT = os.path.join(B.HERE, "..", "src", "data", "features.json") if hasattr(B, "HERE") else "../src/data/features.json"

def emit(k, line, out):
    for s in B.lines(line):
        if s.length < 4: continue
        pts = B.densify(s.simplify(0.3).coords, 3.0)
        y = B.ground([p[0] for p in pts], [p[1] for p in pts])
        out.append({"k": k, "p": [[B.r1(x), B.r1(yy), B.r1(z)] for (x, z), yy in zip(pts, y)]})

def main():
    B.LID = B.Lidar()
    f = json.load(open(OUT))
    # carriageway + pavement keep-out (footpaths are left out so they become gateways in the wall)
    PATHS = ("footway", "path", "cycleway", "steps", "bridleway", "track", "pedestrian")
    keep = shapely.unary_union([LineString([(p[0], p[2]) for p in r["p"]]).buffer(r.get("w", 6) / 2 + 2.6, cap_style=2)
                                for r in f["roads"] if len(r["p"]) > 1 and r["k"] not in PATHS])
    out = []
    lu = B.load("land_use")
    # Carr Lodge Park: wall set 0.8 m inside the boundary so it never sits on a pavement
    park = [B.to_local(wkb.loads(r["geometry"])) for r in lu if r["names"] and (r["names"].get("primary") or "") == "Carr Lodge Park"]
    for g in park:
        for p in B.polys(g):
            for q in B.polys(p.difference(keep).buffer(-0.5)):
                if q.area > 2000: emit("sandstone", q.exterior, out)
    # Hall Cliffe fields: farmland edges within 28 m of Hall Cliffe Road
    hc = shapely.unary_union([LineString([(p[0], p[2]) for p in r["p"]]) for r in f["roads"] if "Hall Cliffe" in (r.get("n") or "")])
    zone = hc.buffer(28)
    for r in lu:
        if r["subtype"] != "agriculture" or r["class"] not in ("farmland", "meadow"): continue
        g = B.to_local(wkb.loads(r["geometry"]))
        if g.distance(hc) > 30: continue
        for p in B.polys(g):
            for q in B.polys(p.difference(keep).buffer(-0.5)):
                emit("oldfence", q.exterior.intersection(zone), out)
    f["walls"] = [w for w in f["walls"] if w["k"] not in ("sandstone", "oldfence")] + out
    json.dump(f, open(OUT, "w"), separators=(",", ":"))
    for k in ("sandstone", "oldfence"):
        ws = [w for w in out if w["k"] == k]
        print(k, len(ws), "pieces", sum(len(w["p"]) for w in ws), "pts")

if __name__ == "__main__":
    main()
