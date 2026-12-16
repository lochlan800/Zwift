#!/usr/bin/env python3
"""Rebuild all world data in order, then check the original Horbury area came out unchanged.

  1. fetch_lidar.py        LiDAR tiles (cached; or imported with import_lidar_zip.py) -> height.bin, meta.json
  2. build_features.py     Overture + LiDAR -> features.json, landcover.bin (incl. the Horbury Loop)
  3. add_landmark_walls.py hand-curated walls / fences
  4. fix_bridge_decks.py   level sagging bridge decks
  5. trim_buildings_off_roads.py
  6. add_xc_course.py      Thornes Park cross-country course

Usage: python3 -I tools/rebuild_world.py [--reference old_features.json]
"""
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
STEPS = ["fetch_lidar.py", "build_features.py", "add_landmark_walls.py", "fix_bridge_decks.py",
         "trim_buildings_off_roads.py", "add_xc_course.py"]


def summary(f, xmax=2900):
    """counts and checksums of what lies well inside the original area (x < xmax)"""
    inside = lambda pts: all(p[0] < xmax for p in pts)
    b = [x for x in f["buildings"] if inside(x["p"])]
    r = [x for x in f["roads"] if x.get("k") != "xc" and inside([(p[0],) for p in x["p"]])]
    t = [x for x in f["trees"] if x[0] < xmax]
    w = [x for x in f["walls"] if inside([(p[0],) for p in x["p"]])]
    rt = f["route"]["pts"]
    return {"buildings": len(b), "bsum": round(sum(x["h"] for x in b), 1), "roads": len(r),
            "rsum": round(sum(p[1] for x in r for p in x["p"]), 1), "trees": len(t), "tsum": round(sum(x[3] for x in t), 1),
            "walls": len(w), "route_pts": len(rt), "route_len": f["route"]["len"], "route_ysum": round(sum(p[1] for p in rt), 2)}


def main():
    ref = None
    if "--reference" in sys.argv:
        ref = json.load(open(sys.argv[sys.argv.index("--reference") + 1]))
    for s in STEPS:
        print(f"==> {s}", flush=True)
        subprocess.run([sys.executable, "-I", str(HERE / s)], check=True, cwd=str(HERE))
    f = json.load(open(ROOT / "src" / "data" / "features.json"))
    new = summary(f)
    print("original area now:", new)
    if ref:
        old = summary(ref)
        diff = {k: (old[k], new[k]) for k in old if old[k] != new[k]}
        print("UNCHANGED" if not diff else f"CHANGED: {diff}")
    if "xc" in f:
        print(f"xc course: {f['xc']['len']} m, {len(f['xc']['pts'])} pts")


if __name__ == "__main__":
    main()
