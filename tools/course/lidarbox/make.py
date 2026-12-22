#!/usr/bin/env python3
"""Make the LiDAR drop-box page for an area: a private page the rider opens on their phone when the Defra zips (60-75 MB
each) are over the chat's attachment limit. It cuts the area's box out of each zip on the phone and saves it, about 5 MB
a piece, to the page's own database; unpack.py turns those back into 1 m GeoTIFFs for import_lidar_zip.py.

Usage:  HORBURY_AREA=middleton python3 -I tools/course/lidarbox/make.py --out page.html [--features features.json]
        [--what "park"]    then publish page.html privately and declare the db capability
"""
import argparse
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from area import AREA  # noqa: E402
import osgrid  # noqa: E402


def config(features=None, what="course"):
    b = [AREA["Emin"], AREA["Nmin"], AREA["Emax"], AREA["Nmax"]]
    tiles = osgrid.tiles_for_bbox(*b)
    bounds = {t: osgrid.tile_bounds(t) for t in tiles}
    es, ns = sorted({v[0] for v in bounds.values()}), sorted({v[1] for v in bounds.values()})
    if len(es) > 2 or len(ns) > 2: raise SystemExit("the area spans more than 10 km: split it")
    need = []
    for pat, prod, title in zip(osgrid.PRODUCTS, ("dtm", "dsm"), ("Ground heights", "Tree heights")):
        for t in tiles:
            e0, n0, e1, n1 = bounds[t]
            v = ("Top" if n0 == ns[-1] else "Bottom") if len(ns) > 1 else ""
            h = ("left" if e0 == es[0] else "right") if len(es) > 1 else ""
            where = f"{v} {h}".strip().capitalize() + (" half" if bool(v) != bool(h) else " corner" if v else "")
            box = [max(b[0], e0), max(b[1], n0), min(b[2], e1), min(b[3], n1)]
            need.append(dict(id=f"{prod}_{t}", tile=t, product=prod, zip=pat.format(t=t), box=box, where=where,
                             label=title + (", " + where.lower() if where else "")))
    line, lead = [], 0
    if features:
        c = json.load(open(features))["courses"][AREA["id"]]
        ox, oz = AREA["E0"] - b[0], b[3] - AREA["N0"]     # local x, z -> metres right of and below the box's top-left corner
        line = [[round(p[0] + ox, 1), round(p[2] + oz, 1)] for p in c["pts"]]
        lead = c.get("lead") or 0
    return dict(id=AREA["id"], name=AREA["name"].split(",")[0], what=what, E0=b[0], N0=b[1], E1=b[2], N1=b[3], need=need, line=line, lead=lead)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True); ap.add_argument("--features"); ap.add_argument("--what", default="course")
    a = ap.parse_args()
    cfg = config(a.features, a.what)
    js = json.dumps(cfg, separators=(",", ":")).replace("<", "\\u003c")
    html = (HERE / "page.html").read_text()
    html = re.sub(r"/\*CFG\*/.*?/\*END\*/", lambda m: js, html, flags=re.S)
    html = html.replace("<title>LiDAR drop box</title>", f"<title>{cfg['name']} LiDAR drop box</title>")
    Path(a.out).write_text(html)
    print(f"{a.out}: {len(html) // 1024} KB, needs", ", ".join(n["zip"] for n in cfg["need"]))
